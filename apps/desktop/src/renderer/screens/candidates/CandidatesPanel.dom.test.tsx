// 気づきの行の操作（ADR 0213 の 2 段目。UI 監査の M2）を happy-dom に React で実際に描いて確かめる。
// 確かめること: 行の「…」のメニューから選んだ再通知（明日・来週・日時を指定）と「今回は扱わない」が、その行の参照で 1 回だけ
// 呼ばれること。根拠の開閉は 1 回の押下で取り直して開き（ADR 0201）、開いている間に押すと閉じること。自動で行った操作の
// 「取り消す」は行に見えるまま（メニューに入れない）。結果が分からない行には「…」も「開く」も出さないこと。
// 期待値は手で書いた。本物のブラウザ・Electron の窓ではない。
import { happy } from '../../test-support/happy-dom.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import type {
  DesktopCandidateEntry,
  DesktopCandidateView,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import { INITIAL_CANDIDATE_STATE } from '../../state/candidate-state.js';
import type {
  CandidateActions,
  CandidateViewState,
} from '../../state/candidate-state.js';
import { choose, menuItems, openMenu } from '../../test-support/menu.js';
import { CandidatesPanel } from './CandidatesPanel.js';

after(async () => {
  await happy.happyDOM.close();
});

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
// 2030-10-09（水）12:00 JST。
const NOW = Date.parse('2030-10-09T03:00:00.000Z');
const FUTURE = '2030-10-12T03:00:00Z';

const entry = (
  n: number,
  overrides: Partial<DesktopCandidateEntry> = {},
): DesktopCandidateEntry => ({
  ref: id(n),
  position: n,
  kind: 'mail_reply',
  state: 'new',
  title: `合成の気づき ${n}`,
  deadline: { kind: 'none' },
  initial_import: false,
  unread_partial: false,
  has_operations: false,
  auto_actions: [],
  auto_actions_unlisted: 0,
  delivery_unknown: false,
  ...overrides,
});

const view = (entries: DesktopCandidateEntry[]): DesktopCandidateView => ({
  fetch: 'loaded',
  fetched_at: '2030-10-09T03:00:00Z',
  zone: 'Asia/Tokyo',
  counts: { new: 1, seen: 0, acted: 0, dismissed: 0, snoozed: 0, resolved: 0 },
  entries,
  truncated: false,
  list_seq: 2,
  alert: null,
  auto_action_fetch: 'loaded',
});

function recorder() {
  const calls: string[] = [];
  const noop = () => undefined;
  const actions: CandidateActions = {
    refresh: noop,
    reload: noop,
    open: (ref) => calls.push(`open:${ref}`),
    dismiss: (ref) => calls.push(`dismiss:${ref}`),
    startSnooze: (ref) => calls.push(`startSnooze:${ref}`),
    cancelSnooze: noop,
    setSnoozeInput: noop,
    snooze: (ref, kind) => calls.push(`snooze:${ref}:${kind}`),
    setAlert: noop,
    undoAutoAction: (candidate, auto) =>
      calls.push(`undo:${candidate}:${auto}`),
    showEvidence: (ref) => calls.push(`evidence:${ref}`),
    hideEvidence: () => calls.push('hideEvidence'),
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

test('the more menu snoozes or puts aside that row once', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  const state: CandidateViewState = {
    ...INITIAL_CANDIDATE_STATE,
    view: view([entry(1, { title: '見積の返信' })]),
    seq: 2,
  };
  try {
    await screen.draw(
      <CandidatesPanel state={state} actions={actions} now={NOW} />,
    );
    const trigger = screen.button('ほかの操作（見積の返信）');
    assert.ok(trigger);
    for (const [label, expected] of [
      ['明日に再通知', `snooze:${id(1)}:tomorrow`],
      ['来週に再通知', `snooze:${id(1)}:next_week`],
      ['日時を指定して再通知…', `startSnooze:${id(1)}`],
      ['今回は扱わない', `dismiss:${id(1)}`],
    ] as const) {
      await openMenu(trigger);
      const item = menuItems().find((candidate) =>
        (candidate.textContent ?? '').startsWith(label),
      );
      assert.ok(item, label);
      await choose(item);
      assert.equal(calls.at(-1), expected);
    }
    assert.equal(calls.length, 4);
    // 明日・来週の項目には、本人のタイムゾーンでの日時を補足に出す。
    await openMenu(trigger);
    assert.match(menuItems()[0]?.textContent ?? '', /10\/10 12:00/u);
  } finally {
    screen.cleanup();
  }
});

test('the evidence toggle fetches on one press and closes on the next; the undo of an automatic operation stays on the row', async () => {
  const screen = mount();
  const { calls, actions } = recorder();
  const row = entry(1, {
    title: '見積の返信',
    has_operations: true,
    auto_actions: [
      {
        ref: id(0x50),
        position: 0,
        kind: 'draft_reply',
        completed_at: '2030-10-09T02:00:00Z',
        undo_state: 'available',
        undo_deadline: FUTURE,
        delivery_unknown: false,
      },
    ],
  });
  const closed: CandidateViewState = {
    ...INITIAL_CANDIDATE_STATE,
    view: view([row]),
    seq: 2,
  };
  try {
    await screen.draw(
      <CandidatesPanel state={closed} actions={actions} now={NOW} />,
    );
    const toggle = screen.button('根拠を見る（見積の返信）');
    assert.ok(toggle);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    await act(async () => toggle.click());
    assert.deepEqual(calls, [`evidence:${id(1)}`]);
    await screen.draw(
      <CandidatesPanel
        state={{
          ...closed,
          evidence: {
            ref: id(1),
            loading: false,
            problem: null,
            view: {
              ref: id(1),
              status: 'confirmed',
              quotes: ['合成の引用'],
              unread: false,
              excerpt: null,
            },
          },
        }}
        actions={actions}
        now={NOW}
      />,
    );
    const open = screen.button('根拠を閉じる（見積の返信）');
    assert.ok(open);
    assert.equal(open.getAttribute('aria-expanded'), 'true');
    assert.ok(
      document.getElementById(open.getAttribute('aria-controls') ?? '-'),
    );
    await act(async () => open.click());
    assert.equal(calls.at(-1), 'hideEvidence');
    // 自動で行った操作の取り消しは行に見えるまま。
    const undo = screen.button('取り消す（返信の下書きの保存・見積の返信）');
    assert.ok(undo);
    await act(async () => undo.click());
    assert.equal(calls.at(-1), `undo:${id(1)}:${id(0x50)}`);
  } finally {
    screen.cleanup();
  }
});

test('a row whose result is unknown shows the hold and offers no open and no more menu', async () => {
  const screen = mount();
  const { actions } = recorder();
  try {
    await screen.draw(
      <CandidatesPanel
        state={{
          ...INITIAL_CANDIDATE_STATE,
          view: view([entry(1, { title: '保留の行', delivery_unknown: true })]),
          seq: 2,
        }}
        actions={actions}
        now={NOW}
      />,
    );
    assert.match(screen.host.textContent ?? '', /結果を確認できませんでした/u);
    assert.equal(screen.button('ほかの操作（保留の行）'), null);
    assert.equal(screen.button('開く（保留の行）'), null);
  } finally {
    screen.cleanup();
  }
});
