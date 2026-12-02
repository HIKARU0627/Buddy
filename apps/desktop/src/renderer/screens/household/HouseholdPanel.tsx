// 家計簿のページ（ADR 0162。API は ADR 0161。並べ方は ADR 0213 の 2 段目）。標準の端末画面（従来の窓）の本体に置く。
// 上から:
// 1. 月の切り替え（‹ 2026 年 12 月 › 。月の名前を押すと月ごとの合計から選べる）と、主な操作「記録を足す」（primary。
//    メニューから「手で入れる／レシートの写真から／ファイルを取り込む」）。
// 2. その月の合計（支出を大きく。収入・収支・振替・件数）と予算の残り（予算を決めた分類だけで数える）。予算を超えた分類
//    だけ ⚠ で出す。分類ごとの支出は、予算のある分類に予算を添える。
// 3. 記録の行: 日付・店名・金額と、分類の札（押すとメニューで変える。向きが同じ分類だけ）・支払い手段・出所。中身を直す・
//    削除するは行の「…」。削除は画面の中でもう一度確かめてから送る（FRAME_DANGER の枠）。
// 4. 見通し: 請求予定（会社・金額・引き落とし日。支出の合計と分けて出す。ADR 0176。行の「…」から「消す」。画面の中で
//    確かめる。ADR 0179）と、定期の支出（固定費の目安。ADR 0165）。
// 5. 見出しの「…」から「記録を書き出す…」（ADR 0172）。書き出しの面には「暗号化せずに入る」注意を必ず出す。
// 6. 今の設定の札と「設定で変える」（ADR 0213 の 1 段目）。
// 未取得・取得の失敗を「記録はありません」と言わない。理由のコード・API の名前・記録の ID は出さない。
import { Button, Description, Dropdown, Label } from '@heroui/react';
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
import {
  AddIcon,
  BackIcon,
  ChevronDownIcon,
  ForwardIcon,
  LedgerIcon,
} from '../../components/NavIcons.js';
import { RowMenu } from '../../components/RowMenu.js';
import { Section } from '../../components/Section.js';
import { StatusText } from '../../components/StatusText.js';
import { FIELD_CLASS, FRAME_CLASS, FRAME_DANGER_CLASS } from '../../shapes.js';
import {
  DIRECTION_LABELS,
  FETCH_LABELS,
  ADD_PLACE,
  BUDGET_PLACE,
  HOUSEHOLD_PAGE_LABELS,
  addFromConversationNote,
  addMenuItems,
  billDueText,
  billsUnreadableText,
  budgetOverview,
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
  canChange,
  categoryChoices,
  categoryLabel,
  dayText,
  duplicateRefs,
  elapsedText,
  entryMenuItems,
  exportRangeOf,
  exportResultText,
  importResultText,
  inputFromEntry,
  manualEntryFromInput,
  monthNeighbors,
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
import { EmptyState } from '../../components/EmptyState.js';

const L = HOUSEHOLD_PAGE_LABELS;

function noticeAt(state: HouseholdViewState, place: string | null) {
  return state.notice !== null && state.notice.place === place
    ? state.notice
    : null;
}

function monthLabel(month: string, current: string | null): string {
  return month === current
    ? `${monthText(month)}（${HOUSEHOLD_LABELS.thisMonth}）`
    : monthText(month);
}

// 月の切り替え（‹ 2026 年 12 月 ›）。前後のボタンは記号だけで、読み上げの名前に移る先の月を入れる。月の名前を押すと、
// 月ごとの合計（今月から 11 か月前まで）の一覧から選べる（支出・収入を補足に添える）。
function MonthSwitcher({
  months,
  current,
  selected,
  state,
  actions,
}: {
  readonly months: readonly HouseholdMonthTotals[];
  readonly current: string | null;
  readonly selected: string;
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const { previous, next } = monthNeighbors(months, selected);
  const label = monthLabel(selected, current);
  return (
    <div
      role="group"
      aria-label={HOUSEHOLD_LABELS.months}
      data-month-switcher={selected}
      className="flex items-center gap-1"
    >
      <h3 className="sr-only">{label}</h3>
      {previous === null ? (
        <span aria-hidden="true" className="size-8" />
      ) : (
        <Button
          size="sm"
          variant="ghost"
          isDisabled={state.reading}
          aria-label={`${L.previousMonth}（${monthText(previous)}）`}
          onPress={() => actions.selectMonth(previous)}
          className="gap-1 px-2 text-xs"
        >
          <BackIcon />
          <span>{L.previousMonth}</span>
        </Button>
      )}
      <Dropdown>
        <Button
          variant="ghost"
          className="gap-1 px-2 text-base font-semibold"
          isDisabled={state.reading || months.length < 2}
          aria-label={`${label}（${L.pickMonth}）`}
          data-month-picker=""
        >
          <span className="tabular-nums">{label}</span>
          {months.length < 2 ? null : <ChevronDownIcon />}
        </Button>
        <Dropdown.Popover placement="bottom start">
          <Dropdown.Menu
            aria-label={HOUSEHOLD_LABELS.months}
            selectionMode="single"
            selectedKeys={[selected]}
            onAction={(key) => {
              const month = String(key);
              if (month !== selected) actions.selectMonth(month);
            }}
          >
            {months.map((item) => (
              <Dropdown.Item
                key={item.month}
                id={item.month}
                textValue={monthLabel(item.month, current)}
                data-month={item.month}
              >
                <Dropdown.ItemIndicator />
                <div className="flex flex-col">
                  <Label>{monthLabel(item.month, current)}</Label>
                  <Description className="text-xs tabular-nums">
                    {`${HOUSEHOLD_LABELS.expense} ${yenText(item.expense_yen)} ・ ${HOUSEHOLD_LABELS.income} ${yenText(item.income_yen)}`}
                  </Description>
                </div>
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
      {next === null ? (
        <span aria-hidden="true" className="size-8" />
      ) : (
        <Button
          size="sm"
          variant="ghost"
          isDisabled={state.reading}
          aria-label={`${L.nextMonth}（${monthText(next)}）`}
          onPress={() => actions.selectMonth(next)}
          className="gap-1 px-2 text-xs"
        >
          <span>{L.nextMonth}</span>
          <ForwardIcon />
        </Button>
      )}
    </div>
  );
}

// 「記録を足す」（primary。ページの主な操作）。押すとメニューで足し方を選ぶ。レシートの写真を外部へ送る設定が入のときは、
// その項目の補足で外部へ送ることを明示し、読んでいる間はボタンの横にそう出す。
function AddMenu({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const items = addMenuItems(state.view?.receipt_reading ?? null);
  const disabledKeys = items
    .filter((item) => item.disabled === true)
    .map((item) => item.id);
  return (
    <Dropdown>
      <Button
        variant="primary"
        size="sm"
        className="gap-1.5"
        isDisabled={state.busy !== null || state.adding}
        data-household-add=""
      >
        <AddIcon />
        {L.add}
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu
          aria-label={L.add}
          disabledKeys={disabledKeys}
          onAction={(key) => {
            if (key === 'manual') actions.startAdd();
            else if (key === 'receipt') actions.readReceipt();
            else if (key === 'import') actions.importExport();
          }}
        >
          {items.map((item) => (
            <Dropdown.Item
              key={item.id}
              id={item.id}
              textValue={item.label}
              data-menu-item={item.id}
            >
              <div className="flex flex-col">
                <Label>{item.label}</Label>
                {item.description === undefined ? null : (
                  <Description className="max-w-64 text-xs leading-5">
                    {item.description}
                  </Description>
                )}
              </div>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

// その月の合計と予算の残り。支出を大きく出し、収入・収支・振替は小さく並べる。予算を決めていなければ「残り」は出さない。
function SummaryBlock({
  month,
  summary,
  budget,
}: {
  readonly month: string;
  readonly summary: HouseholdMonthSummary;
  readonly budget: { readonly category: string; readonly budget_yen: number }[];
}) {
  const uses = householdBudgetUse(
    budget as Parameters<typeof householdBudgetUse>[0],
    summary,
  );
  const overview = budgetOverview(uses);
  const budgetOf = new Map(uses.map((use) => [use.category, use]));
  const figures: readonly [string, number][] = [
    [HOUSEHOLD_LABELS.income, summary.income_yen],
    [HOUSEHOLD_LABELS.balance, summary.balance_yen],
    [HOUSEHOLD_LABELS.transfer, summary.transfer_yen],
  ];
  return (
    <div className="flex flex-col gap-4" data-month={month}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <dl className="flex flex-col">
          <dt className="text-xs text-muted">{HOUSEHOLD_LABELS.expense}</dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {yenText(summary.expense_yen)}
          </dd>
          <dd className="text-xs tabular-nums text-muted">{`${String(summary.entry_count)}\u00a0${HOUSEHOLD_LABELS.count}`}</dd>
        </dl>
        {overview === null ? null : (
          <dl className="flex flex-col sm:items-end" data-budget-left="">
            <dt className="text-xs text-muted">{L.budgetLeft}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {overview.remaining_yen >= 0 ? (
                yenText(overview.remaining_yen)
              ) : (
                <StatusText
                  line={{
                    tone: 'danger',
                    mark: 'warning',
                    text: `${yenText(-overview.remaining_yen)}の超過`,
                  }}
                />
              )}
            </dd>
            <dd className="text-xs tabular-nums text-muted">
              {L.budgetOf(yenText(overview.budget_yen))}
            </dd>
          </dl>
        )}
      </div>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-1 text-sm">
        {figures.map(([label, amount]) => (
          <div key={label} className="flex flex-col">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="tabular-nums">{yenText(amount)}</dd>
          </div>
        ))}
      </dl>
      {overview === null || overview.over.length === 0 ? null : (
        <ul
          aria-label={L.budgetOver}
          data-budget-over=""
          className="flex flex-col gap-0.5 text-sm"
        >
          {overview.over.map((use) => (
            <li key={use.category} className="flex flex-wrap gap-x-2">
              <StatusText
                line={{
                  tone: 'danger',
                  mark: 'warning',
                  text: `${categoryLabel(use.category)}が予算を超えています`,
                }}
              />
              <span className="tabular-nums text-muted">
                {`${yenText(use.spent_yen)} / ${yenText(use.budget_yen)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {summary.expense_by_category.length === 0 ? null : (
        <div className="flex flex-col gap-1">
          <h4 className="text-xs font-semibold text-muted">
            {HOUSEHOLD_LABELS.byCategory}
          </h4>
          <ul
            aria-label={HOUSEHOLD_LABELS.byCategory}
            className="grid grid-cols-1 gap-x-6 gap-y-0.5 text-sm sm:grid-cols-2"
          >
            {summary.expense_by_category.map((item) => {
              const use = budgetOf.get(item.category);
              return (
                <li
                  key={item.category}
                  data-category={item.category}
                  data-over={
                    use !== undefined && use.remaining_yen < 0
                      ? 'true'
                      : 'false'
                  }
                  className="flex justify-between gap-2"
                >
                  <span>{categoryLabel(item.category)}</span>
                  <span className="tabular-nums">
                    {yenText(item.total_yen)}
                    {use === undefined ? null : (
                      <span className="text-xs text-muted">{` / ${yenText(use.budget_yen)}`}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

// 記録の分類の札。押すとメニューで変える（向きが同じ分類だけ。選んだらすぐ送る。直せるので確かめない）。変えられない
// ときは札だけ。
function CategoryChip({
  entry,
  name,
  enabled,
  actions,
}: {
  readonly entry: DesktopHouseholdEntry;
  readonly name: string;
  readonly enabled: boolean;
  readonly actions: HouseholdActions;
}) {
  const choices = categoryChoices(entry.direction);
  const label = categoryLabel(entry.category);
  if (!enabled || choices.length < 2)
    return (
      <span
        data-category-chip="fixed"
        className="inline-flex h-6 items-center rounded-full bg-default px-2.5 text-xs"
      >
        {label}
      </span>
    );
  return (
    <Dropdown>
      <Button
        size="sm"
        variant="ghost"
        aria-label={L.categoryOf(label, name)}
        data-category-chip="menu"
        className="h-6 min-h-6 gap-1 bg-default px-2.5 text-xs"
      >
        {label}
        <ChevronDownIcon />
      </Button>
      <Dropdown.Popover placement="bottom start">
        <Dropdown.Menu
          aria-label={`${HOUSEHOLD_LABELS.category}（${name}）`}
          selectionMode="single"
          selectedKeys={[entry.category]}
          className="max-h-72 overflow-y-auto"
          onAction={(key) => {
            const next = String(key);
            if (next !== entry.category)
              actions.changeCategory(entry.ref, next as HouseholdCategoryId);
          }}
        >
          {choices.map((choice) => (
            <Dropdown.Item
              key={choice.id}
              id={choice.id}
              textValue={choice.label}
            >
              <Dropdown.ItemIndicator />
              <Label>{choice.label}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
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
  const target = `${dayText(entry)} ${name}`;
  const details = [
    entry.payment,
    SOURCE_LABELS[entry.source_kind],
    entry.merchant !== null ? entry.memo : null,
  ].filter((part): part is string => part !== null);
  return (
    <li
      data-direction={entry.direction}
      data-category={entry.category}
      className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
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
      {entry.delivery_unknown ? (
        <>
          <p className="text-xs text-muted">{details.join(' ・ ')}</p>
          <StatusText
            className="text-sm"
            line={{
              tone: 'danger',
              mark: 'warning',
              text: HOUSEHOLD_LABELS.unknown,
            }}
          />
        </>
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
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <CategoryChip
            entry={entry}
            name={target}
            enabled={enabled}
            actions={actions}
          />
          <span className="text-xs text-muted">{details.join(' ・ ')}</span>
          {mine && !confirming ? (
            <span role="status" className="text-xs text-muted">
              {HOUSEHOLD_LABELS.changing}
            </span>
          ) : null}
          {confirming ? null : (
            <span className="ml-auto">
              <RowMenu
                label={L.entryMenu(target)}
                items={entryMenuItems(enabled)}
                onAction={(id) => {
                  if (id === 'edit') actions.startEdit(entry.ref);
                  else if (id === 'delete') actions.startDelete(entry.ref);
                }}
              />
            </span>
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
        <p className="flex items-center gap-2 text-sm">
          <span className="text-xs text-muted">
            {HOUSEHOLD_LABELS.intakeName}
          </span>
          <StatusText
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
        </p>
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
      {/* 再開したときの扱いは「詳しく」に入れる（ADR 0215）。 */}
      {intake === 'off' ? (
        <MoreText detail={HOUSEHOLD_LABELS.intakeResumeNote} />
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
        <p className="flex items-center gap-2 text-sm">
          <span className="text-xs text-muted">{RECEIPT_LABELS.stateName}</span>
          <StatusText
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
        </p>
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
      {/* 何を外部へ送るかの説明は「詳しく」に入れる。入にするときは main の OS の確認ダイアログが同じことを示す
          （ADR 0177・0215）。 */}
      {reading === 'unavailable' ? (
        <MoreText detail={RECEIPT_LABELS.unavailableDetail} />
      ) : (
        <MoreText
          detail={
            reading === 'on'
              ? RECEIPT_LABELS.noteOn
              : `${RECEIPT_LABELS.noteOff}${RECEIPT_LABELS.noteOffDetail}`
          }
        />
      )}
      {settingNotice === null ? null : (
        <InlineNotice tone={settingNotice.tone} text={settingNotice.text} />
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

// レシートの写真の読み取りの結果（ADR 0177）。読むのは「記録を足す」のメニューから（送る設定が入のときだけ）。読んだ候補
// （記録ではない）と「家計簿の入力欄で開く」を出す。入・切は設定のページ（ReceiptSetting。ADR 0213）。写真・ファイルの
// パスは画面に来ない。候補は画面のメモリーにだけ置く。
function ReceiptResult({
  state,
  actions,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
}) {
  const readNotice = noticeAt(state, RECEIPT_PLACE);
  const result = state.receipt;
  const message = result === null ? null : receiptMessage(result);
  const openable = canStartAddFrom(state);
  if (result === null && readNotice === null) return null;
  return (
    <div className="flex flex-col gap-1.5" data-receipt-block="">
      {result === null || result.candidate === null ? null : (
        <div
          className={`flex flex-col gap-1.5 p-3 ${FRAME_CLASS}`}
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

// 書き出したファイルの取り込み（ADR 0164）の結果。取り込むのは「記録を足す」のメニューから（ファイルは main が OS の
// ファイル選択で本人に選ばせる）。
function ImportResult({ state }: { readonly state: HouseholdViewState }) {
  const notice = noticeAt(state, IMPORT_PLACE);
  const result = state.view?.last_import ?? null;
  const mine = state.busy === IMPORT_PLACE;
  if (result === null && notice === null && !mine) return null;
  return (
    <div className="flex flex-col gap-1.5" data-import-result="">
      {mine ? (
        <p role="status" className="text-sm text-muted">
          {HOUSEHOLD_LABELS.importing}
        </p>
      ) : null}
      {result === null ? null : (
        <InlineNotice
          tone={result.outcome === 'done' ? 'success' : 'warning'}
          text={importResultText(result)}
        />
      )}
      {result === null ? null : <MoreText detail={L.importDetail} />}
      {notice === null ? null : (
        <InlineNotice tone={notice.tone} text={notice.text} />
      )}
    </div>
  );
}

// 見通しの中の小さなまとまり（見出し・要点の 1 文・「詳しく」）。
function OutlookPart({
  kind,
  title,
  lead,
  detail,
  children,
}: {
  readonly kind: 'bills' | 'recurring';
  readonly title: string;
  readonly lead: string;
  readonly detail: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      className="flex flex-col gap-1.5"
      {...(kind === 'bills' ? { 'data-bills': '' } : { 'data-recurring': '' })}
    >
      {/* 見出しの下の要点の 1 文は「詳しく」に入れる（いつも出す説明文にしない。ADR 0215）。 */}
      <h4 className="text-sm font-semibold">{title}</h4>
      <MoreText detail={`${lead}${detail}`} />
      {children}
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
    <OutlookPart
      title={HOUSEHOLD_LABELS.recurringTitle}
      lead={L.recurringLead}
      detail={L.recurringDetail}
      kind="recurring"
    >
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
    </OutlookPart>
  );
}

// その月の請求予定（ADR 0176）。カード会社の請求のお知らせから中枢が読んだ会社・金額・引き落とし日を、支出の合計とは
// 分けて出す（支出の合計・予算・定期の支出には入っていない）。行の「…」から「消す」（画面の中で一度確かめてから送る。
// ADR 0179）。直す操作はない。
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
    <OutlookPart
      title={HOUSEHOLD_LABELS.billsTitle}
      lead={L.billsLead}
      detail={L.billsDetail}
      kind="bills"
    >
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
    </OutlookPart>
  );
}

// 請求予定の 1 行（ADR 0179）。会社・金額・引き落とし日と「…」（消す）。消す前に、行の中で一度確かめる。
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
          <RowMenu
            label={L.entryMenu(label)}
            items={[
              {
                id: 'delete',
                label: HOUSEHOLD_LABELS.billDelete,
                danger: true,
                disabled: !canChange(state, bill),
              },
            ]}
            onAction={(id) => {
              if (id === 'delete') actions.startBillDelete(bill.ref);
            }}
          />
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

// 記録の CSV への書き出し（ADR 0172）。見出しの「…」の「記録を書き出す…」で開く面。期間を選ぶと、main が月ごとに読み、
// すべて読めたときだけ OS の保存先の選択を出す。画面はパスも中身も持たない。結果は件数と理由だけ（打ち切られた月・読めない
// 記録があるときは書き出さない）。暗号化せずに入ることの注意は、この面にいつも出す（「詳しく」に畳まない）。
export function ExportPanel({
  state,
  actions,
  onClose,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
  readonly onClose: () => void;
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
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section
      aria-labelledby="household-export-heading"
      data-export-panel=""
      className={`flex flex-col gap-3 bg-background p-4 ${FRAME_CLASS}`}
    >
      <h3
        id="household-export-heading"
        ref={heading}
        tabIndex={-1}
        className="rounded-part text-sm font-semibold"
      >
        {HOUSEHOLD_LABELS.exportTitle}
      </h3>
      <p data-export-warning="" className="text-sm">
        <StatusText
          line={{
            tone: 'warning',
            mark: 'warning',
            text: L.exportLead,
          }}
        />
      </p>
      <MoreText detail={L.exportDetail} />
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
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" isDisabled={mine} onPress={onClose}>
            {L.exportClose}
          </Button>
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
    </section>
  );
}

export function HouseholdPanel({
  state,
  actions,
  now,
  settingsChips,
  exportOpen: exportOpenProp,
}: {
  readonly state: HouseholdViewState;
  readonly actions: HouseholdActions;
  // 画面の時計（最終取得の経過の基準）。
  readonly now: number;
  // 今の設定（利用通知の取り込み・レシートの外部への送信）の札と「設定で変える」（ADR 0213。設定は設定のページに移した）。
  readonly settingsChips?: ReactNode;
  // 書き出しの面を開いた形で始める（試験と撮影のため）。
  readonly exportOpen?: boolean;
  // 予算の「設定で変える」は札にまとめた（ADR 0213 の 2 段目）。呼び出し側の互換のため受けるだけ。
  readonly onOpenSettings?: () => void;
}) {
  const [exportShown, setExportShown] = useState(exportOpenProp ?? false);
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
  // 書き出しの結果・拒否の知らせがあれば、面を開いたままにする（結果を見せずに隠さない）。
  const exportVisible =
    loaded &&
    (exportShown ||
      state.busy === EXPORT_PLACE ||
      noticeAt(state, EXPORT_PLACE) !== null);
  const receiptReading = state.busy === RECEIPT_PLACE;
  return (
    <Section
      id="household-heading"
      title={HOUSEHOLD_LABELS.section}
      // サイドバーの「家計簿」と重なるので見えなくする（読み上げには残す。ADR 0216）。
      headingHidden
      action={
        <div className="flex items-center gap-1">
          <FetchAction
            fetch={fetch}
            elapsed={fetchedText}
            reading={state.reading}
            onRefresh={actions.refresh}
          />
          {loaded ? (
            <RowMenu
              label={L.pageMenu}
              items={[{ id: 'export', label: L.exportOpen }]}
              onAction={(id) => {
                if (id === 'export') setExportShown(true);
              }}
            />
          ) : null}
        </div>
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
      {exportVisible ? (
        <ExportPanel
          state={state}
          actions={actions}
          onClose={() => setExportShown(false)}
        />
      ) : null}
      {!loaded ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {view.month === null ? (
            <span />
          ) : (
            <MonthSwitcher
              months={view.months}
              current={view.current_month}
              selected={view.month}
              state={state}
              actions={actions}
            />
          )}
          <div className="flex items-center gap-2">
            {receiptReading ? (
              <span role="status" className="text-xs text-muted">
                {L.receiptReading}
              </span>
            ) : null}
            <AddMenu state={state} actions={actions} />
          </div>
        </div>
      )}
      {loaded && state.adding ? (
        <AddEntryForm state={state} actions={actions} />
      ) : null}
      {loaded ? <AddNotice state={state} /> : null}
      {loaded ? <ReceiptResult state={state} actions={actions} /> : null}
      {loaded ? <ImportResult state={state} /> : null}
      {!loaded || view.month === null || view.summary === null ? null : (
        <>
          <SummaryBlock
            month={view.month}
            summary={view.summary}
            budget={view.budget === null ? [] : [...view.budget.items]}
          />
          {view.truncated ? (
            <InlineNotice tone="warning" text={HOUSEHOLD_LABELS.truncated} />
          ) : null}
          {view.unreadable > 0 ? (
            <InlineNotice
              tone="warning"
              text={`読めない記録が\u00a0${String(view.unreadable)}\u00a0件あります（合計には入れていません）。`}
            />
          ) : null}
          <div className="flex flex-col gap-2 border-t border-separator pt-4">
            <h3 className="text-sm font-semibold">
              {`${HOUSEHOLD_LABELS.entries}（${String(entries.length)}\u00a0件）`}
            </h3>
            {duplicates.size > 0 ? (
              <InlineNotice
                tone="warning"
                text={HOUSEHOLD_LABELS.duplicateNote}
              />
            ) : null}
            {entries.length === 0 ? (
              <EmptyState
                name="household"
                icon={<LedgerIcon />}
                title={HOUSEHOLD_LABELS.empty}
              />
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
          </div>
        </>
      )}
      {!loaded || (view.bills === null && view.recurring === null) ? null : (
        <section
          aria-labelledby="household-outlook-heading"
          data-outlook=""
          className="flex flex-col gap-4 border-t border-separator pt-4"
        >
          <h3 id="household-outlook-heading" className="text-sm font-semibold">
            {L.outlook}
          </h3>
          {view.bills === null ? null : (
            <BillsBlock bills={view.bills} state={state} actions={actions} />
          )}
          {view.recurring === null ? null : (
            <RecurringBlock recurring={view.recurring} />
          )}
        </section>
      )}
      {loaded && settingsChips !== undefined ? (
        <div className="border-t border-separator pt-4">{settingsChips}</div>
      ) : null}
    </Section>
  );
}

// 手入力の結果・拒否の知らせ（欄をしまった後も出す）。
function AddNotice({ state }: { readonly state: HouseholdViewState }) {
  const notice = noticeAt(state, ADD_PLACE);
  if (notice === null) return null;
  return <InlineNotice tone={notice.tone} text={notice.text} />;
}
