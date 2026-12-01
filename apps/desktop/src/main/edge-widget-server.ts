// iCUE のウィジェットへ要約を渡す、読み取り専用の小さな口（ADR 0212）。
// - 待ち受けは 127.0.0.1 だけ（ほかの端末からは届かない）。既定は閉じていて、本人がトレイから開いたときだけ待ち受ける。
// - 検査の順: 送信元が同じ PC（ループバック）→ Host の見出しが 127.0.0.1・localhost とこの口の番号（DNS の付け替えで
//   外のページから読ませない）→ Origin がウェブのページでない（なし・null・file・qrc・ループバックの http(s) だけ。U836）
//   → 締め出し中でない → 道と方法 → 本文がない → トークン（Authorization: Bearer。SHA-256 を時間の差が出ない比べ方で
//   比べる）→ 頻度の制限。
// - 道は 2 つだけ: GET /v1/summary（要約。edge-widget-summary.ts）と POST /v1/show-window（Buddy の窓を出す）。承認・
//   実行・気づきの状態の変更・設定の変更の道は作らない（U837）。
// - トークンを誤った要求が 1 分に 5 回を超えたら、5 分のあいだすべての要求を断る（トークンの総当たりを遅らせる）。
//   正しい要求も 1 分に 60 回まで。
// - 中枢へは新しい経路を作らない（要約は main が持っている最後の値から作る）。ログには理由のコードだけを出す。
// Node の http だけを使い、Electron に依存しない（node:test で試験する）。
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { widgetTokenMatches } from './edge-widget-settings.js';

export const WIDGET_HOST = '127.0.0.1';
// ウィジェットの manifest.json の permissions に書く番号と同じ（ウィジェットはこの番号にしか接続できない。U838）。
export const WIDGET_PORT = 47815;

export const WIDGET_SUMMARY_PATH = '/v1/summary';
export const WIDGET_SHOW_WINDOW_PATH = '/v1/show-window';

export const WIDGET_LIMITS = {
  // トークンが合った要求の上限（1 分あたり）。ウィジェットは 15 秒ごとに読む。
  requestsPerMinute: 60,
  // トークンを誤った要求の上限（1 分あたり）。超えたら締め出す。
  failuresPerMinute: 5,
  lockoutMs: 5 * 60_000,
  // 事前の確かめ（OPTIONS）を含む、すべての要求の上限（1 分あたり）。
  anyPerMinute: 240,
  // Buddy の窓を出す操作の間隔の下限。
  showWindowIntervalMs: 2_000,
} as const;

export interface WidgetRequestFacts {
  readonly method: string;
  readonly url: string;
  readonly remoteAddress: string | undefined;
  readonly host: string | undefined;
  readonly origin: string | undefined;
  readonly authorization: string | undefined;
  readonly contentLength: string | undefined;
  readonly transferEncoding: string | undefined;
  // 事前の確かめ（OPTIONS）で、ブラウザーが知らせる本番の方法と、私設のネットワークへの要求か。
  readonly requestMethod: string | undefined;
  readonly requestPrivateNetwork: string | undefined;
}

export interface WidgetReply {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface WidgetGateOptions {
  readonly port: number;
  // 保存したトークンの SHA-256（閉じているときは null）。
  readonly tokenHash: () => string | null;
  // 要約（JSON にできる値）。
  readonly summary: () => unknown;
  readonly showWindow: () => void;
  // 単調な時計（ミリ秒）。
  readonly now: () => number;
  readonly log?: (code: string) => void;
}

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::ffff:127.0.0.1', '::1']);
const LOOPBACK_NAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

// 送信元のページの Origin を受け付けるか。ウェブのページ（ループバック以外の http・https）と、知らない種類は断る。
// iCUE のウィジェットの Origin は資料で確かめられていない（U836）ので、なし・null・file:・qrc:・ループバックの
// http(s) を受ける。トークンが本当の鍵で、これは重ねた防御。
export function widgetOriginAllowed(origin: string | undefined): boolean {
  if (origin === undefined || origin === 'null') return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:')
    return LOOPBACK_NAMES.has(parsed.hostname);
  return parsed.protocol === 'file:' || parsed.protocol === 'qrc:';
}

// Host の見出しが、この口（127.0.0.1・localhost と番号）か。
export function widgetHostAllowed(
  host: string | undefined,
  port: number,
): boolean {
  if (host === undefined) return false;
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

// 1 分の窓で数える（古い記録は捨てる）。
class Window {
  readonly #limit: number;
  readonly #span: number;
  #times: number[] = [];

  constructor(limit: number, span: number) {
    this.#limit = limit;
    this.#span = span;
  }

  // 数えてから、上限を超えたかを返す。
  hit(now: number): boolean {
    this.#times = this.#times.filter((time) => now - time < this.#span);
    this.#times.push(now);
    return this.#times.length > this.#limit;
  }
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
} as const;

export class WidgetGate {
  readonly #options: WidgetGateOptions;
  readonly #any = new Window(WIDGET_LIMITS.anyPerMinute, 60_000);
  readonly #authorized = new Window(WIDGET_LIMITS.requestsPerMinute, 60_000);
  readonly #failures = new Window(WIDGET_LIMITS.failuresPerMinute, 60_000);
  #lockedUntil = -Infinity;
  #lastShow = -Infinity;

  constructor(options: WidgetGateOptions) {
    this.#options = options;
  }

  handle(facts: WidgetRequestFacts): WidgetReply {
    const now = this.#options.now();
    const port = this.#options.port;
    // 外から届いた・Host が違う・ウェブのページからの要求は、CORS の見出しを付けずに断る（ページは中身を読めない）。
    if (!LOOPBACK_ADDRESSES.has(facts.remoteAddress ?? ''))
      return this.#refuse(403, 'not_loopback');
    if (!widgetHostAllowed(facts.host, port))
      return this.#refuse(403, 'host_rejected');
    if (!widgetOriginAllowed(facts.origin))
      return this.#refuse(403, 'origin_rejected');
    const cors: Record<string, string> =
      facts.origin === undefined
        ? {}
        : { 'access-control-allow-origin': facts.origin, vary: 'Origin' };
    if (now < this.#lockedUntil || this.#any.hit(now))
      return this.#reply(429, cors, { error: 'rate_limited' }, 'rate_limited');
    const path = facts.url.split('?')[0];
    const method =
      path === WIDGET_SUMMARY_PATH
        ? 'GET'
        : path === WIDGET_SHOW_WINDOW_PATH
          ? 'POST'
          : null;
    if (method === null)
      return this.#reply(404, cors, { error: 'not_found' }, 'not_found');
    if (facts.method === 'OPTIONS') {
      if (facts.requestMethod !== method)
        return this.#reply(405, cors, { error: 'method' }, 'method_rejected');
      return {
        status: 204,
        headers: {
          ...JSON_HEADERS,
          ...cors,
          'access-control-allow-methods': method,
          'access-control-allow-headers': 'authorization',
          'access-control-max-age': '600',
          ...(facts.requestPrivateNetwork === 'true'
            ? { 'access-control-allow-private-network': 'true' }
            : {}),
        },
        body: '',
      };
    }
    if (facts.method !== method)
      return this.#reply(405, cors, { error: 'method' }, 'method_rejected');
    // 本文は受け取らない（読み取りと、窓を出す合図だけ）。
    if (
      facts.transferEncoding !== undefined ||
      (facts.contentLength !== undefined && facts.contentLength !== '0')
    )
      return this.#reply(413, cors, { error: 'body' }, 'body_rejected');
    const hash = this.#options.tokenHash();
    const presented = /^Bearer ([^\s]+)$/u.exec(facts.authorization ?? '')?.[1];
    if (hash === null)
      return this.#reply(503, cors, { error: 'closed' }, 'closed');
    if (presented === undefined || !widgetTokenMatches(presented, hash)) {
      if (this.#failures.hit(now)) {
        this.#lockedUntil = now + WIDGET_LIMITS.lockoutMs;
        this.#options.log?.('edge_widget_locked_out');
      }
      return this.#reply(401, cors, { error: 'token' }, 'token_rejected');
    }
    if (this.#authorized.hit(now))
      return this.#reply(429, cors, { error: 'rate_limited' }, 'rate_limited');
    if (method === 'GET')
      return this.#reply(200, cors, this.#options.summary(), null);
    if (now - this.#lastShow >= WIDGET_LIMITS.showWindowIntervalMs) {
      this.#lastShow = now;
      this.#options.showWindow();
    }
    return { status: 204, headers: { ...JSON_HEADERS, ...cors }, body: '' };
  }

  #refuse(status: number, code: string): WidgetReply {
    this.#options.log?.(`edge_widget_${code}`);
    return {
      status,
      headers: { ...JSON_HEADERS },
      body: JSON.stringify({ error: 'forbidden' }),
    };
  }

  #reply(
    status: number,
    cors: Record<string, string>,
    body: unknown,
    code: string | null,
  ): WidgetReply {
    if (code !== null) this.#options.log?.(`edge_widget_${code}`);
    return {
      status,
      headers: { ...JSON_HEADERS, ...cors },
      body: JSON.stringify(body),
    };
  }
}

const header = (request: IncomingMessage, name: string): string | undefined => {
  const value = request.headers[name];
  return Array.isArray(value) ? value.join(',') : value;
};

export function widgetFactsOf(request: IncomingMessage): WidgetRequestFacts {
  return {
    method: request.method ?? '',
    url: request.url ?? '',
    remoteAddress: request.socket.remoteAddress,
    host: header(request, 'host'),
    origin: header(request, 'origin'),
    authorization: header(request, 'authorization'),
    contentLength: header(request, 'content-length'),
    transferEncoding: header(request, 'transfer-encoding'),
    requestMethod: header(request, 'access-control-request-method'),
    requestPrivateNetwork: header(
      request,
      'access-control-request-private-network',
    ),
  };
}

export type WidgetServerOpen = 'listening' | 'in_use' | 'failed';

// 127.0.0.1 だけで待ち受ける http の口。open で開き、close で閉じる（閉じた後は接続を受けない）。
export class WidgetServer {
  readonly #gate: WidgetGate;
  readonly #log: (code: string) => void;
  #server: Server | null = null;

  constructor(gate: WidgetGate, log: (code: string) => void = () => undefined) {
    this.#gate = gate;
    this.#log = log;
  }

  get listening(): boolean {
    return this.#server?.listening ?? false;
  }

  // 待ち受けている番号（試験で 0 を渡したときに使う）。待ち受けていなければ null。
  port(): number | null {
    const address = this.#server?.address();
    return typeof address === 'object' && address !== null
      ? address.port
      : null;
  }

  open(port: number): Promise<WidgetServerOpen> {
    if (this.#server !== null) return Promise.resolve('listening');
    const server = createServer((request, response) =>
      this.#serve(request, response),
    );
    server.headersTimeout = 5_000;
    server.requestTimeout = 5_000;
    server.keepAliveTimeout = 1_000;
    server.maxHeadersCount = 32;
    server.maxConnections = 16;
    this.#server = server;
    return new Promise((resolve) => {
      const failed = (error: NodeJS.ErrnoException) => {
        this.#server = null;
        this.#log(
          error.code === 'EADDRINUSE'
            ? 'edge_widget_port_in_use'
            : 'edge_widget_listen_failed',
        );
        resolve(error.code === 'EADDRINUSE' ? 'in_use' : 'failed');
      };
      server.once('error', failed);
      server.listen({ host: WIDGET_HOST, port, exclusive: true }, () => {
        server.off('error', failed);
        server.on('error', () => this.#log('edge_widget_server_error'));
        resolve('listening');
      });
    });
  }

  close(): Promise<void> {
    const server = this.#server;
    this.#server = null;
    if (server === null) return Promise.resolve();
    return new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }

  #serve(request: IncomingMessage, response: ServerResponse): void {
    let reply: WidgetReply;
    try {
      reply = this.#gate.handle(widgetFactsOf(request));
    } catch {
      this.#log('edge_widget_handler_failed');
      reply = {
        status: 500,
        headers: { ...JSON_HEADERS },
        body: JSON.stringify({ error: 'internal' }),
      };
    }
    // 本文は読まずに捨てる（受け取らない）。
    request.resume();
    response.writeHead(reply.status, reply.headers);
    response.end(reply.body);
  }
}
