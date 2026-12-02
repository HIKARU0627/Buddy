// B12 の証拠（evidence-b12-simulated.json）が、どのソースで作られたかを hash で固定する。
// 対象は、B12 の統合の実行器（tests/integration/b12*.mjs。子プロセスの入口 b12-child.mjs を含む）が実際に読み込むファイル
// （Core の起動・調査の受付器と実行器・検索・取得・要約のアダプター・予算の門・DB worker・マイグレーション・契約・手書きの
// 期待値）だけ。集め方は B04・B05・B06・B07 と共通（scripts/evidence-sources.mjs）。
import {
  assertEvidenceSources,
  evidenceSourceFiles,
  evidenceSourceSha256,
} from './evidence-sources.mjs';

const OPTIONS = { entry: /^b12.*\.mjs$/u, extraFiles: [] };

export const b12SourceFiles = (readFile) =>
  evidenceSourceFiles(OPTIONS, readFile);

export const b12SourceSha256 = (readFile) =>
  evidenceSourceSha256(OPTIONS, readFile);

export const assertB12EvidenceSources = (evidence, readFile) =>
  assertEvidenceSources(
    evidence,
    OPTIONS,
    'B12 の証拠と現行ソースが不一致です。ビルド後に B12 実行器で証拠を再生成してください。',
    readFile,
  );
