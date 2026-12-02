// 忘却の transaction（ADR 0054、マイグレーション 0012）: 台帳の行と連鎖の hash、派生の閉包による物理削除、「〇〇を忘れて」
// の発言の削除、進行中の操作への送出禁止の印（状態・承認・試行は変えず、再送もしない）、計画が古いときの拒否、遅れて
// 届いた結果の拒否（memory.save の最後の保証）。期待値は手で書いた（連鎖の hash の求め方は forget-test-support.ts）。

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { ForgetGraph, ForgetNode, MemorySource } from '@buddy/domain';
import type {
  DbCommand,
  ForgetApplyValue,
  ForgetLedgerExport,
  LedgerChainEntry,
  MemoryOp,
} from './index.js';
import type { SqliteDatabase } from './connection.js';
import {
  LEDGER_ZERO_HASH,
  applyRestoreLedger,
  executeCandidateOp,
  exportForgetLedger,
  ledgerEntryHash,
  openWriteConnection,
  readLedgerId,
  restoreClosure,
  restoreSourceHmac,
} from './index.js';
import {
  DIRECTIVE,
  DK_M,
  DK_M2,
  DK_OTHER,
  ENTRY_1,
  ENTRY_2,
  HASH_1,
  HASH_2,
  HMACS,
  H_T_OTHER,
  H_T_SRC,
  LEDGER_ID,
  M,
  M2,
  M_OTHER,
  NOW_1,
  OP_DISP,
  OP_DONE,
  OP_RET,
  S,
  T_INST,
  T_OTHER,
  T_SRC,
  count,
  edge,
  forgetM,
  forgetOther,
  insertMemory,
  memoryOp,
  ok,
  planFor,
  reasons,
  run,
  value,
  withWorld,
  SETTINGS_REVISION,
} from './forget-test-support.js';
import {
  cancelCommand,
  prepareCommand,
  resultCommand,
  sealedIntent,
} from './operation-test-support.js';

test('forget: one transaction writes the ledger row and items, deletes the closure, the instruction turn and marks in-flight operations', async () => {
  await withWorld((db) => {
    // 計画は、指示の発言 T_INST から作った本人の指示 DIRECTIVE を「消える指示」として別に示す（U112）。
    const preview = planFor(db, { source_kind: 'memory', source_id: M }, T_INST)
      .plan as { user_directives: string[]; deletions: unknown[] };
    assert.deepEqual(preview.user_directives, [DIRECTIVE]);
    assert.ok(
      preview.deletions.some(
        (node) =>
          JSON.stringify(node) ===
          JSON.stringify({ kind: 'user_directive', id: DIRECTIVE }),
      ),
    );
    const result = value<ForgetApplyValue>(forgetM(db));
    assert.deepEqual(result, {
      forgetting_generation: '1',
      entry_id: ENTRY_1,
      entry_hash: HASH_1,
      ledger_id: LEDGER_ID,
      deleted: {
        intent_shadow: 1,
        notification_candidate: 1,
        session_summary: 1,
        memory: 2,
        user_directive: 1,
        turn: 1,
      },
      purged_operations: [OP_DONE],
      send_blocked_operations: [OP_RET, OP_DISP],
      notice: {
        forgotten: [
          { item_kind: 'memory', item_id: M },
          { item_kind: 'turn', item_id: T_INST },
        ],
        derived_from_forgotten: [{ item_kind: 'memory', item_id: M2 }],
      },
    });
    // 台帳の行と項目（本文なし。元の発言は再登録の禁止の HMAC だけ）。
    assert.deepEqual(
      db
        .prepare(
          'SELECT forgetting_generation, entry_id, recorded_at, entry_hash, item_count FROM forget_ledger',
        )
        .all(),
      [
        {
          forgetting_generation: 1,
          entry_id: ENTRY_1,
          recorded_at: NOW_1,
          entry_hash: HASH_1,
          item_count: 6,
        },
      ],
    );
    assert.deepEqual(
      db
        .prepare(
          'SELECT item_kind, item_id FROM forget_ledger_items ORDER BY item_kind, item_id',
        )
        .all(),
      [
        { item_kind: 'blocked_content', item_id: DK_M },
        { item_kind: 'blocked_content', item_id: DK_M2 },
        { item_kind: 'blocked_source', item_id: H_T_SRC },
        { item_kind: 'memory', item_id: M },
        { item_kind: 'memory', item_id: M2 },
        { item_kind: 'turn', item_id: T_INST },
      ],
    );
    assert.equal(
      db
        .prepare("SELECT value FROM schema_meta WHERE key = 'ledger_id'")
        .pluck()
        .get(),
      LEDGER_ID,
    );
    // 消えた物: 記憶 M・M2 とその暗号文・由来、気づき、影モードの記録、会話 S の要約、指示の発言と応答。
    assert.equal(
      count(
        db,
        'SELECT count(*) FROM memories WHERE memory_id IN (?, ?)',
        M,
        M2,
      ),
      0,
    );
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM sealed_blobs WHERE owner_table = 'memories' AND owner_id IN (?, ?)",
        M,
        M2,
      ),
      0,
    );
    assert.equal(
      count(
        db,
        'SELECT count(*) FROM memory_sources WHERE memory_id IN (?, ?)',
        M,
        M2,
      ),
      0,
    );
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM notification_candidates WHERE candidate_id = 'n-1'",
      ),
      0,
    );
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM sealed_blobs WHERE owner_table = 'notification_candidates'",
      ),
      0,
    );
    assert.equal(
      count(db, "SELECT count(*) FROM intent_shadow WHERE record_id = 'r-1'"),
      0,
    );
    assert.equal(
      db
        .prepare('SELECT summary_blob_id FROM sessions WHERE session_id = ?')
        .pluck()
        .get(S),
      null,
    );
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM sealed_blobs WHERE purpose = 'session_summary'",
      ),
      0,
    );
    assert.equal(
      count(db, 'SELECT count(*) FROM turns WHERE turn_id = ?', T_INST),
      0,
    );
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM sealed_blobs WHERE owner_table = 'turns' AND owner_id = ?",
        T_INST,
      ),
      0,
    );
    assert.equal(
      count(
        db,
        'SELECT count(*) FROM turn_responses WHERE turn_id = ?',
        T_INST,
      ),
      0,
    );
    // 入力の版は残り、発言への結び付けだけが外れる。指示の発言から作った本人の指示は、行も本文の暗号文も残らない（U112）。
    assert.equal(
      db
        .prepare("SELECT turn_id FROM input_snapshots WHERE input_id = 'in-1'")
        .pluck()
        .get(),
      null,
    );
    assert.equal(count(db, 'SELECT count(*) FROM user_directives'), 0);
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM sealed_blobs WHERE purpose = 'directive_text' OR owner_table = 'user_directives'",
      ),
      0,
    );
    // 消した物の系譜の辺は残らない。
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM derivations WHERE artifact_kind = 'notification_candidate'",
      ),
      0,
    );
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM derivations WHERE artifact_kind = 'operation_content' AND artifact_id = ?",
        OP_DONE,
      ),
      0,
    );
    // 残る物: 元の発言 T_SRC（再登録の禁止だけ）と、関係のない記憶・発言。
    assert.equal(
      count(
        db,
        'SELECT count(*) FROM turns WHERE turn_id IN (?, ?)',
        T_SRC,
        T_OTHER,
      ),
      2,
    );
    assert.equal(
      count(db, 'SELECT count(*) FROM memories WHERE memory_id = ?', M_OTHER),
      1,
    );
    // 終わった操作は確定内容（暗号文）だけが消え、hash と行は残る。
    assert.deepEqual(
      db
        .prepare(
          'SELECT intent_blob_id, body_deleted_at FROM operation_versions WHERE operation_id = ?',
        )
        .get(OP_DONE),
      { intent_blob_id: null, body_deleted_at: NOW_1 },
    );
    assert.equal(
      db
        .prepare('SELECT state FROM operations WHERE operation_id = ?')
        .pluck()
        .get(OP_DONE),
      'succeeded',
    );
  });
});

test('forget: in-flight operations are not deleted, not changed and not resent; only new sends are refused', async () => {
  await withWorld((db) => {
    const before = db
      .prepare(
        'SELECT operation_id, state, state_revision FROM operations WHERE operation_id IN (?, ?) ORDER BY operation_id',
      )
      .all(OP_RET, OP_DISP);
    const approvalsBefore = db
      .prepare(
        'SELECT approval_id, status FROM approvals WHERE operation_id IN (?, ?) ORDER BY approval_id',
      )
      .all(OP_RET, OP_DISP);
    const attemptsBefore = db
      .prepare(
        'SELECT attempt_id, status FROM operation_attempts WHERE operation_id IN (?, ?) ORDER BY attempt_id',
      )
      .all(OP_RET, OP_DISP);
    value(forgetM(db));
    assert.deepEqual(
      db
        .prepare(
          'SELECT operation_id, state, state_revision FROM operations WHERE operation_id IN (?, ?) ORDER BY operation_id',
        )
        .all(OP_RET, OP_DISP),
      before,
    );
    assert.deepEqual(
      db
        .prepare(
          'SELECT approval_id, status FROM approvals WHERE operation_id IN (?, ?) ORDER BY approval_id',
        )
        .all(OP_RET, OP_DISP),
      approvalsBefore,
    );
    assert.deepEqual(
      db
        .prepare(
          'SELECT attempt_id, status FROM operation_attempts WHERE operation_id IN (?, ?) ORDER BY attempt_id',
        )
        .all(OP_RET, OP_DISP),
      attemptsBefore,
    );
    // 確定内容（暗号文）は残す（終わってから J5 の削除に任せる）。
    assert.equal(
      count(
        db,
        'SELECT count(*) FROM operation_versions WHERE operation_id IN (?, ?) AND intent_blob_id IS NOT NULL',
        OP_RET,
        OP_DISP,
      ),
      2,
    );
    assert.deepEqual(
      db
        .prepare(
          'SELECT operation_id, send_blocked_generation FROM operations WHERE send_blocked_generation IS NOT NULL ORDER BY operation_id',
        )
        .all(),
      [
        { operation_id: OP_RET, send_blocked_generation: 1 },
        { operation_id: OP_DISP, send_blocked_generation: 1 },
      ],
    );
    // 承認済みの操作は準備（送出の手前）へ進めない。命令の世代を今の値にしても、DB の印が拒否する。
    const prepare = run(
      db,
      prepareCommand(OP_RET, '2', { forgetting_generation: '1' }),
      NOW_1 + 1,
    );
    assert.equal(prepare.outcome, 'rejected');
    assert.deepEqual(prepare.outcome === 'rejected' ? prepare.reasons : [], [
      'operation_send_blocked',
    ]);
    assert.throws(
      () =>
        db
          .prepare(
            "INSERT INTO approvals (approval_id, operation_id, content_version, content_hash, route, device_id, preview_id, policy_version, status, approved_at) VALUES ('ap-x', ?, 1, ?, 'screen', 'dev-1', 'pv', NULL, 'valid', 1)",
          )
          .run(OP_RET, 'a'.repeat(64)),
      /operation_send_blocked/u,
    );
    // 送出の境界を越えた操作は、結果の記録を続けられる（照合で成功を取り込む。もう一度は送らない）。
    ok(
      db,
      resultCommand(OP_DISP, '4', 'att-disp', 'reconciling', {
        forgetting_generation: '1',
      }),
      NOW_1 + 2,
    );
    ok(
      db,
      resultCommand(OP_DISP, '5', 'att-disp', 'succeeded', {
        forgetting_generation: '1',
      }),
      NOW_1 + 3,
    );
    assert.equal(
      count(
        db,
        'SELECT count(*) FROM operation_attempts WHERE operation_id = ?',
        OP_DISP,
      ),
      1,
    );
    // 印は外せない。
    assert.throws(
      () =>
        db
          .prepare(
            'UPDATE operations SET send_blocked_generation = NULL WHERE operation_id = ?',
          )
          .run(OP_RET),
      /operation_send_blocked_fixed/u,
    );
    // 本人の取消は止めない（勝手には取り消さない）。
    ok(
      db,
      cancelCommand(OP_RET, '2', { forgetting_generation: '1' }) as DbCommand,
      NOW_1 + 4,
    );
    assert.equal(
      db
        .prepare('SELECT state FROM operations WHERE operation_id = ?')
        .pluck()
        .get(OP_RET),
      'cancelled',
    );
  });
});

test('forget: a derivation written after the plan was read makes the plan stale; the new plan covers it (no closure leak)', async () => {
  await withWorld((db) => {
    const target: MemorySource = { source_kind: 'memory', source_id: M };
    const { plan, generation } = planFor(db, target, T_INST);
    // 計画を読んだ後に、M から作った派生物が増えた。
    edge(db, 'async_guard', 'g-late', 'memory', M);
    db.prepare(
      "INSERT INTO async_context_guards (guard_id, job_id, source_refs, input_id, request_revision, permission_revision, forgetting_generation, query_scopes, output_mode, output_device_id, session_epoch, related_group_id, analysis_revision, source_set_hash, published_generation, expires_at) VALUES ('g-late', 'job', '[]', NULL, NULL, 0, 0, '[]', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2000)",
    ).run();
    const stale = memoryOp(db, {
      kind: 'forget.apply',
      target,
      instruction_turn_id: T_INST,
      plan: plan as never,
      source_hmacs: HMACS,
      entry_id: ENTRY_1,
      previous_generation: generation,
      new_ledger_id: LEDGER_ID,
      now: NOW_1,
    });
    assert.deepEqual(reasons(stale), ['forget_plan_stale']);
    assert.equal(count(db, 'SELECT count(*) FROM forget_ledger'), 0);
    assert.equal(
      count(db, 'SELECT count(*) FROM memories WHERE memory_id = ?', M),
      1,
    );
    // 計画を作り直せば、増えた派生物も消える。
    value(forgetM(db));
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM async_context_guards WHERE guard_id = 'g-late'",
      ),
      0,
    );
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM derivations WHERE artifact_id = 'g-late'",
      ),
      0,
    );
  });
});

test('forget: refusals write nothing (old generation, missing HMAC, unknown target, fault before COMMIT)', async () => {
  await withWorld((db) => {
    const target: MemorySource = { source_kind: 'memory', source_id: M };
    const { plan } = planFor(db, target, T_INST);
    const base = {
      kind: 'forget.apply' as const,
      target,
      instruction_turn_id: T_INST,
      plan: plan as never,
      source_hmacs: HMACS,
      entry_id: ENTRY_1,
      previous_generation: '0',
      new_ledger_id: LEDGER_ID,
      now: NOW_1,
    };
    assert.deepEqual(
      reasons(memoryOp(db, { ...base, previous_generation: '1' })),
      ['forgetting_generation_changed'],
    );
    assert.deepEqual(reasons(memoryOp(db, { ...base, source_hmacs: [] })), [
      'source_hmac_missing',
    ]);
    // 生の ID を返す（HMAC の形でない）値は台帳に書かない。
    assert.deepEqual(
      reasons(
        memoryOp(db, {
          ...base,
          source_hmacs: HMACS.map((item) => ({
            ...item,
            hmac: item.source_id,
          })),
        }),
      ),
      ['source_hmac_malformed'],
    );
    assert.deepEqual(
      reasons(
        memoryOp(db, {
          ...base,
          target: { source_kind: 'memory', source_id: randomUUID() },
        }),
      ),
      ['target_not_found'],
    );
    const faulted = forgetM(db, () => {
      throw new Error('注入した失敗（COMMIT の前）');
    });
    assert.equal(faulted.ok, false);
    assert.equal(count(db, 'SELECT count(*) FROM forget_ledger'), 0);
    assert.equal(count(db, 'SELECT count(*) FROM forget_ledger_items'), 0);
    assert.equal(count(db, 'SELECT count(*) FROM memories'), 3);
    assert.equal(count(db, 'SELECT count(*) FROM turns'), 3);
    assert.equal(
      count(
        db,
        'SELECT count(*) FROM operations WHERE send_blocked_generation IS NOT NULL',
      ),
      0,
    );
    assert.equal(
      db
        .prepare("SELECT value FROM schema_meta WHERE key = 'ledger_id'")
        .pluck()
        .get(),
      undefined,
    );
  });
});

test('forget: the second generation chains to the first, and the export recomputes both hashes', async () => {
  await withWorld((db) => {
    value(forgetM(db));
    const second = value<ForgetApplyValue>(forgetOther(db));
    assert.equal(second.forgetting_generation, '2');
    assert.equal(second.entry_hash, HASH_2);
    // 系譜は 1 回目の値のまま（2 回目に渡した値は使わない）。
    assert.equal(second.ledger_id, LEDGER_ID);
    const exported = value<ForgetLedgerExport>(
      memoryOp(db, { kind: 'forget.ledger_export' }),
    );
    assert.deepEqual(
      exported.entries.map((item) => [
        item.entry.forgetting_generation,
        item.previous_hash,
        item.entry_hash,
      ]),
      [
        ['1', '0'.repeat(64), HASH_1],
        ['2', HASH_1, HASH_2],
      ],
    );
    assert.deepEqual(exported.head, {
      forgetting_generation: '2',
      entry_hash: HASH_2,
    });
    assert.deepEqual(exported.entries[1]?.entry, {
      schema: 'buddy.forget-ledger.v1',
      entry_id: ENTRY_2,
      forgetting_generation: '2',
      recorded_at: '2031-01-03T00:00:00.000Z',
      forgotten: [{ source_kind: 'memory', source_id: M_OTHER }],
      blocked_source_hmacs: [H_T_OTHER],
      blocked_content_keys: [DK_OTHER],
    });
  });
});

test('0012: ledger rows and items are append-only and sealed by item_count', async () => {
  await withWorld((db) => {
    value(forgetM(db));
    assert.throws(
      () => db.prepare('DELETE FROM forget_ledger_items').run(),
      /forget_ledger_append_only/u,
    );
    assert.throws(
      () => db.prepare("UPDATE forget_ledger_items SET item_id = 'x'").run(),
      /forget_ledger_append_only/u,
    );
    // 書いた後に項目を足して、連鎖の hash と食い違わせない。
    assert.throws(
      () =>
        db
          .prepare(
            "INSERT INTO forget_ledger_items VALUES (1, 'blocked_content', ?)",
          )
          .run('e1'.repeat(32)),
      /forget_ledger_items_sealed/u,
    );
    // 台帳の欄に文を入れない。
    assert.throws(
      () =>
        db
          .prepare('INSERT INTO forget_ledger VALUES (2, ?, 1, ?, 1)')
          .run(randomUUID(), 'a'.repeat(64)) &&
        db
          .prepare(
            "INSERT INTO forget_ledger_items VALUES (2, 'turn', 'Forget.')",
          )
          .run(),
      /forget_ledger_item_shape/u,
    );
  });
  await withWorld((db) => {
    // hash と項目の数のない行は書けない・同じ entry_id で置き換えない・系譜は変えない。
    assert.throws(
      () =>
        db
          .prepare(
            'INSERT INTO forget_ledger (forgetting_generation, entry_id, recorded_at) VALUES (1, ?, 1)',
          )
          .run(randomUUID()),
      /forget_ledger_hash_required/u,
    );
    value(forgetM(db));
    assert.throws(
      () =>
        db
          .prepare(
            'INSERT OR REPLACE INTO forget_ledger VALUES (2, ?, 1, ?, 1)',
          )
          .run(ENTRY_1, 'a'.repeat(64)),
      /forget_ledger_append_only/u,
    );
    assert.throws(
      () =>
        db
          .prepare("UPDATE schema_meta SET value = ? WHERE key = 'ledger_id'")
          .run(randomUUID()),
      /ledger_id_fixed/u,
    );
    assert.throws(
      () => db.prepare("DELETE FROM schema_meta WHERE key = 'ledger_id'").run(),
      /ledger_id_fixed/u,
    );
  });
});

test('late results: memory.save re-checks the whole ledger in the transaction (forgotten source, blocked content, generation ahead)', async () => {
  await withWorld((db) => {
    value(forgetM(db));
    const save = (
      overrides: Partial<Extract<MemoryOp, { kind: 'memory.save' }>>,
    ) =>
      memoryOp(db, {
        kind: 'memory.save',
        memory_id: randomUUID(),
        origin: 'auto_extraction',
        memory_kind: 'goal',
        text: sealedIntent(),
        target_key: sealedIntent(),
        target_key_hash: 'ab'.repeat(32),
        dedupe_key: 'ee'.repeat(32),
        sources: [{ source_kind: 'turn', source_id: T_OTHER }],
        source_hmacs: HMACS,
        forgetting_generation: '0',
        settings_revision: SETTINGS_REVISION,
        now: NOW_1 + 10,
        ...overrides,
      });
    // 忘却より前に始めた抽出が、忘れた記憶の元の発言から届いた（再登録の禁止）。
    assert.deepEqual(
      reasons(save({ sources: [{ source_kind: 'turn', source_id: T_SRC }] })),
      ['source_forgotten'],
    );
    // 忘れた記憶そのものを由来にする結果（台帳の forgotten、行もない）。
    assert.deepEqual(
      reasons(save({ sources: [{ source_kind: 'memory', source_id: M }] })),
      ['source_forgotten', 'source_expired'],
    );
    // 同じ内容の自動抽出は止める（明示の保存は内容の禁止では止めない）。
    assert.deepEqual(
      reasons(save({ dedupe_key: DK_M, forgetting_generation: '1' })),
      ['content_forgotten'],
    );
    // 開始の世代が今より先（台帳の巻き戻りの疑い）。
    assert.deepEqual(reasons(save({ forgetting_generation: '2' })), [
      'generation_ahead',
    ]);
    // 由来がない・HMAC が渡されない。
    assert.deepEqual(reasons(save({ sources: [] })), ['provenance_unknown']);
    assert.deepEqual(reasons(save({ source_hmacs: [] })), [
      'source_hmac_malformed',
    ]);
    assert.equal(count(db, 'SELECT count(*) FROM memories'), 1);
    // 関係のない忘却で世代が進んだだけでは止めない（開始の世代 0 のまま保存できる）。
    const memoryId = randomUUID();
    assert.deepEqual(value(save({ memory_id: memoryId })), {
      memory_id: memoryId,
      status: 'active',
      review_at: NOW_1 + 10 + 90 * 86_400_000,
      delete_at: null,
    });
    // 明示の保存は、同じ内容の HMAC でも保存できる（ADR 0008）。
    const explicit = save({
      origin: 'explicit_request',
      dedupe_key: DK_M,
      target_key_hash: 'ac'.repeat(32),
      forgetting_generation: '1',
    });
    assert.equal(explicit.ok, true, JSON.stringify(explicit));
  });
});

test('forget: a directive made from an unrelated turn stays, with its text and its turn link (U112)', async () => {
  await withWorld((db) => {
    const other = 'f0000000-0000-4000-8000-000000000002';
    const blob = randomUUID();
    db.prepare(
      "INSERT INTO sealed_blobs (blob_id, purpose, owner_table, owner_id, owner_version, format_version, key_id, nonce, ciphertext, tag, created_at, delete_at) VALUES (?, 'directive_text', 'user_directives', ?, 0, 1, 'k-test', ?, ?, ?, 1000, NULL)",
    ).run(blob, other, randomBytes(12), randomBytes(24), randomBytes(16));
    db.prepare(
      "INSERT INTO user_directives (directive_id, text_blob_id, scope, session_id, turn_id, active, created_at) VALUES (?, ?, 'from_now_on', NULL, ?, 1, 1000)",
    ).run(other, blob, T_OTHER);
    const preview = planFor(db, { source_kind: 'memory', source_id: M }, T_INST)
      .plan as { user_directives: string[] };
    assert.deepEqual(preview.user_directives, [DIRECTIVE]);
    value(forgetM(db));
    assert.deepEqual(
      db.prepare('SELECT directive_id, turn_id FROM user_directives').all(),
      [{ directive_id: other, turn_id: T_OTHER }],
    );
    assert.equal(
      count(db, 'SELECT count(*) FROM sealed_blobs WHERE blob_id = ?', blob),
      1,
    );
  });
});

test('restore ledger: a newer ledger entry applied to an older DB deletes the closure and keeps the chain hash', async () => {
  await withWorld((db) => {
    const dir = mkdtempSync(join(tmpdir(), 'buddy-restore-ledger-'));
    const copyPath = join(dir, 'copy.sqlite');
    // 気づき N2 を、忘れる記憶 M ではなく、台帳で「除外する由来」になる発言 T_SRC から作る（規則 B/C）。
    db.prepare(
      "INSERT INTO notification_candidates (candidate_id, request_entity_id, request_revision, source_revision, kind, notification_key, title_blob_id, excerpt_blob_id, state, closed_at, key_delete_at) VALUES ('n-2', NULL, NULL, NULL, 'mail_reply', 'nk-2', NULL, NULL, 'new', NULL, NULL)",
    ).run();
    edge(db, 'notification_candidate', 'n-2', 'turn', T_SRC);
    db.exec(`VACUUM INTO '${copyPath.replace(/'/gu, "''")}'`);
    try {
      value<ForgetApplyValue>(forgetM(db));
      const exported = exportForgetLedger(db);
      assert.equal(exported.entries.length, 1);
      const ledgerKey = Buffer.alloc(32, 0x42);
      const base = exported.entries[0]?.entry;
      assert.ok(base !== undefined);
      // 除外する由来 T_SRC の HMAC を、実際に使う鍵で作り直した台帳 1 件（通常の忘却の台帳と同じ形）。
      const entry = {
        ...base,
        blocked_source_hmacs: [
          restoreSourceHmac(ledgerKey)({
            source_kind: 'turn',
            source_id: T_SRC,
          }),
        ],
        blocked_content_keys: [],
      };
      const custom: LedgerChainEntry = {
        entry,
        previous_hash: LEDGER_ZERO_HASH,
        entry_hash: ledgerEntryHash(entry, LEDGER_ZERO_HASH),
      };
      const copy = openWriteConnection(copyPath, { platform: 'macos' });
      try {
        assert.equal(readLedgerId(copy), null);
        // 台帳の対象の記憶が既に消えていても（期限切れの削除など）、残った派生物は閉包で消える。
        copy.prepare('DELETE FROM memory_sources WHERE memory_id = ?').run(M);
        copy.prepare('DELETE FROM memories WHERE memory_id = ?').run(M);
        // 発言の実体は期限切れで消え、系譜の辺（n-2 -> T_SRC）だけが残った状態。
        copy.prepare('DELETE FROM turns WHERE turn_id = ?').run(T_SRC);
        const applied = applyRestoreLedger(copy, {
          entries: [custom],
          ledger_hmac_key: ledgerKey,
          ledger_id: LEDGER_ID,
          now: NOW_1 + 1000,
        });
        assert.equal(applied.applied_generations.length, 1);
        assert.equal(applied.forgotten_applied, entry.forgotten.length);
        // 忘れた記憶・そこから作った記憶・気づき・指示の発言は戻らない。
        assert.equal(
          count(copy, 'SELECT count(*) FROM memories WHERE memory_id = ?', M),
          0,
        );
        assert.equal(
          count(copy, 'SELECT count(*) FROM memories WHERE memory_id = ?', M2),
          0,
        );
        assert.equal(
          count(
            copy,
            "SELECT count(*) FROM notification_candidates WHERE candidate_id = 'n-1'",
          ),
          0,
        );
        assert.equal(
          count(copy, 'SELECT count(*) FROM turns WHERE turn_id = ?', T_INST),
          0,
        );
        // 発言の実体は既に消えているが、系譜の辺から除外する由来として照合し、気づき N2 は消えている。
        assert.equal(
          count(copy, 'SELECT count(*) FROM turns WHERE turn_id = ?', T_SRC),
          0,
        );
        assert.equal(
          count(
            copy,
            "SELECT count(*) FROM notification_candidates WHERE candidate_id = 'n-2'",
          ),
          0,
        );
        // 台帳は与えられた連鎖のまま（hash を書き換えない）。
        assert.equal(readLedgerId(copy), LEDGER_ID);
        const after = exportForgetLedger(copy);
        assert.equal(after.head.forgetting_generation, '1');
        assert.equal(after.head.entry_hash, custom.entry_hash);
      } finally {
        copy.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

test('restore ledger: does not promote derived forgotten memories to new origins', async () => {
  await withWorld((db) => {
    const M4 = '14141414-1414-4141-8141-141414141414';
    const M5 = '15151515-1515-4151-8151-151515151515';
    // T_SRC/T_OTHER -> M4、T_OTHER -> M5。M1（M）を忘れると、M4 は T_SRC の除外由来で消えるが M5 は残る。
    insertMemory(db, M4, 'd4'.repeat(32), [
      { source_kind: 'turn', source_id: T_SRC },
      { source_kind: 'turn', source_id: T_OTHER },
    ]);
    insertMemory(db, M5, 'd5'.repeat(32), [
      { source_kind: 'turn', source_id: T_OTHER },
    ]);
    const dir = mkdtempSync(join(tmpdir(), 'buddy-restore-ledger-'));
    const copyPath = join(dir, 'copy.sqlite');
    db.exec(`VACUUM INTO '${copyPath.replace(/'/gu, "''")}'`);
    try {
      value<ForgetApplyValue>(forgetM(db));
      const exported = exportForgetLedger(db);
      const ledgerKey = Buffer.alloc(32, 0x42);
      const base = exported.entries[0]?.entry;
      assert.ok(base !== undefined);
      const entry = {
        ...base,
        blocked_source_hmacs: [
          restoreSourceHmac(ledgerKey)({
            source_kind: 'turn',
            source_id: T_SRC,
          }),
        ],
        blocked_content_keys: [],
      };
      const custom: LedgerChainEntry = {
        entry,
        previous_hash: LEDGER_ZERO_HASH,
        entry_hash: ledgerEntryHash(entry, LEDGER_ZERO_HASH),
      };
      const copy = openWriteConnection(copyPath, { platform: 'macos' });
      try {
        // 元の対象 M は既に消えている（期限削除など）。台帳の forgotten の全件を新しい起点にしない。
        copy.prepare('DELETE FROM memory_sources WHERE memory_id = ?').run(M);
        copy.prepare('DELETE FROM memories WHERE memory_id = ?').run(M);
        applyRestoreLedger(copy, {
          entries: [custom],
          ledger_hmac_key: ledgerKey,
          ledger_id: LEDGER_ID,
          now: NOW_1 + 1000,
        });
        assert.equal(
          count(copy, 'SELECT count(*) FROM memories WHERE memory_id = ?', M4),
          0,
        );
        // T_OTHER は M4 の由来だが、M4 を新しい起点にしないので、T_OTHER から作った M5 は残る。
        assert.equal(
          count(copy, 'SELECT count(*) FROM memories WHERE memory_id = ?', M5),
          1,
        );
        assert.equal(
          count(copy, 'SELECT count(*) FROM turns WHERE turn_id = ?', T_OTHER),
          1,
        );
      } finally {
        copy.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

test('restore closure: an excluded origin in a scope does not make other turns in that scope origins', () => {
  const graph: ForgetGraph = {
    edges: [
      {
        artifact: { kind: 'memory', id: 'm1' },
        source: { kind: 'turn', id: 't1' },
      },
      {
        artifact: { kind: 'memory', id: 'm2' },
        source: { kind: 'turn', id: 't2' },
      },
    ],
    unattributed: [
      {
        artifact: { kind: 'session_summary', id: 's1' },
        scope: { kind: 'session', id: 's1' },
      },
    ],
    turn_sessions: [
      { turn_id: 't1', session_id: 's1' },
      { turn_id: 't2', session_id: 's1' },
    ],
    memories: [],
    operations: [],
  };
  const forgotten: readonly ForgetNode[] = [{ kind: 'memory', id: 'm1' }];
  const origins: readonly ForgetNode[] = [{ kind: 'turn', id: 't1' }];
  const closure = restoreClosure(graph, forgotten, origins);
  assert.equal(closure.doomed.has('memory\u0000m1'), true);
  assert.equal(closure.doomed.has('session_summary\u0000s1'), true);
  // 同じ会話の T2 は新しい除外由来にならないので、T2 から作った M2 は残る。
  assert.equal(closure.doomed.has('memory\u0000m2'), false);
  assert.equal(closure.origins.has('turn\u0000t2'), false);
  assert.equal(closure.origins.has('turn\u0000t1'), true);
});

// ADR 0216（ADR 0120 の残り）: 定期の掃除の candidate.sweep と、忘却の物理削除の結合。
// 気づき n-1（記憶 M から作った）を 2030-12-01T00:00:00.000Z に閉じた。題・抄録は 7 日（2030-12-08T00:00:00.000Z）、
// 識別子の行は 97 日（2031-03-08T00:00:00.000Z）で消える。期待値は手で書いた。
const CLOSED_AT = Date.parse('2030-12-01T00:00:00.000Z');
const closeCandidate = (db: SqliteDatabase): void => {
  db.prepare(
    "UPDATE notification_candidates SET state = 'resolved', closed_at = ?, key_delete_at = ?, state_changed_at = ? WHERE candidate_id = 'n-1'",
  ).run(CLOSED_AT, CLOSED_AT + 604_800_000 + 7_776_000_000, CLOSED_AT);
};
const sweepCandidates = (db: SqliteDatabase, now: string) => {
  const out = executeCandidateOp(
    db,
    { kind: 'candidate.sweep', now },
    { platform: 'macos', halted: false },
  ).result;
  assert.equal(out.ok, true, JSON.stringify(out));
  return out.ok ? out.value : null;
};
const candidateBlobs = (db: SqliteDatabase): number =>
  count(
    db,
    "SELECT count(*) FROM sealed_blobs WHERE owner_table = 'notification_candidates'",
  );

test('ADR 0216: forget deletes a candidate whose title the periodic sweep already erased, with the plan made before the sweep', async () => {
  await withWorld((db) => {
    closeCandidate(db);
    assert.equal(candidateBlobs(db), 1);
    // 忘却の計画を作った後に、定期の掃除が題・抄録を消す（計画と適用の間に掃除が入る）。
    const target: MemorySource = { source_kind: 'memory', source_id: M };
    const { plan, generation } = planFor(db, target, T_INST);
    // 7 日の 1 ms 前は消さない。
    assert.deepEqual(sweepCandidates(db, '2030-12-07T23:59:59.999Z'), {
      content_deleted: [],
      deleted: [],
    });
    assert.deepEqual(sweepCandidates(db, '2030-12-08T00:00:00.000Z'), {
      content_deleted: ['n-1'],
      deleted: [],
    });
    assert.equal(candidateBlobs(db), 0);
    // 題を消しても系譜の辺は残るので、計画は古くならない。行は忘却で消える。
    const result = value<ForgetApplyValue>(
      memoryOp(db, {
        kind: 'forget.apply',
        target,
        instruction_turn_id: T_INST,
        plan: plan as never,
        source_hmacs: HMACS,
        entry_id: ENTRY_1,
        previous_generation: generation,
        new_ledger_id: LEDGER_ID,
        now: NOW_1,
      }),
    );
    assert.equal(result.deleted['notification_candidate'], 1);
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM notification_candidates WHERE candidate_id = 'n-1'",
      ),
      0,
    );
    assert.equal(
      count(
        db,
        "SELECT count(*) FROM derivations WHERE artifact_kind = 'notification_candidate'",
      ),
      0,
    );
    assert.equal(candidateBlobs(db), 0);
  });
});

test('ADR 0216: when the periodic sweep removes the candidate row between plan and apply, the old plan is refused as stale and a new plan forgets the rest', async () => {
  await withWorld((db) => {
    closeCandidate(db);
    const target: MemorySource = { source_kind: 'memory', source_id: M };
    const { plan, generation } = planFor(db, target, T_INST);
    // 97 日の 1 ms 前は題・抄録だけを消し、ちょうどで識別子の行ごと消す（由来の辺も）。
    assert.deepEqual(sweepCandidates(db, '2031-03-07T23:59:59.999Z'), {
      content_deleted: ['n-1'],
      deleted: [],
    });
    assert.deepEqual(sweepCandidates(db, '2031-03-08T00:00:00.000Z'), {
      content_deleted: [],
      deleted: ['n-1'],
    });
    // 計画の閉包にあった気づきが無くなったので、古い計画は適用しない（閉包の漏れを作らない。何も消さない）。
    assert.ok(
      reasons(
        memoryOp(db, {
          kind: 'forget.apply',
          target,
          instruction_turn_id: T_INST,
          plan: plan as never,
          source_hmacs: HMACS,
          entry_id: ENTRY_1,
          previous_generation: generation,
          new_ledger_id: LEDGER_ID,
          now: NOW_1,
        }),
      ).includes('forget_plan_stale'),
    );
    assert.equal(
      count(db, 'SELECT count(*) FROM memories WHERE memory_id = ?', M),
      1,
    );
    // 計画を作り直せば、残りを忘れる（気づきは既に無いので数えない）。
    const result = value<ForgetApplyValue>(forgetM(db));
    assert.equal(result.deleted['notification_candidate'], undefined);
    assert.equal(result.deleted['memory'], 2);
    assert.equal(
      count(db, 'SELECT count(*) FROM memories WHERE memory_id = ?', M),
      0,
    );
  });
});
