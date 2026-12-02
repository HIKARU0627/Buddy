// B13 の統合の共通部品（b13-support.mjs）の検査。順序の並べ替え・模擬の提供元の最初の状態の形・本人のタイムゾーンの
// 日付・方針の組み立て・判定の結果の並べ方・提供元の観測が、見るべきものを見て、見てはいけないもの（本文）を載せないこと。
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createMockProvider } from '../../packages/connectors/dist/testing.js';
import {
  ACCOUNT,
  mailId,
  observeProvider,
  policyOf,
  providerState,
  shuffled,
  specification,
  summarizeAutomation,
  tokyoDate,
} from './b13-support.mjs';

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

test('模擬の提供元の最初の状態は、提供元が自分で作る状態と同じ形で、合成のメールだけを足す', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'buddy-b13-support-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const provider = await createMockProvider({ dir: join(dir, 'p') });
  t.after(() => provider.close());
  const seeded = provider.truth.snapshot();
  const ours = providerState(2);
  assert.deepEqual(Object.keys(ours).sort(), Object.keys(seeded).sort());
  assert.deepEqual(ours.permission, seeded.permission);
  assert.equal(ours.permission.account_id, ACCOUNT);
  assert.deepEqual(Object.keys(ours.mails), [mailId(1), mailId(2)]);
  assert.deepEqual(
    Object.keys(ours.mails[mailId(1)]).sort(),
    Object.keys(seeded.mails['mail-001']).sort(),
  );
  // 合成の差出人・口座は予約名（example.com）の下だけ。
  for (const mail of Object.values(ours.mails))
    assert.match(mail.from, /@example\.com$/u);
});

test('本人のタイムゾーン（Asia/Tokyo）の日付は、UTC の 15 時を境に翌日になる', () => {
  assert.equal(tokyoDate(Date.parse('2030-10-05T14:59:00Z')), '2030-10-05');
  assert.equal(tokyoDate(Date.parse('2030-10-05T15:00:00Z')), '2030-10-06');
  assert.equal(tokyoDate(Date.parse('2030-10-05T01:00:00Z'), 7), '2030-10-12');
  assert.equal(tokyoDate(Date.parse('2030-10-05T01:00:00Z'), -3), '2030-10-02');
});

test('方針は指定した規則だけを有効にし、知らない規則を足さない', () => {
  assert.deepEqual(policyOf(['task.register']).rules, {
    'task.register': true,
    'event.create_own': false,
    'mail.apply_existing_label': false,
    'mail.save_draft': false,
  });
  assert.deepEqual(Object.values(policyOf([]).rules).filter(Boolean), []);
});

test('判定の結果の並べ方は、ID を除き、拒否と作らなかった理由だけを足す', () => {
  const rows = summarizeAutomation({
    status: 'done',
    automation: [
      {
        candidate_id: 'x',
        kind: 'skipped',
        reasons: ['related_analysis_missing'],
      },
      {
        candidate_id: 'y',
        kind: 'judged',
        result: {
          kind: 'judged',
          results: [
            {
              operation: 'create_task',
              decision: 'auto_eligible',
              reason_codes: [],
              outcome: { kind: 'created', operation_id: 'op-1' },
            },
            {
              operation: 'label_mail',
              decision: 'auto_eligible',
              reason_codes: [],
              outcome: {
                kind: 'rejected',
                operation_id: 'op-2',
                reasons: ['same_target_repeated'],
              },
            },
          ],
        },
      },
    ],
  });
  assert.deepEqual(rows, [
    { kind: 'skipped', reasons: ['related_analysis_missing'] },
    {
      kind: 'judged',
      results: [
        ['create_task', 'auto_eligible', [], 'created'],
        [
          'label_mail',
          'auto_eligible',
          [],
          'rejected',
          ['same_target_repeated'],
        ],
      ],
    },
  ]);
  assert.doesNotMatch(JSON.stringify(rows), /op-1|op-2/u);
});

test('提供元の観測は、経路を並べ替え、下書きの本文を載せない', () => {
  const draftBody = '（合成）観測に載せない本文';
  const observed = observeProvider({
    truth: {
      requestCount: () => 2,
      stateChangeCount: () => 2,
      receipts: () => [
        { route: 'mail.labels.change', applied_change: {} },
        { route: 'mail.draft.create', applied_change: {} },
      ],
      snapshot: () => ({
        mails: {
          m1: { remote_id: 'm1', labels: ['b', 'a'] },
          m2: { remote_id: 'm2', labels: [] },
        },
        drafts: {
          d1: {
            in_reply_to: 'm1',
            status: 'draft',
            revision: 'd1',
            to: ['someone@example.com'],
            body: draftBody,
          },
        },
      }),
    },
  });
  assert.deepEqual(observed.routes, [
    ['mail.draft.create', true],
    ['mail.labels.change', true],
  ]);
  assert.deepEqual(observed.labels, { m1: ['a', 'b'] });
  assert.equal(observed.drafts[0].body_matches, false);
  assert.doesNotMatch(JSON.stringify(observed), new RegExp(draftBody, 'u'));
});
