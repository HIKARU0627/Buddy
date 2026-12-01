// 状態帯と停止の帯に出す行を、状態欄・接続の状態から作る（ADR 0024 の対応表・ADR 0025）。
// React と DOM に依存しない純粋な関数で、node:test で試験する。色と記号は tones.ts の対応表に従う。
import type { DesktopConnectionView, DesktopStatusBar } from '@buddy/contracts';
import { afterOf, clockOf } from '../format.js';
import {
  IO_STATE_LABELS,
  POWER_EVENT_LABELS,
  STORAGE_MODE_LABELS,
  VOICE_STATE_LABELS,
} from '../labels.js';
import type { StatusLine } from '../tones.js';
import type { StopCause } from './desktop-state.js';

type Shown = Extract<DesktopStatusBar, { visibility: 'shown' }>;
type ShownConnection = Extract<DesktopConnectionView, { visibility: 'shown' }>;

// 入出力の主状態。受付中は success、本人が意図した停止は中立、来客モード・全体停止は要対応（warning）。
export function ioLine(status: Shown): StatusLine {
  switch (status.stop_scope) {
    case 'none':
      return { tone: 'success', mark: 'dot', text: IO_STATE_LABELS.none };
    case 'local':
      return { tone: 'neutral', mark: 'square', text: IO_STATE_LABELS.local };
    case 'guest':
      return { tone: 'warning', mark: 'square', text: IO_STATE_LABELS.guest };
    case 'global':
      return { tone: 'warning', mark: 'square', text: IO_STATE_LABELS.global };
  }
}

// 中枢との接続の 1 行。接続の状態（登録・ペアリング）があればそれを使い、なければ状態欄の値を使う。
// 島を 1 行に収めるため、確かめた時刻・次に接続し直す時刻は文言に入れず、hubDetail（ツールチップ）に出す（ADR 0213）。
export function hubLine(
  status: Shown,
  connection: DesktopConnectionView | null,
): StatusLine {
  const shown: ShownConnection | null =
    connection?.visibility === 'shown' ? connection : null;
  if (shown !== null) {
    if (shown.registration === 'secure_storage_unavailable')
      return { tone: 'danger', mark: 'warning', text: '登録できません' };
    if (shown.registration === 'reregistration_required')
      return { tone: 'warning', mark: 'warning', text: '再登録が必要です' };
    if (shown.registration === 'unregistered')
      return { tone: 'neutral', mark: 'none', text: '未登録' };
    switch (shown.link) {
      case 'connected':
        return { tone: 'success', mark: 'dot', text: '接続中' };
      case 'connecting':
        return { tone: 'neutral', mark: 'spinner', text: '接続しています' };
      case 'waiting_retry':
        return {
          tone: 'warning',
          mark: 'circle',
          text: '接続し直しを待っています',
        };
      case 'upgrade_required':
        return {
          tone: 'danger',
          mark: 'warning',
          text: '本体の版が違うため使えません',
        };
      case 'reregistration_required':
        return { tone: 'warning', mark: 'warning', text: '再登録が必要です' };
      case 'not_connected':
        return { tone: 'neutral', mark: 'none', text: '未接続' };
    }
  }
  if (status.hub_connection === 'connected')
    return { tone: 'success', mark: 'dot', text: '接続中' };
  if (status.hub_connection === 'unreachable')
    return { tone: 'warning', mark: 'circle', text: '接続できません' };
  return { tone: 'neutral', mark: 'none', text: '未接続' };
}

// 接続の行に添える時刻（島のツールチップ・読み上げ）。確かめた時刻か、次に接続し直す時刻。なければ null。
export function hubDetail(
  status: Shown,
  connection: DesktopConnectionView | null,
  now: number,
): string | null {
  const shown: ShownConnection | null =
    connection?.visibility === 'shown' ? connection : null;
  if (shown !== null) {
    if (shown.registration !== 'registered') return null;
    if (shown.link === 'connected')
      return shown.last_confirmed_at === null
        ? null
        : `${clockOf(shown.last_confirmed_at, now)} に確認`;
    if (shown.link === 'waiting_retry')
      return shown.retry_at === null
        ? null
        : `次は ${clockOf(shown.retry_at, now)}（${afterOf(shown.retry_at, now)}）`;
    return null;
  }
  if (status.hub_connection === 'connected')
    return status.hub_last_confirmed_at === null
      ? null
      : `${clockOf(status.hub_last_confirmed_at, now)} に確認`;
  return null;
}

// 島に出す「普段と違う状態」の札（ADR 0213 の決定 1。ADR 0014・0024 の「いつも見える 5 項目の行」と U397 を改めた）。
// 普段どおりの値（表示先がこの端末・音声が動いている・保存モードが通常か継続相談・予算の保留なし・安全停止なし）は出さない。
// 普段と違うときだけ、重い順に札を返す。記録しない会話は島の札（PrivateModeMark）で出すので key で分ける。
// 値を受け取っていない（null）ものを「普段どおり」と言わない: 本体に接続しているのに保存モード・予算の保留・安全停止の
// どれかを受け取っていなければ「確かめています」の札を出す（接続していないときは、島の接続の行がそれを示す）。
// 音声と表示先は、使う組み立て（キャンバス表示・音声）でだけ値が来る。null は「使っていない」で、札にしない。
export type UnusualKey =
  'safety' | 'budget' | 'private' | 'voice' | 'display' | 'unknown';

export interface UnusualMark {
  readonly key: UnusualKey;
  // 札の記号と短い文言（色だけに頼らない）。
  readonly line: StatusLine;
  // ポインターを載せたとき・読み上げで足す 1 文（何が起きているか・どこで確かめるか）。
  readonly detail: string;
}

export const UNUSUAL_LABELS = {
  safety: '安全停止中',
  safetyDetail:
    '自動実行を止めています。気づきのページで理由を確かめ、再開できます。',
  budget: '予算で保留中',
  budgetDetail:
    '予算の上限を超えるため、止めている処理があります。本体の画面で確かめてください。',
  privateDetail:
    '記録しない会話の間です。会話の内容は保存しません。声の会話は使えません。',
  displayOther: '他の端末に表示中',
  displayDetail: 'Buddy の表示は、今は他の端末に出ています。',
  unknown: '状態を確かめています',
  unknownDetail: (names: readonly string[]): string =>
    `${names.join('・')}を本体からまだ受け取っていません。`,
  name: {
    storage: '保存モード',
    budget: '予算の保留',
    safety: '安全停止',
  },
} as const;

// 声の停止のうち、島の入出力の行と記録しないの札で伝わらないもの（予算の上限で止まった）だけを札にする。
const VOICE_UNUSUAL: ReadonlySet<string> = new Set(['budget_voice_stopped']);

export function unusualMarks(status: Shown): UnusualMark[] {
  const marks: UnusualMark[] = [];
  if (status.safety_stopped === true)
    marks.push({
      key: 'safety',
      line: { tone: 'danger', mark: 'warning', text: UNUSUAL_LABELS.safety },
      detail: UNUSUAL_LABELS.safetyDetail,
    });
  if (status.budget_held === true)
    marks.push({
      key: 'budget',
      line: { tone: 'warning', mark: 'warning', text: UNUSUAL_LABELS.budget },
      detail: UNUSUAL_LABELS.budgetDetail,
    });
  if (status.storage_mode === 'private')
    marks.push({
      key: 'private',
      line: {
        tone: 'neutral',
        mark: 'none',
        text: STORAGE_MODE_LABELS['private'] ?? '',
      },
      detail: UNUSUAL_LABELS.privateDetail,
    });
  if (status.voice_state !== null && VOICE_UNUSUAL.has(status.voice_state)) {
    const voice = VOICE_STATE_LABELS[status.voice_state] ?? '';
    marks.push({
      key: 'voice',
      line: { tone: 'warning', mark: 'square', text: `声: ${voice}` },
      detail: `声の会話は${voice}です。`,
    });
  }
  if (status.display_target === 'other_device')
    marks.push({
      key: 'display',
      line: {
        tone: 'neutral',
        mark: 'circle',
        text: UNUSUAL_LABELS.displayOther,
      },
      detail: UNUSUAL_LABELS.displayDetail,
    });
  if (status.hub_connection === 'connected') {
    const missing: string[] = [];
    if (status.storage_mode === null) missing.push(UNUSUAL_LABELS.name.storage);
    if (status.budget_held === null) missing.push(UNUSUAL_LABELS.name.budget);
    if (status.safety_stopped === null)
      missing.push(UNUSUAL_LABELS.name.safety);
    if (missing.length > 0)
      marks.push({
        key: 'unknown',
        line: { tone: 'muted', mark: 'circle', text: UNUSUAL_LABELS.unknown },
        detail: UNUSUAL_LABELS.unknownDetail(missing),
      });
  }
  return marks;
}

// 停止の帯の「止まった理由と時刻」。
export function stopReasonText(
  status: Shown,
  cause: StopCause | null,
  now: number,
): string | null {
  if (status.stop_scope === 'guest')
    return '来客モードのため止まっています。解除は本体で行います。';
  if (status.stop_scope === 'global')
    return '全体停止のため止まっています。解除は本体で行います。';
  if (cause === null) return null;
  const at = clockOf(cause.at, now);
  if (cause.kind === 'button') return `${at} に停止ボタンで止めました。`;
  return `${at} に${POWER_EVENT_LABELS[cause.event]}で止まりました。`;
}
