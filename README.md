# jun-memory-lab

**Interactive ARM64, virtual memory, and OS security lab with read-only macOS memory analysis.**

An educational systems-security project that combines interactive simulations with analysis of real macOS memory statistics. Built with vanilla JavaScript and no frontend dependencies.

## Current version: v0.2

| Module | What you can investigate |
| --- | --- |
| ARM64 | Step through LDR, ADD, STR, BL and RET; observe registers, PC, and memory |
| Virtual memory | Explore page translation, MMU, permissions, process isolation, ASID-aware TLB hits and misses |
| Stack / heap | Visualize function frames, stack pointer changes, first-fit allocation and release |
| Memory protection | Conceptual models of bounds checking, NX, ASLR and PAC |
| macOS analysis | Inspect physical page categories, page size, compressed memory, swap, and cumulative VM counters |
| Snapshot comparison | Compare two measurements, including byte changes and event rates when timestamps and boot metadata are compatible |

## Run locally

Requirements: a modern web browser and Python 3 for a local static server (or any equivalent static server).

```sh
git clone https://github.com/junya17/jun-memory-lab.git
cd jun-memory-lab
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8000/ in your browser. The interface is in Japanese.

### Measure memory on macOS

Use the macOS analysis tab to copy the collection command, or run:

```sh
sh dist/collect-memory.sh
```

Copy the output into the application's import field. No sudo, network connection, third-party dependencies, or access to raw process memory is required by the collector. The collector reads aggregate system statistics via `vm_stat`, `sysctl`, and `memory_pressure -Q` (if available).

For a comparison, set the first measurement as the baseline and import a second measurement from the same Mac. Data stays in the active browser page; imported measurements are not persisted or sent to a server. The sample data included in the source is synthetic.

## Verification

Node.js 20+ is recommended for running the dependency-free checks.

```sh
node tests.mjs
node mac-tests.mjs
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
tests.mjs
mac-tests.mjs
```

## Scope and limitations

The simulation is a simplified learning model, not a complete ARM64 CPU or OS emulator. PAC/NX/ASLR examples illustrate concepts; they do not implement real authentication or attack execution. macOS analysis shows reported statistics and approximate page categories, not an exact Activity Monitor reconstruction. A high allocated-memory or swap value is not by itself a memory-pressure or security verdict. Event differences are not reported across different or unknown boot times, invalid timestamps, or decreasing counters.

## Roadmap

- v0.3: Process-level memory statistics
- v0.4: Time-series monitoring
- v0.5: Investigate potential memory-leak indicators
- v0.6: Study process memory maps and protection attributes

## 日本語

ARM64・OS・仮想メモリの動きを実験し、macOSの実測統計と結びつける学習・研究プロジェクトです。v0.2ではページサイズ、物理ページ、圧縮、スワップ、累積イベントなどを可視化し、2回の計測を比較できます。

収集ツールは読み取り専用で、管理者権限は不要です。実測データやプロセス内容をリポジトリへ登録しないでください。計算モデルや防御機構は学習用に簡略化されており、脆弱性やマルウェアの検出器ではありません。

上記の手順でローカル起動でき、テストも依存ライブラリなしで実行できます。
