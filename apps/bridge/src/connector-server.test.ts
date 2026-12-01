// コネクターの窓口（OAuth と MCP の HTTP）の試験。期待値は手で書く。時計は注入する。実際の Claude・Muse・Tailscale へは
// 接続しない（ループバックの模擬の窓口だけ）。
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { BridgeActions, Reply } from './actions.js';
import { createConnectorServer } from './connector-server.js';
import {
  createFileConnectorStore,
  createMemoryConnectorStore,
} from './connector-store.js';
import type { ConnectorStore } from './connector-store.js';
import {
  CLAUDE_CALLBACK,
  form,
  mockActions,
  PKCE_CHALLENGE,
  PKCE_VERIFIER,
  PUBLIC_BASE,
  requestIdOf,
} from './connector-test-support.js';
import type { RecordedAction } from './connector-test-support.js';
import { issueConnectCode, revokeGrants } from './oauth.js';
import type { AuditEntry } from './server.js';

const CODE = 'ABCDEFGHJKMNPQRS';
const START = Date.parse('2030-10-09T03:00:00Z');

interface Harness {
  readonly base: string;
  readonly store: ConnectorStore;
  readonly calls: RecordedAction[];
  readonly audit: AuditEntry[];
  advance(ms: number): void;
  now(): Date;
}

async function withConnector(
  body: (h: Harness) => Promise<void>,
  options: {
    replies?: Partial<Record<keyof BridgeActions, Reply>>;
    store?: ConnectorStore;
    rateLimitPerMinute?: number;
  } = {},
): Promise<void> {
  let nowMs = START;
  const store = options.store ?? createMemoryConnectorStore();
  const { actions, calls } = mockActions(options.replies);
  const audit: AuditEntry[] = [];
  const server = createConnectorServer({
    publicBaseUrl: PUBLIC_BASE,
    listen: { host: '127.0.0.1', port: 0 },
    actions,
    store,
    audit: (entry) => audit.push(entry),
    now: () => new Date(nowMs),
    ...(options.rateLimitPerMinute === undefined
      ? {}
      : { rateLimitPerMinute: options.rateLimitPerMinute }),
  });
  await server.listen();
  try {
    await body({
      base: `http://127.0.0.1:${server.port}`,
      store,
      calls,
      audit,
      advance: (ms) => {
        nowMs += ms;
      },
      now: () => new Date(nowMs),
    });
  } finally {
    await server.close();
  }
}

const json = async (response: Response): Promise<Record<string, unknown>> =>
  (await response.json()) as Record<string, unknown>;

async function register(
  base: string,
  redirectUris: readonly string[] = [CLAUDE_CALLBACK],
): Promise<string> {
  const response = await fetch(`${base}/oauth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Claude',
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });
  assert.equal(response.status, 201);
  return (await json(response))['client_id'] as string;
}

function authorizeUrl(
  base: string,
  clientId: string,
  overrides: Readonly<Record<string, string | null>> = {},
): string {
  const params: Record<string, string | null> = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CLAUDE_CALLBACK,
    code_challenge: PKCE_CHALLENGE,
    code_challenge_method: 'S256',
    state: 'state-1',
    scope: 'buddy.read buddy.write',
    resource: `${PUBLIC_BASE}/mcp`,
    ...overrides,
  };
  const url = new URL(`${base}/oauth/authorize`);
  for (const [key, value] of Object.entries(params))
    if (value !== null) url.searchParams.set(key, value);
  return url.toString();
}

// 登録から許可・トークンまでを通す。返すのはトークンの応答。
async function connect(
  h: Harness,
  options: { readonly write?: boolean; readonly clientId?: string } = {},
): Promise<{
  access: string;
  refresh: string;
  scope: string;
  clientId: string;
  code: string;
}> {
  const clientId = options.clientId ?? (await register(h.base));
  await issueConnectCode(h.store, h.now(), CODE);
  const page = await fetch(authorizeUrl(h.base, clientId));
  assert.equal(page.status, 200);
  const requestId = requestIdOf(await page.text());
  const decided = await fetch(
    `${h.base}/oauth/authorize`,
    form({
      request_id: requestId,
      connect_code: 'abcd-efgh-jkmn-pqrs',
      decision: 'allow',
      ...(options.write === true ? { allow_write: 'on' } : {}),
    }),
  );
  assert.equal(decided.status, 303);
  const location = new URL(decided.headers.get('location') ?? '');
  assert.equal(`${location.origin}${location.pathname}`, CLAUDE_CALLBACK);
  assert.equal(location.searchParams.get('state'), 'state-1');
  assert.equal(location.searchParams.get('iss'), PUBLIC_BASE);
  const code = location.searchParams.get('code') ?? '';
  const token = await fetch(
    `${h.base}/oauth/token`,
    form({
      grant_type: 'authorization_code',
      code,
      redirect_uri: CLAUDE_CALLBACK,
      client_id: clientId,
      code_verifier: PKCE_VERIFIER,
      resource: `${PUBLIC_BASE}/mcp`,
    }),
  );
  assert.equal(token.status, 200);
  assert.equal(token.headers.get('cache-control'), 'no-store');
  const body = await json(token);
  assert.equal(body['token_type'], 'Bearer');
  assert.equal(body['expires_in'], 3600);
  return {
    access: body['access_token'] as string,
    refresh: body['refresh_token'] as string,
    scope: body['scope'] as string,
    clientId,
    code,
  };
}

let rpcId = 0;
async function rpc(
  base: string,
  access: string,
  method: string,
  params: Record<string, unknown> = {},
  headers: Readonly<Record<string, string>> = {},
): Promise<Response> {
  rpcId += 1;
  return fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${access}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params }),
  });
}

test('discovery metadata matches the MCP URL and lists S256 only', async () => {
  await withConnector(async (h) => {
    for (const path of [
      '/.well-known/oauth-protected-resource',
      '/.well-known/oauth-protected-resource/mcp',
    ]) {
      const response = await fetch(`${h.base}${path}`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        resource: 'https://bridge.example.com/mcp',
        authorization_servers: ['https://bridge.example.com'],
        scopes_supported: ['buddy.read', 'buddy.write'],
        bearer_methods_supported: ['header'],
        resource_name: 'Buddy',
      });
    }
    const server = await json(
      await fetch(`${h.base}/.well-known/oauth-authorization-server`),
    );
    assert.equal(server['issuer'], 'https://bridge.example.com');
    assert.equal(
      server['authorization_endpoint'],
      'https://bridge.example.com/oauth/authorize',
    );
    assert.equal(
      server['token_endpoint'],
      'https://bridge.example.com/oauth/token',
    );
    assert.equal(
      server['registration_endpoint'],
      'https://bridge.example.com/oauth/register',
    );
    assert.equal(
      server['revocation_endpoint'],
      'https://bridge.example.com/oauth/revoke',
    );
    assert.deepEqual(server['code_challenge_methods_supported'], ['S256']);
    assert.deepEqual(server['token_endpoint_auth_methods_supported'], ['none']);
    assert.deepEqual(server['grant_types_supported'], [
      'authorization_code',
      'refresh_token',
    ]);
    assert.deepEqual(server['response_types_supported'], ['code']);
    assert.equal(server['client_id_metadata_document_supported'], false);
  });
});

test('an unauthenticated MCP request gets 401 with resource_metadata', async () => {
  await withConnector(async (h) => {
    const none = await fetch(`${h.base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    assert.equal(none.status, 401);
    assert.equal(
      none.headers.get('www-authenticate'),
      'Bearer resource_metadata="https://bridge.example.com/.well-known/oauth-protected-resource", scope="buddy.read buddy.write"',
    );
    const wrong = await rpc(h.base, 'not-a-token', 'ping');
    assert.equal(wrong.status, 401);
    assert.equal(
      wrong.headers.get('www-authenticate'),
      'Bearer error="invalid_token", resource_metadata="https://bridge.example.com/.well-known/oauth-protected-resource", scope="buddy.read buddy.write"',
    );
    assert.equal(h.calls.length, 0);
  });
});

test('dynamic registration accepts https and loopback http redirects only', async () => {
  await withConnector(async (h) => {
    const accepted = await fetch(`${h.base}/oauth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude Code',
        redirect_uris: [
          'http://localhost:33418/callback',
          'http://127.0.0.1:33418/callback',
        ],
        token_endpoint_auth_method: 'client_secret_post',
      }),
    });
    assert.equal(accepted.status, 201);
    const body = await json(accepted);
    assert.equal(body['token_endpoint_auth_method'], 'none');
    assert.equal(body['client_secret'], undefined);
    assert.deepEqual(body['redirect_uris'], [
      'http://localhost:33418/callback',
      'http://127.0.0.1:33418/callback',
    ]);
    for (const bad of [
      ['http://example.com/callback'],
      ['javascript:alert(1)'],
      ['https://example.com/callback#fragment'],
      ['com.example.app:/callback'],
      ['https://someone@example.com/callback'],
      [],
      'https://example.com/callback',
    ]) {
      const response = await fetch(`${h.base}/oauth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ redirect_uris: bad }),
      });
      assert.equal(response.status, 400, JSON.stringify(bad));
      assert.equal((await json(response))['error'], 'invalid_redirect_uri');
    }
    const wrongType = await fetch(`${h.base}/oauth/register`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ redirect_uris: [CLAUDE_CALLBACK] }),
    });
    assert.equal(wrongType.status, 400);
    const implicit = await fetch(`${h.base}/oauth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        redirect_uris: [CLAUDE_CALLBACK],
        response_types: ['token'],
      }),
    });
    assert.equal(implicit.status, 400);
    assert.equal((await json(implicit))['error'], 'invalid_client_metadata');
  });
});

test('read-only consent: tools/list hides write tools and write calls are refused', async () => {
  await withConnector(async (h) => {
    const tokens = await connect(h);
    assert.equal(tokens.scope, 'buddy.read');
    const list = await json(await rpc(h.base, tokens.access, 'tools/list'));
    const names = (
      (list['result'] as Record<string, unknown>)['tools'] as { name: string }[]
    ).map((tool) => tool.name);
    assert.deepEqual(names, [
      'list_candidates',
      'get_candidate_evidence',
      'get_connection_status',
      'get_status_overview',
      'get_operation_status',
    ]);
    const call = await json(
      await rpc(h.base, tokens.access, 'tools/call', {
        name: 'update_candidate_state',
        arguments: {
          candidate_id: '0b5cfc7e-3d0e-4a6f-9d2c-5b1f2f6a7c11',
          event: 'dismiss',
          expected_state: 'new',
        },
      }),
    );
    const result = call['result'] as Record<string, unknown>;
    assert.equal(result['isError'], true);
    assert.deepEqual(result['structuredContent'], {
      error: { code: 'insufficient_scope' },
    });
    assert.deepEqual(h.calls, []);
  });
});

test('write consent exposes the state change and relays it to Core', async () => {
  await withConnector(
    async (h) => {
      const tokens = await connect(h, { write: true });
      assert.equal(tokens.scope, 'buddy.read buddy.write');
      const call = await json(
        await rpc(h.base, tokens.access, 'tools/call', {
          name: 'update_candidate_state',
          arguments: {
            candidate_id: '0b5cfc7e-3d0e-4a6f-9d2c-5b1f2f6a7c11',
            event: 'snooze',
            expected_state: 'seen',
            snooze_until: '2030-10-10T00:00:00Z',
          },
        }),
      );
      const result = call['result'] as Record<string, unknown>;
      assert.equal(result['isError'], undefined);
      assert.deepEqual(h.calls, [
        {
          name: 'changeCandidateState',
          args: [
            '0b5cfc7e-3d0e-4a6f-9d2c-5b1f2f6a7c11',
            {
              event: 'snooze',
              expectedState: 'seen',
              snoozeUntil: '2030-10-10T00:00:00Z',
            },
          ],
        },
      ]);
    },
    {
      replies: {
        changeCandidateState: {
          status: 200,
          body: {
            candidate_id: '0b5cfc7e-3d0e-4a6f-9d2c-5b1f2f6a7c11',
            kind: 'mail_deadline',
            state: 'snoozed',
            title: '合成の題',
            deadline: { kind: 'none' },
            unread_partial: false,
            operation_ids: [],
          },
        },
      },
    },
  );
});

test('PKCE: plain or missing S256 is refused, and a wrong verifier fails', async () => {
  await withConnector(async (h) => {
    const clientId = await register(h.base);
    const plain = await fetch(
      authorizeUrl(h.base, clientId, { code_challenge_method: 'plain' }),
      { redirect: 'manual' },
    );
    assert.equal(plain.status, 302);
    const plainLocation = new URL(plain.headers.get('location') ?? '');
    assert.equal(plainLocation.searchParams.get('error'), 'invalid_request');
    assert.equal(plainLocation.searchParams.get('state'), 'state-1');
    const missing = await fetch(
      authorizeUrl(h.base, clientId, {
        code_challenge: null,
        code_challenge_method: null,
      }),
      { redirect: 'manual' },
    );
    assert.equal(
      new URL(missing.headers.get('location') ?? '').searchParams.get('error'),
      'invalid_request',
    );
    // 許可を通し、違う verifier で交換する。
    await issueConnectCode(h.store, h.now(), CODE);
    const page = await fetch(authorizeUrl(h.base, clientId));
    const decided = await fetch(
      `${h.base}/oauth/authorize`,
      form({
        request_id: requestIdOf(await page.text()),
        connect_code: CODE,
        decision: 'allow',
      }),
    );
    const code =
      new URL(decided.headers.get('location') ?? '').searchParams.get('code') ??
      '';
    const token = await fetch(
      `${h.base}/oauth/token`,
      form({
        grant_type: 'authorization_code',
        code,
        redirect_uri: CLAUDE_CALLBACK,
        client_id: clientId,
        code_verifier: 'x'.repeat(43),
      }),
    );
    assert.equal(token.status, 400);
    assert.equal((await json(token))['error'], 'invalid_grant');
  });
});

test('an authorization code works once; a replay revokes the grant', async () => {
  await withConnector(async (h) => {
    const tokens = await connect(h);
    assert.equal((await rpc(h.base, tokens.access, 'ping')).status, 200);
    const replay = await fetch(
      `${h.base}/oauth/token`,
      form({
        grant_type: 'authorization_code',
        code: tokens.code,
        redirect_uri: CLAUDE_CALLBACK,
        client_id: tokens.clientId,
        code_verifier: PKCE_VERIFIER,
      }),
    );
    assert.equal(replay.status, 400);
    assert.equal((await json(replay))['error'], 'invalid_grant');
    assert.equal((await rpc(h.base, tokens.access, 'ping')).status, 401);
    assert.deepEqual((await h.store.read()).grants, []);
  });
});

test('an authorization code expires after two minutes', async () => {
  await withConnector(async (h) => {
    const clientId = await register(h.base);
    await issueConnectCode(h.store, h.now(), CODE);
    const page = await fetch(authorizeUrl(h.base, clientId));
    const decided = await fetch(
      `${h.base}/oauth/authorize`,
      form({
        request_id: requestIdOf(await page.text()),
        connect_code: CODE,
        decision: 'allow',
      }),
    );
    const code =
      new URL(decided.headers.get('location') ?? '').searchParams.get('code') ??
      '';
    h.advance(121_000);
    const token = await fetch(
      `${h.base}/oauth/token`,
      form({
        grant_type: 'authorization_code',
        code,
        redirect_uri: CLAUDE_CALLBACK,
        client_id: clientId,
        code_verifier: PKCE_VERIFIER,
      }),
    );
    assert.equal(token.status, 400);
    assert.equal((await json(token))['error'], 'invalid_grant');
  });
});

test('refresh rotates tokens; reusing an old refresh token revokes the grant', async () => {
  await withConnector(async (h) => {
    const first = await connect(h);
    h.advance(55 * 60_000);
    const rotated = await fetch(
      `${h.base}/oauth/token`,
      form({
        grant_type: 'refresh_token',
        refresh_token: first.refresh,
        client_id: first.clientId,
      }),
    );
    assert.equal(rotated.status, 200);
    const second = await json(rotated);
    assert.notEqual(second['refresh_token'], first.refresh);
    assert.notEqual(second['access_token'], first.access);
    assert.equal(second['scope'], 'buddy.read');
    // 古いアクセストークンは回転で無効、新しいものは有効。
    assert.equal((await rpc(h.base, first.access, 'ping')).status, 401);
    const secondAccess = second['access_token'] as string;
    assert.equal((await rpc(h.base, secondAccess, 'ping')).status, 200);
    // 使い終わった refresh token を再び出す → 許可ごと失効。
    const reuse = await fetch(
      `${h.base}/oauth/token`,
      form({
        grant_type: 'refresh_token',
        refresh_token: first.refresh,
        client_id: first.clientId,
      }),
    );
    assert.equal(reuse.status, 400);
    assert.equal((await json(reuse))['error'], 'invalid_grant');
    assert.equal((await rpc(h.base, secondAccess, 'ping')).status, 401);
    const afterReuse = await fetch(
      `${h.base}/oauth/token`,
      form({
        grant_type: 'refresh_token',
        refresh_token: second['refresh_token'] as string,
        client_id: first.clientId,
      }),
    );
    assert.equal((await json(afterReuse))['error'], 'invalid_grant');
  });
});

test('an access token expires after an hour', async () => {
  await withConnector(async (h) => {
    const tokens = await connect(h);
    h.advance(3600_000);
    assert.equal((await rpc(h.base, tokens.access, 'ping')).status, 401);
  });
});

test('revocation by the endpoint and by the CLI takes effect on the next request', async () => {
  await withConnector(async (h) => {
    const one = await connect(h);
    const revoked = await fetch(
      `${h.base}/oauth/revoke`,
      form({ token: one.refresh, client_id: one.clientId }),
    );
    assert.equal(revoked.status, 200);
    assert.equal((await rpc(h.base, one.access, 'ping')).status, 401);
    const unknown = await fetch(
      `${h.base}/oauth/revoke`,
      form({ token: 'unknown-token' }),
    );
    assert.equal(unknown.status, 200);

    const two = await connect(h);
    assert.equal((await rpc(h.base, two.access, 'ping')).status, 200);
    const grantId = (await h.store.read()).grants[0]?.grant_id ?? '';
    assert.equal(await revokeGrants(h.store, { grantId }), 1);
    assert.equal((await rpc(h.base, two.access, 'ping')).status, 401);
  });
});

test('wrong connect codes: five discard the code, ten lock authorization for 15 minutes', async () => {
  await withConnector(async (h) => {
    const clientId = await register(h.base);
    await issueConnectCode(h.store, h.now(), CODE);
    const page = await fetch(authorizeUrl(h.base, clientId));
    const requestId = requestIdOf(await page.text());
    const attempt = (code: string) =>
      fetch(
        `${h.base}/oauth/authorize`,
        form({ request_id: requestId, connect_code: code, decision: 'allow' }),
      );
    const first = await attempt('ZZZZ-ZZZZ-ZZZZ-ZZZZ');
    assert.equal(first.status, 401);
    assert.match(await first.text(), /あと 4 回/u);
    for (let index = 0; index < 4; index += 1)
      assert.equal((await attempt('ZZZZZZZZZZZZZZZZ')).status, 401);
    // 5 回の誤りでコードは捨てた。正しいコードでも通らない。
    const discarded = await attempt(CODE);
    assert.equal(discarded.status, 401);
    assert.match(await discarded.text(), /使える接続コードがありません/u);
    assert.equal((await h.store.read()).connect_code, null);
    // 新しいコードでも誤りを重ね、窓の中の 10 回目で止まる。
    await issueConnectCode(h.store, h.now(), CODE);
    for (let index = 0; index < 3; index += 1)
      assert.equal((await attempt('ZZZZZZZZZZZZZZZZ')).status, 401);
    const locked = await attempt('ZZZZZZZZZZZZZZZZ');
    assert.equal(locked.status, 429);
    assert.match(await locked.text(), /許可を一時的に止めています/u);
    // 止めている間は、新しい許可の画面も開かない。
    await issueConnectCode(h.store, h.now(), CODE);
    const blocked = await fetch(authorizeUrl(h.base, clientId));
    assert.equal(blocked.status, 429);
    // 15 分後には開く。
    h.advance(15 * 60_000);
    const reopened = await fetch(authorizeUrl(h.base, clientId));
    assert.equal(reopened.status, 200);
  });
});

test('deny returns access_denied to the client without a code', async () => {
  await withConnector(async (h) => {
    const clientId = await register(h.base);
    const page = await fetch(authorizeUrl(h.base, clientId));
    const denied = await fetch(
      `${h.base}/oauth/authorize`,
      form({ request_id: requestIdOf(await page.text()), decision: 'deny' }),
    );
    assert.equal(denied.status, 303);
    const location = new URL(denied.headers.get('location') ?? '');
    assert.equal(location.searchParams.get('error'), 'access_denied');
    assert.equal(location.searchParams.get('code'), null);
    assert.equal(location.searchParams.get('state'), 'state-1');
  });
});

test('authorize: unknown client or unregistered redirect shows a page, never redirects', async () => {
  await withConnector(async (h) => {
    const clientId = await register(h.base);
    const unknown = await fetch(authorizeUrl(h.base, 'not-registered'), {
      redirect: 'manual',
    });
    assert.equal(unknown.status, 400);
    assert.equal(unknown.headers.get('location'), null);
    const other = await fetch(
      authorizeUrl(h.base, clientId, {
        redirect_uri: 'https://attacker.example.net/callback',
      }),
      { redirect: 'manual' },
    );
    assert.equal(other.status, 400);
    assert.equal(other.headers.get('location'), null);
    assert.match(await other.text(), /戻り先が登録と違います/u);
    const target = await fetch(
      authorizeUrl(h.base, clientId, {
        resource: 'https://other.example.com/mcp',
      }),
      { redirect: 'manual' },
    );
    assert.equal(
      new URL(target.headers.get('location') ?? '').searchParams.get('error'),
      'invalid_target',
    );
  });
});

test('a loopback redirect matches regardless of the port (Claude Code)', async () => {
  await withConnector(async (h) => {
    const clientId = await register(h.base, ['http://localhost:4000/callback']);
    const page = await fetch(
      authorizeUrl(h.base, clientId, {
        redirect_uri: 'http://localhost:51234/callback',
      }),
    );
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /localhost:51234/u);
    assert.match(html, /このコンピューターの上のアプリ/u);
    const otherPath = await fetch(
      authorizeUrl(h.base, clientId, {
        redirect_uri: 'http://localhost:51234/other',
      }),
    );
    assert.equal(otherPath.status, 400);
  });
});

test('the consent page shows the redirect host and carries a strict CSP', async () => {
  await withConnector(async (h) => {
    const clientId = await register(h.base);
    const page = await fetch(authorizeUrl(h.base, clientId));
    const csp = page.headers.get('content-security-policy') ?? '';
    assert.match(csp, /default-src 'none'/u);
    assert.match(csp, /form-action 'self' https:\/\/claude\.ai/u);
    assert.match(csp, /frame-ancestors 'none'/u);
    assert.equal(page.headers.get('x-frame-options'), 'DENY');
    const html = await page.text();
    assert.match(html, /claude\.ai/u);
    assert.match(html, /Claude（Anthropic）/u);
    assert.doesNotMatch(html, /<script/u);
  });
});

test('MCP over HTTP: negotiation, errors, notifications, batches, headers', async () => {
  await withConnector(async (h) => {
    const { access } = await connect(h);
    const init = await json(
      await rpc(h.base, access, 'initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '0' },
      }),
    );
    const result = init['result'] as Record<string, unknown>;
    assert.equal(result['protocolVersion'], '2025-06-18');
    assert.deepEqual(result['capabilities'], {
      tools: { listChanged: false },
      resources: { listChanged: false },
    });
    const future = await json(
      await rpc(h.base, access, 'initialize', {
        protocolVersion: '2099-01-01',
        capabilities: {},
        clientInfo: { name: 'test', version: '0' },
      }),
    );
    assert.equal(
      (future['result'] as Record<string, unknown>)['protocolVersion'],
      '2025-11-25',
    );
    const unknown = await json(await rpc(h.base, access, 'prompts/list'));
    assert.deepEqual(unknown['error'], {
      code: -32601,
      message: 'Method not found',
    });

    const headers = {
      authorization: `Bearer ${access}`,
      'content-type': 'application/json',
    };
    const parse = await fetch(`${h.base}/mcp`, {
      method: 'POST',
      headers,
      body: '{"jsonrpc":"2.0",',
    });
    assert.equal(parse.status, 400);
    assert.deepEqual(await parse.json(), {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    });
    const batch = await fetch(`${h.base}/mcp`, {
      method: 'POST',
      headers,
      body: JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'ping' }]),
    });
    assert.equal(batch.status, 400);
    assert.equal(
      ((await json(batch))['error'] as Record<string, unknown>)['code'],
      -32600,
    );
    const notification = await fetch(`${h.base}/mcp`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      }),
    });
    assert.equal(notification.status, 202);
    assert.equal(await notification.text(), '');
    const badVersion = await rpc(
      h.base,
      access,
      'ping',
      {},
      {
        'mcp-protocol-version': '2024-01-01',
      },
    );
    assert.equal(badVersion.status, 400);
    const goodVersion = await rpc(
      h.base,
      access,
      'ping',
      {},
      {
        'mcp-protocol-version': '2025-11-25',
      },
    );
    assert.equal(goodVersion.status, 200);
    const wrongOrigin = await rpc(
      h.base,
      access,
      'ping',
      {},
      {
        origin: 'https://attacker.example.net',
      },
    );
    assert.equal(wrongOrigin.status, 403);
    const sameOrigin = await rpc(
      h.base,
      access,
      'ping',
      {},
      {
        origin: PUBLIC_BASE,
      },
    );
    assert.equal(sameOrigin.status, 200);
    const get = await fetch(`${h.base}/mcp`, {
      headers: { authorization: `Bearer ${access}` },
    });
    assert.equal(get.status, 405);
    const text = await fetch(`${h.base}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${access}`,
        'content-type': 'text/plain',
      },
      body: '{}',
    });
    assert.equal(text.status, 415);
  });
});

test('approval, pairing and REST routes are not reachable through the connector', async () => {
  await withConnector(async (h) => {
    const { access } = await connect(h, { write: true });
    const list = await json(await rpc(h.base, access, 'tools/list'));
    const names = (
      (list['result'] as Record<string, unknown>)['tools'] as { name: string }[]
    ).map((tool) => tool.name);
    for (const name of names)
      assert.doesNotMatch(
        name,
        /approve|cancel|retry|reconcile|pair|device|revoke|live|canvas/u,
      );
    const approve = await json(
      await rpc(h.base, access, 'tools/call', {
        name: 'approve_operation',
        arguments: { operation_id: '0b5cfc7e-3d0e-4a6f-9d2c-5b1f2f6a7c11' },
      }),
    );
    assert.equal((approve['error'] as Record<string, unknown>)['code'], -32602);
    for (const path of [
      '/bridge/v1/candidates',
      '/bridge/v1/health',
      '/v1/operations/x/approve',
      '/v1/pairing/claims',
    ]) {
      const response = await fetch(`${h.base}${path}`, {
        headers: { authorization: `Bearer ${access}` },
      });
      assert.equal(response.status, 404, path);
    }
    assert.deepEqual(h.calls, []);
  });
});

test('the rate limit answers 429 before reaching OAuth or MCP', async () => {
  await withConnector(
    async (h) => {
      for (let index = 0; index < 3; index += 1)
        assert.equal(
          (await fetch(`${h.base}/.well-known/oauth-authorization-server`))
            .status,
          200,
        );
      const limited = await fetch(
        `${h.base}/.well-known/oauth-authorization-server`,
      );
      assert.equal(limited.status, 429);
    },
    { rateLimitPerMinute: 3 },
  );
});

test('the file store keeps only hashes, with mode 0600, and audit has no secrets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'buddy-connector-'));
  const path = join(dir, 'connector-state.json');
  const store = createFileConnectorStore(path);
  await withConnector(
    async (h) => {
      const tokens = await connect(h);
      const raw = await readFile(path, 'utf8');
      for (const secret of [tokens.access, tokens.refresh, tokens.code, CODE])
        assert.equal(raw.includes(secret), false);
      if (process.platform !== 'win32')
        assert.equal((await stat(path)).mode & 0o777, 0o600);
      const audit = JSON.stringify(h.audit);
      for (const secret of [tokens.access, tokens.refresh, tokens.code, CODE])
        assert.equal(audit.includes(secret), false);
      assert.ok(h.audit.some((entry) => entry.route === 'oauth_decide_allow'));
    },
    { store },
  );
});
