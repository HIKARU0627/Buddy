// B12 の統合の共通部品（B12-06、Issue #27）。模擬の Web（検索・公開ページ・要約のモデルを 1 つの 127.0.0.1 の HTTPS の
// サーバーで受ける）・合成の時計・予算の設定・Core の組み立て・観測・合成の目印の探し方・順序の並べ替えを持つ。
//
// - 外部（Brave・公開ページ・Gemini）は 127.0.0.1 の模擬の HTTPS サーバー（模擬の TLS の鍵）だけ。実 API・実サイトへは
//   接続しない。ページの名前解決は表（lookup）で答え、接続は調べたアドレスの代わりに模擬のサーバーへ張る（connectTo）。
//   connectTo に渡ったアドレスを記録し、ローカル・プライベートのアドレスへ接続しようとしなかったことを確かめる。
// - 模擬の受信の記録は Core の再起動・子プロセスの強制終了と一緒に消さない（サーバーは試験のプロセスに置く）。
// - 鍵・検索語・本文・目印はすべて合成の値。ホスト名は予約名（example.com・example.net の下）、公開アドレスの代わりは
//   既存の試験と同じ 100.128.0.0/16 の値（実際には接続しない）。
// - 目印（marker）は英小文字の乱数で作り、検索語の検査（10 桁以上の数字・32 文字以上の英数字の連なり）に当たらない。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { Agent, createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  createMockKeyStore,
  createMockTlsKeyStore,
} from '../../packages/platform/dist/index.js';
import {
  openWriteConnection,
  storagePlatform,
} from '../../packages/storage/dist/index.js';
import { loadOrCreateTlsIdentity } from '../../apps/core/dist/tls-identity.js';
import { createModelHttpsTransport } from '../../apps/core/dist/model-https.js';
import { createWebSearchTransport } from '../../apps/core/dist/web-search.js';
import { createWebPageFetcher } from '../../apps/core/dist/web-page-fetch.js';
import { BUDGET_CONFIG_FILE } from '../../apps/core/dist/budget-config.js';
import { DB_FILE } from '../../apps/core/dist/paths.js';
import { seedMigratedCoreDatabase } from '../../apps/core/dist/api-test-support.js';

export const specification = JSON.parse(
  readFileSync(new URL('./b12-expectations.json', import.meta.url), 'utf8'),
);

// 合成の鍵（形だけ。値に意味はない）。検索と要約で別の値にし、どちらも外へ出ないことを確かめる。
export const SEARCH_KEY = ['b12', 'synthetic', 'search', 'credential'].join(
  '-',
);
export const MODEL_KEY = ['b12', 'synthetic', 'summary', 'credential'].join(
  '-',
);
// 合成のデータ鍵（値に意味はない）。
export const DATA_KEY_B64 = Buffer.alloc(32, 0x5b).toString('base64');
// 要約の endpoint のパス（Gemini の generateContent の形。模擬のサーバーが受ける）。
export const MODEL_PATH = '/v1beta/models/gemini-3.8-flash:generateContent';
export const SEARCH_HOST = 'api.search.brave.com';
// 公開アドレスの代わり（接続はしない。connectTo が模擬のサーバーへ向ける）。
export const PUBLIC_ADDRESS = '100.128.0.10';
// 合成の時計の起点（2030-10-15T00:00:00Z。予算の単価の版の有効期間の中）。
export const CLOCK_BASE = Date.parse('2030-10-15T00:00:00.000Z');

// 順序だけを固定する PRNG（b07-support.mjs と同じ線形合同法。他の工程の実行器を読み込まないよう写した）。
export function shuffled(values, seed) {
  let state = seed >>> 0;
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// 英小文字だけの乱数（目印・ホスト名に使う）。
export function letters(count) {
  const bytes = randomBytes(count);
  return [...bytes]
    .map((byte) => String.fromCharCode(97 + (byte % 26)))
    .join('');
}

// 合成の目印。試験の回ごとに違う値にする（前の回の残りを今回の観測と取り違えない）。
export function marker(label) {
  return `b12synth${label}${letters(10)}`;
}

// 時計。予算の門は合成の時刻（起点からの実時間の経過を足す。単価の版の有効期間の中）、Core（発言・調査・取得の時刻・
// TLS の証明書）は実時刻を使う（中枢の証明書を実時刻の端末が検証するため。research-summary-core.test.ts と同じ分け方）。
// どちらも同じプロセスの中では呼ぶたびに必ず進める（同じ時刻を返さないので、出典の取得の時刻の順が決まる）。
// 子プロセスにも同じ epoch を渡すので、再起動の後の時刻は前の Core の時刻より後になる。
// core は Date を、budget はミリ秒の数を返す（startCore の now と budget.now の型）。
// 保持の期限のケース（ADR 0216）は、試験が進める差（advance）を Core の時刻と単調な時計（掃除の job の復帰の検知）の
// 両方に足す（b11-support.mjs と同じ考え。時刻を進めたことを眠っていた間の飛びに見せない）。予算の門の時計には足さない
// （予算月を動かさない）。差を進めないケースは従来と同じ時刻になる。
function increasing(source) {
  let last = 0;
  return () => {
    const value = Math.max(last + 1, source());
    last = value;
    return value;
  };
}
export function clocks(epoch) {
  let offset = 0;
  const core = increasing(() => Date.now() + offset);
  let lastMono = 0;
  return {
    advance(ms) {
      offset += ms;
    },
    core: () => new Date(core()),
    monotonic: () => {
      const value = Math.max(lastMono + 0.001, performance.now() + offset);
      lastMono = value;
      return value;
    },
    budget: increasing(() => CLOCK_BASE + (Date.now() - epoch)),
  };
}

// 予算の設定（合成の通貨 XTS）。単価は Gemini（入力・出力とも 1 token 1 単位）と Brave（1 回 2 単位・安全係数 1.5）。
// 要約の M = 81,920 + 8,192 = 90,112、検索の M = 2 × 1.5 = 3。limits で枠を縮める（予算の門が断るケース）。
export function budgetConfig(limits = {}) {
  const money = (amount) => ({ currency: 'XTS', amount });
  const rate = (category, unitPrice, minimum, max) => ({
    category,
    unit_price: unitPrice,
    per_quantity: '1',
    minimum_quantity: minimum,
    max_quantity_per_request: max,
  });
  const background = { llm: 'llm.background', search: 'search', voice: null };
  return {
    schema: 'buddy.budget-runtime.v1',
    time_zone: 'Asia/Tokyo',
    budget: {
      schema: 'buddy.budget-config.v1',
      currency: 'XTS',
      pools: [
        {
          pool_id: 'total',
          parent_pool_id: null,
          limit: money('1000000'),
          requires_approval: false,
        },
        {
          pool_id: 'llm',
          parent_pool_id: 'total',
          limit: money(limits.llm ?? '1000000'),
          requires_approval: false,
        },
        {
          pool_id: 'llm.background',
          parent_pool_id: 'llm',
          limit: money('50'),
          requires_approval: false,
        },
        {
          pool_id: 'search',
          parent_pool_id: 'total',
          limit: money(limits.search ?? '40'),
          requires_approval: false,
        },
        {
          pool_id: 'voice',
          parent_pool_id: null,
          limit: money('50'),
          requires_approval: false,
        },
        {
          pool_id: 'overage',
          parent_pool_id: null,
          limit: money('60'),
          requires_approval: true,
        },
      ],
      verified_price_versions: ['xts.gemini.v1', 'xts.search.v1'],
    },
    price_versions: [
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
    ],
    routing: {
      routes: {
        owner_request: { llm: 'llm', search: 'search', voice: 'voice' },
        autonomous_analysis: { ...background },
        auto_execution: { ...background },
        initial_import: { ...background },
        shadow_mode: { llm: 'llm.background', search: null, voice: null },
      },
      overage_pool_id: 'overage',
    },
  };
}

// --- 模擬の Web ---

let identityPromise = null;
// 模擬のサーバーの証明書と鍵（試験のプロセスで 1 つ。合成の TLS の鍵）。
function mockIdentity() {
  identityPromise ??= (async () => {
    const dir = await mkdtemp(join(tmpdir(), 'buddy-b12-tls-'));
    try {
      const identity = await loadOrCreateTlsIdentity({
        dataDir: dir,
        tlsKeyStore: createMockTlsKeyStore(),
        now: new Date(),
      });
      return {
        key: identity.privateKey.toPkcs8Pem(),
        cert: identity.certificatePem,
      };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  })();
  return identityPromise;
}

// 応答の台本の 1 件。{ status, headers, body } か { hold: true }（応答を保留し、試験が release/reset する）か
// { reset: true }（要求を受け取った後に接続を切る。応答の状態を返さない）。
export const json = (value, status = 200) => ({
  status,
  headers: { 'content-type': 'application/json' },
  body: typeof value === 'string' ? value : JSON.stringify(value),
});
export const html = (body, status = 200) => ({
  status,
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body,
});

// Brave の検索の応答の形（type・web.results の url・title・description）。
export const searchHits = (hits) =>
  json({
    type: 'search',
    web: {
      results: hits.map((hit) => ({
        url: hit.url,
        title: hit.title,
        description: hit.description,
      })),
    },
  });

// Gemini の応答の封筒（usage は入力 3,000・出力 200・思考 100 → 実費 3,300）。
export const modelReply = (text) =>
  json({
    candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }],
    usageMetadata: {
      promptTokenCount: 3000,
      candidatesTokenCount: 200,
      thoughtsTokenCount: 100,
    },
    responseId: 'b12-synthetic-response',
  });

// script: { search(receipt), page(receipt), model(receipt) } がそれぞれ応答の台本を返す。
// hosts: { ホスト名: [アドレス…] }（ページの名前解決の表）。
export async function startWeb(script, hosts) {
  const identity = await mockIdentity();
  const receipts = [];
  const held = [];
  const waiters = [];
  const sockets = new Set();
  const wake = () => {
    for (const waiter of [...waiters])
      if (waiter.predicate()) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve();
      }
  };
  const respond = (response, spec) => {
    if (spec.reset === true) {
      response.socket?.destroy();
      return;
    }
    if (spec.hold === true) {
      held.push(response);
      return;
    }
    response.writeHead(spec.status, spec.headers ?? {});
    response.end(spec.body ?? '');
  };
  const server = createServer(
    { key: identity.key, cert: identity.cert },
    (request, response) => {
      const chunks = [];
      request.on('data', (chunk) => chunks.push(chunk));
      request.on('end', () => {
        const host = String(request.headers.host ?? '');
        const path = request.url ?? '';
        const kind =
          host === SEARCH_HOST
            ? 'search'
            : path === MODEL_PATH
              ? 'model'
              : 'page';
        const receipt = {
          kind,
          host,
          path,
          headers: { ...request.headers },
          body: Buffer.concat(chunks).toString('utf8'),
        };
        receipts.push(receipt);
        let spec;
        try {
          spec = script[kind](receipt) ?? {
            status: 404,
            headers: { 'content-type': 'text/plain' },
            body: 'not found',
          };
        } catch {
          spec = { status: 500, headers: {}, body: '' };
        }
        respond(response, spec);
        wake();
      });
    },
  );
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const client = webClient({ port, ca: identity.cert, hosts });
  return {
    ...client,
    receipts,
    count: (kind) => receipts.filter((receipt) => receipt.kind === kind).length,
    // 受信の記録が条件を満たすまで待つ（時間切れは呼び出し側の試験の期限）。
    waitFor(predicate) {
      if (predicate()) return Promise.resolve();
      return new Promise((resolve) => waiters.push({ predicate, resolve }));
    },
    // 保留した応答を返す（先に受けた順）。
    release(spec) {
      const response = held.shift();
      if (response !== undefined) respond(response, spec);
    },
    // 保留した応答の接続をすべて切る（応答の状態を返さない）。
    resetHeld() {
      for (const response of held.splice(0)) response.socket?.destroy();
    },
    async close() {
      for (const response of held.splice(0)) response.socket?.destroy();
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

// 模擬の Web へつなぐ側（名前解決の表と接続先の差し替え）。子プロセスでも同じものを作る。connects は取得器が接続しようと
// したアドレス（検査を通ったアドレス）の記録。
export function webClient({ port, ca, hosts }) {
  const connects = [];
  return {
    port,
    ca,
    hosts,
    connects,
    lookup(hostname) {
      const found = hosts[hostname];
      return found === undefined
        ? Promise.reject(new Error('not found'))
        : Promise.resolve(
            found.map((address) => ({
              address,
              family: address.includes(':') ? 6 : 4,
            })),
          );
    },
    connectTo(target) {
      connects.push(target.address);
      return { host: '127.0.0.1', port };
    },
  };
}

// --- Core の組み立て ---

// 子プロセスと試験のプロセスで同じ組み立てを使う（web は startWeb の戻り値か、子へ渡した値から作った同じ形）。
export function coreOptions({
  dataDir,
  web,
  clock,
  log,
  keyStore,
  https,
  sweepByTest = false,
}) {
  // clock は clocks(epoch) の戻り値。sweepByTest のときは、定期の掃除を試験が tick() で回す（実時間の 5 分を待たない。
  // 保持の期限のケース）。それ以外のケースは掃除の job の既定のまま（実行の間に定期の掃除の時刻は来ない）。
  const tls = { ca: web.ca, checkServerIdentity: () => undefined };
  const agent = new Agent({ ca: web.ca, checkServerIdentity: () => undefined });
  return {
    dataDir,
    keyStore: keyStore ?? createMockKeyStore({ stored: DATA_KEY_B64 }),
    shutdownGraceMs: 200,
    probeTimeoutMs: 300,
    now: clock.core,
    log,
    budget: { tickIntervalMs: 0, now: clock.budget },
    ...(sweepByTest
      ? {
          retention: {
            monotonic: clock.monotonic,
            sweepIntervalMs: 2_147_000_000,
          },
        }
      : {}),
    ...(https === undefined
      ? {}
      : {
          https: {
            host: '127.0.0.1',
            port: 0,
            tlsKeyStore: https.tlsKeyStore,
            environment: {
              homeNetwork: () => true,
              lockState: () => 'unlocked',
              hubLocal: () => true,
              audioOwner: () => 'self',
              claimSecretMatches: () => false,
            },
            turns: { utcOffset: '+09:00' },
          },
        }),
    research: {
      provider: {
        searchApiKey: SEARCH_KEY,
        modelApiKey: MODEL_KEY,
        searchTransport: createWebSearchTransport({
          connectTo: () => ({ host: '127.0.0.1', port: web.port }),
          tls,
        }),
        fetcher: createWebPageFetcher({
          lookup: web.lookup,
          connectTo: web.connectTo,
          tls,
          now: clock.core,
        }),
        modelTransport: createModelHttpsTransport({ agent }),
        modelEndpoint: `https://127.0.0.1:${String(web.port)}${MODEL_PATH}`,
      },
    },
  };
}

// 一時のデータディレクトリと予算の設定ファイルを作る。
export async function prepareDataDir(limits = {}) {
  const base = await mkdtemp(join(tmpdir(), 'buddy-b12-'));
  const dataDir = join(base, 'data');
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  // 移行済みの DB の雛形を写す（ADR 0219。Core の起動の照合・結び付けは新しい DB と同じ）。
  seedMigratedCoreDatabase(dataDir);
  await writeFile(
    join(dataDir, BUDGET_CONFIG_FILE),
    JSON.stringify(budgetConfig(limits)),
    { mode: 0o600 },
  );
  return { base, dataDir };
}

export const removeBase = (base) =>
  rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

// --- 観測（SQL で直接読む） ---

export function withDb(dataDir, body) {
  const db = openWriteConnection(join(dataDir, DB_FILE), {
    platform: storagePlatform(process.platform),
  });
  try {
    return body(db);
  } finally {
    db.close();
  }
}

// 予約の行（枠・状態・最大負担・実費・送出意図の有無）。枠の名前の順。
export function reservationsOf(dataDir) {
  return withDb(dataDir, (db) =>
    db
      .prepare(
        'SELECT pool_id, status, CAST(max_liability AS TEXT) AS max_liability, CAST(actual_gross AS TEXT) AS actual_gross, dispatch_intent_at IS NOT NULL AS dispatched FROM budget_reservations ORDER BY pool_id, created_at',
      )
      .all()
      .map((row) => ({
        pool: row.pool_id,
        status: row.status,
        max_liability: row.max_liability,
        actual_gross: row.actual_gross,
        dispatched: row.dispatched === 1,
      })),
  );
}

export function countOf(dataDir, sql) {
  return withDb(dataDir, (db) =>
    Number(Object.values(db.prepare(sql).get())[0]),
  );
}

// --- 目印の探し方（b06-support.mjs の探し方を写した。B06 の実行器を読み込まない） ---

// ディレクトリの中のファイルを再帰的に集める（ラベルはディレクトリからの相対パス、区切りは /）。
export function filesUnder(directory, label) {
  const found = {};
  if (!existsSync(directory)) return found;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const stat = statSync(path);
      if (stat.isDirectory()) walk(path);
      // 制御の受け口（UNIX ドメインソケット）など、普通のファイルでないものは読まない。
      else if (stat.isFile())
        found[`${label}/${relative(directory, path).split(sep).join('/')}`] =
          path;
    }
  };
  walk(directory);
  return found;
}

// sources: { ラベル: パス | { text } }。needles: { ラベル: 文字列 }。見つかった目印のラベル（重複なし・辞書順）。
// ファイルの名前（WAL などの日々変わる名前）を期待値に入れないため、どのファイルにあったかは返さない。
export function residueLabels(sources, needles) {
  const found = new Set();
  for (const source of Object.values(sources)) {
    let bytes;
    if (typeof source === 'string' && existsSync(source))
      bytes = readFileSync(source);
    else if (typeof source === 'object' && source !== null && 'text' in source)
      bytes = Buffer.from(source.text, 'utf8');
    else continue;
    for (const [label, needle] of Object.entries(needles)) {
      const value = Buffer.from(needle, 'utf8');
      if (value.length > 0 && bytes.indexOf(value) >= 0) found.add(label);
    }
  }
  return [...found].sort();
}

// 要約の要求の利用者の内容（JSON の文字列）を読む。
export function modelUserContent(receipt) {
  const body = JSON.parse(receipt.body);
  return JSON.parse(body.contents[0].parts[0].text);
}
