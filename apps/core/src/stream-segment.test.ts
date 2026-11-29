// 区切りの指示（user_requested。UI-05 の段階 2-ii、ADR 0205）の試験。文字の発言の照合表の言い回し（start_new_segment）と
// 画面の「話を区切る」（POST /v1/stream/segment）から新しい区切りを始めること、要約のつなぎ・再送・同時の発言・記録しない
// 会話・区切りを作れないときの扱いを確かめる。
// 前半は流れの経路（createStreamRoutes）に偽の会話の作成・発言の処理（保存の側の期限の記録を含む）を渡す試験、後半は
// 同じプロセスの startCore（HTTPS は 127.0.0.1）の試験。時計は注入する。期待値（区切りの ID・理由・時刻・期限）は手で
// 書いた値で、流れの実装・domain の関数から作っていない。模擬の試験だけで、実機・実 API は未実施。

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type {
  StreamSegmentStartResponse,
  StreamTurnResponse,
  TurnResponse,
} from '@buddy/contracts';
import type { DeviceRecord } from '@buddy/storage';
import { sharedApiContract } from './api-test-support.js';
import type { ApiHandlerRequest } from './api-server.js';
import { API_ROUTES } from './api-routes.js';
import { CanvasHub, createStreamRoutes } from './canvas-stream.js';
import type {
  StreamRoutes,
  StreamStorageGate,
  StreamStorageMode,
} from './canvas-stream.js';
import {
  bootstrap,
  insertDevice,
  postJson,
  startEventCore,
} from './event-test-support.js';

const contract = sharedApiContract();

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

// 区切りの指示の言い回し（製品の照合表の版 2。ADR 0032 の例）。
const PHRASE = '話を変える';
// 保存の側が 1 日の期限を決める発言（要約の期限が、保存中だった発言の期限になることを確かめる）。
const SHORT_LIVED = '短い期限の発言';
// 忘却の指示として答える発言（段階 2-i と同じく、発言の処理の結果を差し替える）。
const FORGET = '忘れて';

const routeOf = (operationId: string) => {
  const found = API_ROUTES.find((entry) => entry.operationId === operationId);
  assert(found !== undefined, operationId);
  return found;
};

interface SegmentRig {
  readonly routes: StreamRoutes;
  readonly turn: (
    text: string,
    options?: { readonly requestId?: string; readonly scope?: string },
  ) => Promise<{ status: number; body: object }>;
  readonly button: (options?: {
    readonly requestId?: string;
    readonly deviceId?: string;
  }) => Promise<{ status: number; body: object }>;
  readonly enterPrivate: () => Promise<{ status: number; body: object }>;
  readonly advance: (ms: number) => void;
  // 会話を作れない状態にする・戻す。
  readonly failSessions: (failing: boolean) => void;
  // その言い回しの発言の処理を、release まで止める。
  readonly hold: (text: string) => () => void;
  // 作れた会話の数・会話の作成を試みた数・発言の処理を呼んだ会話（呼んだ順）。
  readonly sessions: () => number;
  readonly attempts: () => number;
  readonly turnSessions: () => readonly string[];
}

function segmentRig(): SegmentRig {
  const canvas = new CanvasHub(contract);
  let at = Date.parse('2026-10-05T09:00:00+09:00');
  let sessions = 0;
  let attempts = 0;
  let failing = false;
  let mode: StreamStorageMode = 'normal';
  let generation = 1;
  let turns = 0;
  const turnSessions: string[] = [];
  const holds = new Map<string, Promise<void>>();
  // 保存の側の受付（同じ要求の再送は、保存済みの同じ応答を返し、期限を記録し直さない）。
  const saved = new Map<string, object>();
  const storage: StreamStorageGate = {
    get mode() {
      return mode;
    },
    origin: () => ({ segment_generation: String(generation) }),
    enterPrivate: () => {
      mode = 'private';
      generation += 1;
      return Promise.resolve({
        ok: true,
        origin: {
          segment_id: id(900),
          segment_generation: String(generation),
          storage_mode: 'private',
        },
      });
    },
    exitPrivate: (target) => {
      mode = target;
      generation += 1;
      return Promise.resolve({
        ok: true,
        origin: {
          segment_id: id(901),
          segment_generation: String(generation),
          storage_mode: target,
        },
      });
    },
  };
  let routes: StreamRoutes | null = null;
  routes = createStreamRoutes({
    canvas,
    storage,
    now: () => at,
    utcOffset: '+09:00',
    createSession: () => {
      attempts += 1;
      if (failing)
        return Promise.resolve({
          status: 503,
          body: { code: 'dependency_unavailable', retryable: true },
        });
      sessions += 1;
      return Promise.resolve({
        status: 201,
        body: { session_id: id(sessions) },
      });
    },
    postTurn: async (request) => {
      const body = request.body as Record<string, string>;
      const sessionId = request.params['session_id'] ?? '';
      turnSessions.push(sessionId);
      const key = `${body['command_scope_id']}:${body['request_id']}`;
      const before = saved.get(key);
      if (before !== undefined) return { status: 200, body: before };
      turns += 1;
      const n = turns;
      const text = body['text'] ?? '';
      const gate = holds.get(text);
      if (gate !== undefined) await gate;
      const control = text === PHRASE;
      const forget = text === FORGET;
      const response: TurnResponse = {
        request_id: body['request_id'] ?? '',
        session_id: sessionId,
        turn_id: id(100 + n),
        input_id: id(200 + n),
        workflow_id: forget ? id(500) : null,
        status: control ? 'session_control' : 'answered',
        result_view: forget
          ? {
              workflow_id: id(500),
              request_revision: '1',
              intent: 'memory_forget',
              kind: 'completion_line',
              status: 'ready',
              item_refs: [],
              more_count: 0,
              template_id: null,
              template_version: null,
            }
          : null,
        reply_text: null,
        ...(control ? { session_control: 'start_new_segment' as const } : {}),
      };
      // 保存の側が確定した時刻と期限（Core の onTurnRecorded と同じ口）。記録しない区切りの発言は保存しない。
      if (mode !== 'private')
        routes?.recordTurn({
          session_id: sessionId,
          turn_id: id(100 + n),
          created_at: new Date(at).toISOString(),
          expires_at:
            text === SHORT_LIVED
              ? '2026-10-06T00:00:00Z'
              : new Date(at + 7 * 86_400_000).toISOString(),
        });
      saved.set(key, response);
      return { status: 200, body: response };
    },
  });
  const ready = routes;
  const handlerOf = (operationId: string) => {
    const handler = ready.handlers[operationId];
    assert(handler !== undefined, operationId);
    return handler;
  };
  const request = (
    operationId: string,
    body: Record<string, unknown>,
    deviceId = id(9),
  ): ApiHandlerRequest => ({
    route: routeOf(operationId),
    device: { device_id: deviceId } as unknown as DeviceRecord,
    body: body as ApiHandlerRequest['body'],
    params: {},
    remoteAddress: '127.0.0.1',
    query: {},
    declaredLockState: null,
  });
  return {
    routes: ready,
    turn: (text, options = {}) =>
      handlerOf('postStreamTurn')(
        request('postStreamTurn', {
          request_id: options.requestId ?? randomUUID(),
          command_scope_id: options.scope ?? id(400),
          text,
          input_kind: 'text',
          expected_canvas_revision: '0',
        }),
      ),
    button: (options = {}) =>
      handlerOf('postStreamSegment')(
        request(
          'postStreamSegment',
          {
            request_id: options.requestId ?? randomUUID(),
            command_scope_id: id(400),
          },
          options.deviceId,
        ),
      ),
    enterPrivate: () =>
      handlerOf('postStreamStorageMode')(
        request('postStreamStorageMode', {
          request_id: randomUUID(),
          command_scope_id: id(400),
          storage_mode: 'private',
        }),
      ),
    advance: (ms) => {
      at += ms;
    },
    failSessions: (value) => {
      failing = value;
    },
    hold: (text) => {
      let release: () => void = () => undefined;
      holds.set(
        text,
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );
      return () => {
        holds.delete(text);
        release();
      };
    },
    sessions: () => sessions,
    attempts: () => attempts,
    turnSessions: () => [...turnSessions],
  };
}

const streamBody = (response: { status: number; body: object }) => {
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert(
    contract.valid('StreamTurnResponse', response.body),
    JSON.stringify(response.body),
  );
  return response.body as StreamTurnResponse;
};

const segmentBody = (response: { status: number; body: object }) => {
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert(
    contract.valid('StreamSegmentStartResponse', response.body),
    JSON.stringify(response.body),
  );
  return response.body as StreamSegmentStartResponse;
};

const errorCode = (response: { status: number; body: object }) =>
  (response.body as { code?: unknown }).code;

test('ADR 0205: the phrase is answered in the old segment and opens a user_requested segment at once', async () => {
  const rig = segmentRig();
  const first = streamBody(await rig.turn('こんにちは'));
  assert.equal(first.segment.segment_id, id(1));
  assert.equal(first.segment.open_reason, 'stream_started');
  rig.advance(60_000);
  const phrase = streamBody(await rig.turn(PHRASE));
  assert.equal(phrase.status, 'session_control');
  assert.equal(phrase.session_control, 'start_new_segment');
  // 応答の区切りは始めた区切り。前の区切りの要約は由来と期限だけ（由来の発言のうち最も早い期限）。
  assert.deepEqual(phrase.segment, {
    segment_id: id(2),
    storage_mode: 'normal',
    opened_at: '2026-10-05T00:01:00.000Z',
    open_reason: 'user_requested',
    carried_summary: {
      source_segment_ids: [id(1)],
      expires_at: '2026-10-12T00:00:00.000Z',
    },
  });
  // 会話の操作は画面に置かない（キャンバスを変えない）。
  assert.equal(phrase.canvas, null);
  // 次の発言は新しい区切りで処理し、二度区切らない。
  const next = streamBody(await rig.turn('こんにちは'));
  assert.equal(next.segment.segment_id, id(2));
  assert.equal(next.segment.open_reason, 'user_requested');
  // 指示の発言そのものは旧区切りで処理した（記録は旧区切りに残る）。
  assert.deepEqual(rig.turnSessions(), [id(1), id(1), id(2)]);
  assert.equal(rig.sessions(), 2);
});

test('ADR 0205: a resent phrase returns the same turn and does not open a second segment', async () => {
  const rig = segmentRig();
  streamBody(await rig.turn('こんにちは'));
  const requestId = randomUUID();
  const phrase = streamBody(await rig.turn(PHRASE, { requestId }));
  assert.equal(phrase.segment.segment_id, id(2));
  const again = streamBody(await rig.turn(PHRASE, { requestId }));
  assert.equal(again.turn_id, phrase.turn_id);
  assert.equal(again.session_control, 'start_new_segment');
  assert.equal(again.segment.segment_id, id(2));
  assert.equal(rig.sessions(), 2);
  // 再送は元の区切りで解決する（新しい区切りへ送ると照合値が変わる）。
  assert.deepEqual(rig.turnSessions(), [id(1), id(1), id(1)]);
});

test('ADR 0205: when the new segment cannot be opened the phrase answers 503, and nothing is answered in the old segment until it opens', async () => {
  const rig = segmentRig();
  streamBody(await rig.turn('こんにちは'));
  rig.advance(60_000);
  rig.failSessions(true);
  const requestId = randomUUID();
  const phrase = await rig.turn(PHRASE, { requestId });
  assert.equal(phrase.status, 503);
  assert.equal(errorCode(phrase), 'dependency_unavailable');
  // 区切れないまま次の発言を古い区切りで答えない（発言の処理も呼ばない）。
  const blocked = await rig.turn('こんにちは');
  assert.equal(blocked.status, 503);
  assert.deepEqual(rig.turnSessions(), [id(1), id(1)]);
  // 会話を作れるようになったら、次の発言の前に区切る（理由は user_requested のまま）。
  rig.failSessions(false);
  rig.advance(60_000);
  const next = streamBody(await rig.turn('こんにちは'));
  assert.deepEqual(next.segment, {
    segment_id: id(2),
    storage_mode: 'normal',
    opened_at: '2026-10-05T00:02:00.000Z',
    open_reason: 'user_requested',
    carried_summary: {
      source_segment_ids: [id(1)],
      expires_at: '2026-10-12T00:00:00.000Z',
    },
  });
  assert.deepEqual(rig.turnSessions(), [id(1), id(1), id(2)]);
  // 指示の発言の再送は、元の区切りで同じ発言を返し、もう区切らない。
  const again = streamBody(await rig.turn(PHRASE, { requestId }));
  assert.equal(again.turn_id, id(102));
  assert.equal(again.segment.segment_id, id(2));
  assert.equal(rig.sessions(), 2);
});

test('ADR 0205: a resent phrase opens the segment that its first try could not', async () => {
  const rig = segmentRig();
  streamBody(await rig.turn('こんにちは'));
  rig.failSessions(true);
  const requestId = randomUUID();
  assert.equal((await rig.turn(PHRASE, { requestId })).status, 503);
  rig.failSessions(false);
  rig.advance(120_000);
  const again = streamBody(await rig.turn(PHRASE, { requestId }));
  assert.equal(again.turn_id, id(102));
  assert.equal(again.segment.segment_id, id(2));
  assert.equal(again.segment.open_reason, 'user_requested');
  assert.equal(again.segment.opened_at, '2026-10-05T00:02:00.000Z');
  // 区切りは 1 回だけ（作成の試みは最初の区切り・失敗・成功の 3 回）。
  assert.equal(rig.attempts(), 3);
  assert.equal(rig.sessions(), 2);
});

test('ADR 0205: after 30 minutes the automatic boundary comes first, then the phrase opens its own segment', async () => {
  const rig = segmentRig();
  streamBody(await rig.turn('こんにちは'));
  rig.advance(31 * 60_000);
  const phrase = streamBody(await rig.turn(PHRASE));
  // 発言の前に 30 分の区切り（id 2）を始め、指示の発言をそこで処理してから、指示の区切り（id 3）を始める。
  assert.deepEqual(rig.turnSessions(), [id(1), id(2)]);
  assert.deepEqual(phrase.segment, {
    segment_id: id(3),
    storage_mode: 'normal',
    opened_at: '2026-10-05T00:31:00.000Z',
    open_reason: 'user_requested',
    carried_summary: {
      source_segment_ids: [id(1), id(2)],
      expires_at: '2026-10-12T00:00:00.000Z',
    },
  });
});

test('ADR 0205: in a private segment the phrase does not open a segment and the button is refused', async () => {
  const rig = segmentRig();
  const entered = await rig.enterPrivate();
  assert.equal(entered.status, 200);
  const phrase = streamBody(await rig.turn(PHRASE));
  assert.equal(phrase.status, 'session_control');
  assert.equal(phrase.session_control, 'start_new_segment');
  assert.equal(phrase.segment.segment_id, id(900));
  assert.equal(phrase.segment.storage_mode, 'private');
  assert.equal(phrase.segment.open_reason, 'private_started');
  const refused = await rig.button();
  assert.equal(refused.status, 409);
  assert.equal(errorCode(refused), 'conflict');
  // 記録しない区切りの間は会話を作らない。
  assert.equal(rig.attempts(), 0);
  // 次の発言も記録しない区切りのまま（指示の印を残さない）。
  const next = streamBody(await rig.turn('こんにちは'));
  assert.equal(next.segment.segment_id, id(900));
});

test('ADR 0205: the button opens a user_requested segment, a resend returns the same answer, and repeating keeps the summary rule', async () => {
  const rig = segmentRig();
  // まだ区切りがなければ何も作らない。
  const empty = segmentBody(await rig.button());
  assert.equal(empty.segment, null);
  assert.equal(rig.attempts(), 0);
  streamBody(await rig.turn('こんにちは'));
  rig.advance(120_000);
  const requestId = randomUUID();
  const started = segmentBody(await rig.button({ requestId }));
  assert.equal(started.request_id, requestId);
  assert.deepEqual(started.segment, {
    segment_id: id(2),
    storage_mode: 'normal',
    opened_at: '2026-10-05T00:02:00.000Z',
    open_reason: 'user_requested',
    carried_summary: {
      source_segment_ids: [id(1)],
      expires_at: '2026-10-12T00:00:00.000Z',
    },
  });
  // 同じ要求の再送は同じ応答で、区切りを二度始めない。別の端末が同じ要求 ID を使えば 409。
  rig.advance(60_000);
  assert.deepEqual(segmentBody(await rig.button({ requestId })), started);
  const other = await rig.button({ requestId, deviceId: id(10) });
  assert.equal(other.status, 409);
  assert.equal(rig.sessions(), 2);
  // 発言のない区切りから続けて区切ると、前の要約の由来と期限をそのまま引き継ぐ（期限は延びない）。
  const again = segmentBody(await rig.button());
  assert.deepEqual(again.segment, {
    segment_id: id(3),
    storage_mode: 'normal',
    opened_at: '2026-10-05T00:03:00.000Z',
    open_reason: 'user_requested',
    carried_summary: {
      source_segment_ids: [id(1)],
      expires_at: '2026-10-12T00:00:00.000Z',
    },
  });
  const next = streamBody(await rig.turn('こんにちは'));
  assert.equal(next.segment.segment_id, id(3));
  assert.deepEqual(rig.turnSessions(), [id(1), id(3)]);
});

test('ADR 0205: a button that cannot open a segment answers 503 and leaves the old segment in use', async () => {
  const rig = segmentRig();
  streamBody(await rig.turn('こんにちは'));
  rig.failSessions(true);
  const failed = await rig.button();
  assert.equal(failed.status, 503);
  assert.equal(errorCode(failed), 'dependency_unavailable');
  rig.failSessions(false);
  // 画面の操作の失敗は画面に出るので、印は残さない（次の発言は前の区切りのまま）。
  const next = streamBody(await rig.turn('こんにちは'));
  assert.equal(next.segment.segment_id, id(1));
  assert.equal(next.segment.open_reason, 'stream_started');
  assert.equal(rig.sessions(), 1);
});

test('ADR 0205: after an answered forget the button opens a forget_requested segment without the summary', async () => {
  const rig = segmentRig();
  streamBody(await rig.turn('こんにちは'));
  const forget = streamBody(await rig.turn(FORGET));
  assert.equal(forget.segment.segment_id, id(1));
  const started = segmentBody(await rig.button());
  assert.equal(started.segment?.segment_id, id(2));
  assert.equal(started.segment?.open_reason, 'forget_requested');
  assert.equal(started.segment?.carried_summary, null);
  // 忘却の印は使い切った（次の発言で、もう一度区切らない）。
  const next = streamBody(await rig.turn('こんにちは'));
  assert.equal(next.segment.segment_id, id(2));
  assert.equal(rig.sessions(), 2);
});

test('ADR 0205: the button waits for a turn still being saved in the old segment and carries its deadline', async () => {
  const rig = segmentRig();
  streamBody(await rig.turn('こんにちは'));
  rig.advance(5 * 60_000);
  const release = rig.hold(SHORT_LIVED);
  const held = rig.turn(SHORT_LIVED);
  rig.advance(60_000);
  let settled = false;
  const pressed = rig.button().then((response) => {
    settled = true;
    return response;
  });
  // 保存中の発言が終わるまで、区切りを確定しない。
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(settled, false);
  release();
  const turn = streamBody(await held);
  assert.equal(turn.segment.segment_id, id(1));
  const started = segmentBody(await pressed);
  // 保存を待った発言の期限（保存の側が決めた 1 日の期限）が、つないだ要約の期限になる。
  assert.deepEqual(started.segment, {
    segment_id: id(2),
    storage_mode: 'normal',
    opened_at: '2026-10-05T00:06:00.000Z',
    open_reason: 'user_requested',
    carried_summary: {
      source_segment_ids: [id(1)],
      expires_at: '2026-10-06T00:00:00Z',
    },
  });
});

test('ADR 0205: a turn sent while the phrase waits for an earlier save keeps its own segment, and the phrase opens one segment', async () => {
  const rig = segmentRig();
  streamBody(await rig.turn('こんにちは'));
  const release = rig.hold(SHORT_LIVED);
  const held = rig.turn(SHORT_LIVED);
  const phrase = rig.turn(PHRASE);
  await new Promise((resolve) => setTimeout(resolve, 20));
  release();
  const heldBody = streamBody(await held);
  const phraseBody = streamBody(await phrase);
  // 保存中だった発言は旧区切りで答え、指示の発言の後に区切りは 1 つだけ始まる。
  assert.equal(heldBody.segment.segment_id, id(1));
  assert.equal(phraseBody.segment.segment_id, id(2));
  assert.equal(phraseBody.segment.open_reason, 'user_requested');
  assert.deepEqual(phraseBody.segment.carried_summary, {
    source_segment_ids: [id(1)],
    expires_at: '2026-10-06T00:00:00Z',
  });
  const next = streamBody(await rig.turn('こんにちは'));
  assert.equal(next.segment.segment_id, id(2));
  assert.equal(rig.sessions(), 2);
});

// --- 製品の Core（同じプロセスの startCore と HTTPS） ---

test('ADR 0205: the product Core matches the phrase on the stream and serves the button route only for screen operations', async (t) => {
  const clock = new Date('2026-10-05T09:00:00+09:00');
  const core = await startEventCore(t, {
    previewValid: false,
    now: () => clock,
    turns: { utcOffset: '+09:00' },
  });
  const device = await insertDevice(core.handle.store);
  const scope = await bootstrap(core, device);
  const streamTurn = (text: string) =>
    postJson(core, device, '/v1/stream/turns', {
      request_id: randomUUID(),
      command_scope_id: scope,
      text,
      input_kind: 'text',
      expected_canvas_revision: '0',
    });
  const pressButton = (origin: string | null) =>
    postJson(
      core,
      device,
      '/v1/stream/segment',
      { request_id: randomUUID(), command_scope_id: scope },
      origin === null ? {} : { 'buddy-input-origin': origin },
    );

  // まだ区切りがない。
  const empty = await pressButton('screen');
  assert.equal(empty.status, 200, empty.text);
  assert.deepEqual(
    (empty.json as unknown as StreamSegmentStartResponse).segment,
    null,
  );

  // 照合表の言い回し（製品の照合表）。最初の発言なので、流れの最初の区切りで受けてから、すぐ区切る。
  const phrase = await streamTurn(PHRASE);
  assert.equal(phrase.status, 200, phrase.text);
  assert(contract.valid('StreamTurnResponse', phrase.json), phrase.text);
  const phraseBody = phrase.json as unknown as StreamTurnResponse;
  assert.equal(phraseBody.status, 'session_control');
  assert.equal(phraseBody.session_control, 'start_new_segment');
  assert.equal(phraseBody.segment.open_reason, 'user_requested');
  assert.equal(phraseBody.segment.storage_mode, 'normal');
  assert.equal(phraseBody.segment.opened_at, '2026-10-05T00:00:00.000Z');
  // 指示の発言は保存した（7 日の期限）ので、その区切りが要約の由来になる。
  assert.equal(
    phraseBody.segment.carried_summary?.expires_at,
    '2026-10-12T00:00:00Z',
  );
  assert.equal(
    phraseBody.segment.carried_summary?.source_segment_ids.length,
    1,
  );
  assert.notEqual(
    phraseBody.segment.carried_summary?.source_segment_ids[0],
    phraseBody.segment.segment_id,
  );

  // 画面の操作でなければ断る（音声・チャット・システムの起点は 403、起点のヘッダーがなければ形式の検査で 422）。
  for (const origin of ['voice', 'chat', 'system', null]) {
    const refused = await pressButton(origin);
    if (origin === null) {
      assert.equal(refused.status, 422, refused.text);
      continue;
    }
    assert.equal(refused.status, 403, `${origin}: ${refused.text}`);
    assert.equal(
      (refused.json as { code?: string }).code,
      'screen_operation_required',
    );
  }
  // 会話・区切りの ID は送れない（契約の検査）。
  const withSession = await postJson(
    core,
    device,
    '/v1/stream/segment',
    {
      request_id: randomUUID(),
      command_scope_id: scope,
      session_id: phraseBody.segment.segment_id,
    },
    { 'buddy-input-origin': 'screen' },
  );
  assert.equal(withSession.status, 422, withSession.text);

  // 画面の「話を区切る」。発言のない区切りからでも、前の要約の由来と期限を引き継ぐ。
  const pressed = await pressButton('screen');
  assert.equal(pressed.status, 200, pressed.text);
  const pressedBody = pressed.json as unknown as StreamSegmentStartResponse;
  assert.equal(pressedBody.segment?.open_reason, 'user_requested');
  assert.notEqual(
    pressedBody.segment?.segment_id,
    phraseBody.segment.segment_id,
  );
  assert.deepEqual(
    pressedBody.segment?.carried_summary,
    phraseBody.segment.carried_summary,
  );
  const after = await streamTurn('こんにちは');
  assert.equal(after.status, 200, after.text);
  assert.equal(
    (after.json as unknown as StreamTurnResponse).segment.segment_id,
    pressedBody.segment?.segment_id,
  );
});
