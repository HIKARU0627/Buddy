// 会話・変更の確認・処理状況の画面の状態と、操作から送る要求（B04-05、ADR 0024・0031）。
// React と DOM に依存しない純粋な関数だけを置き、node:test で試験する。受付の規則・参照の解決・承認の確認（OS の
// ダイアログ）は main が持つ。画面が持つのは main が作った参照（ref・preview_ref）だけで、操作 ID・内容版・hash は来ない。
// 状態の文言の対応表（01 いつも見える状態、08 §3）は operationStatus。理由のコードや API の名前は出さない。
import type {
  DesktopConnectionView,
  DesktopIpcRequest,
  DesktopIpcResponse,
  DesktopOperationEntry,
  DesktopOperationPreview,
  DesktopTurnResult,
} from '@buddy/contracts';
import { readHouseholdUtterance } from '@buddy/domain';
import type { HouseholdUtteranceReading } from '@buddy/domain';
import { request } from '../desktop-api.js';
import {
  REJECT_MESSAGES,
  SEGMENT_LABELS,
  STORAGE_RECORDED_TEXT,
} from '../labels.js';
import type { StatusLine } from '../tones.js';
import {
  householdCandidateFrom,
  localDateText,
} from './household-candidate.js';
import type { HouseholdCandidate } from './household-candidate.js';

type Channel = DesktopIpcRequest['channel'];
type Rejected = Extract<DesktopIpcResponse, { outcome: 'rejected' }>;
type RejectReason = Rejected['reason'];
export type ShownConnection = Extract<
  DesktopConnectionView,
  { visibility: 'shown' }
>;

export const WORK_CHANNELS: readonly Channel[] = [
  'desktop.turn_submit',
  'desktop.operation_preview',
  'desktop.operation_approve',
  'desktop.operation_cancel',
  'desktop.operation_reconcile',
  'desktop.operation_retry',
  'desktop.operation_check',
];

export const WORK_IPC_FAILURE_MESSAGE =
  '画面と Buddy の本体の間で通信できませんでした。Buddy を終了して、開き直してください。';

// 1 回に送れる発言の長さ（契約の TurnRequest の上限）。
export const MAX_TURN_CHARS = 4_000;

// --- 操作の種類・変更先・項目の文言 ---

export const OPERATION_KIND_LABELS: Readonly<Record<string, string>> = {
  'mail.labels.change': 'メールのラベルの変更',
  'mail.draft.create': '返信の下書きの作成',
  'mail.draft.delete': '返信の下書きの削除',
  'task.create': '用事の登録',
  'task.delete': '用事の削除',
  'calendar.event.create': '予定の作成',
  'calendar.event.delete': '予定の削除',
};

export const SERVICE_LABELS: Readonly<Record<string, string>> = {
  mock: '模擬のメール',
  gmail: 'Gmail',
  microsoft_graph: 'Microsoft のメール',
  buddy: 'Buddy の用事（本体に保存）',
};

export const TARGET_LABELS: Readonly<Record<string, string>> = {
  'mail.labels.change': 'メール',
  'mail.draft.create': '返信元のメール',
  'mail.draft.delete': '下書き',
  'task.create': '登録先の一覧',
  'task.delete': '用事',
  'calendar.event.create': '登録先のカレンダー',
  'calendar.event.delete': '予定',
};

// 変更の前後の 1 行（項目名・変更前・変更後）。変更前は、中枢が確かめた事実から言えることだけを書く
// （付けるラベルは付いていない・外すラベルは付いている。新しく作るものは「なし」）。
export interface ChangeRow {
  readonly field: DesktopOperationPreview['fields'][number]['field'];
  readonly name: string;
  readonly before: string;
  readonly after: string;
  // 本文のような長い文字（改行を保つ）。
  readonly long: boolean;
}

const JOIN = '、';

export function changeRows(preview: DesktopOperationPreview): ChangeRow[] {
  return preview.fields.map(({ field, values }) => {
    const joined = values.join(JOIN);
    switch (field) {
      case 'labels_add':
        return row(field, '付けるラベル', '付いていません', joined);
      case 'labels_remove':
        return row(field, '外すラベル', joined, '外します');
      case 'draft_to':
        return row(field, '宛先', 'なし', joined);
      case 'draft_cc':
        return row(field, 'Cc', 'なし', joined);
      case 'draft_subject':
        return row(field, '件名', 'なし', joined);
      case 'draft_body':
        return { ...row(field, '本文', 'なし', joined), long: true };
      case 'task_title':
        return row(field, '題名', 'なし', joined);
      case 'task_due':
        return row(field, '期限', 'なし', joined);
      case 'task_body':
        return { ...row(field, 'メモ', 'なし', joined), long: true };
    }
  });
}

function row(
  field: ChangeRow['field'],
  name: string,
  before: string,
  after: string,
): ChangeRow {
  return { field, name, before, after, long: false };
}

// 影響（設計 01 承認画面の必須内容）。種類ごとの決まった文で、モデルに作らせない。
export function impactLines(kind: string): string[] {
  const common =
    '承認すると、本体がこの内容で実行します。取り消せるのは、実行の前だけです。';
  switch (kind) {
    case 'mail.labels.change':
      return [
        'このメールのラベルだけを変えます。本文・宛先は変わらず、メールは送りません。',
        common,
      ];
    case 'mail.draft.create':
      return ['下書きを作るだけです。メールは送りません。', common];
    case 'task.create':
      return [
        'Buddy の用事に登録するだけです。外部のサービスには何も送りません。',
        common,
      ];
    default:
      return [common];
  }
}

// --- 処理状況の文言の対応表 ---

export function operationStatus(entry: DesktopOperationEntry): StatusLine {
  if (entry.delivery_unknown)
    return {
      tone: 'warning',
      mark: 'warning',
      text: '依頼が届いたか確かめられていません',
    };
  switch (entry.state) {
    case 'awaiting_approval':
      return {
        tone: 'warning',
        mark: 'circle',
        text:
          entry.approval_state === 'expired'
            ? '承認の期限が切れました'
            : entry.approval_state === 'revoked'
              ? '承認が取り消されました'
              : '承認待ち',
      };
    case 'approved':
      return {
        tone: 'neutral',
        mark: 'spinner',
        text: '承認しました。実行を待っています',
      };
    case 'preparing':
      return { tone: 'neutral', mark: 'spinner', text: '実行を準備しています' };
    case 'dispatching':
      return { tone: 'neutral', mark: 'spinner', text: '実行しています' };
    case 'reconciling':
      return {
        tone: 'neutral',
        mark: 'spinner',
        text: '結果を確認しています',
      };
    case 'succeeded':
      return { tone: 'success', mark: 'dot', text: '完了しました' };
    case 'unknown_held':
      return {
        tone: 'danger',
        mark: 'warning',
        text: '結果を確認できませんでした',
      };
    case 'not_executed':
      return { tone: 'neutral', mark: 'square', text: '実行されませんでした' };
    case 'cancelled':
      return { tone: 'neutral', mark: 'square', text: '取り消しました' };
    case 'superseded':
      return {
        tone: 'neutral',
        mark: 'square',
        text: '内容が更新されたため、この操作は使われません',
      };
  }
}

// 状態の補足（次に何をするか）。なければ null。
export function operationNote(entry: DesktopOperationEntry): string | null {
  if (entry.delivery_unknown)
    return '依頼が本体に届いたか分かりません。自動では送り直しません。「状態を確かめる」を押すと、本体の今の状態を読み取って確かめます（依頼を送り直すことはありません）。';
  switch (entry.state) {
    case 'awaiting_approval':
      return entry.approval_state === 'expired' ||
        entry.approval_state === 'revoked'
        ? '内容を確かめてから、もう一度承認してください。'
        : '内容を確かめてから承認してください。';
    case 'unknown_held':
      return '実行されたかどうか分かりません。自動では送り直しません。「結果を確かめる」を押すと、実行先の状態を確認します。変更は加えません。';
    case 'not_executed':
      return entry.allowed_actions.includes('retry')
        ? '変更は行われていません。「再試行」を押すと、同じ内容をもう一度実行します。'
        : '変更は行われていません。';
    case 'succeeded':
      return null;
    default:
      return null;
  }
}

// 一覧の行の見出し（内容があれば内容、なければ操作の種類）と、補足（操作の種類・内容の補足）。
export function rowTitle(entry: DesktopOperationEntry): string {
  return (
    entry.headline ??
    OPERATION_KIND_LABELS[entry.operation_kind] ??
    entry.operation_kind
  );
}

export function rowSubtitle(entry: DesktopOperationEntry): string | null {
  const kind =
    OPERATION_KIND_LABELS[entry.operation_kind] ?? entry.operation_kind;
  if (entry.headline === null) return entry.detail;
  return entry.detail === null ? kind : `${kind}・${entry.detail}`;
}

// 行に出す操作（allowed_actions は表示の補助で、実行時の認可は中枢が行う）。結果不明の保留中は出さない。
export interface EntryActions {
  readonly preview: boolean;
  readonly cancel: boolean;
  readonly reconcile: boolean;
  // 再試行は、実行されなかったと確定した（not_executed）ときだけ。結果不明には出さない（照合を使う）。
  readonly retry: boolean;
  // 命令が届いたか分からない保留を、読み取りだけで確かめる（命令の再送ではない）。
  readonly check: boolean;
}

export function entryActions(entry: DesktopOperationEntry): EntryActions {
  if (entry.delivery_unknown)
    return {
      preview: false,
      cancel: false,
      reconcile: false,
      retry: false,
      check: true,
    };
  const allowed = new Set<string>(entry.allowed_actions);
  return {
    preview:
      entry.state === 'awaiting_approval' &&
      (allowed.has('preview') || allowed.has('approve')),
    cancel: allowed.has('cancel'),
    reconcile: allowed.has('reconcile'),
    retry: entry.state === 'not_executed' && allowed.has('retry'),
    check: false,
  };
}

// 確認が要る（承認待ち）・処理中・終わった、の 3 つに分ける。終わったものは新しい順に最近の数件だけ出す。
export const FINISHED_SHOWN = 5;

export interface OperationGroups {
  readonly attention: readonly DesktopOperationEntry[];
  readonly running: readonly DesktopOperationEntry[];
  readonly finished: readonly DesktopOperationEntry[];
  readonly hiddenFinished: number;
}

export function groupOperations(
  operations: readonly DesktopOperationEntry[],
): OperationGroups {
  const attention: DesktopOperationEntry[] = [];
  const running: DesktopOperationEntry[] = [];
  const finished: DesktopOperationEntry[] = [];
  for (const entry of operations) {
    // 結果不明は、本人の対応（照合）が要るので「確認が必要」に入れる。
    if (
      entry.state === 'awaiting_approval' ||
      entry.state === 'unknown_held' ||
      entry.delivery_unknown
    )
      attention.push(entry);
    else if (
      entry.state === 'approved' ||
      entry.state === 'preparing' ||
      entry.state === 'dispatching' ||
      entry.state === 'reconciling'
    )
      running.push(entry);
    else finished.push(entry);
  }
  return {
    attention,
    running,
    finished: finished.slice(0, FINISHED_SHOWN),
    hiddenFinished: Math.max(0, finished.length - FINISHED_SHOWN),
  };
}

// --- 発言の結果の文言 ---

const NB = '\u00a0';

// 予定の照会の結果の文（件数だけ。予定の本文を出す経路は B04 にはない）。
export function scheduleText(
  result: NonNullable<DesktopTurnResult['result']>,
): string {
  const note = 'この画面では、予定の件名と時刻はまだ表示できません。';
  if (result.event_count === 0) return `取得した予定はありません。${note}`;
  const parts = [`取得した予定は${result.event_count}${NB}件です。`];
  if (result.overlap_count > 0)
    parts.push(
      `そのうち${result.overlap_count}${NB}件は、時間が重なっています。`,
    );
  if (result.more_count > 0)
    parts.push(`ほか${result.more_count}${NB}件は、集計に含めていません。`);
  parts.push(note);
  return parts.join('');
}

export function turnText(turn: DesktopTurnResult): string {
  const result = turn.result;
  if (result !== null) {
    if (result.kind === 'schedule_cards') return scheduleText(result);
    if (result.kind === 'approval_link')
      return '確認が必要な操作を作りました。下の「確認が必要な操作」で内容を確かめてから、承認してください。まだ何も実行していません。';
  }
  return turn.reply_text ?? '受け付けました。';
}

// --- 状態 ---

export interface Message {
  readonly id: number;
  // boundary は保存モードが変わった区切りの行（記録しない会話を始めた・終えた、保存モードを変えた。UI-05 の段階 6、
  // ADR 0189）。発言ではない（読み上げの「最新の回答」に数えない）。
  readonly role: 'user' | 'buddy' | 'boundary';
  readonly text: string;
  // 聞き返し（本人の答えを待つ）か。
  readonly clarification: boolean;
  // 区切りの行の記号（記録しないは ■、それ以外は ●）。発言では null。
  readonly mark?: 'square' | 'dot' | null;
}

export interface PreviewState {
  // 操作の参照（一覧の行と結ぶ）。
  readonly ref: string;
  // 要求の番号。同じ画面で後から始めた要求の応答だけを反映する（古い応答が新しい確認を置き換えない）。
  readonly seq: number;
  // 内容を取得している（null）か、取得した内容。
  readonly preview: DesktopOperationPreview | null;
  // 承認を送って結果を待っている（OS の確認ダイアログを表示している間も含む）。
  readonly approving: boolean;
}

export interface Notice {
  readonly tone: 'warning' | 'success';
  readonly text: string;
  // 入力の問題（空・長すぎ）だけ true。入力欄の下に出す。通信の失敗などは false で、欄とは別の通知にする。
  readonly field?: boolean;
}

export interface WorkViewState {
  readonly messages: readonly Message[];
  readonly nextId: number;
  readonly draft: string;
  readonly sending: boolean;
  // 「話を区切る」の結果を待っている（UI-05 の段階 2-ii、ADR 0205）。
  readonly segmenting: boolean;
  readonly turnNotice: Notice | null;
  readonly preview: PreviewState | null;
  // 承認表示の準備の要求の番号（増えるだけ）。
  readonly previewSeq: number;
  // 操作ごとの結果の文言（行のすぐ下に出す）。キーは操作の参照。
  readonly notices: Readonly<Record<string, Notice>>;
  // 取消・照合を送って結果を待っている操作の参照。
  readonly busy: readonly string[];
  // 最後に受け付けた発言から読んだ家計の記録の候補（支出か収入。ADR 0171・0174）。記録ではなく、画面のメモリーにだけ置く。
  readonly householdCandidate: HouseholdCandidate | null;
}

export const INITIAL_WORK_STATE: WorkViewState = {
  messages: [],
  nextId: 1,
  draft: '',
  sending: false,
  segmenting: false,
  turnNotice: null,
  preview: null,
  previewSeq: 0,
  notices: {},
  busy: [],
  householdCandidate: null,
};

// ロック・切断・登録の取り消しで、会話と確認の内容を捨てる（ロック中は内容を隠す）。
export function forgetWork(): WorkViewState {
  return INITIAL_WORK_STATE;
}

export function setDraft(state: WorkViewState, draft: string): WorkViewState {
  return { ...state, draft, turnNotice: null };
}

const trimmed = (text: string) => text.trim();

// 発言を送れるか（空・長すぎ・送信中は送らない）。
export function turnProblem(state: WorkViewState): string | null {
  const text = trimmed(state.draft);
  if (text.length === 0) return '発言を入力してください。';
  if ([...text].length > MAX_TURN_CHARS)
    return `発言は${MAX_TURN_CHARS}${NB}文字までです。短くしてください。`;
  return null;
}

export function markTurnSending(state: WorkViewState): WorkViewState {
  return { ...state, sending: true, turnNotice: null };
}

export function operationFailureText(
  channel: Channel,
  reason: RejectReason,
): string {
  switch (channel) {
    case 'desktop.turn_submit':
      if (reason === 'outcome_unknown')
        return '発言が本体に届いたか確かめられませんでした。自動では送り直しません。「確認が必要な操作」に増えていないか確かめてから、必要ならもう一度送ってください。';
      if (reason === 'not_connected')
        return '本体に接続していないため、発言を送れませんでした。接続が戻ってから、もう一度送ってください。';
      if (reason === 'core_rejected')
        return '本体が発言を受け付けませんでした。少し待ってから、もう一度送ってください。';
      break;
    case 'desktop.segment_start':
      if (reason === 'outcome_unknown')
        return '区切りが本体に届いたか確かめられませんでした。自動では送り直しません。必要なら、もう一度「話を区切る」を押してください。';
      if (reason === 'not_connected')
        return '本体に接続していないため、区切れませんでした。接続が戻ってから、もう一度押してください。';
      if (reason === 'core_rejected')
        return '本体が区切りを受け付けませんでした。記録しない会話の間は区切れません。それ以外なら、少し待ってから、もう一度押してください。';
      break;
    case 'desktop.operation_preview':
      if (reason === 'core_rejected' || reason === 'preview_stale')
        return '内容を確かめられませんでした。状態が変わった可能性があります。表示が更新されたら、もう一度確かめてください。';
      if (reason === 'not_connected')
        return '本体に接続していないため、内容を確かめられませんでした。接続が戻ってから、もう一度押してください。';
      break;
    case 'desktop.operation_approve':
      if (reason === 'confirmation_declined')
        return '確認で「やめる」を選んだため、承認していません。';
      if (reason === 'outcome_unknown')
        return '承認が本体に届いたか確かめられませんでした。自動では送り直しません。この操作の状態が更新されるまで、お待ちください。';
      if (reason === 'core_rejected')
        return '本体が承認を受け付けませんでした（期限切れ・状態が変わったなど）。内容をもう一度確かめてください。';
      if (reason === 'not_connected')
        return '本体に接続していないため、承認していません。接続が戻ってから、内容をもう一度確かめてください。';
      break;
    case 'desktop.operation_cancel':
      if (reason === 'outcome_unknown')
        return '取消が本体に届いたか確かめられませんでした。自動では送り直しません。この操作の状態が更新されるまで、お待ちください。';
      if (reason === 'core_rejected')
        return '取り消せませんでした。すでに実行に進んでいるか、状態が変わった可能性があります。';
      if (reason === 'not_connected')
        return '本体に接続していないため、取り消せませんでした。接続が戻ってから、もう一度押してください。';
      break;
    case 'desktop.operation_reconcile':
      if (reason === 'outcome_unknown')
        return '結果を確かめられませんでした。もう一度「結果を確かめる」を押してください（確かめるのは参照だけで、変更は増えません）。';
      if (reason === 'core_rejected')
        return '今は確かめられません。少し待ってから、もう一度「結果を確かめる」を押してください。';
      if (reason === 'not_connected')
        return '本体に接続していないため、結果を確かめられませんでした。接続が戻ってから、もう一度押してください。';
      break;
    case 'desktop.operation_check':
      if (reason === 'core_rejected')
        return '今は確かめられません。少し待ってから、もう一度「状態を確かめる」を押してください。';
      if (reason === 'not_connected')
        return '本体に接続していないため、確かめられませんでした。接続が戻ってから、もう一度押してください。';
      break;
    case 'desktop.operation_retry':
      if (reason === 'outcome_unknown')
        return '再試行が本体に届いたか確かめられませんでした。自動では送り直しません。この操作の状態が更新されるまで、お待ちください。';
      if (reason === 'core_rejected')
        return '再試行できませんでした。状態が変わった可能性があります。表示が更新されるまで、お待ちください。';
      if (reason === 'not_connected')
        return '本体に接続していないため、再試行できませんでした。接続が戻ってから、もう一度押してください。';
      break;
    default:
      break;
  }
  return REJECT_MESSAGES[reason];
}

const warn = (text: string, field = false): Notice => ({
  tone: 'warning',
  text,
  ...(field ? { field: true } : {}),
});

// 発言の応答。送信中を解き、結果を会話に足す（失敗は入力欄の下に出し、入力は残す）。
// household は送った発言を決まった規則で読んだ家計の記録の候補（ADR 0171）。受け付けられた発言の分だけ出し、前の候補と
// 置き換える（拒否なら前の候補のまま）。
export function applyTurnResponse(
  state: WorkViewState,
  response: DesktopIpcResponse,
  household: HouseholdUtteranceReading = { kind: 'none' },
): WorkViewState {
  if (response.outcome === 'rejected')
    return {
      ...state,
      sending: false,
      turnNotice: warn(
        operationFailureText('desktop.turn_submit', response.reason),
      ),
    };
  if (response.channel !== 'desktop.turn_submit')
    return { ...state, sending: false };
  const turn = response.turn;
  const user: Message = {
    id: state.nextId,
    role: 'user',
    text: trimmed(state.draft),
    clarification: false,
  };
  // 区切りの指示の言い回し（start_new_segment。UI-05 の段階 2-ii、ADR 0205）は、答えの代わりに区切りの行を足す。
  // 記録しない会話の間は区切らなかったことを答えにする。
  const segmented =
    turn.session_control === 'start_new_segment' &&
    turn.storage_notice !== 'segment_kept_private';
  const buddy: Message = segmented
    ? {
        id: state.nextId + 1,
        role: 'boundary',
        text: SEGMENT_LABELS.boundary,
        clarification: false,
        mark: 'dot',
      }
    : {
        id: state.nextId + 1,
        role: 'buddy',
        text:
          turn.storage_notice === 'segment_kept_private'
            ? SEGMENT_LABELS.keptPrivate
            : turnText(turn),
        clarification: turn.status === 'clarification',
      };
  return {
    ...state,
    messages: [...state.messages, user, buddy],
    nextId: state.nextId + 2,
    draft: '',
    sending: false,
    // 記録しないと表示していたのに記録された（U477）ときは、その旨を入力欄の下に 1 文で出す。
    turnNotice:
      turn.storage_notice === 'recorded_while_private_shown'
        ? warn(STORAGE_RECORDED_TEXT)
        : null,
    householdCandidate: householdCandidateFrom(household),
  };
}

// 「話を区切る」を送った（UI-05 の段階 2-ii、ADR 0205）。結果を待つ間はボタンを押せなくする。
export function markSegmenting(state: WorkViewState): WorkViewState {
  return { ...state, segmenting: true, turnNotice: null };
}

// 「話を区切る」の応答。受け付けたら会話の履歴に区切りの行を足す。拒否は入力欄の下に出す（入力は残す）。
export function applySegmentResponse(
  state: WorkViewState,
  response: DesktopIpcResponse,
): WorkViewState {
  if (response.outcome === 'rejected')
    return {
      ...state,
      segmenting: false,
      turnNotice: warn(
        operationFailureText('desktop.segment_start', response.reason),
      ),
    };
  if (response.channel !== 'desktop.segment_start')
    return { ...state, segmenting: false };
  return {
    ...applyStorageBoundary(state, {
      text: SEGMENT_LABELS.boundary,
      mark: 'dot',
    }),
    segmenting: false,
  };
}

export function applySegmentFailure(state: WorkViewState): WorkViewState {
  return {
    ...state,
    segmenting: false,
    turnNotice: warn(WORK_IPC_FAILURE_MESSAGE),
  };
}

// 保存モードが変わった区切りの行を会話の履歴に足す（UI-05 の段階 6、ADR 0189）。入力・送信中の状態は変えない。
export function applyStorageBoundary(
  state: WorkViewState,
  boundary: { readonly text: string; readonly mark: 'square' | 'dot' },
): WorkViewState {
  const line: Message = {
    id: state.nextId,
    role: 'boundary',
    text: boundary.text,
    clarification: false,
    mark: boundary.mark,
  };
  return {
    ...state,
    messages: [...state.messages, line],
    nextId: state.nextId + 1,
  };
}

export function applyTurnFailure(state: WorkViewState): WorkViewState {
  return {
    ...state,
    sending: false,
    turnNotice: warn(WORK_IPC_FAILURE_MESSAGE),
  };
}

// 内容の確認を始める（取得を待つ間も、確認の欄を出す）。
export function markPreviewLoading(
  state: WorkViewState,
  ref: string,
  seq: number,
): WorkViewState {
  return {
    ...state,
    previewSeq: Math.max(state.previewSeq, seq),
    preview: { ref, seq, preview: null, approving: false },
    notices: withoutNotice(state.notices, ref),
  };
}

function withoutNotice(
  notices: Readonly<Record<string, Notice>>,
  ref: string,
): Record<string, Notice> {
  const rest = { ...notices };
  delete rest[ref];
  return rest;
}

export function applyPreviewResponse(
  state: WorkViewState,
  ref: string,
  seq: number,
  response: DesktopIpcResponse,
): WorkViewState {
  // 別の操作・後から始めた要求の確認を置き換えない（A → B → A と切り替えて古い A の応答が最後に届いても無視する）。
  if (state.preview?.ref !== ref || state.preview.seq !== seq) return state;
  if (response.outcome === 'rejected')
    return {
      ...state,
      preview: null,
      notices: {
        ...state.notices,
        [ref]: warn(
          operationFailureText('desktop.operation_preview', response.reason),
        ),
      },
    };
  if (response.channel !== 'desktop.operation_preview') return state;
  return {
    ...state,
    preview: { ref, seq, preview: response.preview, approving: false },
  };
}

export function closePreview(state: WorkViewState): WorkViewState {
  return { ...state, preview: null };
}

export function markApproving(state: WorkViewState): WorkViewState {
  return state.preview === null
    ? state
    : { ...state, preview: { ...state.preview, approving: true } };
}

// 承認の応答。受け付けたら確認を閉じる。拒否は確認の欄に残して（状態が変わった・やめたなど）文言を出す。
export function applyApproveResponse(
  state: WorkViewState,
  ref: string,
  seq: number,
  response: DesktopIpcResponse,
): WorkViewState {
  if (state.preview?.ref !== ref || state.preview.seq !== seq) return state;
  if (response.outcome === 'ok')
    return {
      ...state,
      preview: null,
      notices: {
        ...state.notices,
        [ref]: {
          tone: 'success',
          text: '承認を送りました。実行の状況は、この行で確かめられます。',
        },
      },
    };
  const text = operationFailureText(
    'desktop.operation_approve',
    response.reason,
  );
  // 内容・状態が変わった・結果が分からない・参照がなくなった: 確認を閉じ、行のすぐ下に出す。
  // 「やめる」と接続の失敗は確認を残し、その場でやり直せるようにする。
  const keep =
    response.reason === 'confirmation_declined' ||
    response.reason === 'not_connected' ||
    response.reason === 'confirmation_pending' ||
    response.reason === 'screen_operation_required';
  return {
    ...state,
    preview: keep ? { ...state.preview, approving: false } : null,
    notices: { ...state.notices, [ref]: warn(text) },
  };
}

export function applyApproveFailure(
  state: WorkViewState,
  ref: string,
  seq: number,
): WorkViewState {
  if (state.preview?.ref !== ref || state.preview.seq !== seq) return state;
  return {
    ...state,
    preview: { ...state.preview, approving: false },
    notices: { ...state.notices, [ref]: warn(WORK_IPC_FAILURE_MESSAGE) },
  };
}

export function markBusy(state: WorkViewState, ref: string): WorkViewState {
  return {
    ...state,
    busy: [...state.busy.filter((item) => item !== ref), ref],
    notices: withoutNotice(state.notices, ref),
  };
}

export function applyCommandResponse(
  state: WorkViewState,
  ref: string,
  channel: Channel,
  response: DesktopIpcResponse,
): WorkViewState {
  const busy = state.busy.filter((item) => item !== ref);
  if (response.outcome === 'rejected')
    return {
      ...state,
      busy,
      notices: {
        ...state.notices,
        [ref]: warn(operationFailureText(channel, response.reason)),
      },
    };
  if (response.channel === 'desktop.operation_check')
    return {
      ...state,
      busy,
      notices: {
        ...state.notices,
        [ref]: {
          tone: 'success',
          text:
            response.resolved === 'state_changed'
              ? '今の状態を読み取りました。状態が変わっています。この行の表示を確かめてください。'
              : '今の状態を読み取りました。状態は変わっていません。もう一度操作できます。',
        },
      },
    };
  return {
    ...state,
    busy,
    notices: {
      ...state.notices,
      [ref]: {
        tone: 'success',
        text:
          channel === 'desktop.operation_reconcile'
            ? '結果の確認を頼みました。結果が分かると、この行の状態が変わります。'
            : channel === 'desktop.operation_retry'
              ? '再試行を依頼しました。結果が分かると、この行の状態が変わります。'
              : '取消を依頼しました。結果が分かると、この行の状態が変わります。',
      },
    },
  };
}

export function applyCommandFailure(
  state: WorkViewState,
  ref: string,
): WorkViewState {
  return {
    ...state,
    busy: state.busy.filter((item) => item !== ref),
    notices: { ...state.notices, [ref]: warn(WORK_IPC_FAILURE_MESSAGE) },
  };
}

// 操作の一覧が変わったとき、なくなった操作の文言・確認を捨てる。確認は、その操作が承認待ちのままのときだけ残す。
export function syncOperations(
  state: WorkViewState,
  operations: readonly DesktopOperationEntry[],
): WorkViewState {
  const refs = new Set(operations.map((entry) => entry.ref));
  const keptNotices = Object.entries(state.notices).filter(([ref]) =>
    refs.has(ref),
  );
  const previewEntry =
    state.preview === null
      ? undefined
      : operations.find((entry) => entry.ref === state.preview?.ref);
  const previewAlive =
    previewEntry !== undefined &&
    previewEntry.state === 'awaiting_approval' &&
    !previewEntry.delivery_unknown;
  const preview = previewAlive || state.preview === null ? state.preview : null;
  if (
    keptNotices.length === Object.keys(state.notices).length &&
    preview === state.preview
  )
    return state;
  return { ...state, notices: Object.fromEntries(keptNotices), preview };
}

// --- 送る要求 ---

export interface WorkActions {
  readonly submit: () => void;
  readonly setDraft: (draft: string) => void;
  readonly preview: (ref: string) => void;
  readonly closePreview: () => void;
  readonly approve: () => void;
  readonly cancel: (ref: string) => void;
  readonly reconcile: (ref: string) => void;
  readonly retry: (ref: string) => void;
  readonly check: (ref: string) => void;
  // 家計の記録の候補をしまう（閉じた・家計簿の入力欄で開いた。ADR 0171）。
  readonly dismissHouseholdCandidate: () => void;
  // 流れの新しい区切りを始める「話を区切る」（UI-05 の段階 2-ii、ADR 0205）。
  readonly startSegment: () => void;
  // 保存モードが変わった区切りの行を足す（UI-05 の段階 6、ADR 0189）。
  readonly markBoundary: (boundary: {
    readonly text: string;
    readonly mark: 'square' | 'dot';
  }) => void;
}

export interface WorkSink {
  readonly state: () => WorkViewState;
  readonly send: (
    built: DesktopIpcRequest,
    onResponse: (
      state: WorkViewState,
      response: DesktopIpcResponse,
    ) => WorkViewState,
    onFailure: (state: WorkViewState) => WorkViewState,
    before: (state: WorkViewState) => WorkViewState,
  ) => void;
  readonly update: (change: (state: WorkViewState) => WorkViewState) => void;
  // 今日の日付（YYYY-MM-DD）。家計の記録の候補の「今日」「昨日」を数える。省略は端末の時計。
  readonly today?: () => string;
}

export function workActions(sink: WorkSink): WorkActions {
  return {
    submit: () => {
      const current = sink.state();
      // 区切りの結果を待つ間は送らない（どちらの区切りに入るかを本人の操作の順のままにする）。
      if (current.sending || current.segmenting) return;
      const problem = turnProblem(current);
      if (problem !== null) {
        sink.update((state) => ({
          ...state,
          turnNotice: warn(problem, true),
        }));
        return;
      }
      const text = trimmed(current.draft);
      // 送る発言を決まった規則で読む（LLM は使わない。記録は作らない）。受け付けられたら候補を出す。
      const household = readHouseholdUtterance(
        text,
        sink.today?.() ?? localDateText(new Date()),
      );
      sink.send(
        request('desktop.turn_submit', { text }),
        (state, response) => applyTurnResponse(state, response, household),
        applyTurnFailure,
        markTurnSending,
      );
    },
    setDraft: (draft) => sink.update((state) => setDraft(state, draft)),
    preview: (ref) => {
      const current = sink.state();
      if (current.preview?.approving === true) return;
      const seq = current.previewSeq + 1;
      sink.send(
        request('desktop.operation_preview', { ref }),
        (state, response) => applyPreviewResponse(state, ref, seq, response),
        (state) =>
          applyPreviewResponse(state, ref, seq, {
            request_id: null,
            channel: null,
            outcome: 'rejected',
            reason: 'core_rejected',
          }),
        (state) => markPreviewLoading(state, ref, seq),
      );
    },
    closePreview: () => {
      if (sink.state().preview?.approving === true) return;
      sink.update(closePreview);
    },
    approve: () => {
      const current = sink.state();
      const preview = current.preview;
      if (preview === null || preview.preview === null || preview.approving)
        return;
      const ref = preview.ref;
      const seq = preview.seq;
      sink.send(
        request('desktop.operation_approve', {
          ref: preview.preview.preview_ref,
        }),
        (state, response) => applyApproveResponse(state, ref, seq, response),
        (state) => applyApproveFailure(state, ref, seq),
        markApproving,
      );
    },
    cancel: (ref) => command(sink, 'desktop.operation_cancel', ref),
    reconcile: (ref) => command(sink, 'desktop.operation_reconcile', ref),
    retry: (ref) => command(sink, 'desktop.operation_retry', ref),
    check: (ref) => command(sink, 'desktop.operation_check', ref),
    dismissHouseholdCandidate: () =>
      sink.update((state) =>
        state.householdCandidate === null
          ? state
          : { ...state, householdCandidate: null },
      ),
    startSegment: () => {
      const current = sink.state();
      if (current.segmenting || current.sending) return;
      sink.send(
        request('desktop.segment_start', null),
        applySegmentResponse,
        applySegmentFailure,
        markSegmenting,
      );
    },
    markBoundary: (boundary) =>
      sink.update((state) => applyStorageBoundary(state, boundary)),
  };
}

function command(
  sink: WorkSink,
  channel:
    | 'desktop.operation_cancel'
    | 'desktop.operation_reconcile'
    | 'desktop.operation_retry'
    | 'desktop.operation_check',
  ref: string,
): void {
  if (sink.state().busy.includes(ref)) return;
  sink.send(
    request(channel, { ref }),
    (state, response) => applyCommandResponse(state, ref, channel, response),
    (state) => applyCommandFailure(state, ref),
    (state) => markBusy(state, ref),
  );
}

// --- 状態の持ち主（React に依存しない。フックはこれを購読するだけ） ---

export interface WorkApi {
  invoke(request: DesktopIpcRequest): Promise<DesktopIpcResponse>;
}

// 表示の権限の世代を持ち、世代をまたいだ応答（ロック・切断・接続待ちの前に送った要求の遅い応答）は反映しない。
export class WorkStore {
  readonly #api: WorkApi;
  readonly #listeners = new Set<() => void>();
  #state: WorkViewState = INITIAL_WORK_STATE;
  #epoch = 0;
  readonly actions: WorkActions;

  constructor(api: WorkApi, today?: () => string) {
    this.#api = api;
    this.actions = workActions({
      ...(today === undefined ? {} : { today }),
      state: () => this.#state,
      update: (change) => this.#set(change(this.#state)),
      send: (built, onResponse, onFailure, before) => {
        const epoch = this.#epoch;
        this.#set(before(this.#state));
        const apply = (change: (prev: WorkViewState) => WorkViewState) => {
          if (epoch !== this.#epoch) return;
          this.#set(change(this.#state));
        };
        this.#api.invoke(built).then(
          (response) => apply((prev) => onResponse(prev, response)),
          () => apply(onFailure),
        );
      },
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly snapshot = (): WorkViewState => this.#state;

  #set(next: WorkViewState): void {
    if (next === this.#state) return;
    this.#state = next;
    for (const listener of this.#listeners) listener();
  }

  // 出せなくなった（ロック・切断・接続待ち）: 世代を進めて内容を捨てる。
  hide(): void {
    this.#epoch += 1;
    this.#set(forgetWork());
  }

  sync(operations: readonly DesktopOperationEntry[]): void {
    this.#set(syncOperations(this.#state, operations));
  }
}
