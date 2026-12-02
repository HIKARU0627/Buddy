// ADR 0216: 気づきの保守と調査の保持を、定期の掃除の job（RetentionSweeper）につないだことの試験。
// 本物の DB worker（移行済みの一時 DB）と、製品と同じ口（createRetentionSweepPort・createCandidateListRefresh・
// candidateRefreshClock・createCandidateAlerts）を使う。時計は注入し、実時間を待たない。期待値は手で書いた。
// 一覧の要求（GET /v1/candidates）は一度も呼ばない（一覧を開かなくても消える・遷移することを見る）。
// 合成のデータだけ（実メール・実 API・実データは使わない）。

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import type {
  CandidateOpValues,
  CandidateRow,
  DbWorkerClient,
  ResearchPurgeValue,
} from '@buddy/storage';
import { createCandidateAlerts } from './candidate-alerts.js';
import {
  candidateRefreshClock,
  createCandidateListRefresh,
} from './candidate-list-refresh.js';
import type { CandidateCheck } from './candidate-maintenance.js';
import {
  RetentionSweeper,
  createRetentionSweepPort,
} from './retention-sweeper.js';
import type {
  CandidateSweepCount,
  RetentionSweepPort,
} from './retention-sweeper.js';
import { withBudgetStore } from './budget-test-support.js';
import {
  bootstrap,
  insertDevice,
  postJson,
  startEventCore,
} from './event-test-support.js';
import type { BudgetHarness } from './budget-test-support.js';

const DAY = 86_400_000;
const MINUTE = 60_000;
const ZONE = 'Asia/Tokyo';
// 候補・調査を閉じた時刻。題・抄録と調査は 7 日（2030-12-08T00:00:00.000Z）、識別子は 97 日（2031-03-08T00:00:00.000Z）。
const CLOSED = Date.parse('2030-12-01T00:00:00.000Z');
const CONTENT_END = Date.parse('2030-12-08T00:00:00.000Z');
const KEY_END = Date.parse('2031-03-08T00:00:00.000Z');
// 日付だけの期限 2030-12-01 は、東京の 2030-12-02 00:00（2030-12-01T15:00:00.000Z）で過ぎる。
const DATE_END = Date.parse('2030-12-01T15:00:00.000Z');

const KEY_CLOSED = 'a'.repeat(64);
const KEY_LIVE = 'b'.repeat(64);
const KEY_DUE = 'c'.repeat(64);
const KEY_SNOOZED = 'd'.repeat(64);

const sealed = () => ({
  blob_id: randomUUID(),
  format_version: 1,
  key_id: 'k-test',
  nonce: randomBytes(12),
  ciphertext: randomBytes(8),
  tag: randomBytes(16),
});

const iso = (millis: number): string => new Date(millis).toISOString();

// 候補の由来にする元情報の行（合成。予定の取り込みの 1 件）。1 つの DB に 1 回だけ置く。
function seedSource(harness: BudgetHarness): void {
  harness.sql((db) => {
    db.exec(
      "INSERT OR IGNORE INTO connections VALUES ('c-1', 'google', NULL, 'keystore:c-1', 'active', 'read_write', '[]', '{}', 1, 1)",
    );
    db.prepare(
      "INSERT OR IGNORE INTO sync_scopes (scope_id, connection_id, scope_revision, active_generation, executor_generation) VALUES ('sc-1', 'c-1', 0, 0, 0)",
    ).run();
    db.prepare(
      "INSERT OR IGNORE INTO source_items (provider, account_id, remote_id, source_revision, scope_id, published_generation, fetched_at, body_blob_id) VALUES ('google', 'acct-1', 'evt-1', 'rev-1', 'sc-1', 0, 1000, NULL)",
    ).run();
  });
}

async function createCandidate(
  harness: BudgetHarness,
  key: string,
  deadline: { kind: 'date'; date: string } | { kind: 'none' },
): Promise<string> {
  seedSource(harness);
  const store = harness.store;
  const id = randomUUID();
  const created = await store.candidate({
    kind: 'candidate.create',
    input: {
      candidate_id: id,
      candidate_kind: 'research_done',
      notification_key: key,
      request_entity_id: null,
      request_revision: null,
      source_revision: null,
      deadline,
      initial_import: false,
      unread_partial: false,
      related_analysis: null,
      received_at: '2030-11-20T00:00:00Z',
      created_at: '2030-11-20T00:00:00Z',
      title: sealed(),
      excerpt: sealed(),
      origins: [{ source_kind: 'source_item', source_id: 'evt-1' }],
    },
  });
  assert.equal(created.ok, true, JSON.stringify(created));
  return id;
}

async function transition(
  store: DbWorkerClient,
  id: string,
  event: 'dismiss' | 'snooze',
  now: number,
  snoozeUntil: string | null = null,
): Promise<void> {
  const out = await store.candidate({
    kind: 'candidate.transition',
    input: {
      candidate_id: id,
      event,
      expected_state: 'new',
      zone: ZONE,
      snooze_until: snoozeUntil,
      now: iso(now),
    },
  });
  assert.equal(out.ok, true, JSON.stringify(out));
}

interface CandidateFacts {
  readonly state: string;
  readonly has_title: boolean;
  readonly has_excerpt: boolean;
  readonly closed_at: number | null;
  readonly content_deleted_at: number | null;
}

const candidateFacts = (
  harness: BudgetHarness,
  id: string,
): CandidateFacts | null =>
  harness.sql((db) => {
    const row = db
      .prepare(
        'SELECT state, title_blob_id, excerpt_blob_id, closed_at, content_deleted_at FROM notification_candidates WHERE candidate_id = ?',
      )
      .get(id) as
      | {
          state: string;
          title_blob_id: string | null;
          excerpt_blob_id: string | null;
          closed_at: number | null;
          content_deleted_at: number | null;
        }
      | undefined;
    return row === undefined
      ? null
      : {
          state: row.state,
          has_title: row.title_blob_id !== null,
          has_excerpt: row.excerpt_blob_id !== null,
          closed_at: row.closed_at,
          content_deleted_at: row.content_deleted_at,
        };
  });

const candidateBlobs = (harness: BudgetHarness): number =>
  harness.sql(
    (db) =>
      db
        .prepare(
          "SELECT count(*) FROM sealed_blobs WHERE owner_table = 'notification_candidates'",
        )
        .pluck()
        .get() as number,
  );

// 調査 1 件を受け付け、本人の取消で終端にする（終端の時刻から 7 日で消える）。
async function canceledResearch(
  harness: BudgetHarness,
  workflowId: string,
  at: number,
): Promise<void> {
  harness.sql((db) => {
    db.prepare(
      "INSERT OR IGNORE INTO devices (device_id, device_name, platform, hub_local, token_hash, registered_at) VALUES ('dev-1', 'd', 'macos', 0, X'0000000000000000000000000000000000000000000000000000000000000000', 1000)",
    ).run();
    db.prepare(
      "INSERT OR IGNORE INTO sessions VALUES ('s-1', 'normal', 'dev-1', 1, NULL, 1000, NULL)",
    ).run();
    db.prepare(
      "INSERT INTO workflows (workflow_id, session_id, current_request_revision, state, updated_at) VALUES (?, 's-1', 1, 'executing', 1000)",
    ).run(workflowId);
  });
  const accepted = await harness.store.research({
    kind: 'research.accept',
    workflow_id: workflowId,
    session_id: 's-1',
    dedupe_key: `dk-${workflowId}`,
    request_revision: '1',
    screening: {
      query_id: `q-${workflowId}`,
      screened_query: '合成の検索語',
      input_sources: ['user_question'],
      rules_version: 1,
      outcome: 'passed',
      rejected_reasons: [],
      screened_at: iso(at - MINUTE),
    },
    now: iso(at - MINUTE),
  });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  const canceled = await harness.store.research({
    kind: 'research.advance',
    workflow_id: workflowId,
    expected_state_revision: '1',
    to_state: 'canceled',
    stop_reason: 'user_canceled',
    result_summary: null,
    now: iso(at),
  });
  assert.equal(canceled.ok, true, JSON.stringify(canceled));
}

const researchExists = async (
  harness: BudgetHarness,
  workflowId: string,
): Promise<boolean> => {
  const got = await harness.store.research({
    kind: 'research.get',
    workflow_id: workflowId,
  });
  assert.equal(got.ok, true);
  return got.ok && got.value !== null;
};

// 製品の口に、気づき・調査の結果を写す見張りを付ける。
interface Spy {
  readonly port: RetentionSweepPort;
  readonly candidates: { now: number; value: CandidateSweepCount }[];
  readonly research: { now: number; value: ResearchPurgeValue }[];
}

function spyPort(store: DbWorkerClient): Spy {
  const real = createRetentionSweepPort(store);
  const candidates: Spy['candidates'] = [];
  const research: Spy['research'] = [];
  return {
    candidates,
    research,
    port: {
      ...real,
      async sweepCandidates(now) {
        const value = await (
          real.sweepCandidates as NonNullable<
            RetentionSweepPort['sweepCandidates']
          >
        )(now);
        candidates.push({ now, value });
        return value;
      },
      async purgeExpiredResearch(now) {
        const value = await (
          real.purgeExpiredResearch as NonNullable<
            RetentionSweepPort['purgeExpiredResearch']
          >
        )(now);
        research.push({ now, value });
        return value;
      },
    },
  };
}

// 定期の確認を 1 分ずつ進める（3 分を超えて進めると復帰として扱われる）。
async function tickMinutes(
  job: RetentionSweeper,
  clock: { now: number },
  minutes: number,
): Promise<void> {
  for (let index = 0; index < minutes; index += 1) {
    clock.now += MINUTE;
    job.tick();
    await job.idle();
  }
  await job.drain();
}

test('ADR 0216: without opening the list, the sweep erases a closed candidate title at exactly 7 days, its row at exactly 97 days, and research at exactly 7 days (1 ms earlier keeps them)', async () => {
  await withBudgetStore(async (harness) => {
    const id = await createCandidate(harness, KEY_CLOSED, {
      kind: 'none',
    });
    await transition(harness.store, id, 'dismiss', CLOSED);
    const live = await createCandidate(harness, KEY_LIVE, {
      kind: 'none',
    });
    await canceledResearch(harness, 'wf-old', CLOSED);
    const clock = { now: CONTENT_END - 1 };
    const spy = spyPort(harness.store);
    const job = new RetentionSweeper({
      port: spy.port,
      epoch: 'boot-1',
      now: () => clock.now,
    });

    // 7 日の 1 ms 前: 何も消さない。
    assert.equal((await job.runOnce(true)).status, 'completed');
    assert.deepEqual(spy.candidates.at(-1)?.value, {
      content_deleted: 0,
      deleted: 0,
    });
    assert.deepEqual(spy.research.at(-1)?.value, { purged: 0 });
    assert.equal(candidateFacts(harness, id)?.has_title, true);
    assert.equal(await researchExists(harness, 'wf-old'), true);

    // 7 日ちょうど: 題・抄録（封筒）と調査を消す。活動中の候補は残る。
    clock.now = CONTENT_END;
    assert.equal((await job.runOnce(true)).status, 'completed');
    assert.deepEqual(spy.candidates.at(-1), {
      now: CONTENT_END,
      value: { content_deleted: 1, deleted: 0 },
    });
    assert.deepEqual(spy.research.at(-1), {
      now: CONTENT_END,
      value: { purged: 1 },
    });
    assert.deepEqual(candidateFacts(harness, id), {
      state: 'dismissed',
      has_title: false,
      has_excerpt: false,
      closed_at: CLOSED,
      content_deleted_at: CONTENT_END,
    });
    assert.equal(await researchExists(harness, 'wf-old'), false);
    assert.equal(candidateFacts(harness, live)?.has_title, true);
    // 活動中の候補の題・抄録の 2 つだけが残る。
    assert.equal(candidateBlobs(harness), 2);
    assert.equal(job.gate().search, true);

    // 97 日の 1 ms 前: 識別子の行は残る。ちょうど: 行ごと消す。
    clock.now = KEY_END - 1;
    await job.runOnce(true);
    assert.equal(candidateFacts(harness, id)?.state, 'dismissed');
    clock.now = KEY_END;
    await job.runOnce(true);
    assert.deepEqual(spy.candidates.at(-1)?.value, {
      content_deleted: 0,
      deleted: 1,
    });
    assert.equal(candidateFacts(harness, id), null);
    assert.equal(candidateFacts(harness, live)?.state, 'new');
    await job.drain();
  });
});

test('ADR 0216: after a restart the same deletions are not done or counted again, and the startup recovery finds nothing expired', async () => {
  await withBudgetStore(async (harness) => {
    const id = await createCandidate(harness, KEY_CLOSED, {
      kind: 'none',
    });
    await transition(harness.store, id, 'dismiss', CLOSED);
    await canceledResearch(harness, 'wf-old', CLOSED);
    const clock = { now: CONTENT_END };
    const first = spyPort(harness.store);
    const job = new RetentionSweeper({
      port: first.port,
      epoch: 'boot-1',
      now: () => clock.now,
    });
    await job.runOnce(true);
    job.close();
    await job.drain();
    assert.deepEqual(first.candidates[0]?.value, {
      content_deleted: 1,
      deleted: 0,
    });
    assert.deepEqual(first.research[0]?.value, { purged: 1 });

    // 再起動（DB worker を閉じて開き直す）。新しい epoch の最初の掃除は何も消さない。
    await harness.restart();
    clock.now = CONTENT_END + MINUTE;
    const recovered = await harness.store.research({
      kind: 'research.recover',
      now: iso(clock.now),
    });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.ok ? recovered.value.expired : -1, 0);
    const second = spyPort(harness.store);
    const again = new RetentionSweeper({
      port: second.port,
      epoch: 'boot-2',
      now: () => clock.now,
    });
    assert.equal((await again.runOnce(true)).status, 'completed');
    assert.deepEqual(second.candidates[0]?.value, {
      content_deleted: 0,
      deleted: 0,
    });
    assert.deepEqual(second.research[0]?.value, { purged: 0 });
    // 消した時刻は最初の 1 回のまま。
    assert.equal(candidateFacts(harness, id)?.content_deleted_at, CONTENT_END);
    await again.drain();
  });
});

// 定期の掃除と、その後の追いの処理（製品と同じく、根拠の再確認なしの見直し）。根拠を読む口は見張りだけで、呼ばれないこと
// を確かめる（U681: 提供元を読むのは一覧を開いたときだけ）。
function periodicWorld(
  harness: BudgetHarness,
  clock: { now: number },
  options: {
    readonly batch?: <T>(run: () => Promise<T>) => Promise<T>;
  } = {},
) {
  const evidenceReads: string[] = [];
  const logs: string[] = [];
  let job: RetentionSweeper | null = null;
  const refresh = createCandidateListRefresh({
    client: harness.store,
    zone: () => ZONE,
    clock: candidateRefreshClock(
      () => job,
      () => new Date(clock.now),
    ),
    checkEvidence: async (row: CandidateRow): Promise<CandidateCheck> => {
      evidenceReads.push(row.candidate_id);
      return 'available';
    },
    log: (message) => logs.push(message),
    ...(options.batch === undefined ? {} : { batch: options.batch }),
  });
  const spy = spyPort(harness.store);
  job = new RetentionSweeper({
    port: spy.port,
    epoch: 'boot-1',
    now: () => clock.now,
    log: (message) => logs.push(message),
    followUp: async () => {
      const outcome = await refresh.refresh({ evidence: false });
      if (outcome.kind === 'skipped')
        logs.push(`candidate_periodic_skipped:${outcome.reason}`);
    },
  });
  return { job, spy, evidenceReads, logs, refresh };
}

test('ADR 0216: a date deadline 1 ms before its end is not passed by the periodic sweep, and the next periodic sweep passes it without opening the list or reading the provider', async () => {
  await withBudgetStore(async (harness) => {
    const id = await createCandidate(harness, KEY_DUE, {
      kind: 'date',
      date: '2030-12-01',
    });
    const clock = { now: DATE_END - 5 * MINUTE - 1 };
    const world = periodicWorld(harness, clock);
    // 起動の直後の掃除の後は遷移しない。
    await world.job.runOnce(true);
    await world.job.drain();
    // 5 分後（期限の 1 ms 前）の定期の掃除の後: まだ new。
    await tickMinutes(world.job, clock, 5);
    assert.equal(clock.now, DATE_END - 1);
    assert.equal(candidateFacts(harness, id)?.state, 'new');
    // 次の定期の掃除（期限の 5 分後の 1 ms 前）の後: 期限切れで resolved。
    await tickMinutes(world.job, clock, 5);
    assert.equal(candidateFacts(harness, id)?.state, 'resolved');
    assert.equal(
      candidateFacts(harness, id)?.closed_at,
      DATE_END + 5 * MINUTE - 1,
    );
    assert.deepEqual(world.evidenceReads, []);
    assert.deepEqual(world.logs, []);
    await world.refresh.evidenceIdle();
  });
});

test('ADR 0216: a date deadline is passed by the periodic sweep at exactly its end, and 7 days later the sweep erases its title (restart in between)', async () => {
  await withBudgetStore(async (harness) => {
    const id = await createCandidate(harness, KEY_DUE, {
      kind: 'date',
      date: '2030-12-01',
    });
    const clock = { now: DATE_END - 5 * MINUTE };
    const world = periodicWorld(harness, clock);
    await world.job.runOnce(true);
    await world.job.drain();
    await tickMinutes(world.job, clock, 5);
    assert.equal(clock.now, DATE_END);
    assert.equal(candidateFacts(harness, id)?.state, 'resolved');
    assert.equal(candidateFacts(harness, id)?.closed_at, DATE_END);
    // 同じ時刻の見直しをもう一度回しても、何も変わらない。
    const again = await world.refresh.refresh({ evidence: false });
    assert.equal(again.kind, 'ran');
    assert.deepEqual(
      again.kind === 'ran' ? again.report.deadline_passed : null,
      [],
    );
    world.job.close();
    await world.job.drain();

    // 再起動の後、閉じてから 7 日の 1 ms 前は残し、ちょうどで題・抄録を消す。
    await harness.restart();
    clock.now = DATE_END + 7 * DAY - 1;
    const after = periodicWorld(harness, clock);
    await after.job.runOnce(true);
    assert.equal(candidateFacts(harness, id)?.has_title, true);
    clock.now = DATE_END + 7 * DAY;
    await after.job.runOnce(true);
    assert.deepEqual(candidateFacts(harness, id), {
      state: 'resolved',
      has_title: false,
      has_excerpt: false,
      closed_at: DATE_END,
      content_deleted_at: DATE_END + 7 * DAY,
    });
    assert.deepEqual(world.evidenceReads, []);
    assert.deepEqual(after.evidenceReads, []);
    await after.job.drain();
  });
});

test('ADR 0216: while the clock has gone back the periodic transitions wait (clock_regression), the deletions use the last checked time', async () => {
  await withBudgetStore(async (harness) => {
    const id = await createCandidate(harness, KEY_DUE, {
      kind: 'date',
      date: '2030-12-01',
    });
    // 最初の掃除を期限の 2 時間後に済ませ、その後で時計を 1 時間戻す（戻した時刻でも期限は過ぎている）。
    const clock = { now: DATE_END + 120 * MINUTE };
    const world = periodicWorld(harness, clock);
    await world.job.runOnce(true);
    await world.job.drain();
    clock.now = DATE_END + 60 * MINUTE;
    await tickMinutes(world.job, clock, 2);
    assert.ok(world.job.gate().reasons.includes('clock_regression'));
    // 遷移は保留（時計の理由で見直しを回さない）。削除の命令には最終確認の時刻を渡す。
    assert.equal(candidateFacts(harness, id)?.state, 'new');
    assert.ok(
      world.logs.includes('candidate_refresh_skipped:clock_regression'),
    );
    assert.ok(
      world.logs.includes('candidate_periodic_skipped:clock_regression'),
    );
    assert.deepEqual(
      world.spy.candidates.map((call) => call.now),
      [DATE_END + 120 * MINUTE, DATE_END + 120 * MINUTE],
    );
    // 時計が最終確認に追いつけば、次の定期の掃除の後に遷移する。
    clock.now = DATE_END + 120 * MINUTE;
    world.job.tick();
    await world.job.idle();
    await tickMinutes(world.job, clock, 5);
    assert.equal(candidateFacts(harness, id)?.state, 'resolved');
  });
});

test('ADR 0216: during a private conversation the periodic sweep still erases expired titles and ends a snooze, but the reminder is neither checked nor sent', async () => {
  await withBudgetStore(async (harness) => {
    harness.sql((db) => {
      db.prepare(
        "INSERT INTO candidate_alert_settings (setting_id, os_notification, settings_revision, updated_at) VALUES (1, 'on', 1, 0)",
      ).run();
    });
    const closed = await createCandidate(harness, KEY_CLOSED, {
      kind: 'none',
    });
    await transition(harness.store, closed, 'dismiss', CLOSED);
    const snoozed = await createCandidate(harness, KEY_SNOOZED, {
      kind: 'none',
    });
    await transition(
      harness.store,
      snoozed,
      'snooze',
      CLOSED,
      iso(CONTENT_END + 3 * MINUTE),
    );
    const clock = { now: CONTENT_END };
    const sent: unknown[] = [];
    const reminderReads: string[] = [];
    const alerts = createCandidateAlerts({
      store: harness.store,
      send: (message) => {
        sent.push(message);
        return 1;
      },
      privateConversation: () => true,
      now: () => new Date(clock.now),
      newId: randomUUID,
      log: () => undefined,
      checkEvidence: () => async (row) => {
        reminderReads.push(row.candidate_id);
        return 'available';
      },
    });
    const off = harness.store.onCandidateWrite(alerts.observe);
    const world = periodicWorld(harness, clock, {
      batch: (run) => alerts.batch(run),
    });
    try {
      // 起動の直後の掃除で、閉じてから 7 日の題・抄録を消す（記録しない会話の間でも消す）。
      await world.job.runOnce(true);
      await world.job.drain();
      assert.equal(candidateFacts(harness, closed)?.has_title, false);
      assert.equal(candidateFacts(harness, snoozed)?.state, 'snoozed');
      // 5 分後の定期の掃除の後に、スヌーズの終わりで new に戻る。記録しない会話の間なので、根拠を読まず知らせない。
      await tickMinutes(world.job, clock, 5);
      await alerts.idle();
      assert.equal(candidateFacts(harness, snoozed)?.state, 'new');
      assert.deepEqual(reminderReads, []);
      // 端末へは、一覧を読み直させる数 0 の知らせだけ（OS 通知の数は 0。題・ID を含まない）。
      assert.deepEqual(
        sent.map((message) => {
          const notice = (
            message as {
              notice: {
                schema: string;
                occurred_at: string;
                alert_count: number;
              };
            }
          ).notice;
          return [notice.schema, notice.occurred_at, notice.alert_count];
        }),
        [['buddy.candidate-notice.v1', '2030-12-08T00:05:00.000Z', 0]],
      );
      const records = await harness.store.candidate({
        kind: 'candidate.alert_records',
        notification_key: KEY_SNOOZED,
      });
      assert.equal(records.ok, true);
      assert.deepEqual(
        (records as { value: CandidateOpValues['candidate.alert_records'] })
          .value.records,
        [],
      );
      assert.deepEqual(world.evidenceReads, []);
    } finally {
      off();
      world.job.close();
      await world.job.drain();
      await alerts.idle();
    }
  });
});

// 製品の Core（startCore）の配線: 起動の直後の掃除は閉じた候補の題を消すが時間による遷移はせず、5 分後の定期の掃除の
// 後に、一覧の要求なしで期限切れの候補が resolved になる。スヌーズの期限のタイマーは注入して鳴らさない（この経路を
// 混ぜない）。HTTPS の証明書が今の時刻で作られるので、注入する時計は実際の時刻から始める（実時間は待たない）。期限は
// 日付だけの 30 日前の日付で、端末のタイムゾーンによらず過ぎている。閉じた候補は 7 日と 1 時間前に閉じた。
test(
  'ADR 0216: the product Core sweeps a closed candidate title at startup and passes an overdue deadline after the periodic sweep, with no list request',
  { timeout: 60_000 },
  async (t) => {
    const base = Math.floor(Date.now() / 1000) * 1000;
    const clock = { now: base };
    const createdAt = iso(base - 40 * DAY);
    const overdueDate = iso(base - 30 * DAY).slice(0, 10);
    const logs: string[] = [];
    const core = await startEventCore(t, {
      now: () => new Date(clock.now),
      log: (message) => logs.push(message),
      candidateSnoozeWake: {
        timers: { set: () => null, clear: () => undefined },
      },
    });
    const store = core.handle.store;
    await core.handle.retention.idle();
    // 候補の由来にする発言（合成）。
    const device = await insertDevice(store);
    const scope = await bootstrap(core, device);
    const posted = await postJson(core, device, '/v1/stream/turns', {
      request_id: randomUUID(),
      command_scope_id: scope,
      text: 'こんにちは',
      input_kind: 'text',
      expected_canvas_revision: '0',
    });
    assert.equal(posted.status, 200, posted.text);
    const turnId = String(posted.json?.['turn_id']);
    const create = async (
      key: string,
      deadline: { kind: 'date'; date: string } | { kind: 'none' },
    ): Promise<string> => {
      const id = randomUUID();
      const created = await store.candidate({
        kind: 'candidate.create',
        input: {
          candidate_id: id,
          candidate_kind: 'research_done',
          notification_key: key,
          request_entity_id: null,
          request_revision: null,
          source_revision: null,
          deadline,
          initial_import: false,
          unread_partial: false,
          related_analysis: null,
          received_at: createdAt,
          created_at: createdAt,
          title: sealed(),
          excerpt: null,
          origins: [{ source_kind: 'turn', source_id: turnId }],
        },
      });
      assert.equal(created.ok, true, JSON.stringify(created));
      return id;
    };
    const stateOf = async (id: string) => {
      const got = await store.candidate({
        kind: 'candidate.get',
        candidate_id: id,
      });
      assert.equal(got.ok, true);
      const row = (got as { value: CandidateOpValues['candidate.get'] }).value
        .candidate;
      return row === null
        ? null
        : { state: row.state, title: row.title !== null };
    };
    const closed = await create(KEY_CLOSED, { kind: 'none' });
    const dismissed = await store.candidate({
      kind: 'candidate.transition',
      input: {
        candidate_id: closed,
        event: 'dismiss',
        expected_state: 'new',
        zone: ZONE,
        snooze_until: null,
        now: iso(base - 7 * DAY - 60 * MINUTE),
      },
    });
    assert.equal(dismissed.ok, true, JSON.stringify(dismissed));
    const overdue = await create(KEY_DUE, { kind: 'date', date: overdueDate });

    // 掃除を 1 回（起動・復帰の直後と同じく、追いの処理なし）。閉じてから 7 日の題は消え、期限切れはまだ new。
    await core.handle.retention.runOnce(true);
    await core.handle.retention.drain();
    assert.deepEqual(await stateOf(closed), {
      state: 'dismissed',
      title: false,
    });
    assert.deepEqual(await stateOf(overdue), { state: 'new', title: true });

    // 5 分後の定期の確認（1 分ずつ）で掃除し、その後に時間による遷移を回す。
    for (let index = 0; index < 5; index += 1) {
      clock.now += MINUTE;
      core.handle.retention.tick();
      await core.handle.retention.idle();
    }
    await core.handle.retention.drain();
    assert.deepEqual(await stateOf(overdue), {
      state: 'resolved',
      title: true,
    });
    assert.ok(
      logs.every((message) => !message.includes('candidate_periodic_skipped')),
    );
  },
);
