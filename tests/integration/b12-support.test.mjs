// B12 の統合の共通部品（b12-support.mjs）の検査。目印の探し方が見つけるべきものを見つけ、見つけてはいけないものを
// 見つけないこと（探し方が空振りして「残っていない」と誤って判定しないこと）、順序の並べ替え・時計・名前解決の表を確かめる。
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  CLOCK_BASE,
  PUBLIC_ADDRESS,
  budgetConfig,
  clocks,
  coreOptions,
  filesUnder,
  marker,
  residueLabels,
  shuffled,
  specification,
  webClient,
} from './b12-support.mjs';

test('目印の探し方は、ファイルと文字列の中の目印を見つけ、無い目印・無いファイルを見つけない', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'buddy-b12-support-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const present = marker('present');
  const absent = marker('absent');
  const logged = marker('logged');
  await writeFile(join(dir, 'db'), Buffer.from(`前 ${present} 後`, 'utf8'));
  const files = filesUnder(dir, 'data');
  assert.deepEqual(Object.keys(files), ['data/db']);
  assert.deepEqual(
    residueLabels(
      {
        ...files,
        missing: join(dir, 'no-such-file'),
        logs: { text: `ログ ${logged}` },
      },
      { present, absent, logged },
    ),
    ['logged', 'present'],
  );
  // 空の目印は探さない（何にでも一致してしまう）。
  assert.deepEqual(residueLabels(files, { empty: '' }), []);
});

test('目印は英小文字だけで、検索語の検査（長い英数字の連なり・10 桁以上の数字）に当たらない長さ', () => {
  const value = marker('query');
  assert.match(value, /^b12synthquery[a-z]{10}$/u);
  assert.ok(value.length < 32);
  assert.notEqual(marker('query'), value);
});

test('順序の並べ替えは seed で決まり、期待値の seed ごとに違う順序になる', () => {
  const ids = specification.cases.map((c) => c.id);
  const orders = specification.seeds.map((seed) =>
    shuffled(ids, seed).join(','),
  );
  assert.equal(new Set(orders).size, specification.seeds.length);
  for (const seed of specification.seeds) {
    assert.deepEqual(shuffled(ids, seed), shuffled(ids, seed));
    assert.deepEqual([...shuffled(ids, seed)].sort(), [...ids].sort());
  }
});

test('時計は呼ぶたびに進み、予算の時計は合成の起点（単価の版の有効期間の中）から数える', () => {
  const clock = clocks(Date.now());
  const a = clock.core().getTime();
  const b = clock.core().getTime();
  assert.ok(b > a);
  const x = clock.budget();
  const y = clock.budget();
  assert.ok(y > x);
  assert.ok(x >= CLOCK_BASE && x < CLOCK_BASE + 60_000);
});

test('時計を進めると Core の時刻と単調な時計は同じ差だけ進み、予算の時計は進まない', () => {
  const clock = clocks(Date.now());
  const week = 7 * 24 * 60 * 60_000;
  const core = clock.core().getTime();
  const mono = clock.monotonic();
  const budget = clock.budget();
  clock.advance(week);
  const coreAfter = clock.core().getTime();
  const monoAfter = clock.monotonic();
  const budgetAfter = clock.budget();
  // 進めた差（7 日）と、呼ぶ間の実時間（1 分より短い）。
  assert.ok(coreAfter - core >= week && coreAfter - core < week + 60_000);
  assert.ok(monoAfter - mono >= week && monoAfter - mono < week + 60_000);
  assert.ok(budgetAfter > budget && budgetAfter - budget < 60_000);
});

test('定期の掃除を試験が回すときだけ、掃除の job の間隔と単調な時計を渡す', () => {
  const clock = clocks(Date.now());
  const web = webClient({ port: 1, ca: 'synthetic', hosts: {} });
  const base = { dataDir: 'synthetic', web, clock, log: () => undefined };
  assert.equal(coreOptions(base).retention, undefined);
  const swept = coreOptions({ ...base, sweepByTest: true }).retention;
  assert.equal(swept.monotonic, clock.monotonic);
  assert.ok(swept.sweepIntervalMs > 7 * 24 * 60 * 60_000);
});

test('名前解決の表は登録したアドレスだけを返し、接続しようとしたアドレスを記録する', async () => {
  const client = webClient({
    port: 1,
    ca: 'synthetic',
    hosts: { 'a.example.com': [PUBLIC_ADDRESS, '10.0.0.7'] },
  });
  assert.deepEqual(await client.lookup('a.example.com'), [
    { address: PUBLIC_ADDRESS, family: 4 },
    { address: '10.0.0.7', family: 4 },
  ]);
  await assert.rejects(client.lookup('b.example.com'));
  assert.deepEqual(client.connectTo({ address: PUBLIC_ADDRESS }), {
    host: '127.0.0.1',
    port: 1,
  });
  assert.deepEqual(client.connects, [PUBLIC_ADDRESS]);
});

test('予算の設定は合成の通貨 XTS だけで、枠を縮められる', () => {
  const text = JSON.stringify(budgetConfig({ search: '2', llm: '90111' }));
  assert(!/"(JPY|USD|EUR)"/u.test(text));
  const pools = Object.fromEntries(
    budgetConfig({ search: '2', llm: '90111' }).budget.pools.map((pool) => [
      pool.pool_id,
      pool.limit.amount,
    ]),
  );
  assert.equal(pools['search'], '2');
  assert.equal(pools['llm'], '90111');
  assert.equal(budgetConfig().budget.pools[1].limit.amount, '1000000');
});
