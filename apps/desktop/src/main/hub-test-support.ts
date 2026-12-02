// デスクトップの main の試験で使う道具（試験専用。製品のコード・Electron の層からは読み込まない。ADR 0025）。
//
// - 中枢は同じプロセスの startCore（HTTPS は 127.0.0.1）。鍵は模擬の KeyStore で、実機のキーチェーンに触れない。
// - safeStorage の代わりに模擬の SecretProtector（試験ごとの乱数の鍵の AES-256-GCM）を注入する。
// - 端末トークン・申請用の秘密は試験の中の合成の値で、アサーションのメッセージ・出力に入れない。
// - 後始末は onCleanup（後に登録したものから先に。閉じてから削除）。待ちはどれも成立・時間切れで必ず終える。

import assert from 'node:assert/strict';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type test from 'node:test';
import { DB_FILE, startCore } from '@buddy/core';
import type {
  CoreBudgetOptions,
  CoreHandle,
  CoreTurnOptions,
} from '@buddy/core';
import { createMockKeyStore, createMockTlsKeyStore } from '@buddy/platform';
import type { MockTlsKeyStore, TailscaleStatusSource } from '@buddy/platform';
import {
  applyMigrations,
  openWriteConnection,
  sealOperationIntent,
  storagePlatform,
} from '@buddy/storage';
import type {
  CreateOperationCommand,
  DataKeyMaterial,
  DbCommand,
} from '@buddy/storage';
import type { SecretProtector } from './credential-store.js';

const cleanups = new WeakMap<object, (() => unknown)[]>();

// 試験の後始末を「後に登録したものから先に」行う（node:test の t.after は登録した順に動く。ADR 0020）。
export function onCleanup(t: test.TestContext, cleanup: () => unknown): void {
  let stack = cleanups.get(t);
  if (stack === undefined) {
    const created: (() => unknown)[] = [];
    stack = created;
    cleanups.set(t, created);
    t.after(async () => {
      for (const run of created.reverse()) {
        try {
          await run();
        } catch {
          // 後始末の失敗で他の後始末を止めない。
        }
      }
    });
  }
  stack.push(cleanup);
}

export async function tempDir(
  t: test.TestContext,
  prefix: string,
): Promise<string> {
  const base = await mkdtemp(join(tmpdir(), prefix));
  onCleanup(t, () =>
    rm(base, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    }).catch(() => undefined),
  );
  return base;
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`timeout: ${label}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// 条件が成り立つまで短い間隔で確かめる（時間切れなら名前つきの失敗）。
export async function waitUntil(
  predicate: () => boolean,
  label: string,
  ms = 10_000,
): Promise<void> {
  const deadline = Date.now() + ms;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timeout: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

// 空いているポート（中枢を同じポートで再起動するため）。
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

// 模擬の safeStorage。試験ごとの乱数の鍵の AES-256-GCM で、平文を残さない。
// 後継の非同期 API（Electron 45）と同じ形（復号は shouldReEncrypt を返す）で模擬する。
export interface MockProtector extends SecretProtector {
  // 試験だけが保存したトークンを読むための復号（製品の経路では使わない）。
  readonly reveal: (cipher: Buffer) => string;
}

export interface MockProtectorOptions {
  readonly platform?: NodeJS.Platform;
  readonly available?: boolean;
  readonly backend?: string | null;
  // Linux の非同期の暗号化で実際に使う鍵の tag（既定は鍵束由来の v11）。
  readonly asyncTag?: string | null;
  // 旧い鍵で復号できたときに shouldReEncrypt を返し、新しい鍵で書き直させる（鍵の入れ替えの模擬）。
  readonly reencryptFrom?: MockProtector;
  // 暗号化を失敗させる（移行の書き直しの失敗の模擬）。
  readonly failEncrypt?: boolean;
}

export function mockProtector(
  options: MockProtectorOptions = {},
): MockProtector {
  const key = randomBytes(32);
  const decryptWith = (decryptionKey: Buffer, cipher: Buffer) => {
    if (cipher.length < 28) throw new Error('mock_cipher_short');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      decryptionKey,
      cipher.subarray(0, 12),
    );
    decipher.setAuthTag(cipher.subarray(12, 28));
    return Buffer.concat([
      decipher.update(cipher.subarray(28)),
      decipher.final(),
    ]).toString('utf8');
  };
  const reveal = (cipher: Buffer) => decryptWith(key, cipher);
  return {
    platform: options.platform ?? 'darwin',
    isEncryptionAvailableAsync: async () => options.available ?? true,
    selectedBackend: () => options.backend ?? null,
    asyncKeyTag: async () => {
      if ((options.platform ?? 'darwin') !== 'linux') return null;
      return options.asyncTag === undefined ? 'v11' : options.asyncTag;
    },
    async encryptStringAsync(plain) {
      if (options.failEncrypt === true) throw new Error('mock_encrypt_failed');
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      const body = Buffer.concat([
        cipher.update(plain, 'utf8'),
        cipher.final(),
      ]);
      return Buffer.concat([nonce, cipher.getAuthTag(), body]);
    },
    async decryptStringAsync(cipher) {
      try {
        return { text: reveal(cipher), shouldReEncrypt: false };
      } catch {
        const previous = options.reencryptFrom;
        if (previous === undefined) throw new Error('mock_decrypt_failed');
        return { text: previous.reveal(cipher), shouldReEncrypt: true };
      }
    },
    reveal,
  };
}

// --- 中枢 ---

const DATA_KEY = Buffer.alloc(32, 0x5d);
export const DATA_KEY_MATERIAL: DataKeyMaterial = {
  keyId: 'data-key-v1',
  key: DATA_KEY,
};

export interface TestHub {
  readonly handle: CoreHandle;
  readonly dataDir: string;
  readonly tlsKeyStore: MockTlsKeyStore;
  readonly port: number;
}

// 全マイグレーションだけを適用した DB の雛形（プロセスで 1 つ）。Core の試験の道具（apps/core の
// seedMigratedCoreDatabase、ADR 0219）と同じ扱いで、別のワークスペースの src を読み込まないためにここに置く。
// 新しいファイルへの全マイグレーションは 1 回で同期（fsync）を 30 回あまり行い、同期の遅い Windows の CI では
// 起動ごとに 1 秒ほどになる（Issue #348、ADR 0206）。Core の起動は写した DB にも、マイグレーションの照合・健全性・
// 鍵の照合値・store_generation の結び付けをすべて行う（雛形には世代・照合値・行が無いので、新しい DB と同じ扱い）。
let migrationsOnlyTemplate: string | null = null;

// データディレクトリに DB がまだ無ければ雛形を写す。DB の名前で始まるファイル（DB・-wal・-shm・復元で退避した旧 DB）や
// 復元の差し替えの記録（Core の restore-install.json）があれば写さない（起動し直し・復元は Core に今までどおり扱わせる）。
function seedHubDatabase(dataDir: string): void {
  const names = existsSync(dataDir) ? readdirSync(dataDir) : [];
  if (
    names.some(
      (name) => name.startsWith(DB_FILE) || name === 'restore-install.json',
    )
  )
    return;
  if (migrationsOnlyTemplate === null) {
    const dir = mkdtempSync(join(tmpdir(), 'buddy-hub-migrations-'));
    process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
    const template = join(dir, DB_FILE);
    const db = openWriteConnection(template, { platform: storagePlatform() });
    try {
      applyMigrations(db);
      // WAL に残った分を本体へ書き戻す（本体のファイルだけを写すため）。
      const [checkpoint] = db.pragma('wal_checkpoint(TRUNCATE)') as {
        busy: number;
      }[];
      if (checkpoint?.busy !== 0)
        throw new Error(
          '試験の DB の雛形の WAL を本体へ書き戻せませんでした。',
        );
    } finally {
      db.close();
    }
    migrationsOnlyTemplate = template;
  }
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  copyFileSync(
    migrationsOnlyTemplate,
    join(dataDir, DB_FILE),
    constants.COPYFILE_EXCL,
  );
}

// 中枢を起動する。ロック状態・自宅判定は注入せず、Core の既定（Buddy-Lock-State の申告・同じマシンの免除）を使う。
export async function startHub(
  t: test.TestContext,
  options: {
    readonly dataDir: string;
    readonly port: number;
    readonly tlsKeyStore?: MockTlsKeyStore;
    // 接続元が中枢と同じマシンか（試験で切り替える。既定は Core の判定）。
    readonly sameMachine?: () => boolean;
    // 自宅判定を満たす環境を注入する（中枢と同じマシンでない端末を試すとき）。
    readonly homeNetwork?: boolean;
    // 中枢の Tailscale の状態（模擬。自宅判定を Core の実装のまま試すとき。B03-08）。
    readonly tailscale?: TailscaleStatusSource;
    // 発言の解釈・対象の解決・書込み（模擬 provider の差し込み口。B04-07 の下書きの保存、UI-03 の流れへの発言の統合の試験）。
    readonly turns?: CoreTurnOptions;
    // 中枢の時計（今日の日付を決める。省略すると実時間）。
    readonly now?: () => Date;
    // 予算の門（B07-05。設定ファイルはデータディレクトリに置き、予算月の時計を試験で動かす）。
    readonly budget?: CoreBudgetOptions;
    // heartbeat 自体を試す場合だけ短縮する。通常の統合は製品の既定を使う（Issue #108）。
    readonly pingIntervalMs?: number;
  },
): Promise<TestHub> {
  const tlsKeyStore = options.tlsKeyStore ?? createMockTlsKeyStore();
  seedHubDatabase(options.dataDir);
  const handle = await startCore({
    dataDir: options.dataDir,
    keyStore: createMockKeyStore({ stored: DATA_KEY.toString('base64') }),
    shutdownGraceMs: 200,
    probeTimeoutMs: 300,
    https: {
      host: '127.0.0.1',
      port: options.port,
      tlsKeyStore,
      ...(options.pingIntervalMs === undefined
        ? {}
        : { eventStream: { pingIntervalMs: options.pingIntervalMs } }),
      ...(options.sameMachine === undefined
        ? {}
        : { sameMachine: options.sameMachine }),
      ...(options.homeNetwork === true
        ? { environment: { homeNetwork: () => true } }
        : {}),
      ...(options.tailscale === undefined
        ? {}
        : { tailscale: options.tailscale }),
      ...(options.turns === undefined ? {} : { turns: options.turns }),
    },
    events: { pollIntervalMs: 100 },
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.budget === undefined ? {} : { budget: options.budget }),
  });
  onCleanup(t, () => handle.stop('test').catch(() => undefined));
  assert(handle.https !== null);
  return { handle, dataDir: options.dataDir, tlsKeyStore, port: options.port };
}

// --- 操作の命令（H01 の合成の確定 intent を封じたもの） ---

// 契約の合成の fixture は @buddy/contracts の公開出口から読む（別のワークスペースを相対パスで読まない）。
const h01 = JSON.parse(
  await readFile(
    new URL(import.meta.resolve('@buddy/contracts/fixtures/h01.json')),
    'utf8',
  ),
) as { intent: Record<string, unknown> };

const commandBase = (operationId: string, expected: string) => ({
  command_id: randomUUID(),
  operation_id: operationId,
  expected_state_revision: expected,
  request_revision: null,
  permission_revision: '0',
  forgetting_generation: '0',
  connection_id: null,
  request: null,
});

export function createCommand(
  operationId: string,
  options: { readonly auto?: boolean } = {},
): CreateOperationCommand {
  const sealed = sealOperationIntent(
    DATA_KEY_MATERIAL,
    { operationId, contentVersion: 1 },
    { ...h01.intent, operation_id: operationId },
  );
  assert(sealed.ok);
  return {
    ...commandBase(operationId, '0'),
    kind: 'operation.create',
    workflow_id: null,
    operation_kind: 'mail.labels.change',
    effect_route: 'local_command',
    content_hash: sealed.content_hash,
    intent: sealed.intent,
    auto_approval:
      options.auto === true
        ? {
            approval_id: randomUUID(),
            policy_version: '3',
            current_policy_version: '3',
            safety_target_key: `target:${operationId}`,
          }
        : null,
  };
}

export function prepareCommand(
  operationId: string,
  expected: string,
): DbCommand & { readonly attempt_id: string } {
  return {
    ...commandBase(operationId, expected),
    kind: 'operation.prepare',
    attempt_id: randomUUID(),
  };
}

export const dispatchCommand = (
  operationId: string,
  expected: string,
  attemptId: string,
): DbCommand => ({
  ...commandBase(operationId, expected),
  kind: 'operation.dispatch_intent',
  attempt_id: attemptId,
  reservation_id: null,
});

export async function submitDurable(
  hub: TestHub,
  command: DbCommand,
): Promise<void> {
  const outcome = await withTimeout(
    hub.handle.store.submit(command).result,
    10_000,
    `submit ${command.kind}`,
  );
  assert.equal(outcome.outcome, 'durable', JSON.stringify(outcome));
}

// 厳密な件数・遷移の検査が失敗したときの文言。中枢へ送った要求（方法とパスだけ。UUID とクエリは伏せる）と
// link: の遷移（固定のコード）だけを出し、本文・ヘッダー・トークン・生の例外は含めない。
export function describeExchange(client: {
  readonly requests: readonly string[];
  readonly logs: readonly string[];
}): string {
  const requests = client.requests.map((line) =>
    line
      .replace(/\?.*$/u, '')
      .replace(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu,
        ':id',
      ),
  );
  const links = client.logs.filter((line) => line.startsWith('link:'));
  return `requests=${JSON.stringify(requests)}; links=${JSON.stringify(links)}`;
}
