// B13 の証拠（evidence-b13-simulated.json）が、どのソースで作られたかを hash で固定する。
// 対象は、B13 の統合の実行器（tests/integration/b13*.mjs）が実際に読み込むファイル（Core の起動・抽出の結果の入口・判定表・
// 最終ガード・実行担当・自動実行の一覧と取り消し・安全停止と知らせ・模擬の提供元とアダプター・DB worker・マイグレーション・
// 契約・手書きの期待値）だけ。集め方は B04・B05・B06・B07・B11・B12 と共通（scripts/evidence-sources.mjs）。
import {
  assertEvidenceSources,
  evidenceSourceFiles,
  evidenceSourceSha256,
} from './evidence-sources.mjs';

const OPTIONS = { entry: /^b13.*\.mjs$/u, extraFiles: [] };

export const b13SourceFiles = (readFile) =>
  evidenceSourceFiles(OPTIONS, readFile);

export const b13SourceSha256 = (readFile) =>
  evidenceSourceSha256(OPTIONS, readFile);

export const assertB13EvidenceSources = (evidence, readFile) =>
  assertEvidenceSources(
    evidence,
    OPTIONS,
    'B13 の証拠と現行ソースが不一致です。ビルド後に B13 実行器で証拠を再生成してください。',
    readFile,
  );
