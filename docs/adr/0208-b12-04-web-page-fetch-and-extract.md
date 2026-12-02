# ADR 0208: B12-04 公開 Web 調査のページの取得と本文の取り出しの実アダプター

- 日付: 2026-11-29
- 状態: B12-04（親 #27 [B12]）。取得器・本文の取り出し・実行器の取得の口（`ResearchFetchPort`）の実装と模擬試験まで。**製品の Core の起動にはつながない**（ADR 0141: 検索の口 B12-03 と要約の口がそろうまで、製品は調査の口を渡さない）。**実際の外部のサイトへは接続していない**。契約（packages/contracts）・マイグレーションは変えていない。依存は足していない。
- 根拠: 設計 05「公開Web調査」（ADR 0077 の引用の範囲。原本は手元に無い）、ADR 0077（HTTPS の公開ページだけ・2MB・15 秒・リダイレクト 3 回・Cookie を送らない・ローカル・プライベート宛ての拒否と、B12-04 は接続ごと・各リダイレクトの後に名前解決したアドレスでも判定すること）、ADR 0126（URL・本文を保存しない）、ADR 0128（上限ちょうどで打ち切った記録）、ADR 0129（ページの取得の結果の種類）、ADR 0141（取得の口の形と、口を渡さない間は受付を閉じたままにすること）、ADR 0053（掃除のゲート）、ADR 0178（外部への HTTPS の送信を Core に置いた前例 `model-https.ts`）。
- 対象: `apps/core/src/web-page-fetch.ts`・`web-page-fetch.test.ts`（取得器と取得の口）、`apps/core/src/web-page-text.ts`・`web-page-text.test.ts`（文字コードと本文の取り出し）、`apps/core/src/index.ts`（出口）、`apps/core/src/retention-entries.test.ts`（wiring の登録）、`docs/b00/contract-map.md`（U765〜U778）、ADR 0129・0141 の「残ること」。

## 在庫確認（済んでいたもの）

- 取得の口は ADR 0141 で `research-executor.ts` に定義済みだった。`fetch({ query_id, hit: { ref } })` が、ページの試行の欄（`outcome`・`http_status`・`redirects`・`bytes`・`elapsed_ms`）と、read のときだけ `source_id`・`page_title`・`text`・`fetched_at` を返す。実行器は本文を保存せず、抜粋（先頭 500 字）と hash だけを出典にする。
- 試行の記録の整合は domain の `webPageAttemptErrors` が持つ（read は 2xx と出典の ID、`too_large` はちょうど 2,000,000 バイト、`timeout` はちょうど 15,000 ms、`redirect_limit` はちょうど 3 回、`blocked_target` は 0 バイト、`network_error` は状態なし、`http_error` は 400 以上 など）。
- 宛先の判定は domain の `privateWebTargetReason`（リテラルの IP・別表記の IPv4・IPv6 の ULA・リンクローカル・IPv4 写像・localhost・`.local`・authority の不審な文字）。名前解決の結果とリダイレクト先を確かめる処理は B12-04 に残されていた。
- 契約には `WebFetchRequest`（`content_types` は `text/html`・`text/plain`、`send_cookies` は false 固定）と `WebFetchResult`（`readable` と `text` の組）がある。

## 決めたこと

| 対象             | 決定                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 置き場所         | `apps/core`。Node の `https`・`dns` を使う外部への送信で、口の型（`ResearchFetchPort`）も Core にある。前例は ADR 0178 の `model-https.ts` と `household-receipt-reader.ts`（口の実装は Core に置き、掃除のゲートは呼ぶ側が通す）。packages/connectors は domain だけに依存し、模擬の TLS の鍵（`@buddy/platform`・`tls-identity`）で本物の TLS を試験できないため置かない。contracts・domain には Node の API を入れない      |
| 形               | `createWebPageFetcher().fetchPage(WebFetchRequest)` が 1 ページを取りに行き、ADR 0129 の種類の報告と、2xx を最後まで読んだときは契約の `WebFetchResult` を返す。`createResearchFetchPort` が報告を実行器の取得の口へ写す（read のときだけ出典の ID を作る。口は例外を投げず、想定外の失敗は `network_error`）。上限は要求から読み、口は ADR 0077 の値そのもの（`webFetchRequestFor`）で要求する                                |
| 接続の前の検査   | `https:` で、認証情報が無く、ポートが既定（443）で、domain の `privateWebTargetReason` を受け取った文字列と解釈した後の URL の両方が通り、ホストが点を含む名前か公開のリテラルの IP であること。どれかに当たれば、名前を引かず接続もせず `blocked_target`（0 バイト・状態なし）にする（U765）                                                                                                                                  |
| 名前を引いた後   | 答えの**すべて**のアドレスを、domain の判定と、ここで足す下限（IPv6 は 2000::/3 だけを許し、その中の 2001::/23・2001:db8::/32・2002::/16・3fff::/20 を断る。IPv4 は 192.88.99.0/24 も断る）で調べる。1 つでも当たれば `blocked_target`。NAT64・IPv4 互換・IPv4 写像は 2000::/3 の外なので断る（U766）                                                                                                                          |
| DNS の再バインド | 調べたアドレスの先頭へ、**IP のリテラルとして直接**接続する（Node に名前を引き直させない）。TLS の名前の検証と SNI は URL のホスト名で行い、Host の見出しも URL のホストにする。リダイレクトのたびに、URL の検査・名前を引く・アドレスの検査をやり直す                                                                                                                                                                         |
| 上限             | 全体（名前を引く時間・各リダイレクト・本文を含む）で 15 秒。過ぎたら接続を切り `timeout`（経過時間は上限の値）。本文は 2,000,000 バイトまで読み、超えたらちょうど上限まで数えて `too_large`。リダイレクトは 301・302・303・307・308 を 3 回まで追い、4 回目の応答で `redirect_limit`（3 回）。同じ URL（フラグメントを除く）へ戻れば `redirect_loop`。リダイレクトの本文は読まない                                             |
| 送るもの         | GET を 1 回だけ。接続は使い回さない（`agent: false`・`connection: close`）。Cookie・Authorization・Referer を送らず、受け取った Set-Cookie も使わない。`accept-encoding: identity`（圧縮を求めない）、`accept` は要求の種類、`user-agent` は本人を特定しない固定の文字列（U771）。自動で送り直さない（U774）                                                                                                                   |
| 結果の種類       | 下の表。読めないものは読めないと返し、推測で通さない                                                                                                                                                                                                                                                                                                                                                                           |
| 本文の取り出し   | `web-page-text.ts`。依存を足さず、軽い字句解析で読む（DOM を作らない）。script・style・noscript・template・コメント・属性の値・head・hidden／aria-hidden／display:none の要素と、nav・aside・footer・form・button・select・svg・math などを本文に入れない。main があれば main の中だけ、無くて article があれば article の中だけを読む。ブロックの要素を改行にし、空白を詰める。題は title から 200 コードポイントまで（U768） |
| 文字コード       | BOM → Content-Type の charset → （HTML だけ）先頭 1024 バイトの meta → UTF-8。不正なバイト列（置換文字で埋めない）・知らない文字コード・NUL を含むものは `unreadable_format`（U767）                                                                                                                                                                                                                                           |
| 掃除のゲート     | 取得器は掃除のゲートを持たず、呼ぶ側の実行器（`research-executor.ts`、ADR 0141 で gated）が通す。`retention-entries.test.ts` に wiring として登録した                                                                                                                                                                                                                                                                          |
| 保存             | 取得器は URL・本文・題を返すだけで、保存もログもしない（ADR 0126）。出典に残るのは実行器が作る抜粋・hash・題・取得時刻だけ                                                                                                                                                                                                                                                                                                     |
| 製品の配線       | しない（U773）。`core.ts`・CLI は変えない。B12-03（検索）と要約の口がそろったときに、CLI の start が `research: { search, fetch: createResearchFetchPort({ fetcher: createWebPageFetcher() }), summarize }` を渡す                                                                                                                                                                                                             |

### 結果の種類の写し（ADR 0129）

| 状況                                                                                                                                              | 種類                | 状態                 | バイト                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | -------------------- | ------------------------ |
| 2xx・text/html か text/plain・文字コードで読めて、取り出した本文が空でない                                                                        | `read`              | 2xx                  | 本文のバイト数           |
| 2xx だが、許可外の Content-Type・Content-Type なし・圧縮されている・文字コードで読めない・NUL を含む                                              | `unreadable_format` | 2xx                  | 読んだ分（型で断れば 0） |
| 401・407、400 以上で WWW-Authenticate がある、2xx の HTML にパスワードの入力欄がある                                                              | `login_required`    | その状態             | 2xx は読んだ分、他は 0   |
| 204・205、取り出した本文が空（実行要素だけ・空白だけ）                                                                                            | `empty_text`        | 2xx                  | 読んだ分                 |
| 接続の前の検査・名前を引いた後のアドレスの検査・リダイレクト先の検査で断った                                                                      | `blocked_target`    | なし                 | 0                        |
| 2,000,000 バイトを超えた                                                                                                                          | `too_large`         | 2xx                  | 2,000,000                |
| 15 秒を過ぎた（名前を引く間・応答の前・本文の途中）                                                                                               | `timeout`           | 受け取っていれば 2xx | 受け取った分             |
| 4 回目のリダイレクトの応答                                                                                                                        | `redirect_limit`    | なし                 | 0                        |
| 一度たどった URL へのリダイレクト                                                                                                                 | `redirect_loop`     | なし                 | 0                        |
| 上の以外の 400〜599（403・404・410・500 など）                                                                                                    | `http_error`        | その状態             | 0                        |
| 名前が引けない・答えが空・接続できない・TLS の失敗・本文の途中で切れた・Location の無い 3xx・追わない 3xx（300・304 等）・Location を解釈できない | `network_error`     | なし                 | 0                        |

`redirects` は受け取ったリダイレクトの応答の数（上限で打ち切ったときは 3）。断ったリダイレクト先・循環の応答も 1 回に数える。

## 原本に決めがない項目（暫定）

原本（設計 05）が手元に無く、ADR 0077 の引用にも無い点は、ADR の方針（読めないものは読めないと返す・安全側に断る）で暫定に決め、U765〜U778 に記録した。

- **会員限定の見分け方**（U769）: 状態（401・407）・WWW-Authenticate・パスワードの入力欄だけで見分ける。ログインの壁を本文の言葉（「会員限定」等）で見分けることはしない。パスワード欄が脇にあるだけの読めるページも `login_required` になる（安全側）。
- **HTML の取り出し方**（U768）: 本文らしさの採点（Readability のような手法）はせず、要素の名前と main／article で決める。
- **文字コード**（U767）: 宣言の無い Shift_JIS・EUC-JP のページは UTF-8 として読めず `unreadable_format` になる。推測（バイトの統計）はしない。
- **Content-Type の許可**（U770）: 契約の `content_types` の 2 つだけ。`application/xhtml+xml` と PDF は読まない（Core には PDF の抽出 `unpdf` があるが、契約が text/html・text/plain だけを許すので使わない）。中身からの推測（sniffing）はしない。
- **送る見出し**（U771）・**再試行と複数のアドレス**（U774）・**プロキシ**（U775）・**robots.txt**（U776）・**本文の長さ**（U777）は下の表のとおり。

## 試験（模擬だけ）

- `apps/core/dist/web-page-fetch.test.js`: 21/21 合格。127.0.0.1 の模擬の HTTPS サーバー（模擬の TLS の鍵）に、名前を引く処理と接続先（`connectTo`）を差し替えてつないだ。期限は手で進める時計（`startTimer`）で切らせ、経過時間も注入した時計で測る（実時間で 15 秒待たない）。
  - 正常: HTML（main の中・題・script を除く）、text/plain、Shift_JIS の charset と meta、IPv6 のリテラル、リダイレクト 3 回の後に読む。調べたアドレスへ直接つなぐこと、TLS の名前の検証が URL のホスト名であること、Cookie・Authorization・Referer を送らず accept-encoding が identity であることを見た。
  - 断る: http:・ftp:・認証情報・既定外のポート（8443・80）・127.0.0.1・localhost・*.localhost・[::1]・[::ffff:127.0.0.1]・0x7f.1・2130706433・127.1・169.254.169.254・10.0.0.1・NAT64 のリテラル・.local・点の無い名前・URL でない文字列（いずれも名前を引かず接続しない）。名前を引いた答えが 127.0.0.1・10/8・169.254.169.254・100.64/10・::1・fe80::1・fd12::1・IPv4 写像（ループバック・プライベート）・IPv4 互換・NAT64・6to4・Teredo・公開とプライベートの混在（v4・v6）のとき断り、接続しない。DNS の再バインド（2 回目の答えがループバック）で、名前を引くのは 1 回で、検査したアドレスへつなぐこと。
  - リダイレクト: 4 回目で `redirect_limit`（サーバーが受けたのは 4 件）、自分への・2 つの間の循環、プライベートに解ける名前・http:・既定外のポート・リテラルの IP・認証情報・ftp: へのリダイレクトを断り、断った先へ接続しないこと。リダイレクトで受け取った Cookie を次の要求に付けないこと。Location の無い 302・304・解釈できない Location は `network_error`。
  - 読めない: PDF・XHTML・Content-Type なし・gzip・不正な UTF-8・NUL・知らない charset、text/plain だけを求めた要求での HTML。空: script だけ・空白だけ・204。会員限定: 401・407・WWW-Authenticate 付きの 403・パスワードの入力欄。HTTP のエラー: 403・404・410・500。大きさ: ちょうど 2,000,000 バイトは読み、1 バイト超えは 2,000,000 で `too_large`。時間切れ: 応答の前・本文の途中（受け取った 10 バイトを数える）・名前を引く間。接続の失敗: 名前が引けない・答えが空・閉じたポート・信頼できない証明書（サーバーに要求が届かない）・本文の途中の切断。
  - すべての報告を domain の `webPageAttemptErrors`（上限ちょうどの記録の検査を含む）に通し、`WebFetchResult` を契約の JSON Schema で検査した。上限の外の要求（2MB 超・0 バイト・15 秒超・リダイレクト 4・負・型の空・PDF・重複・Cookie を送る・別の schema）は例外。取得の口は read のときだけ出典の ID・題・本文・取得時刻を持ち、例外を投げないこと。
  - 検査を外す（答えのアドレスの検査・リダイレクト先の検査・循環の検査・パスワード欄・Cookie の付与・ポートの検査・2000::/3 の検査・リダイレクトの回数）と、それぞれ試験が落ちることを手元で確かめた。
- `apps/core/dist/web-page-text.test.js`: 10/10 合格。Content-Type の読み方、文字コードの順（BOM・charset・meta・UTF-8、UTF-16LE の BOM、読めない場合）、文字参照、空白の整え、除く要素、main／article の選び方、hidden・入れ子・表・改行、形の崩れ（閉じない script・閉じないタグ・タグでない `<`・大文字）、パスワードの入力欄（script の中の文字列は数えない）、題の 200 コードポイント（サロゲートペア）。
- `apps/core/dist/retention-entries.test.js`・`research-executor.test.js`: 変わらず合格。
- 期待値は手で書いた。ホスト名は予約名（example.com・example.org・example.net）、アドレスは合成の値で、接続はすべて 127.0.0.1 の模擬のサーバー。**実際のサイト・実 DNS への接続、実サイトでの取り出しの品質・会員限定の見分けの誤り・文字コードの分布は未実施**（B15 と本人の承認の後）。`tests/test-map.json` は変えていない（X18 の製品の記録は B07 の予算の範囲で、取得の模擬の試験は調査の統合試験 B12-06 で対応させる）。

## 残ること

- 製品の配線（U773）。B12-03 の検索の口（予算の予約を含む）と要約の口がそろったときに、CLI の start で口を渡し、調査の受付を開く。
  - **追記（2026-12-01、ADR 0214）**: 要約の口を実装し、製品の配線を作った。取得の口は `research-ports.ts` が `createResearchFetchPort({ fetcher: createWebPageFetcher() })` で作り、検索・要約の口とそろったときだけ渡す。要約へ渡す本文の長さ（U777）は要約の口で 1 ページ 4,000 字・12,000 バイトまでに切ることにした（U891）。
- 実際のサイトでの確認（U778）: 日本語の主要なサイトでの取り出しの品質、会員限定・文字コード・Content-Type の分布、遅延と失敗率。B15 と本人の承認の後。
- U765〜U777 の暫定の見直し（特に会員限定の見分け方・HTML の取り出し方・宣言の無い文字コード）。
- 統合試験と証拠（B12-06）。
  - **追記（2026-12-02、ADR 0215）**: 統合試験と模擬の証拠を作った。製品の取得器のまま名前解決と接続先だけを模擬へ向け、取得の結果の区別（`read`・`http_error`・`unreadable_format`・`login_required`・`empty_text`）と、プライベートなアドレスへのリダイレクト・内向きを含む名前解決を接続の前に断ること（内向きのアドレスへの接続 0）、ページの要求に鍵・Cookie・認証・Referer が無いこと、URL が保存・ログに残らないことを観測した。実サイトは未実施（U778）。
