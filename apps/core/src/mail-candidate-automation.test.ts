// 抽出の結果の入口から候補の保存と候補起点の自動実行をつなぐ配線（ADR 0218）。期待値は設計 11 §5・§5A・§5B と
// ADR 0146〜0149・0194・0218 の規則・理由の名前から手で書いた値。DB は実物（マイグレーションを当てた SQLite）で、
// worker の代わりに同期で命令を実行する。統合（本物の Core と模擬の提供元）は tests/integration/b13.test.mjs。
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { ExtractedRequest, ExtractionResult } from '@buddy/contracts';
import type { AnalysisState, AutoExecutionPolicy } from '@buddy/domain';
import {
  applyMigrations,
  executeCandidateOp,
  executeCommand,
  initStoreGeneration,
  openWriteConnection,
  readAutoExecutionState,
} from '@buddy/storage';
import type {
  CandidateOp,
  DataKeyMaterial,
  DbCommand,
  DbCommandOutcome,
  SqliteDatabase,
} from '@buddy/storage';
import {
  copyMigrationsOnlyDatabase,
  sharedApiContract,
} from './api-test-support.js';
import {
  intakeMailWithAutomation,
  receivedAtLocal,
} from './mail-candidate-automation.js';
import type {
  CandidateAutomationSettings,
  MailCandidateAutomationInput,
  MailCandidateAutomationPorts,
  MailCandidateAutomationResult,
} from './mail-candidate-automation.js';
import type { MailExtractionOutcome } from './mail-extraction.js';
import type { ProviderReader } from './turn-ports.js';

const T0 = Date.parse('2030-10-05T01:00:00Z');
const KEY: DataKeyMaterial = { keyId: 'k-test', key: randomBytes(32) };
const ACCOUNT = 'a2000000-0000-4000-8000-000000000001';
const ENTITY = 'b1000000-0000-4000-8000-000000000001';
const GROUP = 'c1000000-0000-4000-8000-000000000001';
const HASH = 'd'.repeat(64);
const GENERATION = '00000000-0000-4000-8000-0000000000ff';
const SEGMENT = { segment_id: 'seg-1', segment_generation: '3' };

const TASK_ON: AutoExecutionPolicy = {
  policy_version: '4',
  rules: {
    'task.register': true,
    'event.create_own': false,
    'mail.apply_existing_label': false,
    'mail.save_draft': false,
  },
};

const ANALYSIS: AnalysisState = {
  group_id: GROUP,
  analysis_revision: '1',
  source_set_hash: HASH,
  published_generation: '1',
  plan_complete: true,
  sources: [{ state: 'analyzed', rule_id: null }],
  unresolved_change_count: 0,
};

function request(): ExtractedRequest {
  return {
    request_index: 0,
    kind: 'action_required',
    summary: '資料の提出',
    deadline: { kind: 'date', date: '2030-10-07', original_text: '7日まで' },
    fields: [
      {
        field: 'summary',
        status: 'explicit',
        refs: [
          {
            source_id: 'body',
            source_revision: 'rev-1',
            quote: '資料を提出してください',
            start: 0,
            end: 11,
          },
        ],
        rule_id: null,
      },
    ],
    in_quoted_text: false,
    confidence_observed: 'medium',
    addressed_to_me: true,
    from_automated_sender: false,
    request_entity_id: ENTITY,
    request_revision: '1',
  };
}

function extracted(): MailExtractionOutcome {
  const result: ExtractionResult = {
    schema: 'buddy.extraction.v2',
    source_account_id: ACCOUNT,
    thread_id: 'thread-1',
    message_id: 'msg-1',
    source_revision: 'rev-1',
    profile_id: 'a1000000-0000-4000-8000-000000000001',
    prompt_hash: 'b'.repeat(64),
    schema_hash: 'c'.repeat(64),
    requests: [request()],
    changes: [],
    completeness: {
      source_revisions: [{ source_id: 'body', source_revision: 'rev-1' }],
      unread_source_ids: [],
      truncated_source_ids: [],
    },
  };
  return {
    status: 'extraction',
    record: {
      source_account_id: ACCOUNT,
      message_id: 'msg-1',
      source_revision: 'rev-1',
      decision: 'analyzed',
      reasons: [],
      rule_id: null,
      decided_at: '2030-10-05T01:00:00Z',
    },
    extraction: {
      status: 'extracted',
      result,
      diagnostics: {} as never,
      usage: {} as never,
    },
  };
}

function input(
  over: Partial<MailCandidateAutomationInput> = {},
): MailCandidateAutomationInput {
  return {
    outcome: extracted(),
    context: {
      zone: 'Asia/Tokyo',
      received_at: '2030-10-05T00:30:00Z',
      initial_import: false,
      sender_label: null,
      related_analysis: {
        group_id: GROUP,
        analysis_revision: 1,
        source_set_hash: HASH,
        published_generation: 1,
      },
    },
    started: SEGMENT,
    analysis: { state: ANALYSIS, current_published_generation: '1' },
    permission_revision: '1',
    thread_draft_exists: false,
    ...over,
  };
}

// 許可の版だけを返す合成の提供元（用事の登録では読み書きしない）。
function permissionOnly(revision: string): ProviderReader {
  return {
    connection: () => Promise.resolve(null),
    readPermission: (accountId) =>
      Promise.resolve({
        account_id: accountId,
        permission_revision: revision,
        scopes: ['mail.read'],
      }),
    readTarget: () => Promise.resolve(null),
    listEvents: () => Promise.resolve([]),
  };
}

interface Harness {
  readonly db: SqliteDatabase;
  readonly started: string[];
  readonly state: { private: boolean; privateAfterCreate: boolean };
  run(
    settings: CandidateAutomationSettings,
    value?: MailCandidateAutomationInput,
    options?: {
      readonly provider?: ProviderReader | null;
      readonly dataKey?: DataKeyMaterial | null;
    },
  ): Promise<MailCandidateAutomationResult>;
}

async function withHarness(body: (h: Harness) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'buddy-mail-automation-'));
  const db = openWriteConnection(
    copyMigrationsOnlyDatabase(join(dir, 'buddy.sqlite')),
    { platform: 'macos' },
  );
  try {
    applyMigrations(db);
    initStoreGeneration(db, GENERATION);
    db.exec(
      "INSERT INTO connections VALUES ('c-1', 'google', NULL, 'keystore:c-1', 'active', 'read', '[]', '{}', 1, 1)",
    );
    db.prepare(
      "INSERT INTO sync_scopes (scope_id, connection_id, scope_revision, active_generation, executor_generation) VALUES ('sc-1', 'c-1', 1, 1, 0)",
    ).run();
    db.prepare(
      "INSERT INTO source_items (provider, account_id, remote_id, source_revision, scope_id, published_generation, fetched_at, body_blob_id) VALUES ('google', ?, 'msg-1', 'rev-1', 'sc-1', 1, ?, NULL)",
    ).run(ACCOUNT, T0);
    db.prepare(
      "INSERT INTO request_entities (request_entity_id, source_account_id, thread_id, origin_message_id, request_revision, state, recreation_suppressed, summary_blob_id, created_at, delete_at) VALUES (?, ?, 'thread-1', 'msg-1', 1, 'active', 0, NULL, ?, NULL)",
    ).run(ENTITY, ACCOUNT, T0);
    db.prepare(
      "INSERT INTO related_analyses (group_id, analysis_revision, source_set_hash, published_generation, plan_complete, status) VALUES (?, 1, ?, 1, 1, 'ready')",
    ).run(GROUP, HASH);
    const started: string[] = [];
    const state = { private: false, privateAfterCreate: false };
    const sha256Hex = (material: string): string =>
      createHash('sha256').update(material).digest('hex');
    const harness: Harness = {
      db,
      started,
      state,
      run: (settings, value = input(), options = {}) => {
        const ports: MailCandidateAutomationPorts = {
          intake: {
            client: {
              candidate: ((op: CandidateOp) => {
                const outcome = executeCandidateOp(db, op, {
                  platform: 'macos',
                  halted: false,
                }).result;
                // 候補を保存した直後に記録しない会話に入った（状況づくり）。
                if (state.privateAfterCreate) state.private = true;
                return Promise.resolve(outcome);
              }) as never,
            },
            sha256Hex,
            newId: randomUUID,
            now: () => '2030-10-05T01:00:05Z',
            storage: {
              privateConversation: () => state.private,
              origin: () => SEGMENT,
            },
          },
          automation: {
            store: {
              query: async (query) =>
                readAutoExecutionState(db, query.candidate_id),
              submit: (command: DbCommand) => {
                const result = executeCommand(db, command, {
                  now: T0,
                  platform: 'macos',
                  storeGeneration: GENERATION,
                });
                const outcome = (
                  result.outcome.outcome === 'durable'
                    ? { ...result.outcome, dispatch_permit: null }
                    : result.outcome
                ) as DbCommandOutcome;
                return {
                  received: Promise.resolve(true),
                  result: Promise.resolve(outcome),
                };
              },
            },
            contract: sharedApiContract(),
            task: { list_id: 'inbox', permission_revision: '0' },
            sha256Hex,
            newId: randomUUID,
            now: () => new Date(T0).toISOString(),
            provider:
              options.provider === undefined
                ? permissionOnly('1')
                : options.provider,
            retention: {
              ready: async () => {},
              gate: () => ({
                search: true,
                cloud_send: true,
                auto_use: true,
                reasons: [],
                use_blocked: [],
              }),
              lease: () => () => {},
            },
            afterApproval: (operationId) => {
              started.push(operationId);
            },
          },
          dataKey: () =>
            Promise.resolve(
              options.dataKey === undefined ? KEY : options.dataKey,
            ),
          settings,
        };
        return intakeMailWithAutomation(ports, value);
      },
    };
    await body(harness);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

// [操作, 判定, 理由, 結果の種類] を並べる。
function rows(result: MailCandidateAutomationResult): unknown[] {
  assert.equal(result.status, 'done');
  if (result.status !== 'done') return [];
  return result.automation.map((item) =>
    item.kind === 'skipped'
      ? ['skipped', item.reasons]
      : item.result.results.map((r) => [
          r.operation,
          r.decision,
          r.reason_codes,
          r.outcome.kind,
        ]),
  );
}

const count = (db: SqliteDatabase, sql: string): number =>
  (db.prepare(sql).get() as { n: number }).n;

test('新しく作った候補を判定表へ渡し、方針で有効な用事だけを方針による自動承認で作って実行を始める', async () => {
  await withHarness(async (h) => {
    const result = await h.run({ policy: TASK_ON });
    assert.deepEqual(rows(result), [
      [
        ['create_task', 'auto_eligible', [], 'created'],
        [
          'create_event',
          'notice_only',
          [
            'policy_disabled',
            'deadline_not_instant',
            'confidence_not_high',
            'own_calendar_not_selected',
          ],
          'not_eligible',
        ],
        [
          'label_mail',
          'notice_only',
          ['policy_disabled', 'label_not_assigned', 'label_provider_unknown'],
          'not_eligible',
        ],
        [
          'draft_reply',
          'notice_only',
          ['policy_disabled', 'not_reply_required'],
          'not_eligible',
        ],
      ],
    ]);
    assert.equal(h.started.length, 1);
    assert.deepEqual(
      h.db
        .prepare(
          'SELECT o.kind AS kind, a.route AS route, a.candidate_id IS NOT NULL AS linked FROM operations o JOIN approvals a ON a.operation_id = o.operation_id',
        )
        .all()
        .map((r) => ({ ...(r as object) })),
      [{ kind: 'task.create', route: 'policy_auto', linked: 1 }],
    );
    // 同じメールの取り込み直し（再同期）は、すでにある候補なので判定しない。
    const again = await h.run({ policy: TASK_ON });
    assert.equal(again.status, 'done');
    if (again.status === 'done') {
      assert.deepEqual(
        again.intake.status === 'persisted'
          ? again.intake.results.map((r) => r.outcome)
          : [],
        ['duplicate'],
      );
      assert.deepEqual(again.automation, []);
    }
    assert.equal(h.started.length, 1);
    assert.equal(count(h.db, 'SELECT count(*) AS n FROM operations'), 1);
  });
});

test('製品の既定（方針を渡さない）では、候補だけを作り、どの操作も作らない', async () => {
  await withHarness(async (h) => {
    const result = await h.run({});
    assert.deepEqual(rows(result)[0], [
      ['create_task', 'notice_only', ['policy_disabled'], 'not_eligible'],
      [
        'create_event',
        'notice_only',
        [
          'policy_disabled',
          'deadline_not_instant',
          'confidence_not_high',
          'own_calendar_not_selected',
        ],
        'not_eligible',
      ],
      [
        'label_mail',
        'notice_only',
        ['policy_disabled', 'label_not_assigned', 'label_provider_unknown'],
        'not_eligible',
      ],
      [
        'draft_reply',
        'notice_only',
        ['policy_disabled', 'not_reply_required'],
        'not_eligible',
      ],
    ]);
    assert.equal(
      count(h.db, 'SELECT count(*) AS n FROM notification_candidates'),
      1,
    );
    assert.equal(count(h.db, 'SELECT count(*) AS n FROM operations'), 0);
  });
});

test('本人が割り当てたラベルは、ラベルの行の割り当てと元サービスに入る', async () => {
  await withHarness(async (h) => {
    const result = await h.run({
      labelFor: (accountId) =>
        accountId === ACCOUNT ? { provider: 'mock', label_id: 'L1' } : null,
    });
    assert.deepEqual((rows(result)[0] as unknown[][])[2], [
      'label_mail',
      'notice_only',
      ['policy_disabled'],
      'not_eligible',
    ]);
  });
});

test('関連解析の計画が無い取り込みでは判定せず、候補だけを作る', async () => {
  await withHarness(async (h) => {
    const result = await h.run({ policy: TASK_ON }, input({ analysis: null }));
    assert.deepEqual(rows(result), [['skipped', ['related_analysis_missing']]]);
    assert.equal(
      count(h.db, 'SELECT count(*) AS n FROM notification_candidates'),
      1,
    );
    assert.equal(count(h.db, 'SELECT count(*) AS n FROM operations'), 0);
  });
});

test('抽出に使った許可の版が今の版と違う・提供元が読めないときは保留にし、作らない', async () => {
  await withHarness(async (h) => {
    const changed = await h.run({ policy: TASK_ON }, input(), {
      provider: permissionOnly('2'),
    });
    assert.deepEqual((rows(changed)[0] as unknown[][])[0], [
      'create_task',
      'hold',
      ['permission_changed'],
      'not_eligible',
    ]);
  });
  await withHarness(async (h) => {
    const missing = await h.run({ policy: TASK_ON }, input(), {
      provider: null,
    });
    assert.deepEqual((rows(missing)[0] as unknown[][])[0], [
      'create_task',
      'hold',
      ['permission_changed'],
      'not_eligible',
    ]);
    assert.equal(count(h.db, 'SELECT count(*) AS n FROM operations'), 0);
  });
});

test('候補を保存した後に記録しない会話に入ったら、判定しない', async () => {
  await withHarness(async (h) => {
    h.state.privateAfterCreate = true;
    const result = await h.run({ policy: TASK_ON });
    assert.deepEqual(rows(result), [['skipped', ['storage_boundary_changed']]]);
    assert.equal(count(h.db, 'SELECT count(*) AS n FROM operations'), 0);
  });
});

test('許可の版は判定する候補があるときだけ 1 回読み、すでにある候補だけの取り込みでは提供元を読まない', async () => {
  await withHarness(async (h) => {
    let reads = 0;
    const base = permissionOnly('1');
    const provider: ProviderReader = {
      ...base,
      readPermission: (accountId) => {
        reads += 1;
        return base.readPermission(accountId);
      },
    };
    await h.run({ policy: TASK_ON }, input(), { provider });
    assert.equal(reads, 1);
    await h.run({ policy: TASK_ON }, input(), { provider });
    assert.equal(reads, 1);
  });
});

test('データ鍵が読めなければ、候補も作らない', async () => {
  await withHarness(async (h) => {
    const result = await h.run({ policy: TASK_ON }, input(), {
      dataKey: null,
    });
    assert.deepEqual(result, {
      status: 'skipped',
      reason: 'data_key_unavailable',
    });
    assert.equal(
      count(h.db, 'SELECT count(*) AS n FROM notification_candidates'),
      0,
    );
  });
});

test('受信時刻は本人のタイムゾーンの地域日時にし、読めなければ null', () => {
  assert.equal(
    receivedAtLocal('2030-10-05T01:00:00Z', 'Asia/Tokyo'),
    '2030-10-05T10:00:00',
  );
  assert.equal(receivedAtLocal('2030-10-05 01:00', 'Asia/Tokyo'), null);
  assert.equal(receivedAtLocal('2030-10-05T01:00:00Z', 'Not/AZone'), null);
});
