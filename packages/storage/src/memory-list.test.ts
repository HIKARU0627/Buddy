// 記憶の一覧の命令（memory.list。UI-10 の忘却の画面、ADR 0183）。合成の世界（forget-test-support.ts の seedWorld）に、
// 元情報から作った記憶・見直し待ちの記憶・削除の期限を過ぎた記憶・削除済みの記憶を足して確かめる。
// 期待値は手で書いた（並び・件数・期限の境界）。本文の封筒は合成の乱数で、ここでは開かない（開くのは Core）。

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { MemoryOpValues, SqliteDatabase } from './index.js';
import {
  M,
  M2,
  M_OTHER,
  blob,
  memoryOp,
  reasons,
  value,
  withWorld,
} from './forget-test-support.js';

const DAY = 86_400_000;
type Listed = MemoryOpValues['memory.list'];

const SOURCE_ITEM_MEMORY = 'a1000000-0000-4000-8000-000000000001';
const REVIEW_MEMORY = 'a1000000-0000-4000-8000-000000000002';
const EXPIRED_MEMORY = 'a1000000-0000-4000-8000-000000000003';
const DELETED_MEMORY = 'a1000000-0000-4000-8000-000000000004';
const NO_TEXT_MEMORY = 'a1000000-0000-4000-8000-000000000005';
// 元サービスの生の ID（合成）。一覧の値に出てこないことを確かめる。
const RAW_SOURCE_ID = 'mail-synthetic-raw-0001';

function insert(
  db: SqliteDatabase,
  memoryId: string,
  options: {
    readonly kind: string;
    readonly status: 'active' | 'review_pending' | 'deleted';
    readonly createdAt: number;
    readonly reviewAt: number;
    readonly deleteAt: number | null;
    readonly origin?: 'auto_extraction' | 'explicit_request';
    readonly textOwner?: string;
  },
): void {
  const text = blob(
    db,
    'memory_text',
    'memories',
    options.textOwner ?? memoryId,
  );
  const key = blob(db, 'memory_target_key', 'memories', memoryId);
  db.prepare(
    'INSERT INTO memories (memory_id, origin, kind, text_blob_id, target_key_blob_id, target_key_hash, dedupe_key, status, created_at, review_at, delete_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    memoryId,
    options.origin ?? 'explicit_request',
    options.kind,
    text,
    key,
    memoryId.replaceAll('-', '').padEnd(64, 'e'),
    memoryId.replaceAll('-', '').padEnd(64, 'f'),
    options.status,
    options.createdAt,
    options.reviewAt,
    options.deleteAt,
  );
}

test('memory.list: newest first, live and review-pending only, source counts without IDs', async () => {
  await withWorld((db) => {
    // 元情報 2 件と発言 1 件から作った記憶（新しい）。
    insert(db, SOURCE_ITEM_MEMORY, {
      kind: 'routine',
      status: 'active',
      createdAt: 5000,
      reviewAt: 9_000_000_000_000,
      deleteAt: null,
      origin: 'auto_extraction',
    });
    for (const [kind, id] of [
      ['source_item', RAW_SOURCE_ID],
      ['source_item', 'mail-synthetic-raw-0002'],
      ['turn', '33333333-3333-4333-8333-333333333333'],
    ] as const)
      db.prepare(
        'INSERT INTO memory_sources (memory_id, source_kind, source_id) VALUES (?, ?, ?)',
      ).run(SOURCE_ITEM_MEMORY, kind, id);
    // 見直し待ち（削除の期限は見直しから 30 日）。
    insert(db, REVIEW_MEMORY, {
      kind: 'goal',
      status: 'review_pending',
      createdAt: 4000,
      reviewAt: 10 * DAY,
      deleteAt: 40 * DAY,
    });
    // 見直し待ちのまま削除の期限を過ぎた記憶（掃除の前）と、削除済みの記憶は出さない。
    insert(db, EXPIRED_MEMORY, {
      kind: 'goal',
      status: 'review_pending',
      createdAt: 3000,
      reviewAt: 5 * DAY,
      deleteAt: 35 * DAY,
    });
    insert(db, DELETED_MEMORY, {
      kind: 'person',
      status: 'deleted',
      createdAt: 6000,
      reviewAt: 9_000_000_000_000,
      deleteAt: 9_000_000_000_001,
    });
    const now = 35 * DAY;
    const listed = value<Listed>(
      memoryOp(db, { kind: 'memory.list', limit: 1000, now }),
    );
    // 新しい順。同じ時刻（seedWorld の 3 件は 1000）は ID の順。
    assert.deepEqual(
      listed.rows.map((row) => row.memory_id),
      [SOURCE_ITEM_MEMORY, REVIEW_MEMORY, M, M2, M_OTHER],
    );
    assert.equal(listed.truncated, false);
    const first = listed.rows[0];
    assert(first !== undefined);
    assert.equal(first.kind, 'routine');
    assert.equal(first.origin, 'auto_extraction');
    assert.equal(first.status, 'active');
    assert.equal(first.delete_at, null);
    assert.deepEqual(first.source_counts, {
      turn: 1,
      source_item: 2,
      memory: 0,
    });
    assert(first.text !== null);
    assert.equal(first.text.nonce.length, 12);
    assert.equal(first.text.tag.length, 16);
    const review = listed.rows[1];
    assert(review !== undefined);
    assert.equal(review.status, 'review_pending');
    assert.equal(review.review_at, 10 * DAY);
    assert.equal(review.delete_at, 40 * DAY);
    // M2 は M から作った記憶（由来は記憶 1 件）。
    assert.deepEqual(listed.rows[3]?.source_counts, {
      turn: 0,
      source_item: 0,
      memory: 1,
    });
    // 由来の ID・元サービスの生の ID・対象キーの hash・内容の HMAC は値に入らない。
    const text = JSON.stringify(listed, (_key, item: unknown) =>
      item instanceof Uint8Array ? null : item,
    );
    assert(!text.includes(RAW_SOURCE_ID));
    assert(!text.includes('33333333-3333-4333-8333-333333333333'));
    assert(!text.includes('dedupe'));
    assert(!text.includes('target_key'));

    // 削除の期限の 1 ms 前は出す（期限ちょうどは出さない）。
    const before = value<Listed>(
      memoryOp(db, { kind: 'memory.list', limit: 1000, now: now - 1 }),
    );
    assert(before.rows.some((row) => row.memory_id === EXPIRED_MEMORY));
  });
});

test('memory.list: the limit cuts the list and says so; a text envelope of another owner is not returned', async () => {
  await withWorld((db) => {
    const cut = value<Listed>(
      memoryOp(db, { kind: 'memory.list', limit: 2, now: 2000 }),
    );
    assert.deepEqual(
      cut.rows.map((row) => row.memory_id),
      [M, M2],
    );
    assert.equal(cut.truncated, true);
    const exact = value<Listed>(
      memoryOp(db, { kind: 'memory.list', limit: 3, now: 2000 }),
    );
    assert.equal(exact.rows.length, 3);
    assert.equal(exact.truncated, false);
    // 本文の封筒の持ち主が別の行（差し替え）なら、封筒を返さない（Core は一覧全体を 503 にする）。
    insert(db, NO_TEXT_MEMORY, {
      kind: 'lexicon',
      status: 'active',
      createdAt: 7000,
      reviewAt: 9_000_000_000_000,
      deleteAt: null,
      textOwner: randomUUID(),
    });
    const listed = value<Listed>(
      memoryOp(db, { kind: 'memory.list', limit: 1000, now: 8000 }),
    );
    assert.equal(listed.rows[0]?.memory_id, NO_TEXT_MEMORY);
    assert.equal(listed.rows[0]?.text, null);
  });
});

test('memory.list: rejects a limit outside 1..1000 and a bad clock', async () => {
  await withWorld((db) => {
    for (const limit of [0, 1001, 1.5, -1])
      assert.deepEqual(
        reasons(memoryOp(db, { kind: 'memory.list', limit, now: 1 })),
        ['limit_invalid'],
        String(limit),
      );
    assert.deepEqual(
      reasons(memoryOp(db, { kind: 'memory.list', limit: 10, now: -1 })),
      ['now_invalid'],
    );
  });
});

// 一覧の命令が記憶の表から読んだ行の数を数える（ADR 0183 の残り。全行を読まずに、出す行が limit + 1 件になったら止まること）。
// better-sqlite3 の文の iterate を試験の間だけ包み、記憶の表を読む文（一覧の SELECT）の行だけを数える。
function countListReads(db: SqliteDatabase, run: () => void): number {
  const proto = Object.getPrototypeOf(db.prepare('SELECT 1')) as {
    iterate: (...args: unknown[]) => IterableIterator<unknown>;
  };
  const original = proto.iterate;
  let read = 0;
  proto.iterate = function (this: { source: string }, ...args: unknown[]) {
    const inner = original.apply(this, args);
    if (!this.source.includes('FROM memories WHERE')) return inner;
    const counted: IterableIterator<unknown> = {
      [Symbol.iterator]() {
        return counted;
      },
      next() {
        const step = inner.next();
        if (step.done !== true) read += 1;
        return step;
      },
      return(result?: unknown) {
        return inner.return?.(result) ?? { done: true, value: result };
      },
    };
    return counted;
  };
  try {
    run();
  } finally {
    proto.iterate = original;
  }
  return read;
}

function listCounted(
  db: SqliteDatabase,
  limit: number,
  now: number,
): { readonly listed: Listed; readonly read: number } {
  let listed: Listed | undefined;
  const read = countListReads(db, () => {
    listed = value<Listed>(memoryOp(db, { kind: 'memory.list', limit, now }));
  });
  assert(listed !== undefined);
  return { listed, read };
}

const nth = (n: number) =>
  `b2000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const FAR = 9_000_000_000_000;

test('memory.list: stops reading once limit + 1 rows are shown; expired review-pending rows are skipped and not counted', async () => {
  await withWorld((db) => {
    const now = 35 * DAY;
    // 表の並び（新しい順）: A, B, C, D, E, F, M, M2, M_OTHER（seedWorld の 3 件は 1000）。削除済みは SQL が読まない。
    insert(db, nth(0), {
      kind: 'goal',
      status: 'deleted',
      createdAt: 9500,
      reviewAt: FAR,
      deleteAt: FAR + 1,
    });
    // A: 保存中。
    insert(db, nth(1), {
      kind: 'goal',
      status: 'active',
      createdAt: 9000,
      reviewAt: FAR,
      deleteAt: null,
    });
    // B: 見直し待ち。削除の期限は 40 日（出す）。
    insert(db, nth(2), {
      kind: 'goal',
      status: 'review_pending',
      createdAt: 8000,
      reviewAt: 10 * DAY,
      deleteAt: 40 * DAY,
    });
    // C: 見直し待ち。保存した削除日が 35 日＝now ちょうど（出さない）。
    insert(db, nth(3), {
      kind: 'goal',
      status: 'review_pending',
      createdAt: 7000,
      reviewAt: 5 * DAY,
      deleteAt: 35 * DAY,
    });
    // D: 見直し待ち。保存した削除日は 50 日だが、見直し日＋30 日＝35 日＝now ちょうどに戻す（出さない）。
    insert(db, nth(4), {
      kind: 'goal',
      status: 'review_pending',
      createdAt: 6000,
      reviewAt: 5 * DAY,
      deleteAt: 50 * DAY,
    });
    // E: 見直し待ち。保存した削除日は 100 日だが、見直し日＋30 日＝36 日に戻す（出す）。
    insert(db, nth(5), {
      kind: 'goal',
      status: 'review_pending',
      createdAt: 5000,
      reviewAt: 6 * DAY,
      deleteAt: 100 * DAY,
    });
    // F: 見直し待ち。保存した削除日は 100 日だが、見直し日＋30 日＝34 日に戻す（出さない）。
    insert(db, nth(6), {
      kind: 'goal',
      status: 'review_pending',
      createdAt: 4500,
      reviewAt: 4 * DAY,
      deleteAt: 100 * DAY,
    });
    const [A, B, C, D, E, F] = [nth(1), nth(2), nth(3), nth(4), nth(5), nth(6)];
    const cases: readonly {
      readonly limit: number;
      readonly ids: readonly string[];
      readonly truncated: boolean;
      readonly read: number;
    }[] = [
      // 出す行は 6 件。上限ちょうどは全部（9 行）を読み、打ち切らない。
      { limit: 6, ids: [A, B, E, M, M2, M_OTHER], truncated: false, read: 9 },
      // 上限＋1: 7 件目に出す M_OTHER（9 行目）まで読んで打ち切りを知らせる。
      { limit: 5, ids: [A, B, E, M, M2], truncated: true, read: 9 },
      // 3 件目に出す E（5 行目）で止まる。C・D は数えず、F・M・M2・M_OTHER は読まない。
      { limit: 2, ids: [A, B], truncated: true, read: 5 },
      { limit: 3, ids: [A, B, E], truncated: true, read: 7 },
      { limit: 1, ids: [A], truncated: true, read: 2 },
      {
        limit: 1000,
        ids: [A, B, E, M, M2, M_OTHER],
        truncated: false,
        read: 9,
      },
    ];
    for (const item of cases) {
      const { listed, read } = listCounted(db, item.limit, now);
      assert.deepEqual(
        listed.rows.map((row) => row.memory_id),
        item.ids,
        String(item.limit),
      );
      assert.equal(listed.truncated, item.truncated, String(item.limit));
      assert.equal(read, item.read, String(item.limit));
    }
    // E は見直し待ちのまま、保存した削除日（100 日）を返す（補正は出す・出さないの判定だけに使う）。
    const three = listCounted(db, 3, now).listed;
    assert.equal(three.rows[2]?.status, 'review_pending');
    assert.equal(three.rows[2]?.delete_at, 100 * DAY);
    // F の期限（34 日）の 1 ms 前は、C・D・F も並びのまま出す。
    const before = listCounted(db, 1000, 34 * DAY - 1).listed;
    assert.deepEqual(
      before.rows.map((row) => row.memory_id),
      [A, B, C, D, E, F, M, M2, M_OTHER],
    );
  });
});

test('memory.list: at the 1000 limit, exactly 1000 shown rows are not truncated and 1001 are, without reading the rest', async () => {
  await withWorld((db) => {
    const now = 35 * DAY;
    const expired = [nth(5000), nth(5001), nth(5002)];
    db.transaction(() => {
      // 自分で足す 997 件（新しい順に 0..996 番）と seedWorld の 3 件（1000）で、出す行はちょうど 1000 件。
      // 250 番と 750 番は期限前の見直し待ち（出す）。
      for (let i = 0; i < 997; i += 1) {
        const pending = i === 250 || i === 750;
        insert(db, nth(i), {
          kind: 'preference',
          status: pending ? 'review_pending' : 'active',
          createdAt: 10_000_000 - 10 * i,
          reviewAt: pending ? 10 * DAY : FAR,
          deleteAt: pending ? 40 * DAY : null,
        });
      }
      // 0 番・500 番・996 番のすぐ後に、期限ちょうどの見直し待ちを 1 件ずつ挟む（出さない。上限に数えない）。
      for (const [id, i] of [
        [expired[0], 0],
        [expired[1], 500],
        [expired[2], 996],
      ] as const)
        insert(db, id ?? '', {
          kind: 'preference',
          status: 'review_pending',
          createdAt: 10_000_000 - 10 * i - 5,
          reviewAt: 5 * DAY,
          deleteAt: 35 * DAY,
        });
    })();
    // 上限ちょうど: 1000 件を返し、打ち切らない。読んだ行は 997 + 3 + 3 = 1003（全部）。
    const exact = listCounted(db, 1000, now);
    assert.equal(exact.listed.rows.length, 1000);
    assert.equal(exact.listed.truncated, false);
    assert.equal(exact.read, 1003);
    assert.equal(exact.listed.rows[0]?.memory_id, nth(0));
    assert.equal(exact.listed.rows[1]?.memory_id, nth(1));
    assert.equal(exact.listed.rows[250]?.status, 'review_pending');
    assert.equal(exact.listed.rows[996]?.memory_id, nth(996));
    assert.equal(exact.listed.rows[999]?.memory_id, M_OTHER);
    assert(!exact.listed.rows.some((row) => expired.includes(row.memory_id)));
    // 上限＋1: 最も古い 1 件（500）を足すと、1000 件を返して打ち切りを知らせる。足した行は返さない。
    insert(db, nth(9000), {
      kind: 'preference',
      status: 'active',
      createdAt: 500,
      reviewAt: FAR,
      deleteAt: null,
    });
    const over = listCounted(db, 1000, now);
    assert.equal(over.listed.rows.length, 1000);
    assert.equal(over.listed.truncated, true);
    assert.equal(over.listed.rows[999]?.memory_id, M_OTHER);
    assert.equal(over.read, 1004);
    // さらに古い行が 5 件あっても、1001 件目（9000 番）で止まり、後ろの行は読まない。
    for (let n = 0; n < 5; n += 1)
      insert(db, nth(9100 + n), {
        kind: 'preference',
        status: 'active',
        createdAt: 100 + n,
        reviewAt: FAR,
        deleteAt: null,
      });
    const more = listCounted(db, 1000, now);
    assert.equal(more.listed.rows.length, 1000);
    assert.equal(more.listed.truncated, true);
    assert.equal(more.read, 1004);
  });
});
