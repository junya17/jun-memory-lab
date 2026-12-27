# Controlled RSS growth experiment / RSS増加検知実験

**Date:** 2026-12-27 (JST)  
**Project:** jun-memory-lab v0.4.1  
**Status:** PASS — one observed macOS run, limited scope

## 1. Objective

Verify that the local monitor detects deliberate, bounded RSS growth in a known process. This is a simulation of retained allocations, **not a genuine memory leak, malware specimen or intrusion test**.

## 2. Setup and reproducibility

- Environment: project owner's Mac running macOS; exact hardware, OS and Python versions were not recorded for this run.
- Monitor: local Python server, 5-second nominal sampling interval.
- Target: a separate, controlled Python process started by the project owner.
- Allocation: six 32 MiB blocks, spaced four seconds apart; maximum additional payload 192 MiB. Retain allocations for the duration of the experiment, then exit normally.
- Criterion: the monitor displays a growth notification for the controlled process. In v0.4.1, sustained growth means four successive observations strictly increase, with at least 64 MiB net growth; a jump means the last interval increases by at least 64 MiB and 25%.

Start the local monitor from the project root:

```sh
python3 monitor.py
```

Open http://127.0.0.1:8765/ and press **監視開始** in **リアルタイム監視**. Then run the following in another terminal, with sufficient available memory and no previous experiment running. Stop with Ctrl+C if necessary. Use the printed PID to identify the process in the monitor.

```python
import os
import time

memory = []
print("PID:", os.getpid(), flush=True)
time.sleep(10)

for i in range(6):
    memory.append(bytearray(b'x') * (32 * 1024 * 1024))
    print(f"{(i+1)*32} MiB", flush=True)
    time.sleep(4)

time.sleep(20)
```

The process holds at most 192 MiB of **additional payload** (interpreter and allocation overhead are separate). It exits normally; the OS reclaims its memory. Do not use an unbounded loop. The sampling phase can affect the observed differences, so an identical notification is not guaranteed on every run.

## 3. Results

| Item | Observation |
| --- | --- |
| Test process | Controlled Python allocation program |
| Planned maximum additional payload | 192 MiB |
| Notification shown | Sustained growth / 継続増加 |
| Displayed RSS growth | +129.2 MiB |
| Detection criterion | PASS (one observed run) |

Evidence: the project owner supplied a screenshot of the live dashboard on 2026-12-27 showing the growth notification for the controlled Python process. The screenshot, raw system logs, SQLite file, PID, other process details and device identifiers are intentionally not published. The RSS figure is the app's displayed notification, **not** an independently reconstructed peak or total allocation value. The chart in that screenshot showed a different selected process and is not used as evidence of Python's RSS trajectory.

## 4. Interpretation and limitations

The notification supports the claim that sampling, process identification and the sustained-growth rule work together for this controlled case on one Mac. The additional test payload (192 MiB) is not directly comparable to the notification's RSS delta over its latest observation window.

The test does not establish leak detection accuracy, false-positive or false-negative rates, malware detection, long-term retention behavior, vmmap compatibility, or compatibility across different macOS versions. RSS includes shared pages; memory allocation, caching, compression, and sampling timing can change measurements. Raw RSS history was not independently inspected for this run.

## 5. Follow-up experiments

- Repeat the same bounded workload and record the number of detections and misses.
- Run a stable allocation control and a repeated allocate/free control; compare false alarms.
- Test process restart, missing observations and elapsed time to alert.
- Verify stored history after restarting the monitor, and test vmmap separately.
- Record OS/Python versions in future experimental notes, while excluding private telemetry.

---

## 日本語

### 目的

自分のMacで、意図的に一定量のメモリを確保するPythonプログラムを実行し、監視アプリがRSSの継続増加を検知できるか検証した。実際のメモリリークやマルウェアを発生させる実験ではない。

### 実験条件

- 計測間隔：5秒（設定値）
- 追加確保：32 MiB × 6回、4秒間隔、最大192 MiB
- 対象：実験専用のPythonプロセス。終了時にOSがメモリを回収する。
- 判定ルール：直近4観測が連続して増加し、その間のRSS増加が64 MiB以上なら継続増加と表示する。
- 実施環境：開発者本人のmacOS実機。詳細なOS・機種・Pythonバージョンは今回未記録。

上のコードで再現できる。既存の実験プロセスが終了しており、十分なメモリがあることを確認してから実行する。監視画面の「監視開始」を押し、出力されたPIDで実験プロセスを探す。

### 結果

| 項目 | 結果 |
| --- | --- |
| 追加確保量の設定上限 | 192 MiB |
| 通知表示 | 継続増加 |
| 通知されたRSS増加量 | +129.2 MiB |
| 今回の検知 | PASS（実機1回の観察） |

ユーザー提供の画面キャプチャにより、実験用Pythonプロセスの増加通知を確認した。公開するのは実験条件と通知の集計値だけとし、実測ログ、元の画像、PID、他プロセスの情報、保存データベースは公開しない。画面右側のグラフは別のプロセスなので、PythonのRSS時系列の証拠には使用しない。

### 考察

設定上限192 MiBと通知上の+129.2 MiBは異なる尺度（実験の追加確保量と直近観測区間のRSS変化）なので、単純比較で検知率は求められない。今回確認できたのは、制限付きのメモリ増加を1台のMacで検知できたこと。リーク・侵害・マルウェアの検出性能や、他機種での再現性を証明したわけではない。

今後は安定したメモリ消費と確保・解放を繰り返す正常系を対照に、複数回の検出率、誤通知率、検知までの時間を調べる。履歴の再起動後復元やvmmapについても別途検証する。

---

## Experiment 002: Manual collection and vmmap parsing / 手動収集・vmmap解析実験

**Date:** 2026-12-27 (JST)  
**Project:** jun-memory-lab v0.4.1  
**Status:** PASS — one observed manual collection and vmmap import, limited scope

### Objective and procedure

Verify that the manual process collector and the vmmap region parser can accept real macOS output and display aggregated region types and access permissions.

1. On the same Mac, run the existing read-only collector from the project directory. To avoid pasting the entire shell script into zsh, run the script with `sh`. Pipe results to the local clipboard if desired:

   ```sh
   sh dist/collect-processes.sh 5 12 | pbcopy
   ```

2. Paste into the manual process history input and import. Select a process you own or are authorized to inspect, and verify its current identity/PID.
3. Run `vmmap -w PID` with the actual PID (no sudo or security configuration changes), optionally piping output to `pbcopy`. Paste into the dedicated vmmap input and click the region analysis button. Keep raw output private.

The owner used the manual collection workflow and then imported vmmap output for a selected browser-rendering process, according to the conversation. The parser does not independently bind imported vmmap text to the selected process, and the PID is not independently confirmed here.

### Observations

| Item | Observation |
| --- | --- |
| Manual collection history displayed | 12 snapshots |
| vmmap recognized region rows | 13,294 |
| Unsupported rows reported | 0 (within the parser's detectable range) |
| Region and permissions table | Displayed successfully |
| Import and aggregation display | PASS (one observed run) |

Examples of region labels and current / maximum protections displayed:

| Region | Current | Maximum | Interpretation |
| --- | --- | --- | --- |
| `__TEXT` (one group) | `r-x` | `r-x` | Read/execute, not writable in the reported current permissions |
| `__LINKEDIT` | `r--` | `r--` | Read-only in the reported permissions |
| Stack | `rw-` | `rwx` | Currently writable and not executable; maximum differs |
| Memory Tag 255 (some groups) | `---`, `rw-`, or `rwx` | `rwx` | Same label appears with different current permissions |

These are examples of displayed groups rather than a complete inventory. Tag numbers are labels reported by vmmap; their specific allocation purpose is not established by this test. They should not be confused with ARM Memory Tagging Extension (MTE) values.

### Interpretation and limitations

The evidence consists of project-owner screenshots showing successful import and aggregation. It confirms that the supported parser and UI handled one real macOS output and reported access permissions. Region rows are not individual pages; aggregated virtual address-range lengths do not measure physical RAM or RSS.

A report of zero unsupported rows means no unsupported rows were detected by the parser's heuristic. It is not proof of complete parsing or independent correctness of every row. No raw output was retained in the public report, and parsed region counts, address lengths, or permission values were not independently compared with the source text. The presence of `rwx` alone is not evidence of a vulnerability; maximum protection is not current protection and does not guarantee any future permission change. No attacks or permission modifications were attempted. OS version, device model, and cross-version compatibility for this run are unverified.

The screenshots, raw vmmap output, process list, PID, addresses, paths, exact per-region sizes and identifiers remain private. Only coarse experiment-level counts and selected permission examples are published.

### 日本語

**目的:** macOS実機で手動プロセス収集とvmmapの出力を取り込み、領域種別と現在／最大権限の集計表示ができるか検証した。

**手順:** 上記の読み取り専用収集スクリプトを実行し、5秒間隔・12回の結果を取り込んだ。その後、自分が所有、または調査を許可された実行中の対象プロセスを選び、vmmapの出力を専用欄に貼り付けて解析した。sudoやOSの保護機能変更は行わない。対話ではブラウザ描画プロセスを選択したが、取り込まれたvmmapの対象PIDはアプリで独立に照合していない。

**結果:**

| 項目 | 結果 |
| --- | --- |
| 手動収集 | 12計測の取り込み成功 |
| vmmap集計領域行数 | 13,294 |
| 未対応行 | 0（検出可能な範囲） |
| 領域・権限の表示 | PASS（実機1回の観察） |

- `__TEXT` の一部は現在権限 `r-x`、`__LINKEDIT` は `r--` と表示。
- Stack は現在 `rw-`、最大 `rwx` と表示され、現在は実行不可。
- Memory Tag 255は同じ分類でも現在権限が異なるグループに分かれて表示された。タグ番号の用途詳細は未同定であり、ARM MTEとは区別する。

**考察:** 実機の出力を解析して表示できたことを開発者提供の画面で確認した。13,294は領域行数であり物理ページ数ではない。ゼロ未対応行はパーサーが検出した範囲に限られ、全行の完全性を保証しない。仮想容量は物理RAM使用量とは別で、`rwx`の存在だけで脆弱性と判断しない。現在権限と最大権限を区別して観察する意義がある。

**未検証:** 生データとの独立した突合、対象PIDの厳密な照合、複数プロセス・OSバージョンでの再現性、タグ番号の詳細な用途同定。元画像、実測プロセス一覧、PID、アドレス、パス、生のvmmap出力、個別の正確な容量値は公開しない。

次回は、既知のテストプロセスでの再現、異なるプロセス間の権限比較、タグ分類や集計値の独立照合を行う。
