// iCUE のウィジェット（ADR 0212）へ渡す要約。Edge 表示に出す値のうち、件数・金額の合計・状態だけを、main が持っている
// 最後の値から作る（ウィジェットの要求で中枢へ新しい経路を作らない）。
// - 渡さないもの: 気づきの題・本文・件名・差出人・添付・参照（ref）、家計の記録の 1 件ずつ（店名・品目・金額）、
//   分類ごとの内訳、操作の中身、接続先・指紋・トークン。気づきは種類と期限の日時だけを渡す（U834）。
// - ロック中・ロック状態が不明・この端末の入出力を止めている間は、状態だけを渡し、中身を渡さない（U835）。
// - 未登録・中枢に接続していない間も、中身を渡さない（Edge 表示と同じく「ありません」と言わない。ADR 0132 の考え方）。
// Electron に依存しない（node:test で試験する）。
import type {
  DesktopCandidateEntry,
  DesktopCandidateView,
  DesktopConnectionView,
  DesktopHouseholdView,
  DesktopStatusBar,
} from '@buddy/contracts';
import { householdBudgetUse } from '@buddy/domain';

export const EDGE_WIDGET_SUMMARY_SCHEMA = 'buddy.edge-widget-summary.v1';

export type EdgeWidgetFetch = 'loaded' | 'stale' | 'unavailable';

export interface EdgeWidgetCandidates {
  readonly fetch: EdgeWidgetFetch;
  // 新着の件数・まだ扱っていない件数（新着＋確認済み）。読めていなければ null。
  readonly new_count: number | null;
  readonly open_count: number | null;
  // 期限が最も近い、まだ扱っていない気づき（種類と期限だけ）。なければ null。
  readonly next: {
    readonly kind: DesktopCandidateEntry['kind'];
    // 「12/2 18:00」「12/2」（期限のタイムゾーンの現地の日時）。
    readonly due: string;
  } | null;
}

export interface EdgeWidgetHousehold {
  readonly fetch: EdgeWidgetFetch;
  // 今月（中枢が本人のタイムゾーンで決めた月。YYYY-MM）。読めていなければ null。
  readonly month: string | null;
  readonly expense_yen: number | null;
  // 予算のある分類の、予算の合計・今月の支出の合計・残り（負なら超過）・超過した分類の数。予算がない・読めていない・
  // 出している月が今月でないときは null。
  readonly budget: {
    readonly budget_yen: number;
    readonly spent_yen: number;
    readonly remaining_yen: number;
    readonly over_count: number;
  } | null;
}

export type EdgeWidgetSummary =
  | {
      readonly schema: typeof EDGE_WIDGET_SUMMARY_SCHEMA;
      readonly state: 'locked';
      readonly generated_at: string;
    }
  | {
      readonly schema: typeof EDGE_WIDGET_SUMMARY_SCHEMA;
      readonly state: 'stopped';
      readonly generated_at: string;
      readonly stop_scope: 'local' | 'global' | 'guest';
    }
  | {
      readonly schema: typeof EDGE_WIDGET_SUMMARY_SCHEMA;
      readonly state: 'unpaired' | 'offline';
      readonly generated_at: string;
    }
  | {
      readonly schema: typeof EDGE_WIDGET_SUMMARY_SCHEMA;
      readonly state: 'ready';
      readonly generated_at: string;
      readonly private_mode: boolean | null;
      readonly voice: string | null;
      // 確認が必要な操作の数（承認待ち・結果不明と、記録しない会話の確認。従来の窓の数え方と同じ）。数だけ。
      readonly attention: number;
      readonly candidates: EdgeWidgetCandidates;
      readonly household: EdgeWidgetHousehold;
    };

const OPEN_STATES: ReadonlySet<DesktopCandidateEntry['state']> = new Set([
  'new',
  'seen',
]);

const monthDay = (date: string): string => {
  const [, month, day] = date.split('-');
  return `${Number(month)}/${Number(day)}`;
};

// 並べるための期限の鍵と、見せる文字。期限のない・確定していない気づきは null。
function dueOf(
  deadline: DesktopCandidateEntry['deadline'],
): { readonly key: string; readonly text: string } | null {
  if (deadline.kind === 'instant') {
    const [date = '', time = ''] = deadline.local_datetime.split('T');
    return {
      key: `${date}T${time.slice(0, 5)}`,
      text: `${monthDay(date)} ${time.slice(0, 5)}`,
    };
  }
  if (deadline.kind === 'date')
    return { key: `${deadline.date}T99`, text: monthDay(deadline.date) };
  return null;
}

export function candidatesSummary(
  view: DesktopCandidateView | null,
): EdgeWidgetCandidates {
  if (view === null || view.fetch === 'unavailable')
    return {
      fetch: 'unavailable',
      new_count: null,
      open_count: null,
      next: null,
    };
  const open = view.entries.filter((entry) => OPEN_STATES.has(entry.state));
  const counts = view.counts;
  let next: EdgeWidgetCandidates['next'] = null;
  let nextKey: string | null = null;
  for (const entry of open) {
    const due = dueOf(entry.deadline);
    if (due === null) continue;
    if (nextKey === null || due.key < nextKey) {
      nextKey = due.key;
      next = { kind: entry.kind, due: due.text };
    }
  }
  return {
    fetch: view.fetch,
    new_count:
      counts === null
        ? open.filter((entry) => entry.state === 'new').length
        : counts.new,
    open_count: counts === null ? open.length : counts.new + counts.seen,
    next,
  };
}

export function householdSummary(
  view: DesktopHouseholdView | null,
): EdgeWidgetHousehold {
  if (view === null || view.fetch === 'unavailable')
    return {
      fetch: 'unavailable',
      month: null,
      expense_yen: null,
      budget: null,
    };
  const current = view.current_month;
  const totals =
    current === null
      ? undefined
      : view.months.find((month) => month.month === current);
  const budgetItems = view.budget?.items ?? [];
  const budget =
    budgetItems.length > 0 &&
    current !== null &&
    view.month === current &&
    view.summary !== null
      ? householdBudgetUse(budgetItems, view.summary)
      : null;
  return {
    fetch: view.fetch,
    month: current,
    expense_yen: totals === undefined ? null : totals.expense_yen,
    budget:
      budget === null
        ? null
        : {
            budget_yen: budget.reduce((sum, use) => sum + use.budget_yen, 0),
            spent_yen: budget.reduce((sum, use) => sum + use.spent_yen, 0),
            remaining_yen: budget.reduce(
              (sum, use) => sum + use.remaining_yen,
              0,
            ),
            over_count: budget.filter((use) => use.remaining_yen < 0).length,
          },
  };
}

export function edgeWidgetSummary(input: {
  readonly status: DesktopStatusBar;
  readonly connection: DesktopConnectionView;
  readonly candidates: DesktopCandidateView | null;
  readonly household: DesktopHouseholdView | null;
  readonly now: Date;
}): EdgeWidgetSummary {
  const base = {
    schema: EDGE_WIDGET_SUMMARY_SCHEMA,
    generated_at: input.now.toISOString(),
  } as const;
  const { status, connection } = input;
  if (status.visibility !== 'shown' || connection.visibility !== 'shown')
    return { ...base, state: 'locked' };
  if (status.stop_scope !== 'none')
    return { ...base, state: 'stopped', stop_scope: status.stop_scope };
  if (connection.registration !== 'registered')
    return { ...base, state: 'unpaired' };
  if (connection.link !== 'connected') return { ...base, state: 'offline' };
  return {
    ...base,
    state: 'ready',
    private_mode:
      status.storage_mode === null ? null : status.storage_mode === 'private',
    voice: status.voice_state,
    attention:
      connection.operations.filter(
        (operation) =>
          operation.state === 'awaiting_approval' ||
          operation.state === 'unknown_held' ||
          operation.delivery_unknown,
      ).length + connection.private_confirmations.length,
    candidates: candidatesSummary(input.candidates),
    household: householdSummary(input.household),
  };
}
