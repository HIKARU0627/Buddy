// 公開 Web 調査の検索の実アダプター（Brave Search API、B12-03、ADR 0210。ADR 0077・0126〜0129・0141・0178）。
//
// 調査の実行器（research-executor.ts）の検索の口（ResearchSearchPort）の実装。1 回の search で Brave の Web 検索へ
// 1 回だけ要求を送り、結果を ADR 0129 の検索の結果（hits・zero_hits・failed＋原因）と、送らずに断った理由
// （budget_denied・query_rejected）に分ける。
// - 送る前に、受付の検査の記録と検索語そのものを domain の webSearchAdmissionErrors で確かめ直す（ADR 0127）。通らなければ
//   予約も送信もせず query_rejected。
// - 予算は予算の門（BudgetGate.run）の検索の枠で予約する（service 'search'・数量 search_requests 1 回。ADR 0077・0128）。
//   予算の要求の ID は query_id と検索の番号から決めるので、同じ番号の呼出しをやり直しても二重に予約・送信しない（同じ ID の
//   再受付は予算の門が保存済みの予約を返し、送出意図のある予約は送らない）。
// - 送出意図を記録した後は予約を解放しない（失敗した検索も請求されうる。ADR 0128）。応答の状態を受け取ったら 1 回分の実費で
//   精算し、状態を受け取れなかった（時間切れ・接続の失敗）ときは usage 不明として R と M を保持する（U792）。
// - 自動で送り直さない。結果不明の要求は failed（network_error・timeout）として 1 回に数える。
// - 検索結果（URL・題・抜粋）は操作中の RAM だけに置き、保存もログもしない（ADR 0077・0126）。実行器へ渡すのはヒットの
//   参照（URL）だけで、実行器はそれも保存しない。
// - 鍵は起動の環境変数（BUDDY_BRAVE_SEARCH_API_KEY）から受け取り、X-Subscription-Token の見出しにだけ入れる。URL・ログ・
//   例外・返す口のプロパティには入れない。鍵と確認済みの単価の版がそろったときだけ口を作る（ADR 0178 と同じ型）。
// - 製品の Core の起動へは research-ports.ts が、取得・要約の口とそろったときだけ渡す（ADR 0214。U800 の解消）。
// - endpoint・見出し・応答の形は公開の資料の記憶に基づく暫定で、実 API では確かめていない（U790・U791）。

import { createHash } from 'node:crypto';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { PeerCertificate } from 'node:tls';
import type {
  WebSearchHit,
  WebSearchRequest,
  WebSearchResponse,
} from '@buddy/contracts';
import {
  WEB_RESEARCH_MAX_PAGES,
  WEB_SEARCH_MAX_SEARCHES,
  WEB_SEARCH_PROVIDER,
  webSearchAdmissionErrors,
} from '@buddy/domain';
import type { PriceCategory, WebQueryScreeningLike } from '@buddy/domain';
import type {
  PaidOutcome,
  PaidRequest,
  PaidSendContext,
  RunResult,
} from './budget-gate.js';
import type {
  ResearchSearchOutcome,
  ResearchSearchPort,
} from './research-executor.js';

// 鍵を受け取る環境変数（ADR 0178 の BUDDY_GEMINI_API_KEY と同じく、起動の環境からだけ受け取る。U797）。
export const WEB_SEARCH_API_KEY_ENV = 'BUDDY_BRAVE_SEARCH_API_KEY';
// Brave の Web 検索の endpoint（公開の API の URL。鍵は含めない。U790）。
export const WEB_SEARCH_ENDPOINT =
  'https://api.search.brave.com/res/v1/web/search';
export const WEB_SEARCH_HOST = 'api.search.brave.com';
// 予算の門に渡す profile（設定の版は、送る項目・期限・件数を変えたら上げる）。
export const WEB_SEARCH_PROFILE_ID = 'web-search.brave';
export const WEB_SEARCH_PROFILE_REVISION = '1';
// 単価の系列（budget-runtime.json の PriceVersion.price_key）。単価の値は本人が設定に書き、リポジトリに置かない（U794）。
export const WEB_SEARCH_PRICE_KEY = 'brave.web-search';
// 1 回の検索の期限（予算の門の応答の期限。受付から数える。U793）。
export const WEB_SEARCH_TIMEOUT_MS = 15_000;
// 応答の本文の上限（バイト）。5 件の JSON には十分な大きさ。超えたら切って invalid_response（U791）。
export const WEB_SEARCH_RESPONSE_MAX_BYTES = 1024 * 1024;
// 1 回の検索で求める件数。実行器が読むページの上限（5 件）と同じにする（U795）。
export const WEB_SEARCH_MAX_RESULTS = WEB_RESEARCH_MAX_PAGES;
// 日本語・日本向け（比較表 §3.4 の country=JP・search_lang=ja。U795）。
export const WEB_SEARCH_LANGUAGE = 'ja';
export const WEB_SEARCH_COUNTRY = 'JP';
// 送る見出し。本人を特定する情報を入れない。
export const WEB_SEARCH_USER_AGENT = 'Buddy-Research/0.1 (personal assistant)';
// 鍵の見出しの名前（Brave の Web 検索の API。U790）。
const API_KEY_HEADER = 'x-subscription-token';
const HTTPS_PORT = 443;

export type WebSearchFailureCause =
  | 'timeout'
  | 'http_error'
  | 'rate_limited'
  | 'unauthorized'
  | 'invalid_response'
  | 'network_error';

// 1 回の検索の報告（RAM だけ。保存しない）。
export type WebSearchReport =
  | {
      readonly kind: 'hits' | 'zero_hits';
      // 契約の WebSearchResponse（retention は transient_only・model_use は grounding_only）。
      readonly response: WebSearchResponse;
      readonly budget: 'settled' | 'usage_unknown';
    }
  | {
      readonly kind: 'failed';
      readonly failure_cause: WebSearchFailureCause;
      // 応答の状態（受け取れなかったら null）。診断用で、保存しない。
      readonly http_status: number | null;
      readonly budget: 'settled' | 'usage_unknown' | 'not_admitted';
    }
  | {
      readonly kind: 'denied';
      readonly reason: 'budget_denied' | 'query_rejected';
      // 予算の門の理由のコード（金額・本文を含まない）。
      readonly reasons: readonly string[];
    };

// ---- HTTPS の送信 -------------------------------------------------------------------------------

// 応答の状態を受け取ったか（受け取ったら provider が要求を処理したとみなし、1 回分を精算する。U792）。
export type WebSearchHttpResult =
  | {
      readonly kind: 'response';
      readonly status: number;
      readonly content_type: string | null;
      readonly content_encoding: string | null;
      readonly body: string;
    }
  // 本文が上限を超えたので切った。
  | { readonly kind: 'too_large'; readonly status: number }
  // 接続の失敗・途中の切断・中断。status は見出しを受け取っていればその値。
  | {
      readonly kind: 'interrupted';
      readonly status: number | null;
      readonly cause: 'error' | 'aborted';
    };

export interface WebSearchTransport {
  send(
    request: { readonly url: URL; readonly apiKey: string },
    signal: AbortSignal,
  ): Promise<WebSearchHttpResult>;
}

export interface WebSearchTransportOptions {
  readonly maxResponseBytes?: number;
  // 試験だけ: 接続する先（127.0.0.1 の模擬のサーバー）。製品は省略し、URL のホストへつなぐ。
  readonly connectTo?: () => { readonly host: string; readonly port: number };
  // 試験だけ: 模擬のサーバーの証明書を信頼する。製品は省略し、Node の既定（信頼する CA と名前の検証）を使う。
  readonly tls?: {
    readonly ca: string;
    readonly checkServerIdentity?: (
      hostname: string,
      cert: PeerCertificate,
    ) => Error | undefined;
  };
}

const headerText = (value: string | string[] | undefined): string | null =>
  value === undefined ? null : Array.isArray(value) ? value.join(', ') : value;

// 宛先は固定の endpoint のホストだけ（https・既定のポート・認証情報なし）。
export function webSearchEndpointAllowed(url: URL): boolean {
  return (
    url.protocol === 'https:' &&
    url.hostname === WEB_SEARCH_HOST &&
    url.port === '' &&
    url.username === '' &&
    url.password === ''
  );
}

export function createWebSearchTransport(
  options: WebSearchTransportOptions = {},
): WebSearchTransport {
  const maxBytes = options.maxResponseBytes ?? WEB_SEARCH_RESPONSE_MAX_BYTES;
  return {
    send({ url, apiKey }, signal) {
      if (!webSearchEndpointAllowed(url) || signal.aborted)
        return Promise.resolve({
          kind: 'interrupted',
          status: null,
          cause: signal.aborted ? 'aborted' : 'error',
        });
      const connect = options.connectTo?.() ?? {
        host: WEB_SEARCH_HOST,
        port: HTTPS_PORT,
      };
      let outgoing: ClientRequest;
      try {
        outgoing = httpsRequest({
          host: connect.host,
          port: connect.port,
          method: 'GET',
          path: `${url.pathname}${url.search}`,
          servername: WEB_SEARCH_HOST,
          headers: {
            host: WEB_SEARCH_HOST,
            accept: 'application/json',
            'accept-encoding': 'identity',
            'user-agent': WEB_SEARCH_USER_AGENT,
            [API_KEY_HEADER]: apiKey,
            connection: 'close',
          },
          agent: false,
          ...(options.tls === undefined
            ? {}
            : {
                ca: options.tls.ca,
                ...(options.tls.checkServerIdentity === undefined
                  ? {}
                  : { checkServerIdentity: options.tls.checkServerIdentity }),
              }),
        });
      } catch {
        // 見出しの値が不正など、接続を始める前に失敗した（送っていない）。
        return Promise.resolve({
          kind: 'interrupted',
          status: null,
          cause: 'error',
        });
      }
      return new Promise<WebSearchHttpResult>((resolve) => {
        const chunks: Buffer[] = [];
        let status: number | null = null;
        let done = false;
        let incoming: IncomingMessage | null = null;
        const finish = (result: WebSearchHttpResult): void => {
          if (done) return;
          done = true;
          signal.removeEventListener('abort', onAbort);
          incoming?.destroy();
          outgoing.destroy();
          chunks.length = 0;
          resolve(result);
        };
        const onAbort = (): void =>
          finish({ kind: 'interrupted', status, cause: 'aborted' });
        signal.addEventListener('abort', onAbort, { once: true });
        outgoing.on('error', () =>
          finish({ kind: 'interrupted', status, cause: 'error' }),
        );
        outgoing.on('response', (response: IncomingMessage) => {
          incoming = response;
          status = response.statusCode ?? 0;
          let received = 0;
          response.on('data', (chunk: Buffer) => {
            if (done) return;
            received += chunk.length;
            if (received > maxBytes) {
              finish({ kind: 'too_large', status: status ?? 0 });
              return;
            }
            chunks.push(chunk);
          });
          response.on('error', () =>
            finish({ kind: 'interrupted', status, cause: 'error' }),
          );
          response.on('aborted', () =>
            finish({ kind: 'interrupted', status, cause: 'error' }),
          );
          response.on('close', () => {
            if (!response.complete)
              finish({ kind: 'interrupted', status, cause: 'error' });
          });
          response.on('end', () => {
            if (done) return;
            const body = Buffer.concat(chunks).toString('utf8');
            finish({
              kind: 'response',
              status: status ?? 0,
              content_type: headerText(response.headers['content-type']),
              content_encoding: headerText(
                response.headers['content-encoding'],
              ),
              body,
            });
          });
        });
        outgoing.end();
      });
    },
  };
}

// ---- 要求と応答 ---------------------------------------------------------------------------------

// 契約の WebSearchRequest（ADR 0077）。検索語は受付の検査を通ったものだけ。
export function webSearchRequestFor(input: {
  readonly query_id: string;
  readonly query: string;
}): WebSearchRequest {
  return {
    schema: 'buddy.web-search.v1',
    query_id: input.query_id,
    query: input.query,
    language: WEB_SEARCH_LANGUAGE,
    country: WEB_SEARCH_COUNTRY,
    max_results: WEB_SEARCH_MAX_RESULTS,
    safesearch: 'strict',
  };
}

// 送る URL。検索語・国・言語・件数・安全検索だけを入れる。綴りの補正（spellcheck）を切り、検査を通った検索語のまま
// 送る。text_decorations を切り、題・抜粋に強調の印を入れさせない。Web の結果だけを求める（U791）。
export function webSearchUrl(request: WebSearchRequest): URL {
  const url = new URL(WEB_SEARCH_ENDPOINT);
  url.searchParams.set('q', request.query);
  url.searchParams.set('country', request.country);
  url.searchParams.set('search_lang', request.language);
  url.searchParams.set('count', String(request.max_results));
  url.searchParams.set('safesearch', request.safesearch);
  url.searchParams.set('spellcheck', 'false');
  url.searchParams.set('text_decorations', 'false');
  url.searchParams.set('result_filter', 'web');
  return url;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 ? value : null;

const UTC_TIME =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-5][0-9](\.[0-9]+)?Z$/u;
const OFFSET_TIME =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-5][0-9](\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$/u;

// 記事の日付。時差の付いた時刻だけを UTC に直す。時差の無い時刻・日付だけ・読めない値は null（推測しない。U796）。
function pageAgeOf(value: unknown): string | null {
  if (typeof value !== 'string' || !OFFSET_TIME.test(value)) return null;
  const millis = Date.parse(value);
  if (Number.isNaN(millis)) return null;
  const iso = new Date(millis).toISOString();
  return UTC_TIME.test(iso) ? iso : null;
}

// URL として読めて https: であるヒットだけを使う（契約の WebSearchHit.url は ^https://）。
function httpsUrlOf(value: string): string | null {
  if (!value.startsWith('https://')) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

const MEDIA_TYPE = /^\s*([^;\s]+)/u;

// 応答の本文を読む。形が違えば null（invalid_response）。web が無い応答は 0 件。results の各要素は url の文字列を
// 持つこと。https: でないヒットは使わない（U796）。件数は求めた数まで。
export function readWebSearchBody(
  result: Extract<WebSearchHttpResult, { readonly kind: 'response' }>,
  maxResults: number,
): WebSearchHit[] | null {
  const essence =
    result.content_type === null
      ? null
      : (MEDIA_TYPE.exec(result.content_type)?.[1]?.toLowerCase() ?? null);
  if (essence !== 'application/json') return null;
  if (
    result.content_encoding !== null &&
    result.content_encoding.trim().toLowerCase() !== 'identity'
  )
    return null;
  let root: unknown;
  try {
    root = JSON.parse(result.body);
  } catch {
    return null;
  }
  if (!isRecord(root) || root['type'] !== 'search') return null;
  const web = root['web'];
  if (web === undefined) return [];
  if (!isRecord(web)) return null;
  const results = web['results'];
  if (!Array.isArray(results)) return null;
  const hits: WebSearchHit[] = [];
  for (const item of results) {
    if (!isRecord(item) || typeof item['url'] !== 'string') return null;
    const url = httpsUrlOf(item['url']);
    if (url === null) continue;
    if (hits.length >= maxResults) continue;
    hits.push({
      title: nonEmpty(item['title']),
      url,
      snippet: nonEmpty(item['description']),
      page_age: pageAgeOf(item['page_age']),
    });
  }
  return hits;
}

// 応答の状態から失敗の原因（200 以外。ADR 0129 の区別）。
function failureOfStatus(status: number): WebSearchFailureCause {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 429) return 'rate_limited';
  if (status >= 200 && status <= 299) return 'invalid_response';
  return 'http_error';
}

// ---- 検索器 -------------------------------------------------------------------------------------

// 予算の門のうち検索が使う部分（BudgetGate）。
export interface WebSearchBudget {
  run(
    request: PaidRequest,
    send: (context: PaidSendContext) => Promise<PaidOutcome>,
  ): Promise<RunResult>;
  searchRequestsAmount(
    priceVersion: string,
    requests: number,
  ):
    | { readonly ok: true; readonly amount: string }
    | { readonly ok: false; readonly reasons: readonly string[] };
}

export interface WebSearcherOptions {
  readonly apiKey: string;
  readonly budget: WebSearchBudget;
  readonly transport: WebSearchTransport;
  readonly now?: () => Date;
  // 中身を出さない記録（理由の名前だけ）。
  readonly log?: (message: string) => void;
}

export interface WebSearchInput {
  readonly query_id: string;
  readonly query: string;
  readonly search_index: number;
  readonly screening: WebQueryScreeningLike | null;
}

export interface WebSearcher {
  search(input: WebSearchInput): Promise<WebSearchReport>;
}

// 予算の要求の ID（UUID v4 の形）。query_id と検索の番号から決めるので、同じ検索のやり直しは同じ ID になる。
export function webSearchRequestId(
  queryId: string,
  searchIndex: number,
): string {
  const bytes = createHash('sha256')
    .update(
      ['buddy.web-search', queryId, String(searchIndex)].join('\0'),
      'utf8',
    )
    .digest()
    .subarray(0, 16);
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// 予算の門が、前に同じ ID で受け付けた要求だと答えた（送ったかもしれない・結果が分からない）。
const REPLAYED = new Set(['duplicate_request', 'request_conflict']);

export function createWebSearcher(options: WebSearcherOptions): WebSearcher {
  const now = options.now ?? (() => new Date());
  const log = options.log ?? (() => undefined);
  // 鍵はこの関数の中にだけ置き、返す口のプロパティにしない。
  const apiKey = options.apiKey;
  const note = (reason: string): void =>
    log(`公開 Web 調査の検索で結果を得られませんでした（${reason}）。`);
  return {
    async search(input) {
      if (
        !Number.isSafeInteger(input.search_index) ||
        input.search_index < 1 ||
        input.search_index > WEB_SEARCH_MAX_SEARCHES
      ) {
        note('search_index_invalid');
        return {
          kind: 'denied',
          reason: 'query_rejected',
          reasons: ['search_index_invalid'],
        };
      }
      // 送る前に、受付の検査の記録と検索語そのものを確かめ直す（ADR 0127）。予約もしない。
      const admission = webSearchAdmissionErrors(
        { query_id: input.query_id, query: input.query },
        input.screening,
      );
      if (admission.length > 0) {
        note('query_rejected');
        return { kind: 'denied', reason: 'query_rejected', reasons: admission };
      }
      const request = webSearchRequestFor(input);
      const url = webSearchUrl(request);
      const requestId = webSearchRequestId(input.query_id, input.search_index);
      const quantities: Readonly<Partial<Record<PriceCategory, string>>> = {
        search_requests: '1',
      };
      // 送った結果（予算の門が中断した後に届いた結果は使わない）。
      const sent: { value: WebSearchHttpResult | null } = { value: null };
      const outcome = await options.budget.run(
        {
          request_id: requestId,
          origin: 'owner_request',
          service: 'search',
          profile_id: WEB_SEARCH_PROFILE_ID,
          profile_revision: WEB_SEARCH_PROFILE_REVISION,
          price_key: WEB_SEARCH_PRICE_KEY,
          quantities,
          timeout_ms: WEB_SEARCH_TIMEOUT_MS,
        },
        async (context): Promise<PaidOutcome> => {
          const result = await options.transport.send(
            { url, apiKey },
            context.signal,
          );
          if (!context.signal.aborted) sent.value = result;
          // 状態を受け取れなかった: 届いたか・請求されたかが分からない。予約を保持する。
          if (result.kind === 'interrupted' && result.status === null)
            return { kind: 'unknown' };
          const amount = options.budget.searchRequestsAmount(
            context.price_version,
            1,
          );
          if (!amount.ok) return { kind: 'unknown' };
          return {
            kind: 'usage',
            provider: WEB_SEARCH_PROVIDER,
            reconciliation_id: `web-search:${requestId}`,
            actual_gross: amount.amount,
          };
        },
      );
      if (outcome.kind === 'rejected') {
        if (outcome.reasons.some((reason) => REPLAYED.has(reason))) {
          // 同じ番号の検索を前に受け付けていた。送り直さず、結果の分からない 1 回として数える。
          note('replayed_request');
          return {
            kind: 'failed',
            failure_cause: 'network_error',
            http_status: null,
            budget: 'not_admitted',
          };
        }
        note('budget_denied');
        return {
          kind: 'denied',
          reason: 'budget_denied',
          reasons: outcome.reasons,
        };
      }
      if (outcome.kind === 'released') {
        // 送出意図の前に止めて解放した（送っていない）。
        note('budget_denied');
        return {
          kind: 'denied',
          reason: 'budget_denied',
          reasons: outcome.reasons,
        };
      }
      const budget = outcome.kind === 'settled' ? 'settled' : 'usage_unknown';
      const result = sent.value;
      if (result === null) {
        // 予算の門の期限で中断した・送らずに止めた・送出意図の記録が成否不明。結果は分からない。
        const timedOut =
          outcome.kind === 'usage_unknown' &&
          outcome.reasons.includes('timeout');
        note(timedOut ? 'timeout' : 'response_unknown');
        return {
          kind: 'failed',
          failure_cause: timedOut ? 'timeout' : 'network_error',
          http_status: null,
          budget,
        };
      }
      if (result.kind === 'interrupted') {
        note('network_error');
        return {
          kind: 'failed',
          failure_cause: 'network_error',
          http_status: result.status,
          budget,
        };
      }
      if (result.kind === 'too_large') {
        note('response_too_large');
        return {
          kind: 'failed',
          failure_cause:
            result.status === 200
              ? 'invalid_response'
              : failureOfStatus(result.status),
          http_status: result.status,
          budget,
        };
      }
      if (result.status !== 200) {
        note(
          Number.isSafeInteger(result.status) &&
            result.status >= 100 &&
            result.status <= 599
            ? `http_status_${result.status}`
            : 'http_status_invalid',
        );
        return {
          kind: 'failed',
          failure_cause: failureOfStatus(result.status),
          http_status: result.status,
          budget,
        };
      }
      const hits = readWebSearchBody(result, request.max_results);
      if (hits === null) {
        note('response_unreadable');
        return {
          kind: 'failed',
          failure_cause: 'invalid_response',
          http_status: result.status,
          budget,
        };
      }
      const response: WebSearchResponse = {
        schema: 'buddy.web-search-result.v1',
        provider: WEB_SEARCH_PROVIDER,
        search_index: input.search_index,
        query: request.query,
        searched_at: now().toISOString(),
        // 件数は求めた数（5 件）までに切ってあり、契約の上限（10 件）を超えない。
        hits: hits as WebSearchResponse['hits'],
        retention: 'transient_only',
        model_use: 'grounding_only',
      };
      return {
        kind: hits.length > 0 ? 'hits' : 'zero_hits',
        response,
        budget,
      };
    },
  };
}

// ---- 実行器の検索の口 ---------------------------------------------------------------------------

// 報告を実行器の検索の結果に写す。ヒットは参照（URL）だけを渡す（題・抜粋は渡さない）。口は例外を投げず、想定外の失敗は
// 送ったかどうかが分からないので network_error（1 回に数え、送り直さない）。
export function createResearchSearchPort(options: {
  readonly searcher: WebSearcher;
}): ResearchSearchPort {
  return {
    async search(input): Promise<ResearchSearchOutcome> {
      let report: WebSearchReport;
      try {
        report = await options.searcher.search(input);
      } catch {
        return { kind: 'failed', failure_cause: 'network_error' };
      }
      if (report.kind === 'denied')
        return { kind: 'denied', reason: report.reason };
      if (report.kind === 'failed')
        return { kind: 'failed', failure_cause: report.failure_cause };
      if (report.kind === 'zero_hits') return { kind: 'zero_hits' };
      return {
        kind: 'hits',
        hits: report.response.hits.map((hit) => ({ ref: hit.url })),
      };
    },
  };
}

// ---- 起動の設定 ---------------------------------------------------------------------------------

// API キーとして見出しに入れてよい文字（表示できる ASCII で、空白・改行を含まない）。
const API_KEY_FORMAT = /^[\x21-\x7e]{1,512}$/u;

export const webSearchApiKeyUsable = (apiKey: string): boolean =>
  API_KEY_FORMAT.test(apiKey);

// 起動の環境変数から鍵を値のまま読む。未設定・空は null（鍵がない。記録しない既定の状態）。形の違う値は落とさず、
// webSearchPortSetup が search_api_key_invalid として記録して使えなくする（値は記録に出さない）。
export function webSearchApiKeyFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): string | null {
  const value = env[WEB_SEARCH_API_KEY_ENV];
  return value === undefined || value === '' ? null : value;
}

export interface WebSearchPortSetupOptions {
  // API キー。null・空なら口を作らない。
  readonly apiKey: string | null;
  readonly budget: WebSearchBudget & {
    // 予算の設定で、今の時刻にこの単価の系列を見積もれるときの版（BudgetGate.priceVersionFor）。
    priceVersionFor(
      request: Pick<PaidRequest, 'price_key' | 'quantities' | 'timeout_ms'>,
    ): string | null;
  };
  readonly transport: WebSearchTransport;
  readonly now?: () => Date;
  readonly log?: (message: string) => void;
}

// 検索の口を作る。鍵がない・形が違う・予算の設定に確認済みの単価の版がないときは null（調査は使えないまま）。
// 製品の Core の起動では research-ports.ts が使う（ADR 0214）。
export function webSearchPortSetup(
  options: WebSearchPortSetupOptions,
): ResearchSearchPort | null {
  const log = options.log ?? (() => undefined);
  if (options.apiKey === null || options.apiKey === '') return null;
  if (!webSearchApiKeyUsable(options.apiKey)) {
    log('公開 Web 調査の検索を使えなくしました（search_api_key_invalid）。');
    return null;
  }
  const priceVersion = options.budget.priceVersionFor({
    price_key: WEB_SEARCH_PRICE_KEY,
    quantities: { search_requests: '1' },
    timeout_ms: WEB_SEARCH_TIMEOUT_MS,
  });
  if (priceVersion === null) {
    log(
      '公開 Web 調査の検索を使えなくしました（search_price_version_unavailable）。',
    );
    return null;
  }
  return createResearchSearchPort({
    searcher: createWebSearcher({
      apiKey: options.apiKey,
      budget: options.budget,
      transport: options.transport,
      ...(options.now === undefined ? {} : { now: options.now }),
      ...(options.log === undefined ? {} : { log: options.log }),
    }),
  });
}
