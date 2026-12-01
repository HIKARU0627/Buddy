// 家計簿のページのメニュー（ADR 0213 の 2 段目。UI 監査の P5）を happy-dom に React で実際に描いて確かめる。
// 確かめること:
// - 「記録を足す」（primary）のメニューは「手で入れる／レシートの写真から／ファイルを取り込む」の順で、選ぶとそれぞれの
//   操作を 1 回だけ呼ぶ。レシートの写真を外部へ送る設定が入のときは、その項目の補足で外部へ送ることを明示する。切のときは
//   押せず理由を出す。
// - 記録の行の「…」は「中身を直す」「削除する」（danger の形）。削除を選ぶと、行の中の確かめを始めるだけ（送らない）。
//   何かを送っている間は押せない。
// - 分類の札を押すと、向きが同じ分類だけのメニューが開き、今の分類に印がある。ほかを選ぶとその分類で 1 回だけ送る。
// - 月の名前を押すと月ごとの合計から選べ、‹ › で前後の月へ移る。
// - 見出しの「…」の「記録を書き出す…」で書き出しの面が開き、注意（暗号化せずに入る）を出す。
// 期待値は手で書いた。本物のブラウザ・Electron の窓ではない。
import { happy } from '../../test-support/happy-dom.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import type {
  DesktopHouseholdEntry,
  DesktopHouseholdView,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import { INITIAL_HOUSEHOLD_STATE } from '../../state/household-state.js';
import type {
  HouseholdActions,
  HouseholdViewState,
} from '../../state/household-state.js';
import {
  choose,
  closeMenu,
  menuItems,
  openMenu,
} from '../../test-support/menu.js';
import { HouseholdPanel } from './HouseholdPanel.js';

after(async () => {
  await happy.happyDOM.close();
});

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const NOW = Date.parse('2030-11-05T03:00:00.000Z');

const entry = (
  n: number,
  overrides: Partial<DesktopHouseholdEntry> = {},
): DesktopHouseholdEntry => ({
  ref: id(n),
  position: n,
  source_kind: 'mail_notice',
  direction: 'expense',
  amount_yen: 1280,
  occurred_on: '2030-11-03',
  occurred_time: '12:34',
  category: 'food',
  merchant: '合成の食堂',
  memo: null,
  payment: '合成のカード',
  delivery_unknown: false,
  ...overrides,
});

const totals = (month: string) => ({
  month,
  expense_yen: 1000,
  income_yen: 0,
  balance_yen: -1000,
  transfer_yen: 0,
  entry_count: 1,
  unreadable: 0,
});

const view = (
  overrides: Partial<DesktopHouseholdView> = {},
): DesktopHouseholdView => ({
  fetch: 'loaded',
  fetched_at: '2030-11-05T02:55:00Z',
  current_month: '2030-11',
  months: [totals('2030-11'), totals('2030-10'), totals('2030-09')],
  month: '2030-10',
  entries: [entry(1)],
  summary: {
    expense_yen: 1280,
    income_yen: 0,
    balance_yen: -1280,
    entry_count: 1,
    expense_by_category: [{ category: 'food', total_yen: 1280, count: 1 }],
    transfer_yen: 0,
  },
  unreadable: 0,
  truncated: false,
  list_seq: 2,
  mail_intake: 'on',
  receipt_reading: 'off',
  last_import: null,
  last_export: null,
  recurring: null,
  bills: null,
  budget: null,
  ...overrides,
});

function recorder() {
  const calls: string[] = [];
  const noop = () => undefined;
  const actions: HouseholdActions = {
    refresh: noop,
    selectMonth: (month) => calls.push(`month:${month}`),
    changeCategory: (ref, category) =>
      calls.push(`category:${ref}:${category}`),
    startDelete: (ref) => calls.push(`startDelete:${ref}`),
    cancelDelete: noop,
    confirmDelete: () => calls.push('confirmDelete'),
    startBillDelete: (ref) => calls.push(`startBillDelete:${ref}`),
    cancelBillDelete: noop,
    confirmBillDelete: () => calls.push('confirmBillDelete'),
    setIntake: noop,
    importExport: () => calls.push('import'),
    exportCsv: () => calls.push('export'),
    startBudget: noop,
    cancelBudget: noop,
    saveBudget: noop,
    startAdd: () => calls.push('startAdd'),
    startAddFrom: () => false,
    cancelAdd: noop,
    addEntry: noop,
    startEdit: (ref) => calls.push(`startEdit:${ref}`),
    cancelEdit: noop,
    editEntry: noop,
    setReceiptReading: noop,
    readReceipt: () => calls.push('readReceipt'),
    openReceipt: () => false,
    dismissReceipt: noop,
  };
  return { calls, actions };
}

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const draw = (node: ReactNode) =>
    act(() => root.render(<AppProviders>{node}</AppProviders>));
  const cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  const byText = (label: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => (candidate.textContent ?? '').trim() === label,
    ) ?? null;
  return { host, draw, cleanup, button, byText };
}

const state = (
  overrides: Partial<HouseholdViewState> = {},
  viewOverrides: Partial<DesktopHouseholdView> = {},
): HouseholdViewState => ({
  ...INITIAL_HOUSEHOLD_STATE,
  view: view(viewOverrides),
  seq: 2,
  ...overrides,
});

const pick = async (trigger: HTMLElement, label: string) => {
  await openMenu(trigger);
  const item = menuItems().find((candidate) =>
    (candidate.textContent ?? '').startsWith(label),
  );
  assert.ok(item, label);
  await choose(item);
};

test('"add a record" offers three ways in a fixed order and calls each once; the receipt item says the photo goes outside', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  try {
    await screen.draw(
      <HouseholdPanel
        state={state({}, { receipt_reading: 'on' })}
        actions={actions}
        now={NOW}
      />,
    );
    const add = screen.byText('記録を足す');
    assert.ok(add);
    assert.match(add.className, /button--primary/u);
    await openMenu(add);
    const items = menuItems();
    assert.deepEqual(
      items.map((item) => item.getAttribute('data-menu-item')),
      ['manual', 'receipt', 'import'],
    );
    assert.match(
      items[1]?.textContent ?? '',
      /写真を外部のモデルへ送って読みます（設定で入）/u,
    );
    const manual = items[0];
    assert.ok(manual);
    await choose(manual);
    await pick(add, 'レシートの写真から');
    await pick(add, 'ファイルを取り込む');
    assert.deepEqual(calls, ['startAdd', 'readReceipt', 'import']);
    // 切のときは押せず、理由（設定で変えられる）を出す。読めていなければ項目を出さない。
    await screen.draw(
      <HouseholdPanel state={state()} actions={actions} now={NOW} />,
    );
    await openMenu(add);
    const off = menuItems()[1];
    assert.ok(off);
    assert.equal(off.getAttribute('aria-disabled'), 'true');
    assert.match(off.textContent ?? '', /設定が切のため使えません/u);
    await choose(off);
    assert.deepEqual(calls, ['startAdd', 'readReceipt', 'import']);
    await closeMenu();
    await screen.draw(
      <HouseholdPanel
        state={state({}, { receipt_reading: 'unavailable' })}
        actions={actions}
        now={NOW}
      />,
    );
    await openMenu(add);
    assert.deepEqual(
      menuItems().map((item) => item.getAttribute('data-menu-item')),
      ['manual', 'import'],
    );
  } finally {
    screen.cleanup();
  }
});

test('the row more menu edits or starts the in-row deletion check, and cannot be used while something is sent', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  const label = 'ほかの操作（11\u00a0月\u00a03\u00a0日 12:34 合成の食堂）';
  try {
    await screen.draw(
      <HouseholdPanel state={state()} actions={actions} now={NOW} />,
    );
    const trigger = screen.button(label);
    assert.ok(trigger);
    await openMenu(trigger);
    const items = menuItems();
    assert.deepEqual(
      items.map((item) => item.textContent),
      ['中身を直す', '削除する'],
    );
    assert.match(items[1]?.className ?? '', /danger/u);
    await closeMenu();
    assert.equal(menuItems().length, 0);
    await pick(trigger, '中身を直す');
    await pick(trigger, '削除する');
    // 削除を選んでも送らない（行の中で確かめを始めるだけ）。
    assert.deepEqual(calls, [`startEdit:${id(1)}`, `startDelete:${id(1)}`]);
    // 何かを送っている間は、項目を押せない。
    await screen.draw(
      <HouseholdPanel
        state={state({ busy: 'import' })}
        actions={actions}
        now={NOW}
      />,
    );
    await openMenu(trigger);
    assert.deepEqual(
      menuItems().map((item) => item.getAttribute('aria-disabled')),
      ['true', 'true'],
    );
  } finally {
    screen.cleanup();
  }
});

test('the category chip opens the categories of the same direction with the current one marked, and sends only a change', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  try {
    await screen.draw(
      <HouseholdPanel state={state()} actions={actions} now={NOW} />,
    );
    const chip = screen.button(
      '分類: 食費（変える。11\u00a0月\u00a03\u00a0日 12:34 合成の食堂）',
    );
    assert.ok(chip);
    await openMenu(chip);
    const items = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    ];
    // 支出の分類は 18。今の分類（食費）に印。収入の分類は出さない。
    assert.equal(items.length, 18);
    assert.equal(
      items
        .find((item) => item.textContent === '食費')
        ?.getAttribute('aria-checked'),
      'true',
    );
    assert.equal(
      items.some((item) => item.textContent === '収入'),
      false,
    );
    const food = items.find((item) => item.textContent === '食費');
    assert.ok(food);
    await choose(food);
    assert.deepEqual(calls, []);
    await openMenu(chip);
    const daily = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    ].find((item) => item.textContent === '日用品');
    assert.ok(daily);
    await choose(daily);
    assert.deepEqual(calls, [`category:${id(1)}:daily_goods`]);
  } finally {
    screen.cleanup();
  }
});

test('the month switcher moves to the neighbour months and the month name lists the months', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  try {
    await screen.draw(
      <HouseholdPanel state={state()} actions={actions} now={NOW} />,
    );
    const previous = screen.button('前の月（2030\u00a0年\u00a09\u00a0月）');
    const next = screen.button('次の月（2030\u00a0年\u00a011\u00a0月）');
    assert.ok(previous);
    assert.ok(next);
    await act(async () => previous.click());
    await act(async () => next.click());
    const name = screen.button('2030\u00a0年\u00a010\u00a0月（月を選ぶ）');
    assert.ok(name);
    await openMenu(name);
    const months = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    ];
    assert.deepEqual(
      months.map((item) => item.getAttribute('data-month')),
      ['2030-11', '2030-10', '2030-09'],
    );
    assert.match(
      months[0]?.textContent ?? '',
      /2030\u00a0年\u00a011\u00a0月（今月）/u,
    );
    assert.match(months[0]?.textContent ?? '', /支出 1,000\u00a0円/u);
    const september = months[2];
    assert.ok(september);
    await choose(september);
    assert.deepEqual(calls, [
      'month:2030-09',
      'month:2030-11',
      'month:2030-09',
    ]);
  } finally {
    screen.cleanup();
  }
});

test('the heading more menu opens the export panel with the plain-text warning, and it can be closed', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  try {
    await screen.draw(
      <HouseholdPanel state={state()} actions={actions} now={NOW} />,
    );
    assert.equal(screen.host.querySelector('[data-export-panel]'), null);
    const menu = screen.button('家計簿のほかの操作');
    assert.ok(menu);
    await pick(menu, '記録を書き出す…');
    const panel = screen.host.querySelector('[data-export-panel]');
    assert.ok(panel);
    assert.match(
      panel.querySelector('[data-export-warning]')?.textContent ?? '',
      /金額・店名・メモがそのまま（暗号化せず）入ります/u,
    );
    // 開いたら面の見出しへフォーカスを移す。
    assert.equal(document.activeElement?.id, 'household-export-heading');
    const save = screen.byText('保存先を選んで書き出す');
    assert.ok(save);
    await act(async () => save.click());
    assert.deepEqual(calls, ['export']);
    const close = screen.byText('閉じる');
    assert.ok(close);
    await act(async () => close.click());
    assert.equal(screen.host.querySelector('[data-export-panel]'), null);
  } finally {
    screen.cleanup();
  }
});
