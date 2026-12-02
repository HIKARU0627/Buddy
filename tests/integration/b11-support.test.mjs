// B11 の統合の共通部品（b11-support.mjs）の検査。目印の探し方が見つけるべきものを見つけ、見つけてはいけないものを
// 見つけないこと（探し方が空振りして「残っていない」と誤って判定しないこと）、順序の並べ替え・時計・模擬の Google の
// 受け分け・OAuth の提供元の口の合成の値を確かめる。
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  DAY,
  SyntheticOAuthPort,
  clocks,
  filesUnder,
  marker,
  residueLabels,
  shuffled,
  specification,
  startGoogle,
  syntheticEvent,
} from './b11-support.mjs';

test('目印の探し方は、ファイルと文字列の中の目印を見つけ、無い目印・無いファイルを見つけない', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'buddy-b11-support-'));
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

test('目印は英小文字だけで、長い英数字の連なり・10 桁以上の数字にならない長さ', () => {
  const value = marker('summary');
  assert.match(value, /^b11synthsummary[a-z]{10}$/u);
  assert.ok(value.length < 32);
  assert.notEqual(marker('summary'), value);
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

test('時計は呼ぶたびに進み、進めた差を Core の時計と単調な時計の両方に足す', () => {
  const clock = clocks();
  const a = clock.core().getTime();
  const b = clock.core().getTime();
  assert.ok(b > a);
  const m1 = clock.monotonic();
  clock.advance(7 * DAY);
  const c = clock.core().getTime();
  const m2 = clock.monotonic();
  // 同じミリ秒の呼び出しは 1 ずつ進めるので、差は 7 日からその分だけ短くなり得る。
  assert.ok(c - b >= 7 * DAY - 10);
  assert.ok(m2 - m1 >= 7 * DAY - 10);
  assert.equal(clock.offset(), 7 * DAY);
});

test('模擬の Google は同期の走査と取り込みの読み直しを窓の長さで分け、events.get の失敗を予定ごとに返す', async (t) => {
  const google = await startGoogle();
  t.after(() => google.close());
  const m = {
    summary: 's',
    description: 'd',
    location: 'l',
    self_mail: 'a',
    other_mail: 'b',
  };
  const start = Date.now() + 2 * DAY;
  google.state.events.set(
    'e1',
    syntheticEvent({ id: 'e1', start, end: start + 1000, m, label: 'A' }),
  );
  google.state.getStatus.set('e2', 404);
  const call = (path) =>
    google.transport({
      url: `https://www.googleapis.com${path}`,
      headers: {
        authorization: 'Bearer synthetic',
        accept: 'application/json',
      },
      timeoutMs: 5000,
    });
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const sync = await call(
    `/calendar/v3/calendars/primary/events?timeMin=${iso(now - 30 * DAY)}&timeMax=${iso(now + 90 * DAY)}`,
  );
  const intake = await call(
    `/calendar/v3/calendars/primary/events?timeMin=${iso(now)}&timeMax=${iso(now + 90 * DAY)}`,
  );
  assert.equal(sync.status, 200);
  assert.equal(JSON.parse(sync.bodyText).items.length, 1);
  assert.equal(JSON.parse(intake.bodyText).accessRole, 'owner');
  assert.equal(
    (await call('/calendar/v3/calendars/primary/events/e1')).status,
    200,
  );
  assert.equal(
    (await call('/calendar/v3/calendars/primary/events/e2')).status,
    404,
  );
  assert.equal(
    (await call('/calendar/v3/calendars/other/events?timeMin=x&timeMax=y'))
      .status,
    404,
  );
  assert.deepEqual(
    google.receipts.map((receipt) => [receipt.kind, receipt.host]),
    [
      ['list_sync', 'www.googleapis.com'],
      ['list_intake', 'www.googleapis.com'],
      ['event_get', 'www.googleapis.com'],
      ['event_get', 'www.googleapis.com'],
      ['list_other', 'www.googleapis.com'],
    ],
  );
});

test('OAuth の提供元の口は合成の口座とトークンだけを返し、更新は断る', async () => {
  const port = new SyntheticOAuthPort({
    accountId: 'acct',
    email: 'someone@example.com',
    accessToken: 'at',
    refreshToken: 'rt',
  });
  const url = new URL(
    port.authorizationUrl({
      state: 'st',
      redirectUri: 'http://127.0.0.1:1/oauth/callback',
    }),
  );
  assert.equal(url.hostname, 'accounts.example.com');
  assert.equal(url.searchParams.get('state'), 'st');
  const exchanged = await port.exchangeCode();
  assert.equal(exchanged.ok, true);
  assert.equal(exchanged.value.account.email, 'someone@example.com');
  assert.equal(exchanged.value.access_token, 'at');
  assert.deepEqual(await port.refresh(), {
    ok: false,
    reason: 'provider_rejected',
  });
  assert.equal(port.exchanged, 1);
  assert.equal(port.refreshed, 1);
});
