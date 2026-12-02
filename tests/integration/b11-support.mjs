// B11 の統合の共通部品（気づき、Issue #23・#271・#283、ADR 0217）。模擬の Google（Calendar・Gmail の読み取りを 1 つの
// 127.0.0.1 の HTTPS のサーバーで受ける）・模擬の OAuth の提供元の口・時計・Core の組み立て・観測・合成の目印の探し方・
// 順序の並べ替えを持つ。
//
// - 外部（Google の API）は 127.0.0.1 の模擬の HTTPS サーバー（模擬の TLS の鍵）だけ。実 API へは接続しない。Core の中の
//   Google の connector は製品の送信の口（createGoogleHttpTransport）を使い、接続先と信頼する証明書だけを模擬のサーバーへ
//   向ける（CoreSyncOptions.google.transport。Host の見出しと SNI は www.googleapis.com のまま）。
// - OAuth は製品の接続の作成（認可の開始の経路・ループバックの戻り先・トークンの保管庫・口座の封筒）を通し、提供元の口
//   （コードの交換）だけを合成の値を返す偽物にする（CoreOAuthProviderOptions.port。既存の試験の口）。
// - 模擬の受信の記録は Core の再起動と一緒に消さない（サーバーは試験のプロセスに置く）。
// - トークン・予定の題・本文・場所・参加者・口座の値はすべて合成の値。アドレスは予約名（example.com の下）。
// - 目印（marker）は英小文字の乱数で作る（10 桁以上の数字・32 文字以上の英数字の連なりにならない）。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  createMockKeyStore,
  createMockOAuthTokenStore,
  createMockTlsKeyStore,
} from '../../packages/platform/dist/index.js';
import { createGoogleHttpTransport } from '../../packages/connectors/dist/index.js';
import {
  openWriteConnection,
  storagePlatform,
} from '../../packages/storage/dist/index.js';
import { loadOrCreateTlsIdentity } from '../../apps/core/dist/tls-identity.js';
import { DB_FILE } from '../../apps/core/dist/paths.js';
import { seedMigratedCoreDatabase } from '../../apps/core/dist/api-test-support.js';

// 本人のタイムゾーン（Core は端末の OS のタイムゾーンを要求ごとに読む。ADR 0131）を固定する。実行器のプロセスだけに効く。
process.env.TZ = 'Asia/Tokyo';

export const specification = JSON.parse(
  readFileSync(new URL('./b11-expectations.json', import.meta.url), 'utf8'),
);

// 合成のデータ鍵（値に意味はない）。
export const DATA_KEY_B64 = Buffer.alloc(32, 0x6b).toString('base64');
export const GOOGLE_HOST = 'www.googleapis.com';
export const CALENDAR_ID = 'primary';
// 予定の取得の窓（OAuth の初期の取得対象と同じ。過去 30 日・今後 90 日）。
export const CALENDAR_PAST_DAYS = 30;
export const CALENDAR_FUTURE_DAYS = 90;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// 順序だけを固定する PRNG（b07-support.mjs・b12-support.mjs と同じ線形合同法。他の工程の実行器を読み込まないよう写した）。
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

// 英小文字だけの乱数（目印・ID に使う）。
export function letters(count) {
  const bytes = randomBytes(count);
  return [...bytes]
    .map((byte) => String.fromCharCode(97 + (byte % 26)))
    .join('');
}

// 合成の目印。試験の回ごとに違う値にする（前の回の残りを今回の観測と取り違えない）。
export function marker(label) {
  return `b11synth${label}${letters(10)}`;
}

// 時計。Core（発言・候補・同期・掃除・TLS の証明書）は実時刻に、試験が進める差（offset）を足した時刻を使う（中枢の証明書を
// 実時刻の端末が検証するので、起点は実時刻）。単調な時計（掃除の job の復帰の検知）にも同じ差を足し、時刻を進めた
// ことを眠っていた間の飛びに見せない。どちらも呼ぶたびに必ず進める。
export function clocks() {
  let offset = 0;
  let last = 0;
  let lastMono = 0;
  return {
    advance(ms) {
      offset += ms;
    },
    offset: () => offset,
    core: () => {
      const value = Math.max(last + 1, Date.now() + offset);
      last = value;
      return new Date(value);
    },
    monotonic: () => {
      const value = Math.max(lastMono + 0.001, performance.now() + offset);
      lastMono = value;
      return value;
    },
  };
}

// --- 模擬の OAuth の提供元の口（コードの交換・更新・失効。合成の値だけを返す） ---

export class SyntheticOAuthPort {
  constructor({ accountId, email, accessToken, refreshToken }) {
    this.accountId = accountId;
    this.email = email;
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    this.exchanged = 0;
    this.refreshed = 0;
    this.revoked = 0;
  }
  authorizationUrl(input) {
    const params = new URLSearchParams({
      state: input.state,
      redirect_uri: input.redirectUri,
    });
    return `https://accounts.example.com/authorize?${params.toString()}`;
  }
  exchangeCode() {
    this.exchanged += 1;
    return Promise.resolve({
      ok: true,
      value: {
        access_token: this.accessToken,
        refresh_token: this.refreshToken,
        // 試験の間に失効しない（更新の経路は通さない）。
        expires_at: '2099-01-01T00:00:00.000Z',
        granted_scopes: [
          'openid',
          'email',
          'https://www.googleapis.com/auth/calendar.readonly',
          'https://www.googleapis.com/auth/gmail.readonly',
        ],
        account: {
          account_id: this.accountId,
          email: this.email,
          display_name: '合成の利用者',
          tenant_id: null,
          account_kind: null,
        },
      },
    });
  }
  refresh() {
    this.refreshed += 1;
    return Promise.resolve({ ok: false, reason: 'provider_rejected' });
  }
  revoke() {
    this.revoked += 1;
    return Promise.resolve();
  }
}

// --- 模擬の Google ---

let identityPromise = null;
// 模擬のサーバーの証明書と鍵（試験のプロセスで 1 つ。合成の TLS の鍵）。
function mockIdentity() {
  identityPromise ??= (async () => {
    const dir = await mkdtemp(join(tmpdir(), 'buddy-b11-tls-'));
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

const json = (value, status = 200) => ({
  status,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
});

const apiError = (status) =>
  json({ error: { code: status, message: 'synthetic' } }, status);

// 予定の一覧の要求が同期の走査か、予定の重複の取り込みかを、窓の長さで分ける（同期は過去 30 日〜今後 90 日の 120 日、
// 取り込みは今から窓の終わりまでの 90 日以下）。
function listKind(query) {
  const span =
    Date.parse(query.get('timeMax')) - Date.parse(query.get('timeMin'));
  return span > 100 * DAY ? 'list_sync' : 'list_intake';
}

// calendar: { accessRole, events: Map<id, event> }、getStatus: Map<id, 状態コード>（events.get だけを失敗させる）。
export async function startGoogle() {
  const identity = await mockIdentity();
  const state = {
    accessRole: 'owner',
    events: new Map(),
    getStatus: new Map(),
    // 予定の重複の取り込みの読み取りへの応答を保留する（端末の購読を開くまで取り込みを進めない）。null なら保留しない。
    intakeGate: null,
  };
  const receipts = [];
  const sockets = new Set();
  const route = (path, query) => {
    const list = /^\/calendar\/v3\/calendars\/([^/]+)\/events$/u.exec(path);
    if (list !== null) {
      if (decodeURIComponent(list[1]) !== CALENDAR_ID)
        return ['list_other', apiError(404)];
      return [
        listKind(query),
        json({
          kind: 'calendar#events',
          accessRole: state.accessRole,
          items: [...state.events.values()],
        }),
      ];
    }
    const get = /^\/calendar\/v3\/calendars\/([^/]+)\/events\/([^/]+)$/u.exec(
      path,
    );
    if (get !== null) {
      const id = decodeURIComponent(get[2]);
      const status = state.getStatus.get(id);
      if (status !== undefined) return ['event_get', apiError(status)];
      const event = state.events.get(id);
      return ['event_get', event === undefined ? apiError(404) : json(event)];
    }
    // 同期の走査のメール（取得対象のラベルは空。読まれても空で答える）。
    if (path.startsWith('/gmail/v1/users/me/messages'))
      return ['gmail', json({ resultSizeEstimate: 0 })];
    if (path.startsWith('/gmail/v1/users/me/history'))
      return ['gmail', json({ historyId: '1' })];
    if (path.startsWith('/gmail/v1/users/me/labels'))
      return ['gmail', json({ labels: [] })];
    return ['other', apiError(404)];
  };
  const server = createServer(
    { key: identity.key, cert: identity.cert },
    (request, response) => {
      request.resume();
      request.on('end', () => {
        const url = new URL(request.url ?? '/', `https://${GOOGLE_HOST}`);
        const [kind, spec] = route(url.pathname, url.searchParams);
        receipts.push({
          kind,
          host: String(request.headers.host ?? ''),
          path: url.pathname,
          query: url.search,
          authorization: String(request.headers.authorization ?? ''),
        });
        const gate = kind === 'list_intake' ? state.intakeGate : null;
        void Promise.resolve(gate).then(() => {
          response.writeHead(spec.status, spec.headers);
          response.end(spec.body);
        });
      });
    },
  );
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return {
    state,
    receipts,
    port,
    count: (kind) => receipts.filter((receipt) => receipt.kind === kind).length,
    // 受けた要求の種類ごとの数が n になるまで待つ（時間切れは呼び出し側の試験の期限）。
    async waitCount(kind, n) {
      while (receipts.filter((receipt) => receipt.kind === kind).length < n)
        await new Promise((resolve) => setTimeout(resolve, 10));
    },
    // 取り込みの読み取りを保留し、解く関数を返す。
    holdIntake() {
      let release = () => undefined;
      state.intakeGate = new Promise((resolve) => {
        release = () => {
          state.intakeGate = null;
          resolve();
        };
      });
      return release;
    },
    // 製品の送信の口のまま、接続先と信頼する証明書だけを模擬のサーバーへ向ける。
    transport: createGoogleHttpTransport({
      connectTo: () => ({ host: '127.0.0.1', port }),
      tls: { ca: identity.cert, checkServerIdentity: () => undefined },
    }),
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

// 合成の予定（Google Calendar の events の形）。題・本文・場所・参加者に目印を入れる（保存されないことを確かめる）。
export function syntheticEvent({ id, start, end, m, label, etag = '1' }) {
  return {
    kind: 'calendar#event',
    id,
    etag: `"${id}-${etag}"`,
    status: 'confirmed',
    updated: new Date(start - 10 * DAY).toISOString(),
    iCalUID: `${id}@example.com`,
    sequence: 0,
    summary: `合成の予定${label} ${m.summary}${label.toLowerCase()}`,
    description: `合成の本文 ${m.description}`,
    location: `合成の場所 ${m.location}`,
    start: { dateTime: new Date(start).toISOString() },
    end: { dateTime: new Date(end).toISOString() },
    transparency: 'opaque',
    eventType: 'default',
    attendees: [
      {
        email: `${m.self_mail}@example.com`,
        self: true,
        responseStatus: 'accepted',
      },
      { email: `${m.other_mail}@example.com`, responseStatus: 'accepted' },
    ],
  };
}

// --- Core の組み立て ---

export function coreOptions({
  dataDir,
  google,
  clock,
  log,
  oauthPort,
  tokenStore,
  tlsKeyStore,
  pollIntervalMs = 2_147_000_000,
}) {
  return {
    dataDir,
    keyStore: createMockKeyStore({ stored: DATA_KEY_B64 }),
    shutdownGraceMs: 200,
    probeTimeoutMs: 300,
    now: clock.core,
    log,
    retention: {
      monotonic: clock.monotonic,
      // 定期の掃除は試験が tick() で回す（実時間の 5 分を待たない）。
      sweepIntervalMs: 2_147_000_000,
    },
    https: {
      host: '127.0.0.1',
      port: 0,
      tlsKeyStore,
      environment: {
        homeNetwork: () => true,
        lockState: () => 'unlocked',
        hubLocal: () => true,
        audioOwner: () => 'self',
        claimSecretMatches: () => false,
      },
      turns: { utcOffset: '+09:00' },
      // スヌーズの期限の時刻のタイマーは置かない（期限の後の見直しは試験が一覧の要求で起こす。経路を混ぜない）。
      candidateSnoozeWake: {
        timers: { set: () => null, clear: () => undefined },
      },
    },
    oauth: {
      tokenStore,
      providers: {
        google: { clientId: 'b11-synthetic-client', port: oauthPort },
      },
      callback: { host: '127.0.0.1', port: 0 },
    },
    sync: {
      google: { transport: google.transport },
      // 既定の周期は起動の直後の全量照合だけにする（同期をやり直すのは Core の起動し直し）。記録しない会話のケースだけ、
      // 起動し直さずに同期を回すため短くする（起動し直すと記録しない区切りが閉じる）。
      scheduler: { pollIntervalMs, jitterMs: 0 },
    },
  };
}

export { createMockOAuthTokenStore, createMockTlsKeyStore };

// 一時のデータディレクトリを作る。
export async function prepareDataDir() {
  const base = await mkdtemp(join(tmpdir(), 'buddy-b11-'));
  const dataDir = join(base, 'data');
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  // 移行済みの DB の雛形を写す（ADR 0219。Core の起動の照合・結び付けは新しい DB と同じ）。
  seedMigratedCoreDatabase(dataDir);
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

export function countOf(dataDir, sql, ...params) {
  return withDb(dataDir, (db) =>
    Number(Object.values(db.prepare(sql).get(...params))[0]),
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
