// MCP の JSON-RPC とツールの試験（HTTP を通さない）。期待値は手で書く。
import assert from 'node:assert/strict';
import test from 'node:test';
import type { BridgeActions, Reply } from './actions.js';
import { mockActions } from './connector-test-support.js';
import type { McpContext } from './mcp.js';
import { classifyMessage, createMcpHandler } from './mcp.js';
import { formatAmount } from './mcp-tools.js';

const READ: McpContext = { scopes: ['buddy.read'] };
const WRITE: McpContext = { scopes: ['buddy.read', 'buddy.write'] };
const ID = '0b5cfc7e-3d0e-4a6f-9d2c-5b1f2f6a7c11';

async function call(
  name: string,
  args: unknown,
  replies: Partial<Record<keyof BridgeActions, Reply>> = {},
  context: McpContext = WRITE,
) {
  const { actions, calls } = mockActions(replies);
  const handler = createMcpHandler({ actions });
  const response = await handler.handle(
    {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name, arguments: args },
    },
    context,
  );
  return {
    calls,
    response,
    result: response?.result as
      | {
          content: { type: string; text: string }[];
          structuredContent?: Record<string, unknown>;
          isError?: boolean;
        }
      | undefined,
  };
}

test('classifyMessage tells requests, notifications, responses and invalid messages apart', () => {
  assert.deepEqual(classifyMessage({ jsonrpc: '2.0', id: 1, method: 'ping' }), {
    kind: 'request',
    id: 1,
    method: 'ping',
    params: undefined,
  });
  assert.deepEqual(
    classifyMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    { kind: 'notification', method: 'notifications/initialized' },
  );
  assert.deepEqual(classifyMessage({ jsonrpc: '2.0', id: 3, result: {} }), {
    kind: 'response',
  });
  assert.deepEqual(classifyMessage({ id: 1, method: 'ping' }), {
    kind: 'invalid',
    id: 1,
  });
  assert.deepEqual(
    classifyMessage({ jsonrpc: '2.0', id: { nested: true }, method: 'ping' }),
    { kind: 'invalid', id: null },
  );
  assert.deepEqual(classifyMessage('text'), { kind: 'invalid', id: null });
});

test('every tool has a title, a hint, a short name and a closed input schema', async () => {
  const { actions } = mockActions();
  const handler = createMcpHandler({ actions });
  const response = await handler.handle(
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    WRITE,
  );
  const tools = (response?.result as { tools: Record<string, unknown>[] })
    .tools;
  assert.equal(tools.length, 7);
  for (const tool of tools) {
    const annotations = tool['annotations'] as Record<string, unknown>;
    assert.ok((tool['name'] as string).length <= 64);
    assert.equal(typeof tool['title'], 'string');
    assert.equal(annotations['title'], tool['title']);
    const schema = tool['inputSchema'] as Record<string, unknown>;
    assert.equal(schema['type'], 'object');
    assert.equal(schema['additionalProperties'], false);
    if (annotations['readOnlyHint'] === true)
      assert.equal(annotations['destructiveHint'], false);
    else assert.equal(annotations['destructiveHint'], true);
  }
  const writes = tools
    .filter(
      (tool) =>
        (tool['annotations'] as Record<string, unknown>)['readOnlyHint'] !==
        true,
    )
    .map((tool) => tool['name']);
  assert.deepEqual(writes, ['update_candidate_state', 'request_research']);
});

test('params that are not an object, and missing initialize fields, are invalid params', async () => {
  const { actions } = mockActions();
  const handler = createMcpHandler({ actions });
  assert.deepEqual(
    await handler.handle(
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: [1] },
      READ,
    ),
    {
      jsonrpc: '2.0',
      id: 2,
      error: { code: -32602, message: 'params must be an object' },
    },
  );
  assert.deepEqual(
    await handler.handle(
      { jsonrpc: '2.0', id: 3, method: 'initialize', params: {} },
      READ,
    ),
    {
      jsonrpc: '2.0',
      id: 3,
      error: { code: -32602, message: 'protocolVersion is required' },
    },
  );
});

test('list_candidates drops the deadline original text and keeps titles and counts', async () => {
  const { result, calls } = await call(
    'list_candidates',
    { limit: 1 },
    {
      listCandidates: {
        status: 200,
        body: {
          candidates: [
            {
              candidate_id: ID,
              kind: 'mail_deadline',
              state: 'new',
              request_entity_id: null,
              request_revision: null,
              source_revision: null,
              notification_key: 'h',
              title: '合成の申込の締切',
              deadline: {
                kind: 'date',
                date: '2030-10-12',
                original_text: '合成の原文 12日まで',
              },
              initial_import: false,
              unread_partial: true,
              related_analysis: null,
              operation_ids: ['op-1'],
            },
            {
              candidate_id: '1b5cfc7e-3d0e-4a6f-9d2c-5b1f2f6a7c11',
              kind: 'schedule_overlap',
              state: 'seen',
              title: '合成の予定の重なり',
              deadline: { kind: 'none' },
              unread_partial: false,
              operation_ids: [],
            },
          ],
          counts: {
            new: 1,
            seen: 1,
            acted: 0,
            dismissed: 4,
            snoozed: 2,
            resolved: 0,
          },
          next_cursor: null,
          zone: 'Asia/Tokyo',
          as_of: '2030-10-09T03:00:00Z',
        },
      },
    },
    READ,
  );
  assert.deepEqual(calls, [{ name: 'listCandidates', args: [] }]);
  assert.deepEqual(result?.structuredContent, {
    as_of: '2030-10-09T03:00:00Z',
    zone: 'Asia/Tokyo',
    counts: {
      new: 1,
      seen: 1,
      acted: 0,
      dismissed: 4,
      snoozed: 2,
      resolved: 0,
    },
    candidates: [
      {
        candidate_id: ID,
        kind: 'mail_deadline',
        kind_label: 'メールの期限',
        state: 'new',
        state_label: '新着',
        title: '合成の申込の締切',
        deadline: { kind: 'date', date: '2030-10-12' },
        unread_partial: true,
        operation_count: 1,
      },
    ],
    truncated: true,
  });
  const text = result?.content[0]?.text ?? '';
  assert.match(text, /合成の申込の締切/u);
  assert.match(text, /期限 2030-10-12/u);
  assert.doesNotMatch(JSON.stringify(result), /原文/u);
});

test('tool input is checked with specific errors and Core is not called', async () => {
  const cases: [string, unknown, RegExp][] = [
    ['list_candidates', { limit: 0 }, /limit: 1〜50/u],
    ['list_candidates', { state: 'dismissed' }, /state:/u],
    ['list_candidates', { extra: true }, /知らない入力の項目です: extra/u],
    ['get_candidate_evidence', {}, /candidate_id が必要です/u],
    ['get_candidate_evidence', { candidate_id: 'c-1' }, /UUID/u],
    [
      'update_candidate_state',
      { candidate_id: ID, event: 'snooze', expected_state: 'new' },
      /snooze_until が必要/u,
    ],
    [
      'update_candidate_state',
      {
        candidate_id: ID,
        event: 'dismiss',
        expected_state: 'new',
        snooze_until: '2030-10-10T00:00:00Z',
      },
      /snooze のときだけ/u,
    ],
    [
      'update_candidate_state',
      {
        candidate_id: ID,
        event: 'snooze',
        expected_state: 'new',
        snooze_until: '2030-10-10 09:00',
      },
      /RFC 3339/u,
    ],
    [
      'update_candidate_state',
      { candidate_id: ID, event: 'approve', expected_state: 'new' },
      /event:/u,
    ],
    ['request_research', { text: '   ' }, /1〜4000 文字/u],
    ['request_research', { text: 'x'.repeat(4001) }, /1〜4000 文字/u],
    ['get_operation_status', { operation_id: 42 }, /UUID/u],
  ];
  for (const [name, args, pattern] of cases) {
    const { result, calls } = await call(name, args);
    assert.equal(result?.isError, true, `${name} ${JSON.stringify(args)}`);
    assert.match(result?.content[0]?.text ?? '', pattern);
    assert.deepEqual(calls, []);
  }
  const notObject = await call('list_candidates', [1]);
  assert.equal(notObject.result?.isError, true);
});

test('a Core refusal becomes a tool error with the status and code only', async () => {
  const { result } = await call(
    'update_candidate_state',
    { candidate_id: ID, event: 'dismiss', expected_state: 'new' },
    {
      changeCandidateState: {
        status: 409,
        body: { code: 'conflict', message: 'Core の内部の文' },
      },
    },
  );
  assert.equal(result?.isError, true);
  assert.deepEqual(result?.structuredContent, {
    error: { status: 409, code: 'conflict' },
  });
  assert.match(result?.content[0]?.text ?? '', /一覧を取り直し/u);
  assert.doesNotMatch(result?.content[0]?.text ?? '', /Core の内部の文/u);
});

test('evidence, operation and overview summaries omit bodies, recipients and turns', async () => {
  const evidence = await call(
    'get_candidate_evidence',
    { candidate_id: ID },
    {
      candidateEvidence: {
        status: 200,
        body: {
          candidate_id: ID,
          request_entity_id: null,
          request_revision: null,
          evidence: 'confirmed',
          quote_count: 2,
          unread: false,
          excerpt_present: true,
          body_withheld: true,
        },
      },
    },
    READ,
  );
  assert.match(evidence.result?.content[0]?.text ?? '', /照合できた引用 2 件/u);

  const operation = await call(
    'get_operation_status',
    { operation_id: ID },
    {
      getOperation: {
        status: 200,
        body: {
          operation_id: ID,
          operation_kind: 'mail.send',
          content_version: 3,
          content_hash: 'h',
          state_revision: 4,
          state: 'awaiting_approval',
          approval_state: 'none',
          allowed_actions: ['preview', 'approve', 'cancel'],
          result: null,
        },
      },
    },
    READ,
  );
  assert.deepEqual(operation.result?.structuredContent, {
    operation_id: ID,
    operation_kind: 'mail.send',
    operation_kind_label: 'メールの送信',
    state: 'awaiting_approval',
    state_label: '承認待ち',
    approval_state: 'none',
    result_status: null,
  });
  assert.match(
    operation.result?.content[0]?.text ?? '',
    /デスクトップで行います/u,
  );

  const overview = await call(
    'get_status_overview',
    {},
    {
      snapshot: {
        status: 200,
        body: {
          view: 'full',
          budget_hold: {
            held: true,
            reasons: ['config_invalid'],
            held_pools: [{ pool_id: 'llm', hold_reasons: ['limit_reached'] }],
          },
          sessions: [
            { session_id: 's', turns: [{ text: '合成の発言の本文' }] },
          ],
          candidates: [{}, {}],
          operations: [
            { state: 'awaiting_approval' },
            { state: 'succeeded' },
            { state: 'awaiting_approval' },
          ],
        },
      },
      budgetUsage: {
        status: 200,
        body: {
          currency: 'USD',
          current_month: '2030-10',
          months: [
            {
              budget_month: '2030-10',
              pools: [
                {
                  pool_id: 'llm',
                  limit: { currency: 'USD', amount: '20000000' },
                  settled: { currency: 'USD', amount: '1250000' },
                  unsettled_reserved: { currency: 'USD', amount: '0' },
                  hold_reasons: ['limit_reached'],
                },
              ],
            },
          ],
          pending_reservations: [{}],
        },
      },
    },
    READ,
  );
  assert.deepEqual(overview.result?.structuredContent, {
    view: 'full',
    budget_hold: {
      held: true,
      reasons: ['予算の設定の確認が必要', '上限に達した'],
    },
    candidate_count: 2,
    operation_counts: { awaiting_approval: 2, succeeded: 1 },
    budget: {
      current_month: '2030-10',
      pools: [
        {
          pool_id: 'llm',
          limit: '20 USD',
          settled: '1.25 USD',
          unsettled_reserved: '0 USD',
          held: true,
        },
      ],
      pending_reservation_count: 1,
    },
  });
  assert.doesNotMatch(JSON.stringify(overview.result), /合成の発言の本文/u);
  assert.doesNotMatch(JSON.stringify(overview.result), /config_invalid/u);
});

test('connection status drops target ids and summarises sync', async () => {
  const { result, calls } = await call(
    'get_connection_status',
    { connection_id: ID },
    {
      listConnections: {
        status: 200,
        body: {
          connections: [
            {
              connection_id: ID,
              provider: 'google',
              status: 'needs_reauth',
              access: 'read',
              granted_scopes: ['scope-a'],
              targets: {
                calendar_ids: ['person@example.com', 'team@example.com'],
                mail_container_ids: ['INBOX'],
              },
            },
          ],
        },
      },
      connectionSync: {
        status: 200,
        body: {
          connection_id: ID,
          state: {
            last_incremental_completed_at: '2030-10-09T02:00:00Z',
            last_full_reconciled_at: null,
            committed_watermark: '2030-10-09T01:59:00Z',
            pending_incremental: false,
            pending_full: true,
            provider_cursor: 'secret-cursor',
          },
          active_batch: null,
          last_attempt_at: '2030-10-09T02:00:00Z',
        },
      },
    },
    READ,
  );
  assert.deepEqual(
    calls.map((entry) => entry.name),
    ['listConnections', 'connectionSync'],
  );
  assert.deepEqual(result?.structuredContent, {
    connections: [
      {
        connection_id: ID,
        provider: 'google',
        provider_label: 'Google',
        status: 'needs_reauth',
        status_label: '再認証が必要',
        access: 'read',
        calendar_count: 2,
        mail_folder_count: 1,
      },
    ],
    sync: {
      connection_id: ID,
      last_incremental_completed_at: '2030-10-09T02:00:00Z',
      last_full_reconciled_at: null,
      committed_watermark: '2030-10-09T01:59:00Z',
      pending_incremental: false,
      pending_full: true,
      active_scan: null,
      last_attempt_at: '2030-10-09T02:00:00Z',
    },
  });
  assert.doesNotMatch(JSON.stringify(result), /example\.com|secret-cursor/u);
});

test('research relays background acceptance without resending', async () => {
  const { result, calls } = await call(
    'request_research',
    { text: '合成の調べ物' },
    {
      research: {
        status: 202,
        body: {
          status: 'background',
          workflow_id: ID,
          reply_text: null,
          result_view: { secret: true },
        },
      },
    },
  );
  assert.deepEqual(calls, [{ name: 'research', args: ['合成の調べ物'] }]);
  assert.deepEqual(result?.structuredContent, {
    status: 'background',
    workflow_id: ID,
    reply_text: null,
  });
  const failed = await call(
    'request_research',
    { text: '合成の調べ物' },
    { research: { status: 503, body: { code: 'core_unreachable' } } },
  );
  assert.equal(failed.result?.isError, true);
  assert.equal(failed.calls.length, 1);
});

test('the candidates view is served as an MCP App resource', async () => {
  const { actions } = mockActions();
  const handler = createMcpHandler({ actions });
  const list = await handler.handle(
    { jsonrpc: '2.0', id: 1, method: 'resources/list' },
    READ,
  );
  const resources = (list?.result as { resources: Record<string, unknown>[] })
    .resources;
  assert.equal(resources[0]?.['uri'], 'ui://buddy/candidates.html');
  assert.equal(resources[0]?.['mimeType'], 'text/html;profile=mcp-app');
  const read = await handler.handle(
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'resources/read',
      params: { uri: 'ui://buddy/candidates.html' },
    },
    READ,
  );
  const content = (read?.result as { contents: Record<string, unknown>[] })
    .contents[0];
  assert.match(String(content?.['text']), /ui\/initialize/u);
  assert.match(String(content?.['text']), /textContent/u);
  assert.doesNotMatch(
    String(content?.['text']),
    /innerHTML|fetch\(|XMLHttpRequest|https:\/\//u,
  );
  assert.deepEqual(content?.['_meta'], {
    ui: { csp: { connectDomains: [] }, prefersBorder: false },
  });
  const missing = await handler.handle(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'resources/read',
      params: { uri: 'ui://buddy/other.html' },
    },
    READ,
  );
  assert.deepEqual(missing?.error, {
    code: -32002,
    message: 'Resource not found',
  });
});

test('formatAmount turns millionths into a trimmed decimal', () => {
  assert.equal(formatAmount({ currency: 'USD', amount: '0' }), '0 USD');
  assert.equal(formatAmount({ currency: 'USD', amount: '1500000' }), '1.5 USD');
  assert.equal(formatAmount({ currency: 'JPY', amount: '1' }), '0.000001 JPY');
  assert.equal(formatAmount({ currency: 'USD', amount: '-1' }), null);
  assert.equal(formatAmount(null), null);
});
