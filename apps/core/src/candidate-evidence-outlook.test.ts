// 気づきの根拠を Outlook（Microsoft Graph）のメールから取り直す（ADR 0201 の残り、U682・U925〜U930）。
// 期待値は手で書く（実装と同じ関数から作らない）。基準は 2030-10-09T03:00:00Z・Asia/Tokyo。実際の DB（マイグレーション
// 済みの SQLite）の候補・由来の位置と結び、Graph は同じプロセスの模擬（要求の道筋・$select・Prefer を見て、手書きの
// 応答を返す transport）で、実の connector（createGraphMailConnector）を通す。実 API・実データ・実 OAuth は使わない。
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createGraphMailConnector } from '@buddy/connectors';
import type {
  GraphHttpCall,
  GraphHttpOutcome,
  GraphMailMessageDetail,
} from '@buddy/connectors';
import {
  applyMigrations,
  executeCandidateOp,
  openWriteConnection,
  sealBlob,
} from '@buddy/storage';
import type {
  CandidateCreateInput,
  CandidateOp,
  CandidateOpValues,
  CandidateOriginLocationInput,
  CandidateRow,
  ConnectionRecord,
  DataKeyMaterial,
  SqliteDatabase,
} from '@buddy/storage';
import { createCandidateRoutes } from './api-candidates.js';
import { createCandidateEvidenceSource } from './candidate-evidence.js';
import type {
  CandidateEvidenceSourceOptions,
  EvidenceTarget,
} from './candidate-evidence.js';
import { runCandidateMaintenance } from './candidate-maintenance.js';
import { copyMigrationsOnlyDatabase } from './api-test-support.js';

const KEY: DataKeyMaterial = { keyId: 'k-test', key: randomBytes(32) };
const NOW = '2030-10-09T03:00:00Z';
const ZONE = 'Asia/Tokyo';
const MAIL = 'a2000000-0000-4000-8000-000000000001';
const SCOPE = 'sc-ms-mail';
// 合成の目印。応答・ログのどこにも現れてはいけない。
const TOKEN = 'SYNTHETIC_GRAPH_TOKEN';
// 同期が保存する基本キー（ImmutableId）と、Prefer を付けないときの ID（フォルダーを移すと変わる方）。
const IMMUTABLE = 'imm-AAA1';
const REGULAR = 'reg-BBB2';
// 候補を作ったときの版（同期と同じ lastModifiedDateTime）。
const REVISION = '2030-10-08T09:30:00Z';
// 本文の 9〜21（コードポイント、end は含まない）が控えた引用「明日までにご返信ください」。
const BODY =
  'お世話になります。明日までにご返信ください。よろしくお願いします。';

const CONNECTION: ConnectionRecord = {
  connection_id: 'c-ms',
  provider: 'microsoft',
  status: 'active',
  access: 'read',
  granted_scopes: [],
  targets: {
    calendar_ids: [],
    mail_container_ids: ['folder-inbox'],
    attachment_kinds: [],
    mail_lookback_days: 30,
    calendar_past_days: 1,
    calendar_future_days: 14,
    attachment_max_bytes: 1000,
  },
  targets_state: 'complete',
  permission_revision: '1',
  scope_revision: '1',
};
const TARGETS: readonly EvidenceTarget[] = [
  { account_id: 'acct-ms', scope_id: SCOPE, resource: 'mail' },
];
const LOCATION: CandidateOriginLocationInput = {
  source_id: IMMUTABLE,
  provider: 'microsoft',
  connection_id: 'c-ms',
  account_id: 'acct-ms',
  scope_id: SCOPE,
  resource: 'mail',
  container_id: '',
  quote: { part: 'body', start: 9, end: 21 },
};

// 模擬の Graph が持つメール（Graph の応答の形）。受信は 10/8 09:00 UTC。
const MESSAGE: Record<string, unknown> = {
  id: IMMUTABLE,
  receivedDateTime: '2030-10-08T09:00:00Z',
  lastModifiedDateTime: REVISION,
  parentFolderId: 'folder-inbox',
  subject: '（合成）ご返信のお願い',
  body: { contentType: 'text', content: BODY },
  // 求めない項目（$select の外）は返さない。
  from: { emailAddress: { address: 'synthetic-sender@example.com' } },
};

type Stored = Record<string, unknown> | number | 'timeout' | 'throw';

interface World {
  readonly db: SqliteDatabase;
  connection: ConnectionRecord | null;
  connectionFails: boolean;
  targets: readonly EvidenceTarget[];
  // 模擬の Graph のメール（ImmutableId ごと）。数は HTTP の状態、'timeout' は時間切れ。
  readonly graph: Map<string, Stored>;
  // 模擬の Graph に別の ID で返させる（ID の付け替え）。
  answerId: string | null;
  token: boolean;
  privateNow: boolean;
  onRead: (() => void) | null;
  // 送った要求（道筋と $select、Prefer）。
  readonly reads: string[];
}

function sealed(candidateId: string, purpose: string, text: string) {
  const out = sealBlob(KEY, Buffer.from(text, 'utf8'), {
    ownerTable: 'notification_candidates',
    ownerId: candidateId,
    ownerVersion: 0,
    purpose: purpose as never,
  });
  assert.ok(out.ok);
  return {
    blob_id: randomUUID(),
    format_version: out.envelope.formatVersion,
    key_id: out.envelope.keyId,
    nonce: out.envelope.nonce,
    ciphertext: out.envelope.ciphertext,
    tag: out.envelope.tag,
  };
}

const response = (status: number, body: unknown): GraphHttpOutcome => ({
  kind: 'response',
  status,
  headers: status === 429 ? { 'retry-after': '5' } : {},
  body,
});

// 模擬の Graph（GET /v1.0/me/messages/{id}）。Prefer: ImmutableId が無ければ、ImmutableId では見つからない
// （Prefer を付けない ID は REGULAR の方）。$select に無い項目は返さない。
function mockGraph(w: World) {
  return (call: GraphHttpCall): Promise<GraphHttpOutcome> => {
    const url = new URL(call.url);
    const prefer = call.headers['Prefer'] ?? '';
    const select = url.searchParams.get('$select') ?? '';
    w.reads.push(`${url.pathname}?${select}|${prefer}`);
    w.onRead?.();
    assert.equal(call.method, 'GET');
    assert.equal(call.headers['Authorization'], `Bearer ${TOKEN}`);
    const match = /^\/v1\.0\/me\/messages\/([^/]+)$/u.exec(url.pathname);
    if (match === null)
      return Promise.resolve(response(400, { error: { code: 'BadRequest' } }));
    const id = decodeURIComponent(match[1] as string);
    const key =
      prefer === 'IdType="ImmutableId"'
        ? id
        : id === REGULAR
          ? IMMUTABLE
          : null;
    const stored = key === null ? undefined : w.graph.get(key);
    if (stored === undefined)
      return Promise.resolve(
        response(404, { error: { code: 'ErrorItemNotFound' } }),
      );
    if (stored === 'timeout')
      return Promise.resolve({ kind: 'no_response', reason: 'timeout' });
    if (stored === 'throw') return Promise.reject(new Error('socket'));
    if (typeof stored === 'number')
      return Promise.resolve(
        response(stored, { error: { code: `Synthetic${stored}` } }),
      );
    const fields = new Set(select.split(','));
    const body: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(stored))
      if (fields.has(name)) body[name] = value;
    if (w.answerId !== null) body['id'] = w.answerId;
    else if (prefer !== 'IdType="ImmutableId"') body['id'] = REGULAR;
    return Promise.resolve(response(200, body));
  };
}

function storeOf(w: World) {
  return {
    candidate: ((op: CandidateOp) =>
      Promise.resolve(
        executeCandidateOp(w.db, op, { platform: 'macos', halted: false })
          .result,
      )) as never,
    connectionTargets: (() =>
      Promise.resolve(
        w.connectionFails
          ? { ok: false, outcome: 'rejected', reasons: ['busy'] }
          : { ok: true, value: w.connection },
      )) as never,
  };
}

async function withWorld(
  body: (
    w: World,
    source: ReturnType<typeof createCandidateEvidenceSource>,
  ) => Promise<void>,
  // outlookText: null は本文の作り方を渡さない（製品と同じ）。
  extra: Omit<Partial<CandidateEvidenceSourceOptions>, 'outlookText'> & {
    readonly outlookText?: CandidateEvidenceSourceOptions['outlookText'] | null;
  } = {},
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'buddy-candidate-evidence-ms-'));
  const db = openWriteConnection(
    copyMigrationsOnlyDatabase(join(dir, 'buddy.sqlite')),
    { platform: 'macos' },
  );
  try {
    applyMigrations(db);
    db.exec(
      "INSERT INTO connections VALUES ('c-ms', 'microsoft', NULL, 'keystore:c-ms', 'active', 'read', '[]', '{}', 1, 1)",
    );
    db.prepare(
      "INSERT INTO sync_scopes (scope_id, connection_id, scope_revision, active_generation, executor_generation) VALUES (?, 'c-ms', 1, 2, 0)",
    ).run(SCOPE);
    db.prepare(
      "INSERT INTO source_items (provider, account_id, remote_id, source_revision, scope_id, published_generation, fetched_at, body_blob_id) VALUES ('microsoft', 'acct-ms', ?, ?, ?, 2, 1000, NULL)",
    ).run(IMMUTABLE, REVISION, SCOPE);
    const input: CandidateCreateInput = {
      candidate_id: MAIL,
      candidate_kind: 'mail_reply',
      notification_key: 'd'.repeat(64),
      request_entity_id: null,
      request_revision: null,
      source_revision: REVISION,
      deadline: { kind: 'date', date: '2030-10-10' },
      initial_import: false,
      unread_partial: true,
      related_analysis: null,
      received_at: NOW,
      created_at: NOW,
      title: sealed(
        MAIL,
        'candidate_title',
        JSON.stringify({
          title: '返信：（合成）ご返信のお願い',
          deadline_original_text: null,
        }),
      ),
      excerpt: sealed(MAIL, 'candidate_excerpt', '明日までにご返信ください'),
      origins: [{ source_kind: 'source_item', source_id: IMMUTABLE }],
      locations: [LOCATION],
    };
    const created = executeCandidateOp(
      db,
      { kind: 'candidate.create', input },
      { platform: 'macos', halted: false },
    ).result;
    assert.equal(created.ok, true, JSON.stringify(created));
    const w: World = {
      db,
      connection: CONNECTION,
      connectionFails: false,
      targets: TARGETS,
      graph: new Map([[IMMUTABLE, MESSAGE]]),
      answerId: null,
      token: true,
      privateNow: false,
      onRead: null,
      reads: [],
    };
    const { outlookText, ...rest } = extra;
    const source = createCandidateEvidenceSource({
      store: storeOf(w),
      targetsFor: () => w.targets,
      // Google の口は読まれてはいけない。
      calendarFor: () => {
        throw new Error('google calendar must not be read');
      },
      gmailFor: () => {
        throw new Error('gmail must not be read');
      },
      outlookFor: () =>
        w.token
          ? createGraphMailConnector({
              accessToken: () => Promise.resolve(TOKEN),
              transport: mockGraph(w),
            })
          : null,
      // 抽出の入力と同じ作り方の代わり（模擬）: text の本文と件名をそのまま返す。
      ...(outlookText === null
        ? {}
        : {
            outlookText:
              outlookText ??
              ((message: GraphMailMessageDetail, part: 'subject' | 'body') =>
                part === 'subject'
                  ? message.subject
                  : message.body?.content_type === 'text'
                    ? message.body.content
                    : null),
          }),
      zone: () => ZONE,
      storage: { privateConversation: () => w.privateNow },
      now: () => new Date(NOW),
      ...rest,
    });
    await body(w, source);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

function read(db: SqliteDatabase): CandidateOpValues['candidate.get'] {
  const out = executeCandidateOp(
    db,
    { kind: 'candidate.get', candidate_id: MAIL },
    { platform: 'macos', halted: false },
  ).result;
  assert.ok(out.ok);
  return out.value as CandidateOpValues['candidate.get'];
}

async function fetchOf(
  w: World,
  source: ReturnType<typeof createCandidateEvidenceSource>,
  locations?: readonly CandidateOriginLocationInput[],
) {
  const got = read(w.db);
  return source.fetchEvidence(
    got.candidate as CandidateRow,
    got.origins,
    locations ?? got.locations,
  );
}

const MINIMAL = `/v1.0/me/messages/${IMMUTABLE}?id,receivedDateTime,lastModifiedDateTime,parentFolderId|IdType="ImmutableId"`;
const WITH_BODY = `/v1.0/me/messages/${IMMUTABLE}?id,receivedDateTime,lastModifiedDateTime,parentFolderId,body|IdType="ImmutableId"`;
const UNCONFIRMED = { observation: 'temporarily_unavailable' };

test('an Outlook mail is read back by its immutable id from the noted account, and the noted quote is cut from the body', async () => {
  await withWorld(async (w, source) => {
    assert.deepEqual(await fetchOf(w, source), {
      observation: 'available',
      sources: [
        {
          source_id: IMMUTABLE,
          source_revision: REVISION,
          quote: '明日までにご返信ください',
          start: 9,
          end: 21,
        },
      ],
      unread: true,
    });
    // 保守の再確認は件名・本文を読まない。
    assert.equal(
      await source.checkEvidence(read(w.db).candidate as CandidateRow),
      'available',
    );
    // 控えた 1 通だけを ImmutableId で読む（フォルダーの一覧・ほかのメールを探さない）。
    assert.deepEqual(w.reads, [WITH_BODY, MINIMAL]);
    // 件名の引用は件名だけを読む。
    w.reads.length = 0;
    assert.deepEqual(
      await fetchOf(w, source, [
        { ...LOCATION, quote: { part: 'subject', start: 4, end: 9 } },
      ]),
      {
        observation: 'available',
        sources: [
          {
            source_id: IMMUTABLE,
            source_revision: REVISION,
            quote: 'ご返信のお',
            start: 4,
            end: 9,
          },
        ],
        unread: true,
      },
    );
    assert.deepEqual(w.reads, [
      `/v1.0/me/messages/${IMMUTABLE}?id,receivedDateTime,lastModifiedDateTime,parentFolderId,subject|IdType="ImmutableId"`,
    ]);
    // 控えた位置が本文の外・空白だけは引用を入れない（推測で埋めない）。
    assert.deepEqual(
      await fetchOf(w, source, [
        { ...LOCATION, quote: { part: 'body', start: 30, end: 80 } },
      ]),
      { observation: 'available', sources: [], unread: true },
    );
    // 本文の作り方が本文を作れない（html など）は引用を入れない。
    w.graph.set(IMMUTABLE, {
      ...MESSAGE,
      body: { contentType: 'html', content: `<p>${BODY}</p>` },
    });
    assert.deepEqual(await fetchOf(w, source), {
      observation: 'available',
      sources: [],
      unread: true,
    });
  });
  // 製品と同じく本文の作り方を渡さないときは、件名・本文を読まず引用を入れない（U683）。
  await withWorld(
    async (w, source) => {
      assert.deepEqual(await fetchOf(w, source), {
        observation: 'available',
        sources: [],
        unread: true,
      });
      assert.deepEqual(w.reads, [MINIMAL]);
    },
    { outlookText: null },
  );
});

test('a changed id, a deleted mail and an id moved out of the mailbox: deleted is removed, a different id stays unconfirmed', async () => {
  const cases: readonly {
    readonly name: string;
    readonly change: (w: World) => void;
    readonly expected: Record<string, unknown>;
  }[] = [
    // 応答の ID が控えた ImmutableId と違う（Prefer が効かずに移動で変わる ID が返った・付け替え）。同じメールと断定できない。
    {
      name: 'answered with another id',
      change: (w) => {
        w.answerId = REGULAR;
      },
      expected: UNCONFIRMED,
    },
    // 別のメールボックスへ移す・削除すると、控えた ImmutableId では見つからない（404）。
    {
      name: 'deleted (404)',
      change: (w) => {
        w.graph.delete(IMMUTABLE);
      },
      expected: { observation: 'removed' },
    },
    {
      name: 'gone (410)',
      change: (w) => w.graph.set(IMMUTABLE, 410),
      expected: { observation: 'removed' },
    },
    // 400（形の違う ID など）は消えたと断定しない。
    {
      name: 'bad request',
      change: (w) => w.graph.set(IMMUTABLE, 400),
      expected: UNCONFIRMED,
    },
  ];
  for (const entry of cases)
    await withWorld(async (w, source) => {
      entry.change(w);
      assert.deepEqual(await fetchOf(w, source), entry.expected, entry.name);
      // どの場合も控えた ImmutableId を 1 回だけ読む。
      assert.deepEqual(w.reads, [WITH_BODY], entry.name);
    });
});

test('revoked or denied access, rate limits, server errors and timeouts leave the evidence unconfirmed without resolving it', async () => {
  const cases: readonly { readonly name: string; readonly stored: Stored }[] = [
    { name: 'credential revoked (401)', stored: 401 },
    { name: 'denied (403)', stored: 403 },
    { name: 'rate limited (429)', stored: 429 },
    { name: 'server error (500)', stored: 500 },
    { name: 'unavailable (503)', stored: 503 },
    { name: 'timeout', stored: 'timeout' },
    { name: 'transport threw', stored: 'throw' },
    // 形の違う応答（受信時刻・所属フォルダーが無い・読めない）。
    {
      name: 'no receipt time',
      stored: { ...MESSAGE, receivedDateTime: undefined },
    },
    {
      name: 'unreadable receipt time',
      stored: { ...MESSAGE, receivedDateTime: '10/08/2030' },
    },
    { name: 'no folder', stored: { ...MESSAGE, parentFolderId: undefined } },
  ];
  for (const entry of cases)
    await withWorld(async (w, source) => {
      w.graph.set(IMMUTABLE, entry.stored);
      assert.deepEqual(await fetchOf(w, source), UNCONFIRMED, entry.name);
      assert.equal(w.reads.length, 1, entry.name);
    });
  // 根拠の経路でも状態を変えない（503）。保守の再確認も未確認で、候補は new のまま。
  await withWorld(async (w, source) => {
    w.graph.set(IMMUTABLE, 401);
    const routes = routesOf(w, source);
    assert.equal((await call(routes)).status, 503);
    const report = await maintenance(w, source);
    assert.deepEqual(report.evidence_resolved, []);
    assert.deepEqual(report.evidence_standing, [
      { candidate_id: MAIL, evidence: 'unconfirmed' },
    ]);
    assert.equal(read(w.db).candidate?.state, 'new');
  });
});

test('a disconnected, removed or re-pointed connection is out of scope and nothing is read; reauthorization and a missing token only leave it unconfirmed', async () => {
  const cases: readonly {
    readonly name: string;
    readonly change: (w: World) => void;
    readonly expected: string;
  }[] = [
    {
      name: 'disconnected',
      change: (w) => {
        w.connection = { ...CONNECTION, status: 'disconnected' };
      },
      expected: 'out_of_scope',
    },
    {
      name: 'connection removed',
      change: (w) => {
        w.connection = null;
      },
      expected: 'out_of_scope',
    },
    {
      name: 'another provider',
      change: (w) => {
        w.connection = { ...CONNECTION, provider: 'google' };
      },
      expected: 'out_of_scope',
    },
    {
      name: 'account re-pointed',
      change: (w) => {
        w.targets = [{ ...TARGETS[0]!, account_id: 'acct-other' }];
      },
      expected: 'out_of_scope',
    },
    {
      name: 'scope rebuilt',
      change: (w) => {
        w.targets = [{ ...TARGETS[0]!, scope_id: 'sc-new' }];
      },
      expected: 'out_of_scope',
    },
    {
      name: 'mail no longer read',
      change: (w) => {
        w.targets = [{ ...TARGETS[0]!, resource: 'calendar' }];
      },
      expected: 'out_of_scope',
    },
    // 資格の失効（要再認証）・要対応・取得対象が不完全・接続を読めない・トークンが無い: 取り直せない（解決しない）。
    {
      name: 'needs reauthorization',
      change: (w) => {
        w.connection = { ...CONNECTION, status: 'needs_reauth' };
      },
      expected: 'temporarily_unavailable',
    },
    {
      name: 'targets incomplete',
      change: (w) => {
        w.connection = { ...CONNECTION, targets_state: 'incomplete' };
      },
      expected: 'temporarily_unavailable',
    },
    {
      name: 'connection store busy',
      change: (w) => {
        w.connectionFails = true;
      },
      expected: 'temporarily_unavailable',
    },
    {
      name: 'no token',
      change: (w) => {
        w.token = false;
      },
      expected: 'temporarily_unavailable',
    },
  ];
  for (const entry of cases)
    await withWorld(async (w, source) => {
      entry.change(w);
      assert.deepEqual(
        await fetchOf(w, source),
        { observation: entry.expected },
        entry.name,
      );
      assert.deepEqual(w.reads, [], entry.name);
    });
  // 根拠の経路: 切断は resolved にして 409。
  await withWorld(async (w, source) => {
    w.connection = { ...CONNECTION, status: 'disconnected' };
    assert.equal((await call(routesOf(w, source))).status, 409);
    assert.equal(read(w.db).candidate?.state, 'resolved');
  });
});

test('outside the selected folders or the receipt window the mail stays unconfirmed; a changed version is not a new version; an Outlook calendar place is not read', async () => {
  const cases: readonly {
    readonly name: string;
    readonly stored: Record<string, unknown>;
  }[] = [
    // 削除済みアイテム・アーカイブへ移した（ImmutableId は変わらず、所属フォルダーが変わる）。
    {
      name: 'moved to another folder',
      stored: { ...MESSAGE, parentFolderId: 'folder-deleteditems' },
    },
    // 受信が取得の窓（30 日）より前・窓の後（時計のずれ）。
    {
      name: 'before the window',
      stored: { ...MESSAGE, receivedDateTime: '2030-09-08T00:00:00Z' },
    },
    {
      name: 'after the window',
      stored: { ...MESSAGE, receivedDateTime: '2030-10-09T03:10:00Z' },
    },
    // 版（lastModifiedDateTime）が違う（既読・カテゴリ・移動でも進む）。抽出をつなぐまで 409 にしない（U683）。
    {
      name: 'version changed',
      stored: { ...MESSAGE, lastModifiedDateTime: '2030-10-08T10:00:00Z' },
    },
    // 版が無い（同期は no-revision:<id> を版にする）。候補の版と違うので未確認。
    {
      name: 'no version',
      stored: { ...MESSAGE, lastModifiedDateTime: undefined },
    },
  ];
  for (const entry of cases)
    await withWorld(async (w, source) => {
      w.graph.set(IMMUTABLE, entry.stored);
      assert.deepEqual(await fetchOf(w, source), UNCONFIRMED, entry.name);
      assert.equal((await call(routesOf(w, source))).status, 503, entry.name);
      assert.equal(read(w.db).candidate?.state, 'new', entry.name);
    });
  // ずれ付きの受信時刻も UTC にして窓と比べる（10/8 18:00+09:00 = 09:00Z）。
  await withWorld(async (w, source) => {
    w.graph.set(IMMUTABLE, {
      ...MESSAGE,
      receivedDateTime: '2030-10-08T18:00:00+09:00',
    });
    assert.equal((await fetchOf(w, source)).observation, 'available');
  });
  // Outlook の予定（同期していない）の位置は読まず未確認。
  await withWorld(async (w, source) => {
    assert.deepEqual(
      await fetchOf(w, source, [
        {
          ...LOCATION,
          resource: 'calendar',
          container_id: 'cal-ms',
          quote: null,
        },
      ]),
      UNCONFIRMED,
    );
    assert.deepEqual(w.reads, []);
  });
});

test('a body longer than the limit is cut by the connector and then not quoted; a body at the limit is quoted', async () => {
  const pad = (length: number) => BODY + 'あ'.repeat(length - [...BODY].length);
  await withWorld(async (w, source) => {
    w.graph.set(IMMUTABLE, {
      ...MESSAGE,
      body: { contentType: 'text', content: pad(100_000) },
    });
    const at = await fetchOf(w, source);
    assert.equal(at.observation, 'available');
    assert.equal(
      (at as { sources: readonly { quote: string }[] }).sources[0]?.quote,
      '明日までにご返信ください',
    );
    w.graph.set(IMMUTABLE, {
      ...MESSAGE,
      body: { contentType: 'text', content: pad(100_001) },
    });
    assert.deepEqual(await fetchOf(w, source), {
      observation: 'available',
      sources: [],
      unread: true,
    });
  });
  // 本文の作り方に渡るのは上限までの先頭だけ。
  const seen: number[] = [];
  await withWorld(
    async (w, source) => {
      w.graph.set(IMMUTABLE, {
        ...MESSAGE,
        body: { contentType: 'text', content: pad(100_005) },
      });
      await fetchOf(w, source, [
        { ...LOCATION, quote: { part: 'subject', start: 0, end: 2 } },
      ]);
      await fetchOf(w, source);
      // 件名の引用では本文を求めない。本文の引用では本文が切られているので作り方を呼ばない。
      assert.deepEqual(seen, [-1]);
    },
    {
      outlookText: (message, part) => {
        seen.push(
          part === 'subject' && message.body === null
            ? -1
            : [...(message.body?.content ?? '')].length,
        );
        return null;
      },
    },
  );
});

test('during a private conversation nothing is read, and a read that overlaps one is dropped', async () => {
  await withWorld(async (w, source) => {
    w.privateNow = true;
    assert.deepEqual(await fetchOf(w, source), UNCONFIRMED);
    assert.equal(
      await source.checkEvidence(read(w.db).candidate as CandidateRow),
      'temporarily_unavailable',
    );
    assert.deepEqual(w.reads, []);
    w.privateNow = false;
    // 読んでいる間に記録しない会話に入った: 読んだ結果（消えた）を使わず、状態も変えない。
    w.graph.delete(IMMUTABLE);
    w.onRead = () => {
      w.privateNow = true;
    };
    assert.deepEqual(await fetchOf(w, source), UNCONFIRMED);
    assert.equal(w.reads.length, 1);
    w.privateNow = false;
    w.onRead = () => {
      w.privateNow = true;
    };
    assert.equal((await call(routesOf(w, source))).status, 503);
    assert.equal(read(w.db).candidate?.state, 'new');
  });
});

test('until the retention sweep is done nothing is read (lock); the lease is held only while the Outlook mail is read', async () => {
  const run = async (open: boolean, lease: boolean) => {
    const events: string[] = [];
    let out: unknown;
    await withWorld(async (w) => {
      const source = createCandidateEvidenceSource({
        store: storeOf(w),
        targetsFor: () => TARGETS,
        calendarFor: () => null,
        gmailFor: () => null,
        outlookFor: () =>
          createGraphMailConnector({
            accessToken: () => Promise.resolve(TOKEN),
            transport: (graphCall) => {
              events.push('graph');
              return mockGraph(w)(graphCall);
            },
          }),
        zone: () => ZONE,
        storage: { privateConversation: () => false },
        now: () => new Date(NOW),
        retention: {
          ready: () => {
            events.push('ready');
            return Promise.resolve();
          },
          gate: () => ({ search: open, auto_use: open, reasons: [] }) as never,
          lease: () => {
            events.push('lease');
            return lease ? () => events.push('release') : null;
          },
        },
      });
      out = (await fetchOf(w, source)).observation;
    });
    return { events, out };
  };
  assert.deepEqual(await run(true, true), {
    events: ['ready', 'lease', 'graph', 'release'],
    out: 'available',
  });
  // ゲートが閉じている（掃除が済んでいない）: 読まない。
  assert.deepEqual(await run(false, true), {
    events: ['ready'],
    out: 'temporarily_unavailable',
  });
  // 掃除が走っていて貸し出しを取れない（ロック）: 3 回試して読まない。
  assert.deepEqual(await run(true, false), {
    events: ['ready', 'lease', 'ready', 'lease', 'ready', 'lease'],
    out: 'temporarily_unavailable',
  });
});

test('the route answers with the quote and resolves a deleted Outlook mail; the maintenance re-check resolves it too; the token never shows', async () => {
  await withWorld(async (w, source) => {
    const routes = routesOf(w, source);
    const ok = await call(routes);
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body, {
      candidate_id: MAIL,
      request_entity_id: null,
      request_revision: null,
      sources: [
        {
          source_id: IMMUTABLE,
          source_revision: REVISION,
          quote: '明日までにご返信ください',
          start: 9,
          end: 21,
        },
      ],
      unread: true,
      excerpt: '明日までにご返信ください',
    });
    assert(!JSON.stringify(ok.body).includes(TOKEN));
    // 引用は保存しない（候補の行・由来の位置に本文が残らない）。
    const dump = JSON.stringify(
      w.db.prepare('SELECT * FROM candidate_origin_locations').all(),
    );
    assert(!dump.includes('明日までに'));
    w.graph.delete(IMMUTABLE);
    assert.equal((await call(routes)).status, 409);
    assert.equal(read(w.db).candidate?.state, 'resolved');
  });
  await withWorld(async (w, source) => {
    w.graph.set(IMMUTABLE, 410);
    const report = await maintenance(w, source);
    assert.deepEqual(report.evidence_resolved, [MAIL]);
    assert.equal(read(w.db).candidate?.state, 'resolved');
  });
});

function routesOf(
  w: World,
  source: ReturnType<typeof createCandidateEvidenceSource>,
) {
  return createCandidateRoutes({
    store: {
      candidate: ((op: CandidateOp) =>
        Promise.resolve(
          executeCandidateOp(w.db, op, { platform: 'macos', halted: false })
            .result,
        )) as never,
    },
    dataKey: () => Promise.resolve(KEY),
    zone: () => ZONE,
    now: () => NOW,
    fetchEvidence: source.fetchEvidence,
  }).handlers;
}

function call(routes: ReturnType<typeof routesOf>) {
  return routes.getCandidateEvidence({
    params: { candidate_id: MAIL },
    body: {
      request_id: 'd5000000-0000-4000-8000-0000000000bb',
      command_scope_id: 'd5000000-0000-4000-8000-0000000000cc',
    },
  } as never);
}

function maintenance(
  w: World,
  source: ReturnType<typeof createCandidateEvidenceSource>,
) {
  return runCandidateMaintenance({
    client: {
      candidate: ((op: CandidateOp) =>
        Promise.resolve(
          executeCandidateOp(w.db, op, { platform: 'macos', halted: false })
            .result,
        )) as never,
    },
    zone: ZONE,
    now: () => NOW,
    checkEvidence: source.checkEvidence,
  });
}
