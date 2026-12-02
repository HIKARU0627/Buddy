// B13 の全ケースを同じ入口から、固定 seed・異なる順序で反復する（許可済みの自動操作・取り消し・安全停止、Issue #24、
// ADR 0218）。件数は期待値から作らず実観測を保存する。本物の Core（HTTPS・WSS・実行担当・保存期限の掃除・安全停止の
// 知らせ・抽出の結果の入口・DB worker）に packages/connectors の模擬の提供元（127.0.0.1 の HTTP）をつないだ模擬の
// 統合試験で、実 API・実機・実データは含まない。
import assert from 'node:assert/strict';
import test from 'node:test';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { platform, release } from 'node:os';
import { shuffled, specification } from './b13-support.mjs';
import { collectRuns, shouldWriteEvidence } from './evidence-run.mjs';
import { caseIds, runCase } from './b13-cases.mjs';
import { b13SourceSha256 } from '../../scripts/b13-evidence-sources.mjs';

const cases = specification.cases;
const ids = cases.map((c) => c.id);
assert.equal(new Set(ids).size, ids.length);
assert.deepEqual(
  [...ids].sort(),
  [...caseIds()].sort(),
  '手書きの期待値とケースの実装の ID が一致する',
);

const DEVIATION =
  '模擬の試験。提供元は packages/connectors の模擬の提供元（127.0.0.1 の HTTP、状態は Core と別のディレクトリ）を Core の読み書きの口（mockMailPorts）でつないだ。製品の抽出の流れ・メールの同期・依頼 ID と関連解析の保存はまだ無い（U546・U283）ので、抽出の結果は Core の入口（handle.candidateIntake.mail）へ試験が入れ、同期したメールの元情報・依頼・関連解析の行は試験が SQL で置いた。方針・本人が割り当てたラベル・下書きの本文を作る口は試験の組み立てだけが渡す（製品の既定は D6 の 4 種類とも無効）。Core は同じプロセスで、時計は実時刻。実 API（Gmail・Google Calendar・Microsoft）・実機・Electron の画面・実データは未実施。';

test(
  'B13: 抽出の結果の入口から、自動承認 → 実行 → 一覧 → 取り消しを 1 回 → 利用者の編集を上書きしない → 大量反復・同じ対象の反復での安全停止と知らせ → 1 つの対象に 1 回だけ → メールの中の指示で権限が増えない → 結果不明を再送しない、と初回取り込み・根拠不足・関連解析未完了・取消済みから自動変更しないことを固定 seed で反復照合する',
  { timeout: 900000 },
  async (t) => {
    // 子試験の時間切れ・取り消しの後に遅れて終わった結果は、成功に数えない（evidence-run.mjs）。
    // 保存は親の t.after() で行う。親が時間切れ・取り消しで本体が最後まで進まない場合も、後始末の後に判定するため、
    // 集計の前に登録する（結果がなければ保存しない）。
    let result = null;
    t.after(() => writeEvidence());
    result = await collectRuns({
      t,
      cases,
      seeds: specification.seeds,
      shuffled,
      timeoutMs: 120000,
      parentTimeoutMs: 900000,
      execute: (sub, spec) => runCase(sub, spec),
      toRun: (spec, seed, order, observed) => ({
        case_id: spec.id,
        seed: String(seed),
        order: order.map((c) => c.id),
        faults: spec.faults,
        observed,
      }),
    });
    function writeEvidence() {
      if (result === null) return;
      const { runs } = result;
      // 通常の CI では書き出さない。全反復が時間内に成功し、case と seed のすべての組がそろったときだけ、証拠を作る。
      if (shouldWriteEvidence(process.env.BUDDY_B13_EVIDENCE_PATH, result, t)) {
        const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
          encoding: 'utf8',
        }).trim();
        const sourceSha256 = b13SourceSha256();
        const observedAt = new Date().toISOString();
        const records = cases.map((spec) => {
          const caseRuns = runs.filter((r) => r.case_id === spec.id);
          const o = caseRuns[0].observed;
          return {
            case_id: spec.id,
            kind: 'simulated',
            commit,
            contract_version: '1.0.0',
            db_version: o.db_version,
            environment: {
              os: `${platform()} ${release()} / ${process.version}`,
              hub: '同一プロセスの Core（startCore。HTTPS・WSS は 127.0.0.1、実行担当・保存期限の掃除・安全停止の知らせ・抽出の結果の入口、一時ディレクトリの DB と DB worker）。提供元は packages/connectors の模擬の提供元（127.0.0.1 の HTTP）',
              devices: [],
            },
            seed: specification.seeds.join(','),
            fault_point: spec.faults.join(',') || null,
            provider_requests: Math.max(
              ...caseRuns.map((r) => r.observed.provider_requests),
            ),
            provider_state_changes: Math.max(
              ...caseRuns.map((r) => r.observed.provider_state_changes),
            ),
            approvals: Math.max(...caseRuns.map((r) => r.observed.approvals)),
            final_state: [
              ...new Set(caseRuns.map((r) => r.observed.final_state)),
            ].join(' | '),
            observed_at: observedAt,
            deviation: DEVIATION,
            voice_stop_ms: null,
            outcome: 'matched_expectation',
          };
        });
        const evidence = {
          status: 'recorded',
          description:
            'B13（許可済みの自動操作・取り消し・安全停止）の模擬結果。commit は実行時の基点、source_sha256 は未コミット差分を含む検査対象の正確な内容。本物の Core に packages/connectors の模擬の提供元をつなぎ、抽出の結果の入口から判定表・方針による自動承認・最終ガード・実行・自動実行の一覧・取り消し・安全停止と解除・安全停止の知らせ（WSS）までを通して、判定の結果・DB の行（SQL で直接読む）・経路の応答・模擬の提供元の真の結果・Core のログの合成の目印を手書きの期待値と突き合わせた。実 API・実機・Electron の画面・実データは未実施。',
          command: 'node --test tests/integration/b13.test.mjs',
          source_sha256: sourceSha256,
          records,
          runs,
        };
        writeFileSync(
          process.env.BUDDY_B13_EVIDENCE_PATH,
          JSON.stringify(evidence, null, 2) + '\n',
        );
      }
    }
  },
);
