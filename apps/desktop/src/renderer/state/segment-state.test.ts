// 区切りの指示（UI-05 の段階 2-ii、ADR 0205）の画面の状態の試験。「話を区切る」の送り方・応答の扱いと、区切りの指示の
// 言い回しの応答を会話の履歴にどう出すかを確かめる。期待値の文言は手で書く（labels.ts から作らない）。
import assert from 'node:assert/strict';
import { test as nodeTest } from 'node:test';
import type { DesktopIpcRequest, DesktopIpcResponse } from '@buddy/contracts';
import {
  INITIAL_WORK_STATE,
  applySegmentFailure,
  applySegmentResponse,
  applyTurnResponse,
  workActions,
} from './work-state.js';
import type { WorkViewState } from './work-state.js';

const test = (name: string, fn: () => void | Promise<void>) =>
  nodeTest(name, { timeout: 10_000 }, fn);

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

const BOUNDARY = 'ここから新しい区切りです。';
const KEPT_PRIVATE =
  '記録しない会話の間は区切りません。記録しない会話を終えると、新しい区切りになります。';

const rejected = (
  reason: Extract<DesktopIpcResponse, { outcome: 'rejected' }>['reason'],
): DesktopIpcResponse => ({
  request_id: id(9),
  channel: 'desktop.segment_start',
  outcome: 'rejected',
  reason,
});

test('ADR 0205: the button sends only the channel, waits once, and blocks a turn while it waits', () => {
  let current: WorkViewState = { ...INITIAL_WORK_STATE, draft: '次の話' };
  const sent: DesktopIpcRequest[] = [];
  const actions = workActions({
    state: () => current,
    update: (change) => {
      current = change(current);
    },
    send: (built, _onResponse, _onFailure, before) => {
      sent.push(built);
      current = before(current);
    },
  });
  actions.startSegment();
  assert.deepEqual(
    sent.map((request) => [request.channel, request.payload]),
    [['desktop.segment_start', null]],
  );
  assert.equal(current.segmenting, true);
  // 結果を待つ間は、もう一度押しても送らず、発言も送らない（どちらの区切りに入るかを押した順のままにする）。
  actions.startSegment();
  actions.submit();
  assert.equal(sent.length, 1);
  // 発言を送っている間は区切らない。
  current = { ...current, segmenting: false, sending: true };
  actions.startSegment();
  assert.equal(sent.length, 1);
});

test('ADR 0205: an accepted button adds one boundary line and keeps the draft; a refusal says why under the field', () => {
  const waiting: WorkViewState = {
    ...INITIAL_WORK_STATE,
    draft: '次の話',
    segmenting: true,
  };
  const done = applySegmentResponse(waiting, {
    request_id: id(1),
    channel: 'desktop.segment_start',
    outcome: 'ok',
  });
  assert.deepEqual(
    done.messages.map((message) => [message.role, message.text, message.mark]),
    [['boundary', BOUNDARY, 'dot']],
  );
  assert.equal(done.segmenting, false);
  assert.equal(done.draft, '次の話');
  assert.equal(done.turnNotice, null);
  const cases: [Parameters<typeof rejected>[0], string][] = [
    [
      'core_rejected',
      '中枢が区切りを受け付けませんでした。記録しない会話の間は区切れません。それ以外なら、少し待ってから、もう一度押してください。',
    ],
    [
      'outcome_unknown',
      '区切りが中枢に届いたか確かめられませんでした。自動では送り直しません。必要なら、もう一度「話を区切る」を押してください。',
    ],
    [
      'not_connected',
      '中枢に接続していないため、区切れませんでした。接続が戻ってから、もう一度押してください。',
    ],
  ];
  for (const [reason, text] of cases) {
    const refused = applySegmentResponse(waiting, rejected(reason));
    assert.equal(refused.segmenting, false, reason);
    assert.equal(refused.messages.length, 0, reason);
    assert.equal(refused.turnNotice?.text, text, reason);
    assert.equal(refused.turnNotice?.field, undefined, reason);
  }
  const failed = applySegmentFailure(waiting);
  assert.equal(failed.segmenting, false);
  assert.equal(
    failed.turnNotice?.text,
    '画面と Buddy の本体の間で通信できませんでした。Buddy を終了して、開き直してください。',
  );
});

test('ADR 0205: the typed phrase shows the user line and a boundary line, or says it was kept private', () => {
  const sending: WorkViewState = {
    ...INITIAL_WORK_STATE,
    draft: '話を変える',
    sending: true,
  };
  const separated = applyTurnResponse(sending, {
    request_id: id(1),
    channel: 'desktop.turn_submit',
    outcome: 'ok',
    turn: {
      status: 'session_control',
      reply_text: null,
      result: null,
      session_control: 'start_new_segment',
    },
  });
  assert.deepEqual(
    separated.messages.map((message) => [message.role, message.text]),
    [
      ['user', '話を変える'],
      ['boundary', BOUNDARY],
    ],
  );
  const kept = applyTurnResponse(sending, {
    request_id: id(2),
    channel: 'desktop.turn_submit',
    outcome: 'ok',
    turn: {
      status: 'session_control',
      reply_text: null,
      result: null,
      session_control: 'start_new_segment',
      storage_notice: 'segment_kept_private',
    },
  });
  assert.deepEqual(
    kept.messages.map((message) => [message.role, message.text]),
    [
      ['user', '話を変える'],
      ['buddy', KEPT_PRIVATE],
    ],
  );
  // 記録しない会話の間の答えは、記録されたという知らせではない。
  assert.equal(kept.turnNotice, null);
});
