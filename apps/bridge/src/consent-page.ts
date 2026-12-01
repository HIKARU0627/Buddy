// コネクターの許可の画面（ブリッジが返す HTML。ADR 0211）。
//
// - 見た目は Buddy のデスクトップ（ADR 0204）に合わせる: 地と、地より 1 段明るい面でまとまりを示し、浮いた面（この
//   画面のシート）だけに 2 層の影。角の丸みは 4 段（小 6px・箱 12px・島 28px・完全な丸）。配色はデスクトップの
//   テーマの値（HeroUI の既定と ADR 0024 の上書き）を写し、ライトとダークの両方を持つ。書体は OS の純正アプリと同じ。
// - 外部のスクリプト・フォント・画像を読まない。スクリプトは使わない。CSP で style だけを nonce で許す
//   （default-src 'none'、form-action は自分と戻り先の元だけ、frame-ancestors 'none'）。
// - 画面に出す値はすべてエスケープする。クライアントの名前は検証していない名乗りなので、「名乗っている名前」として出し、
//   判断の材料は戻り先のホストに置く（MCP の仕様の要求）。

import { randomBytes } from 'node:crypto';
import type { AuthorizePage, RedirectKind } from './oauth.js';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

export interface RenderedPage {
  readonly html: string;
  readonly headers: Readonly<Record<string, string>>;
}

const STYLE = `
:root {
  color-scheme: light dark;
  --radius-part: 6px;
  --radius-box: 12px;
  --radius-island: 28px;
  --bg: oklch(0.9702 0 0);
  --surface: oklch(1 0 0);
  --surface-2: oklch(0.9524 0.0013 286.37);
  --fg: oklch(0.2103 0.0059 285.89);
  --muted: oklch(0.49 0.0138 285.94);
  --border: oklch(0.9 0.004 286.32);
  --field-border: oklch(0.64 0.006 286);
  --field-bg: oklch(1 0 0);
  --accent: oklch(0.54 0.15 253.83);
  --accent-fg: oklch(0.9911 0 0);
  --danger: oklch(0.56 0.19 25.74);
  --warning: oklch(0.7819 0.1585 72.33);
  --success: oklch(0.62 0.17 150.81);
  --shadow-float:
    0 0 0 0.5px rgb(0 0 0 / 0.08),
    0 1px 3px rgb(0 0 0 / 0.08),
    0 12px 32px -8px rgb(0 0 0 / 0.18);
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: oklch(0.12 0.005 285.823);
    --surface: oklch(0.2103 0.0059 285.89);
    --surface-2: oklch(0.257 0.0037 286.14);
    --fg: oklch(0.9911 0 0);
    --muted: oklch(0.705 0.015 286.067);
    --border: oklch(0.32 0.006 286);
    --field-border: oklch(0.56 0.006 286);
    --field-bg: oklch(0.17 0.005 285.9);
    --accent: oklch(0.56 0.16 253.83);
    --success: oklch(0.7329 0.1935 150.81);
    --shadow-float:
      0 0 0 0.5px rgb(0 0 0 / 0.6),
      0 1px 3px rgb(0 0 0 / 0.4),
      0 12px 32px -8px rgb(0 0 0 / 0.55);
  }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 32px 16px;
  background: var(--bg);
  color: var(--fg);
  font: 14px/20px -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI',
    'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', 'Yu Gothic Medium',
    Meiryo, Roboto, 'Noto Sans JP', sans-serif;
  -webkit-font-smoothing: antialiased;
}
.sheet {
  width: 100%;
  max-width: 480px;
  background: var(--surface);
  border-radius: var(--radius-island);
  box-shadow: var(--shadow-float);
  padding: 28px;
  animation: enter 280ms cubic-bezier(0, 0, 0, 1);
}
@keyframes enter { from { opacity: 0; transform: translateY(6px) scale(0.99); } }
@media (prefers-reduced-motion: reduce) { .sheet { animation: none; } }
.head { display: flex; align-items: center; gap: 12px; }
.mark {
  flex: none;
  width: 40px; height: 40px;
  border-radius: 9999px;
  display: grid; place-items: center;
  background: color-mix(in oklab, var(--accent) 14%, transparent);
  color: var(--accent);
}
.eyebrow { margin: 0; color: var(--muted); font-size: 12px; line-height: 16px; }
h1 { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; letter-spacing: 0.01em; }
.lead { margin: 16px 0 0; color: var(--muted); }
.box {
  margin-top: 16px;
  background: var(--surface-2);
  border-radius: var(--radius-box);
  padding: 4px 16px;
}
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 12px 0; }
.row + .row { border-top: 1px solid var(--border); }
.label { flex: 0 0 100%; color: var(--muted); font-size: 12px; line-height: 16px; }
.value { font-weight: 600; overflow-wrap: anywhere; min-width: 0; }
.host {
  font-family: ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace;
  font-size: 15px;
}
.unnamed { color: var(--muted); font-weight: 400; }
.chip {
  display: inline-flex; align-items: center; gap: 4px;
  height: 24px; padding: 0 10px;
  border-radius: 9999px;
  font-size: 12px; line-height: 16px; font-weight: 600;
  white-space: nowrap;
}
.chip-known { background: color-mix(in oklab, var(--success) 16%, transparent); color: color-mix(in oklab, var(--success) 60%, var(--fg) 40%); }
.chip-local { background: color-mix(in oklab, var(--accent) 14%, transparent); color: color-mix(in oklab, var(--accent) 70%, var(--fg) 30%); }
.chip-unknown { background: color-mix(in oklab, var(--warning) 20%, transparent); color: color-mix(in oklab, var(--warning) 45%, var(--fg) 55%); }
.chip-fixed { background: var(--surface); color: var(--muted); font-weight: 500; }
.alert {
  display: flex; gap: 10px; align-items: flex-start;
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: var(--radius-box);
  font-size: 13px; line-height: 20px;
}
.alert svg { flex: none; margin-top: 2px; }
.alert-warning { background: color-mix(in oklab, var(--warning) 16%, transparent); color: color-mix(in oklab, var(--warning) 40%, var(--fg) 60%); }
.alert-danger { background: color-mix(in oklab, var(--danger) 13%, transparent); color: color-mix(in oklab, var(--danger) 70%, var(--fg) 40%); }
h2 { margin: 24px 0 8px; font-size: 14px; line-height: 20px; font-weight: 600; }
.scopes { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.scope {
  display: flex; gap: 12px; align-items: flex-start;
  padding: 12px 14px;
  border-radius: var(--radius-box);
  background: var(--surface-2);
}
label.scope { cursor: default; }
.scope strong { display: block; font-weight: 600; }
.scope p { margin: 2px 0 0; color: var(--muted); font-size: 13px; line-height: 18px; }
.scope .text { flex: 1; min-width: 0; }
.tick {
  flex: none; width: 20px; height: 20px; margin-top: 0;
  border-radius: var(--radius-part);
  display: grid; place-items: center;
  background: var(--accent); color: var(--accent-fg);
}
input[type='checkbox'] {
  flex: none; width: 20px; height: 20px; margin: 0;
  accent-color: var(--accent);
}
.shared { margin-top: 16px; padding: 12px 16px; }
.shared p { margin: 0; color: var(--muted); font-size: 13px; line-height: 20px; }
.shared p + p { margin-top: 6px; }
.field { margin-top: 24px; }
.field label { display: block; font-weight: 600; margin-bottom: 8px; }
.code {
  width: 100%;
  height: 48px;
  padding: 0 16px;
  border: 1px solid var(--field-border);
  border-radius: var(--radius-box);
  background: var(--field-bg);
  color: var(--fg);
  font: 600 18px/24px ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  transition: border-color 180ms cubic-bezier(0, 0, 0, 1), box-shadow 180ms cubic-bezier(0, 0, 0, 1);
}
.code::placeholder { color: var(--muted); opacity: 0.6; letter-spacing: 0.08em; }
.code:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in oklab, var(--accent) 25%, transparent); }
.code[aria-invalid='true'] { border-color: var(--danger); }
.hint { margin: 8px 0 0; color: var(--muted); font-size: 12px; line-height: 18px; }
code {
  font-family: ui-monospace, 'SF Mono', 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
  padding: 1px 6px;
  border-radius: var(--radius-part);
  background: var(--surface-2);
  color: var(--fg);
  overflow-wrap: anywhere;
}
.actions { display: flex; flex-direction: row-reverse; gap: 8px; margin-top: 24px; }
.button {
  flex: 1 1 0;
  min-height: 44px;
  padding: 0 20px;
  border: 1px solid transparent;
  border-radius: 9999px;
  font: inherit; font-weight: 600;
  cursor: default;
  user-select: none;
  transition: transform 180ms cubic-bezier(0, 0, 0, 1), background-color 180ms cubic-bezier(0, 0, 0, 1);
}
.button:active { transform: scale(0.98); }
.button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.primary { background: var(--accent); color: var(--accent-fg); }
.primary:hover { background: color-mix(in oklab, var(--accent) 90%, white 10%); }
.secondary { background: transparent; color: var(--fg); border-color: var(--field-border); }
.secondary:hover { background: var(--surface-2); }
.foot { margin: 20px 0 0; color: var(--muted); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.center { text-align: center; }
.center .mark { margin: 0 auto 12px; }
.center .lead { margin-top: 8px; text-align: start; }
.mark-danger { background: color-mix(in oklab, var(--danger) 13%, transparent); color: var(--danger); }
.mark-warning { background: color-mix(in oklab, var(--warning) 20%, transparent); color: color-mix(in oklab, var(--warning) 50%, var(--fg) 50%); }
@media (max-width: 480px) {
  body { padding: 16px 12px; place-items: start center; }
  .sheet { padding: 22px 18px; border-radius: 24px; }
  .actions { flex-direction: column; }
  .actions .button { flex: none; width: 100%; }
  h1 { font-size: 19px; }
}
@media (forced-colors: active) {
  .sheet, .box, .scope, .alert { border: 1px solid CanvasText; }
}
`;

const ICON_MARK = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.25" stroke="currentColor" stroke-width="1.5"/><circle cx="9" cy="11" r="1.25" fill="currentColor"/><circle cx="15" cy="11" r="1.25" fill="currentColor"/><path d="M9 14.75c.8.83 1.83 1.25 3 1.25s2.2-.42 3-1.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
const ICON_TICK = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_WARNING = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.75l6.5 11.5h-13L8 1.75z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 6.25v3.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11.6" r=".9" fill="currentColor"/></svg>`;
const ICON_STOP = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.25" stroke="currentColor" stroke-width="1.5"/><path d="M12 7.75v5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><circle cx="12" cy="16" r="1.1" fill="currentColor"/></svg>`;
const ICON_LOCK = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5.75" y="10.75" width="12.5" height="9" rx="2.25" stroke="currentColor" stroke-width="1.5"/><path d="M8.75 10.75V8a3.25 3.25 0 016.5 0v2.75" stroke="currentColor" stroke-width="1.5"/></svg>`;

const REDIRECT_CHIP: Readonly<Record<RedirectKind, string>> = {
  claude: '<span class="chip chip-known">Claude（Anthropic）</span>',
  loopback:
    '<span class="chip chip-local">このコンピューターの上のアプリ</span>',
  other: '<span class="chip chip-unknown">初めて見る戻り先</span>',
};

function headersFor(
  nonce: string,
  redirectOrigin: string | null,
): Readonly<Record<string, string>> {
  const formAction = ["'self'"];
  if (redirectOrigin !== null) formAction.push(redirectOrigin);
  return {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': [
      "default-src 'none'",
      `style-src 'nonce-${nonce}'`,
      `form-action ${formAction.join(' ')}`,
      "frame-ancestors 'none'",
      "base-uri 'none'",
    ].join('; '),
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
  };
}

function documentOf(nonce: string, title: string, body: string): string {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;
}

function formatUntil(iso: string): string {
  // 中枢の時計の時刻（UTC）。本人のタイムゾーンはブリッジでは分からないので、UTC と書いて出す。
  return `${iso.slice(0, 16).replace('T', ' ')}（UTC）`;
}

export function renderAuthorizePage(
  page: AuthorizePage,
  redirectOrigin: string | null,
  nonce: string = randomBytes(16).toString('base64'),
): RenderedPage {
  const headers = headersFor(nonce, redirectOrigin);
  if (page.kind === 'error')
    return {
      headers,
      html: documentOf(
        nonce,
        `${page.title} — Buddy`,
        `<main class="sheet center" aria-labelledby="title">
<div class="mark mark-danger">${ICON_STOP}</div>
<h1 id="title">${escapeHtml(page.title)}</h1>
<p class="lead">${escapeHtml(page.message)}</p>
<p class="foot">この画面は閉じてかまいません。</p>
</main>`,
      ),
    };
  if (page.kind === 'locked')
    return {
      headers,
      html: documentOf(
        nonce,
        '許可を止めています — Buddy',
        `<main class="sheet center" aria-labelledby="title">
<div class="mark mark-warning">${ICON_LOCK}</div>
<h1 id="title">許可を一時的に止めています</h1>
<p class="lead">接続コードの誤りが続いたため、${escapeHtml(formatUntil(page.until))}まで新しい許可を受け付けません。心当たりがなければ、誰かが接続を試みています。中枢で <code>buddy-bridge connector list</code> を実行し、許可の一覧を確かめてください。</p>
</main>`,
      ),
    };
  const name =
    page.clientName === null
      ? '<span class="value unnamed">名乗っていません</span>'
      : `<span class="value">${escapeHtml(page.clientName)}</span>`;
  const unknownWarning =
    page.redirectKind === 'other'
      ? `<div class="alert alert-warning" role="note">${ICON_WARNING}<span>許可すると、接続の鍵がこのホストへ渡ります。自分で始めた接続で、戻り先のホストに心当たりがあるときだけ許可してください。</span></div>`
      : '';
  const error =
    page.error === null
      ? ''
      : `<div class="alert alert-danger" role="alert" id="code-error">${ICON_WARNING}<span>${escapeHtml(page.error)}</span></div>`;
  const writeScope = page.writeRequested
    ? `<li><label class="scope" for="allow-write"><input type="checkbox" id="allow-write" name="allow_write"><span class="text"><strong>状態の変更と調べ物</strong><p>気づきを開く・閉じる・スヌーズする、調べ物を頼む（調べ物は予算を使います）。必要なときだけ選んでください。</p></span></label></li>`
    : '';
  const body = `<main class="sheet" aria-labelledby="title">
<form method="post" action="/oauth/authorize" autocomplete="off">
<input type="hidden" name="request_id" value="${escapeHtml(page.requestId)}">
<header class="head">
<div class="mark">${ICON_MARK}</div>
<div><p class="eyebrow">Buddy コネクター</p><h1 id="title">接続の許可</h1></div>
</header>
<p class="lead">次のアプリが、あなたの Buddy に接続しようとしています。戻り先を確かめてから許可してください。</p>
<section class="box" aria-label="接続を求めているアプリ">
<div class="row"><span class="label">名乗っている名前</span>${name}</div>
<div class="row"><span class="label">許可した後に戻る先</span><span class="value host">${escapeHtml(page.redirectHost)}</span>${REDIRECT_CHIP[page.redirectKind]}</div>
</section>
${unknownWarning}
<h2>許す範囲</h2>
<ul class="scopes">
<li class="scope"><span class="tick">${ICON_TICK}</span><span class="text"><strong>読み取り</strong><p>気づきの一覧と根拠の要約、接続と同期の状態、状態の概要、操作の状態</p></span><span class="chip chip-fixed">いつも</span></li>
${writeScope}
</ul>
<section class="box shared" aria-label="接続先へ渡るもの">
<p>許可すると、気づきの題・期限・件数、接続の状態などが、接続したアプリの会社のクラウドへ渡ります。メールの本文・件名・添付は渡しません。</p>
<p>操作の承認・実行、端末の登録はできません（Buddy のデスクトップでだけ行えます）。</p>
</section>
<div class="field">
<label for="connect-code">接続コード</label>
<input class="code" id="connect-code" name="connect_code" type="text" inputmode="text" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="32" placeholder="XXXX-XXXX-XXXX-XXXX" aria-describedby="code-hint${page.error === null ? '' : ' code-error'}"${page.error === null ? '' : ' aria-invalid="true"'} required>
${error}
<p class="hint" id="code-hint">中枢で <code>buddy-bridge connector code</code> を実行すると表示されます。10 分・1 回限りです。</p>
</div>
<div class="actions">
<button class="button primary" type="submit" name="decision" value="allow">許可する</button>
<button class="button secondary" type="submit" name="decision" value="deny" formnovalidate>拒否する</button>
</div>
<p class="foot">接続先: ${escapeHtml(page.resource)}</p>
</form>
</main>`;
  return {
    headers,
    html: documentOf(nonce, '接続の許可 — Buddy', body),
  };
}
