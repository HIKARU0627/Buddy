// 公開 Web 調査の要約の口（ADR 0214）を、調査の実行器・中枢の起動・発言の経路と組み合わせた試験。Core は同じプロセスの
// startCore（HTTPS は 127.0.0.1、鍵は模擬）。外部（Gemini・Brave・公開ページ）は 127.0.0.1 の模擬の HTTPS サーバー（模擬の
// TLS の鍵）だけで、実 API・実サイトへは接続しない。予算は合成の設定（通貨 XTS、入力・出力とも 1 token 1 単位、検索 1 回
// 2 単位・安全係数 1.5）。鍵・検索語・本文は合成の値で、ホスト名は予約名。期待値は手で書いた。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Agent, createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import test from 'node:test';
import type { TurnResponse } from '@buddy/contracts';
import { createMockTlsKeyStore } from '@buddy/platform';
import { openWriteConnection, storagePlatform } from '@buddy/storage';
import type { HttpResult } from '@buddy/ai';
import { onCleanup, tempDir } from './api-test-support.js';
import { API_ROUTES } from './api-routes.js';
import { createTurnRoutes } from './api-turns.js';
import type { TurnRouteStore } from './api-turns.js';
import { BUDGET_CONFIG_FILE } from './budget-config.js';
import type { RunResult } from './budget-gate.js';
import { OCT_15, syntheticConfig } from './budget-test-support.js';
import { DATA_KEY_MATERIAL, startEventCore } from './event-test-support.js';
import type { EventCore } from './event-test-support.js';
import { createModelHttpsTransport } from './model-https.js';
import { DB_FILE } from './paths.js';
import { PreviewRegistry } from './previews.js';
import { createResearchExecutor } from './research-executor.js';
import type {
  ResearchFetchOutcome,
  ResearchSearchOutcome,
} from './research-executor.js';
import {
  createResearchSummarizePort,
  createResearchSummarizer,
  researchSummarizeSetup,
  researchSummaryProfile,
} from './research-summary.js';
import { loadOrCreateTlsIdentity } from './tls-identity.js';
import { TEST_TURN_POLICY, createMockInterpreter } from './turn-ports.js';
import type { ProviderReader } from './turn-ports.js';
import { A, SCOPE_A } from './voice-rig-test-support.js';
import { createWebPageFetcher } from './web-page-fetch.js';
import { createWebSearchTransport } from './web-search.js';

type Json = Record<string, unknown>;

const KEY = ['synthetic', 'summary', 'credential', '0003'].join('-');
const SEARCH_KEY = ['synthetic', 'search', 'credential', '0004'].join('-');
const QUERY = '名古屋 明日の天気';
const MODEL_PATH = '/v1beta/models/gemini-3.8-flash:generateContent';
const PUBLIC_V4 = '100.128.0.10';

const REPLY = {
  summary: '名古屋の明日は晴れで、午後から雲が増える見込みです [1][2]。',
  sources: [
    { source: 1, summary: '明日は晴れ。' },
    { source: 2, summary: '午後から雲が増える。' },
  ],
};

const envelope = (text: string): string =>
  JSON.stringify({
    candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }],
    usageMetadata: {
      promptTokenCount: 3000,
      candidatesTokenCount: 200,
      thoughtsTokenCount: 100,
    },
    responseId: 'synthetic-research-2',
  });

// 予算の設定（Gemini と Brave の単価の系列。枠を大きくする）。
function config(options: { readonly geminiVerified?: boolean } = {}): Json {
  return syntheticConfig((value) => {
    const budget = value['budget'] as Json;
    for (const pool of budget['pools'] as Json[])
      if (pool['pool_id'] === 'total' || pool['pool_id'] === 'llm')
        pool['limit'] = { currency: 'XTS', amount: '1000000' };
    budget['verified_price_versions'] = [
      ...(budget['verified_price_versions'] as string[]),
      ...(options.geminiVerified === false ? [] : ['xts.gemini.v1']),
      'xts.search.v1',
    ];
    const rate = (
      category: string,
      unitPrice: string,
      minimum: string,
      max: string | null,
    ) => ({
      category,
      unit_price: unitPrice,
      per_quantity: '1',
      minimum_quantity: minimum,
      max_quantity_per_request: max,
    });
    (value['price_versions'] as Json[]).push(
      {
        price_version: 'xts.gemini.v1',
        price_key: 'gemini.gemini-3.8-flash',
        currency: 'XTS',
        effective_from: '2030-01-01T00:00:00.000Z',
        effective_to: null,
        rates: [
          rate('input_tokens', '1', '0', null),
          rate('output_tokens', '1', '0', '8192'),
        ],
        conversion: {
          conversion_version: 'xts.same.v1',
          to_currency: 'XTS',
          rate: '1',
          safety_factor: '1',
        },
      },
      {
        price_version: 'xts.search.v1',
        price_key: 'brave.web-search',
        currency: 'XTS',
        effective_from: '2030-01-01T00:00:00.000Z',
        effective_to: null,
        rates: [rate('search_requests', '2', '1', '1')],
        conversion: {
          conversion_version: 'xts.search.v1',
          to_currency: 'XTS',
          rate: '1',
          safety_factor: '1.5',
        },
      },
    );
  });
}

interface Seen {
  readonly path: string;
  readonly host: string;
  readonly headers: IncomingMessage['headers'];
  readonly body: string;
}

type Handler = (seen: Seen, response: ServerResponse) => void;

interface Server {
  readonly seen: Seen[];
  readonly port: number;
  readonly cert: string;
  readonly agent: Agent;
  readonly endpoint: string;
  nextRequest(): Promise<void>;
}

async function startServer(
  t: test.TestContext,
  handler: Handler,
): Promise<Server> {
  const identity = await loadOrCreateTlsIdentity({
    dataDir: await tempDir(t, 'buddy-research-core-tls-'),
    tlsKeyStore: createMockTlsKeyStore(),
    now: new Date(),
  });
  const cert = identity.certificatePem;
  const seen: Seen[] = [];
  const waiters: (() => void)[] = [];
  const server = createServer(
    { key: identity.privateKey.toPkcs8Pem(), cert },
    (request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const entry: Seen = {
          path: request.url ?? '',
          host: request.headers.host ?? '',
          headers: request.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        };
        seen.push(entry);
        for (const wake of waiters.splice(0)) wake();
        handler(entry, response);
      });
    },
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onCleanup(t, async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const port = (server.address() as AddressInfo).port;
  const agent = new Agent({ ca: cert, checkServerIdentity: () => undefined });
  onCleanup(t, () => agent.destroy());
  return {
    seen,
    port,
    cert,
    agent,
    endpoint: `https://127.0.0.1:${String(port)}${MODEL_PATH}`,
    nextRequest: () => new Promise((resolve) => waiters.push(resolve)),
  };
}

async function coreWith(
  t: test.TestContext,
  budgetConfig: Json,
  options: Parameters<typeof startEventCore>[1] = {},
): Promise<{ core: EventCore; logs: string[] }> {
  const dataDir = join(await tempDir(t, 'buddy-research-core-'), 'data');
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  await writeFile(
    join(dataDir, BUDGET_CONFIG_FILE),
    JSON.stringify(budgetConfig),
    { mode: 0o600 },
  );
  const logs: string[] = [];
  const core = await startEventCore(t, {
    dataDir,
    budget: { tickIntervalMs: 0, now: () => OCT_15 },
    log: (line) => logs.push(line),
    ...options,
  });
  return { core, logs };
}

function sqlOf(core: EventCore) {
  return <T>(body: (db: ReturnType<typeof openWriteConnection>) => T): T => {
    const db = openWriteConnection(join(core.dataDir, DB_FILE), {
      platform: storagePlatform(),
    });
    try {
      return body(db);
    } finally {
      db.close();
    }
  };
}

// 依頼（workflows）と、その依頼を作った発言を用意する（受付→記録の順。ADR 0135）。
function seed(core: EventCore, workflowId: string, withSession = true): void {
  sqlOf(core)((db) => {
    if (withSession)
      db.exec(
        "INSERT INTO sessions VALUES ('s-1', 'normal', NULL, 1, NULL, 1000, NULL)",
      );
    db.exec(
      `INSERT INTO workflows VALUES ('${workflowId}', 's-1', 1, 'executing', 1000)`,
    );
    db.exec(
      `INSERT INTO turns VALUES ('turn-${workflowId}', 's-1', 'user', 'text', NULL, 1000, 9999999999)`,
    );
    db.exec(
      `INSERT INTO input_snapshots (input_id, request_revision, workflow_id, turn_id, origin, state, seal_reason, input_evidence, policy_version, permission_revision, forgetting_generation, audio_epoch)
       VALUES ('in-${workflowId}', 1, '${workflowId}', 'turn-${workflowId}', 'typed', 'sealed', 'submitted_text', 'submitted_text', 1, 0, 0, NULL)`,
    );
  });
}

function reservations(core: EventCore) {
  return sqlOf(core)(
    (db) =>
      db
        .prepare(
          'SELECT pool_id, status, CAST(max_liability AS TEXT) AS max_liability, CAST(actual_gross AS TEXT) AS actual_gross FROM budget_reservations ORDER BY pool_id',
        )
        .all() as {
        pool_id: string;
        status: string;
        max_liability: string;
        actual_gross: string | null;
      }[],
  );
}

const read = (
  sourceId: string,
  text: string,
  fetchedAt: string,
  title: string,
): ResearchFetchOutcome => ({
  outcome: 'read',
  source_id: sourceId,
  http_status: 200,
  redirects: 0,
  bytes: Buffer.byteLength(text),
  elapsed_ms: 120,
  page_title: title,
  text,
  fetched_at: fetchedAt,
});

const userContentOf = (seen: Seen): Json => {
  const body = JSON.parse(seen.body) as Json;
  const parts = ((body['contents'] as Json[])[0] as Json)['parts'] as Json[];
  return JSON.parse((parts[0] as Json)['text'] as string) as Json;
};

// ---- 実行器との組み合わせ -----------------------------------------------------------------------

test('ロック: 同じ調査を同時に 2 回動かしても要約は 1 回だけ送る。掃除の途中（貸し出しが取れない）は送らない。ページは保存の順で渡す', async (t) => {
  const server = await startServer(t, (_seen, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(envelope(JSON.stringify(REPLY)));
  });
  const { core } = await coreWith(t, config());
  const summarize = researchSummarizeSetup({
    apiKey: KEY,
    budget: core.handle.budget,
    transport: createModelHttpsTransport({ agent: server.agent }),
    endpoint: server.endpoint,
  });
  assert.notEqual(summarize, null);
  if (summarize === null) return;
  // 取得の順と取得の時刻を逆にする（後に読んだページの時刻が早い）。保存の順は時刻の順。
  const fetched: ResearchFetchOutcome[] = [
    read(
      'src-later',
      '後の時刻のページの本文。',
      '2030-10-15T00:00:02.000Z',
      '後',
    ),
    read(
      'src-earlier',
      '先の時刻のページの本文。',
      '2030-10-15T00:00:01.000Z',
      '先',
    ),
  ];
  let searches = 0;
  const executor = createResearchExecutor({
    store: core.handle.store,
    search: {
      search: (): Promise<ResearchSearchOutcome> => {
        searches += 1;
        return Promise.resolve({
          kind: 'hits',
          hits: [{ ref: 'hit-1' }, { ref: 'hit-2' }],
        });
      },
    },
    fetch: {
      fetch: () => {
        const next = fetched.shift();
        if (next === undefined) throw new Error('fetch の台本が尽きました');
        return Promise.resolve(next);
      },
    },
    summarize,
    sleep: () => Promise.resolve(),
  });
  const workflowId = '11111111-2222-4333-8444-000000000001';
  seed(core, workflowId);
  await executor.acceptor.acceptResearch({
    workflow_id: workflowId,
    intent: 'research',
    query: QUERY,
    session_id: 's-1',
    dedupe_key: 'dk-lock-1',
  });
  // 受付の kick と、同時の 2 回の実行は同じ実行にまとまる。
  const [first, second] = await Promise.all([
    executor.runOnce(workflowId),
    executor.runOnce(workflowId),
  ]);
  await executor.drain();
  assert.deepEqual(first, { status: 'completed', workflow_id: workflowId });
  assert.deepEqual(second, { status: 'completed', workflow_id: workflowId });
  assert.equal(searches, 1);
  assert.equal(server.seen.length, 1);
  // 要約の口へは保存の順（時刻の早い「先」が 1 番）で渡し、出典の番号はその順で出典の ID に写る。
  assert.deepEqual(
    (userContentOf(server.seen[0] as Seen)['pages'] as Json[]).map(
      (page) => page['title'],
    ),
    ['先', '後'],
  );
  const record = await core.handle.store.research({
    kind: 'research.get',
    workflow_id: workflowId,
  });
  assert.ok(record.ok && record.value !== null);
  if (!record.ok || record.value === null) return;
  assert.equal(record.value.status.result?.summary, REPLY.summary);
  assert.deepEqual(
    record.value.sources.map((source) => [source.source_id, source.summary]),
    [
      ['src-earlier', '明日は晴れ。'],
      ['src-later', '午後から雲が増える。'],
    ],
  );
  // 予約は要約の 1 件だけで、実費で精算した（M = 81,920 + 8,192、実費 = 3,300）。
  assert.deepEqual(reservations(core), [
    {
      pool_id: 'llm',
      status: 'settled',
      max_liability: '90112',
      actual_gross: '3300',
    },
  ]);

  // 掃除の途中（貸し出しが取れない）は、検索も要約も送らない。
  const gated = createResearchExecutor({
    store: core.handle.store,
    search: {
      search: () => {
        searches += 1;
        return Promise.resolve({ kind: 'zero_hits' });
      },
    },
    fetch: { fetch: () => Promise.reject(new Error('呼ばれない')) },
    summarize,
    sleep: () => Promise.resolve(),
    retention: {
      ready: () => Promise.resolve(),
      gate: () => ({ search: true, cloud_send: true, auto_use: true }),
      lease: () => null,
    },
  });
  const second2 = '11111111-2222-4333-8444-000000000002';
  seed(core, second2, false);
  await gated.acceptor.acceptResearch({
    workflow_id: second2,
    intent: 'research',
    query: QUERY,
    session_id: 's-1',
    dedupe_key: 'dk-lock-2',
  });
  assert.deepEqual(await gated.runOnce(second2), {
    status: 'unavailable',
    reason: 'retention_gate_closed',
  });
  await gated.drain();
  assert.equal(searches, 1);
  assert.equal(server.seen.length, 1);
});

test('世代の変化: 要約を待つ間に調査が取り消されたら、届いた要約を保存せず知らせない。送った分は精算し、解放しない', async (t) => {
  const held: { response: ServerResponse | null } = { response: null };
  const server = await startServer(t, (_seen, response) => {
    held.response = response;
  });
  const { core } = await coreWith(t, config());
  const summarize = researchSummarizeSetup({
    apiKey: KEY,
    budget: core.handle.budget,
    transport: createModelHttpsTransport({ agent: server.agent }),
    endpoint: server.endpoint,
  });
  assert.notEqual(summarize, null);
  if (summarize === null) return;
  const notified: string[] = [];
  const executor = createResearchExecutor({
    store: core.handle.store,
    search: {
      search: () => Promise.resolve({ kind: 'hits', hits: [{ ref: 'hit-1' }] }),
    },
    fetch: {
      fetch: () =>
        Promise.resolve(
          read(
            'src-1',
            '名古屋は明日晴れます。',
            '2030-10-15T00:00:01.000Z',
            '題',
          ),
        ),
    },
    summarize,
    sleep: () => Promise.resolve(),
    notify: (record) => {
      notified.push(record.workflow_id);
      return Promise.resolve();
    },
  });
  const workflowId = '11111111-2222-4333-8444-000000000003';
  seed(core, workflowId);
  const arrived = server.nextRequest();
  await executor.acceptor.acceptResearch({
    workflow_id: workflowId,
    intent: 'research',
    query: QUERY,
    session_id: 's-1',
    dedupe_key: 'dk-generation',
  });
  const running = executor.runOnce(workflowId);
  await arrived;
  // 要約の応答を待つ間に、調査を取り消す（状態の版が進む）。
  const current = await core.handle.store.research({
    kind: 'research.get',
    workflow_id: workflowId,
  });
  assert.ok(current.ok && current.value !== null);
  if (!current.ok || current.value === null) return;
  assert.equal(current.value.status.state, 'summarizing');
  const canceled = await core.handle.store.research({
    kind: 'research.advance',
    workflow_id: workflowId,
    expected_state_revision: current.value.status.state_revision,
    to_state: 'canceled',
    stop_reason: 'superseded',
    result_summary: null,
    now: new Date().toISOString(),
  });
  assert.equal(canceled.ok, true);
  held.response?.writeHead(200, { 'content-type': 'application/json' });
  held.response?.end(
    envelope(
      JSON.stringify({
        ...REPLY,
        sources: [{ source: 1, summary: '明日は晴れ。' }],
        summary: '晴れ [1]',
      }),
    ),
  );
  assert.deepEqual(await running, {
    status: 'unavailable',
    reason: 'progress_rejected',
  });
  await executor.drain();
  const after = await core.handle.store.research({
    kind: 'research.get',
    workflow_id: workflowId,
  });
  assert.ok(after.ok && after.value !== null);
  if (!after.ok || after.value === null) return;
  assert.equal(after.value.status.state, 'canceled');
  assert.equal(after.value.pending_summary, null);
  assert.deepEqual(
    after.value.sources.map((source) => source.summary),
    [null],
  );
  assert.deepEqual(notified, []);
  assert.equal(server.seen.length, 1);
  assert.deepEqual(reservations(core), [
    {
      pool_id: 'llm',
      status: 'settled',
      max_liability: '90112',
      actual_gross: '3300',
    },
  ]);
});

// ---- 記録しない会話 -----------------------------------------------------------------------------

const PRIVATE_UNSUPPORTED =
  '記録しない会話では、この依頼はまだ受け付けられません。記録しない会話を終えてから、もう一度お願いします。';
const PRIVATE_SEGMENT = '00000000-0000-4000-8000-00000000c701';

test('記録しない会話: 調査の依頼は受け付けず、要約の口（予算の門・送信）にも保存にも何も届かない。古い世代の由来は 409', async () => {
  const calls: string[] = [];
  const store = new Proxy(
    {},
    {
      get: (_target, property) => () => {
        calls.push(`store.${String(property)}`);
        throw new Error('store_touched');
      },
    },
  );
  const provider: ProviderReader = {
    connection: () => Promise.reject(new Error('provider_touched')),
    readPermission: () => Promise.reject(new Error('provider_touched')),
    readTarget: () => Promise.reject(new Error('provider_touched')),
    listEvents: () => Promise.reject(new Error('provider_touched')),
  };
  const summarize = createResearchSummarizePort({
    summarizer: createResearchSummarizer({
      apiKey: KEY,
      profile: researchSummaryProfile({ price_version: 'xts.gemini.v1' }),
      budget: {
        run: (): Promise<RunResult> => {
          calls.push('budget.run');
          return Promise.reject(new Error('budget_touched'));
        },
        modelUsageAmount: () => {
          calls.push('budget.amount');
          return { ok: false, reasons: ['unused'] };
        },
      },
      transport: {
        send: (): Promise<HttpResult> => {
          calls.push('transport.send');
          return Promise.resolve({ kind: 'unavailable' });
        },
      },
    }),
  });
  const executor = createResearchExecutor({
    store: store as Parameters<typeof createResearchExecutor>[0]['store'],
    search: {
      search: () => {
        calls.push('search');
        return Promise.resolve({ kind: 'zero_hits' });
      },
    },
    fetch: {
      fetch: () => {
        calls.push('fetch');
        return Promise.reject(new Error('fetch_touched'));
      },
    },
    summarize,
    sleep: () => Promise.resolve(),
  });
  const routes = createTurnRoutes({
    store: store as TurnRouteStore,
    keyStore: {
      loadDataKey: () =>
        Promise.resolve({ ok: true as const, dataKey: DATA_KEY_MATERIAL }),
    },
    interpreter: createMockInterpreter(),
    provider,
    candidates: { mailCandidates: () => Promise.resolve([]) },
    policy: TEST_TURN_POLICY,
    previews: new PreviewRegistry(),
    storage: {
      mode: 'private',
      origin: () => ({ segment_id: PRIVATE_SEGMENT, segment_generation: '2' }),
    },
    utcOffset: '+09:00',
    now: () => OCT_15,
    backgroundJobs: {
      acceptResearch: (job) => {
        calls.push('acceptResearch');
        return executor.acceptor.acceptResearch(job);
      },
    },
  });
  const route = API_ROUTES.find((entry) => entry.operationId === 'postTurn');
  assert(route !== undefined);
  const turn = (generation: string) =>
    routes.handlers['postTurn']?.({
      route,
      device: A,
      body: {
        request_id: randomUUID(),
        command_scope_id: SCOPE_A,
        text: '名古屋の明日の天気について調べて',
        input_kind: 'text',
        origin: { segment_id: PRIVATE_SEGMENT, segment_generation: generation },
      },
      params: { session_id: PRIVATE_SEGMENT },
      remoteAddress: '127.0.0.1',
      query: {},
      declaredLockState: 'unlocked',
    });
  const response = await turn('2');
  assert.equal(response?.status, 200, JSON.stringify(response?.body));
  const body = response?.body as TurnResponse;
  assert.equal(body.reply_text, PRIVATE_UNSUPPORTED);
  assert.equal(body.workflow_id, null);
  // 区切りの世代が古い由来は 409 で、やはり何も呼ばない。
  assert.equal((await turn('1'))?.status, 409);
  await executor.drain();
  assert.deepEqual(calls, []);
});

// ---- 中枢の起動の配線 ---------------------------------------------------------------------------

test('製品配線: 検索・要約の鍵と確認済みの単価の版がそろえば、検索→取得→要約→完了の気づきまで進む。要約へは URL を送らない', async (t) => {
  const pages: Readonly<Record<string, string>> = {
    '/a': '<html><head><title>合成のページA</title></head><body><main><p>名古屋の明日は晴れの見込みです。</p></main></body></html>',
    '/b': '<html><head><title>合成のページB</title></head><body><main><p>名古屋は明日、午後から雲が増えます。</p></main></body></html>',
  };
  const server = await startServer(t, (seen, response) => {
    if (seen.path.startsWith('/res/v1/web/search')) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          type: 'search',
          web: {
            results: [
              { url: 'https://page.example.com/a', title: 'A' },
              { url: 'https://page.example.com/b', title: 'B' },
            ],
          },
        }),
      );
      return;
    }
    if (seen.path === MODEL_PATH) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(envelope(JSON.stringify(REPLY)));
      return;
    }
    const html = pages[seen.path];
    if (html !== undefined) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(html);
      return;
    }
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('not found');
  });
  const tls = { ca: server.cert, checkServerIdentity: () => undefined };
  const { core, logs } = await coreWith(t, config(), {
    research: {
      provider: {
        searchApiKey: SEARCH_KEY,
        modelApiKey: KEY,
        searchTransport: createWebSearchTransport({
          connectTo: () => ({ host: '127.0.0.1', port: server.port }),
          tls,
        }),
        fetcher: createWebPageFetcher({
          lookup: () => Promise.resolve([{ address: PUBLIC_V4, family: 4 }]),
          connectTo: () => ({ host: '127.0.0.1', port: server.port }),
          tls,
        }),
        modelTransport: createModelHttpsTransport({ agent: server.agent }),
        modelEndpoint: server.endpoint,
      },
    },
  });
  const executor = core.handle.researchExecutor;
  assert.notEqual(executor, null);
  if (executor === null) return;
  const workflowId = '11111111-2222-4333-8444-000000000004';
  seed(core, workflowId);
  assert.deepEqual(
    await executor.acceptor.acceptResearch({
      workflow_id: workflowId,
      intent: 'research',
      query: QUERY,
      session_id: 's-1',
      dedupe_key: 'dk-wiring',
    }),
    { kind: 'accepted', workflow_id: workflowId },
  );
  assert.deepEqual(await executor.runOnce(workflowId), {
    status: 'completed',
    workflow_id: workflowId,
  });
  await executor.drain();
  const record = await core.handle.store.research({
    kind: 'research.get',
    workflow_id: workflowId,
  });
  assert.ok(record.ok && record.value !== null);
  if (!record.ok || record.value === null) return;
  assert.equal(record.value.status.result?.summary, REPLY.summary);
  assert.notEqual(record.value.notified_at, null);
  // 出典は保存の順（読んだ順）。番号 1 が A、2 が B。URL は保存しない。
  assert.deepEqual(
    record.value.sources.map((source) => [
      source.page_title,
      source.summary,
      source.url,
    ]),
    [
      ['合成のページA', '明日は晴れ。', null],
      ['合成のページB', '午後から雲が増える。', null],
    ],
  );
  const byPath = (prefix: string) =>
    server.seen.filter((seen) => seen.path.startsWith(prefix));
  assert.equal(byPath('/res/v1/web/search').length, 1);
  assert.equal(byPath('/a').length + byPath('/b').length, 2);
  const model = byPath(MODEL_PATH);
  assert.equal(model.length, 1);
  const sent = model[0] as Seen;
  assert.equal(sent.headers['x-goog-api-key'], KEY);
  // 要約の要求には URL・検索の鍵を入れない。本文と題は渡す。
  assert.ok(!sent.body.includes('page.example.com'));
  assert.ok(!sent.body.includes(SEARCH_KEY));
  assert.deepEqual(
    (userContentOf(sent)['pages'] as Json[]).map((page) => page['title']),
    ['合成のページA', '合成のページB'],
  );
  // 検索の 1 回（M = 3・実費 2）と要約の 1 回（M = 90,112・実費 3,300）を精算した。
  assert.deepEqual(reservations(core), [
    {
      pool_id: 'llm',
      status: 'settled',
      max_liability: '90112',
      actual_gross: '3300',
    },
    {
      pool_id: 'search',
      status: 'settled',
      max_liability: '3',
      actual_gross: '2',
    },
  ]);
  // 完了の気づきが 1 件。
  assert.equal(
    sqlOf(core)(
      (db) =>
        (
          db
            .prepare(
              "SELECT COUNT(*) AS n FROM notification_candidates WHERE kind = 'research_done'",
            )
            .get() as { n: number }
        ).n,
    ),
    1,
  );
  for (const line of logs) {
    assert.ok(!line.includes(KEY), line);
    assert.ok(!line.includes(SEARCH_KEY), line);
    assert.ok(!line.includes(QUERY), line);
  }
});

test('製品配線: 要約の鍵が無い・要約の単価の版が確認済みでない・鍵がどちらも無いときは調査を開かない（researchExecutor は null）', async (t) => {
  const noModelKey = await coreWith(t, config(), {
    research: { provider: { searchApiKey: SEARCH_KEY, modelApiKey: null } },
  });
  assert.equal(noModelKey.core.handle.researchExecutor, null);
  assert.ok(
    noModelKey.logs.includes(
      '公開 Web 調査を開きませんでした（summary_api_key_missing）。',
    ),
  );
  await noModelKey.core.handle.stop('restart');

  const unverified = await coreWith(t, config({ geminiVerified: false }), {
    research: { provider: { searchApiKey: SEARCH_KEY, modelApiKey: KEY } },
  });
  assert.equal(unverified.core.handle.researchExecutor, null);
  assert.ok(
    unverified.logs.includes(
      '公開 Web 調査の要約を使えなくしました（summary_price_version_unavailable）。',
    ),
  );
  assert.ok(
    unverified.logs.includes(
      '公開 Web 調査を開きませんでした（research_ports_incomplete）。',
    ),
  );
  await unverified.core.handle.stop('restart');

  const none = await coreWith(t, config(), {
    research: { provider: { searchApiKey: null, modelApiKey: null } },
  });
  assert.equal(none.core.handle.researchExecutor, null);
  assert.ok(!none.logs.some((line) => line.includes('公開 Web 調査')));
  for (const line of [...noModelKey.logs, ...unverified.logs]) {
    assert.ok(!line.includes(KEY), line);
    assert.ok(!line.includes(SEARCH_KEY), line);
  }
});
