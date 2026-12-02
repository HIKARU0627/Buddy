// B12 の統合の子プロセス（B12-06）。Core を起動し、調査の依頼（発言）を HTTPS で 1 件送って受付の結果を 1 行の JSON で
// 標準出力へ書き、そのまま待つ。試験のプロセスが、模擬の Web の受信を見て途中で強制終了する（SIGKILL・TerminateProcess。
// 後始末の処理は動かない）。その後、試験のプロセスが同じデータディレクトリで Core を起動し直して回復を観測する。
//
// 入力は環境変数 BUDDY_B12_CHILD（JSON: dataDir・模擬の Web のポートと証明書・名前解決の表・時計の epoch・発言・要求の ID）。
// 鍵・本文は合成の値で、標準出力には受付の結果（状態・ID）だけを書く。
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createMockTlsKeyStore } from '../../packages/platform/dist/index.js';
import { startCore } from '../../apps/core/dist/core.js';
import {
  insertDevice,
  pinnedRequest,
} from '../../apps/core/dist/api-test-support.js';
import { TLS_CERTIFICATE_FILE } from '../../apps/core/dist/tls-identity.js';
import { clocks, coreOptions, webClient } from './b12-support.mjs';

const input = JSON.parse(process.env.BUDDY_B12_CHILD ?? '{}');
const write = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

try {
  const web = webClient({ port: input.port, ca: input.ca, hosts: input.hosts });
  const handle = await startCore(
    coreOptions({
      dataDir: input.dataDir,
      web,
      clock: clocks(input.epoch),
      // Core のログは標準エラーへ 1 行ずつ書く（試験のプロセスが集め、目印が出ないことを確かめる）。
      log: (message) => process.stderr.write(`${String(message)}\n`),
      https: { tlsKeyStore: createMockTlsKeyStore() },
    }),
  );
  const target = {
    host: handle.https.host,
    port: handle.https.port,
    certificatePem: await readFile(
      join(input.dataDir, TLS_CERTIFICATE_FILE),
      'utf8',
    ),
    fingerprint: handle.https.certificateFingerprint,
  };
  const device = await insertDevice(handle.store);
  const headers = {
    authorization: `Bearer ${device.token}`,
    'content-type': 'application/json',
  };
  const boot = await pinnedRequest(target, {
    method: 'GET',
    path: '/v1/bootstrap',
    headers,
  });
  const turn = await pinnedRequest(target, {
    method: 'POST',
    path: '/v1/stream/turns',
    headers,
    body: JSON.stringify({
      request_id: input.request_id,
      command_scope_id: String(boot.json?.['command_scope_id']),
      text: input.text,
      input_kind: 'text',
      expected_canvas_revision: '0',
    }),
  });
  write({
    status: turn.status,
    turn_status: turn.json?.['status'] ?? null,
    reply_text: turn.json?.['reply_text'] ?? null,
    workflow_id: turn.json?.['workflow_id'] ?? null,
  });
  // 強制終了されるまで待つ（自分では終わらない）。
  setInterval(() => undefined, 60_000);
} catch (error) {
  write({ error: String(error?.message ?? error) });
  process.exitCode = 1;
}
