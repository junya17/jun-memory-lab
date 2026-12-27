"""Local-only, opt-in macOS process memory monitor (Python standard library)."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import platform
import sqlite3
import subprocess
import threading
import time
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
INTERVAL = 5
MAX_SAMPLES = 120
MAX_BYTES = 7_500_000
MAX_SAMPLE_BYTES = 1_000_000
API_HEADER = "X-Jun-Memory-Lab"


def collect():
    if platform.system() != "Darwin":
        raise RuntimeError("macOSでのみ計測できます。")
    result = subprocess.run(
        ["/bin/sh", str(DIST / "collect-processes.sh"), "5", "1"],
        capture_output=True, timeout=8, check=True,
    )
    raw = result.stdout
    if not raw or len(raw) > MAX_SAMPLE_BYTES:
        raise ValueError("計測サイズが上限を超えました。")
    data = raw.decode("utf-8", errors="strict")
    if not data.startswith("JUN_PROCESS_LAB_V1\n") or not data.rstrip().endswith("\n[END]"):
        raise ValueError("計測の形式が不正です。")
    return data


class History:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if self.path.parent.is_symlink() or self.path.is_symlink():
            raise ValueError("History path must not be a symlink")
        # The data file is private and is never served as a static file.
        os.chmod(self.path.parent, 0o700)
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        os.fchmod(fd, 0o600)
        os.close(fd)
        with self.connect() as db:
            db.execute("CREATE TABLE IF NOT EXISTS samples(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL, bytes INTEGER NOT NULL)")
            self.prune(db)

    def connect(self):
        return sqlite3.connect(self.path, timeout=5)

    def prune(self, db):
        db.execute("DELETE FROM samples WHERE id NOT IN (SELECT id FROM samples ORDER BY id DESC LIMIT ?)", (MAX_SAMPLES,))
        rows = db.execute("SELECT id, bytes FROM samples ORDER BY id DESC").fetchall()
        total = 0
        for key, size in rows:
            total += size
            if total > MAX_BYTES:
                db.execute("DELETE FROM samples WHERE id <= ?", (key,))
                break

    def add(self, data):
        size = len(data.encode("utf-8"))
        if not 0 < size <= MAX_SAMPLE_BYTES:
            raise ValueError("Invalid sample size")
        with self.connect() as db:
            db.execute("INSERT INTO samples(data,bytes) VALUES (?,?)", (data, size))
            self.prune(db)

    def read(self):
        with self.connect() as db:
            return "\n".join(r[0] for r in db.execute("SELECT data FROM samples ORDER BY id"))

    def clear(self):
        with self.connect() as db:
            db.execute("DELETE FROM samples")


class Monitor:
    def __init__(self, history, collector=collect, supported=None):
        self.history = history
        self.collector = collector
        self.supported = platform.system() == "Darwin" if supported is None else supported
        self.running = False
        self.error = ""
        self.generation = 0
        self.closed = False
        self.condition = threading.Condition()
        self.worker = threading.Thread(target=self.loop, daemon=True)
        self.worker.start()

    def start(self):
        with self.condition:
            if not self.supported:
                raise ValueError("macOSでのみ計測できます。")
            if not self.running:
                self.generation += 1
                self.running = True
                self.error = ""
                self.condition.notify_all()

    def stop(self):
        with self.condition:
            self.running = False
            self.generation += 1
            self.condition.notify_all()

    def clear(self):
        with self.condition:
            if self.running:
                raise ValueError("監視を停止してから履歴を消去してください。")
            self.history.clear()

    def state(self):
        with self.condition:
            return {"running": self.running, "supported": self.supported,
                    "error": self.error, "interval": INTERVAL, "history": self.history.read()}

    def loop(self):
        while True:
            with self.condition:
                self.condition.wait_for(lambda: self.running or self.closed)
                if self.closed:
                    return
                g = self.generation
            began = time.monotonic()
            try:
                data = self.collector()
                with self.condition:
                    if self.running and g == self.generation:
                        self.history.add(data)
                        self.error = ""
            except Exception:
                with self.condition:
                    if self.running and g == self.generation:
                        # Don't expose stderr, process details or paths.
                        self.error = "計測に失敗しました。macOSと収集コマンドを確認してください。"
            with self.condition:
                self.condition.wait_for(lambda: self.generation != g or self.closed,
                    timeout=max(0, INTERVAL - (time.monotonic() - began)))

    def close(self):
        self.stop()
        with self.condition:
            self.closed = True
            self.condition.notify_all()
        self.worker.join(timeout=10)


def handler_for(monitor):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass

        def reply(self, status, body, kind="application/json; charset=utf-8"):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
            self.end_headers()
            self.wfile.write(body)

        def json(self, status, data):
            self.reply(status, json.dumps(data, ensure_ascii=False).encode())

        def local(self):
            port = self.server.server_port
            allowed = {f"127.0.0.1:{port}", f"localhost:{port}"}
            host = self.headers.get("Host", "")
            origin = self.headers.get("Origin")
            return host in allowed and (origin is None or origin == "http://" + host)

        def api_ok(self):
            return self.local() and self.headers.get(API_HEADER) == "1"

        def do_GET(self):
            if not self.local():
                self.json(403, {"error": "Local access only"})
                return
            path = urlsplit(self.path).path
            if path == "/api/live":
                if not self.api_ok():
                    self.json(403, {"error": "Same-origin API only"})
                    return
                self.json(200, monitor.state())
                return
            # Only actual top-level dist assets, never repository or history paths.
            name = "index.html" if path == "/" else path.removeprefix("/")
            types = {".html": "text/html", ".css": "text/css", ".mjs": "text/javascript", ".sh": "text/plain"}
            file = DIST / name
            if "/" in name or "\\" in name or file.is_symlink() or file.suffix not in types or not file.is_file():
                self.json(404, {"error": "Not found"})
                return
            self.reply(200, file.read_bytes(), types[file.suffix] + "; charset=utf-8")

        def do_POST(self):
            if not self.api_ok() or self.headers.get("Content-Length", "0") != "0" or self.headers.get("Transfer-Encoding"):
                self.json(403, {"error": "Same-origin API only"})
                return
            action = {"/api/live/start": monitor.start, "/api/live/stop": monitor.stop, "/api/live/clear": monitor.clear}.get(self.path)
            if not action:
                self.json(404, {"error": "Not found"})
                return
            try:
                action()
                self.json(200, monitor.state())
            except ValueError as exc:
                self.json(400, {"error": str(exc)})
    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("port must be 1–65535")
    if platform.system() != "Darwin":
        parser.error("macOS required for live monitoring; use static server for simulations")
    os.umask(0o077)
    monitor = Monitor(History(Path.home() / ".jun-memory-lab" / "history.sqlite3"))
    try:
        with ThreadingHTTPServer(("127.0.0.1", args.port), handler_for(monitor)) as server:
            print(f"Open http://127.0.0.1:{args.port}/ — monitoring starts only after pressing Start.", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        monitor.close()


if __name__ == "__main__":
    main()
