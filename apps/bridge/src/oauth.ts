// コネクターの OAuth 2.1 の認可サーバー（ADR 0211）。利用者は本人 1 人だけ。
//
// - 発見: protected resource metadata（RFC 9728）と認可サーバーのメタデータ（RFC 8414）。resource は MCP の URL
//   （公開の基点 + /mcp）と完全に一致させる。
// - 登録: 動的クライアント登録（RFC 7591）。公開クライアント（token_endpoint_auth_method は none）だけ。リダイレクト先は
//   https か、ループバック（localhost・127.0.0.1・[::1]）の http だけを受ける。CIMD は使わない（U813）。
// - 認可: authorization code + PKCE（S256 だけ。plain・無しは断る）。本人の確認は、中枢の CLI で作る 1 回限りの
//   接続コード（10 分）を同意の画面で入れさせる（U811）。クライアントの名前・リダイレクト先のホスト・許す範囲を見せ、
//   本人が「許可」を押したときだけコードを出す。コードの誤りは 1 つのコードにつき 5 回で、そのコードを捨てる。
//   15 分に 10 回の誤りで、許可そのものを 15 分止める。
// - トークン: 不透明な乱数（256 ビット）。保存は SHA-256 だけ。アクセストークンは 1 時間、refresh token は 30 日で、
//   使うたびに回転する。使い終わった refresh token の再利用を見たら、その許可を丸ごと失効させる。
// - 認可コードは 2 分・1 回限り。2 回目の提示を見たら、そのコードから作った許可を失効させる。
// - 時計と乱数は注入する（試験で固定する）。

import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type {
  ConnectorScope,
  ConnectorState,
  ConnectorStore,
  StoredClient,
  StoredGrant,
} from './connector-store.js';
import { sha256Hex } from './connector-store.js';

export const CONNECTOR_SCOPES: readonly ConnectorScope[] = [
  'buddy.read',
  'buddy.write',
];

export const AUTH_CODE_TTL_MS = 2 * 60_000;
export const ACCESS_TOKEN_TTL_S = 60 * 60;
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60_000;
export const PENDING_AUTHORIZATION_TTL_MS = 10 * 60_000;
export const CONNECT_CODE_TTL_MS = 10 * 60_000;
export const CONNECT_CODE_MAX_FAILURES = 5;
export const OWNER_FAILURE_WINDOW_MS = 15 * 60_000;
export const OWNER_FAILURE_LIMIT = 10;
export const OWNER_LOCK_MS = 15 * 60_000;
export const MAX_CLIENTS = 20;
export const MAX_GRANTS = 20;
export const UNUSED_CLIENT_TTL_MS = 24 * 60 * 60_000;
const MAX_PENDING = 50;
const MAX_PREVIOUS_REFRESH = 20;

// 接続コードの文字（読み違えやすい 0・O・1・I を除いた 32 文字）。16 文字で 80 ビット。
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 16;

export interface OAuthDeps {
  readonly store: ConnectorStore;
  // 正規化した公開の基点（https://host[:port]、末尾の / なし）。
  readonly publicBaseUrl: string;
  readonly now?: () => Date;
  readonly randomToken?: () => string;
  readonly audit?: (route: string, status: number) => void;
}

export interface JsonReply {
  readonly status: number;
  readonly body: Record<string, unknown>;
  readonly headers?: Readonly<Record<string, string>>;
}

export type RedirectKind = 'claude' | 'loopback' | 'other';

export type AuthorizePage =
  | {
      readonly kind: 'consent';
      readonly requestId: string;
      readonly clientName: string | null;
      readonly redirectHost: string;
      readonly redirectKind: RedirectKind;
      readonly writeRequested: boolean;
      readonly resource: string;
      readonly error: string | null;
    }
  | { readonly kind: 'error'; readonly title: string; readonly message: string }
  | { readonly kind: 'locked'; readonly until: string };

export type AuthorizeOutcome =
  | {
      readonly kind: 'page';
      readonly status: number;
      readonly page: AuthorizePage;
      // 同意の画面のフォームの送り先として CSP の form-action に足す元（リダイレクト先の元）。
      readonly redirectOrigin: string | null;
    }
  | { readonly kind: 'redirect'; readonly location: string };

export interface Authenticated {
  readonly grantId: string;
  readonly clientId: string;
  readonly scopes: readonly ConnectorScope[];
}

export type AuthenticateResult =
  | { readonly ok: true; readonly grant: Authenticated }
  | { readonly ok: false; readonly reason: 'missing' | 'invalid' };

interface PendingAuthorization {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string | null;
  readonly codeChallenge: string;
  readonly writeRequested: boolean;
  readonly expiresAtMs: number;
}

type OwnerVerdict =
  | { readonly kind: 'locked' }
  | { readonly kind: 'too_many_grants' }
  | { readonly kind: 'no_code' }
  | { readonly kind: 'wrong'; readonly remaining: number }
  | { readonly kind: 'client_gone' }
  | { readonly kind: 'ok'; readonly client: StoredClient };

type RefreshOutcome =
  | { readonly kind: 'reused' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'scope' }
  | {
      readonly kind: 'ok';
      readonly access: string;
      readonly refresh: string;
      readonly scopes: readonly ConnectorScope[];
    };

interface IssuedCode {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly scopes: readonly ConnectorScope[];
  readonly expiresAtMs: number;
  used: boolean;
  grantId: string | null;
}

export interface OAuthServer {
  readonly resourceUrl: string;
  readonly protectedResourceMetadataUrl: string;
  protectedResourceMetadata(): Record<string, unknown>;
  authorizationServerMetadata(): Record<string, unknown>;
  register(body: unknown): Promise<JsonReply>;
  beginAuthorization(query: URLSearchParams): Promise<AuthorizeOutcome>;
  decideAuthorization(form: URLSearchParams): Promise<AuthorizeOutcome>;
  token(
    form: URLSearchParams,
    authorization: string | undefined,
  ): Promise<JsonReply>;
  revoke(form: URLSearchParams): Promise<JsonReply>;
  authenticate(authorization: string | undefined): Promise<AuthenticateResult>;
}

const defaultRandomToken = (): string => randomBytes(32).toString('base64url');

const s256 = (verifier: string): string =>
  createHash('sha256').update(verifier, 'ascii').digest('base64url');

const CODE_CHALLENGE = /^[A-Za-z0-9_-]{43}$/u;
const CODE_VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/u;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const CLAUDE_REDIRECT = 'https://claude.ai/api/mcp/auth_callback';

// リダイレクト先として登録できる形か（https か、ループバックの http。断片・利用者の情報は持たない）。
export function acceptableRedirectUri(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 512) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash !== '' || value.includes('#')) return false;
  if (url.username !== '' || url.password !== '') return false;
  if (url.protocol === 'https:') return url.hostname !== '';
  if (url.protocol === 'http:') return LOOPBACK_HOSTS.has(url.hostname);
  return false;
}

// 登録したリダイレクト先と一致するか。ループバックの http はポートを無視して比べる（Claude Code など、ポートを
// その都度決めるクライアントのため。RFC 8252 §7.3）。それ以外は文字列の完全一致。
export function redirectUriMatches(
  registered: readonly string[],
  presented: string,
): boolean {
  if (registered.includes(presented)) return true;
  let url: URL;
  try {
    url = new URL(presented);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' || !LOOPBACK_HOSTS.has(url.hostname))
    return false;
  return registered.some((candidate) => {
    let other: URL;
    try {
      other = new URL(candidate);
    } catch {
      return false;
    }
    return (
      other.protocol === 'http:' &&
      other.hostname === url.hostname &&
      other.pathname === url.pathname &&
      other.search === url.search
    );
  });
}

export function redirectKindOf(redirectUri: string): RedirectKind {
  const url = new URL(redirectUri);
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))
    return 'loopback';
  if (url.origin === new URL(CLAUDE_REDIRECT).origin) return 'claude';
  return 'other';
}

// 接続コードの入力を比べる形に直す（大文字・区切りと空白を除く）。
export function normalizeConnectCode(value: string): string {
  return value.toUpperCase().replace(/[\s-]/gu, '');
}

export function formatConnectCode(code: string): string {
  return code.match(/.{1,4}/gu)?.join('-') ?? code;
}

export function generateConnectCode(
  pick: (max: number) => number = (max) => randomInt(max),
): string {
  let code = '';
  for (let index = 0; index < CODE_LENGTH; index += 1)
    code += CODE_ALPHABET[pick(CODE_ALPHABET.length)];
  return code;
}

// 接続コードを作って保存する（CLI）。前のコードは捨てる。返すコードは画面に 1 回だけ出す。
export async function issueConnectCode(
  store: ConnectorStore,
  now: Date,
  code: string = generateConnectCode(),
): Promise<{ readonly code: string; readonly expiresAt: string }> {
  const expiresAt = new Date(now.getTime() + CONNECT_CODE_TTL_MS).toISOString();
  await store.update((state) => ({
    state: {
      ...state,
      connect_code: {
        hash: sha256Hex(normalizeConnectCode(code)),
        expires_at: expiresAt,
        failures: 0,
      },
    },
    result: undefined,
  }));
  return { code: formatConnectCode(code), expiresAt };
}

export async function revokeGrants(
  store: ConnectorStore,
  target: { readonly grantId: string } | { readonly all: true },
): Promise<number> {
  return store.update((state) => {
    if ('all' in target)
      return {
        state: { ...state, grants: [], clients: [] },
        result: state.grants.length,
      };
    const grants = state.grants.filter(
      (grant) => grant.grant_id !== target.grantId,
    );
    return {
      state: { ...state, grants },
      result: state.grants.length - grants.length,
    };
  });
}

const timeMs = (value: string): number => Date.parse(value);

// 期限の切れた許可と、許可の無いまま 24 時間たったクライアントを落とす。
function prune(state: ConnectorState, nowMs: number): ConnectorState {
  const grants = state.grants.filter(
    (grant) => timeMs(grant.refresh_expires_at) > nowMs,
  );
  const withGrant = new Set(grants.map((grant) => grant.client_id));
  const clients = state.clients.filter(
    (client) =>
      withGrant.has(client.client_id) ||
      nowMs - timeMs(client.created_at) < UNUSED_CLIENT_TTL_MS,
  );
  const ownerFailures = state.owner_failures.filter(
    (at) => nowMs - timeMs(at) < OWNER_FAILURE_WINDOW_MS,
  );
  const lockedUntil =
    state.locked_until !== null && timeMs(state.locked_until) > nowMs
      ? state.locked_until
      : null;
  const connectCode =
    state.connect_code !== null && timeMs(state.connect_code.expires_at) > nowMs
      ? state.connect_code
      : null;
  return {
    ...state,
    grants,
    clients,
    owner_failures: ownerFailures,
    locked_until: lockedUntil,
    connect_code: connectCode,
  };
}

const oauthError = (
  status: number,
  error: string,
  description: string,
): JsonReply => ({
  status,
  body: { error, error_description: description },
  headers: { 'cache-control': 'no-store', pragma: 'no-cache' },
});

function sanitizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // 制御文字を落とし、空白をそろえ、100 文字までにする（画面に出すだけ。検証した名前ではない）。
  const cleaned = value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 100);
  return cleaned === '' ? null : cleaned;
}

function parseScopes(
  value: string | null,
): { readonly ok: true; readonly write: boolean } | { readonly ok: false } {
  // 範囲の指定が無いときは、提供する範囲（読み取りと状態の変更）を求めたものとして扱う。許すかは本人が画面で選ぶ。
  if (value === null || value.trim() === '') return { ok: true, write: true };
  const parts = value.trim().split(/\s+/u);
  if (!parts.every((part) => (CONNECTOR_SCOPES as string[]).includes(part)))
    return { ok: false };
  return { ok: true, write: parts.includes('buddy.write') };
}

export function createOAuthServer(deps: OAuthDeps): OAuthServer {
  const now = deps.now ?? (() => new Date());
  const randomToken = deps.randomToken ?? defaultRandomToken;
  const audit = deps.audit ?? (() => undefined);
  const base = deps.publicBaseUrl;
  const resourceUrl = `${base}/mcp`;
  const protectedResourceMetadataUrl = `${base}/.well-known/oauth-protected-resource`;
  const pending = new Map<string, PendingAuthorization>();
  const codes = new Map<string, IssuedCode>();

  const sweep = (nowMs: number) => {
    for (const [key, entry] of pending)
      if (entry.expiresAtMs <= nowMs) pending.delete(key);
    // 使い終わったコードも期限までは残す（2 回目の提示を見分けるため）。
    for (const [key, entry] of codes)
      if (entry.expiresAtMs + AUTH_CODE_TTL_MS <= nowMs) codes.delete(key);
  };

  const redirectWith = (
    redirectUri: string,
    params: Readonly<Record<string, string | null>>,
  ): AuthorizeOutcome => {
    const url = new URL(redirectUri);
    for (const [key, value] of Object.entries(params))
      if (value !== null) url.searchParams.set(key, value);
    url.searchParams.set('iss', base);
    return { kind: 'redirect', location: url.toString() };
  };

  const errorPage = (
    status: number,
    title: string,
    message: string,
  ): AuthorizeOutcome => ({
    kind: 'page',
    status,
    page: { kind: 'error', title, message },
    redirectOrigin: null,
  });

  const consentPage = (
    requestId: string,
    entry: PendingAuthorization,
    client: StoredClient,
    status: number,
    error: string | null,
  ): AuthorizeOutcome => {
    const url = new URL(entry.redirectUri);
    return {
      kind: 'page',
      status,
      page: {
        kind: 'consent',
        requestId,
        clientName: client.client_name,
        redirectHost: url.host,
        redirectKind: redirectKindOf(entry.redirectUri),
        writeRequested: entry.writeRequested,
        resource: resourceUrl,
        error,
      },
      redirectOrigin: url.origin,
    };
  };

  const issueGrant = (
    state: ConnectorState,
    clientId: string,
    scopes: readonly ConnectorScope[],
    nowDate: Date,
  ): {
    state: ConnectorState;
    grant: StoredGrant;
    access: string;
    refresh: string;
  } => {
    const access = randomToken();
    const refresh = randomToken();
    const at = nowDate.toISOString();
    const grant: StoredGrant = {
      grant_id: randomUUID(),
      client_id: clientId,
      scopes,
      resource: resourceUrl,
      created_at: at,
      last_used_at: at,
      access_hash: sha256Hex(access),
      access_expires_at: new Date(
        nowDate.getTime() + ACCESS_TOKEN_TTL_S * 1000,
      ).toISOString(),
      refresh_hash: sha256Hex(refresh),
      refresh_expires_at: new Date(
        nowDate.getTime() + REFRESH_TOKEN_TTL_MS,
      ).toISOString(),
      previous_refresh_hashes: [],
    };
    return {
      state: { ...state, grants: [...state.grants, grant] },
      grant,
      access,
      refresh,
    };
  };

  const tokenReply = (
    access: string,
    refresh: string,
    scopes: readonly ConnectorScope[],
  ): JsonReply => ({
    status: 200,
    body: {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_S,
      refresh_token: refresh,
      scope: scopes.join(' '),
    },
    headers: { 'cache-control': 'no-store', pragma: 'no-cache' },
  });

  const clientIdFrom = (
    form: URLSearchParams,
    authorization: string | undefined,
  ): { ok: true; clientId: string | null } | { ok: false } => {
    const fromBody = form.get('client_id');
    if (authorization === undefined || !authorization.startsWith('Basic '))
      return { ok: true, clientId: fromBody };
    // 公開クライアントなので秘密は受け取っても使わない（client_id だけを読む）。
    let fromHeader: string;
    try {
      const decoded = Buffer.from(
        authorization.slice('Basic '.length),
        'base64',
      ).toString('utf8');
      const separator = decoded.indexOf(':');
      fromHeader = decodeURIComponent(
        separator === -1 ? decoded : decoded.slice(0, separator),
      );
    } catch {
      return { ok: false };
    }
    if (fromBody !== null && fromBody !== fromHeader) return { ok: false };
    return { ok: true, clientId: fromHeader };
  };

  // 所有者の確認の失敗を記録し、窓の中の数が上限に達したら止める。
  const recordOwnerFailure = (
    state: ConnectorState,
    nowDate: Date,
  ): ConnectorState => {
    const failures = [...state.owner_failures, nowDate.toISOString()];
    return {
      ...state,
      owner_failures: failures,
      locked_until:
        failures.length >= OWNER_FAILURE_LIMIT
          ? new Date(nowDate.getTime() + OWNER_LOCK_MS).toISOString()
          : state.locked_until,
    };
  };

  return {
    resourceUrl,
    protectedResourceMetadataUrl,

    protectedResourceMetadata: () => ({
      resource: resourceUrl,
      authorization_servers: [base],
      scopes_supported: [...CONNECTOR_SCOPES],
      bearer_methods_supported: ['header'],
      resource_name: 'Buddy',
    }),

    authorizationServerMetadata: () => ({
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      registration_endpoint: `${base}/oauth/register`,
      revocation_endpoint: `${base}/oauth/revoke`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      scopes_supported: [...CONNECTOR_SCOPES],
      authorization_response_iss_parameter_supported: true,
      client_id_metadata_document_supported: false,
    }),

    register: async (body) => {
      const reject = (description: string) =>
        oauthError(400, 'invalid_client_metadata', description);
      if (typeof body !== 'object' || body === null || Array.isArray(body))
        return reject('本文は JSON のオブジェクトにしてください。');
      const record = body as Record<string, unknown>;
      const redirectUris = record['redirect_uris'];
      if (
        !Array.isArray(redirectUris) ||
        redirectUris.length === 0 ||
        redirectUris.length > 5
      )
        return oauthError(
          400,
          'invalid_redirect_uri',
          'redirect_uris（1〜5 件）が必要です。',
        );
      if (!redirectUris.every(acceptableRedirectUri))
        return oauthError(
          400,
          'invalid_redirect_uri',
          'リダイレクト先は https か、ループバック（localhost・127.0.0.1・[::1]）の http だけを受け付けます。',
        );
      const grantTypes = record['grant_types'];
      if (
        grantTypes !== undefined &&
        (!Array.isArray(grantTypes) ||
          !grantTypes.includes('authorization_code') ||
          !grantTypes.every(
            (value) =>
              value === 'authorization_code' || value === 'refresh_token',
          ))
      )
        return reject(
          'grant_types は authorization_code（と refresh_token）だけです。',
        );
      const responseTypes = record['response_types'];
      if (
        responseTypes !== undefined &&
        (!Array.isArray(responseTypes) ||
          responseTypes.length !== 1 ||
          responseTypes[0] !== 'code')
      )
        return reject('response_types は code だけです。');
      const nowDate = now();
      const client: StoredClient = {
        client_id: randomUUID(),
        client_name: sanitizeName(record['client_name']),
        redirect_uris: [...new Set(redirectUris)],
        created_at: nowDate.toISOString(),
      };
      const stored = await deps.store.update((current) => {
        const state = prune(current, nowDate.getTime());
        if (state.clients.length >= MAX_CLIENTS)
          return { state, result: false };
        return {
          state: { ...state, clients: [...state.clients, client] },
          result: true,
        };
      });
      if (!stored) {
        audit('oauth_register', 503);
        return oauthError(
          503,
          'temporarily_unavailable',
          '登録できるクライアントの数の上限です。中枢の CLI で使っていない接続を失効してください。',
        );
      }
      audit('oauth_register', 201);
      // 公開クライアントとして登録する（求められた認証の方式にかかわらず none。RFC 7591 §3.2.1 の置き換え）。
      return {
        status: 201,
        body: {
          client_id: client.client_id,
          client_id_issued_at: Math.floor(nowDate.getTime() / 1000),
          client_name: client.client_name ?? undefined,
          redirect_uris: client.redirect_uris,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        },
        headers: { 'cache-control': 'no-store', pragma: 'no-cache' },
      };
    },

    beginAuthorization: async (query) => {
      const nowDate = now();
      sweep(nowDate.getTime());
      const state = prune(await deps.store.read(), nowDate.getTime());
      const clientId = query.get('client_id');
      const client =
        clientId === null
          ? undefined
          : state.clients.find((entry) => entry.client_id === clientId);
      if (client === undefined) {
        audit('oauth_authorize', 400);
        return errorPage(
          400,
          '接続を求めたアプリが登録されていません',
          '接続を始めたアプリ（Claude・Muse など）で、もう一度コネクターの接続をやり直してください。',
        );
      }
      const redirectUri = query.get('redirect_uri');
      if (
        redirectUri === null ||
        !acceptableRedirectUri(redirectUri) ||
        !redirectUriMatches(client.redirect_uris, redirectUri)
      ) {
        audit('oauth_authorize', 400);
        return errorPage(
          400,
          '戻り先が登録と違います',
          'このアプリが登録した戻り先（リダイレクト先）と違うため、許可の画面を開きません。',
        );
      }
      // ここから先の誤りは戻り先へ返す（RFC 6749 §4.1.2.1）。
      const stateParam = query.get('state');
      if (stateParam !== null && stateParam.length > 512)
        return redirectWith(redirectUri, {
          error: 'invalid_request',
          error_description: 'state is too long',
        });
      const fail = (error: string, description: string) => {
        audit('oauth_authorize', 302);
        return redirectWith(redirectUri, {
          error,
          error_description: description,
          state: stateParam,
        });
      };
      if (query.get('response_type') !== 'code')
        return fail('unsupported_response_type', 'response_type must be code');
      const challenge = query.get('code_challenge');
      if (query.get('code_challenge_method') !== 'S256')
        return fail('invalid_request', 'PKCE with S256 is required');
      if (challenge === null || !CODE_CHALLENGE.test(challenge))
        return fail('invalid_request', 'code_challenge is invalid');
      const resource = query.get('resource');
      if (resource !== null && resource !== resourceUrl)
        return fail('invalid_target', 'resource does not match this server');
      const scopes = parseScopes(query.get('scope'));
      if (!scopes.ok) return fail('invalid_scope', 'unknown scope');
      if (state.locked_until !== null) {
        audit('oauth_authorize', 429);
        return {
          kind: 'page',
          status: 429,
          page: { kind: 'locked', until: state.locked_until },
          redirectOrigin: null,
        };
      }
      if (pending.size >= MAX_PENDING) {
        audit('oauth_authorize', 429);
        return errorPage(
          429,
          '許可の画面が多すぎます',
          '開いたままの許可の画面が多すぎます。10 分ほど待ってから、接続をやり直してください。',
        );
      }
      const requestId = randomToken();
      const entry: PendingAuthorization = {
        clientId: client.client_id,
        redirectUri,
        state: stateParam,
        codeChallenge: challenge,
        writeRequested: scopes.write,
        expiresAtMs: nowDate.getTime() + PENDING_AUTHORIZATION_TTL_MS,
      };
      pending.set(requestId, entry);
      audit('oauth_authorize', 200);
      return consentPage(requestId, entry, client, 200, null);
    },

    decideAuthorization: async (form) => {
      const nowDate = now();
      const nowMs = nowDate.getTime();
      sweep(nowMs);
      const requestId = form.get('request_id');
      const entry = requestId === null ? undefined : pending.get(requestId);
      if (requestId === null || entry === undefined) {
        audit('oauth_decide', 400);
        return errorPage(
          400,
          'この許可の画面は使えません',
          '期限（10 分）が切れたか、既に使った画面です。接続を始めたアプリで、もう一度やり直してください。',
        );
      }
      const decision = form.get('decision');
      if (decision === 'deny') {
        pending.delete(requestId);
        audit('oauth_decide_deny', 302);
        return redirectWith(entry.redirectUri, {
          error: 'access_denied',
          error_description: 'the owner denied the request',
          state: entry.state,
        });
      }
      if (decision !== 'allow') {
        audit('oauth_decide', 400);
        return errorPage(
          400,
          '操作が読めません',
          '許可か拒否を選んでください。',
        );
      }
      const presented = normalizeConnectCode(form.get('connect_code') ?? '');
      const verdict = await deps.store.update<OwnerVerdict>((current) => {
        const state = prune(current, nowMs);
        if (state.locked_until !== null)
          return { state, result: { kind: 'locked' as const } };
        if (state.grants.length >= MAX_GRANTS)
          return { state, result: { kind: 'too_many_grants' as const } };
        const code = state.connect_code;
        if (code === null) {
          const next = recordOwnerFailure(state, nowDate);
          return {
            state: next,
            result:
              next.locked_until !== null
                ? { kind: 'locked' as const }
                : { kind: 'no_code' as const },
          };
        }
        if (presented === '' || sha256Hex(presented) !== code.hash) {
          const failures = code.failures + 1;
          const next = recordOwnerFailure(
            {
              ...state,
              connect_code:
                failures >= CONNECT_CODE_MAX_FAILURES
                  ? null
                  : { ...code, failures },
            },
            nowDate,
          );
          return {
            state: next,
            result:
              next.locked_until !== null
                ? { kind: 'locked' as const }
                : {
                    kind: 'wrong' as const,
                    remaining: CONNECT_CODE_MAX_FAILURES - failures,
                  },
          };
        }
        // 1 回限り: 合ったコードは捨てる。
        const client = state.clients.find(
          (candidate) => candidate.client_id === entry.clientId,
        );
        if (client === undefined)
          return { state, result: { kind: 'client_gone' as const } };
        return {
          state: { ...state, connect_code: null },
          result: { kind: 'ok' as const, client },
        };
      });
      if (verdict.kind === 'locked') {
        pending.delete(requestId);
        audit('oauth_decide_locked', 429);
        const state = await deps.store.read();
        return {
          kind: 'page',
          status: 429,
          page: {
            kind: 'locked',
            until:
              state.locked_until ??
              new Date(nowMs + OWNER_LOCK_MS).toISOString(),
          },
          redirectOrigin: null,
        };
      }
      if (verdict.kind === 'too_many_grants') {
        audit('oauth_decide', 409);
        return errorPage(
          409,
          '許可の数が上限です',
          `許可は ${MAX_GRANTS} 件までです。中枢で buddy-bridge connector list を実行し、使っていない許可を失効してから、やり直してください。`,
        );
      }
      if (verdict.kind === 'client_gone') {
        pending.delete(requestId);
        audit('oauth_decide', 400);
        return errorPage(
          400,
          '接続を求めたアプリの登録が消えています',
          '中枢で失効されたか、期限が切れました。接続を始めたアプリで、もう一度やり直してください。',
        );
      }
      if (verdict.kind !== 'ok') {
        audit('oauth_decide_wrong_code', 401);
        const client = (await deps.store.read()).clients.find(
          (candidate) => candidate.client_id === entry.clientId,
        );
        if (client === undefined) {
          pending.delete(requestId);
          return errorPage(
            400,
            '接続を求めたアプリの登録が消えています',
            '接続を始めたアプリで、もう一度やり直してください。',
          );
        }
        const message =
          verdict.kind === 'no_code'
            ? '使える接続コードがありません（期限切れか、誤りが続いたため捨てました）。中枢で buddy-bridge connector code を実行し、新しいコードを入れてください。'
            : verdict.remaining > 0
              ? `接続コードが違います。あと ${verdict.remaining} 回間違えると、このコードは使えなくなります。`
              : '接続コードが違います。誤りが続いたため、このコードは使えなくなりました。中枢で新しいコードを作ってください。';
        return consentPage(requestId, entry, client, 401, message);
      }
      pending.delete(requestId);
      const scopes: ConnectorScope[] =
        entry.writeRequested && form.get('allow_write') === 'on'
          ? ['buddy.read', 'buddy.write']
          : ['buddy.read'];
      const code = randomToken();
      codes.set(sha256Hex(code), {
        clientId: entry.clientId,
        redirectUri: entry.redirectUri,
        codeChallenge: entry.codeChallenge,
        scopes,
        expiresAtMs: nowMs + AUTH_CODE_TTL_MS,
        used: false,
        grantId: null,
      });
      audit('oauth_decide_allow', 302);
      return redirectWith(entry.redirectUri, { code, state: entry.state });
    },

    token: async (form, authorization) => {
      const nowDate = now();
      const nowMs = nowDate.getTime();
      sweep(nowMs);
      const client = clientIdFrom(form, authorization);
      if (!client.ok || client.clientId === null) {
        audit('oauth_token', 401);
        return oauthError(401, 'invalid_client', 'client_id is required');
      }
      const clientId = client.clientId;
      const known = (await deps.store.read()).clients.some(
        (entry) => entry.client_id === clientId,
      );
      if (!known) {
        audit('oauth_token', 401);
        return oauthError(401, 'invalid_client', 'unknown client');
      }
      const grantType = form.get('grant_type');
      if (grantType === 'authorization_code') {
        const code = form.get('code');
        const entry = code === null ? undefined : codes.get(sha256Hex(code));
        if (code === null || entry === undefined) {
          audit('oauth_token_code', 400);
          return oauthError(400, 'invalid_grant', 'unknown or expired code');
        }
        if (entry.used) {
          // 2 回目の提示: そのコードから作った許可を失効させる（コードが漏れた可能性がある）。
          const grantId = entry.grantId;
          codes.delete(sha256Hex(code));
          if (grantId !== null)
            await revokeGrants(deps.store, { grantId: grantId });
          audit('oauth_token_code_reuse', 400);
          return oauthError(400, 'invalid_grant', 'code was already used');
        }
        entry.used = true;
        if (entry.expiresAtMs <= nowMs) {
          audit('oauth_token_code', 400);
          return oauthError(400, 'invalid_grant', 'unknown or expired code');
        }
        if (entry.clientId !== clientId) {
          audit('oauth_token_code', 400);
          return oauthError(
            400,
            'invalid_grant',
            'code was not issued to this client',
          );
        }
        if (form.get('redirect_uri') !== entry.redirectUri) {
          audit('oauth_token_code', 400);
          return oauthError(
            400,
            'invalid_grant',
            'redirect_uri does not match',
          );
        }
        const verifier = form.get('code_verifier');
        if (verifier === null || !CODE_VERIFIER.test(verifier)) {
          audit('oauth_token_code', 400);
          return oauthError(400, 'invalid_grant', 'code_verifier is invalid');
        }
        if (s256(verifier) !== entry.codeChallenge) {
          audit('oauth_token_pkce', 400);
          return oauthError(400, 'invalid_grant', 'PKCE verification failed');
        }
        const resource = form.get('resource');
        if (resource !== null && resource !== resourceUrl) {
          audit('oauth_token_code', 400);
          return oauthError(
            400,
            'invalid_target',
            'resource does not match this server',
          );
        }
        const issued = await deps.store.update((current) => {
          const state = prune(current, nowMs);
          if (state.grants.length >= MAX_GRANTS) return { state, result: null };
          const next = issueGrant(state, clientId, entry.scopes, nowDate);
          return { state: next.state, result: next };
        });
        if (issued === null) {
          audit('oauth_token_code', 400);
          return oauthError(400, 'invalid_grant', 'too many grants');
        }
        entry.grantId = issued.grant.grant_id;
        audit('oauth_token_code', 200);
        return tokenReply(issued.access, issued.refresh, issued.grant.scopes);
      }
      if (grantType === 'refresh_token') {
        const refresh = form.get('refresh_token');
        if (refresh === null || refresh === '') {
          audit('oauth_token_refresh', 400);
          return oauthError(
            400,
            'invalid_request',
            'refresh_token is required',
          );
        }
        const requestedScope = form.get('scope');
        const hash = sha256Hex(refresh);
        const outcome = await deps.store.update<RefreshOutcome>((current) => {
          const state = prune(current, nowMs);
          const grant = state.grants.find(
            (entry) => entry.refresh_hash === hash,
          );
          if (grant === undefined) {
            const reused = state.grants.find((entry) =>
              entry.previous_refresh_hashes.includes(hash),
            );
            if (reused !== undefined)
              return {
                state: {
                  ...state,
                  grants: state.grants.filter(
                    (entry) => entry.grant_id !== reused.grant_id,
                  ),
                },
                result: { kind: 'reused' as const },
              };
            return { state, result: { kind: 'unknown' as const } };
          }
          if (grant.client_id !== clientId)
            return { state, result: { kind: 'unknown' as const } };
          if (
            requestedScope !== null &&
            requestedScope.trim() !== '' &&
            !requestedScope
              .trim()
              .split(/\s+/u)
              .every((part) => (grant.scopes as string[]).includes(part))
          )
            return { state, result: { kind: 'scope' as const } };
          const access = randomToken();
          const nextRefresh = randomToken();
          const rotated: StoredGrant = {
            ...grant,
            last_used_at: nowDate.toISOString(),
            access_hash: sha256Hex(access),
            access_expires_at: new Date(
              nowMs + ACCESS_TOKEN_TTL_S * 1000,
            ).toISOString(),
            refresh_hash: sha256Hex(nextRefresh),
            refresh_expires_at: new Date(
              nowMs + REFRESH_TOKEN_TTL_MS,
            ).toISOString(),
            previous_refresh_hashes: [
              grant.refresh_hash,
              ...grant.previous_refresh_hashes,
            ].slice(0, MAX_PREVIOUS_REFRESH),
          };
          return {
            state: {
              ...state,
              grants: state.grants.map((entry) =>
                entry.grant_id === grant.grant_id ? rotated : entry,
              ),
            },
            result: {
              kind: 'ok' as const,
              access,
              refresh: nextRefresh,
              scopes: grant.scopes,
            },
          };
        });
        if (outcome.kind === 'reused') {
          audit('oauth_token_refresh_reuse', 400);
          return oauthError(
            400,
            'invalid_grant',
            'refresh token was already used',
          );
        }
        if (outcome.kind === 'unknown') {
          audit('oauth_token_refresh', 400);
          return oauthError(
            400,
            'invalid_grant',
            'unknown or expired refresh token',
          );
        }
        if (outcome.kind === 'scope') {
          audit('oauth_token_refresh', 400);
          return oauthError(400, 'invalid_scope', 'scope exceeds the grant');
        }
        audit('oauth_token_refresh', 200);
        return tokenReply(outcome.access, outcome.refresh, outcome.scopes);
      }
      audit('oauth_token', 400);
      return oauthError(
        400,
        'unsupported_grant_type',
        'authorization_code and refresh_token only',
      );
    },

    revoke: async (form) => {
      const token = form.get('token');
      const clientId = form.get('client_id');
      if (token !== null && token !== '') {
        const hash = sha256Hex(token);
        await deps.store.update((state) => ({
          state: {
            ...state,
            grants: state.grants.filter(
              (grant) =>
                !(
                  (grant.access_hash === hash || grant.refresh_hash === hash) &&
                  (clientId === null || grant.client_id === clientId)
                ),
            ),
          },
          result: undefined,
        }));
      }
      // 知らないトークンでも 200（RFC 7009 §2.2）。
      audit('oauth_revoke', 200);
      return { status: 200, body: {} };
    },

    authenticate: async (authorization) => {
      if (authorization === undefined || !authorization.startsWith('Bearer '))
        return { ok: false, reason: 'missing' };
      const token = authorization.slice('Bearer '.length).trim();
      if (token === '') return { ok: false, reason: 'missing' };
      const hash = sha256Hex(token);
      const nowMs = now().getTime();
      const grant = (await deps.store.read()).grants.find(
        (entry) => entry.access_hash === hash,
      );
      if (
        grant === undefined ||
        timeMs(grant.access_expires_at) <= nowMs ||
        grant.resource !== resourceUrl
      )
        return { ok: false, reason: 'invalid' };
      return {
        ok: true,
        grant: {
          grantId: grant.grant_id,
          clientId: grant.client_id,
          scopes: grant.scopes,
        },
      };
    },
  };
}
