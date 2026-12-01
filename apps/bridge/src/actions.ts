// ブリッジが中継する Core の経路（ADR 0143）。Muse 向けの REST（server.ts）と、コネクターの MCP（mcp.ts、ADR 0211）の
// 両方がここを使う。経路の範囲はここで閉じる: 承認・ペアリング・端末管理・OAuth の開始・Live・キャンバスは無い。
//
// - 応答は Core の状態と本文をそのまま返す（中継であって、解釈・再判定はしない。正本は Core）。例外は気づきの根拠
//   （ADR 0201）: 取り直した予定の題・メールの引用・抄録（本文に当たる値）を落とし、確かめられたか・引用の数・未読だけを
//   渡す（外部の LLM の窓口へ本文を渡さない。U689）。拒否（409・503 など）はそのまま中継する。
// - 調べ物の依頼は、ブリッジ専用の会話（セッション）を 1 つ持ち回して発言として送る（U254 の受け口）。
//   区切りの世代が進んで 409 になったら、会話を作り直して 1 回だけ送り直す。REST と MCP で同じ会話を使う。

import type { CoreClient, CoreClientOutcome } from './core-client.js';

export interface Reply {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

export const bridgeError = (
  status: number,
  code: string,
  message: string,
): Reply => ({
  status,
  body: { code, message },
});

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Core の結果をそのまま返す。届かない・証明書が違うときは、ブリッジ側の 503 にする（理由のコードだけ）。
export function relay(outcome: CoreClientOutcome): Reply {
  if (outcome.kind === 'response') {
    const body = isRecord(outcome.body)
      ? outcome.body
      : { value: outcome.body };
    return { status: outcome.status, body };
  }
  if (outcome.kind === 'certificate_mismatch')
    return bridgeError(
      503,
      'core_certificate_mismatch',
      '中枢の証明書がピン留めした指紋と違います。再ペアリングが必要です。',
    );
  return bridgeError(
    503,
    'core_unreachable',
    `中枢へ接続できません（${outcome.reason}）。`,
  );
}

// 気づきの根拠（CandidateEvidence）から本文に当たる値（sources の引用・題・位置、excerpt）を落とす（ADR 0201、U689）。
// 有効だった（200）ことと、照合できた引用の数・未読の部分の有無・抄録があるかだけを残す。形が想定外なら何も渡さない。
export function withholdEvidenceBody(reply: Reply): Reply {
  if (reply.status !== 200) return reply;
  const body = reply.body;
  const sources = body['sources'];
  if (
    typeof body['candidate_id'] !== 'string' ||
    !Array.isArray(sources) ||
    typeof body['unread'] !== 'boolean'
  )
    return bridgeError(
      502,
      'core_response_invalid',
      '中枢の根拠の応答の形が想定と違うため、渡しません。',
    );
  return {
    status: 200,
    body: {
      candidate_id: body['candidate_id'],
      request_entity_id: body['request_entity_id'] ?? null,
      request_revision: body['request_revision'] ?? null,
      evidence: 'confirmed',
      quote_count: sources.length,
      unread: body['unread'],
      excerpt_present:
        typeof body['excerpt'] === 'string' && body['excerpt'] !== '',
      body_withheld: true,
    },
  };
}

export interface CandidateStateInput {
  readonly event: string;
  readonly expectedState: string;
  readonly snoozeUntil: string | null;
}

export interface BridgeActions {
  listCandidates(): Promise<Reply>;
  candidateEvidence(candidateId: string): Promise<Reply>;
  changeCandidateState(
    candidateId: string,
    input: CandidateStateInput,
  ): Promise<Reply>;
  listConnections(): Promise<Reply>;
  connectionTargets(connectionId: string): Promise<Reply>;
  connectionSync(connectionId: string): Promise<Reply>;
  snapshot(): Promise<Reply>;
  budgetUsage(): Promise<Reply>;
  getOperation(operationId: string): Promise<Reply>;
  events(cursor: string): Promise<Reply>;
  research(text: string): Promise<Reply>;
}

interface ResearchSession {
  readonly sessionId: string;
  readonly segmentGeneration: string;
}

export function createBridgeActions(client: CoreClient): BridgeActions {
  let researchSession: ResearchSession | null = null;

  const createResearchSession = async (): Promise<
    { ok: true; session: ResearchSession } | { ok: false; reply: Reply }
  > => {
    const created = await client.command('POST', '/v1/sessions', {
      storage_mode: 'normal',
    });
    if (created.kind !== 'response' || created.status !== 201)
      return { ok: false, reply: relay(created) };
    const invalid = {
      ok: false as const,
      reply: bridgeError(
        503,
        'core_response_invalid',
        '中枢の応答が読めません。',
      ),
    };
    if (!isRecord(created.body)) return invalid;
    const sessionId = created.body['session_id'];
    const generation = created.body['segment_generation'];
    if (typeof sessionId !== 'string' || typeof generation !== 'string')
      return invalid;
    return {
      ok: true,
      session: { sessionId, segmentGeneration: generation },
    };
  };

  const research = async (text: string): Promise<Reply> => {
    if (researchSession === null) {
      const created = await createResearchSession();
      if (!created.ok) return created.reply;
      researchSession = created.session;
    }
    const sendTurn = async (
      session: ResearchSession,
    ): Promise<CoreClientOutcome> =>
      client.command(
        'POST',
        `/v1/sessions/${encodeURIComponent(session.sessionId)}/turns`,
        {
          text,
          input_kind: 'text',
          origin: {
            segment_id: session.sessionId,
            segment_generation: session.segmentGeneration,
          },
        },
      );
    const first = await sendTurn(researchSession);
    // 区切りの世代が進んだ（別の窓口の操作などで会話が進んだ）ときは、会話を作り直して 1 回だけ送り直す。
    // 409 は受付の前の照合の拒否で、発言は記録されていない。
    if (first.kind === 'response' && first.status === 409) {
      researchSession = null;
      const created = await createResearchSession();
      if (!created.ok) return created.reply;
      researchSession = created.session;
      return relay(await sendTurn(researchSession));
    }
    return relay(first);
  };

  const id = encodeURIComponent;

  return {
    listCandidates: async () => relay(await client.read('/v1/candidates')),
    candidateEvidence: async (candidateId) =>
      withholdEvidenceBody(
        relay(
          await client.command(
            'POST',
            `/v1/candidates/${id(candidateId)}/evidence`,
            {},
          ),
        ),
      ),
    // 形は Core の契約（CandidateStateCommand）が正本で、ブリッジは項目を絞って渡すだけ。起源は chat（ADR 0143）。
    changeCandidateState: async (candidateId, input) =>
      relay(
        await client.command(
          'POST',
          `/v1/candidates/${id(candidateId)}/state`,
          {
            event: input.event,
            expected_state: input.expectedState,
            snooze_until: input.snoozeUntil,
          },
          { inputOrigin: 'chat' },
        ),
      ),
    listConnections: async () => relay(await client.read('/v1/connections')),
    connectionTargets: async (connectionId) =>
      relay(await client.read(`/v1/connections/${id(connectionId)}/targets`)),
    connectionSync: async (connectionId) =>
      relay(await client.read(`/v1/connections/${id(connectionId)}/sync`)),
    snapshot: async () => relay(await client.read('/v1/snapshot')),
    budgetUsage: async () => relay(await client.read('/v1/budget/usage')),
    getOperation: async (operationId) =>
      relay(await client.read(`/v1/operations/${id(operationId)}`)),
    events: async (cursor) =>
      relay(await client.read(`/v1/events?cursor=${id(cursor)}`)),
    research,
  };
}
