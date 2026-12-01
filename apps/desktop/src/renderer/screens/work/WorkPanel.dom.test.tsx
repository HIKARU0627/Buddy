// 会話のページ（ADR 0213 の 2 段目）を happy-dom に React で実際に描き、メニューを開いて選ぶ操作を確かめる。
// 確かめること:
// - 確認待ちの行の「…」から「取り消す」を選ぶと、その行の参照で取消を 1 回だけ呼ぶ（main が OS の確認ダイアログを出す）。
//   結果が分からない行・送っている行には「…」を出さない・押せない（再送の入口を作らない）。
// - 入力欄の下の「…」から「話を区切る」を選ぶと区切りを 1 回だけ呼ぶ。記録しない会話の間は項目が押せず、理由を補足に出す。
// - 保存モードのメニューは 3 つを決まった順で出し、今の値に印を付ける。今の値を選んでも送らず、ほかを選ぶとその保存モード
//   だけを送る（表示は変えない。正本は中枢）。
// - 「内容を確認」で開いた確認は押した行の中にあり、確認の見出しへフォーカスが移る。閉じると元の「内容を確認」へ戻る。
// 期待値は手で書いた。本物のブラウザ・Electron の窓ではない。
import { happy } from '../../test-support/happy-dom.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import type {
  DesktopOperationEntry,
  DesktopOperationPreview,
  StorageMode,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import { INITIAL_WORK_STATE } from '../../state/work-state.js';
import type { WorkActions, WorkViewState } from '../../state/work-state.js';
import { storageModeControlView } from '../../state/storage-mode-state.js';
import { choose, menuItems, openMenu } from '../../test-support/menu.js';
import { WorkPanel } from './WorkPanel.js';

after(async () => {
  await happy.happyDOM.close();
});

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

const entry = (
  overrides: Partial<DesktopOperationEntry> = {},
): DesktopOperationEntry => ({
  ref: id(1),
  operation_kind: 'task.create',
  state: 'awaiting_approval',
  approval_state: 'none',
  allowed_actions: ['preview', 'approve', 'cancel'],
  result: null,
  state_revision: '1',
  delivery_unknown: false,
  headline: '牛乳を買う',
  detail: null,
  ...overrides,
});

function recorder() {
  const calls: string[] = [];
  const actions: WorkActions = {
    submit: () => calls.push('submit'),
    setDraft: () => undefined,
    preview: (ref) => calls.push(`preview:${ref}`),
    closePreview: () => calls.push('close'),
    approve: () => calls.push('approve'),
    cancel: (ref) => calls.push(`cancel:${ref}`),
    reconcile: (ref) => calls.push(`reconcile:${ref}`),
    retry: (ref) => calls.push(`retry:${ref}`),
    check: (ref) => calls.push(`check:${ref}`),
    dismissHouseholdCandidate: () => undefined,
    startSegment: () => calls.push('segment'),
    markBoundary: () => undefined,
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
  return { host, draw, cleanup, button };
}

const view = (mode: StorageMode | null) =>
  storageModeControlView({
    visibility: 'shown',
    lock_state: 'unlocked',
    stop_scope: 'none',
    input_permitted: true,
    io_epoch: '1',
    voice_state: null,
    hub_connection: 'connected',
    hub_last_confirmed_at: null,
    display_target: null,
    storage_mode: mode,
    budget_held: false,
    safety_stopped: false,
  });

test('the row more menu cancels that operation once; unknown rows get no more menu', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  try {
    await screen.draw(
      <WorkPanel
        state={INITIAL_WORK_STATE}
        actions={actions}
        operations={[
          entry(),
          entry({
            ref: id(2),
            headline: '請求書のお知らせ',
            state: 'unknown_held',
            allowed_actions: ['reconcile', 'cancel'],
          }),
          entry({ ref: id(3), headline: '届いたか', delivery_unknown: true }),
        ]}
        link="connected"
        stopped={false}
      />,
    );
    const trigger = screen.button('ほかの操作（牛乳を買う）');
    assert.ok(trigger);
    await openMenu(trigger);
    assert.deepEqual(
      menuItems().map((item) => item.textContent),
      ['取り消す'],
    );
    const cancel = menuItems()[0];
    assert.ok(cancel);
    await choose(cancel);
    assert.deepEqual(calls, [`cancel:${id(1)}`]);
    // 届いたか分からない行は、読み取りだけで確かめるボタンだけ（「…」を出さない）。
    assert.equal(screen.button('ほかの操作（届いたか）'), null);
    assert.ok(screen.button('状態を確かめる（届いたか）'));
    // 結果が分からない行（unknown_held）にも再送の入口はない（取消が許されていれば「…」の中だけ）。
    assert.doesNotMatch(screen.host.textContent ?? '', /再送|再試行/u);
  } finally {
    screen.cleanup();
  }
});

test('the row more menu cannot be opened while that row is being sent', async () => {
  const screen = mount();
  const { actions } = recorder();
  try {
    await screen.draw(
      <WorkPanel
        state={{ ...INITIAL_WORK_STATE, busy: [id(1)] }}
        actions={actions}
        operations={[entry()]}
        link="connected"
        stopped={false}
      />,
    );
    assert.equal(screen.button('ほかの操作（牛乳を買う）')?.disabled, true);
  } finally {
    screen.cleanup();
  }
});

test('the conversation more menu splits the talk once, and says why it cannot while private', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  try {
    await screen.draw(
      <WorkPanel
        state={INITIAL_WORK_STATE}
        actions={actions}
        operations={[]}
        link="connected"
        stopped={false}
        segment="available"
      />,
    );
    const trigger = screen.button('会話のほかの操作');
    assert.ok(trigger);
    await openMenu(trigger);
    const items = menuItems();
    assert.equal(items.length, 1);
    assert.match(items[0]?.textContent ?? '', /^話を区切る/u);
    assert.match(
      items[0]?.textContent ?? '',
      /ここから新しい話として扱います。/u,
    );
    const split = items[0];
    assert.ok(split);
    await choose(split);
    assert.deepEqual(calls, ['segment']);
    await screen.draw(
      <WorkPanel
        state={INITIAL_WORK_STATE}
        actions={actions}
        operations={[]}
        link="connected"
        stopped={false}
        segment="private"
      />,
    );
    const again = screen.button('会話のほかの操作');
    assert.ok(again);
    await openMenu(again);
    const blocked = menuItems()[0];
    assert.ok(blocked);
    assert.equal(blocked.getAttribute('aria-disabled'), 'true');
    assert.match(
      blocked.textContent ?? '',
      /記録しない会話の間は区切りません。記録しない会話を終えると、新しい区切りになります。/u,
    );
    await choose(blocked);
    assert.deepEqual(calls, ['segment']);
  } finally {
    screen.cleanup();
  }
});

test('the storage mode menu lists the three modes in order and sends only a different one', async () => {
  const screen = mount();
  const sent: StorageMode[] = [];
  const { actions } = recorder();
  try {
    await screen.draw(
      <WorkPanel
        state={INITIAL_WORK_STATE}
        actions={actions}
        operations={[]}
        link="connected"
        stopped={false}
        storage={{
          view: view('extended'),
          message: null,
          onChange: (mode) => sent.push(mode),
        }}
      />,
    );
    const trigger = screen.button('保存モード: 継続相談（30 日）（変える）');
    assert.ok(trigger);
    await openMenu(trigger);
    const items = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    ];
    assert.deepEqual(
      items.map((item) => [
        item.getAttribute('data-storage-mode'),
        item.getAttribute('aria-checked'),
      ]),
      [
        ['normal', 'false'],
        ['extended', 'true'],
        ['private', 'false'],
      ],
    );
    const current = items[1];
    assert.ok(current);
    await choose(current);
    assert.deepEqual(sent, []);
    await openMenu(trigger);
    const privateItem = document.querySelector<HTMLElement>(
      '[role="menuitemradio"][data-storage-mode="private"]',
    );
    assert.ok(privateItem);
    await choose(privateItem);
    assert.deepEqual(sent, ['private']);
    // 押しても表示は変えない（中枢の値の通知で変わる）。
    assert.ok(screen.button('保存モード: 継続相談（30 日）（変える）'));
  } finally {
    screen.cleanup();
  }
});

const preview: DesktopOperationPreview = {
  preview_ref: id(0x20),
  operation_kind: 'mail.labels.change',
  service: 'mock',
  target: 'mail-001',
  fields: [{ field: 'labels_add', values: ['follow-up'] }],
  account_label: 'user@example.com',
  target_detail: {
    subject: '来週の打ち合わせ',
    sender: 'sato@example.com',
    received_at: '2026-10-04T18:30:00+09:00',
  },
  approvable: true,
};

test('the confirmation opens inside the pressed row, takes the focus and gives it back when closed', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  const operations = [entry(), entry({ ref: id(2), headline: 'パンを買う' })];
  const draw = (state: WorkViewState) =>
    screen.draw(
      <WorkPanel
        state={state}
        actions={actions}
        operations={operations}
        link="connected"
        stopped={false}
      />,
    );
  try {
    await draw(INITIAL_WORK_STATE);
    const open = screen.button('内容を確認（パンを買う）');
    assert.ok(open);
    await act(async () => open.click());
    assert.deepEqual(calls, [`preview:${id(2)}`]);
    await draw({
      ...INITIAL_WORK_STATE,
      preview: { ref: id(2), seq: 1, preview, approving: false },
    });
    const heading = document.getElementById('preview-heading');
    assert.ok(heading);
    assert.equal(document.activeElement, heading);
    // 確認は 2 行目の中にある（1 行目と一覧の上には出さない）。
    const rows = [...screen.host.querySelectorAll('li[data-operation-row]')];
    assert.equal(rows[1]?.contains(heading), true);
    assert.equal(rows[0]?.querySelector('[data-preview]'), null);
    // 承認するのボタンは 1 つ（押すと main が OS の確認ダイアログを 1 回出す）。
    const approve = [...screen.host.querySelectorAll('button')].filter(
      (button) => button.textContent === '承認する',
    );
    assert.equal(approve.length, 1);
    await draw(INITIAL_WORK_STATE);
    assert.equal(
      document.activeElement,
      screen.button('内容を確認（パンを買う）'),
    );
  } finally {
    screen.cleanup();
  }
});
