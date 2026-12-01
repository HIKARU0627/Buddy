# @buddy/bridge

中枢（Core）と同じマシンで動く小さな窓口です（[ADR 0143](../../docs/adr/0143-bridge-muse-window.md)）。Core へは HTTPS の端末（`hub_local`）として接続し、Muse 向けには絞った経路だけを独自トークンの認証で公開します。デスクトップアプリ（主 UI）の追加の窓口で、置き換えではありません。Core のコードは読み込みません。

公開する経路は、候補の一覧・根拠・状態の変更（open・dismiss・snooze など）、接続と同期の状態、状態照会（スナップショット・予算・操作）、イベントのポーリング、調べ物の依頼だけです。操作の承認・ペアリング・端末管理・OAuth の開始・Live・キャンバスは公開しません。気づきの根拠は、取り直した予定の題・メールの引用・抄録（本文に当たる値）を落とし、確かめられたこと・引用の数・未読の有無だけを返します（ADR 0201）。

## 使い方

ビルド後（`pnpm run build`）、リポジトリのルートで次のように動かします。

```sh
node apps/bridge/dist/cli.js init                 # 設定を作り、Muse 向けの認証トークンを 1 回だけ表示
node apps/bridge/dist/cli.js pair --code <8桁>    # 中枢の画面で開始したペアリングへ申請し、承認されたら保存
node apps/bridge/dist/cli.js serve                # 窓口を開く
node apps/bridge/dist/cli.js status               # 設定と中枢への到達性を表示（トークンは出さない）
```

- 設定ファイルは `~/.buddy-bridge/config.json`（環境変数 `BUDDY_BRIDGE_CONFIG` で変更可、権限 0600）。端末トークンを含むので、置き場所と権限を変えないでください。監査ログは同じ場所の `audit.log`（時刻・経路の名前・結果の状態だけ。本文・トークンは出ません）。
- `init` の後に、設定の `listen.host` をこのマシンの Tailscale のアドレス（100.x.x.x）へ変えてください（既定の 127.0.0.1 のままでは同じマシンからしか届きません。ワイルドカードは `serve` が拒否します）。
- `pair` は中枢の証明書の指紋を表示します。中枢の画面に出ている指紋と一致するか確かめてから、中枢の画面で申請を承認してください（申請の期限は 5 分）。
- Muse 側の登録手順（REST）は、Muse ワークスペース側のコネクタ文書（custom.buddy-bridge）にあります。

## Claude・Muse のコネクター（MCP と OAuth、ADR 0211）

Claude（Claude Duet・claude.ai・Claude Code）と Muse から、リモート MCP サーバーとして使えます。REST とは別の待ち受け（既定 `127.0.0.1:47445`）で、公開の基点の URL を設定したときだけ開きます（既定では閉じています）。公開の入口（Tailscale Funnel など）にはこちらだけを渡してください。手順は [docs/bridge/connector-setup.md](../../docs/bridge/connector-setup.md) にあります。

```sh
node apps/bridge/dist/cli.js connector url https://<公開の基点>   # 公開の基点を設定（コネクターの URL は <基点>/mcp）
node apps/bridge/dist/cli.js connector code                         # 許可の画面で入れる接続コード（10 分・1 回限り）
node apps/bridge/dist/cli.js connector list                         # 接続したクライアントと許可の一覧
node apps/bridge/dist/cli.js connector revoke <許可の ID> | --all   # 失効
node apps/bridge/dist/cli.js connector off                          # 閉じる
```

- 端点: `POST /mcp`（Streamable HTTP、JSON の応答）、`/.well-known/oauth-protected-resource`、`/.well-known/oauth-authorization-server`、`/oauth/register`（動的登録）・`/oauth/authorize`（許可の画面）・`/oauth/token`・`/oauth/revoke`。
- ツール: 読み取り 5 つ（気づきの一覧・根拠・接続と同期・状態の概要・操作の状態）と、許可の画面で選んだときだけの書き込み 2 つ（気づきの状態の変更・調べ物の依頼）。承認・ペアリング・端末管理は公開しません。気づきの一覧には、会話の中に出す小さな表示（MCP Apps）があります。
- 許可は 1 回限りの接続コードで本人を確かめ、PKCE（S256）と回転する refresh token を使います。クライアント・許可・コードは設定と同じ場所の `connector-state.json`（権限 0600）に hash だけで置きます。
