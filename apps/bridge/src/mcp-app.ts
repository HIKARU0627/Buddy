// 気づきの一覧を会話の中に出す小さな表示（MCP Apps の ui:// の資源。ADR 0211）。
//
// - SDK（@modelcontextprotocol/ext-apps）は使わず、表示の側の最小の手順（ui/initialize → ui/notifications/initialized、
//   ui/notifications/tool-result で list_candidates の structuredContent を受けて描く、host-context-changed で配色を
//   変える、ui/resource-teardown に答える、size-changed で高さを知らせる）だけを postMessage の JSON-RPC で書く。
// - 読み取りだけ。状態を変えるボタンは置かない（会話の側のツールで行う。表示からツールを呼ばない）。
// - 外部へ接続しない（connectDomains は空）。値は textContent で入れ、HTML として解釈させない。
// - 見た目は許可の画面と同じ Buddy の配色・角の丸み（ADR 0204）。ホストの配色の指定があればそれに従い、無ければ OS の設定。

export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';
export const MCP_APP_PROTOCOL_VERSION = '2026-01-26';

const STYLE = `
:root {
  color-scheme: light dark;
  --bg: transparent;
  --surface: oklch(1 0 0);
  --surface-2: oklch(0.9524 0.0013 286.37);
  --fg: oklch(0.2103 0.0059 285.89);
  --muted: oklch(0.49 0.0138 285.94);
  --border: oklch(0.9 0.004 286.32);
  --accent: oklch(0.54 0.15 253.83);
  --warning: oklch(0.7819 0.1585 72.33);
  --success: oklch(0.62 0.17 150.81);
  --violet: oklch(0.55 0.17 300);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
    --surface: oklch(0.2103 0.0059 285.89);
    --surface-2: oklch(0.257 0.0037 286.14);
    --fg: oklch(0.9911 0 0);
    --muted: oklch(0.705 0.015 286.067);
    --border: oklch(0.32 0.006 286);
    --accent: oklch(0.62 0.16 253.83);
    --success: oklch(0.7329 0.1935 150.81);
    --violet: oklch(0.7 0.14 300);
  }
}
:root[data-theme='dark'] {
  color-scheme: dark;
  --surface: oklch(0.2103 0.0059 285.89);
  --surface-2: oklch(0.257 0.0037 286.14);
  --fg: oklch(0.9911 0 0);
  --muted: oklch(0.705 0.015 286.067);
  --border: oklch(0.32 0.006 286);
  --accent: oklch(0.62 0.16 253.83);
  --success: oklch(0.7329 0.1935 150.81);
  --violet: oklch(0.7 0.14 300);
}
:root[data-theme='light'] { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--fg);
  font: 14px/20px -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI',
    'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', 'Yu Gothic Medium',
    Meiryo, Roboto, 'Noto Sans JP', sans-serif;
  -webkit-font-smoothing: antialiased;
}
.panel { background: var(--surface); border-radius: 12px; padding: 16px; }
.top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
h1 { margin: 0; font-size: 15px; line-height: 20px; font-weight: 600; }
.asof { color: var(--muted); font-size: 12px; line-height: 16px; }
.counts { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 12px; padding: 0; list-style: none; }
.count {
  display: inline-flex; align-items: center; gap: 6px;
  height: 24px; padding: 0 10px; border-radius: 9999px;
  background: var(--surface-2); color: var(--muted);
  font-size: 12px; line-height: 16px;
}
.count b { color: var(--fg); font-weight: 600; font-variant-numeric: tabular-nums; }
.list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.item {
  display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: start;
  padding: 12px; border-radius: 12px; background: var(--surface-2);
  animation: enter 280ms cubic-bezier(0, 0, 0, 1) both;
}
@keyframes enter { from { opacity: 0; transform: translateY(4px); } }
@media (prefers-reduced-motion: reduce) { .item { animation: none; } }
.icon {
  width: 32px; height: 32px; border-radius: 9999px;
  display: grid; place-items: center;
  background: color-mix(in oklab, var(--tone) 15%, transparent); color: var(--tone);
}
.tone-overlap { --tone: var(--accent); }
.tone-deadline { --tone: color-mix(in oklab, var(--warning) 75%, var(--fg) 25%); }
.tone-reply { --tone: var(--violet); }
.tone-research { --tone: var(--success); }
.main { min-width: 0; }
.title { font-weight: 600; overflow-wrap: anywhere; }
.meta { display: flex; flex-wrap: wrap; gap: 4px 10px; margin-top: 4px; color: var(--muted); font-size: 12px; line-height: 16px; }
.state { display: inline-flex; align-items: center; gap: 4px; }
.dot { width: 6px; height: 6px; border-radius: 9999px; background: currentColor; }
.state-new { color: var(--accent); font-weight: 600; }
.empty { padding: 20px 12px; text-align: center; color: var(--muted); border-radius: 12px; background: var(--surface-2); }
.more { margin: 10px 0 0; color: var(--muted); font-size: 12px; line-height: 16px; }
.waiting { color: var(--muted); }
`;

// 表示の側の手順（ブラウザーで動く。値は textContent で入れる）。
const SCRIPT = `
(() => {
  const PROTOCOL = ${JSON.stringify(MCP_APP_PROTOCOL_VERSION)};
  let nextId = 1;
  const waiting = new Map();
  const post = (message) => window.parent.postMessage(message, '*');
  const notify = (method, params) => post({ jsonrpc: '2.0', method, params: params || {} });
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    post({ jsonrpc: '2.0', id, method, params });
  });
  const applyContext = (context) => {
    if (!context || typeof context !== 'object') return;
    if (context.theme === 'light' || context.theme === 'dark')
      document.documentElement.dataset.theme = context.theme;
  };
  const ICONS = {
    schedule_overlap: 'M4 7.5h16M8 4v3M16 4v3M5.5 6h13a1.5 1.5 0 011.5 1.5v11a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 18.5v-11A1.5 1.5 0 015.5 6zM8 12h5M11 15.5h5',
    mail_deadline: 'M12 7.5V12l3 2M12 20a8 8 0 100-16 8 8 0 000 16z',
    mail_reply: 'M4.5 7l7.5 5.5L19.5 7M5.5 5.5h13A1.5 1.5 0 0120 7v10a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 17V7a1.5 1.5 0 011.5-1.5z',
    research_done: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20M8 10.5l2 2 3.5-3.5',
  };
  const TONES = { schedule_overlap: 'tone-overlap', mail_deadline: 'tone-deadline', mail_reply: 'tone-reply', research_done: 'tone-research' };
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const icon = (kind) => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '18'); svg.setAttribute('height', '18'); svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none'); svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', ICONS[kind] || ICONS.research_done);
    path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  };
  const deadlineText = (deadline) => {
    if (!deadline || typeof deadline !== 'object') return '期限なし';
    if (deadline.kind === 'instant') return '期限 ' + String(deadline.local_datetime).replace('T', ' ');
    if (deadline.kind === 'date') return '期限 ' + String(deadline.date);
    if (deadline.kind === 'unresolved') return '期限あり（日時は未定）';
    return '期限なし';
  };
  const root = document.getElementById('root');
  const render = (data) => {
    if (!data || typeof data !== 'object' || !Array.isArray(data.candidates)) return;
    root.replaceChildren();
    const panel = el('section', 'panel');
    panel.setAttribute('aria-label', '気づきの一覧');
    const top = el('div', 'top');
    top.appendChild(el('h1', '', '気づき'));
    if (typeof data.as_of === 'string')
      top.appendChild(el('span', 'asof', data.as_of.slice(0, 16).replace('T', ' ') + ' UTC 時点'));
    panel.appendChild(top);
    const counts = el('ul', 'counts');
    const c = data.counts || {};
    for (const [key, label] of [['new', '新着'], ['seen', '確認済み'], ['acted', '対応した'], ['snoozed', 'スヌーズ中']]) {
      const item = el('li', 'count', label + ' ');
      item.appendChild(el('b', '', String(Number(c[key]) || 0)));
      counts.appendChild(item);
    }
    panel.appendChild(counts);
    if (data.candidates.length === 0) {
      panel.appendChild(el('p', 'empty', 'いま見る気づきはありません。'));
    } else {
      const list = el('ul', 'list');
      data.candidates.forEach((candidate, index) => {
        const item = el('li', 'item');
        item.style.animationDelay = Math.min(index, 8) * 30 + 'ms';
        const badge = el('span', 'icon ' + (TONES[candidate.kind] || 'tone-research'));
        badge.appendChild(icon(candidate.kind));
        item.appendChild(badge);
        const main = el('div', 'main');
        main.appendChild(el('div', 'title', String(candidate.title || '')));
        const meta = el('div', 'meta');
        meta.appendChild(el('span', '', String(candidate.kind_label || '')));
        meta.appendChild(el('span', '', deadlineText(candidate.deadline)));
        const state = el('span', 'state' + (candidate.state === 'new' ? ' state-new' : ''));
        state.appendChild(el('span', 'dot'));
        state.appendChild(document.createTextNode(String(candidate.state_label || '')));
        meta.appendChild(state);
        main.appendChild(meta);
        item.appendChild(main);
        list.appendChild(item);
      });
      panel.appendChild(list);
    }
    if (data.truncated === true) panel.appendChild(el('p', 'more', 'ほかにもあります。会話で続きを頼めます。'));
    root.appendChild(panel);
  };
  let lastHeight = 0;
  const reportSize = () => {
    const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (height === lastHeight) return;
    lastHeight = height;
    notify('ui/notifications/size-changed', { height });
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(reportSize).observe(document.body);
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent) return;
    const message = event.data;
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0') return;
    if (message.method === undefined && 'id' in message) {
      const entry = waiting.get(message.id);
      if (!entry) return;
      waiting.delete(message.id);
      if (message.error) entry.reject(message.error); else entry.resolve(message.result);
      return;
    }
    if (message.method === 'ui/notifications/tool-result') render(message.params && message.params.structuredContent);
    else if (message.method === 'ui/notifications/host-context-changed') applyContext(message.params);
    else if (message.method === 'ui/resource-teardown' && 'id' in message) post({ jsonrpc: '2.0', id: message.id, result: {} });
    else if ('id' in message && typeof message.method === 'string') post({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not found' } });
  });
  request('ui/initialize', {
    appInfo: { name: 'buddy-candidates', version: '0.0.0' },
    appCapabilities: {},
    protocolVersion: PROTOCOL,
  }).then((result) => {
    applyContext(result && result.hostContext);
    notify('ui/notifications/initialized', {});
    reportSize();
  }, () => undefined);
})();
`;

export function candidatesViewHtml(): string {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>気づき — Buddy</title>
<style>${STYLE}</style>
</head>
<body>
<div id="root"><p class="waiting">気づきを読み込んでいます…</p></div>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
