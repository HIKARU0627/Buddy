# B11 の完了判定（統合試験の時点）

B11（#23、気づき。子 #271・#283）について、模擬の統合試験と証拠を記録します。**B11 は完了していません。** 予定の重複の気づきの生成から、一覧・根拠を見る・状態の変更・OS 通知の知らせ・スヌーズの後の再通知・保持の定期の掃除までは、本物の Core と模擬の Google（127.0.0.1 の HTTPS）の範囲で観測できました。**実 API（Google Calendar・Gmail）・実 OAuth・実機（Electron の OS 通知の表示・ロック中の抑止、macOS と Windows の中枢）・実データは未実施**です。B11 を閉じるかは本人の判断です（下の「未実施・残る判断」）。

根拠は設計 01・04・11 §4・06 の B11 行と、それを引用した ADR 0073・0115〜0120・0130〜0132・0194・0196・0199・0201・0207・0216。この作業では原本を新しく読んでおらず（手元に無い）、既存の ADR と契約の fixture に取り込み済みの規則だけを使いました。設計 09 の B11 の試験 ID も手元に無いので、`tests/test-map.json` は X12 だけを観測した範囲で更新しました。既存の判断は変更していません。

## 子作業と範囲

| 工程   | 内容・根拠                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B11-01 | 候補と通知の契約（`CandidateSnapshot`・`notification_key`・OS 通知の既定 OFF）。[ADR 0073](../adr/0073-b11-01-candidates-and-notifications.md)                                                                                                                                                                                                                                                                 |
| B11-02 | 表示順と行の文・状態と根拠の判定・予定の重複と通知の識別子。[ADR 0115](../adr/0115-b11-02-candidate-order-and-row-text.md)〜[ADR 0117](../adr/0117-b11-02-schedule-overlap-and-notification-key.md)                                                                                                                                                                                                            |
| B11-03 | 候補の保存。[ADR 0118](../adr/0118-b11-03-candidate-storage.md)                                                                                                                                                                                                                                                                                                                                                |
| B11-04 | 取り込み・保守・経路・本人のタイムゾーン・予定の重複の入口・根拠の取り直し。[ADR 0119](../adr/0119-b11-04-candidate-intake.md)・[0120](../adr/0120-b11-04-candidate-maintenance.md)・[0130](../adr/0130-b11-04-candidate-access-paths.md)・[0131](../adr/0131-b11-04-candidate-zone-source.md)・[0194](../adr/0194-b11-04-candidate-intake-entry.md)・[0201](../adr/0201-b11-04-candidate-evidence-refetch.md) |
| B11-05 | 画面・OS 通知・自動実行の結果・スヌーズの再通知。[ADR 0132](../adr/0132-b11-05-candidate-screen.md)・[0196](../adr/0196-b11-05-candidate-os-notification.md)・[0199](../adr/0199-b11-05-candidate-auto-action-undo.md)・[0207](../adr/0207-b11-05-candidate-snooze-reminder-alert.md)                                                                                                                          |
| 保持   | 気づきの保守と保持を定期の掃除の job につなぐ。[ADR 0216](../adr/0216-candidate-and-research-retention-in-periodic-sweep.md)                                                                                                                                                                                                                                                                                   |
| 統合   | 下記の統合試験・模擬の証拠・CI での生成・対応表。[ADR 0217](../adr/0217-b11-candidate-integration-and-evidence.md)                                                                                                                                                                                                                                                                                             |

統合試験は部品を直接呼ぶのではなく、本物の `startCore` に模擬の Google と合成の値を返す OAuth の提供元の口を渡し、製品の OAuth の経路で接続し、本人の選択の経路でカレンダーを選んでからつなぎます。Core の中の Google の connector は製品の送信の口のまま、接続先と信頼する証明書だけを差し替えます（`CoreSyncOptions.google.transport`。製品の既定の挙動は変えていません。U946）。

**統合試験で見つけた不具合**: OAuth で作った接続の ID が `conn-<UUID>` で、接続の経路の契約（UUID v4）に合わず、接続した後にカレンダーを選べず（取得対象の変更が 422）、切断もできませんでした。新しい接続の ID を UUID v4 にする最小の修正をし、修正の前に落ちる試験を足しました（`apps/core/src/oauth.ts`・`oauth.test.ts`）。修正の前に作られた接続の扱いは U942（本人に確かめる）。

## 完了条件との照合

| 完了条件（Issue）                                                            | 対応するケースと観測                                                                                                                                                                                                                                                                                                  | 判定の範囲                                                                                                                                        |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| #23: 候補から根拠と取得時点へたどれ、未返信などを根拠なく断定しない          | `B11-evidence-valid`: 根拠を見ると、控えたカレンダーと予定を 1 件ずつ読み直し、2 つの予定の題を引用として返す（保存しない）。`B11-initial-import-listed`: 一覧の題は時刻だけの定型                                                                                                                                    | 模擬。取得時点は応答に無く、取り直すたびに今の値（U949）。メールの候補（未返信）は製品で作られていない（U546）                                    |
| #23: 再同期・再接続で同じ通知を重複表示しない                                | `B11-new-overlap-alerted-once`（知らせ 1 回・配信の記録 1 件）、`B11-resync-no-duplicate`（再同期で作らず知らせない。足した重複の 1 件だけを知らせる）、`B11-reconnect-no-duplicate`（購読の張り直し・再認可・接続の作り直しで作らず知らせない）、`B11-snooze-reminder-once`（再通知は 1 回、起動し直しの後も出ない） | 模擬。ACK の喪失・端末の移動は観測していない。接続を作り直すと、続いている重複の気づきが戻らない（U945、本人に確かめる）。Electron の表示は未実施 |
| #23: 設計で許可されていない催促・定時まとめを追加しない                      | 全ケース: 購読が受けた知らせは、新しい候補・件数の変化・本人の指定した再通知だけ。`B11-snooze-reminder-once`: 再通知の後の定期の掃除・Core の起動し直しの後に知らせを足さない                                                                                                                                         | 模擬。画面の文言は観測していない                                                                                                                  |
| #271: 同じ候補を再同期で二重に作らない                                       | `B11-resync-no-duplicate`・`B11-reconnect-no-duplicate`・`B11-evidence-deleted`（解決した後に予定が戻っても作り直さない）                                                                                                                                                                                             | 模擬                                                                                                                                              |
| #271: 根拠は許可範囲から取り直し、取り直せないときは保留にして資格を失効する | `B11-evidence-valid`（控えた接続・カレンダー・予定だけを読む）、`B11-evidence-unconfirmed`（403・記録しない会話は 503 で状態を変えない。記録しない会話の間は読まない）                                                                                                                                                | 模擬。自動実行の資格の失効（B13）は観測していない                                                                                                 |
| #271: 本文を無期限に複製しない                                               | 全ケース: 予定の題・本文・場所・参加者・トークン・口座のアドレスの目印が DB・WAL・状態ファイル・ログ・一覧の応答に出ない（保存されたのは予定の ID・口座の ID だけ。陽性の対照）。`B11-retention-periodic`: 閉じた候補の題は 7 日、行は 97 日で消える                                                                  | 模擬。時計は試験が進めた差で、実際の時計の操作・スリープは未実施                                                                                  |
| #271: 取得範囲外・削除は resolved                                            | `B11-evidence-deleted`（404 → 409・resolved）、`B11-evidence-out-of-scope`（カレンダーの選択を外す → 読まずに 409・resolved）、`B11-reconnect-no-duplicate`（切断 → 409・resolved）                                                                                                                                   | 模擬                                                                                                                                              |
| #271: 忘却は物理削除                                                         | `B11-forget-physical-delete`: 忘却の適用が候補の節点に使う物理削除で、候補の行・題の封筒・根拠を取り直す先・配信の記録が消え、根拠の経路は 422                                                                                                                                                                        | 模擬。製品の忘却の入口（記憶だけ）は予定の重複の候補に届かず、保存層の削除を直接呼んだ（U948）。忘れた予定から作り直される（U548）                |
| 記録しない会話の間は作らない（ADR 0194 の U540）                             | `B11-private-conversation`: 間は予定を読まず候補 0、出た後の同期で 1 回だけ作る                                                                                                                                                                                                                                       | 模擬                                                                                                                                              |

#283 の P2 の残り（「相談する」・差出人の表示・自動実行の結果とその取り消しボタン）と、Electron の画面の見た目・操作は、この統合試験の範囲の外です。

## 実行器と証拠

```sh
pnpm run build
node --test tests/integration/b11.test.mjs
```

`pnpm test` / `pnpm run check` は実行器を自動で含みます。12 ケースを seed `11, 1123, 2071` で並べ替えて 3 回、計 36 回実行します。Linux・Node.js 24 で約 177 秒（1 回の Core の起動に 1〜2 秒かかり、ケースごとに 2〜4 回起動し直します）。

- 期待値は [b11-expectations.json](../../tests/integration/b11-expectations.json) に手書きします。予定は基準の時刻（実時刻の 2 日後の正時）からのずれで置き、トークン・口座・予定の題・本文は合成の値、アドレスは予約名（`example.com`）です。個人の値・実データ・内部の URL は入れていません。
- 実行器は [b11.test.mjs](../../tests/integration/b11.test.mjs)（入口）・[b11-cases.mjs](../../tests/integration/b11-cases.mjs)（ケース）・[b11-world.mjs](../../tests/integration/b11-world.mjs)（Core の起動し直し・OAuth の経路・取得対象の選択・購読）・[b11-support.mjs](../../tests/integration/b11-support.mjs)（模擬の Google・OAuth の提供元の口・時計・Core の組み立て・目印の探し方）です。失敗や未登録のケースを無視しません。
- 再同期は Core の起動し直しの全量照合で起こします（同期の周期は起動の直後だけ。記録しない会話のケースだけ周期 250 ミリ秒）。取り込みが何も作らないことは、同期の走査と取り込みの読み直しを受けた後の短い待ちで確かめ、別の重複を足した回（件数のログで終わりが分かる）でも確かめます（U947）。

記録は [evidence-b11-simulated.json](../../tests/integration/evidence-b11-simulated.json)、実施状態は [test-map.json](../../tests/test-map.json) です。`kind: simulated` の記録で、`records` はケース別の結果、`runs` は各 seed の実際の順序・手書きの期待値と一致した観測です。`simulated` は**記録した commit で観測した**という意味で、現在のソースでの再現や、実 API・実機の合格を意味しません（ADR 0085）。`source_sha256` の対象は実行器（`tests/integration/b11*.mjs`）が実際に読み込むファイルだけです（[scripts/b11-evidence-sources.mjs](../../scripts/b11-evidence-sources.mjs)）。

対応表（`tests/test-map.json`）は、X12 の product_test を `simulated_partial` にし、OS 通知を 1 回・再同期・再接続・再通知の 4 ケースを product_evidence に足しました。ACK の喪失（`x12-ack-lost-not-reshown`）・端末の移動（`x12-device-move`）は観測していないので `simulated` にしていません。設計 09 の B11 の他の試験 ID は足していません（U943）。

POSIX シェルで新しい証拠を保存する場合:

```sh
pnpm run build
BUDDY_B11_EVIDENCE_PATH=tests/integration/evidence-b11-simulated.json node --test tests/integration/b11.test.mjs
pnpm exec prettier --write tests/integration/evidence-b11-simulated.json
pnpm run evidence:check
```

全反復が成功し、case と seed のすべての組が完了したときだけ出力します。通常の PR の CI では、macOS の既存 shard 4（B05 と同じ）が実行器を走らせ、`simulated-evidence-b11-<sha>` の artifact に残します（追加の macOS job は作りません。U950）。手動の `Simulated evidence (macOS)` も B11 の証拠を作ります。この作業の証拠は、ほかの工程と同じく Linux・Node.js 24 の同じ実行器で作りました。

## 未実施・残る判断

- **実 API・実 OAuth・実機・実データ**: Google Calendar・Gmail の実 API、実際の OAuth の同意と更新、Mac mini・Windows の中枢での動作、Electron の OS 通知の表示とロック中の抑止。B15 と本人の承認の後。
- **本人に確かめる点**: 修正の前に作られた OAuth の接続の扱い（U942）、再接続の意味（U944）、接続を作り直した後に続いている重複の気づきが戻らないこと（U945）、予定の重複の気づきを忘れる入口（U948）、根拠の取得時点（U949）。
- **原本の試験 ID**: 設計 09 の B11 の試験 ID が手元に無い（U943）。原本が手に入れば、ケースの ID と対応表を付け替え、証拠を作り直します。
- **観測していないこと**: ACK の喪失・端末の移動（X12 の残り）、メールの候補（製品の抽出が未配線。U546）・Outlook の予定、自動実行の資格の失効（B13）、一覧の続き（`next_cursor`）、依頼 ID の解決（U283）、#283 の P2 の残り、Electron の画面。忘れた予定から作り直されること（U548）は観測で確かめ、止める照合は未実装のままです。
- **CI**: macOS と Windows での実行器はこの環境では動かしていません（CI で動きます）。shard 4 の重み 180 は Linux の実測からの暫定です（U950）。
