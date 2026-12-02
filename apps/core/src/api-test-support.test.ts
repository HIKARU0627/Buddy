// 試験の道具 copyMigratedDatabase・copyMigrationsOnlyDatabase（移行済みの DB の雛形を写す。Issue #348、ADR 0206）の試験。
// 雛形から起動した DB が、新しいファイルから DB worker を起動した DB と同じ表・版・store_generation になること、
// 試験ごとに別のファイルになること、既にある DB を上書きしないことを確かめる。期待値の store_generation は手で書いた値。
// マイグレーションだけの雛形は、新しいファイルに applyMigrations した DB と同じ表・版で、store_generation を持たず、
// 写した DB への applyMigrations が何も適用しない（書込みをしない）ことを確かめる。
// seedMigratedCoreDatabase（ADR 0219）は、雛形を写したデータディレクトリで起動した Core が、新しいデータディレクトリで
// 起動した Core と同じ扱い（世代は新規作成・鍵の照合値は保存・同じ表と schema_meta の鍵・同じファイル）になること、
// 起動し直しは DB の値・照合値の一致になること、DB の名前で始まるファイルや復元の差し替えの記録があれば写さないことを
// 確かめる。期待値の扱い（created・stored など）は手で書いた。

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createMockKeyStore } from '@buddy/platform';
import {
  DbWorkerClient,
  applyMigrations,
  openWriteConnection,
} from '@buddy/storage';
import type { SqliteDatabase } from '@buddy/storage';
import {
  CORE_DB_FILE,
  CORE_RESTORE_INSTALL_JOURNAL,
  copyMigratedDatabase,
  copyMigrationsOnlyDatabase,
  onCleanup,
  seedMigratedCoreDatabase,
  tempDir,
} from './api-test-support.js';
import { startCore } from './core.js';
import type { CoreHandle } from './core.js';
import { DB_FILE } from './paths.js';
import { RESTORE_INSTALL_JOURNAL } from './restore-install.js';

const GENERATION = '00000000-0000-4000-8000-0000000000cc';

function read<T>(path: string, body: (db: SqliteDatabase) => T): T {
  const db = openWriteConnection(path, { platform: 'macos' });
  try {
    return body(db);
  } finally {
    db.close();
  }
}

const schemaOf = (db: SqliteDatabase) =>
  db
    .prepare(
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
    )
    .all();
const metaOf = (db: SqliteDatabase) =>
  db.prepare('SELECT key, value FROM schema_meta ORDER BY key').all();

async function startAndClose(path: string): Promise<void> {
  const store = await DbWorkerClient.start({
    path,
    storeGeneration: GENERATION,
    responseTimeoutMs: 10_000,
  });
  await store.close();
}

test('移行済みの雛形から起動した DB は、新しいファイルから起動した DB と同じ表・版・store_generation になる', async (t) => {
  const dir = await tempDir(t, 'buddy-template-check-');
  const fresh = join(dir, 'fresh', 'buddy.sqlite');
  const copied = join(dir, 'copied', 'data', 'buddy.sqlite');
  await startAndClose(fresh);
  await copyMigratedDatabase(copied, GENERATION);
  await startAndClose(copied);
  const [freshSchema, freshMeta] = read(fresh, (db) => [
    schemaOf(db),
    metaOf(db),
  ]);
  const [copiedSchema, copiedMeta, journal] = read(copied, (db) => [
    schemaOf(db),
    metaOf(db),
    db.pragma('journal_mode', { simple: true }),
  ]);
  assert.ok(freshSchema.length > 0);
  assert.deepEqual(copiedSchema, freshSchema);
  assert.deepEqual(copiedMeta, freshMeta);
  assert.deepEqual(
    copiedMeta.filter(
      (row) => (row as { key: string }).key === 'store_generation',
    ),
    [{ key: 'store_generation', value: GENERATION }],
  );
  assert.equal(journal, 'wal');
});

test('写した DB は試験ごとに別のファイルで、片方への書込みはもう片方と雛形に残らない。既にある DB は上書きしない', async (t) => {
  const dir = await tempDir(t, 'buddy-template-isolation-');
  const first = join(dir, 'a', 'buddy.sqlite');
  const second = join(dir, 'b', 'buddy.sqlite');
  await copyMigratedDatabase(first, GENERATION);
  const store = await DbWorkerClient.start({
    path: first,
    storeGeneration: GENERATION,
    responseTimeoutMs: 10_000,
  });
  onCleanup(t, () => store.close());
  read(first, (db) =>
    db
      .prepare(
        "INSERT INTO devices VALUES ('dev-template', '合成の端末', 'macos', 0, X'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', 1000, NULL, NULL)",
      )
      .run(),
  );
  await copyMigratedDatabase(second, GENERATION);
  const count = (path: string) =>
    read(
      path,
      (db) =>
        db.prepare('SELECT COUNT(*) AS n FROM devices').get() as { n: number },
    ).n;
  assert.equal(count(first), 1);
  assert.equal(count(second), 0);
  // 既にあるファイルへは写さない（試験の DB を雛形で消さない）。
  await assert.rejects(copyMigratedDatabase(first, GENERATION), {
    code: 'EEXIST',
  });
  assert.equal(count(first), 1);
  assert.ok(existsSync(second));
});

test('マイグレーションだけの雛形は、新しいファイルに applyMigrations した DB と同じ表・版で、store_generation を持たない', async (t) => {
  const dir = await tempDir(t, 'buddy-migrations-template-');
  const fresh = join(dir, 'fresh', 'buddy.sqlite');
  const copied = join(dir, 'copied', 'data', 'buddy.sqlite');
  const freshDb = openWriteConnection(fresh, { platform: 'macos' });
  try {
    applyMigrations(freshDb);
  } finally {
    freshDb.close();
  }
  assert.equal(copyMigrationsOnlyDatabase(copied), copied);
  const [freshSchema, freshMeta] = read(fresh, (db) => [
    schemaOf(db),
    metaOf(db),
  ]);
  const [copiedSchema, copiedMeta, journal, rerun] = read(copied, (db) => [
    schemaOf(db),
    metaOf(db),
    db.pragma('journal_mode', { simple: true }),
    applyMigrations(db),
  ]);
  assert.ok(freshSchema.length > 0);
  assert.deepEqual(copiedSchema, freshSchema);
  assert.deepEqual(copiedMeta, freshMeta);
  assert.deepEqual(
    copiedMeta.filter(
      (row) => (row as { key: string }).key === 'store_generation',
    ),
    [],
  );
  assert.equal(journal, 'wal');
  // 写した DB への applyMigrations は、適用済みの照合だけで何も適用しない。
  assert.deepEqual(rerun.applied, []);
  assert.equal(rerun.from, rerun.to);
});

test('マイグレーションだけの雛形の写しは試験ごとに別のファイルで、既にある DB はそのまま開き直す（上書きしない）', async (t) => {
  const dir = await tempDir(t, 'buddy-migrations-isolation-');
  const first = copyMigrationsOnlyDatabase(join(dir, 'a', 'buddy.sqlite'));
  read(first, (db) =>
    db
      .prepare(
        "INSERT INTO devices VALUES ('dev-template', '合成の端末', 'macos', 0, X'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd', 1000, NULL, NULL)",
      )
      .run(),
  );
  const second = copyMigrationsOnlyDatabase(join(dir, 'b', 'buddy.sqlite'));
  const count = (path: string) =>
    read(
      path,
      (db) =>
        db.prepare('SELECT COUNT(*) AS n FROM devices').get() as { n: number },
    ).n;
  assert.equal(count(first), 1);
  assert.equal(count(second), 0);
  // 既にあるファイル（同じ DB を開き直す試験）は写さずにそのまま返す。
  assert.equal(copyMigrationsOnlyDatabase(first), first);
  assert.equal(count(first), 1);
});

// 合成のデータ鍵（値に意味はない）。
const CORE_KEY = Buffer.alloc(32, 0x5a).toString('base64');

async function startPlainCore(
  t: test.TestContext,
  dataDir: string,
  logs: string[],
): Promise<CoreHandle> {
  const handle = await startCore({
    dataDir,
    keyStore: createMockKeyStore({ stored: CORE_KEY }),
    shutdownGraceMs: 200,
    probeTimeoutMs: 300,
    log: (message) => logs.push(message),
  });
  onCleanup(t, () => handle.stop('test').catch(() => undefined));
  return handle;
}

// schema_meta の鍵（値は世代の UUID が起動ごとに違うので比べない）。
const metaKeysOf = (db: SqliteDatabase) =>
  (metaOf(db) as { key: string }[]).map((row) => row.key);
const storeLog = (logs: string[]) =>
  logs.filter((line) => line.startsWith('DB を開きました'));

test('雛形を写したデータディレクトリで起動した Core は、新しいデータディレクトリで起動した Core と同じ扱いになる（ADR 0219）', async (t) => {
  const dir = await tempDir(t, 'bcs-');
  // macOS の一時ディレクトリは長く、制御の socket のパスの上限（socket_path_too_long）に当たるので、名前を短くする。
  const freshDir = join(dir, 'f', 'd');
  const seededDir = join(dir, 's', 'd');
  assert.equal(seedMigratedCoreDatabase(seededDir), true);
  if (process.platform !== 'win32')
    assert.equal(statSync(seededDir).mode & 0o777, 0o700);

  const freshLogs: string[] = [];
  const seededLogs: string[] = [];
  const fresh = await startPlainCore(t, freshDir, freshLogs);
  const seeded = await startPlainCore(t, seededDir, seededLogs);
  for (const handle of [fresh, seeded]) {
    assert.equal(handle.storeGenerationSource, 'created');
    assert.equal(handle.dataKeyCheck, 'stored');
  }
  assert.equal(seeded.schemaVersion, fresh.schemaVersion);
  assert.notEqual(seeded.storeGeneration, fresh.storeGeneration);
  assert.deepEqual(storeLog(seededLogs), storeLog(freshLogs));
  assert.match(
    storeLog(seededLogs)[0] ?? '',
    /世代: 新規作成、鍵の照合値: 保存/u,
  );
  await fresh.stop('test');
  await seeded.stop('test');

  // 停止の後のデータディレクトリ: 同じファイル（時計の状態・忘却台帳など）、同じ表・schema_meta の鍵。
  assert.deepEqual(readdirSync(seededDir).sort(), readdirSync(freshDir).sort());
  const dbOf = (dataDir: string) => join(dataDir, 'buddy.sqlite');
  const [freshSchema, freshKeys] = read(dbOf(freshDir), (db) => [
    schemaOf(db),
    metaKeysOf(db),
  ]);
  const [seededSchema, seededKeys] = read(dbOf(seededDir), (db) => [
    schemaOf(db),
    metaKeysOf(db),
  ]);
  assert.ok(freshSchema.length > 0);
  assert.deepEqual(seededSchema, freshSchema);
  assert.deepEqual(seededKeys, freshKeys);
  assert.ok(seededKeys.includes('store_generation'));

  // 起動し直しは写さず、DB の値と照合値の一致で起動する。
  assert.equal(seedMigratedCoreDatabase(seededDir), false);
  const restartLogs: string[] = [];
  const restarted = await startPlainCore(t, seededDir, restartLogs);
  assert.equal(restarted.storeGenerationSource, 'database');
  assert.equal(restarted.dataKeyCheck, 'matched');
  assert.equal(restarted.storeGeneration, seeded.storeGeneration);
});

test('DB の名前で始まるファイルや復元の差し替えの記録があるデータディレクトリには写さない（ADR 0219）', async (t) => {
  // 道具の持つ名前が、製品の DB・復元の差し替えの記録の名前と同じであること。
  assert.equal(CORE_DB_FILE, DB_FILE);
  assert.equal(CORE_RESTORE_INSTALL_JOURNAL, RESTORE_INSTALL_JOURNAL);
  const dir = await tempDir(t, 'buddy-core-seed-skip-');
  const cases: readonly (readonly [string, string])[] = [
    ['db', 'buddy.sqlite'],
    ['wal', 'buddy.sqlite-wal'],
    ['aside', 'buddy.sqlite.pre-restore-00000000-0000-4000-8000-0000000000dd'],
    ['journal', 'restore-install.json'],
  ];
  for (const [name, file] of cases) {
    const dataDir = join(dir, name);
    await mkdir(dataDir, { recursive: true, mode: 0o700 });
    await writeFile(join(dataDir, file), `synthetic-${name}`, { mode: 0o600 });
    assert.equal(seedMigratedCoreDatabase(dataDir), false, name);
    assert.deepEqual(readdirSync(dataDir), [file], name);
    assert.equal(
      readFileSync(join(dataDir, file), 'utf8'),
      `synthetic-${name}`,
      name,
    );
  }
  // DB と関係のない設定ファイルだけなら写す（予算の設定を先に置く試験）。
  const withConfig = join(dir, 'config');
  await mkdir(withConfig, { recursive: true, mode: 0o700 });
  await writeFile(join(withConfig, 'budget.json'), '{}', { mode: 0o600 });
  assert.equal(seedMigratedCoreDatabase(withConfig), true);
  assert.deepEqual(readdirSync(withConfig).sort(), [
    'buddy.sqlite',
    'budget.json',
  ]);
});
