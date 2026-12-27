import http.client
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import monitor

SAMPLE = "JUN_PROCESS_LAB_V1\ncaptured_at=2026-12-27T01:00:00Z\nboot=1\n[processes]\n111\t1\t1000\t2000\tSun Dec 27 00:00:00 2026\tDemo\n[END]\n"


class MonitorTests(unittest.TestCase):
    def test_history_retention_and_permissions(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "private" / "history.sqlite3"
            h = monitor.History(path)
            with patch.object(monitor, "MAX_SAMPLES", 3), patch.object(monitor, "MAX_BYTES", len(SAMPLE.encode()) * 2):
                for i in range(5):
                    h.add(SAMPLE.replace("111", str(111 + i)))
                data = monitor.History(path).read()
            self.assertEqual(data.count("JUN_PROCESS_LAB_V1"), 2)
            self.assertIn("115\t", data)
            self.assertNotIn("111\t", data)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)
            h.clear()
            self.assertEqual(h.read(), "")

    def test_no_collection_after_stop(self):
        with tempfile.TemporaryDirectory() as tmp:
            entered, release = threading.Event(), threading.Event()
            def collector():
                entered.set()
                release.wait(2)
                return SAMPLE
            h = monitor.History(Path(tmp) / "db.sqlite3")
            m = monitor.Monitor(h, collector, supported=True)
            try:
                self.assertFalse(entered.wait(.05))
                m.start()
                self.assertTrue(entered.wait(1))
                with self.assertRaises(ValueError):
                    m.clear()
                m.stop()
                release.set()
                time.sleep(.05)
                self.assertEqual(h.read(), "")
            finally:
                release.set()
                m.close()

    def test_local_api_and_persistence(self):
        with tempfile.TemporaryDirectory() as tmp:
            h = monitor.History(Path(tmp) / "db.sqlite3")
            m = monitor.Monitor(h, lambda: SAMPLE, supported=True)
            srv = monitor.ThreadingHTTPServer(("127.0.0.1", 0), monitor.handler_for(m))
            t = threading.Thread(target=srv.serve_forever, daemon=True)
            t.start()
            def req(path, method="GET", headers=None):
                c = http.client.HTTPConnection("127.0.0.1", srv.server_port, timeout=3)
                try:
                    c.request(method, path, headers=headers or {})
                    res = c.getresponse()
                    return res.status, res.read()
                finally:
                    c.close()
            good = {monitor.API_HEADER: "1", "Origin": f"http://127.0.0.1:{srv.server_port}"}
            try:
                self.assertEqual(req("/")[0], 200)
                self.assertEqual(req("/live-ui.mjs")[0], 200)
                self.assertEqual(req("/../monitor.py")[0], 404)
                self.assertEqual(req("/api/live")[0], 403)
                self.assertEqual(req("/api/live", headers={monitor.API_HEADER:"1","Host":"evil.test"})[0], 403)
                self.assertEqual(req("/api/live/start", "POST", {monitor.API_HEADER:"1","Origin":"https://evil.test"})[0], 403)
                self.assertEqual(req("/api/live/start", "POST")[0], 403)
                self.assertFalse(json.loads(req("/api/live", headers=good)[1])["running"])
                self.assertEqual(req("/api/live/start", "POST", good)[0], 200)
                for _ in range(40):
                    data=json.loads(req("/api/live", headers=good)[1])
                    if data["history"]: break
                    time.sleep(.025)
                self.assertTrue(data["running"])
                self.assertEqual(data["history"], SAMPLE)
                self.assertEqual(req("/api/live/clear", "POST", good)[0], 400)
                self.assertEqual(req("/api/live/stop", "POST", good)[0], 200)
                self.assertEqual(monitor.History(h.path).read(), SAMPLE)
                self.assertEqual(req("/api/live/clear", "POST", good)[0], 200)
                self.assertEqual(h.read(), "")
            finally:
                srv.shutdown()
                srv.server_close()
                m.close()
                t.join(2)

if __name__ == "__main__":
    unittest.main()
