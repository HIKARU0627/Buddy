# ADR 0210: B12-03 公開 Web 調査の検索のアダプターと検索の予算の予約

- 日付: 2026-11-29
- 状態: B12-03（親 #27 [B12]）。検索の実アダプター（Brave Search API）・予算の門の検索の枠での予約と精算・応答の検証・失敗の写し・実行器の検索の口（`ResearchSearchPort`）の実装と模擬試験まで。**製品の Core の起動にはつながない**（ADR 0141: 要約の口の実装がまだ無い。U800）。**Brave の実 API へは接続していない**（鍵も無い）。契約（packages/contracts）・マイグレーションは変えていない。依存は足していない。本人は就寝中で確認できず、判断の要る点は既存の ADR の方針に沿った安全側の暫定にした（U790〜U803）。
- 根拠: 設計 05「公開Web調査」「費用の計算」（ADR 0077・0128 の引用の範囲。原本は手元に無い）、ADR 0077（Brave の採用・検索結果を永続保存しない・grounding だけ・検索の枠 300 円／月・1 検索 1.02 円）、ADR 0126（URL・本文を保存しない）、ADR 0127（検索語の検査と、B12-03 が毎回の呼出しの前に `webSearchAdmissionErrors` を使うこと）、ADR 0128（試行で数える・費用の予約は送る前に取り、失敗しても解放しない）、ADR 0129（検索の結果の区別と `WebSearchFailureCause`）、ADR 0141（検索の口の形・製品は口がそろうまで渡さない）、ADR 0037・0042（予算の門の受付→送出意図→精算・usage 不明・未送信の解放。送出意図の後は解放しない・自動で送り直さない）、ADR 0178（鍵を起動の環境変数で受け取り、鍵と確認済みの単価の版がそろったときだけ口を作る型、`model-https.ts`）、ADR 0208（HTTPS の呼び方・模擬の TLS サーバーでの試験の作り方）、`docs/b12/search-service-comparison.md` §3.4・§4。
- 対象: `apps/core/src/web-search.ts`・`web-search.test.ts`（新規）、`apps/core/src/research-executor.ts`（検索の口の入力に検索の番号と検査の記録を足した）・`research-executor.test.ts`、`apps/core/src/budget-gate.ts`（`searchRequestsAmount`）、`packages/domain/src/budget-rules.ts`（`computeSearchRequestsAmount`）・`scripts/budget-rules.test.mjs`、`apps/core/src/index.ts`（出口）、`apps/core/src/retention-entries.test.ts`（wiring の登録と目印）、`docs/b00/contract-map.md`（U790〜U803）、ADR 0128・0129・0141 の「残ること」。

## 在庫確認（済んでいたもの）

- 検索の口は ADR 0141 で `research-executor.ts` に定義済みだった（`search({ query_id, query })` が `hits`・`zero_hits`・`failed`＋原因・`denied`（`budget_denied`・`query_rejected`）を返す）。実行器は送る前に `webSearchAdmissionErrors` で確かめ直し、口の拒否を試行の断りに残し、最終状態は domain の表（ADR 0129）に委ねる。予算の予約は B12-03 に残されていた。
- 契約には `WebSearchRequest`（検索語 512 字まで・言語・国・件数 1〜10・`safesearch: strict`）と `WebSearchResponse`（`search_index` 1〜3・ヒット 10 件まで・`retention: transient_only`・`model_use: grounding_only`）、`WebSearchHit`（url は `^https://`・page_age は UTC）、`WebSearchFailureCause` がある。
- 予算の門（`BudgetGate`）はサービス `search` と単価の区分 `search_requests` を持ち、`run()` が受付・送出意図・送信・精算／usage 不明／解放をまとめる。同じ `request_id` の再受付は、保存済みの予約を返す（受付中なら同じ予約、精算済み・usage 不明・解放済みなら `duplicate_request` で断る）。実費の計算は LLM の token（`modelUsageAmount`）と会話の秒（`liveSecondsAmount`）にしか無く、検索の回数の実費の計算が無かった。
- 外部への HTTPS の送信の前例は `model-https.ts`（ADR 0178）と `web-page-fetch.ts`（ADR 0208）。

## 決めたこと

| 対象           | 決定                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 置き場所       | `apps/core/src/web-search.ts`。Node の `https` を使う外部への送信で、口の型（`ResearchSearchPort`）と予算の門も Core にある（ADR 0178・0208 と同じ理由）。contracts・domain には Node の API を入れない                                                                                                                                                                                                                                                                                  |
| 形             | 送信の口 `createWebSearchTransport()`、検索器 `createWebSearcher().search()`（1 回の検索の報告。契約の `WebSearchResponse` を RAM に作る）、実行器の口への写し `createResearchSearchPort()`、起動の設定 `webSearchPortSetup()`（鍵と確認済みの単価の版がそろったときだけ口を作る）                                                                                                                                                                                                       |
| 検索の口の入力 | `search_index`（この依頼の何回目の検索か。1〜3）と `screening`（受付の検査の記録）を足した。実行器は `attempts.searches.length + 1` と保存済みの検査の記録を渡す。口の実装は送る前に `webSearchAdmissionErrors` で確かめ直し（ADR 0127 の「B12-03 が毎回の呼出しの前に使う」）、通らなければ予約も送信もせず `query_rejected`。番号が 1〜3 の外でも送らない                                                                                                                              |
| 予算の予約     | `BudgetGate.run`。起点 `owner_request`（調査は本人の依頼）・サービス `search`・profile `web-search.brave`（版 `1`）・単価の系列 `brave.web-search`・数量 `search_requests: 1`・期限 15 秒（U793・U794）。R = M = 単価 × 1 回 × 為替 × 安全係数（予算の門の `computeReservation`）                                                                                                                                                                                                        |
| 二重にしない   | 予算の要求の ID は `query_id` と検索の番号から決める（sha256 → UUID v4 の形）。同じ番号の検索をやり直すと同じ ID になり、予算の門が保存済みの予約を返す。送出意図の無い予約ならその予約で 1 回だけ送り、送出意図のある予約は送らず usage 不明に、精算済み・usage 不明・解放済みなら受け付けない。受け付けなかったやり直しは、結果の分からない 1 回として `failed`／`network_error` にする（U798）                                                                                        |
| 精算           | 応答の状態を受け取ったら（200 以外・形の壊れた応答・大きすぎて切った応答・状態の後の切断を含む）、provider が要求を処理したとみなし、受付で固定した版の単価で 1 回分の実費を精算する（安全係数は掛けない。domain の `computeSearchRequestsAmount`、門の `searchRequestsAmount`）。状態を受け取れなかった（時間切れ・接続の失敗・TLS の失敗）ときは usage 不明として R と M を保持する。どちらも解放しない（U792）                                                                        |
| 送らずに断った | 予算の門が受付で断った（上限・保留・単価の版が確認済みでない・経路が無い）・送出意図の前に止めて解放した、はどれも送っていないので `denied`／`budget_denied`（試行に数えない。最終状態は保留）。単価の版が無い・確認済みでないことを失敗として閉じない（U799）                                                                                                                                                                                                                           |
| 送る内容       | `GET https://api.search.brave.com/res/v1/web/search` に `q`（検査を通った検索語）・`country=JP`・`search_lang=ja`・`count=5`・`safesearch=strict`・`spellcheck=false`（検索語を書き換えさせない）・`text_decorations=false`（強調の印を入れさせない）・`result_filter=web`。見出しは `x-subscription-token`（鍵）・`accept: application/json`・`accept-encoding: identity`・固定の `user-agent`・`connection: close`。Cookie・Authorization を送らない。接続は使い回さない（U790・U795） |
| 宛先           | 固定のホスト `api.search.brave.com`・https・既定のポート・認証情報なしだけ。TLS の名前の検証と SNI はこのホスト名で、Node の既定の CA を使う                                                                                                                                                                                                                                                                                                                                             |
| 応答の検証     | 状態 200・Content-Type が `application/json`・圧縮なし・JSON として読める・最上位が `type: "search"` の object。`web` が無ければ 0 件、あれば `web.results` が配列で、各要素が文字列の `url` を持つこと。どれかが違えば `invalid_response`。本文は 1 MiB まで読み、超えたら切って `invalid_response`（U791）                                                                                                                                                                             |
| ヒットの作り方 | https: の URL だけを使い（契約の `WebSearchHit.url`）、http: などは捨てる。全部捨てたら `zero_hits`。件数は求めた 5 件まで。題・抜粋は空なら null、`page_age` は時差の付いた時刻だけを UTC に直し、時差の無い時刻は推測せず null（U796）                                                                                                                                                                                                                                                 |
| 失敗の写し     | 下の表（ADR 0129 の `WebSearchFailureCause`）。自動で送り直さない（429 の Retry-After も使わない。U803）                                                                                                                                                                                                                                                                                                                                                                                 |
| 保存とログ     | 検索結果（URL・題・抜粋・日付）は RAM の報告だけに置き、保存もログもしない（ADR 0077・0126）。実行器の口へはヒットの参照（URL）だけを渡し、題・抜粋は渡さない。記録は理由の名前だけ（`http_status_429`・`timeout`・`response_unreadable`・`budget_denied`・`replayed_request` など）で、検索語・URL・鍵を出さない                                                                                                                                                                        |
| 鍵             | 起動の環境変数 `BUDDY_BRAVE_SEARCH_API_KEY` を値のまま読む関数（`webSearchApiKeyFromEnv`）を置いた。鍵は見出しにだけ入れ、URL・ログ・例外・返す口のプロパティには置かない。空は鍵なし（記録しない）、表示できる ASCII 以外を含む値は `search_api_key_invalid` を記録して使わない。予算の設定に確認済みの単価の版が無ければ `search_price_version_unavailable` を記録して使わない（ADR 0178 と同じ。U797）                                                                                |
| 掃除のゲート   | 検索器はゲートを持たず、呼ぶ側の実行器（`research-executor.ts`、ADR 0141 で gated）が通す。`retention-entries.test.ts` に wiring として登録し、外部の口の目印に鍵の見出しの名前（`x-subscription-token`）を足した                                                                                                                                                                                                                                                                        |
| 製品の配線     | しない（U800）。`core.ts`・CLI は変えない。要約の口がそろったときに、CLI の start が `research: { search: webSearchPortSetup({ apiKey: webSearchApiKeyFromEnv(process.env), budget, transport: createWebSearchTransport() }), fetch: createResearchFetchPort(...), summarize }` を渡す（鍵を読んだ後の `process.env` からの削除・模擬の起動で渡さないことは ADR 0178 に合わせて、そのときに足す）                                                                                        |

### 失敗の写し（ADR 0129）

| 状況                                                                                              | 結果                         | 予算                         |
| ------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------- |
| 200・形が正しい・https のヒットが 1 件以上                                                        | `hits`                       | 1 回分で精算                 |
| 200・形が正しい・`web` が無い／`results` が空／https のヒットが無い                               | `zero_hits`                  | 1 回分で精算                 |
| 401・403                                                                                          | `failed`／`unauthorized`     | 1 回分で精算                 |
| 429                                                                                               | `failed`／`rate_limited`     | 1 回分で精算                 |
| 上の以外の状態（404・500・503・3xx など）                                                         | `failed`／`http_error`       | 1 回分で精算                 |
| 200 以外の 2xx（204 など）・JSON でない・形が違う・Content-Type が違う・圧縮・1 MiB を超えた      | `failed`／`invalid_response` | 1 回分で精算                 |
| 状態を受け取った後に切れた                                                                        | `failed`／`network_error`    | 1 回分で精算                 |
| 状態を受け取る前の期限（受付から 15 秒）                                                          | `failed`／`timeout`          | usage 不明（R・M を保持）    |
| 接続できない・TLS の失敗・状態を受け取る前に切れた・送出意図の記録の成否が分からない              | `failed`／`network_error`    | usage 不明（R・M を保持）    |
| 同じ番号の検索を前に受け付けていた（予算の門が `duplicate_request`・`request_conflict` で断った） | `failed`／`network_error`    | 新しい予約を作らない         |
| 予算の門が受付で断った・送出意図の前に止めて解放した                                              | `denied`／`budget_denied`    | 予約なし・解放済み           |
| 検索語・検査の記録が `webSearchAdmissionErrors` に通らない・番号が 1〜3 の外                      | `denied`／`query_rejected`   | 予約しない                   |
| 口の中の想定外の例外                                                                              | `failed`／`network_error`    | （送ったかどうか分からない） |

## 原本に決めがない項目（暫定）

原本（設計 05）が手元に無く、ADR 0077・0128 の引用にも無い点は、ADR の方針（結果不明を送り直さない・少なく数えない・読めないものは読めないと返す）で暫定に決め、U790〜U803 に記録した。

- **Brave の API の具体**（U790・U791）: endpoint・鍵の見出しの名前・パラメータ・応答の形は、公開の資料の記憶と `docs/b12/search-service-comparison.md` に基づく。この作業の環境からは公式の資料（api-dashboard.search.brave.com・api.search.brave.com）に名前が引けず、確かめられなかった。違っていれば、応答はすべて `invalid_response`（または `http_error`）になり、誤って 0 件や完了にはならない（安全側）。
- **失敗した検索の請求**（U792）: 設計 05 と ADR 0128 は「失敗した検索も請求されうる」とだけ書く。状態を受け取った応答は請求されたとみなして 1 回分の実費で精算し、受け取れなかったものは usage 不明にした。401・429 が実際に請求されるかは実 API で確かめる（U802）。
- **期限・件数・言語・国**（U793・U795）: 期限は取得の上限と同じ 15 秒、件数は実行器が読むページの上限と同じ 5 件、言語 ja・国 JP・安全検索 strict。
- **単価の系列と profile**（U794）: `brave.web-search`・`web-search.brave`。単価の値（$5／1,000 回・170 円／米ドル・安全係数 1.2 なら M = 1.02 円、実費 0.85 円）は本人が `budget-runtime.json` に書き、`verified_price_versions` に載せる。リポジトリには単価を置かない。

## 試験（模擬だけ）

- `apps/core/dist/web-search.test.js`: 14/14 合格。127.0.0.1 の模擬の HTTPS サーバー（模擬の TLS の鍵）へ接続先を差し替え、予算の門は一時ディレクトリの DB と合成の設定（通貨 XTS、検索 1 回 2 単位・為替 1・安全係数 1.5 → M = 3、実費 = 2）で動かした。期限は手で発火する timer で切らせた。
  - 正常: ヒット（https だけ・題の空は null・時差付きの日付を UTC に・時差の無い日付は null）、契約の JSON Schema（`WebSearchResponse`・`WebSearchRequest`）、送った URL のパラメータと見出し（鍵は見出しだけ・URL に入らない・Cookie と Authorization なし・accept-encoding は identity・TLS の名前は固定のホスト）、5 件で切る、0 件（`web` なし・空・https なし）。予約は 1 件で R = M = 3、実費 2 で精算。
  - 失敗: 401・403 → unauthorized、429 → rate_limited、404・500・503 → http_error、形の壊れた応答 13 通り → invalid_response、上限ちょうどの本文は読み 1 バイト超えは invalid_response（いずれも精算・解放しない）。応答の前の時間切れ → timeout で usage 不明、閉じたポート・信頼できない証明書（要求は届かない）→ network_error で usage 不明、状態の後の切断 → network_error で精算。
  - 断る: 枠の残りが M に足りない（送らず予約も残らない）・1 回目の精算の後で 2 回目が足りない、単価の版が確認済みでない（送らず、起動の設定も口を作らず理由を記録）、検索語の検査（記録なし・別の検索語・別の query_id・拒否の記録・古い規則の版・メールアドレス・改行）と番号（0・4・1.5）→ query_rejected（予約も送信もしない）。
  - 二重にしない: 精算済みの番号のやり直し・時間切れ（usage 不明）の後のやり直しは送らず予約を増やさない（usage 不明のまま解放しない）。送出意図まで済んで落ちた予約が残っていれば送らず usage 不明にし、受け付けただけの予約は同じ予約で 1 回だけ送る。別の番号は別の予約。
  - 起動の設定: 鍵なし・空は口を作らず記録もしない、形の違う鍵 4 通りは記録して使わない、そろえば口を作り、口のプロパティに鍵が無い。環境変数は値のまま読む。口への写し（ヒットは参照だけ・例外は network_error）。
  - 予算の要求の ID を毎回ばらばらにすると（手元で dist を書き換えて）9 件が落ちることを確かめた。
- `scripts/budget-rules.test.mjs`: `computeSearchRequestsAmount` を手で計算した期待値で確かめた（設計の試算で M = 1,020,000・実費 850,000〔百万分の一の円〕、0 回、最低課金量、切り上げ、上限超え・負・小数・通貨違い・為替 0・単価なし・単価の形の拒否）。192/192 合格。
- `apps/core/dist/research-executor.test.js`: 検索の口に 1 回目の番号と受付の検査の記録が渡ること、再開の検索が 2 回目の番号で送られることを足した。`retention-entries.test.js`・`budget-gate.test.js`・`web-page-fetch.test.js` と合わせて 74/74 合格。
- 期待値は手で書いた。鍵・検索語・URL は合成の値（ホスト名は予約名）。**Brave の実 API・実請求・実際の応答の形・日本語の検索品質・レート制限の頻度は未実施**（B15 と本人の承認の後。U802）。`tests/test-map.json` は変えていない（X18 の製品の記録は B07 の予算の範囲で、検索の模擬の試験は調査の統合試験 B12-06 で対応させる）。

## 残ること

- 製品の配線（U800）。要約の口（`ResearchSummarizePort`）の実装がそろったときに、CLI の start で検索・取得・要約の口を渡し、調査の受付を開く。そのとき鍵の読み取り（`process.env` からの削除・模擬の起動で渡さない）も足す。
  - **追記（2026-12-01、ADR 0214）**: 要約の口を実装し、製品の配線を作った。CLI の `takeStartupSecrets` が `BUDDY_BRAVE_SEARCH_API_KEY` を読んで直後に `process.env` から消し、`researchOptionsFor` が os の起動で検索の鍵があるときだけ `research: { provider }` を渡す（模擬の鍵保護の起動では渡さない）。中枢は予算の門を始めた後に `researchPortsSetup` で `webSearchPortSetup`（送信の口は `createWebSearchTransport()`）・取得・要約の口を組み立て、そろわなければ調査を開かない。
- 実 API での確認（U802）: endpoint・見出し・応答の形（U790・U791）、失敗した検索が請求されるか（U792）、日本語の品質・遅延・429 の頻度。B15 と本人の承認の後。
- 帰属表示（U184）・調査の画面は B12-05 の残り。
- U790〜U803 の暫定の見直し。
- 統合試験と証拠（B12-06）。
  - **追記（2026-12-02、ADR 0215）**: 統合試験と模擬の証拠を作った。製品の検索の送信の口のまま接続先だけを模擬の Brave へ向け、0 件・429（失敗として 1 回に数え、1 回分を精算、送り直さない）・予算の門の断り（送らず予約も残さず保留）・Core の強制終了の後に同じ番号の検索を送り直さないこと（usage 不明で保持）・1 ページ目の途中で落ちた再開での検索の取り直し（別の予約）を観測した。検索結果の題・抜粋は保存・ログ・要約の要求に入らない。実 API は未実施（U802）。
