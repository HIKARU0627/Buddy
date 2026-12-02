// B13 の統合の共通部品（ADR 0218）。製品の src を直接 import せず、ビルド済みの部品を使う。
// - 本物の Core（startEventCore: HTTPS・WSS・実行担当・保存期限の掃除・安全停止の知らせ・一時ディレクトリの DB と
//   DB worker）に、packages/connectors の模擬の提供元（127.0.0.1 の HTTP、状態は Core と別のディレクトリ）を
//   アダプター（mockMailPorts）でつなぐ。
// - 抽出の結果は Core の入口（handle.candidateIntake.mail）へ入れる。製品の抽出の流れ・メールの同期・依頼 ID の保存・
//   関連解析の保存はまだ無い（U546・U283）ので、同期したメールの元情報の行・依頼の行・関連解析の行は試験が SQL で置く
//   （状況づくり。判定・照合・作成・実行・取り消しの処理は製品のまま）。
// - 期待値は b13-expectations.json に手で書いた値だけを使い、実装の関数から作らない。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  FaultInjector,
  SYNTHETIC_ACCOUNT_ID,
  createMockProvider,
} from '../../packages/connectors/dist/testing.js';
import { createMockMailConnector } from '../../packages/connectors/dist/index.js';
import { mockMailPorts } from '../../apps/core/dist/mock-mail-ports.js';
import {
  bootstrap,
  getJson,
  insertDevice,
  openStream,
  postJson,
  startEventCore,
} from '../../apps/core/dist/event-test-support.js';
import { withTimeout } from '../../apps/core/dist/api-test-support.js';

const Database = createRequire(
  new URL('../../packages/storage/package.json', import.meta.url),
)('better-sqlite3');

export const specification = JSON.parse(
  readFileSync(new URL('./b13-expectations.json', import.meta.url), 'utf8'),
);

export const ACCOUNT = SYNTHETIC_ACCOUNT_ID;
export const ZONE = 'Asia/Tokyo';
export const LABEL_ID = 'b13-follow-up';
export const REPLY_BODY = '（合成）確認しました。後ほど連絡します。';
export const SCREEN = { 'buddy-input-origin': 'screen' };
// 試験の提供元の口の時間切れ（openWorld の説明を参照）。
const PROVIDER_TIMEOUT_MS = 30_000;
// 同期したメールの元情報の行が属する取得集合（状況づくり）。
const CONNECTION_ID = '00000000-0000-4000-8000-0000000b1301';
const SCOPE_ID = 'b13-scope-mail';
const HASH = 'e'.repeat(64);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// 方針（D6 の 4 種類）。試験が有効にする規則だけ true。
export function policyOf(rules) {
  return {
    policy_version: '7',
    rules: {
      'task.register': rules.includes('task.register'),
      'event.create_own': rules.includes('event.create_own'),
      'mail.apply_existing_label': rules.includes('mail.apply_existing_label'),
      'mail.save_draft': rules.includes('mail.save_draft'),
    },
  };
}

// 順序だけを固定する PRNG（b04・b11 と同じ）。資格情報・鍵・ID の乱数を予測可能にしない。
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

// 合成のメールの ID（模擬の提供元の状態と、同期したメールの元情報の行に同じ値を置く）。
export const mailId = (n) => `b13-mail-${String(n).padStart(2, '0')}`;

// 模擬の提供元の最初の状態（seedState と同じ形に、合成のメールを足す）。実メールは使わない。
export function providerState(mailCount) {
  const mails = {};
  for (let n = 1; n <= mailCount; n += 1) {
    const id = mailId(n);
    mails[id] = {
      remote_id: id,
      source_revision: 'r1',
      mailbox: 'INBOX',
      labels: [],
      subject: `（合成）書類の提出のお願い ${String(n)}`,
      from: 'synthetic-sender@example.com',
      received_at: '2026-10-04T18:30:00+09:00',
    };
  }
  return {
    schema: 'buddy.mock-provider.v1',
    permission: {
      account_id: ACCOUNT,
      account_label: 'synthetic-user@example.com',
      permission_revision: '1',
      scopes: [
        'mail.read',
        'calendar.read',
        'mail.labels.change',
        'mail.drafts.create',
        'mail.drafts.send',
        'mail.drafts.delete',
      ],
    },
    mails,
    events: [],
    drafts: {},
    state_changes: 0,
    next_draft: 1,
    next_receive_order: 1,
    receipts: [],
  };
}

// 本人のタイムゾーン（Asia/Tokyo）の日付（YYYY-MM-DD）。days 日後。
export function tokyoDate(at, days = 0) {
  const shifted = new Date(at + days * DAY + 9 * 60 * MINUTE);
  return shifted.toISOString().slice(0, 10);
}

export function withDb(dataDir, body, readonly = false) {
  const db = new Database(join(dataDir, 'buddy.sqlite'), { readonly });
  try {
    db.pragma('busy_timeout = 5000');
    return body(db);
  } finally {
    db.close();
  }
}

// 抽出の依頼（ExtractionResult v2 の requests[] の 1 件）。根拠は件名・本文の位置。
export function extractedRequest({
  index = 0,
  entity,
  revision = '1',
  kind = 'action_required',
  summary = '（合成）書類を提出する',
  deadline,
  confidence = 'medium',
  fields,
  inQuoted = false,
}) {
  return {
    request_index: index,
    kind,
    summary,
    deadline,
    fields: fields ?? [
      {
        field: 'summary',
        status: 'explicit',
        refs: [
          {
            source_id: 'body',
            source_revision: 'r1',
            quote: '書類を提出してください',
            start: 0,
            end: 11,
          },
        ],
        rule_id: null,
      },
    ],
    in_quoted_text: inQuoted,
    confidence_observed: confidence,
    addressed_to_me: true,
    from_automated_sender: false,
    request_entity_id: entity,
    request_revision: revision,
  };
}

// 抽出の入口の結果（MailExtractionOutcome の extraction）。
export function extractionOutcome({
  message,
  requests,
  changes = [],
  unread = [],
  truncated = [],
}) {
  const result = {
    schema: 'buddy.extraction.v2',
    source_account_id: ACCOUNT,
    thread_id: `thread-${message}`,
    message_id: message,
    source_revision: 'r1',
    profile_id: '00000000-0000-4000-8000-0000000b13a1',
    prompt_hash: 'b'.repeat(64),
    schema_hash: 'c'.repeat(64),
    requests,
    changes,
    completeness: {
      source_revisions: [{ source_id: 'body', source_revision: 'r1' }],
      unread_source_ids: unread,
      truncated_source_ids: truncated,
    },
  };
  return {
    status: 'extraction',
    record: {
      source_account_id: ACCOUNT,
      message_id: message,
      source_revision: 'r1',
      decision: 'analyzed',
      reasons: [],
      rule_id: null,
      decided_at: new Date().toISOString(),
    },
    extraction: {
      status: 'extracted',
      result,
      diagnostics: {},
      usage: {},
    },
  };
}

// 判定の結果を、ID を含まない形に並べる（[操作, 判定, 理由, 結果の種類, 保存層の理由]）。
export function summarizeAutomation(result) {
  assert.equal(result.status, 'done', JSON.stringify(result));
  return result.automation.map((item) =>
    item.kind === 'skipped'
      ? { kind: 'skipped', reasons: [...item.reasons] }
      : {
          kind: 'judged',
          results: item.result.results.map((r) => [
            r.operation,
            r.decision,
            [...r.reason_codes],
            r.outcome.kind,
            ...(r.outcome.kind === 'rejected' ||
            r.outcome.kind === 'not_created'
              ? [[...r.outcome.reasons]]
              : []),
          ]),
        },
  );
}

// 最後に起動した Core の DB の版（証拠の db_version）。
export const lastDbVersion = { value: null };

// 1 回のケースの世界。
export async function openWorld(t, { automation = undefined, mails = 4 } = {}) {
  const base = await mkdtemp(join(tmpdir(), 'buddy-b13-'));
  const providerDir = join(base, 'provider');
  await mkdir(providerDir, { recursive: true });
  await writeFile(
    join(providerDir, 'provider.json'),
    `${JSON.stringify(providerState(mails))}\n`,
  );
  const injector = new FaultInjector();
  const provider = await createMockProvider({ dir: providerDir, injector });
  // 模擬の提供元は Core と同じプロセス（同じイベントループ）で動くので、遅い実行機では Core の処理の間に応答が遅れ、
  // 既定の 5 秒で読み取りが時間切れになることがある（macOS の CI で、ラベルの操作が connection_unavailable で作られ
  // なかった）。読み取りの失敗で作らないのは製品の安全側の動きで、このケースの観測の対象ではないので、試験の口の
  // 時間切れを延ばす。時間切れを起こすケースは無い（応答を落とすのは提供元の故障の注入で、時計に依存しない）。
  const read = createMockMailConnector({
    baseUrl: provider.url,
    timeoutMs: PROVIDER_TIMEOUT_MS,
  });
  const write = createMockMailConnector({
    baseUrl: provider.url,
    timeoutMs: PROVIDER_TIMEOUT_MS,
  });
  const ports = mockMailPorts({ accountId: ACCOUNT, read, write });
  const logs = [];
  const w = {
    base,
    provider,
    injector,
    logs,
    // 本人の操作として提供元へ送る口（状況づくり。Core は使わない）。
    userWrite: createMockMailConnector({
      baseUrl: provider.url,
      timeoutMs: PROVIDER_TIMEOUT_MS,
    }),
    core: null,
    device: null,
    scope: null,
    stream: null,
    seeded: new Set(),
    groups: new Map(),
    // 関連解析の集合の ID（メールごと。UUID の形）。
    groupOf(message) {
      if (!w.groups.has(message)) w.groups.set(message, randomUUID());
      return w.groups.get(message);
    },
    async start(previous = null) {
      w.core = await startEventCore(t, {
        ...(previous === null
          ? {}
          : { dataDir: previous.dataDir, tlsKeyStore: previous.tlsKeyStore }),
        log: (message) => logs.push(String(message)),
        turns: {
          provider: ports.reader,
          writer: ports.writer,
          faults: injector,
          utcOffset: '+09:00',
          ...(automation === undefined
            ? {}
            : { candidateAutomation: automation }),
        },
      });
      lastDbVersion.value = String(w.core.handle.store.schemaVersion);
      if (w.device === null) w.device = await insertDevice(w.core.handle.store);
      w.scope = await bootstrap(w.core, w.device);
      if (previous === null) w.seedSync();
      return w.core;
    },
    async restart() {
      const previous = w.core;
      await w.closeStream();
      await previous.handle.stop('test');
      await w.start(previous);
    },
    sql(body) {
      return withDb(w.core.dataDir, body);
    },
    read(body) {
      return withDb(w.core.dataDir, body, true);
    },
    // 同期したメールの取得集合（状況づくり）。製品のメールの同期はこの組み立てに無い。
    seedSync() {
      w.sql((db) => {
        db.prepare(
          "INSERT INTO connections (connection_id, provider, account_blob_id, credential_ref, status, access, granted_scopes, targets, permission_revision, scope_revision) VALUES (?, 'google', NULL, 'keystore:b13', 'active', 'read_write', '[]', '{}', 1, 1)",
        ).run(CONNECTION_ID);
        db.prepare(
          'INSERT INTO sync_scopes (scope_id, connection_id, scope_revision, active_generation, executor_generation) VALUES (?, ?, 1, 1, 0)',
        ).run(SCOPE_ID, CONNECTION_ID);
      });
    },
    // 同期したメールの元情報・抽出の依頼・関連解析の行（状況づくり。U283・U546）。
    seedMail({
      message,
      entities,
      analysis = 'ready',
      entityState = 'active',
    }) {
      w.sql((db) => {
        if (!w.seeded.has(message)) {
          db.prepare(
            "INSERT INTO source_items (provider, account_id, remote_id, source_revision, scope_id, published_generation, fetched_at, body_blob_id) VALUES ('google', ?, ?, 'r1', ?, 1, ?, NULL)",
          ).run(ACCOUNT, message, SCOPE_ID, Date.now());
          w.seeded.add(message);
        }
        for (const entity of entities) {
          const found = db
            .prepare(
              'SELECT 1 FROM request_entities WHERE request_entity_id = ?',
            )
            .get(entity.id);
          if (found === undefined)
            db.prepare(
              'INSERT INTO request_entities (request_entity_id, source_account_id, thread_id, origin_message_id, request_revision, state, recreation_suppressed, summary_blob_id, created_at, delete_at) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, NULL)',
            ).run(
              entity.id,
              ACCOUNT,
              `thread-${message}`,
              message,
              Number(entity.revision ?? '1'),
              entityState,
              Date.now(),
            );
          else
            db.prepare(
              'UPDATE request_entities SET request_revision = ?, state = ? WHERE request_entity_id = ?',
            ).run(Number(entity.revision ?? '1'), entityState, entity.id);
        }
        db.prepare(
          'INSERT OR IGNORE INTO related_analyses (group_id, analysis_revision, source_set_hash, published_generation, plan_complete, status) VALUES (?, 1, ?, 1, ?, ?)',
        ).run(
          w.groupOf(message),
          HASH,
          analysis === 'ready' ? 1 : 0,
          analysis === 'ready' ? 'ready' : 'pending',
        );
      });
    },
    // 抽出の結果を Core の入口へ入れ、実行担当が止まるまで待つ。
    async intake({
      message,
      requests,
      changes = [],
      unread = [],
      truncated = [],
      initialImport = false,
      analysis = 'ready',
      plan = 'given',
      permission = '1',
      wait = true,
    }) {
      const handle = w.core.handle;
      assert(handle.candidateIntake !== null);
      const origin = handle.storage.origin();
      const result = await handle.candidateIntake.mail({
        outcome: extractionOutcome({
          message,
          requests,
          changes,
          unread,
          truncated,
        }),
        context: {
          zone: ZONE,
          received_at: new Date(Date.now() - MINUTE)
            .toISOString()
            .replace(/\.\d{3}Z$/u, 'Z'),
          initial_import: initialImport,
          sender_label: '合成の差出人',
          related_analysis: {
            group_id: w.groupOf(message),
            analysis_revision: 1,
            source_set_hash: HASH,
            published_generation: 1,
          },
        },
        started: {
          segment_id: origin.segment_id,
          segment_generation: origin.segment_generation,
        },
        analysis:
          plan === 'missing'
            ? null
            : {
                state: {
                  group_id: w.groupOf(message),
                  analysis_revision: '1',
                  source_set_hash: HASH,
                  published_generation: '1',
                  plan_complete: analysis === 'ready',
                  sources: [
                    {
                      state: analysis === 'ready' ? 'analyzed' : 'pending',
                      rule_id: null,
                    },
                  ],
                  unresolved_change_count: 0,
                },
                current_published_generation: '1',
              },
        permission_revision: permission,
        thread_draft_exists: false,
      });
      if (wait) await w.idle();
      return result;
    },
    async idle() {
      await withTimeout(w.core.handle.runner.idle(), 20_000, 'runner idle');
    },
    get: (path) => getJson(w.core, w.device, path),
    post: (path, body) =>
      postJson(
        w.core,
        w.device,
        path,
        { request_id: randomUUID(), command_scope_id: w.scope, ...body },
        SCREEN,
      ),
    async autoActions() {
      const response = await w.get('/v1/auto-actions');
      assert.equal(response.status, 200, response.text);
      return response.json;
    },
    async undo(operationId) {
      const list = await w.autoActions();
      const item = list.items.find((i) => i.operation_id === operationId);
      assert(item, `一覧に ${operationId} が無い`);
      const response = await w.post(`/v1/auto-actions/${operationId}/undo`, {
        expected_state_revision: item.state_revision,
      });
      await w.idle();
      return response;
    },
    async resume() {
      const list = await w.autoActions();
      const response = await w.post('/v1/safety/resume', {
        expected_safety_revision: list.safety.safety_revision,
      });
      return response;
    },
    // 端末の購読（WSS）。安全停止の知らせを数える。
    async openStream() {
      const snapshot = await w.get('/v1/snapshot');
      assert.equal(snapshot.status, 200, snapshot.text);
      w.stream = openStream(
        t,
        w.core,
        w.device,
        String(snapshot.json?.['event_cursor']),
      );
      assert.deepEqual(await w.stream.opened, { ok: true });
      for (
        let i = 0;
        i < 300 && w.core.handle.notices.listenerCount < 1;
        i += 1
      )
        await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(w.core.handle.notices.listenerCount, 1);
      return w.stream;
    },
    safetyNotices() {
      return (w.stream?.messages ?? []).filter(
        (m) =>
          m.type === 'notice' && m.notice?.schema === 'buddy.safety-notice.v1',
      ).length;
    },
    async closeStream() {
      if (w.stream === null) return;
      const stream = w.stream;
      w.stream = null;
      stream.close();
      await stream.closed;
    },
    async close() {
      await w.closeStream().catch(() => undefined);
      await w.core?.handle.stop('test').catch(() => undefined);
      await provider.close();
      await rm(base, { recursive: true, force: true });
    },
  };
  return w;
}

// DB の観測（SQL で直接読む）。本文・鍵・ID の乱数は含めない。
export function observeDb(w) {
  return w.read((db) => {
    const operations = db
      .prepare(
        `SELECT o.kind AS kind, o.state AS state, a.route AS route
           FROM operations o LEFT JOIN approvals a ON a.operation_id = o.operation_id
          ORDER BY o.kind, o.state`,
      )
      .all()
      .map((r) => [r.kind, r.state, r.route]);
    const breaker = db
      .prepare('SELECT state, stop_reason FROM safety_breaker')
      .get();
    const policyWindow = db
      .prepare(
        "SELECT coalesce(sum(count), 0) AS n FROM safety_window_counts WHERE scope_key = 'policy_auto'",
      )
      .get().n;
    const targetWindows = db
      .prepare(
        "SELECT count, scope_key FROM safety_window_counts WHERE scope_key <> 'policy_auto' ORDER BY count",
      )
      .all()
      .map((r) => r.count);
    return {
      operations,
      candidates: db
        .prepare('SELECT count(*) AS n FROM notification_candidates')
        .get().n,
      once_records: db
        .prepare(
          'SELECT operation_kind FROM request_entity_operations ORDER BY operation_kind',
        )
        .all()
        .map((r) => r.operation_kind),
      auto_actions: db
        .prepare('SELECT action_kind FROM auto_actions ORDER BY action_kind')
        .all()
        .map((r) => r.action_kind),
      undo_records: db
        .prepare('SELECT status FROM undo_records ORDER BY status')
        .all()
        .map((r) => r.status),
      tasks: db
        .prepare('SELECT status FROM tasks ORDER BY status')
        .all()
        .map((r) => r.status),
      safety:
        breaker === undefined
          ? { state: 'running', stop_reason: null }
          : { state: breaker.state, stop_reason: breaker.stop_reason },
      policy_window: policyWindow,
      target_windows: targetWindows,
    };
  });
}

// 模擬の提供元の真の結果（受信の記録の経路・適用の数・ラベル・下書き）。本文は載せない。
export function observeProvider(provider) {
  const truth = provider.truth;
  const snapshot = truth.snapshot();
  const labels = {};
  for (const mail of Object.values(snapshot.mails))
    if (mail.labels.length > 0)
      labels[mail.remote_id] = [...mail.labels].sort();
  return {
    requests: truth.requestCount(),
    state_changes: truth.stateChangeCount(),
    // 同じ取り込みの操作は並んで実行されるので、受けた順ではなく並べ替えて比べる。
    routes: truth
      .receipts()
      .map((r) => [r.route, r.applied_change !== null])
      .sort((a, b) => (a.join() < b.join() ? -1 : a.join() > b.join() ? 1 : 0)),
    labels,
    drafts: Object.values(snapshot.drafts).map((d) => ({
      in_reply_to: d.in_reply_to,
      status: d.status,
      revision: d.revision,
      to: d.to,
      body_matches: d.body === REPLY_BODY,
    })),
  };
}

export { randomUUID };
