# 統合試験

B00 では期待遷移と故障点（`fault-points.json`）、証拠の形式（`test-evidence.schema.json`）を定義しました（ADR 0011）。実行器は対象の実装へ接続します。
まず B04 の X01〜X11。次に B07 の予算（X18・QA42・QA20・X53 と同時予約・月替わり・失敗・精算の重複）。QA41〜QA45 は設計 09 の対応工程で実行します。
模擬 provider の受信記録を Core 再起動と一緒に消さないでください。

実機の記録は `evidence-<工程>-<端末>.json`（`kind: real_device` だけ）です。B01 は `evidence-b01-macos.json`、B02 は本人の確認の後に `evidence-b02-macos.json` を作ります（手順と case_id は [docs/b02/device-check.md](../../docs/b02/device-check.md)）。X60 相当の故障注入（プロセスの強制終了）は `packages/storage/src/crash-recovery.test.ts` にあり、電源断の試験ではありません。

## B04-06・07 の実行器

`pnpm run build` の後、`node --test tests/integration/b04.test.mjs` で X01〜X11 の全ケース（X10 は工程の仕組みだけ）、外部の下書きの保存の X05（送出の後）・X06・X07・X08、QA27 の 3 経路（予定・用事・下書き）と全経路の権限・期限、QA28 を確認できます。`pnpm test` / `pnpm run check` にも含みます。23 ケース × 固定 seed 3 個 = 69 回を、関門と異なる順序で実行します。

`b04-cases.mjs` が故障を注入し、`b04-support.mjs` が provider の受信記録（操作・試行・step・回数）と DB の状態履歴・承認・試行・outbox を突き合わせます。下書きの保存のケースは、provider の真の下書き（宛先・件名・本文・返信元・目印）と確定 intent の hash も照合します。期待値は `fault-points.json` の手書きの値だけです。実行器は失敗や未登録のケースを無視しません。

`evidence-b04-simulated.json` は `kind: simulated` の観測結果です。実機のファイルと区別し、`source_sha256` で基点コミットに加えた検査対象の差分も特定します。対象は実行器（`b04*.mjs`）が実際に読み込むファイル・解決に使った package.json・期待値と fixture だけで、import を機械的に辿って集めます（`scripts/b04-evidence-sources.mjs`）。記録方法・完了条件・制限は [B04 の完了判定](../../docs/b04/README.md)、実機は [device-check.md](../../docs/b04/device-check.md) を参照してください。X10 全体は B14、表示の移動は B05 です。QA27 の下書きの保存は B04-07 で模擬で実施しました（実機・本物の OS 確認ダイアログ・Electron の画面の操作は未実施）。

## 証拠の現在性（ADR 0085）

`kind: simulated` は **記録した commit で観測した** という意味です。現在の main や PR のソースで再現したこと、実機・実 API・実請求の合格を意味しません。`source_sha256` は、その観測の対象になったファイルの内容を記録したものです。

- PR の CI は、実行器を回して手書きの期待値と一致すること（G2/G5）と、`tests/test-map.json` の構造・参照・期待値の整合を検査します。コミット済み証拠の hash が現在の木と一致すること（G1/G4）は必須にしません。
- `pnpm run evidence:check` が、コミット済み証拠の `source_sha256` と現行ソースの対象一覧・hash の完全一致を検査します。これは工程の完了時と main の freshness の確認で実行し、PR の必須チェック（`Verify (<os>)`・`Public content / secrets`）とは分けます。
- 通常の PR の CI の macOS の既存 shard 1（B06）・shard 2（B07・B12）・shard 3（B04・B13）・shard 4（B05・B11）が証拠を生成して artifact に残します（追加の macOS job は作りません）。工程の完了時など明示的に作り直すときは `Simulated evidence (macOS)` を手動で実行します。main の記録の更新は、artifact を人が取り込む PR または定期の作業で行います（[開発手順](../../docs/development.md)）。

main への push・週 1 回の schedule・手動の `evidence-freshness.yml` が、読み取りだけで `pnpm run evidence:check` を実行し、不一致を job summary に出します。更新は次の順で行います。

1. その commit の CI の macOS shard 1〜4 の artifact（`simulated-evidence-b04-<sha>`・`simulated-evidence-b05-<sha>`・`simulated-evidence-b06-<sha>`・`simulated-evidence-b07-<sha>`・`simulated-evidence-b11-<sha>`・`simulated-evidence-b12-<sha>`・`simulated-evidence-b13-<sha>`）を取得します。schedule・手動のときは、直近の main の CI の artifact を使うか、`Simulated evidence (macOS)` を実行して作り直します。
2. ワーカーが `tests/integration/` へ取り込み、`pnpm run evidence:check` を通す PR を作ります。
3. 手動で作り直すときは `Simulated evidence (macOS)` を実行します。

bot PR・`contents: write` は作りません。freshness は必須チェックではないので、main の記録が一時的に古い間も PR のマージは止まりません。

## B07-06 の実行器

`pnpm run build` の後、`node --test tests/integration/b07.test.mjs` で、予算の門（`apps/core` の `BudgetGate`）・DB worker・一時ディレクトリの DB・模擬の有料 provider をつないだ 18 ケース（X18 の同時の予約・超過枠・追加予約、QA42 の受付の上限・usage の重複と欠落・timeout・月替わり・M 超過の保留・承認のない超過枠・音声の予算から融通しない、QA20 の単価の境界と上限が不明、X53 の自発の枠、設定ファイルの実行時の読み込み、失敗・精算の重複・再起動の照合）を確認できます。`pnpm test` / `pnpm run check` にも含みます。18 ケース × 固定 seed 3 個 = 54 回を、関門と異なる順序で実行します。

`b07-cases.mjs` が各ケースを実行し、`b07-support.mjs` が予約の行（SQL で直接読む）と provider の受信の記録・真の usage を突き合わせます。期待値は `b07-expectations.json` の手書きの値だけで、合成の通貨 XTS と縮めた上限だけを使います（個人の金額・単価・為替は入れない）。実行器は失敗や未登録のケースを無視しません。

`evidence-b07-simulated.json` は `kind: simulated` の観測結果で、`source_sha256` の対象は実行器が読み込むファイルだけです（`scripts/b07-evidence-sources.mjs`。B04 と共通の集め方は `scripts/evidence-sources.mjs`）。`simulated` は記録した commit での観測を意味し、現在のソースを保証しません（上の「証拠の現在性」と ADR 0085）。記録方法・完了条件・制限は [B07 の完了判定](../../docs/b07/README.md) を参照してください。実 API・実請求・実機・HTTP の経路・画面は未実施で、実請求の照合は B15 です。

## B05-07 の実行器

`pnpm run build` の後、`node --test tests/integration/b05.test.mjs` で、端末側（デスクトップの `VoiceController`・`DesktopDeviceController`・模擬の音声レンダラーと合成の PCM）と中枢側（`VoiceControl`・DB worker・予算の門・模擬の Live の provider・会話の処理）を、1 本の手で進める時計でつないだ 16 ケース（X13・X14・X25・X27・X30・X49・X51・X58・QA24・QA41・QA43）を確認できます。`pnpm test` / `pnpm run check` にも含みます。16 ケース × 固定 seed 3 個 = 48 回を、関門と異なる順序で実行します。

`b05-world.mjs` が世界（端末と中枢のつなぎ。HTTP・WSS・Electron・マイク・WebRTC・実 API は通さず、中枢の入口を直接呼ぶ）、`b05-conversation.mjs` が会話の処理のつなぎ、`b05-cases*.mjs` がケース、`b05-observe.mjs` が観測の共通部品、`b05-support.mjs` が突き合わせの規則（端末が送った命令の世代の後退・存在しない Live の開始・provider 自身の真の使用時間と精算の食い違い・送出意図のある予約の解放・音声の枠の上限）です。期待値は `b05-expectations.json` の手書きの値だけで、実装の処理から作りません。実行器は失敗や未登録のケースを無視しません。

`evidence-b05-simulated.json` は `kind: simulated` の観測結果で、`source_sha256` の対象は実行器が読み込むファイルだけです（`scripts/b05-evidence-sources.mjs`。B04・B07 と共通の集め方は `scripts/evidence-sources.mjs`）。記録方法・完了条件・既知の未了は [B05 の完了判定](../../docs/b05/README.md) を参照してください。実機・実 API・実請求は未実施（#132・#133）で、模擬の時間は T04 の実測ではありません。

## B06-09 の実行器

`pnpm run build` の後、`node --test tests/integration/b06.test.mjs` で、保存期限の掃除（`apps/core` の `RetentionSweeper`）・記憶と忘却の命令（DB worker）・忘却の Core の経路（`ForgetService`。忘却の公開ゲートは製品では閉じたままで、試験の組み立てで開いた関数を渡す）・バックアップと復元（`startCore`・`runBackupSetup`・`runRestoreRun`）・記録しない会話（製品の Core の HTTPS の流れの経路と保存境界の保持者、音声の制御の模擬の組み立て）をつないだ 6 ケース（X15・X16・X17・X44 と QA34）を確認できます。`pnpm test` / `pnpm run check` にも含みます。6 ケース × 固定 seed 3 個 = 18 回を、関門と異なる順序で実行し、忘却と遅着の順序も seed で入れ替えます（遅着が先・忘却が先の両方を観測しないと証拠を書きません）。

`b06-support.mjs` が合成のデータ鍵での封筒・合成の目印・目印の探し方（平文は DB・WAL・台帳の別ファイル・バックアップ・ログ・知らせ・応答から、暗号文のバイト列は DB・WAL・復号したバックアップの中身から）、`b06-cases.mjs` がケース、`b06-expectations.json` が手書きの期待値です。期待値は実装の処理から作りません。実行器は失敗や未登録のケースを無視しません。

`evidence-b06-simulated.json` は `kind: simulated` の観測結果で、`source_sha256` の対象は実行器が読み込むファイルだけです（`scripts/b06-evidence-sources.mjs`。集め方は B04・B05・B07 と共通の `scripts/evidence-sources.mjs`）。通常の CI では macOS の shard 1 が生成して artifact に残します。記録方法・完了条件・未実装と未実施の一覧は [B06 の完了判定](../../docs/b06/README.md) を参照してください。実機の Mac mini での実際のバックアップと鍵の復元・実 API・実請求は未実施（B15）です。

## B12-06 の実行器

`pnpm run build` の後、`node --test tests/integration/b12.test.mjs` で、本物の Core（`startCore`。発言の HTTPS の経路・調査の受付器と実行器・DB worker・予算の門・保存期限の掃除のゲート・完了の候補の作成）に、模擬の検索（Brave の形）・公開ページ・要約のモデル（Gemini の形）を 1 つの 127.0.0.1 の HTTPS サーバー（模擬の TLS の鍵）でつないだ 22 ケースを確認できます。調査の依頼の発言（「〜について調べて」）から完了の気づき（`research_done`）までを通し、正常（出典つきの要約）・0 件・取得の失敗の混在・プライベートな宛先へのリダイレクトと内向きの名前解決の拒否・検索の 429・要約の形の壊れた出力・取得した集合に無い出典・本文の中の指示・予算の門が検索と要約をそれぞれ断る・結果不明で再送しない・同じ要求のロック・記録しない会話・Core の強制終了の後の回復（検索・要約・1 ページ目・2 ページ目の途中）・完了の再通知・保持の期限（7 日）での削除・孤児（発言の記録が無い受付）の取消と同じ要求の再送での引き取り・同じデータディレクトリの 2 つ目の Core の拒否を見ます。`pnpm test` / `pnpm run check` にも含みます。22 ケース × 固定 seed 3 個 = 66 回を、関門と異なる順序で実行します。

`b12-support.mjs` が模擬の Web（受信の記録・応答の保留と切断・名前解決の表・接続しようとしたアドレスの記録）・時計（予算の門は 2030 年の合成の時刻、Core は実時刻。保持の期限のケースは試験が進める差を Core の時計と掃除の job の単調な時計に足し、定期の掃除を試験が回す）・予算の設定（合成の通貨 XTS）・Core の組み立て・目印の探し方、`b12-cases.mjs` がケース、`b12-child.mjs` が再起動のケースの子プロセス（Core を起動して依頼を送り、外部への要求の途中で強制終了される）、`b12-expectations.json` が手書きの期待値です。合成の目印（検索語・URL のホスト名とパス・検索結果の題と抜粋・本文の先頭と末尾・鍵）を、データディレクトリ（DB・WAL・状態ファイル。実行中と停止の後）・Core のログ（子プロセスを含む）・要約の要求の本文から探します。保存してよい値（検索語・抜粋に入る本文の先頭）が見つかることを陽性の対照にします。期待値は実装の処理から作りません。実行器は失敗や未登録のケースを無視しません。

`evidence-b12-simulated.json` は `kind: simulated` の観測結果で、`source_sha256` の対象は実行器が読み込むファイルだけです（`scripts/b12-evidence-sources.mjs`。集め方は B04〜B07 と共通の `scripts/evidence-sources.mjs`）。通常の CI では macOS の shard 2 が生成して artifact に残します。記録方法・完了条件・未実施の一覧は [B12 の完了判定](../../docs/b12/README.md) を参照してください。実 API・実サイト・実請求・実機・調査の画面は未実施です。

## B11 の実行器（気づき、ADR 0217）

`pnpm run build` の後、`node --test tests/integration/b11.test.mjs` で、本物の Core（`startCore`。発言と気づきの HTTPS・WSS の購読・OAuth の接続の作成とループバックの戻り先・同期の走査と周期の起動・予定の重複の取り込み・根拠の取り直し・気づきの OS 通知の判定・保存期限の掃除・DB worker）に、模擬の Google（Calendar・Gmail の API を 1 つの 127.0.0.1 の HTTPS サーバー（模擬の TLS の鍵）で受ける）と合成の値を返す OAuth の提供元の口をつないだ 12 ケースを確認できます。製品の経路で接続してカレンダーを選び、予定の重複の候補の生成（初回取り込みは一覧だけ・2 回目以降は OS 通知を 1 回）→ 一覧 → 根拠を見る（有効・提供元で削除・取得範囲外・取り直せない）→ 再同期・再接続（端末の購読の張り直し・同じ口座の再認可・接続の作り直し）で二重に作らない → スヌーズの後の再通知を 1 回 → 再起動の後も出さない → 記録しない会話の間は作らない → 忘却での物理削除 → 保持の定期の掃除を見ます。`pnpm test` / `pnpm run check` にも含みます。12 ケース × 固定 seed 3 個 = 36 回を、関門と異なる順序で実行します。

`b11-support.mjs` が模擬の Google（受信の記録・同期の走査と取り込みの読み直しの区別・`events.get` の失敗・取り込みの応答の保留）・OAuth の提供元の口・時計（実時刻に試験が進める差を足す。掃除の job の単調な時計にも同じ差）・Core の組み立て・目印の探し方、`b11-world.mjs` が世界（Core の起動し直し・OAuth の経路・取得対象の選択・購読・OS 通知の設定）、`b11-cases.mjs` がケース、`b11-expectations.json` が手書きの期待値です。Core の中の Google の connector は製品の送信の口のまま、接続先と信頼する証明書だけを模擬のサーバーへ向けます（`CoreSyncOptions.google.transport`）。合成の目印（予定の題・本文・場所・参加者・トークン・口座のアドレス・口座の ID・予定の ID）を、データディレクトリ（DB・WAL・状態ファイル。実行中と停止の後）・Core のログ・一覧の応答から探します。保存してよい値（予定の ID・口座の ID）が見つかることを陽性の対照にします。期待値は実装の処理から作りません。実行器は失敗や未登録のケースを無視しません。

`evidence-b11-simulated.json` は `kind: simulated` の観測結果で、`source_sha256` の対象は実行器が読み込むファイルだけです（`scripts/b11-evidence-sources.mjs`。集め方は共通の `scripts/evidence-sources.mjs`）。通常の CI では macOS の shard 4 が生成して artifact に残します。記録方法・完了条件・未実施の一覧は [B11 の完了判定](../../docs/b11/README.md) を参照してください。実 API・実 OAuth・実機（Electron の OS 通知の表示）・実データは未実施です。

## B13 の実行器（許可済みの自動操作・取り消し・安全停止、ADR 0218）

`pnpm run build` の後、`node --test tests/integration/b13.test.mjs` で、本物の Core（`startCore`。HTTPS・WSS の購読・実行担当・保存期限の掃除・安全停止の知らせ・抽出の結果の入口・DB worker）に、`packages/connectors` の模擬の提供元（127.0.0.1 の HTTP、状態は Core と別のディレクトリ）を製品のアダプター（`mockMailPorts`）でつなぎ、抽出の結果の入口（`CoreHandle.candidateIntake.mail`）から、判定表 → 方針による自動承認 → 最終ガード → 実行 → 自動実行の一覧 → 取り消しを 1 回 → 利用者の編集を上書きしない取り消しの拒否 → 大量反復・同じ対象の反復での安全停止とその知らせ → 1 つの対象に 1 回だけ → メールの中の指示で権限が増えない → 結果不明を自動で再送しない、を通します。初回取り込み・根拠不足・関連解析未完了・取消済みの候補から自動変更しないことも確かめます。14 ケースを固定 seed 3 個で並べ替えて 42 回実行し、手書きの期待値（`b13-expectations.json`）と照合します。

`b13-support.mjs` が Core と模擬の提供元の組み立て（方針・本人が割り当てたラベル・下書きの本文を作る口は試験の組み立てだけが渡す）・状況づくり（同期したメールの元情報・依頼・関連解析の行を SQL で置く。製品の口が無い。U970）・観測（判定の結果・DB の行・経路の応答・安全停止の知らせ・模擬の提供元の真の結果・ログの目印）、`b13-cases.mjs` がケースです。故障注入は B04 と同じ `FaultInjector`（送出意図の後の停止・応答の喪失）です。

`evidence-b13-simulated.json` は `kind: simulated` の観測結果で、`source_sha256` の対象は実行器が読み込むファイルだけです（`scripts/b13-evidence-sources.mjs`。集め方は共通の `scripts/evidence-sources.mjs`）。通常の CI では macOS の shard 3 が生成して artifact に残します。記録方法・完了条件・未実施の一覧は [B13 の完了判定](../../docs/b13/README.md) を参照してください。実 API（Gmail・Google Calendar・Microsoft）・実機（Electron の画面・状態欄の安全停止の表示）・実データは未実施です。
