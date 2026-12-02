# 開発手順

## ローカル環境

- 基準: Node.js 24.19.0 / pnpm 12.11.2。24 系 / 固定 pnpm 版の対応範囲は package.json に記載。
- 初回・lockfile 更新後: `pnpm install --frozen-lockfile`。通常の確認: `pnpm run check`。
- package.json と pnpm-lock.yaml は同時に変更する。ワークスペース一覧は pnpm-workspace.yaml の具体的パスで一元管理する（glob は使わない）。
- 開発依存は `pnpm add -Dw <package>@<version>`、各 workspace は `pnpm --filter @buddy/<name> add <package>@<version>`。内部依存には `workspace:*` を使う。
- 初回は `pnpm run hooks:install` も実行する。npm から移行する既存 clone は各 node_modules を削除してから pnpm でインストールする。
- TypeScript は 6.0.3 を固定。typescript-eslint 8.71.2 の対応範囲が `>=4.8.4 <6.1.0` のため、6.1 以上へ単独更新しない。
- `@types/node` は実行環境の Node.js 24 系に合わせ、24.19.2 を固定する。
- Dependabot は TypeScript 6.1 以上と `@types/node` 25 以上を更新対象から除外する。互換範囲内の更新は継続する。上限の見直し時は linter の対応範囲または Node の実行環境・型定義を揃え、lockfile と本手順を更新して全 OS の CI を確認する。
- 共通層の tsconfig は DOM / Node の型を読み込まない。Core / storage / platform のみ Node 型を追加する。
- デスクトップ（apps/desktop）は main・preload が Electron の型定義のため DOM と Node の型を使い、main の純粋なモジュールは DOM なしでも型検査する（tsconfig.pure.json）。UI レンダラーは DOM の型だけを使い、画面は HeroUI と Tailwind CSS で作る（ADR 0024。HeroUI の型定義の都合で renderer の tsconfig だけ skipLibCheck を有効にしている）。lint で UI レンダラーから Electron・Node・`@buddy/core`・`@buddy/platform`・`@buddy/client`・ws を、main から中枢・保存・OS アダプターを読み込めないようにしている（ADR 0015）。main は接続の状態機械（`@buddy/client`）・ws・自宅の指紋の収集の出口（`@buddy/platform/home-fingerprint`）だけを読み込め、main の試験と `hub-test-support.ts` だけが同じプロセスで中枢を起動する（ADR 0025）。
- 端末側の接続（packages/client）は Node・DOM の型を読み込まない（tsconfig.json）。試験と模擬だけを Node の型で型検査する（tsconfig.test.json）。
- デスクトップの開発起動は `pnpm --filter @buddy/desktop dev`（[apps/desktop/README.md](../apps/desktop/README.md)）。初回の起動で Electron のバイナリを取得する。`pnpm install` と CI では取得しない。
- `.env` は現段階では不要。個人の認証、データ、設定はリポジトリ外または gitignore 対象に置く。

## Codex / Claude Code

共通指示は AGENTS.md の一か所で管理する。Codex は AGENTS.md を、Claude Code は CLAUDE.md（`@AGENTS.md` で AGENTS.md を読み込む）を読む。Windows の symlink 設定に依存しない。
各製品へのログインとモデル・承認の設定は本人の環境で行い、リポジトリには固定しない。

## 並行して作業する場合

タスクごとにブランチ / worktree を分け、同じ作業ツリーを複数のエージェントで編集しない。各 worktree で `pnpm install --frozen-lockfile` と `pnpm run hooks:install` を行う。

## 試験と CI

GitHub Actions は Ubuntu / Windows / macOS のそれぞれで `pnpm run check` と同じ検査を行う。所要時間を短くするため、OS ごとに試験を 4 つの shard（job）へ分けて並列に実行する（`.github/workflows/verify-os.yml`）。

- shard 1: doctor・format:check・contracts:check・lint・build・typecheck・security:check・security:setup・security:staged と、割り当てられた試験。shard 2〜4: doctor・build と、割り当てられた試験。
- 試験ファイルの割り当ては `node scripts/run-tests.mjs --shard <番号>/<総数>`。`scripts/test-shard-weights.json` の重みから決まる（重みは負荷の目安にすぎず、ずれても漏れや重複は起きない）。`--list` は実行せず対象を表示する。模擬証拠を作る統合試験の shard（B06 は 1、B07 は 2、B04 は 3、B05 は 4）は重みの `pinned` で先に固定し（workflow の条件と同じ）、`scripts/test-shards.test.mjs` が検査する。重い B04・B07 の統合試験はこれで別々の shard に入る。引数なしの `pnpm test` は全ファイルを実行する。
- 重み（`files`）は、CI の spec reporter のログにある試験ごとの時間をファイルごとに足した秒数の、Ubuntu・Windows・macOS の中央値（3 秒未満のファイルは載せず、既定の 1）。2026-11-27 の PR #347 の CI（run 46019891949、Windows の shard 1 は再実行の成功分も）から取った。`reserved` の shard 1 の 200 は、shard 1 だけが行う静的検査（Windows で約 170 秒、Ubuntu で約 95 秒）を、3 ファイルの同時実行の試験の秒数に直した目安。試験ファイルの時間が大きく変わったら、同じ方法で取り直す。shard の時間がずれると、DB を使う試験が 1 つの shard に集まり、同期（fsync）の遅い Windows で試験の 20 秒の上限を超えることがある（Issue #348）。
- DB を使う試験は、移行済みの DB の雛形をプロセスで 1 つ作って試験ごとに写す（`apps/core/src/api-test-support.ts` の `copyMigratedDatabase`（DB worker 用、store_generation つき）・`copyMigrationsOnlyDatabase`（書込み接続を直接開いて `applyMigrations` する試験用）、`packages/storage/src/operation-test-support.ts` の `openSeededDatabase`・`copyMigrationsOnlyDatabase`）。新しいファイルへの全マイグレーションは 1 回で同期（fsync）を 34 回行う（Linux で計測）。マイグレーション自体・新しいファイルからの起動を確かめる試験は、雛形を使わずに直接作る。
- Core を新しいデータディレクトリで起動する試験は、起動の前に `seedMigratedCoreDatabase(dataDir)`（`apps/core/src/api-test-support.ts`）で、全マイグレーションだけの雛形を DB の名前で写す（`startEventCore` は自動で行う。デスクトップの `startHub` は同じ扱いの道具を `hub-test-support.ts` に持つ）。Core の起動の経路と照合（マイグレーションの照合・健全性・鍵の照合値・世代の結び付け）は変わらず、雛形には世代・照合値・行が無いので新しい DB と同じ扱いになる。DB の名前で始まるファイル・復元の差し替えの記録があれば写さない（[ADR 0219](adr/0219-core-start-tests-migrated-template.md)）。新しいファイルからの起動そのものを確かめる試験は、`startCore` を直接使い、雛形を写さない。
- 合成のデータを置く準備は 1 つの transaction にまとめる（文ごとの COMMIT はそれぞれ同期する）。製品の命令（`runImmediate` を使うもの）は入れ子の transaction を拒むので、その外で実行する。
- Windows の CI では同期が 1 回 30〜40 ms ほどかかり（Linux の計測と CI の試験の時間からの見積もり）、試験の時間の大半が同期の待ちになる。Issue #348 の時間切れは、shard 1 で同時に動く DB の試験ファイルがそろって数十秒止まった時間帯に、上限 20 秒の試験が当たったもの（[ADR 0206](adr/0206-windows-ci-fsync-load-in-tests.md)。停止の原因がディスクの待ちであることは推測で、Windows では確かめていない）。試験を足すときは、準備の同期を増やさない。試験ファイルごとの同期の回数は、`fsync`・`fdatasync` を数える `LD_PRELOAD` の共有ライブラリなどで Linux で数えられる（ADR 0206）。
- 各ファイルがちょうど 1 回実行されること、`Verify (<os>)` が成立することは `scripts/test-shards.test.mjs` が検査する。試験を追加・削除しても割り当ては自動で更新される。
- main の ruleset が要求する `Verify (<os>)` は、その OS の全 shard の合否を表す集約 job（`ci.yml`）。上流の結果が成功以外（失敗・取り消し・スキップ）なら失敗する。reusable workflow の構文エラーなどで集約 job 自体が作られない場合は、必須チェックが成立しないためマージできない。
- `scripts/test-shards.test.mjs` が検査するのは workflow の構造と条件式の文字列まで。GitHub 上での部分的な matrix の失敗・取り消しは再現しないので、集約の仕組みを変えるときは失敗する run を実際に起こして証拠を残す。
- 1 PR あたり macOS の job が 4 つ（shard）になる。標準の runner では macOS の同時実行は 5 job までなので、複数の PR が同時に動くと待ちが出る。待ちが目立つ場合は macOS だけ shard を減らすことを検討する。
- 模擬証拠の `source_sha256` と現行ソースの一致（記録の現在性 G1/G4）は、通常の PR CI の必須条件にしない（[ADR 0085](adr/0085-evidence-identity-and-freshness.md)）。PR の CI は実行器の期待値（G5）と `tests/test-map.json` の構造・参照・期待値の整合を検査する。証拠は macOS の既存 shard 1（B06）・shard 2（B07・B12）・shard 3（B04・B13）・shard 4（B05・B11）で生成して artifact に残し、追加の macOS job は作らない。strict な照合は `pnpm run evidence:check` を工程の完了時と main の freshness の確認で実行し、`Verify (<os>)` の必須チェックとは分ける。
- `evidence-freshness.yml` は push: main・週 1 回の schedule・workflow_dispatch で、読み取りのみ（`contents: read`）で記録の現在性を検査する。不一致は job summary に出し、必須チェックとは分ける。更新は、CI の macOS shard 1〜4 の artifact をワーカーが取り込む PR（または `Simulated evidence (macOS)` の手動生成）で行う。bot PR・`contents: write` は作らない。
- 権限は contents: read、外部 API キーや実データは不要。Actions は取得時点の commit SHA で固定している。

- `scripts/*.test.mjs`: lint 設定が禁止した直接 import を実際に拒否するかを検証。
- 製品の TypeScript 試験: 対象 workspace の `src/**/*.test.ts` に追加し、ビルド後の `dist/**/*.test.js` を実行。
- デスクトップは Electron を import しない main の純粋なモジュール、UI レンダラーの純粋なモジュールとサーバー描画（react-dom/server）、ビルド後の画面の CSP の検査を試験し、Electron 本体は CI で起動・取得しない。実機の確認は B01-05。
- `tests/integration/**/*.test.mjs`: 模擬 provider や故障注入を使う統合試験（B04・B05・B06・B07・B11・B12・B13。実行器と証拠の対応は [tests/integration/README.md](../tests/integration/README.md)）。
- `pnpm test` の前に TypeScript をビルドする。`pnpm run check` はビルドを含む。workspace 間の import は依存先の `dist` の型定義を読むため、`pnpm run check` はビルド（依存順）を型検査より先に行う。クリーンな状態（`node scripts/clean.mjs` の後）でも通ることを確かめる。
- 非公開資料を CI へ持ち込まない。`pnpm run design:check` はローカルに非公開 manifest がある場合だけ使う。
- 情報管理と履歴確認は [公開前確認](public-release.md) を参照する。
- スキーマ・生成型・OpenAPI は `pnpm run contracts:check` で検査し、`pnpm run check` に含める。型の更新は `pnpm run contracts:generate`。わざと壊した契約が落ちることも `scripts/contract-gate.test.mjs` で確かめる。CI 合格は製品動作の完成を意味しない。
- 直接 import の静的検査は依存境界を守る補助であり、サードパーティーの推移的依存や実行時隔離を証明しない。
- 実機の音声停止、OS 鍵管理、実請求は該当工程で別に検証する。

## 性能の実測（任意）

- 系譜の読み方の性能（ADR 0054 の U110・U143、ADR 0061 の U156）は `scripts/forget-lineage-benchmark.mjs` で測る。`pnpm test` には入れていない（数十秒から数分かかり、値が実行する機械に依存するため）。
- 実行: `pnpm run build` の後に `node scripts/forget-lineage-benchmark.mjs`。`--only one-year` / `--only ten-times` で片方だけ、`--with-reference` で参考の規模（元情報を 100 記憶で共有。閉包が大きい）も、`--json` で結果の JSON も出す。判定には、部分読みの計画が系譜の全件読みの計画と一致することも含む。
- 合成の DB は OS の一時ディレクトリに作り、終了時に消す。実データ・実機は使わない。結果の記録は ADR 0054 の「U110 の実測」（全件読み）と ADR 0061 の「実測」（部分読み）に置く。

## 公式資料

- [Codex の AGENTS.md](https://developers.openai.com/codex/guides/agents-md)
- [Claude Code の共有指示と import](https://code.claude.com/docs/en/memory)
- [Node.js リリース方針](https://nodejs.org/en/about/previous-releases)
- [pnpm workspace](https://pnpm.io/workspaces)
