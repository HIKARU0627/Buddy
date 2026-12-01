// Edge 表示（XENEON EDGE などの横長のタッチ画面のダッシュボード。ADR 0212）の画面の状態。
// React と DOM に依存しない純粋な関数だけを置き、node:test で試験する。中身は従来の窓と同じ状態の持ち主（気づき・家計簿の
// ストア、状態欄、接続の状態）から作り、新しい要求・新しい経路を作らない。
// - 配置: 窓の縦横比で、横長（横に並べる）・縦長（縦に積む）・四角に近い（2 列）を選び、短い辺の長さで「ゆったり」と
//   「詰める」を選ぶ（OS の拡大率で 2560 × 720 が 1707 × 480 などになるため）。
// - 状態: ロック中・不明は中身を出さない。未登録・未接続・読み込み中・読めない・空を分け、「ありません」と言うのは
//   中枢から読めて 0 件のときだけ（ADR 0132 の考え方。設計 01）。
// - 気づきの操作は従来の窓と同じ 3 つ（開く・再通知・今回は扱わない）。再通知は「明日（同じ時刻）」の 1 回の押下にする
//   （日時を指定する欄は Edge に出さない。U840）。
import type {
  DesktopCandidateEntry,
  DesktopConnectionView,
  DesktopStatusBar,
} from '@buddy/contracts';
import { householdBudgetUse } from '@buddy/domain';
import { VOICE_STATE_LABELS } from '../labels.js';
import type { StatusLine } from '../tones.js';
import {
  KIND_LABELS,
  candidateSections,
  rowActions,
} from './candidate-state.js';
import type { CandidateViewState } from './candidate-state.js';
import type { HouseholdViewState } from './household-state.js';
import { hubLine, ioLine } from './status-lines.js';

// --- 配置 ---

export type EdgeOrientation = 'landscape' | 'portrait' | 'square';
export type EdgeDensity = 'roomy' | 'compact';

export interface EdgeLayout {
  readonly orientation: EdgeOrientation;
  readonly density: EdgeDensity;
  // 気づきの欄に並べる行の数。
  readonly candidateRows: number;
}

// 横長とみなす縦横比（幅 ÷ 高さ）。2560 × 720 は 3.56、iCUE の小さい枠の 840 × 344 は 2.44。
export const EDGE_LANDSCAPE_RATIO = 2;
// 「詰める」にする短い辺の長さ（CSS の px）。2560 × 720 を 125% で 2048 × 576、150% で 1707 × 480 にした形を分ける。
export const EDGE_COMPACT_SHORT_SIDE = 560;

export function edgeLayoutFor(width: number, height: number): EdgeLayout {
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  const ratio = w / h;
  const orientation: EdgeOrientation =
    ratio >= EDGE_LANDSCAPE_RATIO
      ? 'landscape'
      : ratio <= 1 / EDGE_LANDSCAPE_RATIO
        ? 'portrait'
        : 'square';
  const density: EdgeDensity =
    Math.min(w, h) < EDGE_COMPACT_SHORT_SIDE ? 'compact' : 'roomy';
  // 気づきの行の数は、面の高さに入る数（横長は 1 行がおよそ 80px、縦長は題とボタンを 2 段に積んでおよそ 140px）。
  const candidateRows =
    orientation === 'portrait'
      ? h >= 2000
        ? 6
        : 3
      : orientation === 'square'
        ? 2
        : density === 'compact'
          ? 3
          : 4;
  return { orientation, density, candidateRows };
}

// --- 全体の状態 ---

export type EdgeBoard =
  // 状態欄をまだ受け取っていない。
  | { readonly kind: 'starting' }
  // ロック中・ロック状態を確認中。中身を出さない。
  | { readonly kind: 'locked'; readonly unknown: boolean }
  // 登録の途中・未登録・再登録が必要（Edge では登録しない。Buddy の窓で登録する）。
  | { readonly kind: 'unpaired' }
  | {
      readonly kind: 'ready';
      // 中枢に接続しているか（していなければ各欄は「接続していないため読めない」）。
      readonly live: boolean;
      readonly io: StatusLine;
      readonly hub: StatusLine;
      // この端末の入出力を止めているか。止めていれば再開は Buddy の窓で行う（Edge には再開を置かない。U832）。
      readonly stopped: boolean;
    };

export function edgeBoard(
  status: DesktopStatusBar | null,
  connection: DesktopConnectionView | null,
  now: number,
): EdgeBoard {
  if (status === null) return { kind: 'starting' };
  if (status.visibility !== 'shown')
    return { kind: 'locked', unknown: status.lock_state !== 'locked' };
  if (
    connection?.visibility === 'shown' &&
    connection.registration !== 'registered'
  )
    return { kind: 'unpaired' };
  const live =
    connection?.visibility === 'shown' && connection.link === 'connected';
  return {
    kind: 'ready',
    live,
    io: ioLine(status),
    hub: hubLine(status, connection, now),
    stopped: status.stop_scope !== 'none',
  };
}

// --- 時計（端末の時計。気づき・家計簿の日時は中枢の値を使う） ---

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;

export function edgeClock(now: Date): {
  readonly time: string;
  readonly date: string;
} {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return {
    time: `${hh}:${mm}`,
    date: `${now.getMonth() + 1}月${now.getDate()}日（${WEEKDAYS[now.getDay()]}）`,
  };
}

// --- 気づき ---

export interface EdgeCandidateRow {
  readonly ref: string;
  readonly title: string;
  readonly kind: string;
  // 「今日 18:00」「明日」「12/9」。期限がなければ null、確定していなければ「期限は未確定」。
  readonly due: string | null;
  // 期限が今日か（見出しの色を強める）。
  readonly today: boolean;
  readonly isNew: boolean;
  readonly canOpen: boolean;
  readonly canSnooze: boolean;
  readonly canDismiss: boolean;
  // 送って結果を待っている・結果が分からない（押させない）。
  readonly busy: boolean;
  readonly held: boolean;
}

export type EdgeCandidateTile =
  | { readonly kind: 'offline' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'unavailable'; readonly notice: string | null }
  | {
      readonly kind: 'ready';
      readonly stale: boolean;
      readonly newCount: number;
      readonly openCount: number;
      readonly rows: readonly EdgeCandidateRow[];
      // 並べきれなかった件数。
      readonly more: number;
      readonly notice: {
        readonly tone: 'warning' | 'success';
        readonly text: string;
      } | null;
    };

const OPEN_STATES: ReadonlySet<DesktopCandidateEntry['state']> = new Set([
  'new',
  'seen',
]);

const monthDay = (date: string): string => {
  const [, month, day] = date.split('-');
  return `${Number(month)}/${Number(day)}`;
};

// 期限の短い書き方。見出しが「今日」「明日」なら、それと時刻。
export function edgeDueText(
  deadline: DesktopCandidateEntry['deadline'],
  heading: string | null,
): string | null {
  const near =
    heading === 'today' ? '今日' : heading === 'tomorrow' ? '明日' : null;
  switch (deadline.kind) {
    case 'none':
      return null;
    case 'unresolved':
      return '期限は未確定';
    case 'date':
      return near ?? monthDay(deadline.date);
    case 'instant': {
      const [date = '', time = ''] = deadline.local_datetime.split('T');
      return `${near ?? monthDay(date)} ${time.slice(0, 5)}`;
    }
  }
}

export function edgeCandidateTile(
  state: CandidateViewState,
  live: boolean,
  limit: number,
): EdgeCandidateTile {
  if (!live) return { kind: 'offline' };
  const view = state.view;
  if (view === null)
    return state.notice !== null && !state.reading
      ? { kind: 'unavailable', notice: state.notice.text }
      : { kind: 'loading' };
  if (view.fetch === 'unavailable')
    return {
      kind: 'unavailable',
      notice: state.notice === null ? null : state.notice.text,
    };
  // 中枢の見出しの順（今日・明日・今週・それ以降・期限不明）で並べ、折りたたむ見出し（初回取り込みの過去の期限）は後ろへ。
  const { sections } = candidateSections(view);
  const ordered = [
    ...sections.filter((section) => !section.collapsed),
    ...sections.filter((section) => section.collapsed),
  ].flatMap((section) =>
    section.entries
      .filter((entry) => OPEN_STATES.has(entry.state))
      .map((entry) => ({ entry, heading: section.heading })),
  );
  const rows = ordered
    .slice(0, Math.max(0, limit))
    .map(({ entry, heading }) => {
      const actions = rowActions(entry);
      const busy = state.busy === entry.ref;
      return {
        ref: entry.ref,
        title: entry.title,
        kind: KIND_LABELS[entry.kind],
        due: edgeDueText(entry.deadline, heading),
        today: heading === 'today',
        isNew: entry.state === 'new',
        canOpen: actions.includes('open'),
        canSnooze: actions.includes('snooze'),
        canDismiss: actions.includes('dismiss'),
        busy,
        held: entry.delivery_unknown,
      };
    });
  const counts = view.counts;
  return {
    kind: 'ready',
    stale: view.fetch === 'stale',
    newCount:
      counts === null
        ? ordered.filter(({ entry }) => entry.state === 'new').length
        : counts.new,
    openCount: counts === null ? ordered.length : counts.new + counts.seen,
    rows,
    more: Math.max(0, ordered.length - rows.length),
    notice:
      state.notice === null
        ? null
        : { tone: state.notice.tone, text: state.notice.text },
  };
}

// --- 家計簿 ---

export type EdgeHouseholdTile =
  | { readonly kind: 'offline' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'unavailable'; readonly notice: string | null }
  | {
      readonly kind: 'ready';
      readonly stale: boolean;
      // 「12月」。
      readonly monthLabel: string;
      readonly expense: number | null;
      readonly income: number | null;
      // 今月の記録の件数（読めた分）。
      readonly entryCount: number | null;
      // 予算: none は予算を決めていない、unknown は予算か今月の内訳を読めていない（出している月が今月でないなど）。
      readonly budget:
        | { readonly kind: 'none' }
        | { readonly kind: 'unknown' }
        | {
            readonly kind: 'set';
            readonly budget: number;
            readonly spent: number;
            readonly remaining: number;
            // 使った割合（0〜1。超えたら 1 で止める）と、超えた分類の数。
            readonly ratio: number;
            readonly over: number;
          };
    };

export function edgeHouseholdTile(
  state: HouseholdViewState,
  live: boolean,
): EdgeHouseholdTile {
  if (!live) return { kind: 'offline' };
  const view = state.view;
  if (view === null)
    return state.notice !== null && !state.reading
      ? { kind: 'unavailable', notice: state.notice.text }
      : { kind: 'loading' };
  if (view.fetch === 'unavailable' || view.current_month === null)
    return {
      kind: 'unavailable',
      notice: state.notice === null ? null : state.notice.text,
    };
  const current = view.current_month;
  const totals = view.months.find((month) => month.month === current);
  const items = view.budget?.items ?? null;
  let budget: Extract<EdgeHouseholdTile, { kind: 'ready' }>['budget'];
  if (items === null) budget = { kind: 'unknown' };
  else if (items.length === 0) budget = { kind: 'none' };
  else if (view.month !== current || view.summary === null)
    budget = { kind: 'unknown' };
  else {
    const uses = householdBudgetUse(items, view.summary);
    const total = uses.reduce((sum, use) => sum + use.budget_yen, 0);
    const spent = uses.reduce((sum, use) => sum + use.spent_yen, 0);
    budget = {
      kind: 'set',
      budget: total,
      spent,
      remaining: total - spent,
      ratio: total <= 0 ? 1 : Math.min(1, Math.max(0, spent / total)),
      over: uses.filter((use) => use.remaining_yen < 0).length,
    };
  }
  return {
    kind: 'ready',
    stale: view.fetch === 'stale',
    monthLabel: `${Number(current.slice(5, 7))}月`,
    expense: totals === undefined ? null : totals.expense_yen,
    income: totals === undefined ? null : totals.income_yen,
    entryCount: totals === undefined ? null : totals.entry_count,
    budget,
  };
}

// 金額の数字（3 桁ごとのコンマ）と符号。単位（円）は画面が小さく添える。
export function yenDigits(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}${String(Math.abs(Math.trunc(amount))).replace(
    /\B(?=(\d{3})+(?!\d))/gu,
    ',',
  )}`;
}

// --- 音声 ---

// 音声の状態の 1 行（状態欄の値。Edge から話しかけ始める・同意する操作は置かない。U841）。
export function edgeVoiceLine(status: DesktopStatusBar | null): StatusLine {
  if (status?.visibility !== 'shown' || status.voice_state === null)
    return { tone: 'neutral', mark: 'none', text: '音声は使っていません' };
  const voice = status.voice_state;
  const text = VOICE_STATE_LABELS[voice] ?? '状態を確かめられません';
  if (
    voice === 'conversation_live' ||
    voice === 'reading_aloud' ||
    voice === 'listening_text_reply'
  )
    return { tone: 'success', mark: 'dot', text };
  if (voice === 'waiting_wake_word')
    return { tone: 'neutral', mark: 'circle', text };
  return { tone: 'neutral', mark: 'square', text };
}
