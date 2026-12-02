// 公開 Web 調査のページの取得の実アダプター（B12-04、ADR 0208。ADR 0077・0128・0129・0126・0141）。
//
// 調査の実行器（research-executor.ts）の取得の口（ResearchFetchPort）の実装。1 ページを 1 回だけ取りに行き、
// 結果を ADR 0129 の取得の結果の種類（read・unreadable_format・login_required・empty_text・blocked_target・
// too_large・timeout・redirect_limit・redirect_loop・http_error・network_error）に分ける。
// - 取りに行くのは HTTPS の既定のポート（443）の公開ページだけ。http:・認証情報入り・既定外のポート・
//   ローカル・プライベートの宛先は、接続の前に blocked_target として断る（U765・U766）。
// - 名前を引いた後のすべてのアドレスを domain の privateWebTargetReason と、ここで足す下限（IPv6 は 2000::/3 の
//   全体向けだけ等。U766）で調べ、1 つでもローカル・プライベートなら断る。接続は**調べたアドレスへ直接**
//   張る（名前を引き直さない）ので、DNS の再バインドで別のアドレスへつながらない。リダイレクトのたびに
//   同じ検査をやり直す。TLS の名前の検証は URL のホスト名で行う（Node の既定の CA）。
// - 上限は 1 ページ 2MB・15 秒（名前を引く時間・リダイレクトを含む全体）・リダイレクト 3 回（ADR 0077・0128）。
//   2MB を超える本文は、ちょうど 2MB まで読んだところで打ち切って too_large にする。
// - Cookie・認証のヘッダー・Referer を送らない（受け取った Set-Cookie も使わない）。接続は使い回さない。
//   圧縮は求めない（accept-encoding: identity）。自動で送り直さない。
// - 読めるのは Content-Type が text/html と text/plain のものだけ（WebFetchRequest.content_types。U770）。
//   本文の取り出しは web-page-text.ts。
// - URL・本文・題は返すだけで、保存もログもしない（ADR 0126）。保存するのは実行器が作る出典（抜粋・hash）だけ。
// - 掃除のゲート（ADR 0053）は呼ぶ側の実行器が通す（retention-entries.test.ts では wiring）。
// - 製品の Core の起動へは research-ports.ts が、検索・要約の口とそろったときだけ渡す（ADR 0214。U773 の解消）。

import { randomUUID } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns/promises';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import type { PeerCertificate } from 'node:tls';
import type { WebFetchRequest, WebFetchResult } from '@buddy/contracts';
import {
  WEB_FETCH_MAX_BYTES,
  WEB_FETCH_MAX_REDIRECTS,
  WEB_FETCH_TIMEOUT_MS,
  privateWebTargetReason,
} from '@buddy/domain';
import type {
  ResearchFetchOutcome,
  ResearchFetchPort,
} from './research-executor.js';
import {
  decodeBody,
  extractHtmlText,
  normalizeText,
  parseMediaType,
} from './web-page-text.js';

export type WebPageOutcome =
  | 'read'
  | 'unreadable_format'
  | 'login_required'
  | 'empty_text'
  | 'blocked_target'
  | 'too_large'
  | 'timeout'
  | 'redirect_limit'
  | 'redirect_loop'
  | 'http_error'
  | 'network_error';

// 接続の前に断った理由（診断用。保存しない）。
export type WebFetchBlockReason =
  | 'invalid_url'
  | 'not_https'
  | 'credentials'
  | 'port'
  | 'single_label'
  | 'private_target'
  | 'resolved_private';

export interface WebPageFetchReport {
  readonly outcome: WebPageOutcome;
  // 最後に受け取った応答の状態。接続の前に断った・応答を受け取れなかったときは null。
  readonly http_status: number | null;
  // 受け取ったリダイレクトの応答の数（上限で打ち切ったときは上限の数）。
  readonly redirects: number;
  // 最後の応答の本文として受け取ったバイト数（上限まで）。リダイレクトの本文は読まない。
  readonly bytes: number;
  // 名前を引く時間を含む経過時間（ミリ秒、上限まで）。timeout は上限の値。
  readonly elapsed_ms: number;
  readonly block_reason: WebFetchBlockReason | null;
  // read のときだけ。200 コードポイントまで。
  readonly page_title: string | null;
  // 2xx の応答を最後まで読んで種類を決めたとき（read・unreadable_format・empty_text・login_required）だけ。
  readonly result: WebFetchResult | null;
}

export interface ResolvedAddress {
  readonly address: string;
  readonly family: 4 | 6;
}

export interface WebPageFetcherOptions {
  // 名前を引く（試験で差し替える）。既定は OS の解決（dns.lookup の all・verbatim）。
  readonly lookup?: (hostname: string) => Promise<readonly ResolvedAddress[]>;
  readonly now?: () => Date;
  // 経過時間を測る単調な時計（ミリ秒）。
  readonly clock?: () => number;
  // 期限の時計（試験で手で進める）。onExpire を ms 後に呼び、戻り値で取り消す。
  readonly startTimer?: (ms: number, onExpire: () => void) => () => void;
  // 試験だけ: 検査を通ったアドレスの代わりに接続する先（127.0.0.1 の模擬のサーバー）。製品は省略する。
  readonly connectTo?: (target: {
    readonly address: string;
    readonly family: 4 | 6;
    readonly port: number;
  }) => { readonly host: string; readonly port: number };
  // 試験だけ: 模擬のサーバーの証明書を信頼する。製品は省略し、Node の既定（信頼する CA と名前の検証）を使う。
  readonly tls?: {
    readonly ca: string;
    readonly checkServerIdentity?: (
      hostname: string,
      cert: PeerCertificate,
    ) => Error | undefined;
  };
}

export interface WebPageFetcher {
  fetchPage(request: WebFetchRequest): Promise<WebPageFetchReport>;
}

// 送る見出し。本人を特定する情報・Cookie・認証・Referer を入れない（U771）。
export const WEB_FETCH_USER_AGENT =
  'Buddy-Research/0.1 (personal assistant; public pages only)';
const ALLOWED_CONTENT_TYPES = new Set(['text/html', 'text/plain']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const HTTPS_PORT = 443;

// ---- 宛先の検査 ---------------------------------------------------------------------------------

// IPv6 を 8 個の 16 ビットに展開する（isIP で 6 と判定した文字列だけを渡す）。
function expandIpv6(address: string): number[] | null {
  let text = address.toLowerCase();
  const zone = text.indexOf('%');
  if (zone >= 0) return null; // ゾーン付き（fe80::1%eth0）は読まない（断る）。
  const tail = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u.exec(text);
  if (tail) {
    const octets = tail.slice(1, 5).map(Number);
    if (octets.some((octet) => octet > 255)) return null;
    const high = (((octets[0] ?? 0) << 8) | (octets[1] ?? 0)).toString(16);
    const low = (((octets[2] ?? 0) << 8) | (octets[3] ?? 0)).toString(16);
    text = `${text.slice(0, tail.index)}${high}:${low}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const part = (value: string): number[] =>
    value.length === 0
      ? []
      : value.split(':').map((h) => Number.parseInt(h, 16));
  const left = part(halves[0] ?? '');
  const right = halves.length === 2 ? part(halves[1] ?? '') : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 ? left.length !== 8 : missing < 0) return null;
  const all = [
    ...left,
    ...Array<number>(Math.max(0, missing)).fill(0),
    ...right,
  ];
  return all.some(
    (value) => !Number.isInteger(value) || value < 0 || value > 0xffff,
  )
    ? null
    : all;
}

// 名前を引いた後のアドレス（または URL のリテラルの IP）を調べる。断るなら true。
// domain の privateWebTargetReason に加えて、IPv6 は 2000::/3（全体向けのユニキャスト）だけを許し、その中の
// 2001::/23（Teredo 等の特別な用途）・2001:db8::/32・2002::/16（6to4）・3fff::/20（文書用）を断る。
// IPv4 は 192.88.99.0/24（6to4 の中継）も断る（U766）。NAT64（64:ff9b::/96）・IPv4 互換・IPv4 写像は
// 2000::/3 の外なので断る。
export function blockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return true;
  const literal =
    family === 6 ? `https://[${address}]/` : `https://${address}/`;
  if (privateWebTargetReason(literal) !== null) return true;
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return a === 192 && b === 88 && c === 99;
  }
  const parts = expandIpv6(address);
  if (parts === null) return true;
  const first = parts[0] ?? 0;
  const second = parts[1] ?? 0;
  if ((first & 0xe000) !== 0x2000) return true;
  if (first === 0x2001 && second <= 0x01ff) return true;
  if (first === 0x2001 && second === 0x0db8) return true;
  if (first === 0x2002) return true;
  if (first === 0x3fff && second <= 0x0fff) return true;
  return false;
}

const bareHost = (hostname: string): string =>
  (hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname
  ).replace(/\.$/u, '');

// 接続の前の URL の検査。raw は呼び出し元から受け取った文字列（最初の URL だけ）。断る理由か null。
export function webFetchTargetReason(
  url: URL,
  raw: string | null = null,
): WebFetchBlockReason | null {
  if (url.protocol !== 'https:') return 'not_https';
  if (url.username !== '' || url.password !== '') return 'credentials';
  // URL は https の既定の 443 を空にする。それ以外のポートは断る（U765）。
  if (url.port !== '') return 'port';
  // domain の判定は、受け取った文字列と、解釈した後の URL の両方に当てる（どちらかが断れば断る）。
  for (const value of raw === null ? [url.href] : [raw, url.href]) {
    const reason = privateWebTargetReason(value);
    if (reason === 'invalid_url') return 'invalid_url';
    if (reason !== null) return 'private_target';
  }
  const host = bareHost(url.hostname);
  if (host.length === 0) return 'invalid_url';
  if (isIP(host) !== 0) return blockedAddress(host) ? 'private_target' : null;
  // 点の無い名前（intranet 等）は検索の補完で内向きの名前に解けうるので断る（U765）。
  if (!host.includes('.')) return 'single_label';
  return null;
}

// ---- 取得 ---------------------------------------------------------------------------------------

function requestErrors(request: WebFetchRequest): string[] {
  const errors: string[] = [];
  if (request.schema !== 'buddy.web-fetch.v1') errors.push('schema');
  if (
    !Number.isSafeInteger(request.max_bytes) ||
    request.max_bytes < 1 ||
    request.max_bytes > WEB_FETCH_MAX_BYTES
  )
    errors.push('max_bytes');
  if (
    !Number.isSafeInteger(request.timeout_ms) ||
    request.timeout_ms < 1 ||
    request.timeout_ms > WEB_FETCH_TIMEOUT_MS
  )
    errors.push('timeout_ms');
  if (
    !Number.isSafeInteger(request.max_redirects) ||
    request.max_redirects < 0 ||
    request.max_redirects > WEB_FETCH_MAX_REDIRECTS
  )
    errors.push('max_redirects');
  if (
    request.content_types.length === 0 ||
    new Set(request.content_types).size !== request.content_types.length ||
    request.content_types.some((type) => !ALLOWED_CONTENT_TYPES.has(type))
  )
    errors.push('content_types');
  if (request.send_cookies !== false) errors.push('send_cookies');
  return errors;
}

async function defaultLookup(
  hostname: string,
): Promise<readonly ResolvedAddress[]> {
  const found = await dnsLookup(hostname, { all: true, order: 'verbatim' });
  return found.map((entry) => ({
    address: entry.address,
    family: entry.family === 6 ? 6 : 4,
  }));
}

function defaultTimer(ms: number, onExpire: () => void): () => void {
  const timer = setTimeout(onExpire, ms);
  return () => clearTimeout(timer);
}

const headerText = (
  value: string | string[] | undefined,
): string | undefined => (Array.isArray(value) ? value.join(', ') : value);

type BodyRead =
  | { readonly kind: 'ok'; readonly body: Uint8Array }
  | { readonly kind: 'too_large' }
  | { readonly kind: 'error' };

const TIMED_OUT = Symbol('timed_out');

export function createWebPageFetcher(
  options: WebPageFetcherOptions = {},
): WebPageFetcher {
  const lookup = options.lookup ?? defaultLookup;
  const now = options.now ?? (() => new Date());
  const clock = options.clock ?? (() => performance.now());
  const startTimer = options.startTimer ?? defaultTimer;
  return {
    async fetchPage(request) {
      const invalid = requestErrors(request);
      if (invalid.length > 0)
        throw new TypeError(`web_fetch_request_invalid:${invalid.join(',')}`);
      const started = clock();
      const state = {
        redirects: 0,
        bytes: 0,
        status: null as number | null,
        current: null as ClientRequest | null,
        response: null as IncomingMessage | null,
      };
      const elapsed = (): number =>
        Math.min(
          request.timeout_ms,
          Math.max(0, Math.round(clock() - started)),
        );
      const report = (
        outcome: WebPageOutcome,
        extra: Partial<
          Pick<
            WebPageFetchReport,
            'http_status' | 'bytes' | 'block_reason' | 'page_title' | 'result'
          >
        > = {},
      ): WebPageFetchReport => ({
        outcome,
        http_status: extra.http_status === undefined ? null : extra.http_status,
        redirects: state.redirects,
        bytes: extra.bytes ?? 0,
        elapsed_ms: outcome === 'timeout' ? request.timeout_ms : elapsed(),
        block_reason: extra.block_reason ?? null,
        page_title: extra.page_title ?? null,
        result: extra.result ?? null,
      });
      const blocked = (reason: WebFetchBlockReason): WebPageFetchReport =>
        report('blocked_target', { block_reason: reason });
      const closeCurrent = (): void => {
        state.response?.destroy();
        state.current?.destroy();
        state.response = null;
        state.current = null;
      };

      let timedOut = false;
      let expire: () => void = () => undefined;
      const deadline = new Promise<typeof TIMED_OUT>((resolve) => {
        expire = () => resolve(TIMED_OUT);
      });
      const cancelTimer = startTimer(request.timeout_ms, () => {
        timedOut = true;
        expire();
        closeCurrent();
      });
      const race = <T>(work: Promise<T>): Promise<T | typeof TIMED_OUT> =>
        Promise.race([work, deadline]);

      // 名前を引き、すべてのアドレスを調べる。調べたアドレスの 1 つ（先頭）を返す。
      const resolveTarget = async (
        url: URL,
      ): Promise<
        | { readonly kind: 'ok'; readonly target: ResolvedAddress }
        | { readonly kind: 'blocked' }
        | { readonly kind: 'failed' }
        | typeof TIMED_OUT
      > => {
        const host = bareHost(url.hostname);
        const family = isIP(host);
        if (family !== 0)
          return {
            kind: 'ok',
            target: { address: host, family: family === 6 ? 6 : 4 },
          };
        const found = await race(
          lookup(host).then(
            (entries) => entries,
            () => null,
          ),
        );
        if (found === TIMED_OUT) return TIMED_OUT;
        if (found === null || found.length === 0) return { kind: 'failed' };
        // 1 つでもローカル・プライベートなら断る（公開と内向きを混ぜた答えで内向きへ行かない）。
        if (found.some((entry) => blockedAddress(entry.address)))
          return { kind: 'blocked' };
        const first = found[0] as ResolvedAddress;
        return {
          kind: 'ok',
          target: {
            address: first.address,
            family: isIP(first.address) === 6 ? 6 : 4,
          },
        };
      };

      // 1 回だけ要求を送り、応答の見出しを待つ。
      const send = (
        url: URL,
        target: ResolvedAddress,
      ): Promise<IncomingMessage | null> =>
        new Promise((resolve) => {
          // 期限を過ぎた後は新しい接続を始めない。
          if (timedOut) {
            resolve(null);
            return;
          }
          const host = bareHost(url.hostname);
          const connect = options.connectTo?.({
            address: target.address,
            family: target.family,
            port: HTTPS_PORT,
          }) ?? { host: target.address, port: HTTPS_PORT };
          let outgoing: ClientRequest;
          try {
            outgoing = httpsRequest({
              // 調べたアドレス（IP のリテラル）へ直接つなぐ。名前を引き直さない。
              host: connect.host,
              port: connect.port,
              method: 'GET',
              path: `${url.pathname}${url.search}`,
              // TLS の名前の検証と SNI は URL のホスト名で行う（IP のリテラルなら SNI を送らない）。
              servername: isIP(host) === 0 ? host : '',
              headers: {
                host: url.host,
                accept: request.content_types
                  .map((type, index) => (index === 0 ? type : `${type};q=0.9`))
                  .join(', '),
                'accept-encoding': 'identity',
                'user-agent': WEB_FETCH_USER_AGENT,
                connection: 'close',
              },
              agent: false,
              ...(options.tls === undefined
                ? {}
                : {
                    ca: options.tls.ca,
                    ...(options.tls.checkServerIdentity === undefined
                      ? {}
                      : {
                          checkServerIdentity: options.tls.checkServerIdentity,
                        }),
                  }),
            });
          } catch {
            resolve(null);
            return;
          }
          state.current = outgoing;
          outgoing.on('error', () => resolve(null));
          outgoing.on('response', (incoming) => {
            state.response = incoming;
            resolve(incoming);
          });
          outgoing.end();
        });

      // 本文を上限まで読む。上限を超えたら、ちょうど上限まで数えて打ち切る。
      const readBody = (incoming: IncomingMessage): Promise<BodyRead> =>
        new Promise((resolve) => {
          const chunks: Buffer[] = [];
          let done = false;
          const finish = (result: BodyRead): void => {
            if (done) return;
            done = true;
            resolve(result);
          };
          incoming.on('data', (chunk: Buffer) => {
            if (done) return;
            const room = request.max_bytes - state.bytes;
            if (chunk.length > room) {
              state.bytes = request.max_bytes;
              finish({ kind: 'too_large' });
              closeCurrent();
              return;
            }
            state.bytes += chunk.length;
            chunks.push(chunk);
          });
          incoming.on('end', () =>
            finish({ kind: 'ok', body: Buffer.concat(chunks) }),
          );
          incoming.on('error', () => finish({ kind: 'error' }));
          incoming.on('aborted', () => finish({ kind: 'error' }));
          incoming.on('close', () => {
            if (!incoming.complete) finish({ kind: 'error' });
          });
        });

      const run = async (): Promise<WebPageFetchReport | typeof TIMED_OUT> => {
        let url: URL;
        try {
          url = new URL(request.url);
        } catch {
          return blocked('invalid_url');
        }
        const first = webFetchTargetReason(url, request.url);
        if (first !== null) return blocked(first);
        url.hash = '';
        const visited = new Set<string>([url.href]);
        for (;;) {
          const resolved = await resolveTarget(url);
          if (resolved === TIMED_OUT) return TIMED_OUT;
          if (resolved.kind === 'blocked') return blocked('resolved_private');
          if (resolved.kind === 'failed') return report('network_error');
          const incoming = await race(send(url, resolved.target));
          if (incoming === TIMED_OUT) return TIMED_OUT;
          if (incoming === null) return report('network_error');
          const status = incoming.statusCode ?? 0;
          if (REDIRECT_STATUSES.has(status)) {
            const location = headerText(incoming.headers.location);
            closeCurrent();
            if (location === undefined) return report('network_error');
            let next: URL;
            try {
              next = new URL(location, url);
            } catch {
              return report('network_error');
            }
            if (state.redirects >= request.max_redirects)
              return report('redirect_limit');
            state.redirects += 1;
            next.hash = '';
            if (visited.has(next.href)) return report('redirect_loop');
            const reason = webFetchTargetReason(next);
            if (reason !== null) return blocked(reason);
            visited.add(next.href);
            url = next;
            continue;
          }
          state.status = status;
          if (
            status === 401 ||
            status === 407 ||
            (status >= 400 &&
              incoming.headers['www-authenticate'] !== undefined)
          ) {
            closeCurrent();
            return report('login_required', { http_status: status });
          }
          if (status >= 400 && status <= 599) {
            closeCurrent();
            return report('http_error', { http_status: status });
          }
          if (status < 200 || status > 299) {
            // 追わない 3xx（300・304 等）・想定外の状態。応答を解釈できないので接続の失敗と同じに扱う（U772）。
            closeCurrent();
            return report('network_error');
          }
          if (status === 204 || status === 205) {
            closeCurrent();
            return report('empty_text', { http_status: status });
          }
          const encoding = headerText(incoming.headers['content-encoding']);
          const media = parseMediaType(
            headerText(incoming.headers['content-type']),
          );
          if (
            (encoding !== undefined &&
              encoding.trim().toLowerCase() !== 'identity') ||
            media === null ||
            !(request.content_types as readonly string[]).includes(
              media.essence,
            )
          ) {
            closeCurrent();
            return report('unreadable_format', {
              http_status: status,
              ...(media === null
                ? {}
                : { result: resultOf(url, status, media.essence, null) }),
            });
          }
          const body = await race(readBody(incoming));
          if (body === TIMED_OUT) return TIMED_OUT;
          closeCurrent();
          if (body.kind === 'too_large')
            return report('too_large', {
              http_status: status,
              bytes: request.max_bytes,
            });
          if (body.kind === 'error') return report('network_error');
          const html = media.essence === 'text/html';
          const decoded = decodeBody(body.body, media, html);
          if (decoded === null)
            return report('unreadable_format', {
              http_status: status,
              bytes: state.bytes,
              result: resultOf(url, status, media.essence, null),
            });
          const page = html
            ? extractHtmlText(decoded)
            : {
                title: null,
                text: normalizeText(decoded),
                passwordField: false,
              };
          if (page.passwordField)
            return report('login_required', {
              http_status: status,
              bytes: state.bytes,
              result: resultOf(url, status, media.essence, null),
            });
          if (page.text.length === 0)
            return report('empty_text', {
              http_status: status,
              bytes: state.bytes,
              result: resultOf(url, status, media.essence, null),
            });
          return report('read', {
            http_status: status,
            bytes: state.bytes,
            page_title: page.title,
            result: resultOf(url, status, media.essence, page.text),
          });
        }
      };

      const resultOf = (
        finalUrl: URL,
        status: number,
        contentType: string,
        text: string | null,
      ): WebFetchResult => ({
        schema: 'buddy.web-fetch-result.v1',
        requested_url: request.url,
        final_url: finalUrl.href,
        status,
        content_type: contentType,
        fetched_at: now().toISOString(),
        bytes: state.bytes,
        redirects: state.redirects,
        readable: text !== null,
        text,
      });

      try {
        const outcome = await race(
          run().catch((): WebPageFetchReport => report('network_error')),
        );
        if (outcome === TIMED_OUT) {
          closeCurrent();
          return report('timeout', {
            http_status: state.status,
            bytes: state.bytes,
          });
        }
        return outcome;
      } finally {
        cancelTimer();
        closeCurrent();
      }
    },
  };
}

// ---- 実行器の取得の口 ---------------------------------------------------------------------------

// 調査の 1 ページの取得の要求（上限は ADR 0077・0128 の値そのもの。試行の記録の検査がこの値を前提にする）。
export function webFetchRequestFor(url: string): WebFetchRequest {
  return {
    schema: 'buddy.web-fetch.v1',
    url,
    max_bytes: WEB_FETCH_MAX_BYTES,
    timeout_ms: WEB_FETCH_TIMEOUT_MS,
    max_redirects: WEB_FETCH_MAX_REDIRECTS,
    content_types: ['text/html', 'text/plain'],
    send_cookies: false,
  };
}

export interface ResearchFetchPortOptions {
  readonly fetcher: WebPageFetcher;
  // 読めたページの出典の ID（UUID v4）。
  readonly newId?: () => string;
}

// ヒットの参照（検索の口が渡す URL。保存しない）を取りに行き、実行器の取得の結果に写す。
// 口は例外を投げない（想定外の失敗は network_error）。
export function createResearchFetchPort(
  options: ResearchFetchPortOptions,
): ResearchFetchPort {
  const newId = options.newId ?? (() => randomUUID());
  return {
    async fetch(input): Promise<ResearchFetchOutcome> {
      let report: WebPageFetchReport;
      try {
        report = await options.fetcher.fetchPage(
          webFetchRequestFor(input.hit.ref),
        );
      } catch {
        return {
          outcome: 'network_error',
          source_id: null,
          http_status: null,
          redirects: 0,
          bytes: 0,
          elapsed_ms: 0,
          page_title: null,
          text: null,
          fetched_at: null,
        };
      }
      const read =
        report.outcome === 'read' &&
        report.result !== null &&
        report.result.text !== null;
      return {
        // read なのに本文が無い報告は、根拠にせず接続の失敗として返す（domain の試行の検査に合わせる）。
        outcome: read
          ? 'read'
          : report.outcome === 'read'
            ? 'network_error'
            : report.outcome,
        source_id: read ? newId() : null,
        http_status:
          !read && report.outcome === 'read' ? null : report.http_status,
        redirects: report.redirects,
        bytes: report.bytes,
        elapsed_ms: report.elapsed_ms,
        page_title: read ? report.page_title : null,
        text: read ? (report.result?.text ?? null) : null,
        fetched_at: read ? (report.result?.fetched_at ?? null) : null,
      };
    },
  };
}
