// 区切りの指示（UI-05 の段階 2-ii、ADR 0205）の main 側の試験。OperationBridge の「話を区切る」（startSegment）と、
// 区切りの指示の言い回しの応答の扱いを、決まった応答を返す模擬の接続で確かめる。期待値は手で書いた値で、検査対象の関数から
// 作っていない。中枢との実際のやり取りは apps/core の stream-segment.test.ts（模擬の試験だけ。実機は未実施）。
import assert from 'node:assert/strict';
import { test as nodeTest } from 'node:test';
import type { StreamTurnResponse } from '@buddy/contracts';
import type { ClientConnection } from '@buddy/client';
import { createDesktopContract, loadContractSchema } from './contract.js';
import { OperationBridge } from './operation-bridge.js';

const test = (name: string, fn: () => void | Promise<void>) =>
  nodeTest(name, { timeout: 10_000 }, fn);

const contract = createDesktopContract(loadContractSchema());
const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const SCOPE = id(0x5c);

type Reply =
  | { kind: 'response'; status: number; body: unknown }
  | { kind: 'unknown' }
  | { kind: 'not_sent'; reason: 'not_connected' };

interface SentRequest {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly scoped: boolean;
  readonly screenOperation: boolean;
}

function rig() {
  const requests: SentRequest[] = [];
  const replies: Reply[] = [];
  let onRequest: (() => void) | null = null;
  const connection = {
    get state() {
      return { commandScopeId: SCOPE, operations: [] };
    },
    request(request: {
      method: string;
      path: string;
      body?: unknown;
      scoped?: boolean;
      screenOperation?: boolean;
    }) {
      requests.push({
        method: request.method,
        path: request.path,
        body: request.body,
        scoped: request.scoped === true,
        screenOperation: request.screenOperation === true,
      });
      onRequest?.();
      return Promise.resolve(replies.shift() ?? { kind: 'unknown' });
    },
  } as unknown as ClientConnection;
  const bridge = new OperationBridge({
    contract,
    connection: () => connection,
    newRef: () => id(0x900),
    // 区切りは確認のダイアログを出さない（呼ばれたら試験の失敗として分かるよう、断る）。
    confirm: () => Promise.resolve('confirmation_declined' as const),
    io: () => ({ permitted: true, epoch: '1' }),
    changed: () => undefined,
    log: () => undefined,
  });
  return {
    bridge,
    requests,
    replies,
    setOnRequest: (run: (() => void) | null) => {
      onRequest = run;
    },
  };
}

const sessionReply = (sessionId: string): Reply => ({
  kind: 'response',
  status: 201,
  body: {
    request_id: id(1),
    session_id: sessionId,
    storage_mode: 'normal',
    segment_generation: '1',
    route_revision: '0',
  },
});

const turnReply = (
  sessionId: string,
  control: 'start_new_segment' | null,
): Reply => ({
  kind: 'response',
  status: 200,
  body: {
    request_id: id(2),
    session_id: sessionId,
    turn_id: id(0x45),
    input_id: id(0x46),
    workflow_id: null,
    status: control === null ? 'answered' : 'session_control',
    reply_text: null,
    result_view: null,
    ...(control === null ? {} : { session_control: control }),
  },
});

const segmentReply: Reply = {
  kind: 'response',
  status: 200,
  body: {
    request_id: id(3),
    segment: {
      segment_id: id(0x60),
      storage_mode: 'normal',
      opened_at: '2026-10-05T00:01:00Z',
      open_reason: 'user_requested',
      carried_summary: null,
    },
  },
};

test('ADR 0205: the button is sent once as a screen operation and the next turn makes a new conversation', async () => {
  const r = rig();
  r.replies.push(
    sessionReply(id(0x44)),
    turnReply(id(0x44), null),
    segmentReply,
    sessionReply(id(0x47)),
    turnReply(id(0x47), null),
  );
  assert((await r.bridge.submitTurn('こんにちは')).ok);
  assert.deepEqual(await r.bridge.startSegment(), { ok: true, value: null });
  assert((await r.bridge.submitTurn('こんにちは')).ok);
  assert.deepEqual(
    r.requests.map((request) => [request.method, request.path]),
    [
      ['POST', '/v1/sessions'],
      ['POST', `/v1/sessions/${id(0x44)}/turns`],
      ['POST', '/v1/stream/segment'],
      ['POST', '/v1/sessions'],
      ['POST', `/v1/sessions/${id(0x47)}/turns`],
    ],
  );
  // 区切りの要求は画面操作で、区切り・会話の ID・理由を送らない（本文は空。要求 ID と接続範囲は接続が付ける）。
  const segment = r.requests[2];
  assert.deepEqual(segment, {
    method: 'POST',
    path: '/v1/stream/segment',
    body: {},
    scoped: true,
    screenOperation: true,
  });
});

test('ADR 0205: a refused, unknown or unsent button keeps the conversation and is not resent', async () => {
  for (const [reply, reason] of [
    [
      {
        kind: 'response',
        status: 409,
        body: { code: 'conflict', retryable: false },
      },
      'core_rejected',
    ],
    [{ kind: 'unknown' }, 'outcome_unknown'],
    [{ kind: 'not_sent', reason: 'not_connected' }, 'not_connected'],
    // 形の違う応答も受け付けない。
    [
      { kind: 'response', status: 200, body: { request_id: id(3) } },
      'core_rejected',
    ],
  ] as const) {
    const r = rig();
    r.replies.push(
      sessionReply(id(0x44)),
      turnReply(id(0x44), null),
      reply,
      turnReply(id(0x44), null),
    );
    assert((await r.bridge.submitTurn('こんにちは')).ok);
    assert.deepEqual(await r.bridge.startSegment(), { ok: false, reason });
    assert((await r.bridge.submitTurn('こんにちは')).ok);
    // 区切りの要求は 1 回だけ。会話は作り直さない。
    assert.deepEqual(
      r.requests.map((request) => request.path),
      [
        '/v1/sessions',
        `/v1/sessions/${id(0x44)}/turns`,
        '/v1/stream/segment',
        `/v1/sessions/${id(0x44)}/turns`,
      ],
      reason,
    );
  }
});

test('ADR 0205: a button answer that arrives after a lock is not shown', async () => {
  const r = rig();
  r.replies.push(segmentReply);
  r.setOnRequest(() => r.bridge.reset());
  assert.deepEqual(await r.bridge.startSegment(), {
    ok: false,
    reason: 'outcome_unknown',
  });
});

test('ADR 0205: the phrase in the window conversation renews the conversation without calling the stream', async () => {
  const r = rig();
  r.replies.push(
    sessionReply(id(0x44)),
    turnReply(id(0x44), 'start_new_segment'),
    sessionReply(id(0x47)),
    turnReply(id(0x47), null),
  );
  const phrase = await r.bridge.submitTurn('話を変える');
  assert.deepEqual(phrase, {
    ok: true,
    value: {
      status: 'session_control',
      reply_text: null,
      result: null,
      session_control: 'start_new_segment',
    },
  });
  assert((await r.bridge.submitTurn('こんにちは')).ok);
  assert.deepEqual(
    r.requests.map((request) => request.path),
    [
      '/v1/sessions',
      `/v1/sessions/${id(0x44)}/turns`,
      '/v1/sessions',
      `/v1/sessions/${id(0x47)}/turns`,
    ],
  );
});

const streamTurn = (
  storageMode: 'normal' | 'private',
  control: 'start_new_segment' | null,
): StreamTurnResponse => ({
  request_id: id(2),
  segment: {
    segment_id: id(0x60),
    storage_mode: storageMode,
    opened_at: '2026-10-05T00:01:00Z',
    open_reason:
      storageMode === 'private' ? 'private_started' : 'user_requested',
    carried_summary: null,
  },
  turn_id: id(0x45),
  input_id: id(0x46),
  workflow_id: null,
  status: control === null ? 'answered' : 'session_control',
  result_view: null,
  reply_text: null,
  ...(control === null ? {} : { session_control: control }),
  canvas: null,
});

test('ADR 0205: a stream phrase in a private segment is marked as not separated', () => {
  const r = rig();
  assert.deepEqual(
    r.bridge.streamTurnResult(streamTurn('private', 'start_new_segment'), true),
    {
      status: 'session_control',
      reply_text: null,
      result: null,
      session_control: 'start_new_segment',
      storage_notice: 'segment_kept_private',
    },
  );
  // 区切ったときは印を付けない。
  assert.deepEqual(
    r.bridge.streamTurnResult(streamTurn('normal', 'start_new_segment')),
    {
      status: 'session_control',
      reply_text: null,
      result: null,
      session_control: 'start_new_segment',
    },
  );
  // 記録しないと表示していたのに記録された印は、区切りの印より先に付ける（U477 のまま）。
  assert.equal(
    r.bridge.streamTurnResult(streamTurn('normal', 'start_new_segment'), true)
      .storage_notice,
    'recorded_while_private_shown',
  );
  // 区切りの指示でない発言には付けない。
  assert.equal(
    r.bridge.streamTurnResult(streamTurn('private', null), true).storage_notice,
    undefined,
  );
});
