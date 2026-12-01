// 記録しない会話の独立した確認の欄（ADR 0197、U503）を happy-dom に React で実際に描いて確かめる。
// 確かめること: 見出し「記録しない会話の確認」と会話の内容は保存しない旨（見出しの横の記録しないの札は ADR 0213 の 2 段目で
// やめた。記録しないの印は島の札と入力欄の札の 2 つ）、会話のページの「確認待ち」の欄の中に置く形（見出しを 1 段下げる）、行は何をどう変えるか（件名・
// 差出人・付ける／外すラベル）だけ、「承認する」「断る」は参照と決定だけで 1 回呼ぶ、送っている間・保留・停止中・対象を
// 確かめられない行では承認を押せない（断るは押せる）、結果の文言、確認も結果もなければ何も描かない、島を広げる数え方。
// 期待値は手で書いた。本物のブラウザ・Electron の窓ではない。
import { happy } from '../test-support/happy-dom.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import type {
  StorageMode,
  DesktopIpcRequest,
  DesktopIpcResponse,
  DesktopPrivateConfirmationEntry,
} from '@buddy/contracts';
import { AppProviders } from '../app/AppProviders.js';
import {
  EMPTY_ISLAND_MEMORY,
  nextIslandMemory,
} from '../state/island-state.js';
import {
  PrivateConfirmationStore,
  decisionNotice,
} from '../state/private-confirmation-state.js';
import { usePrivateConfirmationState } from '../state/use-private-confirmation-state.js';
import { PrivateConfirmations } from './PrivateConfirmations.js';

after(async () => {
  await happy.happyDOM.close();
});

const REF = '00000000-0000-4000-8000-000000000701';

const entry = (
  over: Partial<DesktopPrivateConfirmationEntry> = {},
): DesktopPrivateConfirmationEntry => ({
  ref: REF,
  service: 'gmail',
  account_label: 'synthetic-account',
  target: {
    subject: 'B06-SYNTH 件名',
    sender: 'sender@example.invalid',
    received_at: null,
  },
  labels_add: ['B06-SYNTH-label'],
  labels_remove: ['B06-SYNTH-old'],
  approvable: true,
  delivery_unknown: false,
  ...over,
});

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
  const button = (decision: 'approve' | 'decline') =>
    host.querySelector<HTMLButtonElement>(
      `button[data-private-decision="${decision}"]`,
    );
  return { host, draw, cleanup, button };
}

const IDLE = { busy: [], notice: null } as const;

test('the section says it is a private conversation, shows only what to change, and each button calls once with the reference', async () => {
  const view = mount();
  const calls: [string, string][] = [];
  try {
    await view.draw(
      <PrivateConfirmations
        privateMode
        entries={[entry()]}
        state={IDLE}
        actions={{ decide: (ref, decision) => calls.push([ref, decision]) }}
        stopped={false}
      />,
    );
    const section = view.host.querySelector('section');
    assert.ok(section);
    const heading = view.host.querySelector(
      `#${section.getAttribute('aria-labelledby') ?? ''}`,
    );
    assert.equal(heading?.textContent, '記録しない会話の確認');
    // 見出しで記録しない会話の確認だと分かり、会話の内容は保存しない旨を出す。見出しの横の札は出さない（ADR 0213 の 2 段目）。
    assert.equal(view.host.querySelector('[data-private-mark="on"]'), null);
    assert.equal(heading?.tagName, 'H2');
    assert.match(section.textContent ?? '', /会話の内容は保存しません。/u);
    const row = view.host.querySelector(`[data-private-confirmation="${REF}"]`);
    assert.ok(row);
    assert.match(row.textContent ?? '', /メールのラベルの変更/u);
    assert.match(row.textContent ?? '', /件名: B06-SYNTH 件名/u);
    assert.match(row.textContent ?? '', /差出人: sender@example\.invalid/u);
    assert.match(row.textContent ?? '', /付ける: B06-SYNTH-label/u);
    assert.match(row.textContent ?? '', /外す: B06-SYNTH-old/u);
    assert.equal(
      view.button('approve')?.getAttribute('aria-label'),
      '承認する（メールのラベルの変更・付ける: B06-SYNTH-label・外す: B06-SYNTH-old）',
    );
    await act(async () => view.button('approve')?.click());
    await act(async () => view.button('decline')?.click());
    assert.deepEqual(calls, [
      [REF, 'approve'],
      [REF, 'decline'],
    ]);
    // 会話のページの「確認待ち」の欄の中に置く形: 欄の面を重ねず、見出しを 1 段下げる。中身（何をどう変えるか・承認する
    // と断る）は同じ。
    await view.draw(
      <PrivateConfirmations
        privateMode
        entries={[entry()]}
        state={IDLE}
        actions={{ decide: () => undefined }}
        stopped={false}
        embedded
      />,
    );
    const group = view.host.querySelector('[data-private-confirmations-group]');
    assert.ok(group);
    assert.equal(
      view.host.querySelector(`#${group.getAttribute('aria-labelledby') ?? ''}`)
        ?.tagName,
      'H3',
    );
    assert.equal(view.host.querySelector('h2'), null);
    assert.match(group.textContent ?? '', /会話の内容は保存しません。/u);
    assert.ok(view.button('approve'));
    assert.ok(view.button('decline'));
  } finally {
    view.cleanup();
  }
});

test('approval is not offered while sending, held, stopped or for an unidentified target; decline stays available when stopped', async () => {
  const view = mount();
  const actions = { decide: () => undefined };
  try {
    await view.draw(
      <PrivateConfirmations
        privateMode
        entries={[entry()]}
        state={{ busy: [REF], notice: null }}
        actions={actions}
        stopped={false}
      />,
    );
    assert.equal(view.button('approve')?.disabled, true);
    assert.equal(view.button('approve')?.textContent, '送っています…');
    assert.equal(view.button('decline')?.disabled, true);

    await view.draw(
      <PrivateConfirmations
        privateMode
        entries={[entry({ delivery_unknown: true })]}
        state={IDLE}
        actions={actions}
        stopped={false}
      />,
    );
    assert.equal(view.button('approve')?.disabled, true);
    assert.match(view.host.textContent ?? '', /結果を確かめています。/u);

    await view.draw(
      <PrivateConfirmations
        privateMode
        entries={[entry()]}
        state={IDLE}
        actions={actions}
        stopped
      />,
    );
    assert.equal(view.button('approve')?.disabled, true);
    assert.equal(view.button('decline')?.disabled, false);
    assert.match(
      view.host.textContent ?? '',
      /声と入力が止まっている間は承認できません/u,
    );

    await view.draw(
      <PrivateConfirmations
        privateMode
        entries={[entry({ approvable: false, target: null })]}
        state={IDLE}
        actions={actions}
        stopped={false}
      />,
    );
    assert.equal(view.button('approve'), null);
    assert.equal(view.button('decline')?.disabled, false);
    assert.match(
      view.host.textContent ?? '',
      /対象のメールを確かめられないため、承認できません。/u,
    );
  } finally {
    view.cleanup();
  }
});

test('without confirmations only the last result is drawn, without the private mark and lead; after leaving the private conversation nothing is drawn', async () => {
  const view = mount();
  const notice = {
    tone: 'success',
    text: '断りました。変更はしていません。',
  } as const;
  try {
    await view.draw(
      <PrivateConfirmations
        privateMode
        entries={[]}
        state={IDLE}
        actions={{ decide: () => undefined }}
        stopped={false}
      />,
    );
    assert.equal(view.host.textContent, '');
    await view.draw(
      <PrivateConfirmations
        privateMode
        entries={[]}
        state={{ busy: [], notice }}
        actions={{ decide: () => undefined }}
        stopped={false}
      />,
    );
    assert.match(
      view.host.querySelector('[role="status"]')?.textContent ?? '',
      /断りました。変更はしていません。$/u,
    );
    // 行がないときは記録しない間の印と 1 行目の文を出さない。
    assert.equal(view.host.querySelector('[data-private-mark="on"]'), null);
    assert.doesNotMatch(
      view.host.textContent ?? '',
      /会話の内容は保存しません。/u,
    );
    // 記録しない会話を出た（保存モードが private でない）ら、確認も結果の文言も描かない（U612）。
    await view.draw(
      <PrivateConfirmations
        privateMode={false}
        entries={[entry()]}
        state={{ busy: [], notice }}
        actions={{ decide: () => undefined }}
        stopped={false}
      />,
    );
    assert.equal(view.host.textContent, '');
  } finally {
    view.cleanup();
  }
});

test('the store sends one request per press and maps results and refusals to plain sentences', async () => {
  const sent: DesktopIpcRequest[] = [];
  const answers: DesktopIpcResponse[] = [];
  let release: (() => void) | null = null;
  const store = new PrivateConfirmationStore({
    invoke: (request) => {
      sent.push(request);
      return new Promise((resolve) => {
        release = () =>
          resolve(
            answers.shift() ?? {
              request_id: request.request_id,
              channel: 'desktop.private_confirmation_decide',
              outcome: 'ok',
              result: 'recorded',
            },
          );
      });
    },
  });
  store.actions.decide(REF, 'approve');
  // 送っている間は同じ行から送らない。
  store.actions.decide(REF, 'approve');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0]?.payload, { ref: REF, decision: 'approve' });
  assert.deepEqual(store.snapshot().busy, [REF]);
  await act(async () => release?.());
  assert.deepEqual(store.snapshot(), {
    busy: [],
    notice: {
      tone: 'success',
      text: '承認しました。最小の記録だけを残して実行します。',
    },
  });
  // 隠した（ロック・切断）後に届いた応答は反映しない。
  store.actions.decide(REF, 'decline');
  store.hide();
  await act(async () => release?.());
  assert.deepEqual(store.snapshot(), { busy: [], notice: null });

  const reply = (result: string): DesktopIpcResponse =>
    ({
      request_id: REF,
      channel: 'desktop.private_confirmation_decide',
      outcome: 'ok',
      result,
    }) as DesktopIpcResponse;
  assert.deepEqual(decisionNotice(reply('record_failed')), {
    tone: 'warning',
    text: '承認しましたが、記録を残せなかったため変更はしていません。必要なら、もう一度頼んでください。',
  });
  assert.equal(decisionNotice(reply('record_unknown')).tone, 'warning');
  assert.deepEqual(
    decisionNotice({
      request_id: REF,
      channel: 'desktop.private_confirmation_decide',
      outcome: 'rejected',
      reason: 'core_rejected',
    }),
    {
      tone: 'warning',
      text: 'この確認は取り下げられたか、内容が変わったため、本体が受け付けませんでした。変更はしていません。必要なら、もう一度頼んでください。',
    },
  );
});

test('a new private confirmation widens the island like any operation that needs a check', () => {
  const at = 1_000;
  const before = nextIslandMemory(
    EMPTY_ISLAND_MEMORY,
    { shown: true, operations: [], notices: {}, privateConfirmations: 0 },
    at,
  );
  assert.equal(before.signals.attentionCount, 0);
  const raised = nextIslandMemory(
    before,
    { shown: true, operations: [], notices: {}, privateConfirmations: 1 },
    at + 10,
  );
  assert.equal(raised.signals.attentionCount, 1);
  assert.equal(raised.signals.attentionRaisedAt, at + 10);
  // 承認・断るで減ったら畳む。
  const lowered = nextIslandMemory(
    raised,
    { shown: true, operations: [], notices: {}, privateConfirmations: 0 },
    at + 20,
  );
  assert.equal(lowered.signals.attentionRaisedAt, null);
});

test('leaving the private conversation drops the last result, so it does not come back on the next private conversation', async () => {
  const view = mount();
  const api = {
    invoke: (request: DesktopIpcRequest): Promise<DesktopIpcResponse> =>
      Promise.resolve({
        request_id: request.request_id,
        channel: 'desktop.private_confirmation_decide',
        outcome: 'ok',
        result: 'declined',
      } as DesktopIpcResponse),
    onNotification: () => () => undefined,
  };
  function Harness({ mode }: { readonly mode: StorageMode }) {
    const handle = usePrivateConfirmationState(api, true, mode);
    return (
      <PrivateConfirmations
        privateMode={mode === 'private'}
        entries={mode === 'private' ? [entry()] : []}
        state={handle.state}
        actions={handle.actions}
        stopped={false}
      />
    );
  }
  try {
    await view.draw(<Harness mode="private" />);
    await act(async () => view.button('decline')?.click());
    assert.match(view.host.textContent ?? '', /断りました。/u);
    await view.draw(<Harness mode="normal" />);
    assert.equal(view.host.textContent, '');
    await view.draw(<Harness mode="private" />);
    assert.doesNotMatch(view.host.textContent ?? '', /断りました。/u);
  } finally {
    view.cleanup();
  }
});
