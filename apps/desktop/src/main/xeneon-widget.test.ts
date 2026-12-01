// iCUE のウィジェット（apps/desktop/xeneon-widget。ADR 0212）の形の試験。iCUE の CLI（icuewidget validate）はこの環境に
// ないので、公開の実例と同じ manifest.json の形・index.html の設定欄・通信先の番号・枠ごとの配置・状態ごとの表示を自前で
// 確かめる。iCUE の実機での確認は未実施（docs/xeneon-edge.md）。期待値は手で書く。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { WIDGET_PORT } from './edge-widget-server.js';

// happy-dom の型定義は main の型検査（skipLibCheck なし）と合わないので、型を読まずに読み込む（試験の文書だけに使う）。
const loadModule = createRequire(import.meta.url);
const { Window } = loadModule('happy-dom') as {
  Window: new (options: { width: number; height: number }) => HappyWindow;
};
interface HappyNode {
  getAttribute(name: string): string | null;
  querySelector(selector: string): HappyNode | null;
  querySelectorAll(
    selector: string,
  ): ArrayLike<HappyNode> & Iterable<HappyNode>;
  readonly textContent: string | null;
}
interface HappyWindow {
  readonly document: {
    createElement(tag: string): HappyNode;
    readonly body: { append(node: HappyNode): void };
  };
  readonly happyDOM: { close(): Promise<void> };
}

const dir = new URL('../../xeneon-widget/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), 'utf8');

interface WidgetLayout {
  readonly kind: string;
  readonly compact: boolean;
  readonly large: boolean;
}
interface WidgetApi {
  readonly PORT: number;
  readonly POLL_MS: number;
  layoutFor(width: number, height: number): WidgetLayout;
  viewOf(summary: unknown, fault: string | null): Record<string, unknown>;
  render(
    root: unknown,
    model: unknown,
    layout: WidgetLayout,
    now: Date,
    onOpen: () => void,
  ): void;
}

// widget.js を試験の窓で動かす（BUDDY_WIDGET_TEST があると、読み取りを始めずに関数だけを出す）。
function loadWidget(window: Record<string, unknown>): WidgetApi {
  window['BUDDY_WIDGET_TEST'] = true;
  runInNewContext(read('widget.js'), { window });
  return window['BuddyEdgeWidget'] as WidgetApi;
}

test('the manifest has the shape of the public examples and asks only for 127.0.0.1 on the widget port', () => {
  const manifest = JSON.parse(read('manifest.json')) as Record<string, unknown>;
  assert.deepEqual(Object.keys(manifest).sort(), [
    'author',
    'description',
    'id',
    'interactive',
    'min_app_version',
    'min_framework_version',
    'name',
    'os',
    'permissions',
    'preview_icon',
    'supported_devices',
    'version',
  ]);
  assert.match(String(manifest['id']), /^[a-z0-9]+(\.[a-z0-9-]+)+$/u);
  assert.match(String(manifest['version']), /^\d+\.\d+\.\d+$/u);
  assert.equal(manifest['min_app_version'], '5.52');
  assert.equal(manifest['min_framework_version'], '1.9.0');
  assert.deepEqual(manifest['os'], [{ platform: 'windows' }]);
  assert.deepEqual(manifest['supported_devices'], [{ type: 'dashboard_lcd' }]);
  assert.equal(manifest['interactive'], true);
  assert.deepEqual(manifest['permissions'], [
    { type: 'url', domain: '127.0.0.1', port: WIDGET_PORT },
  ]);
  assert.equal(manifest['preview_icon'], 'icon.svg');
  assert.match(read('icon.svg'), /^<svg\b/u);
});

test('index.html declares the token property, its group and only local files', () => {
  const html = read('index.html').replace(/<!--[\s\S]*?-->/gu, '');
  assert.match(
    html,
    /<meta\s+name="x-icue-property"\s+content="buddyToken"\s+data-label="'Buddy のトークン'"\s+data-type="textfield"\s+data-default="''"\s*\/>/u,
  );
  const groups =
    /<script type="application\/json" id="x-icue-groups">([\s\S]*?)<\/script>/u.exec(
      html,
    )?.[1];
  assert.deepEqual(JSON.parse(groups ?? 'null'), [
    { title: "'Buddy'", properties: ['buddyToken'] },
  ]);
  assert.match(
    html,
    /<meta name="viewport" content="width=device-width, initial-scale=1" \/>/u,
  );
  // スクリプトとスタイルは同じフォルダーのファイルだけ。インラインのスクリプト・ハンドラー・外部の読み込みはない。
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gu)];
  assert.deepEqual(
    scripts.map(([, attributes = '']) => attributes.trim()),
    ['type="application/json" id="x-icue-groups"', 'src="widget.js"'],
  );
  assert.doesNotMatch(html, /\son[a-z]+=/iu);
  assert.doesNotMatch(html, /https?:\/\//u);
  assert.match(html, /<link rel="stylesheet" href="widget.css" \/>/u);
});

test('widget.js talks only to the local Buddy port and never parses received text as HTML', () => {
  const source = read('widget.js');
  assert.match(source, new RegExp(`var PORT = ${WIDGET_PORT};`, 'u'));
  assert.deepEqual(
    [...source.matchAll(/https?:\/\/[^'"\s]+/gu)].map((match) => match[0]),
    ['http://127.0.0.1:'],
  );
  for (const forbidden of [
    /innerHTML/u,
    /outerHTML/u,
    /insertAdjacentHTML/u,
    /document\.write/u,
    /\beval\(/u,
    /new Function/u,
    /localStorage/u,
  ])
    assert.doesNotMatch(source, forbidden);
  // 押せる操作は窓を出す合図だけ。
  assert.deepEqual(
    [...source.matchAll(/request\('(GET|POST)', '([^']+)'\)/gu)].map(
      (match) => `${match[1]} ${match[2]}`,
    ),
    ['GET /v1/summary', 'POST /v1/show-window'],
  );
});

test('the layout is rebuilt for each frame size of the widget', () => {
  const api = loadWidget({});
  assert.equal(api.PORT, WIDGET_PORT);
  assert.equal(api.POLL_MS, 15000);
  const cases: [number, number, WidgetLayout][] = [
    // 小（横）・中・大・特大と、その縦置き。
    [840, 344, { kind: 'pair', compact: true, large: false }],
    [1680, 344, { kind: 'strip', compact: true, large: false }],
    [840, 696, { kind: 'grid', compact: false, large: false }],
    [2536, 696, { kind: 'strip', compact: false, large: true }],
    [344, 840, { kind: 'column', compact: true, large: false }],
    [696, 2536, { kind: 'column', compact: false, large: true }],
    [1680, 696, { kind: 'pair', compact: false, large: true }],
    [0, 0, { kind: 'grid', compact: true, large: false }],
  ];
  for (const [width, height, expected] of cases)
    assert.deepEqual(
      { ...api.layoutFor(width, height) },
      expected,
      `${width}x${height}`,
    );
});

const READY = {
  schema: 'buddy.edge-widget-summary.v1',
  generated_at: '2026-12-01T06:00:00.000Z',
  state: 'ready',
  private_mode: true,
  voice: 'private_voice_off',
  attention: 1,
  candidates: {
    fetch: 'stale',
    new_count: 3,
    open_count: 5,
    next: { kind: 'mail_deadline', due: '12/2 18:00' },
  },
  household: {
    fetch: 'loaded',
    month: '2026-12',
    expense_yen: 41500,
    budget: {
      budget_yen: 40000,
      spent_yen: 41500,
      remaining_yen: -1500,
      over_count: 1,
    },
  },
};

test('each state shows what it is, and never says there is nothing when it could not read', () => {
  const api = loadWidget({});
  const notice = (summary: unknown, fault: string | null) =>
    api.viewOf(summary, fault) as {
      kind: string;
      text: string;
      open?: boolean;
    };
  assert.match(notice(null, 'no_token').text, /トークンを貼って/u);
  assert.match(notice(null, 'token').text, /トークンが違います/u);
  assert.match(notice(null, 'unreachable').text, /Buddy に届きません/u);
  assert.match(notice(null, 'closed').text, /Buddy に届きません/u);
  assert.match(notice(null, 'rate_limited').text, /少し待って/u);
  assert.match(notice({ schema: 'other' }, null).text, /形が違います/u);
  assert.match(
    notice({ ...READY, state: 'surprise' }, null).text,
    /形が違います/u,
  );
  const locked = notice({ schema: READY.schema, state: 'locked' }, null);
  assert.match(locked.text, /ロック中/u);
  assert.equal(locked.open, undefined);
  assert.equal(
    notice({ schema: READY.schema, state: 'stopped' }, null).open,
    true,
  );
  assert.match(
    notice({ schema: READY.schema, state: 'unpaired' }, null).text,
    /登録/u,
  );
  assert.match(
    notice({ schema: READY.schema, state: 'offline' }, null).text,
    /接続していない/u,
  );
  const unread = api.viewOf(
    {
      ...READY,
      candidates: {
        fetch: 'unavailable',
        new_count: null,
        open_count: null,
        next: null,
      },
      household: {
        fetch: 'unavailable',
        month: null,
        expense_yen: null,
        budget: null,
      },
    },
    null,
  ) as { candidates: { unread: boolean }; household: { unread: boolean } };
  assert.equal(unread.candidates.unread, true);
  assert.equal(unread.household.unread, true);
});

test('the ready view draws counts, totals and the open button with text only', () => {
  const happy = new Window({ width: 2536, height: 696 });
  const api = loadWidget(happy as unknown as Record<string, unknown>);
  const root = happy.document.createElement('main');
  happy.document.body.append(root);
  let opened = 0;
  const model = api.viewOf(READY, null);
  api.render(
    root,
    model,
    api.layoutFor(2536, 696),
    new Date(2026, 11, 1, 15, 4),
    () => (opened += 1),
  );
  assert.equal(root.getAttribute('data-layout'), 'strip');
  assert.equal(root.getAttribute('data-large'), 'true');
  assert.deepEqual(
    [...root.querySelectorAll('[data-tile]')].map((node) =>
      node.getAttribute('data-tile'),
    ),
    ['clock', 'candidates', 'household', 'state'],
  );
  const text = root.textContent ?? '';
  for (const expected of [
    '15:04',
    '12月1日（火）',
    '3件の新着',
    'まだ扱っていない 5\u00a0件',
    '次の期限 メールの期限・12/2 18:00',
    '前回の内容',
    '12月の支出',
    '41,500円',
    '予算の超過',
    '1,500\u00a0円',
    '記録しない会話中',
    '音声: 記録しない会話のため OFF',
    '確認が必要な操作 1\u00a0件',
  ])
    assert.ok(text.includes(expected), expected);
  const meter = root.querySelector('[role="meter"]');
  assert.equal(meter?.getAttribute('aria-valuenow'), '100');
  const button = root.querySelector(
    'button[data-action="open"]',
  ) as unknown as {
    click(): void;
  };
  button.click();
  assert.equal(opened, 1);
  // 受け取った文字は HTML として解釈しない。
  api.render(
    root,
    api.viewOf(
      {
        ...READY,
        candidates: {
          ...READY.candidates,
          next: { kind: 'mail_deadline', due: '<img src=x onerror=alert(1)>' },
        },
      },
      null,
    ),
    api.layoutFor(840, 344),
    new Date(2026, 11, 1, 9, 5),
    () => undefined,
  );
  assert.equal(root.querySelector('img'), null);
  assert.equal(root.getAttribute('data-layout'), 'pair');
  assert.ok((root.textContent ?? '').includes('09:05'));
  // 知らせだけのときは時計と知らせの 2 枚。ロック中は「Buddy を開く」を出さない。
  api.render(
    root,
    api.viewOf({ schema: READY.schema, state: 'locked' }, null),
    api.layoutFor(840, 344),
    new Date(2026, 11, 1, 9, 5),
    () => undefined,
  );
  assert.equal(root.getAttribute('data-state'), 'notice');
  assert.equal(root.querySelectorAll('[data-tile]').length, 2);
  assert.equal(root.querySelector('button'), null);
  void happy.happyDOM.close();
});
