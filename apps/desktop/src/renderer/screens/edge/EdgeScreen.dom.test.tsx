// Edge 表示（ADR 0212）を happy-dom に React で実際に描いて確かめる。確かめること: ロック中・確認中・未登録は中身を
// 描かない、未接続・読み込み中・読めないは「ありません」と言わない、横長・縦長の配置の印、気づきの 3 つの操作と保存モードの
// 切り替え・停止・閉じる・Buddy の窓を開くが渡した操作を呼ぶ、止めている間は停止のボタンを出さない。期待値は手で書いた
// （合成の値）。本物のブラウザ・Electron の窓ではない（見た目はビルドした画面を Chromium で描いて確かめた。ADR 0212）。
import { happy } from '../../test-support/happy-dom.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { StorageMode } from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import type {
  EdgeBoard,
  EdgeCandidateTile,
  EdgeHouseholdTile,
} from '../../state/edge-state.js';
import { edgeLayoutFor } from '../../state/edge-state.js';
import { storageModeControlView } from '../../state/storage-mode-state.js';
import { EdgeScreen } from './EdgeScreen.js';
import type { EdgeActions, EdgeScreenProps } from './EdgeScreen.js';

after(async () => {
  await happy.happyDOM.close();
});

const REF_A = '00000000-0000-4000-8000-00000000000a';
const REF_B = '00000000-0000-4000-8000-00000000000b';

const READY_BOARD: EdgeBoard = {
  kind: 'ready',
  live: true,
  io: { tone: 'success', mark: 'dot', text: '受付中' },
  hub: { tone: 'success', mark: 'dot', text: '接続中' },
  stopped: false,
};

const CANDIDATES: EdgeCandidateTile = {
  kind: 'ready',
  stale: false,
  newCount: 2,
  openCount: 3,
  more: 1,
  notice: null,
  rows: [
    {
      ref: REF_A,
      title: '合成の気づき A',
      kind: 'メールの期限',
      due: '今日 18:00',
      today: true,
      isNew: true,
      canOpen: true,
      canSnooze: true,
      canDismiss: true,
      busy: false,
      held: false,
    },
    {
      ref: REF_B,
      title: '合成の気づき B',
      kind: '返信の依頼',
      due: '12/9',
      today: false,
      isNew: false,
      canOpen: false,
      canSnooze: true,
      canDismiss: true,
      busy: false,
      held: true,
    },
  ],
};

const HOUSEHOLD: EdgeHouseholdTile = {
  kind: 'ready',
  stale: false,
  monthLabel: '12月',
  expense: 48230,
  income: 0,
  entryCount: 23,
  budget: {
    kind: 'set',
    budget: 65000,
    spent: 48230,
    remaining: 16770,
    ratio: 48230 / 65000,
    over: 0,
  },
};

const STATUS = {
  visibility: 'shown',
  lock_state: 'unlocked',
  stop_scope: 'none',
  input_permitted: true,
  io_epoch: '1',
  voice_state: null,
  hub_connection: 'connected',
  hub_last_confirmed_at: null,
  display_target: null,
  storage_mode: 'normal',
  budget_held: null,
  safety_stopped: null,
} as const;

function recorder() {
  const calls: string[] = [];
  const actions: EdgeActions = {
    open: (ref) => calls.push(`open ${ref}`),
    snooze: (ref) => calls.push(`snooze ${ref}`),
    dismiss: (ref) => calls.push(`dismiss ${ref}`),
    reloadCandidates: () => calls.push('reload candidates'),
    reloadHousehold: () => calls.push('reload household'),
    changeStorageMode: (mode: StorageMode) => calls.push(`mode ${mode}`),
    stop: () => calls.push('stop'),
    showMain: () => calls.push('show main'),
    close: () => calls.push('close'),
  };
  return { calls, actions };
}

function mount(props: EdgeScreenProps) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <AppProviders>
        <EdgeScreen {...props} />
      </AppProviders>,
    ),
  );
  const button = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) =>
        node.getAttribute('aria-label') === name || node.textContent === name,
    );
  const cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  return { host, button, cleanup };
}

function props(over: Partial<EdgeScreenProps> = {}): EdgeScreenProps {
  return {
    layout: edgeLayoutFor(2560, 720),
    board: READY_BOARD,
    clock: { time: '15:04', date: '12月1日（火）' },
    candidates: CANDIDATES,
    household: HOUSEHOLD,
    storage: storageModeControlView(STATUS),
    storageMessage: null,
    voice: { tone: 'neutral', mark: 'circle', text: '呼びかけ待ち' },
    actions: recorder().actions,
    ...over,
  };
}

test('locked, starting and unpaired boards draw only the clock and the state', () => {
  for (const board of [
    { kind: 'locked', unknown: false },
    { kind: 'locked', unknown: true },
    { kind: 'starting' },
    { kind: 'unpaired' },
  ] as const) {
    const { calls, actions } = recorder();
    const view = mount(props({ board, actions }));
    const text = view.host.textContent ?? '';
    assert.ok(text.includes('15:04'));
    assert.ok(!text.includes('合成の気づき'), board.kind);
    assert.ok(!text.includes('48,230'), board.kind);
    assert.equal(
      view.host.querySelector('[data-edge-tile="edge-candidates"]'),
      null,
    );
    assert.equal(
      view.host
        .querySelector('[data-edge-held]')
        ?.getAttribute('data-edge-held'),
      board.kind,
    );
    // 閉じるは押せる。Buddy の窓を開くは未登録のときだけ（登録は Buddy の窓で行う）。
    act(() => view.button('Edge の表示を閉じる')?.click());
    assert.deepEqual(calls, ['close']);
    assert.equal(
      view.button('Buddy の窓を開く') !== undefined,
      board.kind === 'unpaired',
      board.kind,
    );
    view.cleanup();
  }
});

test('offline, loading and unread tiles say why, never "none"', () => {
  for (const [candidates, household, expected] of [
    [
      { kind: 'offline' },
      { kind: 'offline' },
      '本体に接続していないため、読めません',
    ],
    [{ kind: 'loading' }, { kind: 'loading' }, '読み込んでいます…'],
    [
      { kind: 'unavailable', notice: null },
      { kind: 'unavailable', notice: null },
      'まだ読めていません',
    ],
  ] as const) {
    const { calls, actions } = recorder();
    const view = mount(props({ candidates, household, actions }));
    const text = view.host.textContent ?? '';
    assert.ok(text.includes(expected), expected);
    assert.ok(!text.includes('ありません'), expected);
    assert.equal(view.host.querySelector('[data-edge-empty]'), null);
    if (candidates.kind === 'unavailable') {
      const retries = [...view.host.querySelectorAll('button')].filter(
        (node) => node.textContent === '読み直す',
      );
      assert.equal(retries.length, 2);
      act(() => retries.forEach((node) => node.click()));
      assert.deepEqual(calls, ['reload candidates', 'reload household']);
    }
    view.cleanup();
  }
});

test('the hub saying zero is the only time the tile says there is nothing', () => {
  const view = mount(
    props({
      candidates: {
        ...CANDIDATES,
        newCount: 0,
        openCount: 0,
        rows: [],
        more: 0,
      },
    }),
  );
  assert.ok(view.host.querySelector('[data-edge-empty]'));
  assert.ok((view.host.textContent ?? '').includes('今は気づきはありません。'));
  view.cleanup();
});

test('the ready board shows counts and totals and passes the presses through', async () => {
  const { calls, actions } = recorder();
  const view = mount(props({ actions }));
  const host = view.host;
  assert.equal(
    host.querySelector('main')?.getAttribute('data-edge-layout'),
    'landscape',
  );
  const text = host.textContent ?? '';
  for (const expected of [
    '2件の新着',
    'まだ扱っていない 3\u00a0件',
    '今日 18:00',
    '合成の気づき A',
    'ほかに 1\u00a0件',
    '12月の家計簿',
    '48,230円',
    '収入 0\u00a0円・記録 23\u00a0件',
    '予算の残り',
    '16,770',
    '呼びかけ待ち',
  ])
    assert.ok(text.includes(expected), expected);
  assert.equal(host.querySelectorAll('[data-edge-new]').length, 1);
  assert.equal(
    host.querySelector('[data-edge-budget]')?.getAttribute('data-edge-budget'),
    'within',
  );
  await act(async () => view.button('開く: 合成の気づき A')?.click());
  await act(async () =>
    view.button('明日（同じ時刻）にもう一度知らせる: 合成の気づき A')?.click(),
  );
  await act(async () => view.button('今回は扱わない: 合成の気づき A')?.click());
  // 結果が分からない行は押せない。確認済みの行に「開く」は出ない。
  assert.equal(view.button('開く: 合成の気づき B'), undefined);
  assert.equal(
    view.button('今回は扱わない: 合成の気づき B')?.disabled ||
      view
        .button('今回は扱わない: 合成の気づき B')
        ?.getAttribute('aria-disabled') === 'true' ||
      view
        .button('今回は扱わない: 合成の気づき B')
        ?.hasAttribute('data-disabled'),
    true,
  );
  const modes = [
    ...host.querySelectorAll<HTMLButtonElement>('button[data-storage-mode]'),
  ];
  assert.deepEqual(
    modes.map((node) => [
      node.dataset['storageMode'],
      node.getAttribute('aria-pressed'),
    ]),
    [
      ['normal', 'true'],
      ['extended', 'false'],
      ['private', 'false'],
    ],
  );
  // 今の値を押しても送らない。
  await act(async () => modes[0]?.click());
  await act(async () => modes[2]?.click());
  await act(async () => view.button('この端末の声と入力を止める')?.click());
  await act(async () => view.button('Buddy の窓を開く')?.click());
  await act(async () => view.button('Edge の表示を閉じる')?.click());
  assert.deepEqual(calls, [
    `open ${REF_A}`,
    `snooze ${REF_A}`,
    `dismiss ${REF_A}`,
    'mode private',
    'stop',
    'show main',
    'close',
  ]);
  view.cleanup();
});

test('a stopped device has no stop button, an over budget shows the overrun, and portrait stacks', () => {
  const view = mount(
    props({
      layout: edgeLayoutFor(720, 2560),
      board: { ...READY_BOARD, stopped: true },
      household: {
        ...HOUSEHOLD,
        budget: {
          kind: 'set',
          budget: 30000,
          spent: 31200,
          remaining: -1200,
          ratio: 1,
          over: 1,
        },
      },
      actions: { ...recorder().actions, showMain: null },
    }),
  );
  const host = view.host;
  assert.equal(
    host.querySelector('main')?.getAttribute('data-edge-layout'),
    'portrait',
  );
  assert.equal(view.button('この端末の声と入力を止める'), undefined);
  assert.equal(view.button('Buddy の窓を開く'), undefined);
  const text = host.textContent ?? '';
  assert.ok(text.includes('止めています。再開は Buddy の窓で行います'));
  assert.ok(text.includes('予算の超過'));
  assert.ok(text.includes('1\u00a0つの分類で予算を超えています'));
  assert.equal(
    host.querySelector('[data-edge-budget]')?.getAttribute('data-edge-budget'),
    'over',
  );
  view.cleanup();
});
