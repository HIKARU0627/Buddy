// 家計簿のページ（HouseholdPanel。ADR 0162・0213 の 2 段目）の試験。サーバー描画（react-dom/server）で、頭の取得状態と
// 最終取得、月の切り替えと主な操作「記録を足す」、月の合計と予算の残り（超えた分類だけ警告）、記録の行（日付・店名・
// 金額・支払い手段・出所）と分類の札（押すとメニュー）と行の「…」、削除の確かめ（FRAME_DANGER）、見通し（請求予定・
// 定期の支出）、書き出しの面の注意、未取得を「記録はありません」と言わないこと、内部の ID を出さないことを確かめる。
// メニューを開いて選ぶ操作は HouseholdPanel.dom.test.tsx で確かめる。
// 期待値は手で書く（基準の時刻は 2030-11-05T03:00:00Z）。実際の見た目・クリックは Electron の画面で確かめる（未実施）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  DesktopHouseholdEntry,
  DesktopHouseholdView,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import {
  INITIAL_HOUSEHOLD_STATE,
  addFromConversationNote,
} from '../../state/household-state.js';
import type {
  HouseholdActions,
  HouseholdViewState,
} from '../../state/household-state.js';
import {
  BudgetSetting,
  HouseholdPanel,
  IntakeSetting,
  ReceiptSetting,
} from './HouseholdPanel.js';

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

const totals = (month: string, expense = 0, income = 0) => ({
  month,
  expense_yen: expense,
  income_yen: income,
  balance_yen: income - expense,
  transfer_yen: 0,
  entry_count: 0,
  unreadable: 0,
});

const view = (
  entries: DesktopHouseholdEntry[],
  overrides: Partial<DesktopHouseholdView> = {},
): DesktopHouseholdView => ({
  fetch: 'loaded',
  fetched_at: '2030-11-05T02:55:00Z',
  current_month: '2030-11',
  months: [totals('2030-11', 1280, 200000), totals('2030-10', 5400)],
  month: '2030-11',
  entries,
  summary: {
    expense_yen: 1280,
    income_yen: 200000,
    balance_yen: 198720,
    entry_count: 2,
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

const noop = () => undefined;
const ACTIONS: HouseholdActions = {
  refresh: noop,
  selectMonth: noop,
  changeCategory: noop,
  startDelete: noop,
  cancelDelete: noop,
  confirmDelete: noop,
  startBillDelete: noop,
  cancelBillDelete: noop,
  confirmBillDelete: noop,
  setIntake: noop,
  importExport: noop,
  exportCsv: noop,
  startBudget: noop,
  cancelBudget: noop,
  saveBudget: noop,
  startAdd: noop,
  startAddFrom: () => false,
  cancelAdd: noop,
  addEntry: noop,
  startEdit: noop,
  cancelEdit: noop,
  editEntry: noop,
  setReceiptReading: noop,
  readReceipt: noop,
  openReceipt: () => false,
  dismissReceipt: noop,
};

const render = (node: ReactNode) =>
  renderToStaticMarkup(<AppProviders>{node}</AppProviders>);

const panel = (
  state: Partial<HouseholdViewState>,
  options: { readonly exportOpen?: boolean } = {},
) =>
  render(
    <HouseholdPanel
      state={{ ...INITIAL_HOUSEHOLD_STATE, ...state }}
      actions={ACTIONS}
      now={NOW}
      {...(options.exportOpen === true ? { exportOpen: true } : {})}
    />,
  );

// 設定のページに置く家計簿の設定（ADR 0213）。利用通知の取り込み・レシートの写真を外部へ送る・分類ごとの予算。
const settings = (state: Partial<HouseholdViewState>) => {
  const full = { ...INITIAL_HOUSEHOLD_STATE, ...state };
  return render(
    <>
      <IntakeSetting state={full} actions={ACTIONS} />
      <ReceiptSetting state={full} actions={ACTIONS} />
      <BudgetSetting state={full} actions={ACTIONS} />
    </>,
  );
};

const text = (html: string) => html.replace(/<[^>]+>/gu, ' ');
// 空白（改行しない空白を含む）は 1 つの空白にそろえる。
// 見える文字（記号だけのボタンは [読み上げの名前]）。
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/gu)].map((match) => {
    const shown = text(match[2] ?? '')
      .replace(/\s+/gu, ' ')
      .trim();
    if (shown !== '') return shown;
    return `[${/aria-label="([^"]*)"/u.exec(match[1] ?? '')?.[1] ?? ''}]`;
  });
// 読み上げの名前の一覧（属性の並びに依らない）。
const labels = (html: string) =>
  [...html.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>/gu)].map(
    (match) => match[1] ?? '',
  );
const options = (html: string) =>
  [...html.matchAll(/<option[^>]*>([^<]*)<\/option>/gu)].map(
    (match) => match[1],
  );

test('nothing read yet says so and never says there are no entries', () => {
  const html = text(panel({}));
  assert.match(html, /家計簿/u);
  assert.match(html, /まだ取得できていません/u);
  assert.doesNotMatch(html, /記録はありません/u);
  assert.doesNotMatch(html, /最終取得/u);
  assert.doesNotMatch(html, /支出/u);
});

test('the month shows its totals, the spending by category and the rows', () => {
  const html = panel({
    view: view([
      entry(0),
      entry(1, {
        source_kind: 'csv_import',
        direction: 'income',
        amount_yen: 200000,
        occurred_on: '2030-11-01',
        occurred_time: null,
        category: 'income',
        merchant: null,
        memo: '合成の給与',
        payment: null,
      }),
    ]),
    seq: 2,
  });
  const plain = text(html);
  // 取得できているときは経過と読み直すボタンだけ（ADR 0213）。
  assert.match(plain, /5\u00a0分前に取得/u);
  assert.doesNotMatch(plain, /取得できています/u);
  assert.match(plain, /2030\u00a0年\u00a011\u00a0月（今月）/u);
  // 月の切り替えは上（‹ 月 ›）。前の月（10 月）はあり、次の月（今月より先）はない。
  assert(labels(html).includes('前の月（2030\u00a0年\u00a010\u00a0月）'));
  assert(!labels(html).some((label) => label.startsWith('次の月')));
  assert(
    html.indexOf('data-month-switcher') < html.indexOf('aria-label="記録"'),
  );
  // 主な操作は「記録を足す」1 つ（primary。このページの primary はこれだけ）。
  assert.equal([...html.matchAll(/button--primary/gu)].length, 1);
  assert.match(
    html,
    /<button[^>]*button--primary[^>]*>.*?記録を足す<\/button>/u,
  );
  assert.match(plain, /支出 +1,280\u00a0円/u);
  assert.match(plain, /収支 +198,720\u00a0円/u);
  assert.match(plain, /食費 +1,280\u00a0円/u);
  assert.match(
    plain,
    /11\u00a0月\u00a03\u00a0日 12:34 +合成の食堂 +1,280\u00a0円/u,
  );
  assert.match(plain, /合成のカード ・ 利用通知メール/u);
  assert.match(plain, /合成の給与 +収入 200,000\u00a0円/u);
  // 分類はいつも出す選択欄ではなく、行の札。支出の行は押すとメニューで変えられ、収入の行（選べるのが 1 つ）は札だけ。
  assert.equal(options(html).length, 0);
  assert(
    labels(html).includes(
      '分類: 食費（変える。11\u00a0月\u00a03\u00a0日 12:34 合成の食堂）',
    ),
  );
  assert.match(html, /<span data-category-chip="fixed"[^>]*>収入<\/span>/u);
  // 中身を直す・削除するは行の「…」（いつも出すボタンにしない）。
  assert.equal(buttons(html).filter((label) => label === '削除する').length, 0);
  assert.equal(
    buttons(html).filter((label) => label === '中身を直す').length,
    0,
  );
  assert(
    labels(html).includes(
      'ほかの操作（11\u00a0月\u00a03\u00a0日 12:34 合成の食堂）',
    ),
  );
  assert(
    labels(html).includes('ほかの操作（11\u00a0月\u00a01\u00a0日 合成の給与）'),
  );
  // 月ごとの合計の一覧は月の名前のメニュー（いつも出す一覧にしない）。
  assert(
    labels(html).includes('2030\u00a0年\u00a011\u00a0月（今月）（月を選ぶ）'),
  );
  assert.doesNotMatch(plain, /月ごとの合計/u);
  // 内部の参照・ID は文字として出さない。
  assert.doesNotMatch(plain, /00000000-0000-4000/u);
});

test('an empty month says there are no entries only after it was read', () => {
  const html = text(
    panel({
      view: view([], {
        month: '2030-10',
        summary: {
          expense_yen: 0,
          income_yen: 0,
          balance_yen: 0,
          entry_count: 0,
          expense_by_category: [],
          transfer_yen: 0,
        },
      }),
      seq: 2,
    }),
  );
  assert.match(html, /この月の記録はありません(?!。)/u);
  assert.match(html, /2030\u00a0年\u00a010\u00a0月/u);
  assert.doesNotMatch(html, /分類ごとの支出/u);
});

test('the deletion asks once in the screen; an unknown result disables the row', () => {
  const asking = panel({ view: view([entry(0)]), seq: 2, confirming: id(0) });
  assert.match(text(asking), /この記録を削除しますか。/u);
  assert.deepEqual(
    buttons(asking).filter(
      (label) => label === 'やめる' || label === '削除する',
    ),
    ['やめる', '削除する'],
  );
  const unknown = text(
    panel({ view: view([entry(0, { delivery_unknown: true })]), seq: 2 }),
  );
  assert.match(unknown, /変更の結果を確認できませんでした/u);
  assert.doesNotMatch(unknown, /削除する|ほかの操作/u);
  // 確かめている間は、その行の「…」を出さない（確かめの中のボタンだけ）。確かめの枠は危険を示す色。
  assert.match(
    asking,
    /role="group" aria-label="削除する" class="[^"]*border-danger-soft-foreground/u,
  );
  assert(
    !labels(asking).includes(
      'ほかの操作（11\u00a0月\u00a03\u00a0日 12:34 合成の食堂）',
    ),
  );
});

test('a stale read, unreadable records and truncation are said', () => {
  const html = text(
    panel({
      view: view([entry(0)], {
        fetch: 'stale',
        unreadable: 2,
        truncated: true,
      }),
      seq: 2,
    }),
  );
  assert.match(html, /最新の取得に失敗しました/u);
  assert.match(html, /読めない記録が\u00a02\u00a0件あります/u);
  assert.match(html, /一部の記録を読み込めていません/u);
});

test('the intake line lives in the settings: it says whether card notices are read and offers to stop or resume', () => {
  // 家計簿の欄には置かない（ADR 0213）。
  assert.doesNotMatch(
    text(panel({ view: view([entry(0)]), seq: 2 })),
    /取り込みを止める/u,
  );
  const on = settings({ view: view([entry(0)]), seq: 2 });
  // 小さな名前と「記号＋短い語」（ADR 0216）。
  assert.match(text(on), /利用通知メール\s*●\s*取り込み中/u);
  assert(buttons(on).includes('取り込みを止める'));
  assert.doesNotMatch(text(on), /止めていた間に届いた通知は読みません/u);
  const off = settings({
    view: view([entry(0)], { mail_intake: 'off' }),
    seq: 2,
  });
  assert.match(text(off), /利用通知メール\s*○\s*停止中/u);
  assert(buttons(off).includes('取り込みを再開する'));
  assert.match(text(off), /止めていた間に届いた通知は読みません/u);
  // 読めていなければ入・切を出さない。
  const unknown = text(
    settings({ view: view([entry(0)], { mail_intake: null }), seq: 2 }),
  );
  assert.doesNotMatch(unknown, /取り込んでいます|止めています/u);
});

test('importing a file is one of the ways to add records, and the last result is shown with its note', () => {
  const none = panel({ view: view([entry(0)]), seq: 2 });
  // 取り込みは「記録を足す」のメニューの項目（家計簿の欄にいつも出すボタン・説明にしない）。
  assert.equal(buttons(none).includes('ファイルを選んで取り込む'), false);
  assert.doesNotMatch(text(none), /入出金履歴の CSV を取り込みます/u);
  assert(buttons(none).includes('記録を足す'));
  const done = text(
    panel({
      view: view([entry(0)], {
        last_import: {
          outcome: 'done',
          created: 3,
          duplicate: 0,
          matched: 1,
          rejected: 0,
          skipped: 0,
          rules_learned: 0,
        },
      }),
      seq: 2,
    }),
  );
  assert.match(done, /取り込みました（新しく記録\u00a03\u00a0件/u);
  assert.match(done, /二重に記録しません/u);
  // 取り込んでいる間はそう出す。読めていなければ「記録を足す」を出さない。
  assert.match(
    text(panel({ view: view([entry(0)]), seq: 2, busy: 'import' })),
    /取り込んでいます…/u,
  );
  assert.equal(buttons(panel({})).includes('記録を足す'), false);
});

test('the export panel opens from the heading menu, always warns that the file is plain text, offers the periods, and shows the last result', () => {
  // 閉じている間は見出しの「…」だけ（書き出しのボタン・期間の選択を出さない）。
  const closed = panel({ view: view([entry(0)]), seq: 2 });
  assert(labels(closed).includes('家計簿のほかの操作'));
  assert.equal(buttons(closed).includes('保存先を選んで書き出す'), false);
  const none = panel({ view: view([entry(0)]), seq: 2 }, { exportOpen: true });
  assert(buttons(none).includes('保存先を選んで書き出す'));
  // 暗号化せずに入ることは、書き出しの面にいつも出す（「詳しく」に畳まない。記号 ⚠ と文言）。
  const warning = /<p data-export-warning=""[^>]*>(.*?)<\/p>/u.exec(none);
  assert.ok(warning);
  assert.match(
    text(warning[1] ?? ''),
    /金額・店名・メモがそのまま（暗号化せず）入ります/u,
  );
  assert.match(warning[1] ?? '', /<svg/u);
  assert.equal(options(none).length, 4);
  for (const label of [
    '今出している月だけ',
    '直近 12\u00a0か月',
    '直近 36\u00a0か月',
    '直近 10\u00a0年（120\u00a0か月）',
  ])
    assert.match(text(none), new RegExp(label, 'u'));
  const saved = text(
    panel(
      {
        view: view([entry(0)], {
          last_export: {
            outcome: 'saved',
            months: 12,
            entries: 40,
            truncated_months: 0,
            unreadable: 0,
          },
        }),
        seq: 2,
      },
      { exportOpen: true },
    ),
  );
  assert.match(
    saved,
    /書き出しました（12\u00a0か月分、記録\u00a040\u00a0件）/u,
  );
  const incomplete = text(
    panel(
      {
        view: view([entry(0)], {
          last_export: {
            outcome: 'incomplete',
            months: 3,
            entries: 9,
            truncated_months: 1,
            unreadable: 0,
          },
        }),
        seq: 2,
      },
      { exportOpen: true },
    ),
  );
  assert.match(incomplete, /欠けたファイルになるので書き出しませんでした/u);
  // 書き出し中は面を閉じない（開いた形で始めなくても出す）。表示が変わり、注意も出したまま。
  const busy = panel({ view: view([entry(0)]), seq: 2, busy: 'export' });
  assert.match(busy, /書き出しています…/u);
  assert.match(busy, /data-export-warning=""/u);
  // 読めていなければ面も見出しの「…」も出さない。
  const unread = panel({}, { exportOpen: true });
  assert.doesNotMatch(text(unread), /保存先を選んで書き出す/u);
  assert(!labels(unread).includes('家計簿のほかの操作'));
});

test('the recurring block lists fixed costs with the monthly estimate, and says when there are none', () => {
  const html = text(
    panel({
      view: view([entry(0)], {
        recurring: {
          items: [
            {
              merchant: '合成モバイル',
              category: 'communication',
              typical_yen: 3000,
              months_seen: 4,
              last_on: '2030-11-03',
            },
          ],
          monthly_total_yen: 3000,
        },
      }),
      seq: 2,
    }),
  );
  assert.match(html, /定期の支出（固定費の目安）/u);
  // 見通しのまとまりの中。説明は要点の 1 文と「詳しく」。
  assert.match(html, /見通し/u);
  assert.match(html, /毎月決まって払っている支出です。/u);
  assert.match(html, /月の固定費の目安 +3,000\u00a0円/u);
  assert.match(html, /合成モバイル（通信費）/u);
  assert.match(html, /12\u00a0か月中\u00a04\u00a0か月/u);
  const none = text(
    panel({
      view: view([entry(0)], {
        recurring: { items: [], monthly_total_yen: 0 },
      }),
      seq: 2,
    }),
  );
  assert.match(none, /まだ定期の支出は見つかっていません。/u);
  // 読めていなければ出さない。
  assert.doesNotMatch(
    text(panel({ view: view([entry(0)]), seq: 2 })),
    /定期の支出/u,
  );
});

test('the bills block shows the month bills by company, amount and debit day apart from the spending total (ADR 0176)', () => {
  const html = text(
    panel({
      view: view([entry(0)], {
        bills: {
          items: [
            {
              ref: id(80),
              issuer: '合成カードA',
              amount_yen: 12345,
              due_on: '2030-11-10',
              delivery_unknown: false,
            },
            {
              ref: id(81),
              issuer: '合成カードB',
              amount_yen: 3000,
              due_on: '2030-11-27',
              delivery_unknown: false,
            },
          ],
          total_yen: 15345,
          unreadable: 1,
          truncated: true,
        },
      }),
      seq: 2,
    }),
  );
  assert.match(html, /請求予定/u);
  assert.match(html, /見通し/u);
  // 要点の 1 文はいつも出し、支出の合計に入れない理由は「詳しく」の中（隠れていても文はある）。
  assert.match(html, /この月の引き落とし予定です。/u);
  assert.match(html, /支出の合計・予算・定期の支出には入れていません/u);
  assert.match(html, /請求予定の合計 +15,345\u00a0円/u);
  assert.match(
    html,
    /合成カードA *12,345\u00a0円 ・ 引き落とし\u00a011\u00a0月\u00a010\u00a0日/u,
  );
  assert.match(
    html,
    /合成カードB *3,000\u00a0円 ・ 引き落とし\u00a011\u00a0月\u00a027\u00a0日/u,
  );
  assert.match(html, /読めない請求予定が\u00a01\u00a0件あります/u);
  assert.match(html, /請求予定が多いため、一部だけを出しています。/u);
  // 支出の合計は記録の値のまま（請求予定を足さない）。
  assert.doesNotMatch(html, /16,625/u);
  const none = text(
    panel({
      view: view([entry(0)], {
        bills: { items: [], total_yen: 0, unreadable: 0, truncated: false },
      }),
      seq: 2,
    }),
  );
  assert.match(none, /この月に引き落とされる請求予定はありません。/u);
  assert.doesNotMatch(none, /請求予定の合計/u);
  // 読めていなければ出さない。
  assert.doesNotMatch(
    text(panel({ view: view([entry(0)]), seq: 2 })),
    /請求予定/u,
  );
});

test('each bill row has a delete button that asks once in the screen; an unknown result disables the row (ADR 0179)', () => {
  const bill = (n: number, delivery_unknown = false) => ({
    ref: id(n),
    issuer: `合成カード${String(n)}`,
    amount_yen: 1000 + n,
    due_on: '2030-11-10',
    delivery_unknown,
  });
  const bills = (items: ReturnType<typeof bill>[]) => ({
    items,
    total_yen: items.reduce((sum, item) => sum + item.amount_yen, 0),
    unreadable: 0,
    truncated: false,
  });
  const plain = panel({
    view: view([entry(0)], { bills: bills([bill(80), bill(81)]) }),
    seq: 2,
  });
  // 請求予定の行ごとに「…」があり、その中に「消す」（いつも出すボタンにしない）。
  assert.equal(buttons(plain).filter((label) => label === '消す').length, 0);
  assert(
    labels(plain).includes(
      'ほかの操作（合成カード80 引き落とし\u00a011\u00a0月\u00a010\u00a0日）',
    ),
  );
  assert.doesNotMatch(text(plain), /この請求予定を消しますか。/u);
  // 押すと、その行の中で一度だけ問う。問っている行の「消す」は確かめの中のボタンだけになる。
  const asking = panel({
    view: view([entry(0)], { bills: bills([bill(80), bill(81)]) }),
    seq: 2,
    confirmingBill: id(80),
  });
  assert.match(
    text(asking),
    /この請求予定を消しますか。消した請求予定は請求予定の一覧と合計から外れ、同じメールからは作り直しません。/u,
  );
  assert.deepEqual(
    buttons(asking).filter((label) => label === 'やめる' || label === '消す'),
    ['やめる', '消す'],
  );
  // 確かめの枠は危険を示す色（FRAME_DANGER）。問っている行の「…」は出さない。
  assert.match(
    asking,
    /role="group" aria-label="消す" class="[^"]*border-danger-soft-foreground/u,
  );
  assert(
    !labels(asking).includes(
      'ほかの操作（合成カード80 引き落とし\u00a011\u00a0月\u00a010\u00a0日）',
    ),
  );
  // 送っている間は「消しています…」で、押せない。
  const sending = panel({
    view: view([entry(0)], { bills: bills([bill(80)]) }),
    seq: 2,
    confirmingBill: id(80),
    busy: id(80),
  });
  assert.match(text(sending), /消しています…/u);
  // 結果が分からない行は「消す」を出さない。
  const unknown = panel({
    view: view([entry(0)], { bills: bills([bill(80, true)]) }),
    seq: 2,
  });
  assert.match(text(unknown), /消した結果を確認できませんでした/u);
  assert(!labels(unknown).some((label) => label.includes('合成カード80')));
  // 請求予定の ID・内容版は画面に来ない（参照だけ）。
  assert.doesNotMatch(plain, /content_revision|bill_id/u);
});

test('the month shows the budget left and warns only for the categories over budget; the editor lists the expense categories', () => {
  const over = panel({
    view: view([entry(0)], {
      budget: {
        items: [
          { category: 'food', budget_yen: 1000 },
          { category: 'utilities', budget_yen: 12000 },
        ],
        total_budget_yen: 13000,
      },
    }),
    seq: 2,
  });
  const html = text(over);
  // 予算の残りは予算を決めた分類だけで数える（13,000 − 1,280 = 11,720）。
  assert.match(html, /予算の残り +11,720\u00a0円 +予算 13,000\u00a0円/u);
  // 超えた分類だけ ⚠ で出す（食費は 280 円の超過。水道・光熱費は超えていないので警告しない）。
  const warned = /<ul aria-label="予算を超えた分類"[^>]*>(.*?)<\/ul>/u.exec(
    over,
  );
  assert.ok(warned);
  assert.match(
    text(warned[1] ?? ''),
    /食費が予算を超えています +1,280\u00a0円 \/ 1,000\u00a0円/u,
  );
  assert.doesNotMatch(warned[1] ?? '', /水道・光熱費/u);
  // 分類ごとの支出には、予算のある分類に予算を添える。
  assert.match(html, /食費 +1,280\u00a0円 +\/ 1,000\u00a0円/u);
  assert.match(over, /data-category="food" data-over="true"/u);
  // 合計で予算を超えたときは残りの代わりに超過を出す。
  const totalOver = text(
    panel({
      view: view([entry(0)], {
        budget: {
          items: [{ category: 'food', budget_yen: 1000 }],
          total_budget_yen: 1000,
        },
      }),
      seq: 2,
    }),
  );
  assert.match(totalOver, /予算の残り +280\u00a0円の超過/u);
  // 予算を決めていなければ「残り」を出さない（推測で見せない）。家計簿の欄には予算を決めるボタンを置かない（ADR 0213）。
  const withLink = render(
    <HouseholdPanel
      state={{
        ...INITIAL_HOUSEHOLD_STATE,
        view: view([entry(0)], { budget: { items: [], total_budget_yen: 0 } }),
        seq: 2,
      }}
      actions={ACTIONS}
      now={NOW}
    />,
  );
  assert.equal(buttons(withLink).includes('予算を決める'), false);
  assert.doesNotMatch(text(withLink), /予算の残り/u);
  const empty = settings({
    view: view([entry(0)], { budget: { items: [], total_budget_yen: 0 } }),
    seq: 2,
  });
  assert.match(text(empty), /まだ予算を決めていません。/u);
  assert(buttons(empty).includes('予算を決める'));
  // 設定のページでは今の予算を分類ごとに出す。
  assert.match(
    text(
      settings({
        view: view([entry(0)], {
          budget: {
            items: [{ category: 'food', budget_yen: 1000 }],
            total_budget_yen: 1000,
          },
        }),
        seq: 2,
      }),
    ),
    /分類ごとの予算 .*食費 +1,000\u00a0円/su,
  );
  const editing = settings({
    view: view([entry(0)], {
      budget: {
        items: [{ category: 'food', budget_yen: 1000 }],
        total_budget_yen: 1000,
      },
    }),
    seq: 2,
    editingBudget: true,
  });
  assert.equal((editing.match(/<input /gu) ?? []).length, 18);
  assert.match(editing, /id="household-budget-food"[^>]*value="1000"/u);
  assert(buttons(editing).includes('予算を保存する'));
  // 読めていなければ出さない。
  assert.doesNotMatch(text(panel({ view: view([entry(0)]), seq: 2 })), /予算/u);
  assert.doesNotMatch(text(panel({})), /予算/u);
  assert.doesNotMatch(
    text(settings({ view: view([entry(0)]), seq: 2 })),
    /予算/u,
  );
});

test('the one primary "add a record" opens the manual form, and the form lists the fields', () => {
  const closed = panel({ view: view([entry(0)]), seq: 2 });
  assert(buttons(closed).includes('記録を足す'));
  assert.equal(buttons(closed).includes('記録を手で足す'), false);
  const open = panel({ view: view([entry(0)]), seq: 2, adding: true });
  for (const id of ['amount', 'date', 'time', 'merchant', 'memo', 'payment'])
    assert.match(open, new RegExp(`id="household-add-${id}"`, 'u'));
  assert.match(open, /id="household-add-direction"/u);
  assert(buttons(open).includes('足す'));
  assert.match(text(open), /カード番号・口座番号は入れないでください/u);
  // 欄を開いている間は「記録を足す」を押せない（二つ目の欄を開かない）。
  assert.match(
    open,
    /<button[^>]*disabled[^>]*data-household-add=""|<button[^>]*data-household-add=""[^>]*disabled/u,
  );
});

test('the add form opened from a conversation candidate holds its values and says nothing is recorded yet', () => {
  const html = panel({
    view: view([entry(0)]),
    seq: 2,
    adding: true,
    addPrefill: {
      direction: 'expense',
      amount: '500',
      date: '2030-11-26',
      time: '',
      category: 'uncategorized',
      merchant: 'コンビニ',
      memo: '',
      payment: '現金',
    },
  });
  assert.match(html, /id="household-add-amount"[^>]*value="500"/u);
  assert.match(html, /id="household-add-date"[^>]*value="2030-11-26"/u);
  assert.match(html, /id="household-add-merchant"[^>]*value="コンビニ"/u);
  assert.match(html, /id="household-add-payment"[^>]*value="現金"/u);
  assert.match(
    text(html),
    /会話の一言から読んだ値を入れました。まだ記録していません。/u,
  );
  assert.doesNotMatch(text(html), /カード番号・口座番号は入れないでください/u);
  assert(buttons(html).includes('足す'));
});

test('the add form opened from an income candidate is set to income with the income category and the source in the memo', () => {
  const html = panel({
    view: view([entry(0)]),
    seq: 2,
    adding: true,
    addPrefill: {
      direction: 'income',
      amount: '250000',
      date: '2030-11-25',
      time: '',
      category: 'income',
      merchant: '',
      memo: '給料',
      payment: '',
    },
  });
  assert.match(
    html,
    /<select id="household-add-direction"[^>]*>[^]*?<option value="income" selected="">収入<\/option>/u,
  );
  // 収入の分類は「収入」だけなので、分類の選択は押せない。
  assert.match(
    html,
    /<select id="household-add-category"[^>]*disabled=""[^>]*><option value="income" selected="">収入<\/option><\/select>/u,
  );
  assert.match(html, /id="household-add-amount"[^>]*value="250000"/u);
  assert.match(html, /id="household-add-date"[^>]*value="2030-11-25"/u);
  assert.match(html, /id="household-add-memo"[^>]*value="給料"/u);
  assert.match(html, /id="household-add-merchant"[^>]*value=""/u);
  assert.match(
    text(html),
    /会話の一言から読んだ値を、収入として入れました。まだ記録していません。/u,
  );
  assert.doesNotMatch(text(html), /分類を選んでから/u);
});

test('the note of the form opened from a conversation candidate follows the current direction, not the candidate', () => {
  // 欄の頭の説明は今の入力の向きから選ぶ。収入の候補で開いた後に向きを支出へ変えたら、支出の説明になる
  // （向きを変える操作そのものは HouseholdPanel.dom.test.tsx で確かめる）。
  assert.equal(
    addFromConversationNote('income'),
    '会話の一言から読んだ値を、収入として入れました。まだ記録していません。向き・金額・日付・メモを確かめてから「足す」を押してください。',
  );
  assert.equal(
    addFromConversationNote('expense'),
    '会話の一言から読んだ値を入れました。まだ記録していません。金額・日付・店名を確かめ、分類を選んでから「足す」を押してください。',
  );
  assert.equal(
    addFromConversationNote('transfer'),
    '会話の一言から読んだ値を入れました。まだ記録していません。向きは振替です。金額・日付を確かめてから「足す」を押してください。',
  );
  // 候補の向きが支出でも、入力の向きが振替なら振替の説明を出す（候補の向きでは選ばない）。
  const html = panel({
    view: view([entry(0)]),
    seq: 2,
    adding: true,
    addPrefill: {
      direction: 'transfer',
      amount: '30000',
      date: '2030-11-26',
      time: '',
      category: 'transfer',
      merchant: '',
      memo: '',
      payment: '',
    },
  });
  assert.match(text(html), /向きは振替です。/u);
  assert.doesNotMatch(text(html), /収入として入れました/u);
  assert.doesNotMatch(text(html), /分類を選んでから/u);
});

test('rows that look like the same purchase from two sources are marked, and the list says so', () => {
  const html = text(
    panel({
      view: view([
        entry(0),
        entry(1, { source_kind: 'manual', merchant: '合成の食堂（手入力）' }),
        entry(2, { amount_yen: 999 }),
      ]),
      seq: 2,
    }),
  );
  assert.match(html, /同じ日・同じ金額の記録が別の出所からも入っています/u);
  assert.equal((html.match(/重なっているかもしれません/gu) ?? []).length, 2);
  const single = text(
    panel({ view: view([entry(0), entry(2, { amount_yen: 999 })]), seq: 2 }),
  );
  assert.doesNotMatch(single, /重なっているかもしれません/u);
});

test('each row offers to edit its content from its more menu; the edit form is opened in the row with the current values and a fixed direction', () => {
  const closed = panel({ view: view([entry(0)]), seq: 2 });
  assert(
    labels(closed).includes(
      'ほかの操作（11\u00a0月\u00a03\u00a0日 12:34 合成の食堂）',
    ),
  );
  assert.doesNotMatch(closed, /household-edit-/u);
  const open = panel({ view: view([entry(0)]), seq: 2, editing: id(0) });
  const prefix = `household-edit-${id(0)}`;
  for (const name of ['amount', 'date', 'time', 'merchant', 'memo', 'payment'])
    assert.match(open, new RegExp(`id="${prefix}-${name}"`, 'u'));
  // 今の値が入っている。
  assert.match(open, new RegExp(`id="${prefix}-amount"[^>]*value="1280"`, 'u'));
  assert.match(
    open,
    new RegExp(`id="${prefix}-date"[^>]*value="2030-11-03"`, 'u'),
  );
  assert.match(open, new RegExp(`id="${prefix}-time"[^>]*value="12:34"`, 'u'));
  assert.match(
    open,
    new RegExp(`id="${prefix}-merchant"[^>]*value="合成の食堂"`, 'u'),
  );
  // 向きは変えられない。
  assert.match(
    open,
    new RegExp(`<select id="${prefix}-direction"[^>]*disabled`, 'u'),
  );
  assert.match(text(open), /向きは変えられません/u);
  assert(buttons(open).includes('直す'));
  assert(buttons(open).includes('やめる'));
  // 手入力の欄とは別の id（重ならない）。
  assert.doesNotMatch(open, /id="household-add-amount"/u);
});

test('the edit form shows the sending state, and a row whose result is unknown offers no edit', () => {
  const sending = panel({
    view: view([entry(0)]),
    seq: 2,
    editing: id(0),
    busy: id(0),
  });
  assert(buttons(sending).includes('直しています…'));
  const unknown = panel({
    view: view([entry(0, { delivery_unknown: true })]),
    seq: 2,
  });
  assert(!labels(unknown).some((label) => label.startsWith('ほかの操作（11')));
  // 送っている間は、ほかの行の分類を変えられない（札だけになる）。「…」の項目が押せないことは DOM の試験で確かめる。
  const other = panel({
    view: view([entry(0), entry(1, { amount_yen: 300 })]),
    seq: 2,
    busy: id(0),
  });
  assert.equal((other.match(/data-category-chip="fixed"/gu) ?? []).length, 2);
});

// --- レシートの写真の読み取り（ADR 0177） ---

const RECEIPT_CANDIDATE = {
  amount_yen: 1280,
  occurred_on: '2030-11-04',
  occurred_time: '12:34',
  merchant: '合成の商店',
  payment: '現金',
};

test('the receipt setting lives in the settings; while off it offers only to turn it on, and nothing when unavailable', () => {
  const off = settings({ view: view([entry(0)]), seq: 2 });
  assert.match(text(off), /外部のモデルへ送る\s*○\s*切/u);
  assert(buttons(off).includes('送る設定にする'));
  assert.equal(buttons(off).includes('写真を選んで読む'), false);
  // 切のときの説明は要点の 1 文と「詳しく」（ADR 0213）。
  assert.match(text(off), /利用料がかかります/u);
  assert.match(off, /data-more-text=""/u);
  // 家計簿の欄は、読み取りのボタンも設定の切り替えも出さない（読み取りは「記録を足す」のメニューの項目。切の間は押せず、
  // 理由を補足に出す。household-state の試験と DOM の試験）。
  const offPanel = panel({ view: view([entry(0)]), seq: 2 });
  assert.equal(buttons(offPanel).includes('送る設定にする'), false);
  assert.equal(buttons(offPanel).includes('写真を選んで読む'), false);
  const on = settings({
    view: view([entry(0)], { receipt_reading: 'on' }),
    seq: 2,
  });
  assert.match(text(on), /外部のモデルへ送る\s*●\s*入/u);
  assert.match(text(on), /選んだ写真 1\s枚だけを外部のモデルへ送ります/u);
  assert(buttons(on).includes('送らない設定にする'));
  // 読み取りは家計簿の欄の操作（設定ではない）。「記録を足す」のメニューから読み、読んでいる間は外部のモデルで読んで
  // いることをボタンの横に出す。
  const onPanel = panel({
    view: view([entry(0)], { receipt_reading: 'on' }),
    seq: 2,
  });
  assert(buttons(onPanel).includes('記録を足す'));
  assert.equal(buttons(onPanel).includes('送らない設定にする'), false);
  const reading = panel({
    view: view([entry(0)], { receipt_reading: 'on' }),
    seq: 2,
    busy: 'receipt',
  });
  assert.match(
    reading,
    /<span role="status"[^>]*>レシートの写真を外部のモデルで読んでいます…<\/span>/u,
  );
  const unavailable = settings({
    view: view([entry(0)], { receipt_reading: 'unavailable' }),
    seq: 2,
  });
  // 使えないことは短い語で、理由は「詳しく」の中（ADR 0216）。
  assert.match(text(unavailable), /外部のモデルへ送る\s*○\s*使えません/u);
  assert.match(text(unavailable), /詳しく.*写真の読み取りの口がないため/su);
  assert.equal(buttons(unavailable).includes('送る設定にする'), false);
  assert.equal(buttons(unavailable).includes('写真を選んで読む'), false);
});

test('a receipt candidate is shown as values to open in the form, with no record made', () => {
  const html = panel({
    view: view([entry(0)], { receipt_reading: 'on' }),
    seq: 2,
    receipt: {
      outcome: 'candidate',
      candidate: RECEIPT_CANDIDATE,
      reasons: [],
    },
  });
  const plain = text(html).replace(/\s+/gu, ' ');
  assert.match(plain, /支出 1,280 円・合成の商店・現金・11 月 4 日/u);
  assert.match(plain, /まだ記録していません。/u);
  assert(buttons(html).includes('家計簿の入力欄で開く'));
  assert(buttons(html).includes('閉じる'));
  // 手入力の欄を開いている間は開けない。
  const busy = panel({
    view: view([entry(0)], { receipt_reading: 'on' }),
    seq: 2,
    adding: true,
    receipt: {
      outcome: 'candidate',
      candidate: RECEIPT_CANDIDATE,
      reasons: [],
    },
  });
  assert.match(text(busy), /別の記録を足している途中のため、今は開けません/u);
  // 入力欄をレシートの候補で開いたときの説明。
  const form = panel({
    view: view([entry(0)], { receipt_reading: 'on' }),
    seq: 2,
    adding: true,
    addFromReceipt: true,
    addPrefill: {
      direction: 'expense',
      amount: '1280',
      date: '2030-11-04',
      time: '12:34',
      category: 'uncategorized',
      merchant: '合成の商店',
      memo: '',
      payment: '現金',
    },
  });
  assert.match(
    text(form),
    /レシートの写真から読んだ値を入れました。まだ記録していません。/u,
  );
  assert.match(form, /id="household-add-amount"[^>]*value="1280"/u);
});

test('a reading that was not a candidate says why and offers no form', () => {
  const html = panel({
    view: view([entry(0)], { receipt_reading: 'on' }),
    seq: 2,
    receipt: {
      outcome: 'not_candidate',
      candidate: null,
      reasons: ['items_total_mismatch'],
    },
  });
  assert.match(text(html), /品目の金額の和が合計と合わなかったため/u);
  assert.equal(buttons(html).includes('家計簿の入力欄で開く'), false);
  assert(buttons(html).includes('閉じる'));
});
