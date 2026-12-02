import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parseStrictJson, root } from './contract-tools.mjs';
import {
  b04SourceFiles,
  b04SourceSha256,
  runtimeSpecifiers,
} from './b04-evidence-sources.mjs';
import { b05SourceFiles, b05SourceSha256 } from './b05-evidence-sources.mjs';
import { b06SourceFiles, b06SourceSha256 } from './b06-evidence-sources.mjs';
import { b07SourceFiles, b07SourceSha256 } from './b07-evidence-sources.mjs';
import { b11SourceFiles, b11SourceSha256 } from './b11-evidence-sources.mjs';
import { b12SourceFiles, b12SourceSha256 } from './b12-evidence-sources.mjs';
import { b13SourceFiles, b13SourceSha256 } from './b13-evidence-sources.mjs';

// 試験 ID の対応表・B04 へ渡す故障点・証拠の形式を検査する（B00-10 #29、ADR 0011）。
const read = async (path) =>
  parseStrictJson(await readFile(new URL(path, root), 'utf8'));
const map = await read('tests/test-map.json');
const faults = await read('tests/integration/fault-points.json');
const transitions = await read(
  'packages/contracts/fixtures/operation-transitions.json',
);
const ledger = await readFile(
  new URL('docs/b00/contract-map.md', root),
  'utf8',
);

const range = (prefix, count) =>
  Array.from(
    { length: count },
    (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`,
  );
const ALL = [...range('X', 66), ...range('QA', 45), ...range('MA', 6)];
const T_CODES = range('T', 10);

test('全試験 ID の担当・契約例・実施範囲と証拠を追跡する', async () => {
  assert.deepEqual(
    map.tests.map((entry) => entry.id),
    ALL,
  );
  assert.deepEqual(Object.keys(map.statuses).sort(), [
    'contract_fixture',
    'specified',
  ]);
  assert.deepEqual(Object.keys(map.product_tests).sort(), [
    'deferred',
    'not_run',
    'simulated',
    'simulated_partial',
  ]);
  const known = new Set(ALL);
  for (const entry of map.tests) {
    assert(entry.status in map.statuses, entry.id);
    assert(entry.product_test in map.product_tests, entry.id);
    assert.equal(
      entry.status === 'contract_fixture',
      entry.contract_fixtures.length > 0,
      entry.id,
    );
    if (entry.product_test !== 'deferred')
      assert(entry.phases.length > 0, `${entry.id} has no phase`);
    for (const phase of entry.phases)
      assert.match(phase, /^B(0[1-9]|1[0-5])$/u, entry.id);
    if (entry.id.startsWith('X')) {
      assert(entry.t.length > 0, entry.id);
      for (const code of entry.t)
        assert(T_CODES.includes(code), `${entry.id} ${code}`);
    }
    if (entry.id.startsWith('QA')) assert(entry.targets.length > 0, entry.id);
    for (const related of entry.related ?? [])
      assert(known.has(related), `${entry.id} ${related}`);
    for (const ref of entry.contract_fixtures) {
      const [file, caseId] = ref.split('#');
      const text = await readFile(new URL(file, root), 'utf8');
      assert(
        text.toUpperCase().includes(entry.id),
        `${ref} does not mention ${entry.id}`,
      );
      assert(text.includes(`"${caseId}"`), `${ref} has no case ${caseId}`);
    }
  }
  // 台帳に出てくる試験 ID は、すべて対応表にある。
  for (const match of ledger.matchAll(/\b(X|QA|MA)(\d{2})\b/gu))
    assert(known.has(`${match[1]}${match[2]}`), match[0]);
  // 合格を表す値を置かない。
  const text = JSON.stringify(map);
  assert(!/"(?:passed|pass|合格)"/u.test(text));
});

test('X01〜X11 fault points and expected transitions are ready for B04', () => {
  const byId = new Map(transitions.cases.map((entry) => [entry.id, entry]));
  assert.equal(faults.mock_service.persists_across_core_restart, true);
  assert.equal(faults.mock_service.deduplicates_requests, false);
  for (const field of [
    'operation_id',
    'attempt_id',
    'step_id',
    'receive_order',
    'applied_change',
    'responded',
  ])
    assert(faults.mock_service.records.includes(field), field);
  const covered = new Set(faults.cases.map((entry) => entry.id.slice(0, 3)));
  for (const id of range('X', 11))
    assert(covered.has(id), `${id} has no fault case`);
  for (const entry of faults.cases) {
    for (const point of entry.faults)
      assert(point in faults.fault_points, `${entry.id} ${point}`);
    if (entry.transition_case === null) {
      assert(entry.scenario, entry.id);
      continue;
    }
    const transition = byId.get(entry.transition_case);
    assert(transition, `${entry.id} → ${entry.transition_case}`);
    assert.deepEqual(entry.expected.state_history, transition.path, entry.id);
    assert.equal(entry.expected.approvals, transition.approvals, entry.id);
    assert.equal(
      entry.expected.provider_requests,
      transition.external_writes,
      entry.id,
    );
    assert.equal(
      entry.expected.core_final_state,
      transition.path.at(-1),
      entry.id,
    );
    // 試験装置だけが知る真の結果と、中枢が観測できる結果を別に持つ。
    assert(
      entry.expected.provider_truth && entry.expected.core_observed,
      entry.id,
    );
  }
});

test('test evidence records separate mock, device, real API and billing runs', async () => {
  const schema = await read('tests/integration/test-evidence.schema.json');
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  const evidence = {
    case_id: 'X06',
    kind: 'mock_service',
    commit: 'abcdef1',
    contract_version: '1.0.0',
    db_version: '1',
    environment: { os: 'macOS', hub: '合成の中枢', devices: ['合成の端末'] },
    seed: '42',
    fault_point: 'after_dispatch_intent_before_send',
    provider_requests: 0,
    provider_state_changes: 0,
    approvals: 1,
    final_state: 'unknown_held',
    observed_at: '2026-10-05T09:00:00+09:00',
    deviation: null,
    voice_stop_ms: null,
    outcome: 'matched_expectation',
  };
  assert(validate(evidence), JSON.stringify(validate.errors));
  for (const change of [
    { kind: 'passed' },
    { outcome: 'passed' },
    { mail_body: '本文' },
    { case_id: 'X67' },
  ])
    assert(!validate({ ...evidence, ...change }), JSON.stringify(change));
  const { deviation, ...missing } = evidence;
  assert.equal(deviation, null);
  assert(!validate(missing));
});

test('記録済み証拠は Schema に従い模擬と実機を混ぜない', async () => {
  const { readdir } = await import('node:fs/promises');
  const schema = await read('tests/integration/test-evidence.schema.json');
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  const files = (await readdir(new URL('tests/integration/', root))).filter(
    (name) => /^evidence-.+\.json$/u.test(name),
  );
  assert(files.length > 0);
  for (const name of files) {
    const doc = await read(`tests/integration/${name}`);
    assert(doc.records.length > 0, name);
    const ids = new Set();
    for (const record of doc.records) {
      assert(validate(record), `${name}: ${JSON.stringify(validate.errors)}`);
      assert(!ids.has(record.case_id), `${name}: ${record.case_id}`);
      ids.add(record.case_id);
      // 実機の記録の名前の付いたファイルに、模擬の結果を混ぜない。
      assert.equal(
        record.kind,
        name.endsWith('-simulated.json') ? 'simulated' : 'real_device',
        `${name}: ${record.case_id}`,
      );
    }
  }
});

// B04 の部分確認を全体合格に昇格させない。証拠の欠落・架空の実施済み状態も拒否する。
test('B04 のケース・seed・観測値・対応表の範囲が証拠と一致する', async () => {
  const evidence = await read('tests/integration/evidence-b04-simulated.json');
  const cases = [...faults.cases, ...faults.qa_cases];
  const expectedIds = cases.map((c) => c.id);
  assert.equal(evidence.runs.length, cases.length * faults.seeds.length);
  for (const seed of faults.seeds) {
    const runs = evidence.runs.filter((r) => r.seed === String(seed));
    assert.deepEqual(
      runs.map((r) => r.case_id).sort(),
      [...expectedIds].sort(),
    );
    assert.deepEqual(
      runs.map((r) => r.case_id),
      runs[0].order,
    );
    for (const run of runs) {
      const spec = cases.find((c) => c.id === run.case_id);
      const expected = spec.b04_expected ?? spec.expected;
      assert.equal(run.observed.provider_requests, expected.provider_requests);
      assert.equal(
        run.observed.provider_state_changes,
        expected.provider_state_changes,
      );
      assert.equal(run.observed.approval_count, expected.approvals);
      assert.deepEqual(
        run.observed.provider_receipts.map((r) => r.applied_change),
        expected.provider_applied_changes,
      );
      assert.deepEqual(run.observed.provider_labels, expected.provider_labels);
      if (expected.state_history) {
        assert.deepEqual(
          run.observed.state_history.map((h) => h.state),
          expected.state_history,
        );
        assert.equal(run.observed.final_state, expected.core_final_state);
      }
    }
  }
  for (const entry of map.tests) {
    if (!entry.product_test.startsWith('simulated')) continue;
    assert(entry.product_scope, entry.id);
    assert(entry.product_evidence.length > 0, entry.id);
    for (const ref of entry.product_evidence) {
      const [file, id] = ref.split('#');
      const doc = await read(file);
      const record = doc.records.find((r) => r.case_id === id);
      assert(record, ref);
      assert.equal(record.kind, 'simulated');
      assert.equal(record.outcome, 'matched_expectation');
    }
  }
  for (const id of ['X10']) {
    assert.equal(
      map.tests.find((e) => e.id === id).product_test,
      'simulated_partial',
    );
    assert(!evidence.records.some((r) => r.case_id === id));
  }
  // QA27（B04-07）: 外部の下書きの保存を含む 3 経路と、全経路の権限・期限の記録がそろうときだけ simulated。
  const qa27 = map.tests.find((e) => e.id === 'QA27');
  assert.equal(qa27.product_test, 'simulated');
  assert.deepEqual(
    qa27.product_evidence.map((ref) => ref.split('#')[1]),
    ['QA27-read', 'QA27-local', 'QA27-remote', 'QA27-auth', 'QA27-expiry'],
  );
  const remote = faults.qa_cases.find((c) => c.id === 'QA27-remote');
  assert.equal(remote.operation, 'draft_reply');
  assert.deepEqual(Object.keys(remote.expected.step_receives), [
    '1-create_draft',
  ]);
});

// 証拠の hash の対象は、B04 の実行器が実際に読み込むファイルと期待値・fixture だけ（司令塔の依頼、PR #107）。
// 現行ソースとの strict な一致は scripts/evidence-check.test.mjs（pnpm run evidence:check）が検査する（ADR 0085）。
const readOverridden = (overrides) => (path) =>
  path in overrides
    ? overrides[path]
    : readFileSync(new URL(path, root), 'utf8');

test('B04 の証拠の対象は実行器が読み込むファイルだけで、画面など関係のないファイルを含めない', () => {
  const files = b04SourceFiles();
  // 手で決めた、含めるべきファイル（実行器・Core の実行担当・模擬 provider・保存・期待値・fixture・マイグレーション）。
  for (const path of [
    'tests/integration/b04.test.mjs',
    'tests/integration/b04-cases.mjs',
    'tests/integration/b04-support.mjs',
    'tests/integration/fault-points.json',
    'scripts/b04-evidence-sources.mjs',
    'apps/core/src/operation-runner.ts',
    'apps/core/src/operation-runner-test-support.ts',
    'apps/core/src/api-turns.ts',
    'apps/desktop/src/main/hub-transport.ts',
    'packages/connectors/src/provider/server.ts',
    'packages/storage/src/db-worker.ts',
    'packages/storage/migrations/0005_runner.sql',
    'packages/contracts/schemas/buddy.schema.json',
    'packages/contracts/fixtures/h01.json',
    'packages/contracts/fixtures/operation-transitions.json',
  ])
    assert(files.includes(path), path);
  // 手で決めた、含めないファイル（画面・デスクトップの main の他の部品・別の試験・文書・証拠）。
  for (const path of [
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx',
    'apps/desktop/src/renderer/state/work-state.ts',
    'apps/desktop/src/main/operation-bridge.ts',
    'apps/desktop/src/main/two-clients.test.ts',
    'apps/core/src/draft-save.test.ts',
    'apps/core/src/cli.ts',
    'packages/storage/migrations/README.md',
    'tests/integration/evidence-b04-simulated.json',
    'docs/b04/README.md',
  ])
    assert(!files.includes(path), path);
  assert(files.every((path) => !path.startsWith('apps/desktop/src/renderer/')));
});

test('B04 の証拠は exports の解決に使った package.json を含み、対象のファイル同士で参照先を差し替えると hash が変わる', () => {
  const files = b04SourceFiles();
  for (const path of [
    'packages/domain/package.json',
    'packages/storage/package.json',
    'packages/connectors/package.json',
    'packages/contracts/package.json',
  ])
    assert(files.includes(path), path);
  // domain の入口を、すでに対象にある別のファイル（api.ts）へ差し替える。ファイルの集合は変わらなくても hash が変わる。
  const manifest = JSON.parse(
    readOverridden({})('packages/domain/package.json'),
  );
  manifest.exports['.'].default = './dist/api.js';
  const swapped = readOverridden({
    'packages/domain/package.json': `${JSON.stringify(manifest, null, 2)}\n`,
  });
  assert(b04SourceFiles(swapped).includes('packages/domain/src/api.ts'));
  assert.notDeepEqual(b04SourceSha256(swapped), b04SourceSha256());
});

test('B04 の証拠の対象外のファイルが変わっても hash は同じで、対象のファイルが変われば hash が変わる', () => {
  const base = b04SourceSha256();
  // 対象外（画面・デスクトップの main の他の部品）を変えても、対象と hash は同じ。
  const outside = readOverridden({
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx': '// 合成の変更\n',
    'apps/desktop/src/main/operation-bridge.ts': '// 合成の変更\n',
  });
  assert.deepEqual(b04SourceSha256(outside), base);
  // 対象（実行担当・期待値）を変えると hash が変わる。
  for (const path of [
    'apps/core/src/operation-runner.ts',
    'tests/integration/fault-points.json',
  ]) {
    const inside = readOverridden({
      [path]: `${readOverridden({})(path)}\n// 合成の変更\n`,
    });
    assert.notDeepEqual(b04SourceSha256(inside), base, path);
  }
});

test('B04 の証拠の対象は import を機械的に辿り、型だけの import は辿らない', () => {
  const cases = readOverridden({})('tests/integration/b04-cases.mjs');
  const files = b04SourceFiles(
    readOverridden({
      'tests/integration/b04-cases.mjs': `${cases}
import '../../apps/desktop/dist/main/operation-bridge.js';
`,
      'apps/core/src/operation-runner.ts': `${readOverridden({})('apps/core/src/operation-runner.ts')}
import type { AdminConfirmRequest } from '@buddy/desktop/admin-confirm';
export type { Missing } from '../../desktop/src/main/admin-confirm.js';
`,
    }),
  );
  // 実行器に足した import の先（とその先）は対象に入る。
  assert(files.includes('apps/desktop/src/main/operation-bridge.ts'));
  // 型だけの import / export の先は対象に入らない。
  assert(!files.includes('apps/desktop/src/main/admin-confirm.ts'));
  assert.deepEqual(
    runtimeSpecifiers(
      "import type { A } from './a.js';\nimport { b } from './b.js';\nexport { c } from './c.js';\nexport type { D } from './d.js';\nconst e = await import('./e.js');\nconst f = new URL('./f.json', import.meta.url);\n",
    ).sort(),
    ['./b.js', './c.js', './e.js', './f.json'],
  );
});

// B07 の証拠（B07-06）。手書きの期待値・全ケース・seed・対応表の範囲・証拠の対象を、B04 と同じ規則で検査する。
// 模擬の予算の門と DB worker の統合だけで、実 API・実請求・実機の合格を意味しない。
const collectLedgers = (value, found = []) => {
  if (Array.isArray(value))
    for (const item of value) collectLedgers(item, found);
  else if (value !== null && typeof value === 'object')
    for (const [key, item] of Object.entries(value)) {
      if (key === 'ledger') found.push(item);
      else collectLedgers(item, found);
    }
  return found;
};

// B07・B05 の記録の db_version は、証拠が現行ソースと一致する（その head で生成された新しい証拠である）
// ときだけ期待値と照合する。ADR 0085 により PR では証拠を再生成しないため、main の期待値だけが先に
// 進んだ間（新しいマイグレーションを足した PR など）は、古い証拠の db_version を比べない。
// 証拠と現行ソースの厳密な一致は `pnpm run evidence:check`（G1/G4）が検査する。
const assertCurrentEvidenceDbVersion = (
  evidence,
  currentSources,
  expectedVersion,
  label,
) => {
  if (!isDeepStrictEqual(evidence.source_sha256, currentSources)) return false;
  for (const record of evidence.records)
    assert.equal(
      record.db_version,
      expectedVersion,
      `${label}: ${record.case_id}`,
    );
  return true;
};

test('B07 のケース・seed・観測値・対応表の範囲が証拠と一致する', async () => {
  const spec = await read('tests/integration/b07-expectations.json');
  const evidence = await read('tests/integration/evidence-b07-simulated.json');
  const ids = spec.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(evidence.runs.length, ids.length * spec.seeds.length);
  const orders = new Set();
  for (const seed of spec.seeds) {
    const runs = evidence.runs.filter((r) => r.seed === String(seed));
    assert.deepEqual(runs.map((r) => r.case_id).sort(), [...ids].sort());
    // 実行した順序は、その seed の並べ替えの順序と同じ。
    assert.deepEqual(
      runs.map((r) => r.case_id),
      runs[0].order,
    );
    orders.add(runs[0].order.join(','));
    for (const run of runs) {
      const entry = spec.cases.find((c) => c.id === run.case_id);
      // 観測した値は、手書きの期待値と完全に一致する。
      assert.deepEqual(run.observed.checked, entry.expected, run.case_id);
      const ledgers = collectLedgers(entry.expected);
      assert(ledgers.length > 0, run.case_id);
      const sum = (key) => ledgers.reduce((n, l) => n + l[key], 0);
      assert.equal(run.observed.provider_requests, sum('provider_requests'));
      assert.equal(
        run.observed.provider_state_changes,
        sum('provider_state_changes'),
      );
      assert.equal(run.observed.approvals, sum('approvals'));
      assert.equal(
        run.observed.final_state,
        ledgers.map((l) => l.final_state).join(' | '),
      );
      // 予約の行と provider の記録の突き合わせは、すべての世界で指摘なし。
      for (const ledger of run.observed.ledgers)
        for (const found of Object.values(ledger.findings))
          assert.deepEqual(found, [], run.case_id);
      assert.deepEqual(run.faults, entry.faults);
    }
  }
  // seed ごとに実行の順序が違う（順序の並べ替えを実際に行った）。
  assert(orders.size > 1);
  assert.equal(evidence.records.length, ids.length);
  // 証拠が現行ソースと一致する（新しい）ときだけ db_version を照合する。
  assertCurrentEvidenceDbVersion(
    evidence,
    b07SourceSha256(),
    spec.db_version,
    'B07',
  );
  for (const entry of spec.cases) {
    const record = evidence.records.find((r) => r.case_id === entry.id);
    assert(record, entry.id);
    assert.equal(record.kind, 'simulated');
    assert.equal(record.outcome, 'matched_expectation');
    assert.equal(record.seed, spec.seeds.join(','));
    assert.match(record.deviation, /実請求.*未実施/u);
  }
  // 対応表: B07 だけが担当の X18・X53・MA03〜MA06 は simulated。QA42 は B04 の送出の境界（操作の送出意図と予約の送出意図の
  // 結び付け）、QA20 は B10 の評価（意図判定）が未実施なので simulated_partial。クレジットの実残高の照合は B15。
  const expectedMap = {
    X18: [
      'X18-boundary-concurrency',
      'X18-overage-concurrency',
      'X18-pools-concurrency',
      'X18-topup-concurrency',
    ],
    X53: ['X53-autonomous-own-slot'],
    QA42: [
      'QA42-admission-by-m',
      'QA42-usage-duplicate-missing',
      'QA42-timeout-discard',
      'QA42-month-rollover',
      'QA42-overrun-hold',
      'QA42-overage-approval',
      'QA42-voice-isolation',
    ],
    QA20: ['QA20-price-boundary', 'QA20-limit-unknown'],
    MA03: ['MA03-credit-split-once'],
    MA04: ['MA04-cycle-and-month-are-separate'],
    MA05: [
      'MA05-hold-until-balance-is-known',
      'MA05-credit-rechecked-before-sending-and-top-up',
      'MA05-observations-are-adopted-once',
    ],
    MA06: ['MA06-credit-only-for-claude'],
  };
  for (const [id, cases] of Object.entries(expectedMap)) {
    const entry = map.tests.find((e) => e.id === id);
    assert.equal(
      entry.product_test,
      id === 'QA20' || id === 'QA42' ? 'simulated_partial' : 'simulated',
      id,
    );
    // B07 の証拠の参照は B07 のケースだけ。X18 だけは B12-06 の証拠（B12 の範囲。下の B12 の検査が見る）も持つ。
    const b07Refs = entry.product_evidence.filter((ref) =>
      ref.startsWith('tests/integration/evidence-b07-simulated.json#'),
    );
    assert.deepEqual(
      b07Refs.map((ref) => ref.split('#')[1]),
      cases,
      id,
    );
    for (const ref of entry.product_evidence)
      assert(
        b07Refs.includes(ref) ||
          (id === 'X18' &&
            ref.startsWith('tests/integration/evidence-b12-simulated.json#')),
        ref,
      );
    assert.match(entry.product_scope, /実請求.*未実施/u, id);
    assert.match(entry.product_scope, /B15/u, id);
  }
  // クレジットの区分（MA03〜MA06）は B07-07 の模擬で確認した。Console の実残高との照合・実請求・実 API は未実施。
  for (const id of ['MA03', 'MA04', 'MA05', 'MA06']) {
    const entry = map.tests.find((e) => e.id === id);
    assert.match(entry.product_scope, /Console|実残高|実請求/u, id);
    assert.match(entry.product_scope, /未実施/u, id);
  }
  // 期待値は個人の金額を含まない（合成の通貨 XTS だけ）。
  const text = JSON.stringify(spec);
  assert(!/"(JPY|USD|EUR)"/u.test(text));
});

test('B07 の証拠の対象は実行器が読み込むファイルだけで、B04 の実行器・画面・別の試験を含めない', () => {
  const files = b07SourceFiles();
  for (const path of [
    'tests/integration/b07.test.mjs',
    'tests/integration/b07-cases.mjs',
    'tests/integration/b07-support.mjs',
    'tests/integration/b07-expectations.json',
    'scripts/b07-evidence-sources.mjs',
    'scripts/evidence-sources.mjs',
    'apps/core/src/budget-gate.ts',
    'apps/core/src/budget-config.ts',
    'apps/core/src/budget-test-support.ts',
    'packages/domain/src/budget-rules.ts',
    'packages/domain/src/budget-credit.ts',
    'packages/storage/src/budget-store.ts',
    'packages/storage/src/db-worker.ts',
    'packages/storage/migrations/0006_budget.sql',
    'packages/storage/migrations/0007_budget_gate.sql',
    'packages/storage/migrations/0008_budget_credit.sql',
    'packages/contracts/schemas/buddy.schema.json',
    'packages/domain/package.json',
    'packages/storage/package.json',
  ])
    assert(files.includes(path), path);
  for (const path of [
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx',
    'apps/core/src/operation-runner.ts',
    'apps/core/src/budget-gate.test.ts',
    'apps/core/src/budget-core.test.ts',
    'apps/core/src/api-budget-pending.test.ts',
    'tests/integration/b04-cases.mjs',
    'tests/integration/fault-points.json',
    'scripts/b04-evidence-sources.mjs',
    'packages/contracts/fixtures/budget-scenarios.json',
    'tests/integration/evidence-b07-simulated.json',
    'docs/b07/README.md',
  ])
    assert(!files.includes(path), path);
  assert(files.every((path) => !path.startsWith('apps/desktop/src/renderer/')));
  // 集め方は B04 と共通で、B04 の対象にも共通の部品が入り、互いの実行器は入らない。
  const b04 = b04SourceFiles();
  assert(b04.includes('scripts/evidence-sources.mjs'));
  assert(!b04.includes('tests/integration/b07-cases.mjs'));
  assert(!b04.includes('apps/core/src/budget-test-support.ts'));
});

test('B07 の証拠の対象外のファイルが変わっても hash は同じで、対象のファイルが変われば hash が変わる', () => {
  const base = b07SourceSha256();
  const outside = readOverridden({
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx': '// 合成の変更\n',
    'apps/core/src/budget-gate.test.ts': '// 合成の変更\n',
    'apps/core/src/operation-runner.ts': '// 合成の変更\n',
  });
  assert.deepEqual(b07SourceSha256(outside), base);
  for (const path of [
    'apps/core/src/budget-gate.ts',
    'packages/storage/src/budget-store.ts',
    'packages/storage/migrations/0007_budget_gate.sql',
    'tests/integration/b07-expectations.json',
  ]) {
    const inside = readOverridden({
      [path]: `${readOverridden({})(path)}\n// 合成の変更\n`,
    });
    assert.notDeepEqual(b07SourceSha256(inside), base, path);
  }
});

test('B07 の証拠の対象は import を機械的に辿り、型だけの import は辿らない', () => {
  const cases = readOverridden({})('tests/integration/b07-cases.mjs');
  const files = b07SourceFiles(
    readOverridden({
      'tests/integration/b07-cases.mjs': `${cases}
import '../../apps/desktop/dist/main/operation-bridge.js';
`,
      'apps/core/src/budget-gate.ts': `${readOverridden({})('apps/core/src/budget-gate.ts')}
import type { AdminConfirmRequest } from '@buddy/desktop/admin-confirm';
export type { Missing } from '../../desktop/src/main/admin-confirm.js';
`,
    }),
  );
  assert(files.includes('apps/desktop/src/main/operation-bridge.ts'));
  assert(!files.includes('apps/desktop/src/main/admin-confirm.ts'));
});

// B07 の完了条件 4（設定値・単価・請求通貨は実行時の入力で、個人の金額をコードへ固定しない）の静的な確認。
// 予算の製品のコード（門・設定の読み込み・domain の規則・保存・マイグレーション）に、実在の通貨コードの文字列がない。
test('B07 の製品のコードに通貨コード・単価を固定していない', () => {
  const sources = b07SourceFiles().filter(
    (path) =>
      /budget/u.test(path) &&
      /\.(ts|sql)$/u.test(path) &&
      !/(\.test\.ts|test-support\.ts)$/u.test(path),
  );
  assert(sources.length >= 6, sources.join(','));
  assert(sources.includes('apps/core/src/budget-gate.ts'));
  assert(sources.includes('packages/domain/src/budget-rules.ts'));
  assert(sources.includes('packages/storage/migrations/0006_budget.sql'));
  const reader = readOverridden({});
  for (const path of sources)
    assert(
      !/\b(JPY|USD|EUR|GBP|CNY|KRW|AUD|CAD)\b/u.test(reader(path)),
      `${path} に実在の通貨コードがあります`,
    );
});

// B05 の証拠（B05-07）。手書きの期待値・全ケース・seed・対応表の範囲・証拠の対象を、B04・B07 と同じ規則で検査する。
// 端末の音声の制御・模擬の音声レンダラー・中枢の音声の制御・会話の処理の模擬の統合だけで、実機・実 API・実請求の合格を意味しない。
test('B05 のケース・seed・観測値・対応表の範囲が証拠と一致する', async () => {
  const spec = await read('tests/integration/b05-expectations.json');
  const evidence = await read('tests/integration/evidence-b05-simulated.json');
  const ids = spec.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(evidence.runs.length, ids.length * spec.seeds.length);
  const orders = new Set();
  for (const seed of spec.seeds) {
    const runs = evidence.runs.filter((r) => r.seed === String(seed));
    assert.deepEqual(runs.map((r) => r.case_id).sort(), [...ids].sort());
    // 実行した順序は、その seed の並べ替えの順序と同じ。
    assert.deepEqual(
      runs.map((r) => r.case_id),
      runs[0].order,
    );
    orders.add(runs[0].order.join(','));
    for (const run of runs) {
      const entry = spec.cases.find((c) => c.id === run.case_id);
      // 観測した値は、手書きの期待値と完全に一致する。
      assert.deepEqual(run.observed.checks, entry.expected, run.case_id);
      assert.deepEqual(run.faults, entry.faults);
    }
  }
  // seed ごとに実行の順序が違う（順序の並べ替えを実際に行った）。
  assert(orders.size > 1);
  assert.equal(evidence.records.length, ids.length);
  // 証拠が現行ソースと一致する（新しい）ときだけ db_version を照合する。
  assertCurrentEvidenceDbVersion(
    evidence,
    b05SourceSha256(),
    spec.db_version,
    'B05',
  );
  for (const entry of spec.cases) {
    const record = evidence.records.find((r) => r.case_id === entry.id);
    assert(record, entry.id);
    assert.equal(record.kind, 'simulated');
    assert.equal(record.outcome, 'matched_expectation');
    assert.equal(record.seed, spec.seeds.join(','));
    assert.match(record.deviation, /実請求.*未実施/u);
    assert.match(record.deviation, /T04 の実測ではない/u);
    // 既知の未了・制約を記録するケースは、その旨を deviation に残す。
    if (entry.deviation_note !== undefined)
      assert(record.deviation.includes(entry.deviation_note), entry.id);
  }
  // 停止時間（voice_stop_ms）は手で進める時計の模擬の値で、実測ではない。
  const stops = Object.fromEntries(
    evidence.records.map((r) => [r.case_id, r.voice_stop_ms]),
  );
  assert.equal(stops['X13-os-lock-stops-everything'], 1);
  assert.equal(stops['X30-ack-deadline-boundary'], 1);
  assert.equal(stops['X30-hung-renderer-is-killed'], 301);
  assert.equal(stops['X30-stop-playback-without-ack-escalates'], 1);
  // 対応表: B05 の模擬の統合で確認した範囲だけ simulated_partial。実機・実 API・実請求・T04 の実測は未実施。
  const expectedMap = {
    X13: ['X13-os-lock-stops-everything', 'X13-io-epoch-sync-before-restart'],
    X14: ['X14-global-stop-reaches-the-other-device'],
    X25: ['X25-sideband-lost-closes-and-settles'],
    X27: ['X27-held-change-is-superseded-or-cancelled'],
    X30: [
      'X30-ack-deadline-boundary',
      'X30-hung-renderer-is-killed',
      'X30-stop-playback-without-ack-escalates',
    ],
    X49: [
      'X49-text-request-stays-text',
      'X58-reply-in-text-switches-the-device',
    ],
    X51: ['X51-input-is-confirmed-before-it-is-interpreted'],
    X58: [
      'X58-session-control-phrases-reach-the-device',
      'X58-reply-in-text-switches-the-device',
      'X58-request-right-after-a-control-phrase',
    ],
    QA24: ['QA24-close-unconfirmed-holds-reservation'],
    QA41: ['QA41-live-input-four-operations-need-full-text'],
    QA43: ['QA43-three-stops-are-distinct', 'X13-os-lock-stops-everything'],
  };
  for (const [id, cases] of Object.entries(expectedMap)) {
    const entry = map.tests.find((e) => e.id === id);
    assert.equal(entry.product_test, 'simulated_partial', id);
    assert.deepEqual(
      entry.product_evidence.map((ref) => ref.split('#')[1]),
      cases,
      id,
    );
    for (const ref of entry.product_evidence) {
      assert(ref.startsWith('tests/integration/evidence-b05-simulated.json#'));
      assert(ids.includes(ref.split('#')[1]), ref);
    }
    assert.match(entry.product_scope, /実請求.*未実施/u, id);
    assert.match(entry.product_scope, /#132/u, id);
  }
  // B05 の実機・実 API の試験（#132・#133）は未実施。B05 が担当に含まれていても、証拠のない試験は not_run のまま。
  for (const id of ['X28', 'X32', 'T04', 'T08']) {
    const entry = map.tests.find((e) => e.id === id);
    if (entry === undefined) continue;
    assert.notEqual(entry.product_test, 'simulated', id);
  }
  // 期待値は個人の金額・実音声・内部の URL を含まない（合成の値だけ）。
  const text = JSON.stringify(spec);
  assert(!/"(JPY|USD|EUR)"/u.test(text));
  assert(!/https?:\/\//u.test(text));
});

test('古い証拠では db_version を照合せず、新しい証拠の食い違いだけを失敗にする', () => {
  for (const [label, currentSources] of [
    ['B07', b07SourceSha256()],
    ['B05', b05SourceSha256()],
  ]) {
    const evidence = (dbVersion) => ({
      source_sha256: currentSources,
      records: [{ case_id: `${label}-case`, db_version: dbVersion }],
    });
    // 現行ソースと一致する新しい証拠で、期待値と食い違えば失敗する。
    assert.throws(
      () =>
        assertCurrentEvidenceDbVersion(
          evidence('12'),
          currentSources,
          '13',
          label,
        ),
      new RegExp(`${label}: ${label}-case`, 'u'),
    );
    // 現行ソースと一致する新しい証拠で、期待値と合えば通る。
    assert.equal(
      assertCurrentEvidenceDbVersion(
        evidence('13'),
        currentSources,
        '13',
        label,
      ),
      true,
      label,
    );
    // 現行ソースと一致しない古い証拠は、期待値が違っても照合しない。
    // 証拠と現行ソースの食い違いは evidence:check が厳密に検査する。
    assert.equal(
      assertCurrentEvidenceDbVersion(
        { ...evidence('12'), source_sha256: [] },
        currentSources,
        '13',
        label,
      ),
      false,
      label,
    );
  }
});

test('B05 の証拠の対象は実行器が読み込むファイルだけで、B04・B07 の実行器・画面・別の試験を含めない', () => {
  const files = b05SourceFiles();
  for (const path of [
    'tests/integration/b05.test.mjs',
    'tests/integration/b05-cases.mjs',
    'tests/integration/b05-cases-conversation.mjs',
    'tests/integration/b05-cases-input.mjs',
    'tests/integration/b05-conversation.mjs',
    'tests/integration/b05-observe.mjs',
    'tests/integration/b05-support.mjs',
    'tests/integration/b05-world.mjs',
    'tests/integration/b05-expectations.json',
    'scripts/b05-evidence-sources.mjs',
    'scripts/evidence-sources.mjs',
    'apps/desktop/src/main/voice-controller.ts',
    'apps/desktop/src/main/voice-mock-renderer.ts',
    'apps/desktop/src/main/device-controller.ts',
    'apps/core/src/voice-control.ts',
    'apps/core/src/live-conversation.ts',
    'apps/core/src/voice-rig-test-support.ts',
    'packages/domain/src/voice-stop.ts',
    'packages/storage/src/db-worker.ts',
    'packages/storage/migrations/0009_voice_epochs.sql',
  ])
    assert(files.includes(path), path);
  for (const path of [
    'apps/desktop/src/renderer/screens/canvas/VoiceStrip.tsx',
    'apps/desktop/src/main/voice-controller.test.ts',
    'apps/core/src/voice-control.test.ts',
    'tests/integration/b04-cases.mjs',
    'tests/integration/b07-cases.mjs',
    'scripts/b04-evidence-sources.mjs',
    'scripts/b07-evidence-sources.mjs',
    'tests/integration/evidence-b05-simulated.json',
    'docs/b05/README.md',
  ])
    assert(!files.includes(path), path);
  assert(files.every((path) => !path.startsWith('apps/desktop/src/renderer/')));
  // B04・B07 の対象に B05 の実行器は入らない（B05 の変更で B04・B07 の証拠を作り直さない）。
  assert(!b04SourceFiles().some((path) => /\/b05[-.]/u.test(path)));
  assert(!b07SourceFiles().some((path) => /\/b05[-.]/u.test(path)));
});

// B06 の証拠（B06-09、#145）。手書きの期待値・全ケース・seed・順序の入れ替え・対応表の範囲・証拠の対象を、B05・B07 と同じ規則で
// 検査する。模擬の統合だけで、実機の Mac mini での実際のバックアップと鍵の復元・実 API・実請求の合格を意味しない。
test('B06 のケース・seed・観測値・順序の入れ替え・対応表の範囲が証拠と一致する', async () => {
  const spec = await read('tests/integration/b06-expectations.json');
  const evidence = await read('tests/integration/evidence-b06-simulated.json');
  const ids = spec.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(evidence.runs.length, ids.length * spec.seeds.length);
  const orders = new Set();
  const variants = new Set();
  for (const seed of spec.seeds) {
    const runs = evidence.runs.filter((r) => r.seed === String(seed));
    assert.deepEqual(runs.map((r) => r.case_id).sort(), [...ids].sort());
    assert.deepEqual(
      runs.map((r) => r.case_id),
      runs[0].order,
    );
    orders.add(runs[0].order.join(','));
    for (const run of runs) {
      const entry = spec.cases.find((c) => c.id === run.case_id);
      // 観測した値は、手書きの期待値（順序で分かれるケースはその順序の期待値）と完全に一致する。
      const expected =
        entry.expected.variants === undefined
          ? entry.expected
          : entry.expected.variants[run.observed.variant];
      assert(expected !== undefined, `${run.case_id}: ${run.observed.variant}`);
      assert.deepEqual(run.observed.checked, expected, run.case_id);
      assert.deepEqual(run.faults, entry.faults);
      if (entry.expected.variants !== undefined) {
        variants.add(run.observed.variant);
        // 記録した出来事の順序から、期待値の選び方（遅着が実行の前か後か）が決まる。
        const order = run.observed.event_order;
        assert.equal(
          run.observed.variant,
          order.indexOf('late_from_forgotten_source') < order.indexOf('execute')
            ? 'late_source_before_execute'
            : 'late_source_after_execute',
        );
      } else assert.equal(run.observed.event_order, null);
      // 平文の目印は、どのケースのどのファイルにも出ない。
      assert.deepEqual(run.observed.checked.plaintext_found, [], run.case_id);
    }
  }
  // seed ごとにケースの順序が違い、忘却と遅着の順序は両方を観測した。
  assert(orders.size > 1);
  assert.deepEqual([...variants].sort(), [
    'late_source_after_execute',
    'late_source_before_execute',
  ]);
  assert.equal(evidence.records.length, ids.length);
  assertCurrentEvidenceDbVersion(
    evidence,
    b06SourceSha256(),
    spec.db_version,
    'B06',
  );
  for (const entry of spec.cases) {
    const record = evidence.records.find((r) => r.case_id === entry.id);
    assert(record, entry.id);
    assert.equal(record.kind, 'simulated');
    assert.equal(record.outcome, 'matched_expectation');
    assert.equal(record.seed, spec.seeds.join(','));
    assert.match(record.deviation, /実機の Mac mini.*未実施（B15）/u);
  }
  // 対応表: 観測した範囲だけを simulated_partial にする（他工程の担当・実機・未実装の経路が残る）。QA38 は not_run。
  // X59 は記録しない会話の間の本人の明示の依頼の記憶の保存の拒否（ADR 0191）だけを観測したので simulated_partial。
  const expectedMap = {
    X15: [
      'X15-forget-and-late-result-order',
      'X16-old-backup-restore-applies-ledger',
    ],
    X16: [
      'X16-retention-deadline-and-resummary',
      'X16-clock-rollback-no-extension',
      'X16-old-backup-restore-applies-ledger',
    ],
    X17: ['X17-private-conversation-not-saved'],
    X44: ['X44-memory-review-deadline'],
    X59: ['X59-private-conversation-no-memory-save'],
    QA34: ['X15-forget-and-late-result-order'],
  };
  for (const [id, cases] of Object.entries(expectedMap)) {
    const entry = map.tests.find((e) => e.id === id);
    assert.equal(entry.product_test, 'simulated_partial', id);
    assert.deepEqual(
      entry.product_evidence.map((ref) => ref.split('#')[1]),
      cases,
      id,
    );
    for (const ref of entry.product_evidence)
      assert(ref.startsWith('tests/integration/evidence-b06-simulated.json#'));
    assert.match(entry.product_scope, /未実施/u, id);
    assert.match(entry.product_scope, /B15/u, id);
  }
  for (const id of ['QA38'])
    assert.equal(map.tests.find((e) => e.id === id).product_test, 'not_run');
  // 目印・期待値は合成の値だけ（実データ・内部の URL を入れない）。
  const text = JSON.stringify(spec);
  assert(!/https?:\/\//u.test(text));
  assert(!/@[a-z0-9-]+\./iu.test(text));
});

test('B06 の証拠の対象は実行器が読み込むファイルだけで、B04・B05・B07 の実行器・画面・別の試験を含めない', () => {
  const files = b06SourceFiles();
  for (const path of [
    'tests/integration/b06.test.mjs',
    'tests/integration/b06-cases.mjs',
    'tests/integration/b06-support.mjs',
    'tests/integration/b06-expectations.json',
    'tests/integration/evidence-run.mjs',
    'scripts/b06-evidence-sources.mjs',
    'scripts/evidence-sources.mjs',
    'apps/core/src/retention-sweeper.ts',
    'apps/core/src/forget-service.ts',
    'apps/core/src/restore-run.ts',
    'apps/core/src/backup-service.ts',
    'apps/core/src/storage-gate.ts',
    'apps/core/src/voice-rig-test-support.ts',
    'packages/domain/src/retention-sweep.ts',
    'packages/domain/src/forget-plan.ts',
    'packages/storage/src/forget-store.ts',
    'packages/storage/src/memory-store.ts',
    'packages/storage/src/expiry-store.ts',
    'packages/storage/src/db-worker.ts',
    'packages/storage/migrations/0012_forget_and_restore.sql',
  ])
    assert(files.includes(path), path);
  for (const path of [
    'apps/desktop/src/renderer/screens/memory/MemoryPanel.tsx',
    'apps/core/src/forget-service.test.ts',
    'apps/core/src/retention-real.test.ts',
    'tests/integration/b04-cases.mjs',
    'tests/integration/b05-cases.mjs',
    'tests/integration/b07-cases.mjs',
    'scripts/b04-evidence-sources.mjs',
    'scripts/b07-evidence-sources.mjs',
    'tests/integration/evidence-b06-simulated.json',
    'docs/b06/README.md',
  ])
    assert(!files.includes(path), path);
  assert(files.every((path) => !path.startsWith('apps/desktop/src/renderer/')));
  // B04・B05・B07 の対象に B06 の実行器は入らない（B06 の変更で他の工程の証拠を作り直さない）。
  assert(!b04SourceFiles().some((path) => /\/b06[-.]/u.test(path)));
  assert(!b05SourceFiles().some((path) => /\/b06[-.]/u.test(path)));
  assert(!b07SourceFiles().some((path) => /\/b06[-.]/u.test(path)));
});

test('B06 の証拠の対象外のファイルが変わっても hash は同じで、対象のファイルが変われば hash が変わる', () => {
  const base = b06SourceSha256();
  const outside = readOverridden({
    'apps/desktop/src/renderer/screens/memory/MemoryPanel.tsx':
      '// 合成の変更\n',
    'apps/core/src/forget-service.test.ts': '// 合成の変更\n',
  });
  assert.deepEqual(b06SourceSha256(outside), base);
  for (const path of [
    'apps/core/src/forget-service.ts',
    'packages/storage/src/forget-store.ts',
    'packages/storage/migrations/0012_forget_and_restore.sql',
    'tests/integration/b06-expectations.json',
  ]) {
    const inside = readOverridden({
      [path]: `${readOverridden({})(path)}\n// 合成の変更\n`,
    });
    assert.notDeepEqual(b06SourceSha256(inside), base, path);
  }
});

// B12 の証拠（B12-06）。手書きの期待値・全ケース・seed・順序・対応表の範囲・証拠の対象を、B04〜B07 と同じ規則で検査する。
// 本物の Core に模擬の検索・公開ページ・要約のモデルをつないだ統合だけで、実 API・実サイト・実請求・実機の合格を意味しない。
test('B12 のケース・seed・観測値・順序・対応表の範囲が証拠と一致する', async () => {
  const spec = await read('tests/integration/b12-expectations.json');
  const evidence = await read('tests/integration/evidence-b12-simulated.json');
  const ids = spec.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(evidence.runs.length, ids.length * spec.seeds.length);
  const orders = new Set();
  for (const seed of spec.seeds) {
    const runs = evidence.runs.filter((r) => r.seed === String(seed));
    assert.deepEqual(runs.map((r) => r.case_id).sort(), [...ids].sort());
    assert.deepEqual(
      runs.map((r) => r.case_id),
      runs[0].order,
    );
    orders.add(runs[0].order.join(','));
    for (const run of runs) {
      const entry = spec.cases.find((c) => c.id === run.case_id);
      // 観測した値は、手書きの期待値と完全に一致する。
      assert.deepEqual(run.observed.checked, entry.expected, run.case_id);
      assert.deepEqual(run.faults, entry.faults);
      // 目印はログに出ず、保存されたのは保存してよい値（検索語・抜粋に入る本文の先頭）だけ。URL・検索結果・本文の末尾・
      // 鍵は保存されず、URL・検索結果・鍵は要約の要求の本文にも入らない。
      const residue = run.observed.checked.residue;
      assert.deepEqual(residue.logs, [], run.case_id);
      for (const label of residue.stored)
        assert(
          ['body_head', 'query'].includes(label),
          `${run.case_id}: ${label}`,
        );
      for (const label of residue.model_request)
        assert(
          ![
            'url_host',
            'url_path',
            'search_title',
            'search_snippet',
            'search_key',
            'model_key',
          ].includes(label),
          `${run.case_id}: ${label}`,
        );
      // 保持の期限で消した後（ADR 0216）は、停止したデータディレクトリに検索語・抜粋も残らない。
      if ('stored_after_purge' in run.observed.checked)
        assert.deepEqual(
          run.observed.checked.stored_after_purge,
          [],
          run.case_id,
        );
    }
  }
  assert(orders.size > 1);
  assert.equal(evidence.records.length, ids.length);
  assertCurrentEvidenceDbVersion(
    evidence,
    b12SourceSha256(),
    spec.db_version,
    'B12',
  );
  for (const entry of spec.cases) {
    const record = evidence.records.find((r) => r.case_id === entry.id);
    assert(record, entry.id);
    assert.equal(record.kind, 'simulated');
    assert.equal(record.outcome, 'matched_expectation');
    assert.equal(record.seed, spec.seeds.join(','));
    assert.equal(record.provider_state_changes, 0);
    assert.match(record.deviation, /実 API・実サイト・実請求・実機は未実施/u);
  }
  // 対応表: B12 の担当の試験 ID は X18 だけ（設計 09 の他の ID は原本が手元に無いので足さない）。予算・試行の上限・取得の
  // 失敗・宛先の検査に当たるケースだけを X18 の証拠にする（U910）。
  const x18 = map.tests.find((e) => e.id === 'X18');
  assert.equal(x18.product_test, 'simulated');
  assert.deepEqual(
    x18.product_evidence
      .filter((ref) =>
        ref.startsWith('tests/integration/evidence-b12-simulated.json#'),
      )
      .map((ref) => ref.split('#')[1]),
    [
      'B12-cited-summary',
      'B12-zero-hits',
      'B12-mixed-fetch-outcomes',
      'B12-private-redirect-refused',
      'B12-search-rate-limited',
      'B12-search-budget-denied',
      'B12-summary-budget-denied',
      'B12-summary-result-unknown-not-resent',
      'B12-same-request-lock',
      'B12-crash-during-search',
      'B12-crash-during-summary',
      'B12-crash-before-first-page',
      'B12-crash-after-first-page',
    ],
  );
  assert.match(x18.product_scope, /B12-06/u);
  assert.match(x18.product_scope, /実 API・実サイト・実請求.*未実施/u);
  for (const entry of map.tests)
    if (entry.id !== 'X18')
      assert(
        !(entry.product_evidence ?? []).some((ref) =>
          ref.includes('evidence-b12-'),
        ),
        entry.id,
      );
  // 期待値は合成の値だけ（URL・実在の通貨を入れない）。
  const text = JSON.stringify(spec);
  assert(!/https?:\/\//u.test(text));
  assert(!/"(JPY|USD|EUR)"/u.test(text));
});

test('B12 の証拠の対象は実行器が読み込むファイルだけで、B04〜B07 の実行器・画面・別の試験を含めない', () => {
  const files = b12SourceFiles();
  for (const path of [
    'tests/integration/b12.test.mjs',
    'tests/integration/b12-cases.mjs',
    'tests/integration/b12-support.mjs',
    'tests/integration/b12-child.mjs',
    'tests/integration/b12-expectations.json',
    'tests/integration/evidence-run.mjs',
    'scripts/b12-evidence-sources.mjs',
    'scripts/evidence-sources.mjs',
    'apps/core/src/core.ts',
    'apps/core/src/api-turns.ts',
    'apps/core/src/research-executor.ts',
    'apps/core/src/research-ports.ts',
    'apps/core/src/research-summary.ts',
    'apps/core/src/web-search.ts',
    'apps/core/src/web-page-fetch.ts',
    'apps/core/src/web-page-text.ts',
    'apps/core/src/model-https.ts',
    'apps/core/src/budget-gate.ts',
    'apps/core/src/retention-sweeper.ts',
    'apps/core/src/lock.ts',
    'packages/domain/src/web-research-limits.ts',
    'packages/domain/src/web-query-screening.ts',
    'packages/storage/src/research-store.ts',
    'packages/storage/src/db-worker.ts',
    'packages/storage/migrations/0014_research.sql',
  ])
    assert(files.includes(path), path);
  for (const path of [
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx',
    'apps/core/src/research-executor.test.ts',
    'apps/core/src/research-summary-core.test.ts',
    'apps/core/src/budget-test-support.ts',
    'tests/integration/b04-cases.mjs',
    'tests/integration/b06-support.mjs',
    'tests/integration/b07-cases.mjs',
    'scripts/b07-evidence-sources.mjs',
    'tests/integration/evidence-b12-simulated.json',
    'docs/b12/README.md',
  ])
    assert(!files.includes(path), path);
  assert(files.every((path) => !path.startsWith('apps/desktop/src/renderer/')));
  // B04〜B07 の対象に B12 の実行器は入らない（B12 の変更で他の工程の証拠を作り直さない）。
  for (const other of [
    b04SourceFiles,
    b05SourceFiles,
    b06SourceFiles,
    b07SourceFiles,
    b11SourceFiles,
  ])
    assert(!other().some((path) => /\/b12[-.]/u.test(path)));
});

test('B12 の証拠の対象外のファイルが変わっても hash は同じで、対象のファイルが変われば hash が変わる', () => {
  const base = b12SourceSha256();
  const outside = readOverridden({
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx': '// 合成の変更\n',
    'apps/core/src/research-executor.test.ts': '// 合成の変更\n',
  });
  assert.deepEqual(b12SourceSha256(outside), base);
  for (const path of [
    'apps/core/src/research-executor.ts',
    'apps/core/src/web-page-fetch.ts',
    'packages/storage/src/research-store.ts',
    'tests/integration/b12-expectations.json',
  ]) {
    const inside = readOverridden({
      [path]: `${readOverridden({})(path)}\n// 合成の変更\n`,
    });
    assert.notDeepEqual(b12SourceSha256(inside), base, path);
  }
});

// B11 の証拠（気づき、ADR 0217）。手書きの期待値・全ケース・seed・順序・対応表の範囲・証拠の対象を、B04〜B07・B12 と同じ
// 規則で検査する。本物の Core に模擬の Google と合成の OAuth の提供元の口をつないだ統合だけで、実 API・実機の合格を意味しない。
test('B11 のケース・seed・観測値・順序・対応表の範囲が証拠と一致する', async () => {
  const spec = await read('tests/integration/b11-expectations.json');
  const evidence = await read('tests/integration/evidence-b11-simulated.json');
  const ids = spec.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(evidence.runs.length, ids.length * spec.seeds.length);
  const orders = new Set();
  for (const seed of spec.seeds) {
    const runs = evidence.runs.filter((r) => r.seed === String(seed));
    assert.deepEqual(runs.map((r) => r.case_id).sort(), [...ids].sort());
    assert.deepEqual(
      runs.map((r) => r.case_id),
      runs[0].order,
    );
    orders.add(runs[0].order.join(','));
    for (const run of runs) {
      const entry = spec.cases.find((c) => c.id === run.case_id);
      // 観測した値は、手書きの期待値と完全に一致する。
      assert.deepEqual(run.observed.checked, entry.expected, run.case_id);
      assert.deepEqual(run.faults, entry.faults);
      // 目印はログ・一覧の応答に出ず、保存されたのは保存してよい値（予定の ID・口座の ID）だけ。予定の題・本文・場所・
      // 参加者のアドレス・トークン・口座のアドレスは保存されない。Google への要求はすべて合成のトークンだけを持つ。
      const residue = run.observed.checked.residue;
      assert.deepEqual(residue.logs, [], run.case_id);
      assert.deepEqual(residue.responses, [], run.case_id);
      assert.deepEqual(residue.stored, ['account_id', 'event_id'], run.case_id);
      assert.equal(run.observed.checked.credential_mismatches, 0);
    }
  }
  assert(orders.size > 1);
  assert.equal(evidence.records.length, ids.length);
  assertCurrentEvidenceDbVersion(
    evidence,
    b11SourceSha256(),
    spec.db_version,
    'B11',
  );
  for (const entry of spec.cases) {
    const record = evidence.records.find((r) => r.case_id === entry.id);
    assert(record, entry.id);
    assert.equal(record.kind, 'simulated');
    assert.equal(record.outcome, 'matched_expectation');
    assert.equal(record.seed, spec.seeds.join(','));
    assert.equal(record.provider_state_changes, 0);
    assert.match(record.deviation, /実 API・実 OAuth・実機/u);
    assert.match(record.deviation, /未実施/u);
  }
  // 対応表: B11 の担当の試験 ID のうち、観測した範囲だけを X12 の証拠にする（ACK の喪失・端末の移動は観測していないので
  // simulated_partial）。他の ID は足さない（設計 09 の B11 の試験 ID は原本が手元に無い。U943）。
  const x12 = map.tests.find((e) => e.id === 'X12');
  assert.equal(x12.product_test, 'simulated_partial');
  assert.deepEqual(
    x12.product_evidence.map((ref) => ref.split('#')[1]),
    [
      'B11-new-overlap-alerted-once',
      'B11-resync-no-duplicate',
      'B11-reconnect-no-duplicate',
      'B11-snooze-reminder-once',
    ],
  );
  for (const ref of x12.product_evidence)
    assert(ref.startsWith('tests/integration/evidence-b11-simulated.json#'));
  assert.match(x12.product_scope, /ADR 0217/u);
  assert.match(x12.product_scope, /ACK の喪失/u);
  assert.match(x12.product_scope, /実 API・実 OAuth・実機.*未実施/u);
  for (const entry of map.tests)
    if (entry.id !== 'X12')
      assert(
        !(entry.product_evidence ?? []).some((ref) =>
          ref.includes('evidence-b11-'),
        ),
        entry.id,
      );
  // 期待値は合成の値だけ（URL・アドレス・実在の通貨を入れない）。
  const text = JSON.stringify(spec);
  assert(!/https?:\/\//u.test(text));
  assert(!/@/u.test(text));
  assert(!/"(JPY|USD|EUR)"/u.test(text));
});

test('B11 の証拠の対象は実行器が読み込むファイルだけで、他の工程の実行器・画面・別の試験を含めない', () => {
  const files = b11SourceFiles();
  for (const path of [
    'tests/integration/b11.test.mjs',
    'tests/integration/b11-cases.mjs',
    'tests/integration/b11-support.mjs',
    'tests/integration/b11-world.mjs',
    'tests/integration/b11-expectations.json',
    'tests/integration/evidence-run.mjs',
    'scripts/b11-evidence-sources.mjs',
    'scripts/evidence-sources.mjs',
    'apps/core/src/core.ts',
    'apps/core/src/oauth.ts',
    'apps/core/src/api-candidates.ts',
    'apps/core/src/calendar-candidate-intake.ts',
    'apps/core/src/candidate-evidence.ts',
    'apps/core/src/candidate-alerts.ts',
    'apps/core/src/candidate-list-refresh.ts',
    'apps/core/src/retention-sweeper.ts',
    'apps/core/src/sync-scheduler.ts',
    'apps/core/src/sync-executor.ts',
    'packages/connectors/src/adapter/google-http.ts',
    'packages/connectors/src/adapter/google-calendar.ts',
    'packages/domain/src/candidate-notification.ts',
    'packages/storage/src/candidate-store.ts',
    'packages/storage/src/forget-store.ts',
    'packages/storage/src/db-worker.ts',
    'packages/storage/migrations/0026_candidate_origin_locations.sql',
  ])
    assert(files.includes(path), path);
  for (const path of [
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx',
    'apps/core/src/candidate-evidence.test.ts',
    'apps/core/src/candidate-alert-core.test.ts',
    'tests/integration/b04-cases.mjs',
    'tests/integration/b06-support.mjs',
    'tests/integration/b12-cases.mjs',
    'scripts/b12-evidence-sources.mjs',
    'tests/integration/evidence-b11-simulated.json',
    'docs/b11/README.md',
  ])
    assert(!files.includes(path), path);
  assert(files.every((path) => !path.startsWith('apps/desktop/src/renderer/')));
  // 他の工程の対象に B11 の実行器は入らない（B11 の変更で他の工程の証拠を作り直さない）。
  for (const other of [
    b04SourceFiles,
    b05SourceFiles,
    b06SourceFiles,
    b07SourceFiles,
    b12SourceFiles,
  ])
    assert(!other().some((path) => /\/b11[-.]/u.test(path)));
});

test('B11 の証拠の対象外のファイルが変わっても hash は同じで、対象のファイルが変われば hash が変わる', () => {
  const base = b11SourceSha256();
  const outside = readOverridden({
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx': '// 合成の変更\n',
    'apps/core/src/candidate-evidence.test.ts': '// 合成の変更\n',
  });
  assert.deepEqual(b11SourceSha256(outside), base);
  for (const path of [
    'apps/core/src/candidate-evidence.ts',
    'apps/core/src/calendar-candidate-intake.ts',
    'packages/storage/src/candidate-store.ts',
    'tests/integration/b11-expectations.json',
  ]) {
    const inside = readOverridden({
      [path]: `${readOverridden({})(path)}\n// 合成の変更\n`,
    });
    assert.notDeepEqual(b11SourceSha256(inside), base, path);
  }
});

// B13 の証拠（許可済みの自動操作・取り消し・安全停止、ADR 0218）。手書きの期待値・全ケース・seed・順序・対応表の範囲・
// 証拠の対象を、B04〜B07・B11・B12 と同じ規則で検査する。本物の Core に模擬の提供元をつないだ統合だけで、実 API・実機の
// 合格を意味しない。
const B13_MAP = {
  X39: ['B13-evidence-insufficient-no-change'],
  X41: ['B13-evidence-insufficient-no-change'],
  X62: ['B13-evidence-insufficient-no-change'],
  X63: ['B13-evidence-insufficient-no-change'],
  X64: ['B13-undo-once'],
  X65: ['B13-undo-once', 'B13-auto-execute-and-list'],
  QA45: ['B13-analysis-incomplete-no-change', 'B13-cancelled-no-change'],
};

test('B13 のケース・seed・観測値・順序・対応表の範囲が証拠と一致する', async () => {
  const spec = await read('tests/integration/b13-expectations.json');
  const evidence = await read('tests/integration/evidence-b13-simulated.json');
  const ids = spec.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(evidence.runs.length, ids.length * spec.seeds.length);
  const orders = new Set();
  for (const seed of spec.seeds) {
    const runs = evidence.runs.filter((r) => r.seed === String(seed));
    assert.deepEqual(runs.map((r) => r.case_id).sort(), [...ids].sort());
    assert.deepEqual(
      runs.map((r) => r.case_id),
      runs[0].order,
    );
    orders.add(runs[0].order.join(','));
    for (const run of runs) {
      const entry = spec.cases.find((c) => c.id === run.case_id);
      // 観測した値は、手書きの期待値と完全に一致する。
      assert.deepEqual(run.observed.checked, entry.expected, run.case_id);
      assert.deepEqual(run.faults, entry.faults);
      // 依頼の要約・引用・下書きの本文の目印は Core のログに出ない。
      assert.deepEqual(run.observed.checked.log_residue, [], run.case_id);
    }
  }
  assert(orders.size > 1);
  assert.equal(evidence.records.length, ids.length);
  assertCurrentEvidenceDbVersion(
    evidence,
    b13SourceSha256(),
    spec.db_version,
    'B13',
  );
  for (const entry of spec.cases) {
    const record = evidence.records.find((r) => r.case_id === entry.id);
    assert(record, entry.id);
    assert.equal(record.kind, 'simulated');
    assert.equal(record.outcome, 'matched_expectation');
    assert.equal(record.seed, spec.seeds.join(','));
    assert.match(record.deviation, /実 API.*実機.*未実施/u);
  }
  // 安全停止のケースは停止の理由を残し、結果不明のケースは提供元へ送らない（自動で再送しない）。
  const checkedOf = (id) =>
    evidence.runs.find((r) => r.case_id === id).observed.checked;
  assert.equal(
    checkedOf('B13-mass-repeat-safety-stop').at_stop.safety.stop_reason,
    'rate_exceeded',
  );
  assert.equal(
    checkedOf('B13-same-target-safety-stop').db.safety.stop_reason,
    'same_target_repeated',
  );
  assert.equal(checkedOf('B13-unknown-not-resent').provider.requests, 0);
  // 対応表: 観測した範囲だけを simulated_partial にする。T10・X40・X61・QA32・QA38・X21 は、原本の定義が手元に無い・
  // 観測していないので足さない（U968）。
  for (const [id, cases] of Object.entries(B13_MAP)) {
    const entry = map.tests.find((e) => e.id === id);
    assert.equal(entry.product_test, 'simulated_partial', id);
    assert.deepEqual(
      entry.product_evidence.map((ref) => ref.split('#')[1]),
      cases,
      id,
    );
    for (const ref of entry.product_evidence)
      assert(ref.startsWith('tests/integration/evidence-b13-simulated.json#'));
    assert.match(entry.product_scope, /ADR 0218/u, id);
    assert.match(entry.product_scope, /未実施/u, id);
  }
  for (const entry of map.tests)
    if (!(entry.id in B13_MAP))
      assert(
        !(entry.product_evidence ?? []).some((ref) =>
          ref.includes('evidence-b13-'),
        ),
        entry.id,
      );
  for (const id of ['X40', 'X61', 'QA32', 'QA38', 'X21'])
    assert.equal(map.tests.find((e) => e.id === id).product_test, 'not_run');
  // 期待値は合成の値だけ（URL・実在の通貨を入れない。アドレスは予約名の example.com の下だけ）。
  const text = JSON.stringify(spec);
  assert(!/https?:\/\//u.test(text));
  for (const address of text.match(/[\w.+-]+@[\w.-]+/gu) ?? [])
    assert.match(address, /@example\.com$/u);
  assert(!/"(JPY|USD|EUR)"/u.test(text));
});

test('B13 の証拠の対象は実行器が読み込むファイルだけで、他の工程の実行器・画面・別の試験を含めない', () => {
  const files = b13SourceFiles();
  for (const path of [
    'tests/integration/b13.test.mjs',
    'tests/integration/b13-cases.mjs',
    'tests/integration/b13-support.mjs',
    'tests/integration/b13-support.test.mjs',
    'tests/integration/b13-expectations.json',
    'tests/integration/evidence-run.mjs',
    'scripts/b13-evidence-sources.mjs',
    'scripts/evidence-sources.mjs',
    'apps/core/src/core.ts',
    'apps/core/src/mail-candidate-automation.ts',
    'apps/core/src/mail-candidate-intake.ts',
    'apps/core/src/candidate-auto-execution.ts',
    'apps/core/src/candidate-intake.ts',
    'apps/core/src/api-auto-actions.ts',
    'apps/core/src/operation-runner.ts',
    'apps/core/src/safety-notices.ts',
    'apps/core/src/mock-mail-ports.ts',
    'packages/connectors/src/adapter/mock-mail-connector.ts',
    'packages/connectors/src/provider/server.ts',
    'packages/domain/src/auto-execution.ts',
    'packages/storage/src/safety-store.ts',
    'packages/storage/src/operation-store.ts',
    'packages/storage/src/auto-execution-state.ts',
    'packages/storage/src/db-worker.ts',
    'packages/storage/migrations/0015_auto_candidate_guard.sql',
  ])
    assert(files.includes(path), path);
  for (const path of [
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx',
    'apps/core/src/candidate-auto-execution.test.ts',
    'apps/core/src/mail-candidate-automation.test.ts',
    'tests/integration/b04-cases.mjs',
    'tests/integration/b11-cases.mjs',
    'tests/integration/b12-cases.mjs',
    'scripts/b11-evidence-sources.mjs',
    'tests/integration/evidence-b13-simulated.json',
    'docs/b13/README.md',
  ])
    assert(!files.includes(path), path);
  assert(files.every((path) => !path.startsWith('apps/desktop/src/renderer/')));
  // 他の工程の対象に B13 の実行器は入らない（B13 の変更で他の工程の証拠を作り直さない）。
  for (const other of [
    b04SourceFiles,
    b05SourceFiles,
    b06SourceFiles,
    b07SourceFiles,
    b11SourceFiles,
    b12SourceFiles,
  ])
    assert(!other().some((path) => /\/b13[-.]/u.test(path)));
});

test('B13 の証拠の対象外のファイルが変わっても hash は同じで、対象のファイルが変われば hash が変わる', () => {
  const base = b13SourceSha256();
  const outside = readOverridden({
    'apps/desktop/src/renderer/screens/work/WorkPanel.tsx': '// 合成の変更\n',
    'apps/core/src/candidate-auto-execution.test.ts': '// 合成の変更\n',
  });
  assert.deepEqual(b13SourceSha256(outside), base);
  for (const path of [
    'apps/core/src/candidate-auto-execution.ts',
    'apps/core/src/mail-candidate-automation.ts',
    'packages/storage/src/safety-store.ts',
    'tests/integration/b13-expectations.json',
  ]) {
    const inside = readOverridden({
      [path]: `${readOverridden({})(path)}\n// 合成の変更\n`,
    });
    assert.notDeepEqual(b13SourceSha256(inside), base, path);
  }
});
