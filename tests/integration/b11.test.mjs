// B11 の全ケースを同じ入口から、固定 seed・異なる順序で反復する（気づき、Issue #23・#271・#283、ADR 0217）。件数は
// 期待値から作らず実観測を保存する。本物の Core（発言と気づきの HTTPS の経路・WSS の購読・OAuth の接続の作成・同期の走査と
// 周期の起動・予定の重複の取り込み・根拠の取り直し・気づきの OS 通知の判定・保存期限の掃除・DB worker）に、模擬の Google
// （127.0.0.1 の HTTPS）をつないだ模擬の統合試験で、実 API・実機・実データは含まない。
import assert from 'node:assert/strict';
import test from 'node:test';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { platform, release } from 'node:os';
import { shuffled, specification } from './b11-support.mjs';
import { collectRuns, shouldWriteEvidence } from './evidence-run.mjs';
import { caseIds, runCase } from './b11-cases.mjs';
import { b11SourceSha256 } from '../../scripts/b11-evidence-sources.mjs';

const cases = specification.cases;
const ids = cases.map((c) => c.id);
assert.equal(new Set(ids).size, ids.length);
assert.deepEqual(
  [...ids].sort(),
  [...caseIds()].sort(),
  '手書きの期待値とケースの実装の ID が一致する',
);

const DEVIATION =
  '模擬の試験。Google Calendar・Gmail の API は 127.0.0.1 の模擬の HTTPS サーバー（模擬の TLS の鍵。Core の中の connector は製品の送信の口のまま接続先と信頼する証明書だけを差し替えた）、OAuth の提供元の口（コードの交換）は合成の値を返す偽物、トークン・口座・予定・題は合成の値。Core は同じプロセスで、再同期は Core の起動し直しの全量照合（記録しない会話のケースだけ 250 ミリ秒の周期）。時計は実時刻に試験が進める差を足した。忘却は保存層の候補の節点の削除を Core を止めて直接呼んだ（製品の忘却の入口は予定の重複の候補に届かない。U948）。実 API・実 OAuth・実機・Electron の OS 通知の見た目・実データは未実施。';

test(
  'B11: 予定の重複の気づきの生成・一覧・根拠の取り直し（有効・削除・取得範囲外・取り直せない）・再同期と再接続で二重に作らない・スヌーズの後の再通知を 1 回・再起動の後も二度出さない・記録しない会話の間は作らない・忘却での物理削除・保持の定期の掃除を固定 seed で反復照合する',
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
      if (shouldWriteEvidence(process.env.BUDDY_B11_EVIDENCE_PATH, result, t)) {
        const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
          encoding: 'utf8',
        }).trim();
        const sourceSha256 = b11SourceSha256();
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
              hub: '同一プロセスの Core（startCore。発言と気づきの HTTPS・WSS は 127.0.0.1、OAuth のループバックの戻り先、同期の走査と周期の起動、予定の重複の取り込み・根拠の取り直し・気づきの OS 通知の判定・保存期限の掃除、一時ディレクトリの DB と DB worker）。Google の API は 127.0.0.1 の模擬の HTTPS サーバー',
              devices: [],
            },
            seed: specification.seeds.join(','),
            fault_point: spec.faults.join(',') || null,
            provider_requests: Math.max(
              ...caseRuns.map((r) => r.observed.provider_requests),
            ),
            // 気づきは参照（Read）だけで、外部の状態を変える要求は無い。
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
            'B11（気づき）の模擬結果。commit は実行時の基点、source_sha256 は未コミット差分を含む検査対象の正確な内容。本物の Core に模擬の Google（Calendar・Gmail の API）と合成の OAuth の提供元の口をつなぎ、製品の経路で接続・カレンダーの選択・同期・予定の重複の取り込みから、一覧・根拠を見る・状態の変更・OS 通知の知らせ・スヌーズの後の再通知・定期の掃除までを通して、候補の行と配信の記録（SQL で直接読む）・端末の購読が受けた知らせの数・模擬の Google の受信の記録・合成の目印（予定の題・本文・場所・参加者・トークン・口座のアドレス）を DB・WAL・ログ・一覧の応答から探した結果を手書きの期待値と突き合わせた。実 API・実 OAuth・実機・Electron の OS 通知の見た目・実データは未実施。',
          command: 'node --test tests/integration/b11.test.mjs',
          source_sha256: sourceSha256,
          records,
          runs,
        };
        writeFileSync(
          process.env.BUDDY_B11_EVIDENCE_PATH,
          JSON.stringify(evidence, null, 2) + '\n',
        );
      }
    }
  },
);
