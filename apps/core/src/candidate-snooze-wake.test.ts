// スヌーズの期限の時刻に回す保守（ADR 0207、U756・U757）と、本人の指定した再通知の OS 通知の流れ（ADR 0207、U755）。
// 時計とタイマーは注入し、実時間を待たない。期待値（待つ時間・回した回数・知らせの数・配信の記録・再通知の ID）は ADR 0207 の
// 決めから手で書いた値で、実装の関数から作っていない。再通知の ID は、材料の SHA-256（別に計算した値）を UUID の v4 の形に
// 手で整えた値。模擬の試験だけ（実機の OS 通知・実 API は未実施）。

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DbWorkerClient, openWriteConnection } from '@buddy/storage';
import type {
  CandidateOpValues,
  CandidateRow,
  CandidateWriteOp,
} from '@buddy/storage';
import { createCandidateAlerts } from './candidate-alerts.js';
import { runCandidateMaintenance } from './candidate-maintenance.js';
import { createCandidateSnoozeWake } from './candidate-snooze-wake.js';
import type {
  CandidateSnoozeWake,
  CandidateSnoozeWakeTimers,
} from './candidate-snooze-wake.js';
import type { StreamNoticeMessage } from './notice-relay.js';

const MINUTE = 60_000;
const T0 = Date.parse('2031-01-01T09:00:00Z');

interface Armed {
  readonly run: () => void;
  readonly ms: number;
  cleared: boolean;
  fired: boolean;
}

function fakeTimers() {
  const armed: Armed[] = [];
  const timers: CandidateSnoozeWakeTimers = {
    set: (run, ms) => {
      const handle: Armed = { run, ms, cleared: false, fired: false };
      armed.push(handle);
      return handle;
    },
    clear: (handle) => {
      (handle as Armed).cleared = true;
    },
  };
  const live = () => armed.filter((item) => !item.cleared && !item.fired);
  return {
    timers,
    live,
    // 置かれているタイマー（1 つだけのはず）の待つ時間。無ければ null。
    waiting: (): number | null => {
      const items = live();
      assert.ok(items.length <= 1, `timers: ${String(items.length)}`);
      return items[0]?.ms ?? null;
    },
    fire: () => {
      const items = live();
      assert.equal(items.length, 1);
      const item = items[0] as Armed;
      item.fired = true;
      item.run();
    },
  };
}

interface FakeRow {
  candidate_id: string;
  state: string;
  snooze_until: number | null;
}

function fakeStore(rows: FakeRow[]) {
  let reads = 0;
  let failing = false;
  const client = {
    candidate: async (op: { kind: string; states?: readonly string[] }) => {
      await Promise.resolve();
      if (op.kind !== 'candidate.list')
        return { ok: false, outcome: 'rejected', reasons: ['unused'] };
      reads += 1;
      if (failing) return { ok: false, outcome: 'rejected', reasons: ['x'] };
      return {
        ok: true,
        value: {
          candidates: rows
            .filter((row) => op.states?.includes(row.state) ?? true)
            .map((row) => ({ ...row }) as unknown as CandidateRow),
          truncated: false,
          next_after: null,
        },
      };
    },
  };
  return {
    client: client as never,
    reads: () => reads,
    fail: (value: boolean) => {
      failing = value;
    },
  };
}

const snoozeOp = (
  id: string,
  event: string,
  expected: string,
): CandidateWriteOp =>
  ({
    kind: 'candidate.transition',
    input: {
      candidate_id: id,
      event,
      expected_state: expected,
      zone: 'Asia/Tokyo',
      snooze_until: null,
      now: '2031-01-01T09:00:00Z',
    },
  }) as never;

const moved = (from: string, to: string) =>
  ({
    candidate_id: 'x',
    from,
    to,
    state_changed_at: T0,
  }) as CandidateOpValues['candidate.transition'];

test('the first plan waits for the start delay; the timer is set for the earliest snooze time, capped by the upper bound', async () => {
  let now = T0;
  const rows: FakeRow[] = [
    { candidate_id: 'a', state: 'snoozed', snooze_until: T0 + 30 * MINUTE },
    { candidate_id: 'b', state: 'snoozed', snooze_until: T0 + 10 * MINUTE },
    { candidate_id: 'c', state: 'new', snooze_until: null },
  ];
  const store = fakeStore(rows);
  const clock = fakeTimers();
  let runs = 0;
  const wake = createCandidateSnoozeWake({
    store: store.client,
    run: async () => {
      runs += 1;
      // 保守がスヌーズの終わった候補を new に戻す。
      for (const row of rows)
        if (row.state === 'snoozed' && (row.snooze_until ?? 0) <= now) {
          row.state = 'new';
          row.snooze_until = null;
        }
    },
    now: () => new Date(now),
    timers: clock.timers,
    startDelayMs: MINUTE,
    maxDelayMs: 5 * MINUTE,
    retryMs: MINUTE,
    log: () => undefined,
  });
  wake.start();
  wake.start();
  // 起動の猶予の間は読まない。
  assert.equal(clock.waiting(), MINUTE);
  assert.equal(store.reads(), 0);
  now += MINUTE;
  clock.fire();
  await wake.idle();
  // 最も早い期限は 9 分後だが、上限の 5 分で読み直す。
  assert.equal(store.reads(), 1);
  assert.equal(clock.waiting(), 5 * MINUTE);
  now += 5 * MINUTE;
  clock.fire();
  await wake.idle();
  assert.equal(clock.waiting(), 4 * MINUTE);
  assert.equal(runs, 0);
  // 期限の時刻（ちょうど）で 1 回回し、次の期限（20 分後、上限の 5 分）を立てる。
  now += 4 * MINUTE;
  clock.fire();
  await wake.idle();
  assert.equal(runs, 1);
  assert.deepEqual(
    rows.map((row) => row.state),
    ['snoozed', 'new', 'new'],
  );
  assert.equal(clock.waiting(), 5 * MINUTE);
  // 期限の 1 ミリ秒前に鳴った（時計の差）ときは回さず、残りを待つ。
  now = T0 + 30 * MINUTE - 1;
  clock.fire();
  await wake.idle();
  assert.equal(runs, 1);
  assert.equal(clock.waiting(), 1);
  now += 1;
  clock.fire();
  await wake.idle();
  assert.equal(runs, 2);
  // スヌーズ中の候補が無くなれば、タイマーを置かない。
  assert.equal(clock.waiting(), null);
});

test('a snooze time that could not be moved is retried after the retry time, never in a loop; unreadable and failing runs also wait', async () => {
  let now = T0;
  const rows: FakeRow[] = [
    { candidate_id: 'a', state: 'snoozed', snooze_until: T0 - 1 },
  ];
  const store = fakeStore(rows);
  const clock = fakeTimers();
  const logs: string[] = [];
  let runs = 0;
  let failRun = false;
  const wake = createCandidateSnoozeWake({
    store: store.client,
    // 時計の保留・タイムゾーンが無いときと同じく、何も遷移させない。
    run: async () => {
      runs += 1;
      if (failRun) throw new Error('maintenance');
    },
    now: () => new Date(now),
    timers: clock.timers,
    startDelayMs: 0,
    maxDelayMs: 5 * MINUTE,
    retryMs: MINUTE,
    log: (line) => logs.push(line),
  });
  wake.start();
  clock.fire();
  await wake.idle();
  assert.equal(runs, 1);
  assert.equal(clock.waiting(), MINUTE);
  // 時計が進まないまま鳴っても回さない（残りの 1 分を待つ）。
  clock.fire();
  await wake.idle();
  assert.equal(runs, 1);
  assert.equal(clock.waiting(), MINUTE);
  now += 30_000;
  clock.fire();
  await wake.idle();
  assert.equal(runs, 1);
  assert.equal(clock.waiting(), 30_000);
  now += 30_000;
  failRun = true;
  clock.fire();
  await wake.idle();
  assert.equal(runs, 2);
  assert.equal(clock.waiting(), MINUTE);
  assert.ok(logs.includes('candidate_snooze_wake_failed'));
  // 読めないときも 1 分空ける。
  store.fail(true);
  now += MINUTE;
  clock.fire();
  await wake.idle();
  assert.equal(runs, 2);
  assert.equal(clock.waiting(), MINUTE);
  assert.ok(logs.includes('candidate_snooze_wake_unreadable'));
  // ログにはコードだけ（候補 ID を出さない）。
  assert.ok(
    logs.every((line) => /^candidate_snooze_wake_[a-z_]+$/u.test(line)),
    logs.join('\n'),
  );
});

test('a snooze re-plans; an open of a new candidate or a creation does not; nothing is planned before start', async () => {
  const now = T0;
  const rows: FakeRow[] = [];
  const store = fakeStore(rows);
  const clock = fakeTimers();
  const wake = createCandidateSnoozeWake({
    store: store.client,
    run: async () => undefined,
    now: () => new Date(now),
    timers: clock.timers,
    startDelayMs: 0,
    log: () => undefined,
  });
  // start の前の書込みでは読まない。
  wake.observe(snoozeOp('a', 'snooze', 'new'), moved('new', 'snoozed'));
  await wake.idle();
  assert.equal(store.reads(), 0);
  wake.start();
  clock.fire();
  await wake.idle();
  // スヌーズ中の候補が無ければタイマーを置かない。
  assert.equal(store.reads(), 1);
  assert.equal(clock.waiting(), null);
  rows.push({
    candidate_id: 'a',
    state: 'snoozed',
    snooze_until: T0 + 2 * MINUTE,
  });
  wake.observe(snoozeOp('a', 'snooze', 'new'), moved('new', 'snoozed'));
  wake.observe(snoozeOp('a', 'snooze', 'new'), moved('new', 'snoozed'));
  await wake.idle();
  // 重ねて頼まれても読み取りは 1 回にまとまる。
  assert.equal(store.reads(), 2);
  assert.equal(clock.waiting(), 2 * MINUTE);
  // スヌーズに関わらない遷移・作成では読まない。
  wake.observe(snoozeOp('b', 'open', 'new'), moved('new', 'seen'));
  wake.observe(
    { kind: 'candidate.create', input: {} } as never,
    { result: 'created', candidate_id: 'b' } as never,
  );
  await wake.idle();
  assert.equal(store.reads(), 2);
  // スヌーズ中の候補を開いた（snoozed から）ときは読み直し、無くなればタイマーを外す。
  rows.length = 0;
  wake.observe(snoozeOp('a', 'open', 'snoozed'), moved('snoozed', 'seen'));
  await wake.idle();
  assert.equal(store.reads(), 3);
  assert.equal(clock.waiting(), null);
});

test('stop removes the timer, waits for a running maintenance, and plans nothing afterwards', async () => {
  let now = T0;
  const rows: FakeRow[] = [
    { candidate_id: 'a', state: 'snoozed', snooze_until: T0 },
    { candidate_id: 'b', state: 'snoozed', snooze_until: T0 + MINUTE },
  ];
  const store = fakeStore(rows);
  const clock = fakeTimers();
  let release: () => void = () => undefined;
  let started = false;
  let finished = false;
  const wake = createCandidateSnoozeWake({
    store: store.client,
    run: async () => {
      started = true;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      finished = true;
    },
    now: () => new Date(now),
    timers: clock.timers,
    startDelayMs: 0,
    log: () => undefined,
  });
  wake.start();
  clock.fire();
  // 保守が走り出すまで待つ。
  for (let i = 0; i < 50 && !started; i += 1)
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  assert.equal(started, true);
  wake.stop();
  const idle = wake.idle();
  let idled = false;
  void idle.then(() => {
    idled = true;
  });
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.equal(idled, false);
  release();
  await idle;
  assert.equal(finished, true);
  // 止めた後は、残った候補があってもタイマーを置かず、書込みでも読まない。
  const reads = store.reads();
  assert.equal(clock.live().length, 0);
  now += MINUTE;
  wake.observe(snoozeOp('a', 'snooze', 'new'), moved('new', 'snoozed'));
  wake.start();
  await wake.idle();
  assert.equal(store.reads(), reads);
  assert.equal(clock.live().length, 0);
});

// 本物の DB worker で、期限の時刻のタイマーから保守・再通知の OS 通知までを通し、再起動の後に二度出さないことを確かめる。
const KEY_A = 'a'.repeat(64);
const KEY_B = 'b'.repeat(64);
// 材料: buddy.candidate-reminder-id.v1 / notification_key=<a×64> / snooze_until=2031-01-01T10:00:00Z の SHA-256
// 01ed2d06c28d78c61884e5caa2007358… を整えた値。
const REMINDER_A = '01ed2d06-c28d-48c6-9884-e5caa2007358';
// 同じく <b×64> / 2031-01-01T10:30:00Z の SHA-256 207a40708f18ec078d87d9a6d273555e… を整えた値。
const REMINDER_B = '207a4070-8f18-4c07-8d87-d9a6d273555e';

const sealed = () => ({
  blob_id: randomUUID(),
  format_version: 1,
  key_id: 'k-test',
  nonce: randomBytes(12),
  ciphertext: randomBytes(8),
  tag: randomBytes(16),
});

const counts = (sent: readonly StreamNoticeMessage[]) =>
  sent.map((message) =>
    message.notice.schema === 'buddy.candidate-notice.v1'
      ? message.notice.alert_count
      : -1,
  );

interface Running {
  readonly store: DbWorkerClient;
  readonly wake: CandidateSnoozeWake;
  readonly sent: StreamNoticeMessage[];
  readonly checked: string[];
  readonly alertsIdle: () => Promise<void>;
  readonly observeAlert: (
    op: CandidateWriteOp,
    value: CandidateOpValues['candidate.transition'],
  ) => void;
  close(): Promise<void>;
}

async function startRunning(
  path: string,
  generation: string,
  clock: ReturnType<typeof fakeTimers>,
  now: () => number,
): Promise<Running> {
  const store = await DbWorkerClient.start({
    path,
    storeGeneration: generation,
    responseTimeoutMs: 10_000,
  });
  // 起動の直後に、前の起動で送出意図のまま残った記録を delivery_unknown にする（ADR 0196 の U596）。
  const recovered = await store.candidate({ kind: 'candidate.alert_recover' });
  assert.equal(recovered.ok, true);
  const sent: StreamNoticeMessage[] = [];
  const checked: string[] = [];
  const alerts = createCandidateAlerts({
    store,
    send: (message) => {
      sent.push(message);
      return 1;
    },
    privateConversation: () => false,
    now: () => new Date(now()),
    newId: () => randomUUID(),
    log: () => undefined,
    checkEvidence: () => async (row) => {
      checked.push(row.notification_key);
      return 'available';
    },
  });
  const wake = createCandidateSnoozeWake({
    store,
    run: async () => {
      await alerts.batch(() =>
        runCandidateMaintenance({
          client: store,
          zone: 'Asia/Tokyo',
          now: () => new Date(now()).toISOString(),
        }),
      );
    },
    now: () => new Date(now()),
    timers: clock.timers,
    startDelayMs: MINUTE,
    maxDelayMs: 5 * MINUTE,
    retryMs: MINUTE,
    log: () => undefined,
  });
  const offAlerts = store.onCandidateWrite(alerts.observe);
  const offWake = store.onCandidateWrite(wake.observe);
  wake.start();
  return {
    store,
    wake,
    sent,
    checked,
    alertsIdle: () => alerts.idle(),
    observeAlert: (op, value) => {
      alerts.observe(op, value);
    },
    async close() {
      offWake();
      wake.stop();
      await wake.idle();
      offAlerts();
      await alerts.idle();
      await store.close();
    },
  };
}

const reminderRows = async (store: DbWorkerClient, key: string) => {
  const read = await store.candidate({
    kind: 'candidate.alert_records',
    notification_key: key,
  });
  assert.equal(read.ok, true);
  return (
    read as { value: CandidateOpValues['candidate.alert_records'] }
  ).value.records.filter((record) => record.reminder_id !== '');
};

test('through the real DB worker the snooze time alerts once, and after a restart the same reminder is never alerted again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'buddy-snooze-wake-'));
  const path = join(dir, 'buddy.sqlite');
  const generation = randomUUID();
  let now = Date.parse('2031-01-01T09:58:00Z');
  try {
    const migrated = await DbWorkerClient.start({
      path,
      storeGeneration: generation,
      responseTimeoutMs: 10_000,
    });
    await migrated.close();
    // 候補の由来（予定の元情報の行。合成）と、OS 通知の入。
    const db = openWriteConnection(path, { platform: 'macos' });
    try {
      db.exec(
        "INSERT INTO connections VALUES ('c-1', 'google', NULL, 'keystore:c-1', 'active', 'read_write', '[]', '{}', 1, 1)",
      );
      db.prepare(
        "INSERT INTO sync_scopes (scope_id, connection_id, scope_revision, active_generation, executor_generation) VALUES ('sc-1', 'c-1', 0, 0, 0)",
      ).run();
      db.prepare(
        "INSERT INTO source_items (provider, account_id, remote_id, source_revision, scope_id, published_generation, fetched_at, body_blob_id) VALUES ('google', 'acct-1', 'evt-1', 'rev-1', 'sc-1', 0, 1000, NULL)",
      ).run();
      db.prepare(
        "INSERT INTO candidate_alert_settings (setting_id, os_notification, settings_revision, updated_at) VALUES (1, 'on', 1, 0)",
      ).run();
    } finally {
      db.close();
    }
    const first = await DbWorkerClient.start({
      path,
      storeGeneration: generation,
      responseTimeoutMs: 10_000,
    });
    // 候補を 2 件作り、後で知らせるにしておく（A は 10:00、B は 10:30）。通知の受け手を付ける前に作る。
    const ids = new Map<string, string>();
    for (const [key, until] of [
      [KEY_A, '2031-01-01T10:00:00Z'],
      [KEY_B, '2031-01-01T10:30:00Z'],
    ] as const) {
      const id = randomUUID();
      ids.set(key, id);
      const created = await first.candidate({
        kind: 'candidate.create',
        input: {
          candidate_id: id,
          candidate_kind: 'research_done',
          notification_key: key,
          request_entity_id: null,
          request_revision: null,
          source_revision: null,
          deadline: { kind: 'date', date: '2031-01-10' },
          initial_import: false,
          unread_partial: false,
          related_analysis: null,
          received_at: '2031-01-01T00:00:00Z',
          created_at: '2031-01-01T00:00:00Z',
          title: sealed(),
          excerpt: null,
          origins: [{ source_kind: 'source_item', source_id: 'evt-1' }],
        },
      });
      assert.equal(created.ok, true, JSON.stringify(created));
      const snoozed = await first.candidate({
        kind: 'candidate.transition',
        input: {
          candidate_id: id,
          event: 'snooze',
          expected_state: 'new',
          zone: 'Asia/Tokyo',
          snooze_until: until,
          now: '2031-01-01T00:00:01Z',
        },
      });
      assert.equal(snoozed.ok, true, JSON.stringify(snoozed));
    }
    await first.close();

    const clock = fakeTimers();
    const running = await startRunning(path, generation, clock, () => now);
    // 起動の猶予（1 分）の後に読み、A の期限（1 分後）にタイマーを置く。
    assert.equal(clock.waiting(), MINUTE);
    now += MINUTE;
    clock.fire();
    await running.wake.idle();
    assert.equal(clock.waiting(), MINUTE);
    now += MINUTE;
    clock.fire();
    await running.wake.idle();
    await running.alertsIdle();
    // A だけが new に戻り、根拠を確かめて OS 通知を 1 通（数 1）。次は B の期限（30 分後、上限の 5 分で読み直す）。
    assert.deepEqual(counts(running.sent), [1]);
    assert.deepEqual(running.checked, [KEY_A]);
    assert.deepEqual(await reminderRows(running.store, KEY_A), [
      { notification_key: KEY_A, reminder_id: REMINDER_A, status: 'delivered' },
    ]);
    assert.equal(clock.waiting(), 5 * MINUTE);
    // B の再通知の送出意図だけが書けて、知らせる前に止まった（異常終了）ものとする。
    const intent = await running.store.candidate({
      kind: 'candidate.alert_intent',
      input: {
        delivery_id: randomUUID(),
        notification_key: KEY_B,
        reminder_id: REMINDER_B,
        settings_revision: '1',
        intent_at: new Date(now).toISOString(),
      },
    });
    assert.equal(intent.ok, true, JSON.stringify(intent));
    await running.close();

    // 再起動。送出意図のままの B は delivery_unknown になる（鳴らし直さない）。
    const clock2 = fakeTimers();
    const again = await startRunning(path, generation, clock2, () => now);
    assert.deepEqual(await reminderRows(again.store, KEY_B), [
      {
        notification_key: KEY_B,
        reminder_id: REMINDER_B,
        status: 'delivery_unknown',
      },
    ]);
    // 同じ A のスヌーズの終わりがもう一度届いても出さない（根拠も読まない）。
    again.observeAlert(
      {
        kind: 'candidate.transition',
        input: {
          candidate_id: ids.get(KEY_A) as string,
          event: 'snooze_elapsed',
          expected_state: 'snoozed',
          zone: 'Asia/Tokyo',
          snooze_until: null,
          now: '2031-01-01T10:00:00Z',
        },
      },
      {
        candidate_id: ids.get(KEY_A) as string,
        from: 'snoozed',
        to: 'new',
        state_changed_at: Date.parse('2031-01-01T10:00:00Z'),
        elapsed_snooze_until: Date.parse('2031-01-01T10:00:00Z'),
      },
    );
    await again.alertsIdle();
    // B の期限が来ても、同じ再通知の ID の記録があるので出さない（件数の知らせだけ）。
    now = Date.parse('2031-01-01T10:30:00Z');
    clock2.fire();
    await again.wake.idle();
    await again.alertsIdle();
    assert.deepEqual(counts(again.sent), [0, 0]);
    assert.deepEqual(again.checked, []);
    const state = await again.store.candidate({
      kind: 'candidate.get',
      candidate_id: ids.get(KEY_B) as string,
    });
    assert.equal(
      (state as { value: CandidateOpValues['candidate.get'] }).value.candidate
        ?.state,
      'new',
    );
    assert.equal(clock2.waiting(), null);
    assert.deepEqual(await reminderRows(again.store, KEY_A), [
      { notification_key: KEY_A, reminder_id: REMINDER_A, status: 'delivered' },
    ]);
    await again.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
