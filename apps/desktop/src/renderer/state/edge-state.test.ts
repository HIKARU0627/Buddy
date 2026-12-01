// Edge 表示の画面の状態（edge-state.ts。ADR 0212）の試験。配置の切り替え（横長・縦長・四角・詰める）、ロック中・確認中・
// 未登録・未接続・読み込み中・読めない・空の分け方、気づきの並びと押せる操作、家計簿の予算の残り。期待値は手で書く
// （合成の値。基準の時刻は 2026-12-01 15:00 JST = 06:00Z）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  DesktopCandidateEntry,
  DesktopCandidateView,
  DesktopConnectionView,
  DesktopHouseholdView,
  DesktopStatusBar,
} from '@buddy/contracts';
import { INITIAL_CANDIDATE_STATE } from './candidate-state.js';
import { INITIAL_HOUSEHOLD_STATE } from './household-state.js';
import {
  edgeBoard,
  edgeCandidateTile,
  edgeClock,
  edgeDueText,
  edgeHouseholdTile,
  edgeLayoutFor,
  edgeVoiceLine,
  yenDigits,
} from './edge-state.js';

const NOW = Date.parse('2026-12-01T06:00:00Z');
const REF = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const status = (
  over: Partial<Extract<DesktopStatusBar, { visibility: 'shown' }>> = {},
): DesktopStatusBar => ({
  visibility: 'shown',
  lock_state: 'unlocked',
  stop_scope: 'none',
  input_permitted: true,
  io_epoch: '1',
  voice_state: null,
  hub_connection: 'connected',
  hub_last_confirmed_at: null,
  display_target: null,
  storage_mode: 'normal',
  budget_held: null,
  safety_stopped: null,
  ...over,
});

const connection = (
  over: Partial<Extract<DesktopConnectionView, { visibility: 'shown' }>> = {},
): DesktopConnectionView => ({
  visibility: 'shown',
  registration: 'registered',
  link: 'connected',
  link_reason: null,
  last_confirmed_at: null,
  retry_at: null,
  pairing: null,
  home_network: null,
  operations: [],
  budget_items: [],
  private_confirmations: [],
  hub_screen: false,
  hub_target: null,
  ...over,
});

test('the layout follows the window shape and the short side', () => {
  const cases: [number, number, ReturnType<typeof edgeLayoutFor>][] = [
    // XENEON EDGE（横・縦）と、OS の拡大率 125%・150% の横置き。
    [
      2560,
      720,
      { orientation: 'landscape', density: 'roomy', candidateRows: 4 },
    ],
    [
      720,
      2560,
      { orientation: 'portrait', density: 'roomy', candidateRows: 6 },
    ],
    [
      2048,
      576,
      { orientation: 'landscape', density: 'roomy', candidateRows: 4 },
    ],
    [
      1707,
      480,
      { orientation: 'landscape', density: 'compact', candidateRows: 3 },
    ],
    [
      480,
      1707,
      { orientation: 'portrait', density: 'compact', candidateRows: 3 },
    ],
    [1280, 1024, { orientation: 'square', density: 'roomy', candidateRows: 2 }],
    [
      1120,
      560,
      { orientation: 'landscape', density: 'roomy', candidateRows: 4 },
    ],
    [
      0,
      Number.NaN,
      { orientation: 'square', density: 'compact', candidateRows: 2 },
    ],
  ];
  for (const [width, height, expected] of cases)
    assert.deepEqual(
      edgeLayoutFor(width, height),
      expected,
      `${width}x${height}`,
    );
});

test('the board hides contents while locked, unknown, unregistered or not yet received', () => {
  assert.deepEqual(edgeBoard(null, null, NOW), { kind: 'starting' });
  assert.deepEqual(
    edgeBoard({ visibility: 'hidden', lock_state: 'locked' }, null, NOW),
    { kind: 'locked', unknown: false },
  );
  assert.deepEqual(
    edgeBoard({ visibility: 'hidden', lock_state: 'unknown' }, null, NOW),
    { kind: 'locked', unknown: true },
  );
  for (const registration of [
    'unregistered',
    'reregistration_required',
    'secure_storage_unavailable',
  ] as const)
    assert.deepEqual(
      edgeBoard(status(), connection({ registration }), NOW),
      { kind: 'unpaired' },
      registration,
    );
  const live = edgeBoard(status(), connection(), NOW);
  assert.equal(live.kind, 'ready');
  assert.equal(live.kind === 'ready' && live.live, true);
  assert.equal(live.kind === 'ready' && live.stopped, false);
  // 接続を受け取る前・接続し直し待ちは、各欄が「接続していないため読めない」。
  for (const shown of [null, connection({ link: 'waiting_retry' })]) {
    const board = edgeBoard(status(), shown, NOW);
    assert.equal(board.kind === 'ready' && board.live, false);
  }
  const stopped = edgeBoard(
    status({ stop_scope: 'local', input_permitted: false }),
    connection(),
    NOW,
  );
  assert.equal(stopped.kind === 'ready' && stopped.stopped, true);
  assert.deepEqual(stopped.kind === 'ready' && stopped.io, {
    tone: 'neutral',
    mark: 'square',
    text: '停止中',
  });
});

test('the clock uses the device time and a Japanese weekday', () => {
  assert.deepEqual(edgeClock(new Date(2026, 11, 1, 9, 5)), {
    time: '09:05',
    date: '12月1日（火）',
  });
  assert.deepEqual(edgeClock(new Date(2027, 0, 3, 23, 59)), {
    time: '23:59',
    date: '1月3日（日）',
  });
});

const entry = (
  n: number,
  state: DesktopCandidateEntry['state'],
  deadline: DesktopCandidateEntry['deadline'],
  over: Partial<DesktopCandidateEntry> = {},
): DesktopCandidateEntry => ({
  ref: REF(n),
  position: n,
  kind: 'mail_deadline',
  state,
  title: `合成の気づき ${n}`,
  deadline,
  initial_import: false,
  unread_partial: false,
  has_operations: false,
  auto_actions: [],
  auto_actions_unlisted: 0,
  delivery_unknown: false,
  ...over,
});

const instant = (local: string): DesktopCandidateEntry['deadline'] => ({
  kind: 'instant',
  local_datetime: local,
  zone: 'Asia/Tokyo',
  original_text: '合成',
});

const view = (
  entries: DesktopCandidateEntry[],
  over: Partial<DesktopCandidateView> = {},
): DesktopCandidateView => ({
  fetch: 'loaded',
  fetched_at: '2026-12-01T06:00:00Z',
  zone: 'Asia/Tokyo',
  counts: null,
  entries,
  truncated: false,
  list_seq: 1,
  alert: null,
  auto_action_fetch: 'loaded',
  ...over,
});

test('due texts are short and name today and tomorrow', () => {
  assert.equal(
    edgeDueText(instant('2026-12-01T18:00:00'), 'today'),
    '今日 18:00',
  );
  assert.equal(
    edgeDueText(
      { kind: 'date', date: '2026-12-02', original_text: '' },
      'tomorrow',
    ),
    '明日',
  );
  assert.equal(
    edgeDueText(instant('2026-12-09T08:30:00'), 'this_week'),
    '12/9 08:30',
  );
  assert.equal(edgeDueText({ kind: 'none' }, 'unknown'), null);
  assert.equal(
    edgeDueText(
      { kind: 'unresolved', reason: 'relative', original_text: '来週中' },
      'unknown',
    ),
    '期限は未確定',
  );
});

test('the candidate tile never says "none" unless the hub said so', () => {
  assert.deepEqual(edgeCandidateTile(INITIAL_CANDIDATE_STATE, false, 3), {
    kind: 'offline',
  });
  assert.deepEqual(edgeCandidateTile(INITIAL_CANDIDATE_STATE, true, 3), {
    kind: 'loading',
  });
  assert.deepEqual(
    edgeCandidateTile(
      {
        ...INITIAL_CANDIDATE_STATE,
        notice: {
          tone: 'warning',
          text: '読めませんでした（合成）',
          ref: null,
        },
      },
      true,
      3,
    ),
    { kind: 'unavailable', notice: '読めませんでした（合成）' },
  );
  assert.deepEqual(
    edgeCandidateTile(
      { ...INITIAL_CANDIDATE_STATE, view: view([], { fetch: 'unavailable' }) },
      true,
      3,
    ),
    { kind: 'unavailable', notice: null },
  );
  const empty = edgeCandidateTile(
    { ...INITIAL_CANDIDATE_STATE, view: view([]) },
    true,
    3,
  );
  assert.deepEqual(empty, {
    kind: 'ready',
    stale: false,
    newCount: 0,
    openCount: 0,
    rows: [],
    more: 0,
    notice: null,
  });
});

test('rows come in the hub heading order with only the allowed actions', () => {
  const entries = [
    entry(0, 'seen', { kind: 'date', date: '2026-12-10', original_text: '' }),
    entry(1, 'new', instant('2026-12-01T18:00:00'), {
      kind: 'schedule_overlap',
    }),
    entry(2, 'acted', instant('2026-12-01T19:00:00')),
    entry(3, 'new', instant('2026-12-02T09:00:00'), { delivery_unknown: true }),
    entry(4, 'snoozed', instant('2026-12-01T20:00:00')),
    entry(5, 'new', { kind: 'none' }),
  ];
  const tile = edgeCandidateTile(
    { ...INITIAL_CANDIDATE_STATE, view: view(entries), busy: REF(1) },
    true,
    3,
  );
  assert.equal(tile.kind, 'ready');
  if (tile.kind !== 'ready') return;
  assert.equal(tile.newCount, 3);
  assert.equal(tile.openCount, 4);
  assert.equal(tile.more, 1);
  assert.deepEqual(
    tile.rows.map((row) => [row.ref, row.due, row.today, row.kind]),
    [
      [REF(1), '今日 18:00', true, '予定の重複'],
      [REF(3), '明日 09:00', false, 'メールの期限'],
      [REF(0), '12/10', false, 'メールの期限'],
    ],
  );
  const [today, tomorrow, later] = tile.rows;
  assert.equal(today?.busy, true);
  assert.equal(tomorrow?.held, true);
  assert.equal(later?.isNew, false);
  // 確認済みの気づきは「開く」を出さない（状態の遷移表）。新着は 3 つとも。
  assert.deepEqual(
    [today?.canOpen, today?.canSnooze, today?.canDismiss],
    [true, true, true],
  );
  assert.deepEqual(
    [later?.canOpen, later?.canSnooze, later?.canDismiss],
    [false, true, true],
  );
  // 中枢の件数があれば、それを使う。
  const counted = edgeCandidateTile(
    {
      ...INITIAL_CANDIDATE_STATE,
      view: view(entries, {
        fetch: 'stale',
        counts: {
          new: 7,
          seen: 2,
          acted: 0,
          dismissed: 0,
          snoozed: 0,
          resolved: 0,
        },
      }),
      notice: { tone: 'success', text: '開きました。', ref: null },
    },
    true,
    2,
  );
  assert.equal(counted.kind === 'ready' && counted.newCount, 7);
  assert.equal(counted.kind === 'ready' && counted.openCount, 9);
  assert.equal(counted.kind === 'ready' && counted.stale, true);
  assert.deepEqual(counted.kind === 'ready' && counted.notice, {
    tone: 'success',
    text: '開きました。',
  });
});

const household = (
  over: Partial<DesktopHouseholdView> = {},
): DesktopHouseholdView =>
  ({
    fetch: 'loaded',
    fetched_at: '2026-12-01T06:00:00Z',
    current_month: '2026-12',
    months: [
      {
        month: '2026-12',
        expense_yen: 61000,
        income_yen: 250000,
        balance_yen: 189000,
        transfer_yen: 0,
        entry_count: 12,
        unreadable: 0,
      },
    ],
    month: '2026-12',
    entries: [],
    summary: {
      expense_yen: 61000,
      income_yen: 250000,
      balance_yen: 189000,
      entry_count: 12,
      transfer_yen: 0,
      expense_by_category: [
        { category: 'food', total_yen: 40000, count: 8 },
        { category: 'hobby', total_yen: 21000, count: 4 },
      ],
    },
    unreadable: 0,
    truncated: false,
    list_seq: 1,
    mail_intake: null,
    receipt_reading: null,
    budget: {
      items: [
        { category: 'food', budget_yen: 50000 },
        { category: 'hobby', budget_yen: 20000 },
      ],
      total_budget_yen: 70000,
    },
    ...over,
  }) as unknown as DesktopHouseholdView;

test('the household tile shows this month and the budget left, or why it cannot', () => {
  assert.deepEqual(edgeHouseholdTile(INITIAL_HOUSEHOLD_STATE, false), {
    kind: 'offline',
  });
  assert.deepEqual(edgeHouseholdTile(INITIAL_HOUSEHOLD_STATE, true), {
    kind: 'loading',
  });
  assert.deepEqual(
    edgeHouseholdTile(
      { ...INITIAL_HOUSEHOLD_STATE, view: household({ fetch: 'unavailable' }) },
      true,
    ),
    { kind: 'unavailable', notice: null },
  );
  assert.deepEqual(
    edgeHouseholdTile({ ...INITIAL_HOUSEHOLD_STATE, view: household() }, true),
    {
      kind: 'ready',
      stale: false,
      monthLabel: '12月',
      expense: 61000,
      income: 250000,
      entryCount: 12,
      budget: {
        kind: 'set',
        budget: 70000,
        spent: 61000,
        remaining: 9000,
        ratio: 61000 / 70000,
        over: 1,
      },
    },
  );
  const over = edgeHouseholdTile(
    {
      ...INITIAL_HOUSEHOLD_STATE,
      view: household({
        budget: {
          items: [{ category: 'food', budget_yen: 30000 }],
          total_budget_yen: 30000,
        },
      } as never),
    },
    true,
  );
  assert.deepEqual(over.kind === 'ready' && over.budget, {
    kind: 'set',
    budget: 30000,
    spent: 40000,
    remaining: -10000,
    ratio: 1,
    over: 1,
  });
  const ready = (v: DesktopHouseholdView) =>
    edgeHouseholdTile({ ...INITIAL_HOUSEHOLD_STATE, view: v }, true);
  const none = ready(
    household({ budget: { items: [], total_budget_yen: 0 } } as never),
  );
  assert.deepEqual(none.kind === 'ready' && none.budget, { kind: 'none' });
  const unknown = ready(household({ budget: null }));
  assert.deepEqual(unknown.kind === 'ready' && unknown.budget, {
    kind: 'unknown',
  });
  const pastMonth = ready(household({ month: '2026-11' }));
  assert.deepEqual(pastMonth.kind === 'ready' && pastMonth.budget, {
    kind: 'unknown',
  });
  assert.equal(pastMonth.kind === 'ready' && pastMonth.expense, 61000);
});

test('amounts get commas, and the voice line never claims a state it does not know', () => {
  assert.equal(yenDigits(1234567), '1,234,567');
  assert.equal(yenDigits(-1500), '-1,500');
  assert.equal(yenDigits(0), '0');
  assert.deepEqual(edgeVoiceLine(null), {
    tone: 'neutral',
    mark: 'none',
    text: '音声は使っていません',
  });
  assert.deepEqual(
    edgeVoiceLine(status({ voice_state: 'conversation_live' })),
    {
      tone: 'success',
      mark: 'dot',
      text: '会話中',
    },
  );
  assert.deepEqual(edgeVoiceLine(status({ voice_state: 'device_stopped' })), {
    tone: 'neutral',
    mark: 'square',
    text: 'この端末では停止中',
  });
});
