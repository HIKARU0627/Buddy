// B12 の全ケースを同じ入口から、固定 seed・異なる順序で反復する（B12-06、Issue #27）。件数は期待値から作らず実観測を保存する。
// 本物の Core（発言の HTTPS の経路・調査の受付器と実行器・DB worker・予算の門・完了の候補）に、模擬の検索・公開ページ・
// 要約のモデル（127.0.0.1 の HTTPS）をつないだ模擬の統合試験で、実 API・実サイト・実請求・実機は含まない。
import assert from 'node:assert/strict';
import test from 'node:test';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { platform, release } from 'node:os';
import { shuffled, specification } from './b12-support.mjs';
import { collectRuns, shouldWriteEvidence } from './evidence-run.mjs';
import { caseIds, runCase } from './b12-cases.mjs';
import { b12SourceSha256 } from '../../scripts/b12-evidence-sources.mjs';

const cases = specification.cases;
const ids = cases.map((c) => c.id);
assert.equal(new Set(ids).size, ids.length);
assert.deepEqual(
  [...ids].sort(),
  [...caseIds()].sort(),
  '手書きの期待値とケースの実装の ID が一致する',
);

const DEVIATION =
  '模擬の試験。検索（Brave の形）・公開ページ・要約のモデル（Gemini の形）は 127.0.0.1 の模擬の HTTPS サーバー（模擬の TLS の鍵）で、名前解決は表、予算は合成の通貨 XTS、鍵・検索語・本文は合成の値。Core は同じプロセス（再起動のケースは子プロセスを強制終了した後に同じプロセスで起動し直した。二重起動のケースは同じプロセスで同じデータディレクトリの 2 つ目の Core を起動した）。保持の期限のケースの時刻は、試験が Core の時計と単調な時計に足した差（実際の時計の操作・スリープではない）で、定期の掃除は試験が直接回した。孤児は合成のデータ鍵の読み出しの失敗で作った。実 API・実サイト・実請求・実機は未実施（B15 と本人の承認の後）。日本語の要約の品質・実際のインジェクションへの耐性・調査の画面は観測していない。';

test(
  'B12-06: 公開 Web 調査の依頼から完了の気づきまで（出典つきの要約・取得の失敗・プライベートな宛先・429・要約の形・出典の集合・本文の指示・予算の門・結果不明・ロック・記録しない会話・再起動の回復・保持の期限での削除・孤児の取消と引き取り・データディレクトリの排他）を固定 seed で反復照合する',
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
      execute: (sub, spec) => runCase(spec),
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
      if (shouldWriteEvidence(process.env.BUDDY_B12_EVIDENCE_PATH, result, t)) {
        const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
          encoding: 'utf8',
        }).trim();
        const sourceSha256 = b12SourceSha256();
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
              hub: '同一プロセスの Core（startCore。発言の HTTPS は 127.0.0.1、調査の受付器と実行器・一時ディレクトリの DB と DB worker・予算の門・完了の候補）、再起動のケースは子プロセスの Core を強制終了した後の起動し直し、二重起動のケースは同じプロセスの 2 つ目の Core。検索・公開ページ・要約のモデルは 127.0.0.1 の模擬の HTTPS サーバー',
              devices: [],
            },
            seed: specification.seeds.join(','),
            fault_point: spec.faults.join(',') || null,
            provider_requests: Math.max(
              ...caseRuns.map((r) => r.observed.provider_requests),
            ),
            // 調査は参照（Read）で、外部の状態を変える要求は無い。
            provider_state_changes: 0,
            approvals: 0,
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
            'B12-06 の模擬結果。commit は実行時の基点、source_sha256 は未コミット差分を含む検査対象の正確な内容。本物の Core に模擬の検索・公開ページ・要約のモデルをつなぎ、調査の依頼の発言から完了の気づき（research_done）までを通して、調査の記録（状態・止まった理由・試行・出典）・候補の数・予約の行（SQL で直接読む）・模擬の Web の受信の記録・合成の目印（検索語・URL・検索結果・本文の先頭と末尾・鍵）を DB・WAL・ログ・要約の要求から探した結果を手書きの期待値と突き合わせた。実 API・実サイト・実請求・実機・調査の画面・日本語の要約の品質は未実施。',
          command: 'node --test tests/integration/b12.test.mjs',
          source_sha256: sourceSha256,
          records,
          runs,
        };
        writeFileSync(
          process.env.BUDDY_B12_EVIDENCE_PATH,
          JSON.stringify(evidence, null, 2) + '\n',
        );
      }
    }
  },
);
