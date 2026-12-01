// 家計簿の欄（ADR 0162。API は ADR 0161）。標準の端末画面（従来の窓）の本体に置く。
// 頭に取得状態と最終取得（経過）。次に選んでいる月の合計（支出・収入・収支・振替・件数）と分類ごとの支出。次に記録の行:
// 日付・時刻・店名・金額・向き・支払い手段・出所と、分類の選択（向きが同じ分類だけ）と「削除する」（画面の中で
// もう一度確かめてから送る）。記録の後に、その月の請求予定（会社・金額・引き落とし日。ADR 0176）を支出の合計と分けて出し、
// 行ごとに「消す」（画面の中でもう一度確かめてから送る。ADR 0179）を置く。
// 最後に月ごとの合計（今月から 11 か月前まで）で、押すとその月の記録を出す。
// 未取得・取得の失敗を「記録はありません」と言わない。理由のコード・API の名前・記録の ID は出さない。
import { Button } from '@heroui/react';
import { useEffect, useRef, useState } from 'react';
import { householdBudgetUse } from '@buddy/domain';
import type {
  DesktopHouseholdBill,
  DesktopHouseholdBills,
  DesktopHouseholdEntry,
  HouseholdRecurringSummary,
  HouseholdCategoryId,
  HouseholdMonthSummary,
  HouseholdMonthTotals,
} from '@buddy/contracts';
import type { ReactNode } from 'react';
import { FetchAction, FetchWarning } from '../../components/FetchStatus.js';
import { InlineNotice } from '../../components/InlineNotice.js';
import { MoreText } from '../../components/MoreText.js';
import { SettingsLink } from '../../components/SettingChips.js';
import { Section } from '../../components/Section.js';
import { StatusText } from '../../components/StatusText.js';
import { FIELD_CLASS, FRAME_CLASS, FRAME_DANGER_CLASS } from '../../shapes.js';
import {
  DIRECTION_LABELS,
  FETCH_LABELS,
  ADD_PLACE,
  BUDGET_PLACE,
  addFromConversationNote,
  billDueText,
  billsUnreadableText,
  EXPORT_PLACE,
  EXPORT_RANGES,
  HOUSEHOLD_LABELS,
  IMPORT_PLACE,
  INTAKE_PLACE,
  RECEIPT_PLACE,
  RECEIPT_SETTING_PLACE,
  SOURCE_LABELS,
  canStartAddFrom,
  budgetItemsFromInput,
  budgetUseText,
  canChange,
  categoryChoices,
  categoryLabel,
  dayText,
  duplicateRefs,
  elapsedText,
  exportRangeOf,
  exportResultText,
  importResultText,
  inputFromEntry,
  manualEntryFromInput,
  monthText,
  monthsSeenText,
  yenText,
} from '../../state/household-state.js';
import type {
  ExportRangeId,
  HouseholdActions,
  HouseholdViewState,
  ManualEntryInput,
} from '../../state/household-state.js';
import {
  RECEIPT_LABELS,
  inputFromReceipt,
  receiptCandidateText,
  receiptMessage,
  receiptStateText,
} from '../../state/household-receipt.js';
import type { StatusLine } from '../../tones.js';

function noticeAt(state: HouseholdViewState, place: string | null) {
  return state.notice !== null && state.notice.place === place
    ? state.notice
    : null;
}

function SummaryBlock({
  month,
  summary,
}: {
  readonly month: string;
  readonly summary: HouseholdMonthSummary;
}) {
  const figures: readonly [string, number][] = [
    [HOUSEHOLD_LABELS.expense, summary.expense_yen],
    [HOUSEHOLD_LABELS.income, summary.income_yen],
    [HOUSEHOLD_LABELS.balance, summary.balance_yen],
    [HOUSEHOLD_LABELS.transfer, summary.transfer_yen],
  ];
  return (
    <div className="flex flex-col gap-3" data-month={month}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        {figures.map(([label, amount]) => (
          <div key={label} className="flex flex-col">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">{yenText(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted tabular-nums">{`${String(summary.entry_count)}\u00a0${HOUSEHOLD_LABELS.count}`}</p>
      {summary.expense_by_category.length === 0 ? null : (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">
            {HOUSEHOLD_LABELS.byCategory}
          </h3>
          <ul
            aria-label={HOUSEHOLD_LABELS.byCategory}
            className="flex flex-col gap-0.5 text-sm"
          >
            {summary.expense_by_category.map((item) => (
              <li
                key={item.category}
                data-category={item.category}
                className="flex justify-between gap-2"
              >
                <span>{categoryLabel(item.category)}</span>
                <span className="tabular-nums">{yenText(item.total_yen)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function EntryRow({
  entry,
  state,
  actions,
  duplicate,
}: {
  readonly entry: DesktopHouseholdEntry;
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
  // 重なっていそうな記録か（ADR 0168）。
  readonly duplicate: boolean;
}) {
  const notice = noticeAt(state, entry.ref);
  const mine = state.busy === entry.ref;
  const enabled = canChange(state, entry);
  const confirming = state.confirming === entry.ref;
  const editing = state.editing === entry.ref;
  const name =
    entry.merchant ?? entry.memo ?? DIRECTION_LABELS[entry.direction];
  const selectId = `household-category-${entry.ref}`;
  const choices = categoryChoices(entry.direction);
  return (
    <li
      data-direction={entry.direction}
      data-category={entry.category}
      className="flex flex-col gap-1.5 py-3"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-xs tabular-nums text-muted">
          {dayText(entry)}
        </span>
        <span className="min-w-0 break-words text-sm font-semibold">
          {name}
        </span>
        <span className="ml-auto text-sm font-semibold tabular-nums">
          {entry.direction === 'expense'
            ? yenText(entry.amount_yen)
            : `${DIRECTION_LABELS[entry.direction]} ${yenText(entry.amount_yen)}`}
        </span>
      </div>
      {duplicate ? (
        <StatusText
          className="text-xs"
          line={{
            tone: 'warning',
            mark: 'warning',
            text: HOUSEHOLD_LABELS.duplicateMark,
          }}
        />
      ) : null}
      <p className="text-xs text-muted">
        {[
          entry.payment,
          SOURCE_LABELS[entry.source_kind],
          entry.merchant !== null ? entry.memo : null,
        ]
          .filter((part): part is string => part !== null)
          .join(' ・ ')}
      </p>
      {entry.delivery_unknown ? (
        <StatusText
          className="text-sm"
          line={{
            tone: 'danger',
            mark: 'warning',
            text: HOUSEHOLD_LABELS.unknown,
          }}
        />
      ) : editing ? (
        <EntryForm
          idPrefix={`household-edit-${entry.ref}`}
          title={HOUSEHOLD_LABELS.editTitle}
          note={HOUSEHOLD_LABELS.editNote}
          initial={inputFromEntry(entry)}
          lockDirection
          mine={mine}
          busy={state.busy !== null}
          submitLabel={HOUSEHOLD_LABELS.editSubmit}
          submittingLabel={HOUSEHOLD_LABELS.editing}
          onCancel={actions.cancelEdit}
          onSubmit={(next) => actions.editEntry(entry.ref, next)}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={selectId}
            className="flex items-center gap-2 text-xs text-muted"
          >
            {HOUSEHOLD_LABELS.category}
            <select
              id={selectId}
              value={entry.category}
              disabled={!enabled || choices.length < 2}
              onChange={(event) =>
                actions.changeCategory(
                  entry.ref,
                  event.currentTarget.value as HouseholdCategoryId,
                )
              }
              className={FIELD_CLASS}
            >
              {choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
          {mine && !confirming ? (
            <span className="text-xs text-muted">
              {HOUSEHOLD_LABELS.changing}
            </span>
          ) : null}
          {confirming ? null : (
            <div className="flex flex-wrap items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                isDisabled={!enabled}
                aria-label={`${HOUSEHOLD_LABELS.editOpen}（${dayText(entry)} ${name}）`}
                onPress={() => actions.startEdit(entry.ref)}
              >
                {HOUSEHOLD_LABELS.editOpen}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                isDisabled={!enabled}
                aria-label={`${HOUSEHOLD_LABELS.delete}（${dayText(entry)} ${name}）`}
                onPress={() => actions.startDelete(entry.ref)}
              >
                {HOUSEHOLD_LABELS.delete}
              </Button>
            </div>
          )}
        </div>
      )}
      {confirming ? (
        <div
          role="group"
          aria-label={HOUSEHOLD_LABELS.delete}
          className={`flex flex-col gap-2 p-3 ${FRAME_DANGER_CLASS}`}
        >
          <p className="text-sm">{HOUSEHOLD_LABELS.deleteConfirm}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              isDisabled={mine}
              onPress={actions.cancelDelete}
            >
              {HOUSEHOLD_LABELS.cancel}
            </Button>
            <Button
              size="sm"
              variant="danger"
              isDisabled={mine}
              onPress={actions.confirmDelete}
            >
              {mine ? HOUSEHOLD_LABELS.deleting : HOUSEHOLD_LABELS.deleteSubmit}
            </Button>
          </div>
        </div>
      ) : null}
      {notice === null ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </li>
  );
}

function MonthList({
  months,
  current,
  selected,
  state,
  actions,
}: {
  readonly months: readonly HouseholdMonthTotals[];
  readonly current: string | null;
  readonly selected: string | null;
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold">{HOUSEHOLD_LABELS.months}</h3>
      <ul
        aria-label={HOUSEHOLD_LABELS.months}
        className="flex flex-col divide-y divide-separator text-sm"
      >
        {months.map((item) => {
          const label =
            item.month === current
              ? `${monthText(item.month)}（${HOUSEHOLD_LABELS.thisMonth}）`
              : monthText(item.month);
          return (
            <li
              key={item.month}
              data-month={item.month}
              className="flex flex-wrap items-center justify-between gap-2 py-1.5"
            >
              <Button
                size="sm"
                variant={item.month === selected ? 'secondary' : 'ghost'}
                isDisabled={state.reading || item.month === selected}
                {...(item.month === selected
                  ? { 'aria-current': 'true' as const }
                  : {})}
                onPress={() => actions.selectMonth(item.month)}
              >
                {label}
              </Button>
              <span className="text-xs tabular-nums text-muted">
                {`${HOUSEHOLD_LABELS.expense} ${yenText(item.expense_yen)} ・ ${HOUSEHOLD_LABELS.income} ${yenText(item.income_yen)}`}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// 利用通知の取り込みの入・切（ADR 0163）。読めていなければ出さない（入・切を推測で見せない）。設定のページに置く（ADR 0213）。
export function IntakeSetting({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const intake = state.view?.mail_intake ?? null;
  if (intake === null) return null;
  const notice = noticeAt(state, INTAKE_PLACE);
  const mine = state.busy === INTAKE_PLACE;
  return (
    <div className="flex flex-col gap-1.5" data-intake={intake}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusText
          className="text-sm"
          line={
            intake === 'on'
              ? {
                  tone: 'success',
                  mark: 'dot',
                  text: HOUSEHOLD_LABELS.intakeOn,
                }
              : {
                  tone: 'neutral',
                  mark: 'circle',
                  text: HOUSEHOLD_LABELS.intakeOff,
                }
          }
        />
        <Button
          size="sm"
          variant="secondary"
          isDisabled={state.busy !== null}
          onPress={() => actions.setIntake(intake === 'on' ? 'off' : 'on')}
        >
          {mine
            ? HOUSEHOLD_LABELS.intakeChanging
            : intake === 'on'
              ? HOUSEHOLD_LABELS.intakeStop
              : HOUSEHOLD_LABELS.intakeResume}
        </Button>
      </div>
      {intake === 'off' ? (
        <p className="text-xs text-muted">
          {HOUSEHOLD_LABELS.intakeResumeNote}
        </p>
      ) : null}
      {notice === null ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </div>
  );
}

// 入れた文字が保存できない形のときの 1 行（tones.ts の danger。記号 ⚠ と文言で示し、色だけに頼らない）。
const INVALID_LINE = {
  add: { tone: 'danger', mark: 'warning', text: HOUSEHOLD_LABELS.addInvalid },
  budget: {
    tone: 'danger',
    mark: 'warning',
    text: HOUSEHOLD_LABELS.budgetInvalid,
  },
} as const satisfies Record<string, StatusLine>;

const EMPTY_INPUT: ManualEntryInput = {
  direction: 'expense',
  amount: '',
  date: '',
  time: '',
  category: 'uncategorized',
  merchant: '',
  memo: '',
  payment: '',
};

// 記録の入力欄（手入力 ADR 0167・中身の変更 ADR 0169 で共通）。向き・金額・日付・時刻・分類・店名・メモ・支払い手段。
// 中身の変更では向きを固定する（向きは変えられない）。idPrefix は欄の id の頭（同じ画面に複数あっても重ならない）。
function EntryForm({
  idPrefix,
  title,
  note,
  initial,
  lockDirection,
  mine,
  busy,
  submitLabel,
  submittingLabel,
  onCancel,
  onSubmit,
}: {
  readonly idPrefix: string;
  readonly title: string;
  // 欄の頭の説明。今の入力の向きで変わるもの（会話の一言の候補で開いた欄）は、向きから選ぶ関数で渡す。
  readonly note:
    string | ((direction: ManualEntryInput['direction']) => string);
  readonly initial: ManualEntryInput;
  readonly lockDirection: boolean;
  // この欄の送り中か・何かの送り中か。
  readonly mine: boolean;
  readonly busy: boolean;
  readonly submitLabel: string;
  readonly submittingLabel: string;
  readonly onCancel: () => void;
  readonly onSubmit: (
    entry: NonNullable<ReturnType<typeof manualEntryFromInput>>,
  ) => void;
}) {
  const [input, setInput] = useState<ManualEntryInput>(initial);
  const entry = manualEntryFromInput(input);
  const set = (patch: Partial<ManualEntryInput>) =>
    setInput((prev) => ({ ...prev, ...patch }));
  const field = (
    key: 'amount' | 'date' | 'time' | 'merchant' | 'memo' | 'payment',
    label: string,
    extra: { readonly inputMode?: 'numeric'; readonly type?: string } = {},
  ) => {
    const id = `${idPrefix}-${key}`;
    return (
      <label htmlFor={id} className="flex flex-col gap-0.5 text-xs text-muted">
        {label}
        <input
          id={id}
          value={input[key]}
          disabled={mine}
          {...(extra.inputMode === undefined
            ? {}
            : { inputMode: extra.inputMode })}
          type={extra.type ?? 'text'}
          onChange={(event) => set({ [key]: event.currentTarget.value })}
          className={FIELD_CLASS}
        />
      </label>
    );
  };
  return (
    <div
      role="group"
      aria-label={title}
      className={`flex flex-col gap-2 p-3 ${FRAME_CLASS}`}
    >
      <p className="text-xs text-muted">
        {typeof note === 'string' ? note : note(input.direction)}
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label
          htmlFor={`${idPrefix}-direction`}
          className="flex flex-col gap-0.5 text-xs text-muted"
        >
          {HOUSEHOLD_LABELS.addDirection}
          <select
            id={`${idPrefix}-direction`}
            value={input.direction}
            disabled={mine || lockDirection}
            onChange={(event) => {
              const direction = event.currentTarget
                .value as ManualEntryInput['direction'];
              set({
                direction,
                category: categoryChoices(direction)[0]
                  ?.id as ManualEntryInput['category'],
              });
            }}
            className={FIELD_CLASS}
          >
            {(['expense', 'income', 'transfer'] as const).map((direction) => (
              <option key={direction} value={direction}>
                {DIRECTION_LABELS[direction]}
              </option>
            ))}
          </select>
        </label>
        <label
          htmlFor={`${idPrefix}-category`}
          className="flex flex-col gap-0.5 text-xs text-muted"
        >
          {HOUSEHOLD_LABELS.category}
          <select
            id={`${idPrefix}-category`}
            value={input.category}
            disabled={mine || categoryChoices(input.direction).length < 2}
            onChange={(event) =>
              set({
                category: event.currentTarget
                  .value as ManualEntryInput['category'],
              })
            }
            className={FIELD_CLASS}
          >
            {categoryChoices(input.direction).map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
        {field('amount', HOUSEHOLD_LABELS.addAmount, { inputMode: 'numeric' })}
        {field('date', HOUSEHOLD_LABELS.addDate, { type: 'date' })}
        {field('time', HOUSEHOLD_LABELS.addTime)}
        {field('merchant', HOUSEHOLD_LABELS.addMerchant)}
        {field('payment', HOUSEHOLD_LABELS.addPayment)}
        {field('memo', HOUSEHOLD_LABELS.addMemo)}
      </div>
      {entry === null &&
      (input.amount !== '' || input.date !== '' || input.time !== '') ? (
        <p className="text-xs">
          <StatusText line={INVALID_LINE.add} />
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          isDisabled={mine}
          onPress={onCancel}
        >
          {HOUSEHOLD_LABELS.cancel}
        </Button>
        <Button
          size="sm"
          variant="primary"
          isDisabled={mine || entry === null || busy}
          onPress={() => {
            if (entry !== null) onSubmit(entry);
          }}
        >
          {mine ? submittingLabel : submitLabel}
        </Button>
      </div>
    </div>
  );
}

// 手入力の欄（ADR 0167）。会話の一言からの候補（ADR 0171・0174）で開いたときは、その値を入れ、金額の欄へフォーカスを移す
// （会話の欄から離れた家計簿の欄を見えるところへ出す）。
function AddEntryForm({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const box = useRef<HTMLDivElement>(null);
  const prefilled = state.addPrefill !== null;
  useEffect(() => {
    if (!prefilled) return;
    const amount = box.current?.querySelector<HTMLInputElement>(
      '#household-add-amount',
    );
    amount?.focus();
  }, [prefilled]);
  return (
    <div ref={box}>
      <EntryForm
        idPrefix="household-add"
        title={HOUSEHOLD_LABELS.addTitle}
        note={
          state.addPrefill === null
            ? HOUSEHOLD_LABELS.addNote
            : state.addFromReceipt
              ? RECEIPT_LABELS.addNote
              : addFromConversationNote
        }
        initial={state.addPrefill ?? EMPTY_INPUT}
        lockDirection={false}
        mine={state.busy === ADD_PLACE}
        busy={state.busy !== null}
        submitLabel={HOUSEHOLD_LABELS.addSubmit}
        submittingLabel={HOUSEHOLD_LABELS.adding}
        onCancel={actions.cancelAdd}
        onSubmit={actions.addEntry}
      />
    </div>
  );
}

function AddBlock({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const notice = noticeAt(state, ADD_PLACE);
  return (
    <div className="flex flex-col gap-1.5">
      {state.adding ? (
        <AddEntryForm state={state} actions={actions} />
      ) : (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="secondary"
            isDisabled={state.busy !== null}
            onPress={actions.startAdd}
          >
            {HOUSEHOLD_LABELS.addOpen}
          </Button>
        </div>
      )}
      {notice === null ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </div>
  );
}

// レシートの写真を外部のモデルへ送る設定の入・切（ADR 0177）。入にするときは main が OS の確認ダイアログで確かめる。
// 読めていなければ出さない。設定のページに置く（ADR 0213）。
export function ReceiptSetting({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const reading = state.view?.receipt_reading ?? null;
  if (reading === null) return null;
  const settingNotice = noticeAt(state, RECEIPT_SETTING_PLACE);
  return (
    <div className="flex flex-col gap-1.5" data-receipt-reading={reading}>
      <h3 className="text-sm font-semibold">{RECEIPT_LABELS.title}</h3>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusText
          className="text-sm"
          line={
            reading === 'on'
              ? {
                  tone: 'warning',
                  mark: 'dot',
                  text: receiptStateText(reading),
                }
              : {
                  tone: 'neutral',
                  mark: 'circle',
                  text: receiptStateText(reading),
                }
          }
        />
        {reading === 'unavailable' ? null : (
          <Button
            size="sm"
            variant="secondary"
            isDisabled={state.busy !== null}
            onPress={() =>
              actions.setReceiptReading(reading === 'on' ? 'off' : 'on')
            }
          >
            {state.busy === RECEIPT_SETTING_PLACE
              ? RECEIPT_LABELS.changing
              : reading === 'on'
                ? RECEIPT_LABELS.turnOff
                : RECEIPT_LABELS.turnOn}
          </Button>
        )}
      </div>
      {reading === 'unavailable' ? null : (
        <p className="text-xs text-muted">
          {reading === 'on' ? RECEIPT_LABELS.noteOn : RECEIPT_LABELS.noteOff}
        </p>
      )}
      {reading === 'off' ? (
        <MoreText detail={RECEIPT_LABELS.noteOffDetail} />
      ) : null}
      {settingNotice === null ? null : (
        <InlineNotice tone={settingNotice.tone} text={settingNotice.text} />
      )}
    </div>
  );
}

// レシートの写真の読み取り（ADR 0177）。送る設定が入のときだけ「写真を選んで読む」と、読んだ候補（記録ではない）と
// 「家計簿の入力欄で開く」を出す。入・切は設定のページ（ReceiptSetting。ADR 0213）。写真・ファイルのパスは画面に来ない。
// 候補は画面のメモリーにだけ置く。
function ReceiptBlock({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const reading = state.view?.receipt_reading ?? null;
  if (reading !== 'on') return null;
  const readNotice = noticeAt(state, RECEIPT_PLACE);
  const result = state.receipt;
  const message = result === null ? null : receiptMessage(result);
  const openable = canStartAddFrom(state);
  return (
    <div className="flex flex-col gap-1.5" data-receipt-block="">
      <h3 className="text-sm font-semibold">{RECEIPT_LABELS.title}</h3>
      {reading !== 'on' ? null : (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="secondary"
            isDisabled={state.busy !== null}
            onPress={actions.readReceipt}
          >
            {state.busy === RECEIPT_PLACE
              ? RECEIPT_LABELS.reading
              : RECEIPT_LABELS.read}
          </Button>
        </div>
      )}
      {result === null || result.candidate === null ? null : (
        <div
          className={`flex flex-col gap-1.5 p-2 ${FRAME_CLASS}`}
          data-receipt-candidate
        >
          <p className="text-sm font-semibold">
            {RECEIPT_LABELS.candidateTitle}
          </p>
          <p className="text-sm tabular-nums">
            {receiptCandidateText(result.candidate)}
          </p>
          <p className="text-xs text-muted">{RECEIPT_LABELS.candidateNote}</p>
          {openable ? null : (
            <p className="text-xs text-muted">{RECEIPT_LABELS.cannotOpen}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onPress={actions.dismissReceipt}>
              {RECEIPT_LABELS.dismiss}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              isDisabled={!openable}
              onPress={() => {
                if (result.candidate !== null)
                  actions.openReceipt(inputFromReceipt(result.candidate));
              }}
            >
              {RECEIPT_LABELS.open}
            </Button>
          </div>
        </div>
      )}
      {message === null ? null : (
        <div className="flex flex-col gap-1.5">
          <InlineNotice tone="warning" text={message} />
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" onPress={actions.dismissReceipt}>
              {RECEIPT_LABELS.dismiss}
            </Button>
          </div>
        </div>
      )}
      {readNotice === null ? null : (
        <InlineNotice tone={readNotice.tone} text={readNotice.text} />
      )}
    </div>
  );
}

// 予算の入力欄（ADR 0166）。支出の分類ごとに円で入れる。空は予算なし。
export function BudgetEditor({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const current = new Map<string, string>(
    (state.view?.budget?.items ?? []).map((item) => [
      item.category,
      String(item.budget_yen),
    ]),
  );
  const [input, setInput] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      categoryChoices('expense').map((choice) => [
        choice.id,
        current.get(choice.id) ?? '',
      ]),
    ),
  );
  const items = budgetItemsFromInput(input);
  const mine = state.busy === BUDGET_PLACE;
  return (
    <div
      role="group"
      aria-label={HOUSEHOLD_LABELS.budgetEdit}
      className={`flex flex-col gap-2 p-3 ${FRAME_CLASS}`}
    >
      <p className="text-xs text-muted">{HOUSEHOLD_LABELS.budgetNote}</p>
      <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {categoryChoices('expense').map((choice) => {
          const id = `household-budget-${choice.id}`;
          return (
            <label
              key={choice.id}
              htmlFor={id}
              className="flex items-center justify-between gap-2 text-sm"
            >
              {choice.label}
              <input
                id={id}
                inputMode="numeric"
                value={input[choice.id] ?? ''}
                disabled={mine}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setInput((prev) => ({ ...prev, [choice.id]: value }));
                }}
                className={`${FIELD_CLASS} w-32 text-right tabular-nums`}
              />
            </label>
          );
        })}
      </div>
      {items === null ? (
        <p className="text-xs">
          <StatusText line={INVALID_LINE.budget} />
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          isDisabled={mine}
          onPress={actions.cancelBudget}
        >
          {HOUSEHOLD_LABELS.cancel}
        </Button>
        <Button
          size="sm"
          variant="primary"
          isDisabled={mine || items === null || state.busy !== null}
          onPress={() => {
            if (items !== null) actions.saveBudget(items);
          }}
        >
          {mine ? HOUSEHOLD_LABELS.budgetSaving : HOUSEHOLD_LABELS.budgetSave}
        </Button>
      </div>
    </div>
  );
}

// 予算（ADR 0166）。出している月の分類ごとの支出と予算を並べ、残り（超過）を出す。予算を決める欄は設定のページ
// （BudgetSetting。ADR 0213）にあり、ここには「設定で変える」だけを置く（onOpenSettings）。
function BudgetBlock({
  state,
  onOpenSettings,
}: {
  readonly state: HouseholdViewState;
  readonly onOpenSettings?: (() => void) | undefined;
}) {
  const view = state.view;
  const budget = view?.budget ?? null;
  if (view === null || budget === null) return null;
  const uses =
    view.summary === null ? [] : householdBudgetUse(budget.items, view.summary);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {HOUSEHOLD_LABELS.budgetTitle}
        </h3>
        {onOpenSettings === undefined ? null : (
          <SettingsLink onPress={onOpenSettings} />
        )}
      </div>
      {budget.items.length === 0 ? (
        <p className="text-sm text-muted">{HOUSEHOLD_LABELS.budgetEmpty}</p>
      ) : (
        <>
          <p className="text-sm">
            {`${HOUSEHOLD_LABELS.budgetTotal} `}
            <span className="font-semibold tabular-nums">
              {yenText(budget.total_budget_yen)}
            </span>
          </p>
          <ul
            aria-label={HOUSEHOLD_LABELS.budgetTitle}
            className="flex flex-col gap-0.5 text-sm"
          >
            {uses.map((use) => (
              <li
                key={use.category}
                data-over={use.remaining_yen < 0 ? 'true' : 'false'}
                className="flex flex-wrap justify-between gap-2"
              >
                <span>{categoryLabel(use.category)}</span>
                {use.remaining_yen < 0 ? (
                  <StatusText
                    className="tabular-nums"
                    line={{
                      tone: 'danger',
                      mark: 'warning',
                      text: budgetUseText(use),
                    }}
                  />
                ) : (
                  <span className="tabular-nums">{budgetUseText(use)}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// 分類ごとの予算を決める欄（ADR 0166）。設定のページに置く（ADR 0213）。家計簿を読めていない間は出さない（予算がないと
// 推測で見せない）。今の予算の一覧と「予算を決める」、押すと入力欄（BudgetEditor）。保存の結果はこの欄の下に出す。
export function BudgetSetting({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const budget = state.view?.budget ?? null;
  if (
    state.view === null ||
    state.view.fetch === 'unavailable' ||
    budget === null
  )
    return null;
  const notice = noticeAt(state, BUDGET_PLACE);
  return (
    <div className="flex flex-col gap-1.5" data-budget-setting="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {HOUSEHOLD_LABELS.budgetSettingTitle}
        </h3>
        {state.editingBudget ? null : (
          <Button
            size="sm"
            variant="secondary"
            isDisabled={state.busy !== null}
            onPress={actions.startBudget}
          >
            {HOUSEHOLD_LABELS.budgetEdit}
          </Button>
        )}
      </div>
      {state.editingBudget ? (
        <BudgetEditor state={state} actions={actions} />
      ) : budget.items.length === 0 ? (
        <p className="text-sm text-muted">{HOUSEHOLD_LABELS.budgetEmpty}</p>
      ) : (
        <ul
          aria-label={HOUSEHOLD_LABELS.budgetSettingTitle}
          className="flex flex-col gap-0.5 text-sm"
        >
          {budget.items.map((item) => (
            <li
              key={item.category}
              className="flex flex-wrap justify-between gap-2"
            >
              <span>{categoryLabel(item.category)}</span>
              <span className="tabular-nums">{yenText(item.budget_yen)}</span>
            </li>
          ))}
        </ul>
      )}
      {notice === null ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </div>
  );
}

// 定期の支出と固定費の目安（ADR 0165）。中枢が 12 か月の記録から毎回計算した値を出す。
function RecurringBlock({
  recurring,
}: {
  readonly recurring: HouseholdRecurringSummary;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold">
        {HOUSEHOLD_LABELS.recurringTitle}
      </h3>
      <p className="text-xs text-muted">{HOUSEHOLD_LABELS.recurringNote}</p>
      {recurring.items.length === 0 ? (
        <p className="text-sm text-muted">{HOUSEHOLD_LABELS.recurringEmpty}</p>
      ) : (
        <>
          <p className="text-sm">
            {`${HOUSEHOLD_LABELS.recurringTotal} `}
            <span className="font-semibold tabular-nums">
              {yenText(recurring.monthly_total_yen)}
            </span>
          </p>
          <ul
            aria-label={HOUSEHOLD_LABELS.recurringTitle}
            className="flex flex-col gap-0.5 text-sm"
          >
            {recurring.items.map((item) => (
              <li
                key={`${item.merchant}|${item.last_on}`}
                className="flex flex-wrap justify-between gap-2"
              >
                <span className="min-w-0 break-words">
                  {`${item.merchant}（${categoryLabel(item.category)}）`}
                </span>
                <span className="tabular-nums">
                  {`${yenText(item.typical_yen)} ・ ${monthsSeenText(item.months_seen)}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// その月の請求予定（ADR 0176）。カード会社の請求のお知らせから中枢が読んだ会社・金額・引き落とし日を、支出の合計とは
// 分けて出す（支出の合計・予算・定期の支出には入っていない）。行ごとに「消す」を置き、画面の中で一度確かめてから送る
// （ADR 0179）。直す操作はない。
function BillsBlock({
  bills,
  state,
  actions,
}: {
  readonly bills: DesktopHouseholdBills;
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  return (
    <div className="flex flex-col gap-1.5" data-bills="">
      <h3 className="text-sm font-semibold">{HOUSEHOLD_LABELS.billsTitle}</h3>
      <p className="text-xs text-muted">{HOUSEHOLD_LABELS.billsNote}</p>
      {bills.items.length === 0 ? (
        <p className="text-sm text-muted">{HOUSEHOLD_LABELS.billsEmpty}</p>
      ) : (
        <>
          <p className="text-sm">
            {`${HOUSEHOLD_LABELS.billsTotal} `}
            <span className="font-semibold tabular-nums">
              {yenText(bills.total_yen)}
            </span>
          </p>
          <ul
            aria-label={HOUSEHOLD_LABELS.billsTitle}
            className="flex flex-col gap-0.5 text-sm"
          >
            {bills.items.map((bill) => (
              <BillRow
                key={bill.ref}
                bill={bill}
                state={state}
                actions={actions}
              />
            ))}
          </ul>
        </>
      )}
      {bills.unreadable > 0 ? (
        <InlineNotice
          tone="warning"
          text={billsUnreadableText(bills.unreadable)}
        />
      ) : null}
      {bills.truncated ? (
        <InlineNotice tone="warning" text={HOUSEHOLD_LABELS.billsTruncated} />
      ) : null}
    </div>
  );
}

// 請求予定の 1 行（ADR 0179）。会社・金額・引き落とし日と「消す」。消す前に、行の中で一度確かめる。
function BillRow({
  bill,
  state,
  actions,
}: {
  readonly bill: DesktopHouseholdBill;
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const notice = noticeAt(state, bill.ref);
  const mine = state.busy === bill.ref;
  const confirming = state.confirmingBill === bill.ref;
  const label = `${bill.issuer} ${billDueText(bill.due_on)}`;
  return (
    <li className="flex flex-col gap-1.5 py-1" data-bill="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words">{bill.issuer}</span>
        <span className="ml-auto tabular-nums">
          {`${yenText(bill.amount_yen)} ・ ${billDueText(bill.due_on)}`}
        </span>
        {bill.delivery_unknown || confirming ? null : (
          <Button
            size="sm"
            variant="ghost"
            isDisabled={!canChange(state, bill)}
            aria-label={`${HOUSEHOLD_LABELS.billDelete}（${label}）`}
            onPress={() => actions.startBillDelete(bill.ref)}
          >
            {HOUSEHOLD_LABELS.billDelete}
          </Button>
        )}
      </div>
      {bill.delivery_unknown ? (
        <StatusText
          className="text-sm"
          line={{
            tone: 'danger',
            mark: 'warning',
            text: HOUSEHOLD_LABELS.billUnknown,
          }}
        />
      ) : null}
      {confirming ? (
        <div
          role="group"
          aria-label={HOUSEHOLD_LABELS.billDelete}
          className={`flex flex-col gap-2 p-3 ${FRAME_DANGER_CLASS}`}
        >
          <p className="text-sm">{HOUSEHOLD_LABELS.billDeleteConfirm}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              isDisabled={mine}
              onPress={actions.cancelBillDelete}
            >
              {HOUSEHOLD_LABELS.cancel}
            </Button>
            <Button
              size="sm"
              variant="danger"
              isDisabled={mine}
              onPress={actions.confirmBillDelete}
            >
              {mine
                ? HOUSEHOLD_LABELS.billDeleting
                : HOUSEHOLD_LABELS.billDeleteSubmit}
            </Button>
          </div>
        </div>
      ) : null}
      {notice === null ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </li>
  );
}

// 書き出しの取り込み（ADR 0164）。ファイルは main が OS のファイル選択で本人に選ばせる。結果は最後の取り込みの件数。
function ImportBlock({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const notice = noticeAt(state, IMPORT_PLACE);
  const mine = state.busy === IMPORT_PLACE;
  const result = state.view?.last_import ?? null;
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold">{HOUSEHOLD_LABELS.importTitle}</h3>
      <p className="text-xs text-muted">{HOUSEHOLD_LABELS.importNote}</p>
      <div className="flex justify-end">
        <Button
          size="sm"
          variant="secondary"
          isDisabled={state.busy !== null}
          onPress={actions.importExport}
        >
          {mine ? HOUSEHOLD_LABELS.importing : HOUSEHOLD_LABELS.importButton}
        </Button>
      </div>
      {result === null ? null : (
        <InlineNotice
          tone={result.outcome === 'done' ? 'success' : 'warning'}
          text={importResultText(result)}
        />
      )}
      {notice === null ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </div>
  );
}

// 記録の CSV への書き出し（ADR 0172）。期間を選ぶと、main が月ごとに読み、すべて読めたときだけ OS の保存先の選択を出す。
// 画面はパスも中身も持たない。結果は件数と理由だけ（打ち切られた月・読めない記録があるときは書き出さない）。
function ExportBlock({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const [rangeId, setRangeId] = useState<ExportRangeId>('year');
  const rangeSelectId = 'household-export-range';
  const notice = noticeAt(state, EXPORT_PLACE);
  const mine = state.busy === EXPORT_PLACE;
  const result = state.view?.last_export ?? null;
  const range = exportRangeOf(
    rangeId,
    state.view?.current_month ?? null,
    state.view?.month ?? null,
  );
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold">{HOUSEHOLD_LABELS.exportTitle}</h3>
      <p className="text-xs text-muted">{HOUSEHOLD_LABELS.exportNote}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={rangeSelectId}
          className="flex items-center gap-2 text-xs text-muted"
        >
          {HOUSEHOLD_LABELS.exportRange}
          <select
            id={rangeSelectId}
            value={rangeId}
            disabled={state.busy !== null}
            onChange={(event) =>
              setRangeId(event.currentTarget.value as ExportRangeId)
            }
            className={FIELD_CLASS}
          >
            {EXPORT_RANGES.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
        <Button
          size="sm"
          variant="secondary"
          isDisabled={state.busy !== null || range === null}
          onPress={() => {
            if (range !== null) actions.exportCsv(range.from, range.to);
          }}
        >
          {mine ? HOUSEHOLD_LABELS.exporting : HOUSEHOLD_LABELS.exportButton}
        </Button>
      </div>
      {result === null ? null : (
        <InlineNotice
          tone={result.outcome === 'saved' ? 'success' : 'warning'}
          text={exportResultText(result)}
        />
      )}
      {notice === null ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </div>
  );
}

export function HouseholdPanel({
  state,
  actions,
  now,
  settingsChips,
  onOpenSettings,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
  // 画面の時計（最終取得の経過の基準）。
  readonly now: number;
  // 今の設定（利用通知の取り込み・レシートの外部への送信）の札と「設定で変える」（ADR 0213。設定は設定のページに移した）。
  readonly settingsChips?: ReactNode;
  // 設定のページの家計簿のまとまりへ移る（予算の「設定で変える」）。
  readonly onOpenSettings?: () => void;
}) {
  const view = state.view;
  const fetch = view?.fetch ?? 'unavailable';
  const fetchedText = elapsedText(view?.fetched_at ?? null, now);
  const headNotice = noticeAt(state, null);
  const loaded = view !== null && view.fetch !== 'unavailable';
  const entries =
    view === null
      ? []
      : [...view.entries].sort((a, b) => a.position - b.position);
  const duplicates = duplicateRefs(entries);
  return (
    <Section
      id="household-heading"
      title={HOUSEHOLD_LABELS.section}
      action={
        <FetchAction
          fetch={fetch}
          elapsed={fetchedText}
          reading={state.reading}
          onRefresh={actions.refresh}
        />
      }
    >
      <FetchWarning
        fetch={fetch}
        stale={FETCH_LABELS.stale}
        unavailable={FETCH_LABELS.unavailable}
        elapsed={fetchedText}
      />
      {headNotice === null ? null : (
        <InlineNotice tone={headNotice.tone} text={headNotice.text} />
      )}
      {loaded ? (settingsChips ?? null) : null}
      {!loaded || view.month === null || view.summary === null ? null : (
        <>
          <h3 className="text-sm font-semibold">
            {view.month === view.current_month
              ? `${monthText(view.month)}（${HOUSEHOLD_LABELS.thisMonth}）`
              : monthText(view.month)}
          </h3>
          <SummaryBlock month={view.month} summary={view.summary} />
          {view.truncated ? (
            <InlineNotice tone="warning" text={HOUSEHOLD_LABELS.truncated} />
          ) : null}
          {view.unreadable > 0 ? (
            <InlineNotice
              tone="warning"
              text={`読めない記録が\u00a0${String(view.unreadable)}\u00a0件あります（合計には入れていません）。`}
            />
          ) : null}
          {duplicates.size > 0 ? (
            <InlineNotice
              tone="warning"
              text={HOUSEHOLD_LABELS.duplicateNote}
            />
          ) : null}
          {entries.length === 0 ? (
            <p className="text-sm text-muted">{HOUSEHOLD_LABELS.empty}</p>
          ) : (
            <ul
              aria-label={HOUSEHOLD_LABELS.entries}
              className="flex flex-col divide-y divide-separator"
            >
              {entries.map((entry) => (
                <EntryRow
                  key={entry.ref}
                  entry={entry}
                  state={state}
                  actions={actions}
                  duplicate={duplicates.has(entry.ref)}
                />
              ))}
            </ul>
          )}
          {view.bills === null ? null : (
            <BillsBlock bills={view.bills} state={state} actions={actions} />
          )}
        </>
      )}
      {loaded ? <AddBlock state={state} actions={actions} /> : null}
      {loaded ? <ReceiptBlock state={state} actions={actions} /> : null}
      {loaded ? (
        <BudgetBlock state={state} onOpenSettings={onOpenSettings} />
      ) : null}
      {!loaded || view.recurring === null ? null : (
        <RecurringBlock recurring={view.recurring} />
      )}
      {loaded ? <ImportBlock state={state} actions={actions} /> : null}
      {loaded ? <ExportBlock state={state} actions={actions} /> : null}
      {!loaded || view.months.length === 0 ? null : (
        <MonthList
          months={view.months}
          current={view.current_month}
          selected={view.month}
          state={state}
          actions={actions}
        />
      )}
    </Section>
  );
}
