# ADR 0206: Windows の CI の shard 1 の時間切れ（Issue #348）と、試験の準備の同期（fsync）を減らす

- 日付: 2026-11-29
- 状態: 試験の道具と試験の準備だけを変えた（製品のコード・契約・shard の重みは変えていない）。Linux での計測と、CI のログ（GitHub Actions）の読み取りに基づく。**Windows の CI での確認は未実施**（この変更の後の Windows の CI の結果はまだない）。
- 根拠: Issue #348、PR #347・#350 の CI のログ、ADR 0020（Windows の後始末）、docs/development.md の「試験と CI」。
- 番号: ADR は 0206。未決事項は足していない（設計の意味の変わる判断はない）。

## 何が起きていたか

### CI のログから確かめたこと（計測）

PR #350 の 1 回目（run 46039861039、job 140644532905）と PR #347 の 1 回目（run 46019891949、job 140576504965）の Windows の shard 1 のログを、同じ commit の再実行（成功）と Ubuntu の同じ shard と試験ごとに比べた。

- 時間切れの試験だけが遅いのではない。**同時に動いていた 3 つの試験ファイル（`node --test` は 4 vCPU で 3 ファイルを並べる）が、同じ時間帯にそろって数十秒止まっていた**。
  - #350: 17:18:15 ごろから約 90 秒。`draft-save`（3 件で +13・+42・+28 秒）、`restore-check`（2 件で +47・+37 秒）、`voice-budget`（「送出意図の記録」+12 秒、「再起動の照合」3 件が 20 秒で時間切れ）。
  - #347: 約 60 秒。`live-conversation`（2 件が時間切れ、+7 秒）、`operation-runner`（4 件で +21・+19・+9・+4 秒）、`voice-budget`（「予算到達」1 件が時間切れ、+9・+5・+18 秒）。
- その時間帯の外では、同じファイルの他の試験は再実行と同じ速さだった。再実行・Windows の他の shard・最近の main の run（46239919579）では、このような数十秒の停止は見えなかった（main の run には、平時より 8〜10 秒遅い試験が 2 件あった）。
- 落ちたのは、試験ごとの上限が 20 秒の試験（`voice-rig-test-support.ts` の `TIMEOUT`）だけ。同じ停止に当たった `draft-save`（上限 60 秒）・`restore-check`・`operation-runner`（上限なし）は遅れただけで通った。
- 平時の Windows は、DB を使う試験が Linux より大きく遅い。最近の main の run では、`packages/storage` の `forget-store` の試験が 1 件 1.3〜4 秒（1 件は 11 秒。Ubuntu は 50〜200 ms）。

### Linux で計測したこと

`fsync`・`fdatasync` を数え、遅らせる共有ライブラリ（`LD_PRELOAD`、計測専用でリポジトリには入れない）で、shard 1 の各試験ファイルを 1 つずつ実行した（`--test-isolation=none`、同じ build）。

| 計測                                                    | 結果                                                                                                     |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| shard 1 の 102 ファイルの同期の合計                     | 約 13,100 回                                                                                             |
| 新しいファイルへの全マイグレーション 1 回（閉じるまで） | 同期 34 回、書込み 約 2.8 MB                                                                             |
| 雛形を写した DB での DB worker の起動・停止             | 同期 0 回                                                                                                |
| `forget-store` に 1 回 20 ms の遅れを足す               | 1 件 約 1.2 秒（Windows の CI の平時の 1.3〜2 秒に近い。Windows の同期は 1 回 30〜40 ms ほどと見積もる） |
| `voice-budget` の「再起動の照合」                       | 1 件 約 20 回の同期。1 回 400 ms で約 8 秒、800 ms で 15〜20 秒（時間切れ）                              |

同期が多かった shard 1 のファイルのうち、上位は `calendar-candidate-intake`（1,579 回）・`restore-check`（1,226）・`api-household`（933）・`draft-save`（753）・`forget-store`（649）・`operation-retention`（617）・`voice-budget`（595）。`calendar-candidate-intake`・`api-household` などは、試験ごとに新しいファイルへ全マイグレーションを適用し直し（PR #350 の雛形を使っていなかった）、合成のデータを 1 文ずつ（文ごとに COMMIT）置いていた。

### 原因の切り分け

- 確か（計測）: 時間切れは、shard 1 の試験の途中で数十秒続いた「DB を使う全ファイルの停止」に、上限 20 秒の試験が当たったもの。「再起動の照合」の試験そのものに、実時間で待つ箇所・同期の多い処理の偏りはない（1 件 約 20 回で、他の音声の試験と同じ程度）。停止を説明するには、同期 1 回が 0.8〜1 秒ほどに延びた状態が 1 分以上続く必要がある。
- 確か（計測）: Windows の shard 1 の試験の時間の大半は同期の待ち（約 13,000 回 × 30〜40 ms を 3 ファイルで分ける）で、そのうち 4 分の 1 ほどは試験の準備（全マイグレーションの適用し直し・1 文ずつの挿入）だった。
- 推測（Windows では確かめていない）: 停止は、実行機の OS のディスク（一時ディレクトリ `%LOCALAPPDATA%\Temp` のある C:）への同期と書込みが重なり、ディスクの待ちが一時的に大きく延びたもの。同期の回数と書込みの量を減らすと、停止の起きやすさと長さが下がると見込む。Windows の他の shard より shard 1 で起きやすい理由（静的検査の後で試験が始まること、DB を使う試験の多さ）も確かめていない。

## 決めたこと

1. 試験の準備の同期を減らす。製品のコード・試験の確かめる内容（期待値・上限）は変えない。
   - `apps/core/src/api-test-support.ts` に `copyMigrationsOnlyDatabase(path)`、`packages/storage/src/operation-test-support.ts` に同じ名前の道具を足した。全マイグレーションだけを適用した DB の雛形（store_generation・行なし）をプロセスで 1 つ作り、試験ごとにファイルを写す。既にファイルがあれば（同じ DB を開き直す試験）写さない。試験は写した DB に今までどおり `applyMigrations` を呼ぶ（適用済みの照合だけで、書込みをしない。道具の試験で確かめる）。
   - 書込み接続を直接開いて全マイグレーションを適用していた試験の準備を、これに替えた: `apps/core` の `api-candidates`・`api-household`・`calendar-candidate-intake`・`candidate-alerts`・`candidate-auto-execution`・`candidate-evidence`・`candidate-intake`・`candidate-maintenance`・`forget-service`・`household-ledger`・`household-mail-intake`・`household-receipt-setting`・`mail-candidate-intake`、`packages/storage` の `store-binding`・`retention-store`。
   - 合成のデータを 1 文ずつ置いていた準備を 1 つの transaction にまとめた: `packages/storage` の `seedWorld`（`forget-store`・`memory-store` などの共通の世界。操作の命令は自分で `BEGIN IMMEDIATE` を張り入れ子を拒むので、transaction の外のまま）、`voice-rig-test-support.ts` の端末と会話、`calendar-candidate-intake` の接続・同期の範囲・元情報。
   - マイグレーション自体（版 10 からの移行など）・新しいファイルからの起動を確かめる試験は、これまでどおり雛形を使わない（`operation-retention`・`task-content-migration`・`forget-ledger` の古い版・`restore` など）。
2. 試験の上限（20 秒）は延ばさない。試験を飛ばさない。shard の重み（`scripts/test-shard-weights.json`）は、この変更の後の CI のログがないので変えない（docs/development.md の方法で取り直す）。
3. 一時ディレクトリを Windows の CI の D:（`runner.temp`）へ移すことはしない。Windows の Core はデータディレクトリを本人のプロファイルの外に置くことを断り（`data_dir_outside_user_profile`）、`data-dir-windows` の試験も一時ディレクトリがプロファイルの下にあることを前提にしているため。

## 変更の後に計測したこと（Linux）

| 試験ファイル                | 同期（前 → 後） | 書込み（前 → 後） |
| --------------------------- | --------------- | ----------------- |
| `calendar-candidate-intake` | 1,579 → 251     | 114 MB → 44 MB    |
| `api-household`             | 933 → 247       | 71 MB → 29 MB     |
| `household-mail-intake`     | 517 → 191       | 35 MB → 16 MB     |
| `forget-store`              | 649 → 297       | 34 MB → 30 MB     |
| `store-binding`             | 339 → 163       |                   |
| `memory-store`              | 307 → 147       |                   |
| `candidate-intake`          | 249 → 103       |                   |
| `voice-budget`              | 595 → 525       |                   |

shard 1 の合計は約 13,100 回から約 9,800 回（約 25% 減）。Windows の同期を 1 回 30〜40 ms とすると、shard 1 の同期の待ちが合計で約 100〜130 秒（3 ファイルの並行で 30〜45 秒ほど）減る見込み（推測）。他の shard の `candidate-evidence`（約 2,000 → 650）・`candidate-auto-execution`（約 1,070 → 270）・`api-candidates`（約 380 → 180）も減った。

## 残ること

- **Windows の CI での確認は未実施**。この変更の後に Windows の shard 1 が続けて通るか、数十秒の停止が出なくなるか（出ても短くなるか）を CI のログで確かめる。停止がまた起きたら、同じ方法（同時に動いていたファイルの試験の時間を、再実行・Ubuntu と比べる）で時間帯と影響を記録する。
- Core を新しいデータディレクトリで起動する試験（`startEventCore`・`draft-save`・`restore-check` など）は、起動のたびに全マイグレーションを適用する（1 回 34 回の同期・約 2.8 MB）。Core の起動は既にある DB と新しい DB で扱い（store_generation の出所・時計の状態ファイル・台帳のファイル）が違うため、雛形を写す形にはしていない。減らすなら、新しい DB と同じ扱いになることを確かめてから行う。→ ADR 0219 で、Core の起動の各段階を確かめたうえで、DB の名前で始まるファイルと復元の差し替えの記録が無いデータディレクトリにだけ、全マイグレーションだけの雛形を写すようにした（製品のコードは変えていない）。
- 停止の原因（ディスクの待ち）は推測のまま。Windows の CI で同期の時間を直接測る（たとえば試験の中で同期の前後の時刻を記録する）ことは、この作業ではしていない。
- B04〜B07 の模擬証拠の `source_sha256` は、統合の実行器が読み込む `apps/core/src/api-test-support.ts`（B04〜B07）・`voice-rig-test-support.ts`（B05・B06）を含むので、この変更で現行ソースと合わなくなる（`pnpm run evidence:check`）。PR の CI の必須条件ではない（ADR 0085）。macOS の CI の artifact から取り込み直す。
