// B11 の証拠（evidence-b11-simulated.json）が、どのソースで作られたかを hash で固定する。
// 対象は、B11 の統合の実行器（tests/integration/b11*.mjs）が実際に読み込むファイル（Core の起動・気づきの経路・予定の重複の
// 取り込み・根拠の取り直し・OS 通知の判定・保存期限の掃除・OAuth・同期・Google の connector・DB worker・マイグレーション・
// 契約・手書きの期待値）だけ。集め方は B04・B05・B06・B07・B12 と共通（scripts/evidence-sources.mjs）。
import {
  assertEvidenceSources,
  evidenceSourceFiles,
  evidenceSourceSha256,
} from './evidence-sources.mjs';

const OPTIONS = { entry: /^b11.*\.mjs$/u, extraFiles: [] };

export const b11SourceFiles = (readFile) =>
  evidenceSourceFiles(OPTIONS, readFile);

export const b11SourceSha256 = (readFile) =>
  evidenceSourceSha256(OPTIONS, readFile);

export const assertB11EvidenceSources = (evidence, readFile) =>
  assertEvidenceSources(
    evidence,
    OPTIONS,
    'B11 の証拠と現行ソースが不一致です。ビルド後に B11 実行器で証拠を再生成してください。',
    readFile,
  );
