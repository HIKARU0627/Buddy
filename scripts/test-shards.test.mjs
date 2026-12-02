import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parse } from 'yaml';
import {
  discoverTests,
  parseShard,
  partition,
  readWeights,
  splitSerial,
} from './test-shards.mjs';

const synthetic = Array.from(
  { length: 23 },
  (_, i) => `apps/x/dist/t${String(i).padStart(2, '0')}.test.js`,
);

function assertExactlyOnce(files, shards) {
  const seen = shards.flat();
  assert.equal(seen.length, files.length, '重複または欠落');
  assert.deepEqual([...seen].sort(), [...files].sort());
}

test('どの総数でも、各ファイルはちょうど 1 つの shard に入る（実在の試験ファイルと重みで）', async () => {
  const files = await discoverTests();
  const weights = await readWeights();
  assert.ok(files.length > 100);
  for (let total = 1; total <= 8; total += 1) {
    assertExactlyOnce(files, partition(files, total, weights));
  }
});

test('割り当ては入力の並びに依らず決まる', async () => {
  const weights = await readWeights();
  const files = await discoverTests();
  assert.deepEqual(
    partition([...files].reverse(), 4, weights),
    partition(files, 4, weights),
  );
});

test('重みが無い新しいファイルも漏れなく分散する', () => {
  const shards = partition(synthetic, 4, { default_weight: 1 });
  assertExactlyOnce(synthetic, shards);
  const sizes = shards.map((list) => list.length);
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, sizes.join(','));
});

test('重いファイルは別の shard に分かれ、予約した負荷の shard には入りにくい', () => {
  const weights = {
    default_weight: 1,
    reserved: { 1: 100 },
    files: { 'a.test.mjs': 50, 'b.test.mjs': 50, 'c.test.mjs': 50 },
  };
  const shards = partition(
    ['a.test.mjs', 'b.test.mjs', 'c.test.mjs', 'd.test.mjs'],
    3,
    weights,
  );
  assert.deepEqual(shards[0], [], '予約した負荷の shard には入れない');
  const where = (name) => shards.findIndex((list) => list.includes(name));
  assert.notEqual(where('a.test.mjs'), where('b.test.mjs'));
  assertExactlyOnce(
    ['a.test.mjs', 'b.test.mjs', 'c.test.mjs', 'd.test.mjs'],
    shards,
  );
});

test('pinned のファイルは重みに依らず指定の shard に入り、番号が総数を超えると固定しない', () => {
  const weights = {
    default_weight: 1,
    reserved: { 1: 100 },
    pinned: { 'p.test.mjs': 1, 'q.test.mjs': 3 },
    files: { 'p.test.mjs': 50, 'a.test.mjs': 40 },
  };
  const files = ['a.test.mjs', 'b.test.mjs', 'p.test.mjs', 'q.test.mjs'];
  // 総数 3: p は予約で最も重い shard 1 でも 1 に、q は 3 に入る。残りは負荷の小さい方へ。
  assert.deepEqual(partition(files, 3, weights), [
    ['p.test.mjs'],
    ['a.test.mjs'],
    ['b.test.mjs', 'q.test.mjs'],
  ]);
  // 総数 2: q の 3 は範囲外なので固定せず、重みで入れる。
  assert.deepEqual(partition(files, 2, weights), [
    ['p.test.mjs'],
    ['a.test.mjs', 'b.test.mjs', 'q.test.mjs'],
  ]);
  for (let total = 1; total <= 5; total += 1)
    assertExactlyOnce(files, partition(files, total, weights));
});

test('shard の中で、pinned の統合試験は残りと分けて後に 1 つずつ実行する（並びは保つ）', () => {
  const weights = {
    pinned: { 'p.test.mjs': 1, 'q.test.mjs': 3 },
  };
  assert.deepEqual(
    splitSerial(
      ['q.test.mjs', 'a.test.mjs', 'p.test.mjs', 'b.test.mjs'],
      weights,
    ),
    {
      parallel: ['a.test.mjs', 'b.test.mjs'],
      serial: ['q.test.mjs', 'p.test.mjs'],
    },
  );
  assert.deepEqual(splitSerial(['a.test.mjs'], {}), {
    parallel: ['a.test.mjs'],
    serial: [],
  });
});

test('実在の重みで、B04 と B13 は同じ shard の中で 1 つずつ実行する側に入る', async () => {
  const weights = await readWeights();
  const files = await discoverTests();
  const shard = partition(files, 4, weights).find((group) =>
    group.includes('tests/integration/b04.test.mjs'),
  );
  const { serial } = splitSerial(shard, weights);
  assert.ok(serial.includes('tests/integration/b04.test.mjs'));
  assert.ok(serial.includes('tests/integration/b13.test.mjs'));
});

test('B04 と B07 の統合試験は同じ shard に入らず、全体の総数 4 でも別々になる', async () => {
  const shards = partition(await discoverTests(), 4, await readWeights());
  const where = (name) => shards.findIndex((list) => list.includes(name));
  const b07 = where('tests/integration/b07.test.mjs');
  const b04 = where('tests/integration/b04.test.mjs');
  assert.ok(b07 >= 0 && b04 >= 0);
  assert.notEqual(b07, b04);
  // 模擬証拠を作る shard は workflow の条件（verify-os.yml）と同じ: B06 は 1、B07 と B12 は 2、B04 と B13 は 3、B05 と B11 は 4。
  // B12 は、証拠を作る統合試験の固定の負荷がいちばん軽い shard 2（B07）に置く（B04・B05 と重ねない）。
  // B11 は、B12 を置いた後で固定の負荷がいちばん軽い shard 4（B05）に置く（ADR 0217）。
  // B13 は、B11 を置いた後で固定の負荷がいちばん軽い shard 3（B04）に置く（ADR 0218）。
  assert.deepEqual(
    [
      where('tests/integration/b06.test.mjs'),
      b07,
      b04,
      where('tests/integration/b05.test.mjs'),
      where('tests/integration/b12.test.mjs'),
      where('tests/integration/b11.test.mjs'),
      where('tests/integration/b13.test.mjs'),
    ],
    [0, 1, 2, 3, 1, 3, 2],
  );
});

test('--shard の指定を検査する', () => {
  assert.deepEqual(parseShard('2/4'), { index: 2, total: 4 });
  for (const bad of ['0/4', '5/4', '1/0', 'a/b', '1', '', undefined])
    assert.throws(() => parseShard(bad), bad);
  assert.throws(() => partition(synthetic, 0, {}));
});

// CI の構成: Verify (<os>) の名前が必須チェックとして成立し、shard の欠落が構成の時点で検出されること。
const ci = parse(
  await readFile(
    new URL('../.github/workflows/ci.yml', import.meta.url),
    'utf8',
  ),
);
const verifyOs = parse(
  await readFile(
    new URL('../.github/workflows/verify-os.yml', import.meta.url),
    'utf8',
  ),
);

// 模擬証拠の生成・artifact は macOS の既存 shard 2（B07）・shard 3（B04）だけで行う（ADR 0085）。
// 静的検査の条件（matrix.shard == 1）とは別に、模擬証拠の生成・artifact のステップだけを許す。
const EVIDENCE_STEP_CONDITIONS = new Set([
  "runner.os == 'macOS' && matrix.shard == 1",
  "runner.os == 'macOS' && matrix.shard == 2",
  "runner.os == 'macOS' && matrix.shard == 3",
  "runner.os == 'macOS' && matrix.shard == 4",
]);

test('必須チェックの 4 つの名前が成立している', () => {
  const names = Object.values(ci.jobs).map((job) => job.name);
  for (const required of [
    'Public content / secrets',
    'Verify (macos-latest)',
    'Verify (ubuntu-latest)',
    'Verify (windows-latest)',
  ])
    assert.equal(names.filter((name) => name === required).length, 1, required);
});

test('Verify (<os>) は、その OS の試験が成功しなければ必ず失敗する', () => {
  for (const [os, key] of [
    ['ubuntu-latest', 'ubuntu'],
    ['windows-latest', 'windows'],
    ['macos-latest', 'macos'],
  ]) {
    const caller = ci.jobs[`test-${key}`];
    assert.equal(caller.uses, './.github/workflows/verify-os.yml');
    assert.equal(caller.with.os, os);
    const job = ci.jobs[`verify-${key}`];
    assert.equal(job.name, `Verify (${os})`);
    assert.deepEqual(job.needs, [`test-${key}`]);
    assert.match(String(job.if), /always\(\)/u);
    const [step] = job.steps;
    assert.match(step.env.RESULT, new RegExp(`needs\\.test-${key}\\.result`));
    assert.match(step.run, /test "\$RESULT" = "success"/u);
  }
});

test('shard の matrix は 1..N の連番で、総数は job-total から取る（欠落できない）', () => {
  const job = verifyOs.jobs.shard;
  const shards = job.strategy.matrix.shard;
  assert.deepEqual(
    shards,
    Array.from({ length: shards.length }, (_, i) => i + 1),
  );
  assert.deepEqual(Object.keys(job.strategy.matrix), ['shard']);
  assert.equal(job.strategy['fail-fast'], false);
  const testStep = job.steps.find((step) => /run-tests\.mjs/u.test(step.run));
  assert.match(
    testStep.run,
    /--shard \$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}$/u,
  );
});

test('従来の pnpm run check の検査はすべて OS ごとの shard 1 かすべての shard で行う', async () => {
  const pkg = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8'),
  );
  const check = pkg.scripts.check.split(' && ');
  const runs = verifyOs.jobs.shard.steps.map((step) => step.run ?? '');
  const covered = (name) => runs.some((run) => run === name);
  assert.deepEqual(check, [
    'pnpm run doctor',
    'pnpm run format:check',
    'pnpm run contracts:check',
    'pnpm run lint',
    'pnpm run build',
    'pnpm run typecheck',
    'pnpm test',
    'pnpm run security:check',
  ]);
  for (const name of check.filter((name) => name !== 'pnpm test'))
    assert.ok(covered(name), name);
  // pnpm test = 全ファイルの実行。shard 実行はその分割。
  assert.equal(pkg.scripts.test, 'node scripts/run-tests.mjs');
  // 静的検査と署名・秘密の検査は、必ず実行される shard 1 に置く。
  // 模擬証拠の生成・artifact のステップだけは macOS の shard 2/3/4 で動く。
  for (const step of verifyOs.jobs.shard.steps) {
    if (step.if === undefined || step.if === 'matrix.shard == 1') continue;
    assert(EVIDENCE_STEP_CONDITIONS.has(step.if), `${step.name}: ${step.if}`);
  }
  assert.ok(covered('pnpm run security:staged'));
});

test('模擬証拠は macOS の既存 shard 1/2/3/4 だけで生成し、追加の macOS job を作らない', () => {
  const job = verifyOs.jobs.shard;
  assert.deepEqual(Object.keys(verifyOs.jobs), ['shard']);
  const testStep = job.steps.find((step) => /run-tests\.mjs/u.test(step.run));
  assert.match(testStep.env.BUDDY_B04_EVIDENCE_PATH, /runner\.os == 'macOS'/u);
  assert.match(testStep.env.BUDDY_B05_EVIDENCE_PATH, /runner\.os == 'macOS'/u);
  assert.match(testStep.env.BUDDY_B06_EVIDENCE_PATH, /runner\.os == 'macOS'/u);
  assert.match(testStep.env.BUDDY_B07_EVIDENCE_PATH, /runner\.os == 'macOS'/u);
  assert.match(testStep.env.BUDDY_B11_EVIDENCE_PATH, /runner\.os == 'macOS'/u);
  assert.match(testStep.env.BUDDY_B12_EVIDENCE_PATH, /runner\.os == 'macOS'/u);
  assert.match(testStep.env.BUDDY_B13_EVIDENCE_PATH, /runner\.os == 'macOS'/u);
  const steps = job.steps.filter((step) =>
    EVIDENCE_STEP_CONDITIONS.has(step.if),
  );
  assert.deepEqual(
    steps.map((step) => step.name),
    [
      'Format B04 evidence',
      'Format B07 evidence',
      'Format B05 evidence',
      'Format B06 evidence',
      'Format B12 evidence',
      'Format B11 evidence',
      'Format B13 evidence',
      'Check generated B04 evidence',
      'Check generated B07 evidence',
      'Check generated B05 evidence',
      'Check generated B06 evidence',
      'Check generated B12 evidence',
      'Check generated B11 evidence',
      'Check generated B13 evidence',
      'Upload B04 evidence artifact',
      'Upload B07 evidence artifact',
      'Upload B05 evidence artifact',
      'Upload B06 evidence artifact',
      'Upload B12 evidence artifact',
      'Upload B11 evidence artifact',
      'Upload B13 evidence artifact',
    ],
  );
  for (const step of steps) {
    assert.match(step.if, /matrix\.shard == [1234]/u);
    if (step.uses !== undefined)
      assert.equal(
        step.uses,
        'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
      );
  }
  // strict 照合は必須チェックと別の job（ubuntu）で、main への push のときだけ。
  const identity = ci.jobs['evidence-identity'];
  assert.equal(identity.name, 'Evidence identity (main)');
  assert.equal(identity['runs-on'], 'ubuntu-latest');
  assert.equal(identity.if, "github.event_name == 'push'");
  assert.match(identity.steps.at(-1).run, /^pnpm run evidence:check$/u);
  // macOS で走る追加の job を作っていない（既存の test-macos だけ）。
  for (const [key, value] of Object.entries(ci.jobs)) {
    if (key === 'test-macos') continue;
    assert.notEqual(value['runs-on'], 'macos-latest', key);
  }
});

test('権限を広げない・pull_request_target を使わない', () => {
  assert.deepEqual(ci.permissions, { contents: 'read' });
  assert.deepEqual(verifyOs.permissions, { contents: 'read' });
  assert.equal(ci.on.pull_request_target, undefined);
  for (const job of Object.values(ci.jobs)) {
    assert.equal(job.permissions, undefined);
  }
  for (const job of Object.values(verifyOs.jobs)) {
    assert.equal(job.permissions, undefined);
  }
});
