// 忘却の画面（UI-10、Issue #180、ADR 0183）の操作の試験。preload の限定 API を模擬（要求を記録して手で答える）にし、
// useMemoryState と MemoryPanel を happy-dom の文書に React で描いて確かめる。期待値は手で書いた。
// 確かめること: ゲートが閉じている間は計画・実行が押せず理由が出る、実行のボタンは確認の帯の中だけ、計画の後に変わった
// （preview_stale）は作り直しを促して自動では作り直さない、結果が分からない（outcome_unknown）は「消えたかもしれません」を出して
// 自動では送り直さない、中枢の 503（forget_unavailable）は画面の状態に写す。ADR 0213 の 2 段目: 記憶ごとのボタンは「忘れる…」、
// 計画がない間は一覧を全幅にし、計画は押した後に右（狭い窓では下）に出す。言葉は平易に（消えるもの・この記憶から作った
// 指示・記録として残るもの）、これまでに忘れた回数は「詳しく」の中。計画 → OS の確認の 2 段階は変えない。
// Electron の実際の画面での見た目・操作は未実施。
import { happy } from '../../test-support/happy-dom.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  DesktopIpcRequest,
  DesktopIpcResponse,
  DesktopMemoryView,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import type { BuddyDesktopApi } from '../../desktop-api.js';
import { useMemoryState } from '../../state/use-memory-state.js';
import { MemoryPanel } from './MemoryPanel.js';

after(async () => {
  await happy.happyDOM.close();
});

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const NOW = Date.parse('2030-11-04T09:00:00.000Z');
const ROW_1 = uuid(0x101);
const ROW_2 = uuid(0x102);
const ROW_3 = uuid(0x103);
const PLAN_REF = uuid(0x201);

const entry = (ref: string, text: string, fields = {}) => ({
  ref,
  kind: 'preference' as const,
  origin: 'explicit_request' as const,
  text,
  status: 'active' as const,
  created_at: '2030-10-01T00:00:00.000Z',
  review_at: '2030-12-30T00:00:00.000Z',
  delete_at: null,
  source_counts: { turn: 1, source_item: 0, memory: 0 },
  ...fields,
});

const view = (fields: Partial<DesktopMemoryView> = {}): DesktopMemoryView => ({
  fetch: 'loaded',
  fetched_at: '2030-11-04T08:59:00.000Z',
  forget: 'open',
  truncated: false,
  entries: [
    entry(ROW_1, '返信は短めが好み'),
    entry(ROW_2, '短い返信の言い回し', {
      origin: 'auto_extraction',
      source_counts: { turn: 0, source_item: 0, memory: 1 },
    }),
    entry(ROW_3, '毎朝 7 時に散歩する', {
      kind: 'routine',
      status: 'review_pending',
      review_at: '2030-11-01T00:00:00.000Z',
      delete_at: '2030-12-01T00:00:00.000Z',
    }),
  ],
  plan: null,
  result: null,
  list_seq: 2,
  settings: { ref: uuid(0x5e1), allowed_kinds: [] },
  ...fields,
});

const PLAN: DesktopMemoryView['plan'] = {
  ref: PLAN_REF,
  target_ref: ROW_1,
  forgetting_generation: '3',
  expires_at: '2030-11-04T09:10:00.000Z',
  removed: {
    counts: [
      { kind: 'session_summary', count: 1 },
      { kind: 'memory', count: 2 },
      { kind: 'user_directive', count: 1 },
    ],
    memory_refs: [ROW_1, ROW_2],
    unlisted_memory_count: 0,
    directives: [
      {
        ref: uuid(0x301),
        scope: 'from_now_on',
        text: '今後は返信を短めにして',
      },
    ],
  },
  kept: { operation_states: ['awaiting_approval'], lineage_only: 0 },
  blocked_source_count: 1,
};

type Answer = (request: DesktopIpcRequest) => DesktopIpcResponse;

interface Fake {
  readonly api: BuddyDesktopApi;
  readonly sent: DesktopIpcRequest[];
  answer: Answer;
}

const okWith = (
  request: DesktopIpcRequest,
  memories: DesktopMemoryView,
): DesktopIpcResponse =>
  ({
    request_id: request.request_id,
    channel: request.channel,
    outcome: 'ok',
    memories,
  }) as DesktopIpcResponse;

const rejectWith = (
  request: DesktopIpcRequest,
  reason: Extract<DesktopIpcResponse, { outcome: 'rejected' }>['reason'],
): DesktopIpcResponse => ({
  request_id: request.request_id,
  channel: request.channel,
  outcome: 'rejected',
  reason,
});

function fake(answer: Answer): Fake {
  const sent: DesktopIpcRequest[] = [];
  const state: Fake = {
    sent,
    answer,
    api: {
      invoke: (request) => {
        sent.push(request);
        return Promise.resolve(state.answer(request));
      },
      onNotification: () => () => undefined,
    },
  };
  return state;
}

function Harness({ api }: { readonly api: BuddyDesktopApi }) {
  const memories = useMemoryState(api, true);
  return (
    <MemoryPanel state={memories.state} actions={memories.actions} now={NOW} />
  );
}

async function render(api: BuddyDesktopApi) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <AppProviders>
        <Harness api={api} />
      </AppProviders>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return {
    container,
    async close() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

// 文字のないボタン（読み直すのアイコンボタン。ADR 0213）は読み上げの名前で探す。
const buttons = (root: Element, name: RegExp) =>
  [...root.querySelectorAll('button')].filter((button) =>
    name.test(button.textContent || (button.getAttribute('aria-label') ?? '')),
  );

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

test('while the gate is closed the list is shown and planning and executing cannot be pressed', async () => {
  const f = fake((request) =>
    okWith(request, view({ forget: 'closed', plan: PLAN })),
  );
  const screen = await render(f.api);
  const text = screen.container.textContent;
  // 一覧（種類の見出し・本文・由来・期限・見直し待ちの印）は見える。
  assert.match(text, /好み/u);
  assert.match(text, /習慣/u);
  assert.match(text, /返信は短めが好み/u);
  assert.match(text, /由来: 発言\u00a01\u00a0件/u);
  assert.match(text, /見直し待ち/u);
  // 「まだ使えません」と分かる理由を出す。
  const note = screen.container.querySelector('#memory-forget-gate-note');
  assert(note !== null);
  assert.match(note.textContent, /記憶を忘れる操作はまだ使えません/u);
  const plans = buttons(screen.container, /^忘れる…$/u);
  assert.equal(plans.length, 3);
  for (const button of plans) {
    assert.equal(button.disabled, true);
    assert.equal(
      button.getAttribute('aria-describedby'),
      'memory-forget-gate-note',
    );
  }
  const execute = buttons(screen.container, /忘れる（確認へ）/u);
  assert.equal(execute.length, 1);
  assert.equal(execute[0]?.disabled, true);
  // 押しても（無効なので）計画・実行は送らない。
  await act(async () => {
    plans[0]?.click();
    execute[0]?.click();
  });
  assert.deepEqual(
    f.sent.map((request) => request.channel),
    ['desktop.memories_list'],
  );
  await screen.close();
});

test('the execute button exists only inside the confirmation band, with the counts and the plan time', async () => {
  const f = fake((request) => okWith(request, view({ plan: PLAN })));
  const screen = await render(f.api);
  const band = screen.container.querySelector(
    '[role="group"][aria-label="忘れる前の確認"]',
  );
  assert(band !== null);
  const all = buttons(screen.container, /忘れる（確認へ）/u);
  assert.equal(all.length, 1);
  assert(band.contains(all[0] as Node));
  assert.match(
    band.textContent,
    /消えるもの 合計\u00a04\u00a0件（記憶\u00a02\u00a0件・指示\u00a01\u00a0件）/u,
  );
  // これまでに忘れた回数は「詳しく」の中（要点の文にしない）。
  const more = band.querySelector('[data-more-text]');
  assert(more !== null);
  assert.match(more.textContent, /これまでに忘れた回数: 3\u00a0回/u);
  assert.match(band.textContent, /残り\u00a010\u00a0分/u);
  assert.match(
    band.textContent,
    /忘れたものは元に戻せません。押すと、もう一度だけ確認が出ます。/u,
  );
  assert.doesNotMatch(screen.container.textContent, /世代/u);
  // 計画は確認の前に「消えるもの」「この記憶から作った指示」「記録として残るもの」の順に出す（平易な言葉）。
  const headings = [...screen.container.querySelectorAll('[data-plan] h4')].map(
    (heading) => heading.textContent.replace(/\s*\d+\u00a0件$/u, ''),
  );
  assert.deepEqual(headings, [
    '消えるもの',
    'この記憶から作った指示',
    '記録として残るもの',
  ]);
  assert.match(
    screen.container.textContent,
    /計画を作っただけでは、まだ何も消えていません。/u,
  );
  // 計画は確認の帯より前（消える件数・指示・残るものを、確認の前に必ず見せる）。
  const plan = screen.container.querySelector('[data-plan]');
  assert(plan !== null);
  assert.equal(
    plan.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING,
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  assert.match(screen.container.textContent, /承認待ちの操作 1\u00a0件/u);
  // 一覧の行には実行のボタンがない（「忘れる…」＝計画を作るボタンだけ）。
  for (const row of screen.container.querySelectorAll('li[data-memory-status]'))
    assert.equal(buttons(row, /忘れる（確認へ）/u).length, 0);
  // 実行は確認の帯のボタンから、計画の参照だけを送る。
  f.answer = (request) =>
    request.channel === 'desktop.forget_execute'
      ? okWith(
          request,
          view({
            entries: [
              view().entries[2] as DesktopMemoryView['entries'][number],
            ],
            result: {
              outcome: 'forgotten',
              removed_total: 4,
              at: '2030-11-04T09:00:00.000Z',
            },
            list_seq: 3,
          }),
        )
      : okWith(request, view({ plan: PLAN }));
  await act(async () => all[0]?.click());
  await settle();
  assert.deepEqual(f.sent.at(-1), {
    channel: 'desktop.forget_execute',
    request_id: f.sent.at(-1)?.request_id,
    payload: { ref: PLAN_REF },
  });
  assert.match(
    screen.container.textContent,
    /記憶を忘れました。（消えたもの 4\u00a0件）/u,
  );
  await screen.close();
});

test('a change after the plan asks to make the plan again and does not replan or resend by itself', async () => {
  const f = fake((request) => okWith(request, view({ plan: PLAN })));
  const screen = await render(f.api);
  f.answer = (request) =>
    request.channel === 'desktop.forget_execute'
      ? rejectWith(request, 'preview_stale')
      : okWith(request, view({ list_seq: 3 }));
  const execute = buttons(screen.container, /忘れる（確認へ）/u);
  await act(async () => execute[0]?.click());
  await settle();
  assert.match(
    screen.container.textContent,
    /計画の後に記憶が変わったため、何も消していません。記憶の「忘れる…」で計画を作り直し/u,
  );
  // 読み直しはしたが、計画も実行も自分では送らない。
  assert.deepEqual(
    f.sent.map((request) => request.channel),
    [
      'desktop.memories_list',
      'desktop.forget_execute',
      'desktop.memories_list',
    ],
  );
  assert.equal(buttons(screen.container, /忘れる（確認へ）/u).length, 0);
  await screen.close();
});

test('an unknown outcome says it may have been forgotten and is never resent', async () => {
  const f = fake((request) => okWith(request, view({ plan: PLAN })));
  const screen = await render(f.api);
  f.answer = (request) =>
    request.channel === 'desktop.forget_execute'
      ? rejectWith(request, 'outcome_unknown')
      : okWith(
          request,
          view({
            result: {
              outcome: 'outcome_unknown',
              removed_total: 4,
              at: '2030-11-04T09:00:00.000Z',
            },
            list_seq: 3,
          }),
        );
  await act(async () =>
    buttons(screen.container, /忘れる（確認へ）/u)[0]?.click(),
  );
  await settle();
  const result = screen.container.querySelector(
    '[data-result="outcome_unknown"]',
  );
  assert(result !== null);
  assert.equal(result.getAttribute('role'), 'alert');
  assert.match(result.textContent, /消えたかもしれません/u);
  assert.match(result.textContent, /自動では送り直しません/u);
  await settle();
  assert.equal(
    f.sent.filter((request) => request.channel === 'desktop.forget_execute')
      .length,
    1,
  );
  await screen.close();
});

test('a 503 from the hub to the plan disables forgetting on the screen until the owner reads again', async () => {
  const f = fake((request) => okWith(request, view()));
  const screen = await render(f.api);
  f.answer = (request) =>
    request.channel === 'desktop.forget_plan'
      ? rejectWith(request, 'forget_unavailable')
      : okWith(request, view({ list_seq: 3 }));
  const first = buttons(screen.container, /^忘れる…$/u)[0];
  assert.equal(first?.disabled, false);
  await act(async () => first?.click());
  await settle();
  assert.deepEqual(f.sent.at(-1)?.payload, { ref: ROW_1 });
  for (const button of buttons(screen.container, /^忘れる…$/u))
    assert.equal(button.disabled, true);
  const note = screen.container.querySelector('#memory-forget-gate-note');
  assert.match(
    note?.textContent ?? '',
    /本体が今は忘れる操作を受け付けていません/u,
  );
  // 本人が「読み直す」を押すと、中枢の今の値（open）に戻る。
  await act(async () => buttons(screen.container, /^読み直す$/u)[0]?.click());
  await settle();
  assert.equal(buttons(screen.container, /^忘れる…$/u)[0]?.disabled, false);
  await screen.close();
});

// ---- 消える指示の本文（U433、ADR 0185） ----

const LONG = `${'返信の書き方の指示'.repeat(10)}${'a'.repeat(110)}`;

const DIRECTIVE_PLAN: DesktopMemoryView['plan'] = {
  ...(PLAN as NonNullable<DesktopMemoryView['plan']>),
  removed: {
    counts: [
      { kind: 'memory', count: 2 },
      { kind: 'user_directive', count: 3 },
    ],
    memory_refs: [ROW_1, ROW_2],
    unlisted_memory_count: 0,
    directives: [
      {
        ref: uuid(0x301),
        scope: 'from_now_on',
        text: '今後は返信を短めにして',
      },
      { ref: uuid(0x302), scope: 'this_time', text: LONG },
      { ref: uuid(0x303), scope: 'from_now_on', text: null },
    ],
  },
};

test('the disappearing directives are listed with their full text and scope, and an unreadable one has a warning row', async () => {
  // 200 文字ちょうど（日本語 90 文字と空白のない英字 110 文字）。
  assert.equal([...LONG].length, 200);
  const f = fake((request) => okWith(request, view({ plan: DIRECTIVE_PLAN })));
  const screen = await render(f.api);
  const part = [
    ...screen.container.querySelectorAll('[data-plan] section'),
  ].find((section) =>
    section
      .querySelector('h4')
      ?.textContent.startsWith('この記憶から作った指示'),
  );
  assert(part !== undefined);
  assert.match(part.querySelector('h4')?.textContent ?? '', /3\u00a0件$/u);
  assert.match(
    part.textContent,
    /この記憶の元の発言から作った、本人の指示です/u,
  );
  // 件数だけの文と「まだ見られません」の注記は出さない。
  assert.doesNotMatch(screen.container.textContent, /まだ見られません/u);
  const list = part.querySelector('ul[aria-label="この記憶から作った指示"]');
  assert(list !== null);
  // 共通の枠（箱の丸み）で囲む。
  assert.match(list.className, /rounded-box border border-separator/u);
  const rows = [...list.querySelectorAll('li')];
  assert.deepEqual(
    rows.map((row) => row.getAttribute('data-directive')),
    ['text', 'text', 'unreadable'],
  );
  assert.equal(
    rows[0]?.textContent,
    '今後は返信を短めにして今後ずっと守る指示',
  );
  // 長い本文は省略せずに全部出し、空白のない英字も枠の中で折り返す。
  const long = rows[1]?.querySelector('p');
  assert.equal(long?.textContent, LONG);
  assert.match(long?.className ?? '', /break-words/u);
  assert.match(rows[1]?.textContent ?? '', /この会話の間だけの指示$/u);
  // 読めない指示は ⚠（読み上げない記号）と文言で示し、一緒に消えることを書く。
  const unreadable = rows[2] as Element;
  assert.match(unreadable.textContent, /本文を読めない指示/u);
  assert.match(unreadable.textContent, /この指示も一緒に消えます/u);
  assert.match(unreadable.textContent, /今後ずっと守る指示/u);
  const mark = unreadable.querySelector('svg');
  assert(mark !== null);
  assert.equal(mark.getAttribute('aria-hidden'), 'true');
  assert.match(
    mark.getAttribute('class') ?? '',
    /text-warning-soft-foreground/u,
  );
  // 確認の帯の指示の数は、読めない指示も数える。
  const band = screen.container.querySelector('[data-band="confirm"]');
  assert.match(
    band?.textContent ?? '',
    /消えるもの 合計\u00a05\u00a0件（記憶\u00a02\u00a0件・指示\u00a03\u00a0件）/u,
  );
  await screen.close();
});

test('a plan without disappearing directives says so', async () => {
  const none: DesktopMemoryView['plan'] = {
    ...(PLAN as NonNullable<DesktopMemoryView['plan']>),
    removed: {
      counts: [{ kind: 'memory', count: 1 }],
      memory_refs: [ROW_1],
      unlisted_memory_count: 0,
      directives: [],
    },
  };
  const f = fake((request) => okWith(request, view({ plan: none })));
  const screen = await render(f.api);
  assert.match(
    screen.container.textContent,
    /この記憶から作った指示はありません。/u,
  );
  assert.equal(
    screen.container.querySelector('ul[aria-label="この記憶から作った指示"]'),
    null,
  );
  await screen.close();
});

// 選んだ行の文言（ADR 0185 の残り）。一覧と計画は md（48rem）以上で 2 列（計画は右）、未満で 1 列（計画は下）。文言は同じ
// 境目のクラスで出し分ける。happy-dom は Tailwind の CSS を読まないので、ここではクラスと並びを確かめ、クラスが同じ境目で
// display: none になることはビルドした CSS で確かめる（apps/desktop/src/main/renderer-build.test.ts）。
test('the selected row says the plan is below in one column and on the right in two columns', async () => {
  const f = fake((request) => okWith(request, view({ plan: PLAN })));
  const screen = await render(f.api);
  const selected = [
    ...screen.container.querySelectorAll('li[aria-current="true"]'),
  ];
  assert.equal(selected.length, 1);
  assert.match(selected[0]?.textContent ?? '', /^返信は短めが好み/u);
  const lines = [
    ...(selected[0]?.querySelectorAll('span.inline-flex') ?? []),
  ].filter((line) => /計画を出しています/u.test(line.textContent));
  assert.deepEqual(
    lines.map((line) => [
      line.textContent,
      line.classList.contains('md:hidden'),
      line.classList.contains('max-md:hidden'),
    ]),
    [
      ['■下に、この記憶を忘れる計画を出しています', true, false],
      ['■右に、この記憶を忘れる計画を出しています', false, true],
    ],
  );
  // 並べ方: 一覧と計画は 1 つの格子に一覧・計画の順で入り、md 以上だけ 2 列になる（1 列では計画が一覧の下）。
  const list = screen.container.querySelector(
    'section[aria-labelledby="memory-list-heading"]',
  );
  const plan = screen.container.querySelector(
    'section[aria-labelledby="memory-plan-heading"]',
  );
  assert(list !== null && plan !== null);
  const grid = list.parentElement;
  assert(grid !== null && grid === plan.parentElement);
  assert.deepEqual([...grid.children], [list, plan]);
  assert(grid.classList.contains('grid'));
  assert.deepEqual(
    [...grid.classList].filter((name) => name.includes('grid-cols')),
    ['md:grid-cols-2'],
  );
  // 選んでいない行には出さない。
  for (const row of screen.container.querySelectorAll(
    'li[data-memory-status]:not([aria-current])',
  ))
    assert.doesNotMatch(row.textContent, /計画を出しています/u);
  await screen.close();
});

test('without a plan no row says where the plan is', async () => {
  const f = fake((request) => okWith(request, view()));
  const screen = await render(f.api);
  assert.equal(screen.container.querySelector('li[aria-current="true"]'), null);
  assert.doesNotMatch(screen.container.textContent, /計画を出しています/u);
  await screen.close();
});

// ---- 記憶の一覧が主役（ADR 0213 の 2 段目） ----

test('without a plan the list takes the whole width; pressing "forget…" asks for a plan and the plan appears beside or below it', async () => {
  const f = fake((request) => okWith(request, view()));
  const screen = await render(f.api);
  // 計画がない間は 1 列（計画の欄・説明の段落を置かない）。
  const grid = screen.container.querySelector(
    'section[aria-labelledby="memory-list-heading"]',
  )?.parentElement;
  assert(grid !== null && grid !== undefined);
  assert.doesNotMatch(grid.className, /md:grid-cols-2/u);
  assert.equal(screen.container.querySelector('[data-plan-column]'), null);
  assert.doesNotMatch(
    screen.container.textContent,
    /忘却の計画|消える物|残る物/u,
  );
  // 記憶ごとのボタンは「忘れる…」1 つ（読み上げの名前に記憶の本文を入れる）。
  const forget = buttons(screen.container, /^忘れる…$/u);
  assert.equal(forget.length, 3);
  assert.equal(
    forget[0]?.getAttribute('aria-label'),
    '忘れる…（返信は短めが好み）',
  );
  // 押すと計画を頼むだけ（まだ何も消えない。実行は計画の後の確認の帯から OS の確認で）。
  f.answer = (request) => okWith(request, view({ plan: PLAN }));
  await act(async () => forget[0]?.click());
  await settle();
  assert.deepEqual(
    f.sent.map((request) => request.channel),
    ['desktop.memories_list', 'desktop.forget_plan'],
  );
  // 計画は窓の幅が md 以上なら右（2 列）、未満なら下。選んだ行の文言も同じ境目で出し分ける。
  assert.match(grid.className, /md:grid-cols-2/u);
  assert(screen.container.querySelector('[data-plan-column]') !== null);
  const selected = screen.container.querySelector('li[aria-current="true"]');
  assert(selected !== null);
  assert.match(
    selected.textContent,
    /右に、この記憶を忘れる計画を出しています/u,
  );
  assert.match(
    selected.textContent,
    /下に、この記憶を忘れる計画を出しています/u,
  );
  assert.equal(
    selected.querySelectorAll('.md\\:hidden, .max-md\\:hidden').length,
    2,
  );
  await screen.close();
});
