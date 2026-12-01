// Claude・Muse のコネクターの窓口（MCP と OAuth の HTTP。ADR 0211）。
//
// - Muse 向けの REST（server.ts）とは別の待ち受け。公開の入口（Tailscale Funnel など）にはこちらだけを渡す。
//   ここで公開するのは、発見のメタデータ・OAuth の端点・同意の画面・MCP の端点（/mcp）だけ。REST の /bridge/v1/* は
//   ここには無い（404）。
// - 公開の基点の URL（https）を設定したときだけ開く（cli の serve が決める。既定では閉じる）。TLS は公開の入口が
//   終端し、ここは平文の HTTP をループバックで受ける前提。
// - /mcp は OAuth のアクセストークン（Bearer）だけを受ける。未認証は 401 と WWW-Authenticate（resource_metadata）。
//   Muse 向けの REST のトークンは受けない。
// - MCP は Streamable HTTP の POST だけ（応答は JSON。SSE の流れは開かないので GET・DELETE は 405）。セッションは
//   持たない（Mcp-Session-Id を出さない）。Origin が付いていて公開の基点と違えば 403（DNS の付け替えの対策）。

import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { BridgeActions } from './actions.js';
import { renderAuthorizePage } from './consent-page.js';
import type { ConnectorStore } from './connector-store.js';
import {
  createMcpHandler,
  jsonRpcError,
  JSONRPC_INVALID_REQUEST,
  JSONRPC_PARSE_ERROR,
  SUPPORTED_PROTOCOL_VERSIONS,
} from './mcp.js';
import { CONNECTOR_SCOPES, createOAuthServer } from './oauth.js';
import type { AuthorizeOutcome } from './oauth.js';
import type { AuditEntry } from './server.js';

export interface ConnectorServerDeps {
  readonly publicBaseUrl: string;
  readonly listen: { readonly host: string; readonly port: number };
  readonly actions: BridgeActions;
  readonly store: ConnectorStore;
  readonly audit?: (entry: AuditEntry) => void;
  readonly now?: () => Date;
  readonly randomToken?: () => string;
  // 頻度制限（1 分あたりの要求数。既定 120）。
  readonly rateLimitPerMinute?: number;
  readonly serverVersion?: string;
}

export interface ConnectorServer {
  listen(): Promise<void>;
  close(): Promise<void>;
  readonly port: number;
  readonly resourceUrl: string;
}

const MAX_JSON_BYTES = 64 * 1024;
const MAX_FORM_BYTES = 16 * 1024;
const DEFAULT_RATE_LIMIT = 120;

type BodyRead =
  | { readonly kind: 'ok'; readonly text: string }
  | { readonly kind: 'too_large' };

async function readText(
  request: IncomingMessage,
  limit: number,
): Promise<BodyRead> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    bytes += buffer.length;
    if (bytes > limit) return { kind: 'too_large' };
    chunks.push(buffer);
  }
  return { kind: 'ok', text: Buffer.concat(chunks).toString('utf8') };
}

const mediaType = (request: IncomingMessage): string =>
  (request.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ??
  '';

export function createConnectorServer(
  deps: ConnectorServerDeps,
): ConnectorServer {
  const now = deps.now ?? (() => new Date());
  const rateLimit = deps.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT;
  const base = deps.publicBaseUrl;
  let windowStartMs = 0;
  let windowCount = 0;
  // OAuth と MCP の中の出来事（許可・拒否・コードの誤り・ツールの呼び出しなど）は、method を event にして残す。
  const auditRoute = (route: string, status: number) =>
    deps.audit?.({ at: now().toISOString(), route, method: 'event', status });

  const oauth = createOAuthServer({
    store: deps.store,
    publicBaseUrl: base,
    now,
    ...(deps.randomToken === undefined
      ? {}
      : { randomToken: deps.randomToken }),
    audit: auditRoute,
  });
  const mcp = createMcpHandler({
    actions: deps.actions,
    audit: auditRoute,
    ...(deps.serverVersion === undefined
      ? {}
      : { serverVersion: deps.serverVersion }),
  });

  const handle = async (
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> => {
    const method = request.method ?? '';
    const url = new URL(request.url ?? '/', 'http://connector.invalid');
    const path = url.pathname;

    const send = (
      status: number,
      body: string,
      headers: Readonly<Record<string, string>>,
      route: string,
    ) => {
      response.writeHead(status, {
        'x-content-type-options': 'nosniff',
        ...headers,
        'content-length': String(Buffer.byteLength(body)),
      });
      response.end(body);
      deps.audit?.({ at: now().toISOString(), route, method, status });
    };
    const sendJson = (
      status: number,
      value: unknown,
      route: string,
      headers: Readonly<Record<string, string>> = {},
    ) =>
      send(
        status,
        JSON.stringify(value),
        { 'content-type': 'application/json', ...headers },
        route,
      );
    const sendEmpty = (
      status: number,
      route: string,
      headers: Readonly<Record<string, string>> = {},
    ) => send(status, '', headers, route);
    const sendAuthorize = (outcome: AuthorizeOutcome, fromPost: boolean) => {
      if (outcome.kind === 'redirect') {
        // POST の後は 303（フォームの中身を戻り先へ送り直させない。RFC 9700 §4.12）。
        sendEmpty(fromPost ? 303 : 302, 'oauth_authorize_redirect', {
          location: outcome.location,
          'cache-control': 'no-store',
          'referrer-policy': 'no-referrer',
        });
        return;
      }
      const rendered = renderAuthorizePage(
        outcome.page,
        outcome.redirectOrigin,
      );
      send(
        outcome.status,
        rendered.html,
        rendered.headers,
        'oauth_authorize_page',
      );
    };

    // 頻度制限（1 分の窓。認証の前で数える）。
    const atMs = now().getTime();
    if (atMs - windowStartMs >= 60_000) {
      windowStartMs = atMs;
      windowCount = 0;
    }
    windowCount += 1;
    if (windowCount > rateLimit) {
      sendJson(
        429,
        { error: 'rate_limited', error_description: 'too many requests' },
        'connector_rate_limited',
        { 'retry-after': '60' },
      );
      return;
    }

    if (
      method === 'GET' &&
      (path === '/.well-known/oauth-protected-resource' ||
        path === '/.well-known/oauth-protected-resource/mcp')
    ) {
      sendJson(
        200,
        oauth.protectedResourceMetadata(),
        'oauth_resource_metadata',
      );
      return;
    }
    if (
      method === 'GET' &&
      path === '/.well-known/oauth-authorization-server'
    ) {
      sendJson(
        200,
        oauth.authorizationServerMetadata(),
        'oauth_server_metadata',
      );
      return;
    }

    if (path === '/oauth/register') {
      if (method !== 'POST') {
        sendEmpty(405, 'oauth_register', { allow: 'POST' });
        return;
      }
      if (mediaType(request) !== 'application/json') {
        sendJson(
          400,
          {
            error: 'invalid_client_metadata',
            error_description: 'Content-Type must be application/json',
          },
          'oauth_register',
        );
        return;
      }
      const read = await readText(request, MAX_JSON_BYTES);
      if (read.kind === 'too_large') {
        sendJson(413, { error: 'invalid_request' }, 'oauth_register');
        return;
      }
      let body: unknown;
      try {
        body = JSON.parse(read.text) as unknown;
      } catch {
        sendJson(
          400,
          {
            error: 'invalid_client_metadata',
            error_description: 'body is not JSON',
          },
          'oauth_register',
        );
        return;
      }
      const reply = await oauth.register(body);
      sendJson(reply.status, reply.body, 'oauth_register', reply.headers);
      return;
    }

    if (path === '/oauth/authorize') {
      if (method === 'GET') {
        sendAuthorize(await oauth.beginAuthorization(url.searchParams), false);
        return;
      }
      if (method === 'POST') {
        if (mediaType(request) !== 'application/x-www-form-urlencoded') {
          sendEmpty(415, 'oauth_authorize');
          return;
        }
        const read = await readText(request, MAX_FORM_BYTES);
        if (read.kind === 'too_large') {
          sendEmpty(413, 'oauth_authorize');
          return;
        }
        sendAuthorize(
          await oauth.decideAuthorization(new URLSearchParams(read.text)),
          true,
        );
        return;
      }
      sendEmpty(405, 'oauth_authorize', { allow: 'GET, POST' });
      return;
    }

    if (path === '/oauth/token' || path === '/oauth/revoke') {
      const route = path === '/oauth/token' ? 'oauth_token' : 'oauth_revoke';
      if (method !== 'POST') {
        sendEmpty(405, route, { allow: 'POST' });
        return;
      }
      if (mediaType(request) !== 'application/x-www-form-urlencoded') {
        sendJson(
          400,
          {
            error: 'invalid_request',
            error_description:
              'Content-Type must be application/x-www-form-urlencoded',
          },
          route,
          { 'cache-control': 'no-store' },
        );
        return;
      }
      const read = await readText(request, MAX_FORM_BYTES);
      if (read.kind === 'too_large') {
        sendJson(413, { error: 'invalid_request' }, route);
        return;
      }
      const form = new URLSearchParams(read.text);
      const reply =
        path === '/oauth/token'
          ? await oauth.token(form, request.headers['authorization'])
          : await oauth.revoke(form);
      sendJson(reply.status, reply.body, route, reply.headers);
      return;
    }

    if (path === '/mcp') {
      if (method !== 'POST') {
        // SSE の流れは開かない（GET）、セッションを持たない（DELETE）。
        sendEmpty(405, 'mcp', { allow: 'POST' });
        return;
      }
      const origin = request.headers['origin'];
      if (origin !== undefined && origin !== base) {
        sendJson(
          403,
          jsonRpcError(null, JSONRPC_INVALID_REQUEST, 'Origin is not allowed'),
          'mcp',
        );
        return;
      }
      const authenticated = await oauth.authenticate(
        request.headers['authorization'],
      );
      if (!authenticated.ok) {
        const parts = [
          `resource_metadata="${oauth.protectedResourceMetadataUrl}"`,
        ];
        if (authenticated.reason === 'invalid')
          parts.unshift('error="invalid_token"');
        parts.push(`scope="${CONNECTOR_SCOPES.join(' ')}"`);
        sendJson(
          401,
          {
            error:
              authenticated.reason === 'invalid'
                ? 'invalid_token'
                : 'unauthorized',
            error_description: 'a valid OAuth access token is required',
          },
          'mcp',
          { 'www-authenticate': `Bearer ${parts.join(', ')}` },
        );
        return;
      }
      const version = request.headers['mcp-protocol-version'];
      if (
        typeof version === 'string' &&
        !SUPPORTED_PROTOCOL_VERSIONS.includes(version)
      ) {
        sendJson(
          400,
          jsonRpcError(
            null,
            JSONRPC_INVALID_REQUEST,
            `Unsupported MCP-Protocol-Version: supported ${SUPPORTED_PROTOCOL_VERSIONS.join(', ')}`,
          ),
          'mcp',
        );
        return;
      }
      if (mediaType(request) !== 'application/json') {
        sendJson(
          415,
          jsonRpcError(
            null,
            JSONRPC_INVALID_REQUEST,
            'Content-Type must be application/json',
          ),
          'mcp',
        );
        return;
      }
      const read = await readText(request, MAX_JSON_BYTES);
      if (read.kind === 'too_large') {
        sendJson(
          413,
          jsonRpcError(null, JSONRPC_INVALID_REQUEST, 'Request too large'),
          'mcp',
        );
        return;
      }
      let message: unknown;
      try {
        message = JSON.parse(read.text) as unknown;
      } catch {
        sendJson(
          400,
          jsonRpcError(null, JSONRPC_PARSE_ERROR, 'Parse error'),
          'mcp',
        );
        return;
      }
      if (Array.isArray(message)) {
        sendJson(
          400,
          jsonRpcError(
            null,
            JSONRPC_INVALID_REQUEST,
            'Batch requests are not supported',
          ),
          'mcp',
        );
        return;
      }
      const reply = await mcp.handle(message, {
        scopes: authenticated.grant.scopes,
      });
      if (reply === null) {
        sendEmpty(202, 'mcp_notification');
        return;
      }
      sendJson(
        reply.error?.code === JSONRPC_INVALID_REQUEST ? 400 : 200,
        reply,
        'mcp',
      );
      return;
    }

    sendJson(404, { error: 'not_found' }, 'unmatched');
  };

  const server: Server = createServer((request, response) => {
    void handle(request, response).catch(() => {
      if (!response.headersSent) {
        const text = JSON.stringify({
          error: 'temporarily_unavailable',
          error_description: 'the connector failed to handle the request',
        });
        response.writeHead(503, {
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(text)),
        });
        response.end(text);
        deps.audit?.({
          at: now().toISOString(),
          route: 'connector_error',
          method: request.method ?? '',
          status: 503,
        });
      } else response.destroy();
    });
  });

  return {
    resourceUrl: oauth.resourceUrl,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(deps.listen.port, deps.listen.host, () => {
          server.off('error', reject);
          resolve();
        });
      }),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
    get port() {
      const address = server.address();
      return typeof address === 'object' && address !== null
        ? address.port
        : deps.listen.port;
    },
  };
}
