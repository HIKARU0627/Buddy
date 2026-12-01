// iCUE のウィジェットへ渡す要約（ADR 0212）の試験。ロック中・停止中・未登録・未接続は中身を渡さないこと、渡すのは
// 件数・金額の合計・状態だけで、気づきの題・参照・家計の記録の中身を含まないこと。期待値は手で書く（合成の値）。
import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  DesktopCandidateEntry,
  DesktopCandidateView,
  DesktopConnectionView,
  DesktopHouseholdView,
  DesktopStatusBar,
} from '@buddy/contracts';
import {
  candidatesSummary,
  edgeWidgetSummary,
  householdSummary,
} from './edge-widget-summary.js';

const NOW = new Date('2026-12-01T06:00:00.000Z');
const REF = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const status = (
  over: Partial<Extract<DesktopStatusBar, { visibility: 'shown' }>> = {},
): DesktopStatusBar => ({
  visibility: 'shown',
  lock_state: 'unlocked',
  stop_scope: 'none',
  input_permitted: true,
  io_epoch: '2',
  voice_state: 'waiting_wake_word',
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

const entry = (
  n: number,
  state: DesktopCandidateEntry['state'],
  deadline: DesktopCandidateEntry['deadline'],
): DesktopCandidateEntry => ({
  ref: REF(n),
  position: n,
  kind: n % 2 === 0 ? 'mail_deadline' : 'schedule_overlap',
  state,
  title: `合成の題 ${n}`,
  deadline,
  initial_import: false,
  unread_partial: false,
  has_operations: false,
  auto_actions: [],
  auto_actions_unlisted: 0,
  delivery_unknown: false,
});

const candidateView = (
  entries: DesktopCandidateEntry[],
  over: Partial<DesktopCandidateView> = {},
): DesktopCandidateView => ({
  fetch: 'loaded',
  fetched_at: '2026-12-01T05:59:00Z',
  zone: 'Asia/Tokyo',
  counts: { new: 2, seen: 1, acted: 4, dismissed: 0, snoozed: 1, resolved: 0 },
  entries,
  truncated: false,
  list_seq: 3,
  alert: null,
  auto_action_fetch: 'loaded',
  ...over,
});

const ENTRIES = [
  entry(0, 'new', { kind: 'date', date: '2026-12-03', original_text: '12/3' }),
  entry(1, 'new', {
    kind: 'instant',
    local_datetime: '2026-12-02T09:30:00',
    zone: 'Asia/Tokyo',
    original_text: '明日9時半',
  }),
  entry(2, 'seen', { kind: 'none' }),
  // 対応済みの気づきは「次の期限」に入れない。
  entry(4, 'acted', {
    kind: 'instant',
    local_datetime: '2026-12-01T08:00:00',
    zone: 'Asia/Tokyo',
    original_text: '今日8時',
  }),
];

const household = (
  over: Partial<DesktopHouseholdView> = {},
): DesktopHouseholdView =>
  ({
    fetch: 'loaded',
    fetched_at: '2026-12-01T05:59:00Z',
    current_month: '2026-12',
    months: [
      {
        month: '2026-12',
        expense_yen: 52000,
        income_yen: 0,
        balance_yen: -52000,
        transfer_yen: 0,
        entry_count: 9,
        unreadable: 0,
      },
    ],
    month: '2026-12',
    entries: [
      {
        ref: REF(70),
        merchant: '合成の店',
      },
    ],
    summary: {
      expense_yen: 52000,
      income_yen: 0,
      balance_yen: -52000,
      entry_count: 9,
      transfer_yen: 0,
      expense_by_category: [
        { category: 'food', total_yen: 32000, count: 6 },
        { category: 'hobby', total_yen: 20000, count: 3 },
      ],
    },
    unreadable: 0,
    truncated: false,
    list_seq: 4,
    mail_intake: null,
    receipt_reading: null,
    budget: {
      items: [
        { category: 'food', budget_yen: 30000 },
        { category: 'transport', budget_yen: 8000 },
      ],
      total_budget_yen: 38000,
    },
    ...over,
  }) as unknown as DesktopHouseholdView;

test('locked or unknown lock state gives only the state', () => {
  for (const lock of ['locked', 'unknown'] as const) {
    const summary = edgeWidgetSummary({
      status: { visibility: 'hidden', lock_state: lock },
      connection: { visibility: 'hidden', lock_state: lock },
      candidates: candidateView(ENTRIES),
      household: household(),
      now: NOW,
    });
    assert.deepEqual(summary, {
      schema: 'buddy.edge-widget-summary.v1',
      generated_at: '2026-12-01T06:00:00.000Z',
      state: 'locked',
    });
  }
});

test('a stopped device, an unpaired device and an offline hub give no contents', () => {
  const base = {
    candidates: candidateView(ENTRIES),
    household: household(),
    now: NOW,
  };
  assert.deepEqual(
    edgeWidgetSummary({
      ...base,
      status: status({ stop_scope: 'local', input_permitted: false }),
      connection: connection(),
    }),
    {
      schema: 'buddy.edge-widget-summary.v1',
      generated_at: '2026-12-01T06:00:00.000Z',
      state: 'stopped',
      stop_scope: 'local',
    },
  );
  assert.equal(
    edgeWidgetSummary({
      ...base,
      status: status(),
      connection: connection({
        registration: 'unregistered',
        link: 'not_connected',
      }),
    }).state,
    'unpaired',
  );
  const offline = edgeWidgetSummary({
    ...base,
    status: status({ hub_connection: 'unreachable' }),
    connection: connection({ link: 'waiting_retry' }),
  });
  assert.deepEqual(Object.keys(offline).sort(), [
    'generated_at',
    'schema',
    'state',
  ]);
  assert.equal(offline.state, 'offline');
});

test('the ready summary has counts, totals and states but no titles, refs or records', () => {
  const summary = edgeWidgetSummary({
    status: status({
      storage_mode: 'private',
      voice_state: 'private_voice_off',
    }),
    connection: connection({
      operations: [
        { state: 'awaiting_approval', delivery_unknown: false },
        { state: 'done', delivery_unknown: false },
        { state: 'approved', delivery_unknown: true },
      ] as unknown as Extract<
        DesktopConnectionView,
        { visibility: 'shown' }
      >['operations'],
    }),
    candidates: candidateView(ENTRIES),
    household: household(),
    now: NOW,
  });
  assert.deepEqual(summary, {
    schema: 'buddy.edge-widget-summary.v1',
    generated_at: '2026-12-01T06:00:00.000Z',
    state: 'ready',
    private_mode: true,
    voice: 'private_voice_off',
    attention: 2,
    candidates: {
      fetch: 'loaded',
      new_count: 2,
      open_count: 3,
      next: { kind: 'schedule_overlap', due: '12/2 09:30' },
    },
    household: {
      fetch: 'loaded',
      month: '2026-12',
      expense_yen: 52000,
      budget: {
        budget_yen: 38000,
        spent_yen: 32000,
        remaining_yen: 6000,
        over_count: 1,
      },
    },
  });
  const text = JSON.stringify(summary);
  for (const secret of ['合成の題', '合成の店', REF(0), REF(70), '明日9時半'])
    assert.ok(!text.includes(secret), secret);
});

test('unread lists are reported as unavailable, never as zero', () => {
  assert.deepEqual(candidatesSummary(null), {
    fetch: 'unavailable',
    new_count: null,
    open_count: null,
    next: null,
  });
  assert.deepEqual(
    candidatesSummary(
      candidateView([], { fetch: 'unavailable', counts: null }),
    ),
    { fetch: 'unavailable', new_count: null, open_count: null, next: null },
  );
  assert.deepEqual(householdSummary(null), {
    fetch: 'unavailable',
    month: null,
    expense_yen: null,
    budget: null,
  });
  // 中枢から読めて 0 件のときだけ 0。
  assert.deepEqual(
    candidatesSummary(
      candidateView([], {
        counts: {
          new: 0,
          seen: 0,
          acted: 0,
          dismissed: 0,
          snoozed: 0,
          resolved: 0,
        },
      }),
    ),
    { fetch: 'loaded', new_count: 0, open_count: 0, next: null },
  );
  // 件数がなければ並んだ行から数える。前回の内容は stale のまま渡す。
  assert.deepEqual(
    candidatesSummary(candidateView(ENTRIES, { counts: null, fetch: 'stale' })),
    {
      fetch: 'stale',
      new_count: 2,
      open_count: 3,
      next: { kind: 'schedule_overlap', due: '12/2 09:30' },
    },
  );
});

test('the budget is left out when it is not set or the shown month is not this month', () => {
  assert.equal(householdSummary(household({ budget: null })).budget, null);
  assert.equal(
    householdSummary(
      household({ budget: { items: [], total_budget_yen: 0 } } as never),
    ).budget,
    null,
  );
  const past = householdSummary(household({ month: '2026-11' }));
  assert.equal(past.budget, null);
  // 今月の合計は月ごとの合計から出す（出している月に関係なく）。
  assert.equal(past.expense_yen, 52000);
  assert.equal(householdSummary(household({ months: [] })).expense_yen, null);
});
