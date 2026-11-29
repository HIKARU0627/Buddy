// 公開 Web 調査の検索の実アダプター（B12-03、ADR 0210）の試験。
// 接続先を差し替え、127.0.0.1 の模擬の HTTPS サーバー（模擬の TLS の鍵）だけに接続する。Brave の実 API へは接続しない。
// 予算の門は一時ディレクトリの DB と合成の設定（通貨は試験用コード XTS、単価は縮めた合成値）で動かし、期限は手で発火する
// timer で切らせる（実時間で 15 秒待たない）。鍵・検索語・URL は合成の値で、ホスト名は予約名（example.com など）。
// 期待値は手で書いた（検索 1 回の M = ⌈1 × 2 × 為替 1 × 安全係数 1.5⌉ = 3、実費 = ⌈1 × 2 × 1⌉ = 2）。
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { createServer as createNetServer } from 'node:net';
import test from 'node:test';
import { createMockTlsKeyStore } from '@buddy/platform';
import type { WebSearchResponse } from '@buddy/contracts';
import type { WebQueryScreeningLike } from '@buddy/domain';
import { onCleanup, sharedApiContract, tempDir } from './api-test-support.js';
import type { BudgetGate } from './budget-gate.js';
import {
  ManualTimers,
  loadedConfig,
  syntheticConfig,
  withBudgetStore,
} from './budget-test-support.js';
import type { BudgetHarness } from './budget-test-support.js';
import type { ResearchSearchOutcome } from './research-executor.js';
import { loadOrCreateTlsIdentity } from './tls-identity.js';
import {
  WEB_SEARCH_API_KEY_ENV,
  WEB_SEARCH_USER_AGENT,
  createResearchSearchPort,
  createWebSearchTransport,
  createWebSearcher,
  webSearchApiKeyFromEnv,
  webSearchPortSetup,
  webSearchRequestFor,
  webSearchRequestId,
} from './web-search.js';
import type {
  WebSearchReport,
  WebSearchTransportOptions,
  WebSearcher,
} from './web-search.js';

const contract = sharedApiContract();
const CLOCK = new Date('2030-10-15T00:00:00.000Z');
const QUERY_ID = '00000000-0000-4000-8000-00000000b031';
const QUERY = '名古屋 明日の天気';
// 合成の鍵（実在の鍵ではない）。
const API_KEY = 'synthetic-brave-key';
const SEARCH_PATH = '/res/v1/web/search';

const passed = (
  over: Partial<WebQueryScreeningLike> = {},
): WebQueryScreeningLike => ({
  query_id: QUERY_ID,
  screened_query: QUERY,
  input_sources: ['user_question'],
  rules_version: 1,
  outcome: 'passed',
  rejected_reasons: [],
  ...over,
});

// 検索の単価の版（合成）。1 回 2 単位・最低 1 回・1 要求 1 回まで。為替 1・安全係数 1.5。
function searchConfig(
  options: { readonly verified?: boolean; readonly searchLimit?: string } = {},
): Record<string, unknown> {
  return syntheticConfig((config) => {
    const budget = config['budget'] as {
      pools: { pool_id: string; limit: { amount: string } }[];
      verified_price_versions: string[];
    };
    (config['price_versions'] as unknown[]).push({
      price_version: 'xts.search.v1',
      price_key: 'brave.web-search',
      currency: 'XTS',
      effective_from: '2030-01-01T00:00:00.000Z',
      effective_to: null,
      rates: [
        {
          category: 'search_requests',
          unit_price: '2',
          per_quantity: '1',
          minimum_quantity: '1',
          max_quantity_per_request: '1',
        },
      ],
      conversion: {
        conversion_version: 'xts.search.v1',
        to_currency: 'XTS',
        rate: '1',
        safety_factor: '1.5',
      },
    });
    if (options.verified !== false)
      budget.verified_price_versions.push('xts.search.v1');
    if (options.searchLimit !== undefined) {
      const pool = budget.pools.find((item) => item.pool_id === 'search');
      if (pool !== undefined) pool.limit.amount = options.searchLimit;
    }
  });
}

let identityCache: Promise<{ key: string; cert: string }> | null = null;

async function identity(t: test.TestContext) {
  if (identityCache === null) {
    const dataDir = await tempDir(t, 'buddy-web-search-');
    identityCache = loadOrCreateTlsIdentity({
      dataDir,
      tlsKeyStore: createMockTlsKeyStore(),
      // 証明書の有効期間は実時間で確かめられるので、作る時刻は今にする（予算の門の時計 CLOCK とは別）。
      now: new Date(),
    }).then((loaded) => ({
      key: loaded.privateKey.toPkcs8Pem(),
      cert: loaded.certificatePem,
    }));
  }
  return identityCache;
}

interface Seen {
  readonly url: URL;
  readonly headers: IncomingMessage['headers'];
}

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

interface Rig {
  readonly seen: Seen[];
  readonly serverNames: string[];
  readonly timers: ManualTimers;
  readonly gate: BudgetGate;
  readonly searcher: WebSearcher;
  readonly transportOptions: WebSearchTransportOptions;
  nextRequest(): Promise<void>;
  search(
    over?: Partial<Parameters<WebSearcher['search']>[0]>,
  ): Promise<WebSearchReport>;
  rows(): {
    readonly request_id: string;
    readonly pool_id: string;
    readonly status: string;
    readonly reserved_amount: string;
    readonly max_liability: string;
    readonly actual_gross: string | null;
  }[];
}

// 模擬の Brave と、合成の設定の予算の門・検索器。handler が無ければ 404。
async function rig(
  t: test.TestContext,
  h: BudgetHarness,
  handler: Handler | null,
  over: {
    readonly config?: Record<string, unknown>;
    readonly transport?: Partial<WebSearchTransportOptions>;
  } = {},
): Promise<Rig> {
  const { key, cert } = await identity(t);
  const seen: Seen[] = [];
  const waiters: (() => void)[] = [];
  const server = createServer({ key, cert }, (request, response) => {
    seen.push({
      url: new URL(request.url ?? '/', 'https://api.search.brave.com'),
      headers: request.headers,
    });
    for (const wake of waiters.splice(0)) wake();
    if (handler === null) {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end('{}');
      return;
    }
    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onCleanup(t, async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const port = (server.address() as AddressInfo).port;
  const serverNames: string[] = [];
  const transportOptions: WebSearchTransportOptions = {
    connectTo: () => ({ host: '127.0.0.1', port }),
    tls: {
      ca: cert,
      // 模擬の証明書には名前が入っていないので照合しない。照合に使う名前だけを記録する。
      checkServerIdentity: (hostname) => {
        serverNames.push(hostname);
        return undefined;
      },
    },
    ...over.transport,
  };
  const timers = new ManualTimers();
  const gate = h.gate({
    config: loadedConfig(over.config ?? searchConfig()),
    timers,
  });
  const searcher = createWebSearcher({
    apiKey: API_KEY,
    budget: gate,
    transport: createWebSearchTransport(transportOptions),
    now: () => CLOCK,
  });
  return {
    seen,
    serverNames,
    timers,
    gate,
    searcher,
    transportOptions,
    nextRequest: () => new Promise((resolve) => waiters.push(resolve)),
    search: (input = {}) =>
      searcher.search({
        query_id: QUERY_ID,
        query: QUERY,
        search_index: 1,
        screening: passed(),
        ...input,
      }),
    rows: () =>
      h.sql(
        (db) =>
          db
            .prepare(
              // 金額は整数の列なので、期待値と同じ文字列にして読む。
              'SELECT request_id, pool_id, status, CAST(reserved_amount AS TEXT) AS reserved_amount, CAST(max_liability AS TEXT) AS max_liability, CAST(actual_gross AS TEXT) AS actual_gross FROM budget_reservations ORDER BY request_id',
            )
            .all() as ReturnType<Rig['rows']>,
      ),
  };
}

const json =
  (
    body: unknown,
    status = 200,
    headers: Record<string, string> = {},
  ): Handler =>
  (_request, response) => {
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      ...headers,
    });
    response.end(typeof body === 'string' ? body : JSON.stringify(body));
  };

const settledRow = (searchIndex = 1) => ({
  request_id: webSearchRequestId(QUERY_ID, searchIndex),
  pool_id: 'search',
  status: 'settled',
  reserved_amount: '3',
  max_liability: '3',
  actual_gross: '2',
});

// 予約の行は request_id の順に読むので、期待値も同じ順に並べる。
const byRequestId = <T extends { readonly request_id: string }>(
  rows: readonly T[],
): T[] =>
  [...rows].sort((a, b) =>
    a.request_id < b.request_id ? -1 : a.request_id > b.request_id ? 1 : 0,
  );

const unknownRow = (searchIndex = 1) => ({
  request_id: webSearchRequestId(QUERY_ID, searchIndex),
  pool_id: 'search',
  status: 'usage_unknown',
  reserved_amount: '3',
  max_liability: '3',
  actual_gross: null,
});

// ---- 正常 ---------------------------------------------------------------------------------------

test('正常: 検索 1 回を送り、https のヒットだけを契約の形で返し、1 回分の実費で精算する', async (t) => {
  await withBudgetStore(async (h) => {
    const r = await rig(
      t,
      h,
      json({
        type: 'search',
        query: { original: QUERY },
        web: {
          type: 'search',
          results: [
            {
              title: '明日の天気',
              url: 'https://weather.example.com/nagoya',
              description: '名古屋は晴れ。',
              page_age: '2030-10-14T09:30:00+09:00',
              age: 'October 14, 2030',
            },
            {
              title: '暗号化されないページ',
              url: 'http://plain.example.org/',
              description: '使わない',
            },
            {
              title: '',
              url: 'https://news.example.net/today',
              page_age: '2030-10-14T09:30:00',
            },
          ],
        },
      }),
    );
    const report = await r.search();
    assert.equal(report.kind, 'hits', JSON.stringify(report));
    if (report.kind !== 'hits') return;
    assert.equal(report.budget, 'settled');
    assert.deepEqual(report.response, {
      schema: 'buddy.web-search-result.v1',
      provider: 'brave',
      search_index: 1,
      query: QUERY,
      searched_at: '2030-10-15T00:00:00.000Z',
      hits: [
        {
          title: '明日の天気',
          url: 'https://weather.example.com/nagoya',
          snippet: '名古屋は晴れ。',
          page_age: '2030-10-14T00:30:00.000Z',
        },
        {
          // 空の題は null、時差の無い日付は推測せず null（U796）。
          title: null,
          url: 'https://news.example.net/today',
          snippet: null,
          page_age: null,
        },
      ],
      retention: 'transient_only',
      model_use: 'grounding_only',
    });
    assert.ok(
      contract.valid('WebSearchResponse', report.response),
      'WebSearchResponse',
    );
    // 送ったのは 1 回だけ。検索語・国・言語・件数・安全検索と、補正・強調・結果の種類の指定だけを入れる。
    assert.equal(r.seen.length, 1);
    const seen = r.seen[0] as Seen;
    assert.equal(seen.url.pathname, SEARCH_PATH);
    assert.deepEqual(Object.fromEntries(seen.url.searchParams), {
      q: QUERY,
      country: 'JP',
      search_lang: 'ja',
      count: '5',
      safesearch: 'strict',
      spellcheck: 'false',
      text_decorations: 'false',
      result_filter: 'web',
    });
    // 鍵は見出しにだけ入れ、URL には入れない。Cookie・Authorization は送らない。
    assert.equal(seen.headers['x-subscription-token'], API_KEY);
    assert.equal(seen.url.href.includes(API_KEY), false);
    assert.equal(seen.headers.host, 'api.search.brave.com');
    assert.equal(seen.headers.accept, 'application/json');
    assert.equal(seen.headers['accept-encoding'], 'identity');
    assert.equal(seen.headers['user-agent'], WEB_SEARCH_USER_AGENT);
    assert.equal(seen.headers.cookie, undefined);
    assert.equal(seen.headers.authorization, undefined);
    // TLS の名前の検証は固定のホスト名で行う。
    assert.deepEqual(r.serverNames, ['api.search.brave.com']);
    // 検索の枠に 1 件。R = M = 3、実費 2（安全係数を掛けない）。
    assert.deepEqual(r.rows(), [settledRow()]);
    // 要求は契約の WebSearchRequest の形。
    assert.ok(
      contract.valid(
        'WebSearchRequest',
        webSearchRequestFor({ query_id: QUERY_ID, query: QUERY }),
      ),
      'WebSearchRequest',
    );
  });
});

test('正常: 件数は 5 件まで。web の無い応答・空の results・https の無い結果は zero_hits', async (t) => {
  await withBudgetStore(async (h) => {
    const many = Array.from({ length: 7 }, (_unused, index) => ({
      title: `結果 ${index + 1}`,
      url: `https://site${index + 1}.example.com/`,
    }));
    const bodies: unknown[] = [
      { type: 'search', web: { type: 'search', results: many } },
      { type: 'search', query: { original: QUERY } },
      { type: 'search', web: { type: 'search', results: [] } },
    ];
    let index = 0;
    const r = await rig(t, h, (request, response) =>
      json(bodies[index++])(request, response),
    );
    const first = await r.search({ search_index: 1 });
    assert.equal(first.kind, 'hits');
    if (first.kind === 'hits')
      assert.deepEqual(
        first.response.hits.map((hit) => hit.url),
        [1, 2, 3, 4, 5].map((n) => `https://site${n}.example.com/`),
      );
    for (const searchIndex of [2, 3]) {
      const report = await r.search({ search_index: searchIndex });
      assert.equal(report.kind, 'zero_hits');
      if (report.kind === 'zero_hits') {
        assert.deepEqual(report.response.hits, []);
        assert.ok(contract.valid('WebSearchResponse', report.response));
      }
    }
    // 番号 4 は domain の上限（3 回）の外なので、送らずに断る。
    const beyond = await r.search({ search_index: 4 });
    assert.deepEqual(beyond, {
      kind: 'denied',
      reason: 'query_rejected',
      reasons: ['search_index_invalid'],
    });
    assert.equal(r.seen.length, 3);
    assert.deepEqual(
      r.rows(),
      byRequestId([settledRow(1), settledRow(2), settledRow(3)]),
    );
  });
  // https の結果が無い応答は、別の依頼（新しい予算の DB）で確かめる。
  await withBudgetStore(async (h) => {
    const r = await rig(
      t,
      h,
      json({
        type: 'search',
        web: {
          type: 'search',
          results: [{ title: 'http だけ', url: 'http://plain.example.org/' }],
        },
      }),
    );
    const report = await r.search();
    assert.equal(report.kind, 'zero_hits');
    assert.deepEqual(r.rows(), [settledRow()]);
  });
});

// ---- 失敗の写し（ADR 0129） ---------------------------------------------------------------------

test('失敗: 401・403 は unauthorized、429 は rate_limited、404・500・503 は http_error。応答を受け取ったので 1 回分で精算し、解放しない', async (t) => {
  const cases: readonly [number, string][] = [
    [401, 'unauthorized'],
    [403, 'unauthorized'],
    [429, 'rate_limited'],
    [404, 'http_error'],
    [500, 'http_error'],
    [503, 'http_error'],
  ];
  for (const [status, cause] of cases)
    await withBudgetStore(async (h) => {
      const r = await rig(t, h, json({ type: 'ErrorResponse' }, status));
      const report = await r.search();
      assert.deepEqual(
        report,
        {
          kind: 'failed',
          failure_cause: cause,
          http_status: status,
          budget: 'settled',
        },
        String(status),
      );
      assert.equal(r.seen.length, 1);
      assert.deepEqual(r.rows(), [settledRow()], String(status));
    });
});

test('失敗: 形の壊れた応答は invalid_response（JSON でない・型が違う・results が配列でない・url が無い・圧縮・204・Content-Type 違い）', async (t) => {
  const handlers: readonly [string, Handler][] = [
    ['not_json', json('{"type":"search",')],
    ['array_root', json([])],
    ['type_missing', json({ web: { results: [] } })],
    ['type_other', json({ type: 'ErrorResponse' })],
    ['web_not_object', json({ type: 'search', web: 'x' })],
    ['results_missing', json({ type: 'search', web: { type: 'search' } })],
    [
      'results_not_array',
      json({ type: 'search', web: { type: 'search', results: {} } }),
    ],
    [
      'url_missing',
      json({ type: 'search', web: { results: [{ title: '題だけ' }] } }),
    ],
    [
      'url_not_string',
      json({ type: 'search', web: { results: [{ url: 42 }] } }),
    ],
    [
      'gzip',
      json({ type: 'search', web: { results: [] } }, 200, {
        'content-encoding': 'gzip',
      }),
    ],
    [
      'text_html',
      (_request, response) => {
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end('<html></html>');
      },
    ],
    [
      'no_content_type',
      (_request, response) => {
        response.writeHead(200);
        response.end('{"type":"search"}');
      },
    ],
    [
      'status_204',
      (_request, response) => {
        response.writeHead(204);
        response.end();
      },
    ],
  ];
  for (const [name, handler] of handlers)
    await withBudgetStore(async (h) => {
      const r = await rig(t, h, handler);
      const report = await r.search();
      assert.equal(report.kind, 'failed', name);
      if (report.kind === 'failed') {
        assert.equal(report.failure_cause, 'invalid_response', name);
        assert.equal(report.budget, 'settled', name);
      }
      assert.deepEqual(r.rows(), [settledRow()], name);
    });
});

test('失敗: 本文が上限ちょうどなら読み、1 バイト超えれば切って invalid_response（精算する）', async (t) => {
  const limit = 200;
  const exact = `{"type":"search"}${' '.repeat(limit - 17)}`;
  assert.equal(Buffer.byteLength(exact), limit);
  for (const [body, expected] of [
    [exact, 'zero_hits'],
    [`${exact} `, 'failed'],
  ] as const)
    await withBudgetStore(async (h) => {
      const r = await rig(t, h, json(body), {
        transport: { maxResponseBytes: limit },
      });
      const report = await r.search();
      assert.equal(report.kind, expected);
      if (report.kind === 'failed') {
        assert.equal(report.failure_cause, 'invalid_response');
        assert.equal(report.http_status, 200);
      }
      assert.deepEqual(r.rows(), [settledRow()]);
    });
});

test('失敗: 応答の前の時間切れは timeout。結果が分からないので usage 不明として R と M を保持し、解放しない', async (t) => {
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, () => {
      // 応答しない（後始末でサーバーが接続を閉じる）。
    });
    const arrived = r.nextRequest();
    const pending = r.search();
    await arrived;
    // 予算の門の期限（受付から 15 秒）。timer は 1 つだけで、残り時間は 15 秒。
    assert.deepEqual(r.timers.delays, [15_000]);
    r.timers.fireAll();
    assert.deepEqual(await pending, {
      kind: 'failed',
      failure_cause: 'timeout',
      http_status: null,
      budget: 'usage_unknown',
    });
    await r.gate.idle();
    assert.equal(r.seen.length, 1);
    assert.deepEqual(r.rows(), [unknownRow()]);
  });
});

test('失敗: 接続できない・証明書を信頼できないは network_error で usage 不明。本文の途中で切れたら network_error で精算する', async (t) => {
  // 閉じたポート。
  await withBudgetStore(async (h) => {
    const closed = createNetServer();
    await new Promise<void>((resolve) =>
      closed.listen(0, '127.0.0.1', resolve),
    );
    const closedPort = (closed.address() as AddressInfo).port;
    await new Promise((resolve) => closed.close(resolve));
    const r = await rig(t, h, json({ type: 'search' }), {
      transport: { connectTo: () => ({ host: '127.0.0.1', port: closedPort }) },
    });
    assert.deepEqual(await r.search(), {
      kind: 'failed',
      failure_cause: 'network_error',
      http_status: null,
      budget: 'usage_unknown',
    });
    assert.deepEqual(r.rows(), [unknownRow()]);
  });
  // 模擬の証明書を信頼しない（製品の既定の CA）。要求はサーバーに届かない。
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, json({ type: 'search' }));
    const plain = createWebSearcher({
      apiKey: API_KEY,
      budget: r.gate,
      transport: createWebSearchTransport({
        connectTo: r.transportOptions.connectTo as NonNullable<
          WebSearchTransportOptions['connectTo']
        >,
      }),
      now: () => CLOCK,
    });
    const report = await plain.search({
      query_id: QUERY_ID,
      query: QUERY,
      search_index: 1,
      screening: passed(),
    });
    assert.deepEqual(report, {
      kind: 'failed',
      failure_cause: 'network_error',
      http_status: null,
      budget: 'usage_unknown',
    });
    assert.equal(r.seen.length, 0);
    assert.deepEqual(r.rows(), [unknownRow()]);
  });
  // 状態を受け取った後に切れた。provider は要求を処理したので 1 回分で精算する（U792）。
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, (_request, response) => {
      response.writeHead(200, {
        'content-type': 'application/json',
        'content-length': '100',
      });
      response.write('{"type":"sea');
      setTimeout(() => response.socket?.destroy(), 20);
    });
    assert.deepEqual(await r.search(), {
      kind: 'failed',
      failure_cause: 'network_error',
      http_status: 200,
      budget: 'settled',
    });
    assert.deepEqual(r.rows(), [settledRow()]);
  });
});

// ---- 送らずに断る -------------------------------------------------------------------------------

test('断る: 予算の門が断れば送らず budget_denied（予約も残らない）。枠の残りが M に足りないとき', async (t) => {
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, json({ type: 'search' }), {
      config: searchConfig({ searchLimit: '2' }),
    });
    const report = await r.search();
    assert.equal(report.kind, 'denied');
    if (report.kind === 'denied') {
      assert.equal(report.reason, 'budget_denied');
      assert.ok(report.reasons.length > 0);
    }
    assert.equal(r.seen.length, 0);
    assert.deepEqual(r.rows(), []);
  });
  // 1 回目は受け付け（M 3 ≦ 4）、精算 2 の後の 2 回目は 2 + 3 > 4 で断る。
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, json({ type: 'search' }), {
      config: searchConfig({ searchLimit: '4' }),
    });
    assert.equal((await r.search({ search_index: 1 })).kind, 'zero_hits');
    const second = await r.search({ search_index: 2 });
    assert.equal(second.kind, 'denied');
    if (second.kind === 'denied') assert.equal(second.reason, 'budget_denied');
    assert.equal(r.seen.length, 1);
    assert.deepEqual(r.rows(), [settledRow(1)]);
  });
});

test('断る: 単価の版が確認済みでなければ送らず budget_denied、起動の設定でも口を作らない', async (t) => {
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, json({ type: 'search' }), {
      config: searchConfig({ verified: false }),
    });
    const report = await r.search();
    assert.deepEqual(report, {
      kind: 'denied',
      reason: 'budget_denied',
      reasons: ['price_unverified:xts.search.v1'],
    });
    assert.equal(r.seen.length, 0);
    assert.deepEqual(r.rows(), []);
    const logs: string[] = [];
    assert.equal(
      webSearchPortSetup({
        apiKey: API_KEY,
        budget: r.gate,
        transport: createWebSearchTransport(r.transportOptions),
        log: (message) => logs.push(message),
      }),
      null,
    );
    assert.deepEqual(logs, [
      '公開 Web 調査の検索を使えなくしました（search_price_version_unavailable）。',
    ]);
  });
});

test('起動の設定: 鍵が無ければ口を作らず記録もしない。形の違う鍵は記録して使わない。鍵と確認済みの版がそろえば口を作る', async (t) => {
  await withBudgetStore(async (h) => {
    const r = await rig(
      t,
      h,
      json({
        type: 'search',
        web: { results: [{ url: 'https://weather.example.com/' }] },
      }),
    );
    const logs: string[] = [];
    const setup = (apiKey: string | null) =>
      webSearchPortSetup({
        apiKey,
        budget: r.gate,
        transport: createWebSearchTransport(r.transportOptions),
        now: () => CLOCK,
        log: (message) => logs.push(message),
      });
    assert.equal(setup(null), null);
    assert.equal(setup(''), null);
    assert.deepEqual(logs, []);
    for (const invalid of ['with space', 'line\nbreak', 'tail\r', 'ｋｅｙ'])
      assert.equal(setup(invalid), null);
    assert.deepEqual(
      logs,
      Array(4).fill(
        '公開 Web 調査の検索を使えなくしました（search_api_key_invalid）。',
      ),
    );
    // 鍵が無い・形が違うときは送っていない。
    assert.equal(r.seen.length, 0);
    const port = setup(API_KEY);
    assert.notEqual(port, null);
    // 口のプロパティに鍵を置かない。
    assert.equal(JSON.stringify(port).includes(API_KEY), false);
    const outcome = await port?.search({
      query_id: QUERY_ID,
      query: QUERY,
      search_index: 1,
      screening: passed(),
    });
    assert.deepEqual(outcome, {
      kind: 'hits',
      hits: [{ ref: 'https://weather.example.com/' }],
    });
    assert.equal(r.seen.length, 1);
    // 環境変数から値のまま読む（未設定・空は鍵なし）。
    assert.equal(WEB_SEARCH_API_KEY_ENV, 'BUDDY_BRAVE_SEARCH_API_KEY');
    assert.equal(webSearchApiKeyFromEnv({}), null);
    assert.equal(
      webSearchApiKeyFromEnv({ BUDDY_BRAVE_SEARCH_API_KEY: '' }),
      null,
    );
    assert.equal(
      webSearchApiKeyFromEnv({ BUDDY_BRAVE_SEARCH_API_KEY: ' x ' }),
      ' x ',
    );
  });
});

test('断る: 検索語の検査に通らなければ予約も送信もせず query_rejected', async (t) => {
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, json({ type: 'search' }));
    const cases: readonly [
      string,
      Partial<Parameters<WebSearcher['search']>[0]>,
      readonly string[],
    ][] = [
      ['記録が無い', { screening: null }, ['screening_missing']],
      [
        '別の検索語の記録',
        { query: '大阪 明日の天気' },
        ['screening_query_mismatch'],
      ],
      [
        '別の検索の記録',
        {
          screening: passed({
            query_id: '00000000-0000-4000-8000-00000000b032',
          }),
        },
        ['screening_query_id_mismatch'],
      ],
      [
        '拒否の記録',
        {
          screening: passed({
            outcome: 'rejected',
            screened_query: null,
            rejected_reasons: ['email_address'],
          }),
        },
        ['screening_not_passed', 'screening_query_mismatch'],
      ],
      [
        '古い規則の版',
        { screening: passed({ rules_version: 0 }) },
        ['screening_rules_version'],
      ],
      [
        'メールアドレスを含む検索語（記録も同じ語）',
        {
          query: '連絡 someone@example.com',
          screening: passed({ screened_query: '連絡 someone@example.com' }),
        },
        ['query_email_address'],
      ],
      [
        '改行を含む検索語（記録も同じ語）',
        {
          query: '名古屋\n天気',
          screening: passed({ screened_query: '名古屋\n天気' }),
        },
        ['query_line_break'],
      ],
    ];
    for (const [name, input, reasons] of cases)
      assert.deepEqual(
        await r.search(input),
        { kind: 'denied', reason: 'query_rejected', reasons },
        name,
      );
    for (const searchIndex of [0, 4, 1.5])
      assert.deepEqual(await r.search({ search_index: searchIndex }), {
        kind: 'denied',
        reason: 'query_rejected',
        reasons: ['search_index_invalid'],
      });
    assert.equal(r.seen.length, 0);
    assert.deepEqual(r.rows(), []);
  });
});

// ---- 二重に予約・送信しない ---------------------------------------------------------------------

test('二重にしない: 同じ番号の検索のやり直しは、予約を増やさず送り直さない（精算済み・usage 不明・送出意図だけの予約）', async (t) => {
  // 精算済みの検索のやり直し。
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, json({ type: 'search' }));
    assert.equal((await r.search()).kind, 'zero_hits');
    assert.deepEqual(await r.search(), {
      kind: 'failed',
      failure_cause: 'network_error',
      http_status: null,
      budget: 'not_admitted',
    });
    assert.equal(r.seen.length, 1);
    assert.deepEqual(r.rows(), [settledRow()]);
    // 別の番号は別の予約で送る。
    assert.equal((await r.search({ search_index: 2 })).kind, 'zero_hits');
    assert.equal(r.seen.length, 2);
    assert.deepEqual(r.rows(), byRequestId([settledRow(1), settledRow(2)]));
  });
  // 時間切れ（usage 不明）の後のやり直し。予約は usage 不明のまま（解放しない）。
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, () => undefined);
    const arrived = r.nextRequest();
    const pending = r.search();
    await arrived;
    r.timers.fireAll();
    assert.equal((await pending).kind, 'failed');
    await r.gate.idle();
    const replay = await r.search();
    assert.deepEqual(replay, {
      kind: 'failed',
      failure_cause: 'network_error',
      http_status: null,
      budget: 'not_admitted',
    });
    assert.equal(r.seen.length, 1);
    assert.deepEqual(r.rows(), [unknownRow()]);
  });
  // 送出意図を記録した直後に落ちた（受け付けて送出意図まで済んだ予約が残っている）。送らず、usage 不明にする。
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, json({ type: 'search' }));
    const admitted = await r.gate.admit({
      request_id: webSearchRequestId(QUERY_ID, 1),
      origin: 'owner_request',
      service: 'search',
      profile_id: 'web-search.brave',
      profile_revision: '1',
      price_key: 'brave.web-search',
      quantities: { search_requests: '1' },
      timeout_ms: 15_000,
    });
    assert.equal(admitted.ok, true);
    if (!admitted.ok) return;
    assert.deepEqual(await r.gate.dispatch(admitted.ticket), { ok: true });
    const report = await r.search();
    assert.deepEqual(report, {
      kind: 'failed',
      failure_cause: 'network_error',
      http_status: null,
      budget: 'usage_unknown',
    });
    assert.equal(r.seen.length, 0);
    assert.deepEqual(r.rows(), [unknownRow()]);
  });
  // 受け付けただけで送出意図の無い予約が残っていた（送っていない）。同じ予約を使って 1 回だけ送る。
  await withBudgetStore(async (h) => {
    const r = await rig(t, h, json({ type: 'search' }));
    const admitted = await r.gate.admit({
      request_id: webSearchRequestId(QUERY_ID, 1),
      origin: 'owner_request',
      service: 'search',
      profile_id: 'web-search.brave',
      profile_revision: '1',
      price_key: 'brave.web-search',
      quantities: { search_requests: '1' },
      timeout_ms: 15_000,
    });
    assert.equal(admitted.ok, true);
    assert.equal((await r.search()).kind, 'zero_hits');
    assert.equal(r.seen.length, 1);
    assert.deepEqual(r.rows(), [settledRow()]);
  });
});

test('予算の要求の ID: query_id と番号から決まる UUID v4 の形で、番号・query_id が違えば別になる', () => {
  const id = webSearchRequestId(QUERY_ID, 1);
  assert.match(
    id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
  );
  assert.equal(webSearchRequestId(QUERY_ID, 1), id);
  assert.notEqual(webSearchRequestId(QUERY_ID, 2), id);
  assert.notEqual(
    webSearchRequestId('00000000-0000-4000-8000-00000000b032', 1),
    id,
  );
});

// ---- 実行器の検索の口 ---------------------------------------------------------------------------

test('検索の口: 報告を実行器の結果へ写す。ヒットは参照（URL）だけで、例外は network_error', async () => {
  const input = {
    query_id: QUERY_ID,
    query: QUERY,
    search_index: 1,
    screening: passed(),
  };
  const portOf = (report: WebSearchReport | Error) =>
    createResearchSearchPort({
      searcher: {
        search: () =>
          report instanceof Error
            ? Promise.reject(report)
            : Promise.resolve(report),
      },
    });
  const response: WebSearchResponse = {
    schema: 'buddy.web-search-result.v1',
    provider: 'brave',
    search_index: 1,
    query: QUERY,
    searched_at: '2030-10-15T00:00:00.000Z',
    hits: [
      {
        title: '題',
        url: 'https://weather.example.com/',
        snippet: '抜粋',
        page_age: null,
      },
    ],
    retention: 'transient_only',
    model_use: 'grounding_only',
  };
  const cases: readonly [WebSearchReport | Error, ResearchSearchOutcome][] = [
    [
      { kind: 'hits', response, budget: 'settled' },
      { kind: 'hits', hits: [{ ref: 'https://weather.example.com/' }] },
    ],
    [
      {
        kind: 'zero_hits',
        response: { ...response, hits: [] },
        budget: 'settled',
      },
      { kind: 'zero_hits' },
    ],
    [
      {
        kind: 'failed',
        failure_cause: 'rate_limited',
        http_status: 429,
        budget: 'settled',
      },
      { kind: 'failed', failure_cause: 'rate_limited' },
    ],
    [
      { kind: 'denied', reason: 'budget_denied', reasons: ['r_limit:search'] },
      { kind: 'denied', reason: 'budget_denied' },
    ],
    [
      { kind: 'denied', reason: 'query_rejected', reasons: ['x'] },
      { kind: 'denied', reason: 'query_rejected' },
    ],
    [
      new Error('synthetic'),
      { kind: 'failed', failure_cause: 'network_error' },
    ],
  ];
  for (const [report, expected] of cases)
    assert.deepEqual(await portOf(report).search(input), expected);
});
