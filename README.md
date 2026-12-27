# jun-memory-lab

**Interactive ARM64, virtual memory, and OS security lab with read-only macOS memory analysis.**

An educational systems-security project that combines interactive simulations with analysis of real macOS memory statistics. Built with vanilla JavaScript and no frontend dependencies.

## Current version: v0.4.1

| Module | What you can investigate |
| --- | --- |
| ARM64 | Step through LDR, ADD, STR, BL and RET; observe registers, PC, and memory |
| Virtual memory | Explore page translation, MMU, permissions, process isolation, ASID-aware TLB hits and misses |
| Stack / heap | Visualize function frames, stack pointer changes, first-fit allocation and release |
| Memory protection | Conceptual models of bounds checking, NX, ASLR and PAC |
| macOS analysis | Inspect physical page categories, page size, compressed memory, swap, and cumulative VM counters |
| Process memory | Inspect PID, PPID, RSS and VSZ, search/sort processes, chart multiple snapshots and export/import history |
| Glossary | 31 searchable Japanese terms, English names, examples, caveats and selected diagrams |
| Live monitor | Opt-in 5-second local sampling, SQLite history, RSS charts and in-app growth signals |
| vmmap regions | Aggregate mapped virtual ranges by region type and current/maximum protections |
| Snapshot comparison | Compare two measurements, including byte changes and event rates when timestamps and boot metadata are compatible |

## Run locally

Requirements: a modern web browser and Python 3 for a local static server (or any equivalent static server).

```sh
git clone https://github.com/junya17/jun-memory-lab.git
cd jun-memory-lab
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8000/ in your browser. The interface is in Japanese.

### Run the live monitor (v0.4, macOS only)

Python 3.9+ is required. Stop any previous static server with Ctrl+C. From the project directory:

```sh
python3 monitor.py
```

Open http://127.0.0.1:8765/ and select **リアルタイム監視**, then **監視開始**. The server does not collect anything until Start is pressed. Click **監視停止** to pause; Ctrl+C in the terminal shuts down the server. If the port is busy, use e.g. `python3 monitor.py --port 8766` and open that port. No copy/paste or third-party packages are needed.

The backend invokes the existing read-only collector every 5 seconds and serves only loopback HTTP. Start/stop and history APIs require the same-origin custom header and loopback Host; there is no CORS or external service. The SQLite file is `~/.jun-memory-lab/history.sqlite3` (private directory mode 0700 and file mode 0600). The last 120 samples or 7.5 MB of UTF-8 snapshot payloads, whichever is reached first, are retained across restart (SQLite disk allocation is not an exact byte cap). Clearing history deletes database rows, not guaranteed secure erasure. Stop collection before clearing. The monitor continues if the browser tab is closed; stop it explicitly. The static site and manual import continue to work without this server.

The dashboard shows growth signals for all processes in the latest sample; notifications are in-app only, not OS push notifications. Uninterrupted traces use the latest boot and interval gaps of at most 12 seconds; missing processes break the trace. No leak/compromise conclusion is made. No command arguments, raw memory or vmmap contents are collected automatically. Do not share the SQLite file.

**Testing:** HTTP/API, retention, privacy guards, stop behavior, parser and growth logic are tested with synthetic fixtures. A project-owner screenshot confirms local macOS live collection and one controlled sustained-RSS growth notification. See the [controlled RSS growth experiment / 実機研究レポート](docs/rss-growth-experiment.md). A subsequent owner-provided screenshot confirms manual import and vmmap region/permission display for one real macOS output (13,294 recognized region rows; zero unsupported rows reported within the detectable range). See [Experiment 002 / vmmap解析実験](docs/rss-growth-experiment.md). Independent source-row reconciliation, repeatability, restart persistence and broad compatibility remain unverified. Local backend does not support real collection on Linux or Windows.

### Measure memory on macOS

Use the macOS analysis tab to copy the collection command, or run:

```sh
sh dist/collect-memory.sh
```

Copy the output into the application's import field. No sudo, network connection, third-party dependencies, or access to raw process memory is required by the collector. The collector reads aggregate system statistics via `vm_stat`, `sysctl`, and `memory_pressure -Q` (if available).

For a comparison, set the first measurement as the baseline and import a second measurement from the same Mac. Data stays in the active browser page; imported measurements are not persisted or sent to a server. The sample data included in the source is synthetic.

### Process analysis (v0.3)

On your Mac, choose the Process Analysis tab and copy its command, or run:

```sh
sh dist/collect-processes.sh 5 12
```

This collects 12 snapshots at 5-second intervals. The output includes capture time, boot time, PID/PPID, RSS/VSZ in KiB, process start time and executable basename (not arguments). Paste the complete output into the app, or redirect to a private text file and import it. **Do not publish collected process data.** In manual mode the browser does not execute local commands or stream measurements live; v0.4 has a separate local monitor. History retains up to 120 snapshots in memory; explicit text export/import saves and restores history. Sample data is synthetic; sample histories cannot be exported from the UI.

Only combine measurements from the same Mac. The app matches PID, start time, executable basename and boot metadata; these are useful identifiers, not a device-authentication mechanism. Missing observations break the line and trend calculation; different boots are not combined. RSS is not unique/private footprint and summing processes double-counts shared pages; VSZ is virtual address-space size, not physical RAM.

Growth signals are transparent heuristics: a jump requires at least 64 MiB and 25% RSS growth since the previous snapshot; sustained growth requires four successive, strictly increasing observations with a net increase of at least 64 MiB. Neither is proof of a memory leak or compromise.

### Memory regions and access permissions

For a process you own or are authorized to inspect, verify its PID and use the displayed `vmmap -w PID` command locally. Import the output. No elevation or changes to security settings are required or recommended. The parser aggregates recognized region rows by type, current and maximum r/w/x permissions and virtual range length. It discards range addresses and trailing paths from the displayed results. Unsupported output or permission denial is reported; raw vmmap data may contain sensitive metadata and must not be shared. The displayed aggregates are not physical memory accounting or a vulnerability test.

**Validation status:** manual process collection and vmmap display were observed on the project owner's Mac on 2026-12-27, as documented in [Experiment 002](docs/rss-growth-experiment.md). This development environment uses synthetic fixtures for parser, comparison and aggregation tests; full vmmap parsing accuracy and broader macOS compatibility remain unverified. v0.2 was exercised by the project owner on an ARM64 Mac.

## Verification

Node.js 20+ is recommended for running the dependency-free checks.

```sh
node tests.mjs
node mac-tests.mjs
node process-tests.mjs
node live-tests.mjs
node glossary-tests.mjs
python3 -m unittest -v monitor_tests.py
sh -n dist/collect-processes.sh
sh -n dist/collect-memory.sh
```

The tests exercise the instruction examples, address translation, TLB invalidation and permissions, stack / heap behavior, snapshot parsing, 4 KiB and 16 KiB page sizes, unit conversions and comparison safeguards. The interface has been browser-tested. Live collection and import have also been exercised on an ARM64 Mac by the project owner; broad macOS-version/hardware compatibility remains to be validated.

## Architecture

```text
dist/
  index.html          Application shell
  styles.css          Responsive lab UI
  app.mjs             Interactive simulation controllers
  engine.mjs          Simulation models
  collect-memory.sh   Read-only macOS collector
  mac-command.mjs     Collector command for the clipboard
  mac-engine.mjs      Snapshot parser and comparison logic
  mac-ui.mjs          macOS analysis dashboard
  collect-processes.sh  Read-only process sampler
  process-command.mjs   Clipboard command
  process-engine.mjs    Process and vmmap parsers, identity and growth logic
  process-ui.mjs        Process analysis dashboard
  live-engine.mjs       Live growth and gap logic
  live-ui.mjs           Local monitoring dashboard
tests.mjs
mac-tests.mjs
process-tests.mjs
live-tests.mjs
monitor.py             Loopback server and SQLite collector
monitor_tests.py
```

## Scope and limitations

The simulation is a simplified learning model, not a complete ARM64 CPU or OS emulator. PAC/NX/ASLR examples illustrate concepts; they do not implement real authentication or attack execution. macOS analysis shows reported statistics and approximate page categories, not an exact Activity Monitor reconstruction. A high allocated-memory or swap value is not by itself a memory-pressure or security verdict. Event differences are not reported across different or unknown boot times, invalid timestamps, or decreasing counters.

## Roadmap

- v0.3: Process-level snapshots, history, growth signals and vmmap aggregation (review candidate)
- v0.4: Local automatic monitoring, bounded SQLite history and in-app growth notifications (review candidate)
- v0.5: Repeated bounded allocation experiments, leak/normal controls and validation on more hardware (one preliminary RSS growth experiment documented in v0.4.1)

## 日本語

ARM64・OS・仮想メモリの動きを実験し、macOSの実測統計と結びつける学習・研究プロジェクトです。v0.2の全体メモリ解析を維持し、v0.3ではPID・RSS・VSZの一覧、検索、時系列、履歴保存・再読込、増加傾向、vmmapの領域別権限集計を追加しました。

収集ツールは読み取り専用で、管理者権限は不要です。実測データやプロセス内容をリポジトリへ登録しないでください。計算モデルや防御機構は学習用に簡略化されており、脆弱性やマルウェアの検出器ではありません。

上記の手順でローカル起動でき、テストも依存ライブラリなしで実行できます。


### v0.3 の操作手順

1. Macで `sh dist/collect-processes.sh 5 12` を実行（5秒間隔・12回）。
2. 「プロセス別解析」に全出力を貼り付けるかテキストファイルを読み込む。
3. プロセスを選択し、RSSの時系列と増加傾向を確認。
4. 「履歴を保存」でローカルに保管し、後から同じMacの履歴を読み込む。
5. 自分が管理する対象のPIDを直前に確認し `vmmap -w PID` の出力を取り込む。

RSSが64 MiBかつ25%以上増加した場合は急増、直近4計測が連続増加し合計64 MiB以上なら継続増加と表示します。リークや侵害の断定ではありません。PID・開始時刻・名前・起動時刻で照合しますが、別Macの識別保証はないため混ぜないでください。RSSは共有メモリを含み、VSZは物理使用量ではありません。

手動解析の実測内容はブラウザ内の一時状態に保持し、履歴は明示的にテキストに保存。履歴は最大120件。v0.4の自動監視は別のローカルサーバーで動作します。vmmapはOSの許可範囲内で読み取り専用の出力を解析し、アドレスとパスを結果から除外します。v0.4の自動収集、v0.3の手動取り込み・vmmap集計表示を開発者提供の実機画面で確認しました。[実験002](docs/rss-growth-experiment.md)。生データとの独立した突合や他環境での互換性検証は未実施です。sudoやセキュリティ設定の変更は行わないでください。


### v0.4 リアルタイム監視（macOSのみ）

Python 3.9以上で、プロジェクトのフォルダから `python3 monitor.py` を実行します。以前の静的サーバーが動いていれば Ctrl+C で停止してください。ブラウザで http://127.0.0.1:8765/ を開き、「リアルタイム監視」→「監視開始」を押すと5秒間隔で自動取得します。停止ボタンまたはサーバーを Ctrl+C で終了するまで、ブラウザを閉じても収集が続きます。ポートが使用中なら `python3 monitor.py --port 8766` を使用してください。

履歴はMac内の `~/.jun-memory-lab/history.sqlite3` に自動保存し、最新120件または計測テキスト7.5MBまで保持します（SQLiteの実際のファイル容量ではありません）。履歴は停止中に消去できますが、完全消去を保証する機能ではありません。外部送信・管理者権限・コマンド引数収集は行いません。通知はアプリ内表示のみです。12秒超の計測間隔、起動の違い、プロセス欠測をまたいだ増加判定は行いません。

HTTP API・SQLite保存・停止制御・増加判定は架空データでテスト済み。2026年12月27日、実機での自動収集・制御されたRSS増加の通知を開発者提供の画面で1回確認しました。[実機研究レポート](docs/rss-growth-experiment.md)。手動取り込み・vmmap集計表示も実機1回の観察で確認しました。再起動後の履歴復元、元出力との独立した照合、複数回・他環境での検証は未実施です。従来の手動取り込みと静的サイトは引き続き利用できます。

### v0.4.1 用語集 / Glossary

Select **用語集** in the sidebar or from process/live analysis. Search 31 Japanese/English terms, filter by category and follow related terms. Selected diagrams use illustrative values only. No actual telemetry is required. Search, term links and existing checks are tested; interactive browser verification is still pending.

左メニューまたはプロセス別解析・リアルタイム監視から「用語集」を開くと、31用語の意味・英語表記・具体例・観察ポイント・関連用語を確認できます。一部の用語は図解付き。図の数値は説明用です。検索と関連用語データのテストは実施済み、ブラウザ実機動作は未検証です。
