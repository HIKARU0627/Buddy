// 会話のページ（B04-05、設計 01 承認画面の必須内容・いつも見える状態、08 §3、ADR 0024・0031・0213 の 2 段目）。
// 会話が主役: 上から「会話」（履歴と入力欄）→「確認待ち」（確認が必要な操作。あるときだけ）→「操作の履歴」（処理中と
// 終わった操作。件数だけを見せて畳む）。
// - 入力欄の下の 1 行に、保存モードのメニュー（ADR 0189・0213 の決定 4）・「…」のメニュー（話を区切る。ADR 0205）・
//   「送る」（primary）を置く。入力の例と送り方はプレースホルダーに入れる。記録しない会話の間は、入力欄の上の端の札と
//   枠の色で示す（島の札と合わせて 2 つ）。保存モードの切り替えは本人がメニューで選んだときだけ送る（受け付けの規則は main）。
// - 「内容を確認」は押した行の中に変更の確認を開く（一覧の上の離れた欄に出さない）。確認の中身（対象・変更の前後・影響）は
//   省略しない。承認・取消・再試行は、ボタンを押すと main が OS の確認ダイアログを 1 回だけ出す（本人の判断 2026-10-22 D2
//   と、取消・再試行への適用）。結果が分からない操作には「結果を確かめる」か「状態を確かめる」だけを出し、再送のボタンは
//   出さない（自動でも送り直さない）。取り消すは行の「…」のメニューに置く。
// - 1 画面に primary は 1 つ: 確認を開いている間は「承認する」、それ以外は「送る」。
// - 行の見出しは操作の内容（用事の題名・メールの件名）で、操作の種類は補足。ボタンの読み上げの名前に対象を含める。
//   確認を開いたら確認の見出しへフォーカスを移し、閉じたら元の行の「内容を確認」（なければ確認待ちの見出し）へ戻す。
// - 保存モードが変わったら会話の履歴に区切りの行（記号と文言）を足す（発言ではないので読み上げの最新の回答に数えない）。
// 状態と操作は引数で受け取り、限定 API を直接呼ばない。画面に来るのは main の参照と表示用の値だけ。
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import {
  Button,
  Disclosure,
  FieldError,
  Label,
  TextArea,
  TextField,
  Tooltip,
} from '@heroui/react';
import type {
  DesktopOperationEntry,
  DesktopOperationPreview,
  StorageMode,
} from '@buddy/contracts';
import type { HouseholdUtteranceDraft } from '@buddy/domain';
import { InlineNotice } from '../../components/InlineNotice.js';
import { MoreText } from '../../components/MoreText.js';
import { TalkIcon } from '../../components/NavIcons.js';
import { ROW_MENU_LABELS, RowMenu } from '../../components/RowMenu.js';
import type { RowMenuItem } from '../../components/RowMenu.js';
import { Section } from '../../components/Section.js';
import { ATTENTION_HEADING_ID } from '../../components/StatusBand.js';
import {
  PRIVATE_INPUT_FRAME_CLASS,
  PrivateInputMark,
  StorageModeMenu,
} from '../../components/StorageMode.js';
import type { StorageModeControlView } from '../../state/storage-mode-state.js';
import { StatusText } from '../../components/StatusText.js';
import { SEGMENT_LABELS } from '../../labels.js';
import {
  OPERATION_KIND_LABELS,
  SERVICE_LABELS,
  changeRows,
  entryActions,
  groupOperations,
  impactLines,
  operationNote,
  operationStatus,
  rowSubtitle,
  rowTitle,
} from '../../state/work-state.js';
import type {
  Notice,
  WorkActions,
  WorkViewState,
} from '../../state/work-state.js';
import {
  HOUSEHOLD_CANDIDATE_LABELS,
  HOUSEHOLD_UNREADABLE_TEXT,
  householdCandidateNote,
  householdCandidateText,
} from '../../state/household-candidate.js';
import { FRAME_CLASS } from '../../shapes.js';

export const WORK_LABELS = {
  conversation: '会話',
  inputLabel: '話しかける',
  // プレースホルダー（入力の例と送り方。ADR 0213 の 2 段目で欄の下の説明から移した）。
  inputHint: '例: 今日の予定を見せて（⌘ か Ctrl ＋ Enter でも送れます）',
  // 入力欄の下の「…」のメニューの名前と、「話を区切る」の補足。
  conversationMenu: '会話のほかの操作',
  segmentHint: 'ここから新しい話として扱います。',
  send: '送る',
  sending: '送っています…',
  // 会話がないときの短い題（記号と並べる。理由の文は書かない。ADR 0215）。
  empty: 'まだ会話はありません',
  you: 'あなた',
  buddy: 'Buddy',
  clarification: '聞き返し',
  preview: '変更の確認',
  previewIntro:
    '次の変更を承認するか決めてください。承認するまで、何も実行しません。',
  previewLoading: '内容を確かめています…',
  kind: '操作の種類',
  account: 'アカウント',
  draftAccount: '下書きの保存先',
  target: '対象のメール',
  draftTarget: '返信元のメール',
  targetList: '登録先の一覧',
  subject: '件名',
  sender: '差出人',
  receivedAt: '受信日時',
  changes: '変更の前後',
  creates: '新しく作成する内容',
  body: '本文',
  impact: '影響',
  approve: '承認する',
  approveNote:
    '「承認する」を押すと、確認のダイアログが開きます。そこで「承認する」を選ぶと、本体へ送ります。',
  approving: '確認のダイアログで、承認するか選んでください…',
  notApprovable:
    '口座か対象のメールを確認できないため、承認できません。接続を確かめて、少し待ってから、もう一度「内容を確認」を押してください。',
  close: '閉じる',
  attention: '確認待ち',
  history: '操作の履歴',
  running: '処理中',
  finished: '終わった操作',
  openPreview: '内容を確認',
  cancel: '取り消す',
  reconcile: '結果を確かめる',
  retry: '再試行',
  check: '状態を確かめる',
  busy: '送っています…',
  headColumn: '項目',
  contentColumn: '内容',
  beforeColumn: '変更前',
  afterColumn: '変更後',
  // 発言できない間の入力欄のプレースホルダー（短い語。理由は状態帯と停止の帯が示す。ADR 0215）。
  stoppedHint: '停止中',
  disconnectedHint: '本体待ち',
} as const;

// 入力欄の状態（ADR 0215）。発言できない間も欄は置き、押せない形（グレー）で出す。
export type ComposerState = 'ready' | 'stopped' | 'disconnected';

// 確認を開いたときにフォーカスを移す見出しと、操作の履歴の見出し。
export const PREVIEW_HEADING_ID = 'preview-heading';
export const HISTORY_HEADING_ID = 'operation-history-heading';

// 確認待ちの欄の見出し（「確認待ち（3 件）」）。
export function attentionTitle(count: number): string {
  return count === 0
    ? WORK_LABELS.attention
    : `${WORK_LABELS.attention}（${count}\u00a0件）`;
}

// 操作の履歴の件数（「処理中 1 件・終わった 2 件」）。
export function historyCountText(running: number, finished: number): string {
  const parts = [
    ...(running === 0 ? [] : [`${WORK_LABELS.running} ${running}\u00a0件`]),
    ...(finished === 0 ? [] : [`終わった ${finished}\u00a0件`]),
  ];
  return parts.join('・');
}

export function hiddenFinishedNote(count: number): string {
  return `ほか${count}\u00a0件の終わった操作は、ここには出していません。`;
}

// ボタンの読み上げの名前（見える文字に対象を足す。「内容を確認（牛乳を買う）」）。
export function actionLabel(verb: string, entry: DesktopOperationEntry) {
  return `${verb}（${rowTitle(entry)}）`;
}

// 家計簿の入力欄を開く口（ADR 0171・0174）。App が家計簿の欄の状態から渡す。
export interface HouseholdCandidateLink {
  // 今、家計簿の入力欄を開けるか。
  readonly canOpen: boolean;
  readonly open: (draft: HouseholdUtteranceDraft) => void;
}

// 会話の一言から読んだ家計の記録の候補（支出か収入。ADR 0171・0174）。記録ではなく、「家計簿の入力欄で開く」で手入力の欄に値を入れるだけ。
// 読めなかったときは、理由と家計簿の欄から入れることを書く。
function HouseholdCandidateCard({
  state,
  actions,
  link,
}: {
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  readonly link: HouseholdCandidateLink | null;
}) {
  const candidate = state.householdCandidate;
  if (candidate === null || link === null) return null;
  return (
    <div
      role="group"
      aria-label={HOUSEHOLD_CANDIDATE_LABELS.title}
      className={`flex max-w-prose flex-col gap-2 p-3 text-sm ${FRAME_CLASS}`}
    >
      <span className="text-xs text-muted">
        {HOUSEHOLD_CANDIDATE_LABELS.title}
      </span>
      {candidate.kind === 'draft' ? (
        <>
          <span className="tabular-nums">
            {householdCandidateText(candidate.draft)}
          </span>
          <p className="text-xs text-muted">
            {link.canOpen
              ? householdCandidateNote(candidate.draft)
              : HOUSEHOLD_CANDIDATE_LABELS.cannotOpen}
          </p>
        </>
      ) : (
        <p className="text-xs text-muted">
          {HOUSEHOLD_UNREADABLE_TEXT[candidate.reason]}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          onPress={actions.dismissHouseholdCandidate}
        >
          {HOUSEHOLD_CANDIDATE_LABELS.dismiss}
        </Button>
        {candidate.kind === 'draft' ? (
          <Button
            size="sm"
            variant="secondary"
            isDisabled={!link.canOpen}
            onPress={() => link.open(candidate.draft)}
          >
            {HOUSEHOLD_CANDIDATE_LABELS.open}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

// 会話の欄の「…」のメニューの項目（ADR 0205・0213 の 2 段目）。記録しない会話の間は「話を区切る」を押せず、理由を補足に出す。
function conversationMenuItems(
  segment: 'available' | 'private' | null,
): RowMenuItem[] {
  if (segment === null) return [];
  return [
    {
      id: 'segment',
      label: SEGMENT_LABELS.button,
      disabled: segment === 'private',
      description:
        segment === 'private'
          ? SEGMENT_LABELS.keptPrivate
          : WORK_LABELS.segmentHint,
    },
  ];
}

// 入力欄の保存モード（ADR 0189・0213 の決定 4）。今の値は中枢の値で、切り替えは本人がメニューで選んだときだけ送る。
export interface WorkStorage {
  readonly view: StorageModeControlView;
  // 切り替えの拒否の文言（なければ null）。
  readonly message: string | null;
  readonly onChange: (mode: StorageMode) => void;
}

function storageIsPrivate(storage: WorkStorage | null): boolean {
  return (
    storage !== null &&
    storage.view.kind === 'shown' &&
    storage.view.options.some(
      (option) => option.selected && option.mode === 'private',
    )
  );
}

function Conversation({
  state,
  actions,
  composer,
  previewOpen,
  household,
  storage,
  segment,
}: {
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  readonly composer: ComposerState;
  readonly previewOpen: boolean;
  readonly household: HouseholdCandidateLink | null;
  // 入力欄の横の保存モードのメニュー（ADR 0189・0213。出さないときは null）。
  readonly storage: WorkStorage | null;
  // 「話を区切る」（ADR 0205）。available は押せる、private は記録しない会話の間で押せない、null は出さない。
  readonly segment: 'available' | 'private' | null;
}) {
  const latest = [...state.messages]
    .reverse()
    .find((message) => message.role === 'buddy');
  const notice = state.turnNotice;
  const privateOn = storageIsPrivate(storage);
  const menuItems = conversationMenuItems(segment);
  const canSend = composer === 'ready';
  const busy = state.sending || state.segmenting;
  return (
    <Section id="conversation-heading" title={WORK_LABELS.conversation}>
      {state.messages.length === 0 ? (
        <p
          data-empty="conversation"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <span aria-hidden="true" className="inline-flex">
            <TalkIcon />
          </span>
          <span>{WORK_LABELS.empty}</span>
        </p>
      ) : (
        <ol
          aria-label="会話の履歴"
          className="flex flex-col gap-4 text-sm leading-6"
        >
          {state.messages.map((message) =>
            message.role === 'boundary' ? (
              <li
                key={message.id}
                data-boundary={message.mark ?? 'dot'}
                className="flex items-center gap-3 text-xs text-muted"
              >
                <span aria-hidden="true" className="h-px flex-1 bg-separator" />
                <StatusText
                  line={{
                    tone: 'neutral',
                    mark: message.mark ?? 'dot',
                    text: message.text,
                  }}
                  className="text-foreground"
                />
                <span aria-hidden="true" className="h-px flex-1 bg-separator" />
              </li>
            ) : (
              <li
                key={message.id}
                data-role={message.role}
                className={`flex flex-col gap-0.5 ${message.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <span className="text-xs text-muted">
                  {message.role === 'user'
                    ? WORK_LABELS.you
                    : message.clarification
                      ? `${WORK_LABELS.buddy}（${WORK_LABELS.clarification}）`
                      : WORK_LABELS.buddy}
                </span>
                <span
                  className={`max-w-prose whitespace-pre-wrap break-words ${
                    message.role === 'user'
                      ? 'rounded-box bg-default px-3 py-1.5'
                      : ''
                  }`}
                >
                  {message.text}
                </span>
              </li>
            ),
          )}
        </ol>
      )}
      <HouseholdCandidateCard
        state={state}
        actions={actions}
        link={household}
      />
      {/* 新しい回答・聞き返しを、最新の追加分だけ控えめに読み上げる（履歴全体は読み上げない）。 */}
      <p role="status" aria-live="polite" className="sr-only">
        {latest === undefined ? '' : latest.text}
      </p>
      {/* 入力欄はいつも置く。発言できない間（停止中・本体に接続していない）は押せない形にし、理由は短い語の
          プレースホルダーと、状態帯（「声と入力」「本体」）・停止の帯が示す（ADR 0215）。 */}
      <form
        className="flex flex-col gap-2"
        data-composer={privateOn ? 'private' : 'normal'}
        data-composer-state={composer}
        onSubmit={(event) => {
          event.preventDefault();
          if (canSend) actions.submit();
        }}
      >
        <TextField
          value={state.draft}
          onChange={actions.setDraft}
          isInvalid={canSend && notice?.field === true}
          isDisabled={!canSend || state.sending}
          className="flex flex-col gap-1.5"
        >
          {/* 入力欄の名前は読み上げにだけ出し、例と送り方はプレースホルダーに入れる（ADR 0213 の 2 段目）。記録しない
                会話の間は、入力欄の上の端に札を出し、枠の色を変える（色だけに頼らない）。 */}
          <Label className="sr-only">{WORK_LABELS.inputLabel}</Label>
          {privateOn ? <PrivateInputMark /> : null}
          <TextArea
            variant="primary"
            rows={2}
            placeholder={
              composer === 'stopped'
                ? WORK_LABELS.stoppedHint
                : composer === 'disconnected'
                  ? WORK_LABELS.disconnectedHint
                  : WORK_LABELS.inputHint
            }
            aria-keyshortcuts="Control+Enter Meta+Enter"
            {...(privateOn ? { className: PRIVATE_INPUT_FRAME_CLASS } : {})}
            onKeyDown={(event) => {
              if (
                canSend &&
                event.key === 'Enter' &&
                (event.ctrlKey || event.metaKey) &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                actions.submit();
              }
            }}
          />
          {/* 入力の問題（空・長すぎ）だけ欄の下に出す。通信の失敗は入力の誤りではないので、別の通知にする。 */}
          <FieldError>{notice?.field === true ? notice.text : null}</FieldError>
        </TextField>
        <div className="flex flex-wrap items-center gap-2">
          {storage === null ? null : (
            <StorageModeMenu
              view={storage.view}
              onChange={storage.onChange}
              isDisabled={state.sending || composer === 'disconnected'}
            />
          )}
          <RowMenu
            label={WORK_LABELS.conversationMenu}
            items={menuItems}
            isDisabled={busy || composer === 'disconnected'}
            placement="top start"
            onAction={(id) => {
              if (id === 'segment' && segment === 'available')
                actions.startSegment();
            }}
          />
          {state.segmenting ? (
            <span role="status" className="text-xs text-muted">
              {SEGMENT_LABELS.pending}
            </span>
          ) : null}
          <Button
            type="submit"
            className="ml-auto"
            variant={previewOpen ? 'secondary' : 'primary'}
            isDisabled={!canSend || busy}
          >
            {state.sending ? WORK_LABELS.sending : WORK_LABELS.send}
          </Button>
        </div>
        {storage === null || storage.message === null ? null : (
          <InlineNotice tone="warning" text={storage.message} />
        )}
        {notice !== null && notice.field !== true ? (
          <InlineNotice tone={notice.tone} text={notice.text} />
        ) : null}
        {state.sending ? (
          <p role="status" className="text-sm text-muted">
            {WORK_LABELS.sending}
          </p>
        ) : null}
      </form>
    </Section>
  );
}

const CREATE_KINDS: ReadonlySet<string> = new Set([
  'mail.draft.create',
  'task.create',
]);

function TargetRows({
  preview,
}: {
  readonly preview: DesktopOperationPreview;
}) {
  const draft = preview.operation_kind === 'mail.draft.create';
  const mail = preview.target_detail;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm leading-6">
      <dt className="text-muted">{WORK_LABELS.kind}</dt>
      <dd className="min-w-0 break-words font-semibold">
        {OPERATION_KIND_LABELS[preview.operation_kind] ??
          preview.operation_kind}
      </dd>
      <dt className="text-muted">
        {draft ? WORK_LABELS.draftAccount : WORK_LABELS.account}
      </dt>
      <dd className="min-w-0 break-words">
        {preview.account_label === null
          ? (SERVICE_LABELS[preview.service] ?? preview.service)
          : `${preview.account_label}（${SERVICE_LABELS[preview.service] ?? preview.service}）`}
      </dd>
      {mail === null ? (
        preview.target === null ? null : (
          <>
            <dt className="text-muted">
              {preview.operation_kind === 'task.create'
                ? WORK_LABELS.targetList
                : WORK_LABELS.target}
            </dt>
            <dd className="min-w-0 break-words font-mono">{preview.target}</dd>
          </>
        )
      ) : (
        <>
          <dt className="text-muted">
            {draft ? WORK_LABELS.draftTarget : WORK_LABELS.target}
          </dt>
          <dd className="min-w-0 break-words">
            <span className="font-semibold">
              {mail.subject ?? '（件名を読めていません）'}
            </span>
          </dd>
          <dt className="text-muted">{WORK_LABELS.sender}</dt>
          <dd className="min-w-0 break-words">
            {mail.sender ?? '（読めていません）'}
          </dd>
          <dt className="text-muted">{WORK_LABELS.receivedAt}</dt>
          <dd className="min-w-0 break-words tabular-nums">
            {mail.received_at ?? '（読めていません）'}
          </dd>
        </>
      )}
    </dl>
  );
}

function ChangeTable({
  preview,
}: {
  readonly preview: DesktopOperationPreview;
}) {
  const create = CREATE_KINDS.has(preview.operation_kind);
  const rows = changeRows(preview);
  const short = rows.filter((row) => !row.long);
  const long = rows.filter((row) => row.long);
  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-sm font-semibold">
        {create ? WORK_LABELS.creates : WORK_LABELS.changes}
      </h4>
      {short.length === 0 ? null : (
        <table className="w-full table-fixed border-collapse text-left text-sm leading-6">
          <caption className="sr-only">
            {create ? WORK_LABELS.creates : WORK_LABELS.changes}
          </caption>
          <thead>
            <tr className="border-b border-separator text-xs text-muted">
              <th scope="col" className="w-1/4 py-1 pr-2 font-normal">
                {WORK_LABELS.headColumn}
              </th>
              {create ? (
                <th scope="col" className="py-1 font-normal">
                  {WORK_LABELS.contentColumn}
                </th>
              ) : (
                <>
                  <th scope="col" className="w-[37%] py-1 pr-2 font-normal">
                    {WORK_LABELS.beforeColumn}
                  </th>
                  <th scope="col" className="py-1 font-normal">
                    {WORK_LABELS.afterColumn}
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {short.map((row) => (
              <tr key={row.field} className="align-top">
                <th scope="row" className="py-1.5 pr-2 font-normal text-muted">
                  {row.name}
                </th>
                {create ? null : (
                  <td className="break-words py-1.5 pr-2 text-muted">
                    {row.before}
                  </td>
                )}
                <td
                  className={`break-words py-1.5 ${create ? '' : 'font-semibold'}`}
                >
                  {row.after}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {/* 本文は全幅の独立した欄に、通常の太さで出す（表の右の細い列に押し込まない）。 */}
      {long.map((row) => (
        <div key={row.field} className="flex flex-col gap-1">
          <h5 className="text-sm text-muted">{row.name}</h5>
          <p
            className={`max-w-prose whitespace-pre-wrap break-words px-3 py-2 text-sm leading-6 ${FRAME_CLASS}`}
          >
            {row.after}
          </p>
        </div>
      ))}
    </div>
  );
}

// 変更の確認（設計 01 承認画面の必須内容）。押した行の中に開く（ADR 0213 の 2 段目。一覧の上の離れた欄に出さない）。
// 対象・変更の前後・影響は省略しない。「承認する」は押すと main が OS の確認ダイアログを 1 回だけ出す。その説明は
// ボタンの説明（読み上げの aria-describedby とツールチップ）に入れる。
function PreviewBody({
  state,
  actions,
  entry,
}: {
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  readonly entry: DesktopOperationEntry;
}) {
  const open = state.preview;
  if (open === null || open.ref !== entry.ref) return null;
  const preview = open.preview;
  const notice = state.notices[open.ref];
  const noteId = `approve-note-${entry.ref}`;
  return (
    <div
      role="group"
      aria-labelledby={PREVIEW_HEADING_ID}
      data-preview={entry.ref}
      className={`mt-1 flex flex-col gap-4 bg-background p-4 ${FRAME_CLASS}`}
    >
      <h3
        id={PREVIEW_HEADING_ID}
        tabIndex={-1}
        className="rounded-part text-sm font-semibold"
      >
        {WORK_LABELS.preview}
      </h3>
      {preview === null ? (
        <p role="status" className="text-sm text-muted">
          {WORK_LABELS.previewLoading}
        </p>
      ) : (
        <>
          <p className="max-w-prose text-sm leading-6">
            {WORK_LABELS.previewIntro}
          </p>
          <TargetRows preview={preview} />
          <ChangeTable preview={preview} />
          <div className="flex flex-col gap-1">
            <h4 className="text-sm font-semibold">{WORK_LABELS.impact}</h4>
            <ul className="flex max-w-prose list-disc flex-col gap-1 pl-5 text-sm leading-6">
              {impactLines(preview.operation_kind).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2">
            {preview.approvable ? null : (
              <InlineNotice tone="warning" text={WORK_LABELS.notApprovable} />
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {open.approving ? null : (
                <Button
                  variant={preview.approvable ? 'ghost' : 'secondary'}
                  onPress={actions.closePreview}
                >
                  {WORK_LABELS.close}
                </Button>
              )}
              {preview.approvable ? (
                <Tooltip delay={400} closeDelay={0}>
                  <Button
                    variant="primary"
                    onPress={actions.approve}
                    isDisabled={open.approving}
                    aria-describedby={noteId}
                  >
                    {WORK_LABELS.approve}
                  </Button>
                  <Tooltip.Content placement="top">
                    <span className="block max-w-64 text-xs leading-5">
                      {WORK_LABELS.approveNote}
                    </span>
                  </Tooltip.Content>
                </Tooltip>
              ) : null}
            </div>
            {preview.approvable ? (
              <p id={noteId} className="sr-only">
                {WORK_LABELS.approveNote}
              </p>
            ) : null}
            {preview.approvable && open.approving ? (
              <p role="status" className="text-sm text-muted">
                {WORK_LABELS.approving}
              </p>
            ) : null}
          </div>
        </>
      )}
      {notice === undefined ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </div>
  );
}

// 行の補足を「要点」と「詳しく」に分ける（ADR 0213 の 2 段目。H6）。送り直さないことは要点に残し、ボタンが何をするかの
// 説明は「詳しく」に入れる。承認待ちの行は「内容を確認」がそのまま次の操作なので、補足を出さない（期限切れ・取り消し後の
// 承認し直しだけ出す）。
export function operationNoteParts(
  entry: DesktopOperationEntry,
): { readonly lead: string; readonly detail: string | null } | null {
  if (entry.delivery_unknown)
    return {
      lead: '依頼が本体に届いたか分かりません。自動では送り直しません。',
      detail:
        '「状態を確かめる」を押すと、本体の今の状態を読み取って確かめます（依頼を送り直すことはありません）。',
    };
  if (entry.state === 'unknown_held')
    return {
      lead: '実行されたかどうか分かりません。自動では送り直しません。',
      detail:
        '「結果を確かめる」を押すと、実行先の状態を確認します。変更は加えません。',
    };
  if (
    entry.state === 'awaiting_approval' &&
    entry.approval_state !== 'expired' &&
    entry.approval_state !== 'revoked'
  )
    return null;
  const note = operationNote(entry);
  return note === null ? null : { lead: note, detail: null };
}

function OperationRow({
  entry,
  state,
  actions,
  stopped,
}: {
  readonly entry: DesktopOperationEntry;
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  // この端末の入出力が止まっている（承認の準備・再試行を出さない。取消と照合は止まっていても使える）。
  readonly stopped: boolean;
}) {
  const available = entryActions(entry);
  const note = operationNoteParts(entry);
  const subtitle = rowSubtitle(entry);
  const previewing = state.preview?.ref === entry.ref;
  // 確認を開いている操作の文言は、確認の中に出す（行と二重に出さない）。
  const notice: Notice | undefined = previewing
    ? undefined
    : state.notices[entry.ref];
  const busy = state.busy.includes(entry.ref);
  const showPreview = !stopped && available.preview && !previewing;
  const showReconcile = available.reconcile;
  const showRetry = !stopped && available.retry;
  const showCheck = available.check;
  // 使う回数の少ない操作（取り消す）は「…」のメニューへ（ADR 0213 の 2 段目）。押すと main が OS の確認ダイアログを出す。
  const menu: RowMenuItem[] = available.cancel
    ? [{ id: 'cancel', label: WORK_LABELS.cancel }]
    : [];
  return (
    <li
      data-operation-row=""
      className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="break-words text-sm font-semibold">
            {rowTitle(entry)}
          </span>
          {subtitle === null ? null : (
            <span className="break-words text-xs text-muted">{subtitle}</span>
          )}
          <StatusText className="text-sm" line={operationStatus(entry)} />
        </div>
        {showPreview ||
        showReconcile ||
        showRetry ||
        showCheck ||
        menu.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {showPreview ? (
              <Button
                id={`preview-button-${entry.ref}`}
                variant="secondary"
                size="sm"
                aria-label={actionLabel(WORK_LABELS.openPreview, entry)}
                onPress={() => actions.preview(entry.ref)}
              >
                {WORK_LABELS.openPreview}
              </Button>
            ) : null}
            {showCheck ? (
              <Button
                variant="secondary"
                size="sm"
                isDisabled={busy}
                aria-label={actionLabel(WORK_LABELS.check, entry)}
                onPress={() => actions.check(entry.ref)}
              >
                {busy ? WORK_LABELS.busy : WORK_LABELS.check}
              </Button>
            ) : null}
            {showReconcile ? (
              <Button
                variant="secondary"
                size="sm"
                isDisabled={busy}
                aria-label={actionLabel(WORK_LABELS.reconcile, entry)}
                onPress={() => actions.reconcile(entry.ref)}
              >
                {busy ? WORK_LABELS.busy : WORK_LABELS.reconcile}
              </Button>
            ) : null}
            {showRetry ? (
              <Button
                variant="secondary"
                size="sm"
                isDisabled={busy}
                aria-label={actionLabel(WORK_LABELS.retry, entry)}
                onPress={() => actions.retry(entry.ref)}
              >
                {busy ? WORK_LABELS.busy : WORK_LABELS.retry}
              </Button>
            ) : null}
            <RowMenu
              label={ROW_MENU_LABELS.moreOf(rowTitle(entry))}
              items={menu}
              isDisabled={busy}
              onAction={(id) => {
                if (id === 'cancel') actions.cancel(entry.ref);
              }}
            />
          </div>
        ) : null}
      </div>
      {note === null ? null : (
        <div className="flex max-w-prose flex-col gap-0.5">
          <p className="text-sm leading-6 text-muted">{note.lead}</p>
          {note.detail === null ? null : <MoreText detail={note.detail} />}
        </div>
      )}
      <PreviewBody state={state} actions={actions} entry={entry} />
      {notice === undefined ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </li>
  );
}

function OperationList({
  label,
  entries,
  state,
  actions,
  stopped,
}: {
  readonly label: string;
  readonly entries: readonly DesktopOperationEntry[];
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  readonly stopped: boolean;
}) {
  return (
    <ul aria-label={label} className="flex flex-col divide-y divide-separator">
      {entries.map((entry) => (
        <OperationRow
          key={entry.ref}
          entry={entry}
          state={state}
          actions={actions}
          stopped={stopped}
        />
      ))}
    </ul>
  );
}

// 確認待ちの欄に一緒に入れる、記録しない会話の確認（ADR 0197。App が PrivateConfirmations を渡す）。
export interface PrivateAttention {
  // 承認を待つ確認の数（欄の見出しの件数に足す）。
  readonly count: number;
  // 描く物があるか（確認か、最後の結果）。
  readonly shown: boolean;
  readonly node: ReactNode;
}

// 処理中と終わった操作の履歴（ADR 0213 の 2 段目）。件数だけを見せて畳み、開くと一覧を出す。
function OperationHistory({
  state,
  actions,
  running,
  finished,
  hidden,
  stopped,
}: {
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  readonly running: readonly DesktopOperationEntry[];
  readonly finished: readonly DesktopOperationEntry[];
  readonly hidden: number;
  readonly stopped: boolean;
}) {
  if (running.length === 0 && finished.length === 0) return null;
  return (
    <section
      aria-labelledby={HISTORY_HEADING_ID}
      data-operation-history=""
      className="rounded-box border border-separator bg-surface px-4 sm:px-5"
    >
      <Disclosure>
        <Disclosure.Heading>
          <Disclosure.Trigger className="flex min-h-12 w-full items-center gap-2 rounded-part text-sm">
            <span id={HISTORY_HEADING_ID} className="font-semibold">
              {WORK_LABELS.history}
            </span>
            <span className="ml-auto flex items-center gap-2">
              <span className="text-xs tabular-nums text-muted">
                {historyCountText(running.length, finished.length + hidden)}
              </span>
              <Disclosure.Indicator />
            </span>
          </Disclosure.Trigger>
        </Disclosure.Heading>
        <Disclosure.Content>
          <Disclosure.Body className="flex flex-col gap-4 pb-4">
            {running.length === 0 ? null : (
              <div className="flex flex-col">
                <h4 className="text-xs font-semibold text-muted">
                  {WORK_LABELS.running}
                </h4>
                <OperationList
                  label={WORK_LABELS.running}
                  entries={running}
                  state={state}
                  actions={actions}
                  stopped={stopped}
                />
              </div>
            )}
            {finished.length === 0 ? null : (
              <div className="flex flex-col">
                <h4 className="text-xs font-semibold text-muted">
                  {WORK_LABELS.finished}
                </h4>
                <OperationList
                  label={WORK_LABELS.finished}
                  entries={finished}
                  state={state}
                  actions={actions}
                  stopped={stopped}
                />
                {hidden === 0 ? null : (
                  <p className="text-xs text-muted">
                    {hiddenFinishedNote(hidden)}
                  </p>
                )}
              </div>
            )}
          </Disclosure.Body>
        </Disclosure.Content>
      </Disclosure>
    </section>
  );
}

function OperationSections({
  state,
  actions,
  operations,
  stopped,
  privateAttention,
}: {
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  readonly operations: readonly DesktopOperationEntry[];
  readonly stopped: boolean;
  readonly privateAttention: PrivateAttention | null;
}) {
  const groups = groupOperations(operations);
  const count = groups.attention.length + (privateAttention?.count ?? 0);
  const privateShown = privateAttention?.shown === true;
  return (
    <>
      {groups.attention.length === 0 && !privateShown ? null : (
        <Section
          id={ATTENTION_HEADING_ID}
          title={attentionTitle(count)}
          focusable
        >
          {privateShown ? privateAttention?.node : null}
          {groups.attention.length === 0 ? null : (
            <OperationList
              label={WORK_LABELS.attention}
              entries={groups.attention}
              state={state}
              actions={actions}
              stopped={stopped}
            />
          )}
        </Section>
      )}
      <OperationHistory
        state={state}
        actions={actions}
        running={groups.running}
        finished={groups.finished}
        hidden={groups.hiddenFinished}
        stopped={stopped}
      />
    </>
  );
}

// 確認を開いたら見出しへ、閉じたら元の行のボタン（なければ確認待ちの見出し、それもなければ会話の見出し）へフォーカスを移す。
function useFocusRestore(openRef: string | null, loaded: boolean) {
  const lastRef = useRef<string | null>(null);
  const focusedRef = useRef<string | null>(null);
  useEffect(() => {
    if (openRef !== null && loaded && focusedRef.current !== openRef) {
      focusedRef.current = openRef;
      lastRef.current = openRef;
      document.getElementById(PREVIEW_HEADING_ID)?.focus();
      return;
    }
    if (openRef === null && lastRef.current !== null) {
      const previous = lastRef.current;
      lastRef.current = null;
      focusedRef.current = null;
      (
        document.getElementById(`preview-button-${previous}`) ??
        document.getElementById(ATTENTION_HEADING_ID) ??
        document.getElementById('conversation-heading')
      )?.focus();
    }
  }, [openRef, loaded]);
}

// 確認を開いている操作（一覧にあれば）と、確認を開いた・閉じたときのフォーカスの移動。
export function usePreviewFocus(
  state: WorkViewState,
  operations: readonly DesktopOperationEntry[],
): DesktopOperationEntry | undefined {
  const previewEntry = operations.find(
    (entry) => entry.ref === state.preview?.ref,
  );
  const previewOpen = state.preview !== null && previewEntry !== undefined;
  useFocusRestore(
    previewOpen ? (state.preview?.ref ?? null) : null,
    state.preview !== null && state.preview.preview !== null,
  );
  return previewEntry;
}

// 確認待ちの欄（確認は押した行の中に開く）と、操作の履歴。中枢に接続している間だけ描く（呼び出し側が決める）。
// 承認・取消・再試行・照合は main の OS の確認ダイアログで 1 回。
export function WorkOperations({
  state,
  actions,
  operations,
  stopped,
  privateAttention = null,
}: {
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  readonly operations: readonly DesktopOperationEntry[];
  // この端末の入出力が止まっている（承認の準備・再試行を出さない。取消と照合は止まっていても使える）。
  readonly stopped: boolean;
  readonly privateAttention?: PrivateAttention | null;
}) {
  return (
    <OperationSections
      state={state}
      actions={actions}
      operations={operations}
      stopped={stopped}
      privateAttention={privateAttention}
    />
  );
}

export function WorkPanel({
  state,
  actions,
  operations,
  link,
  stopped,
  household = null,
  storage = null,
  segment = null,
  privateAttention = null,
}: {
  readonly state: WorkViewState;
  readonly actions: WorkActions;
  readonly operations: readonly DesktopOperationEntry[];
  // 中枢との接続。connected 以外は発言・承認・取消・照合を出さない。
  readonly link: 'connected' | 'other';
  // この端末の入出力が止まっている（発言と承認だけを止める）。
  readonly stopped: boolean;
  // 家計の記録の候補を家計簿の入力欄で開く口（ADR 0171）。null なら候補を出さない。
  readonly household?: HouseholdCandidateLink | null;
  // 入力欄の横の保存モードのメニュー（ADR 0189・0213 の決定 4）。null なら出さない。
  readonly storage?: WorkStorage | null;
  // 「話を区切る」（UI-05 の段階 2-ii、ADR 0205）。private は記録しない会話の間（押せない）。null なら出さない。
  readonly segment?: 'available' | 'private' | null;
  // 確認待ちの欄に一緒に入れる、記録しない会話の確認（ADR 0197）。
  readonly privateAttention?: PrivateAttention | null;
}) {
  const connected = link === 'connected';
  const composer: ComposerState = !connected
    ? 'disconnected'
    : stopped
      ? 'stopped'
      : 'ready';
  const previewEntry = usePreviewFocus(state, operations);
  const previewOpen = state.preview !== null && previewEntry !== undefined;
  return (
    <>
      <Conversation
        state={state}
        actions={actions}
        composer={composer}
        previewOpen={previewOpen && state.preview?.preview?.approvable === true}
        household={household}
        storage={storage}
        segment={segment}
      />
      {connected ? (
        <WorkOperations
          state={state}
          actions={actions}
          operations={operations}
          stopped={stopped}
          privateAttention={privateAttention}
        />
      ) : null}
    </>
  );
}
