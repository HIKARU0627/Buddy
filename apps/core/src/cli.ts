#!/usr/bin/env node
// buddy-core start | status | stop（ADR 0012）、first-device（ADR 0021）、device list | revoke（ADR 0021 の追記）、
// budget calendar status | confirm（予算月の確かめ直し、ADR 0037）、clock status | recheck（時計の最終確認時刻の
// 採り直し、ADR 0058）。
// start はフォアグラウンドで動き、SIGINT / SIGTERM（Windows では SIGINT・SIGBREAK と制御チャネルの stop）
// で「新しい要求の受付停止 → 終了処理 → ソケット・ロックの解放 → 終了」を行う。
// 標準出力には機械向けの JSON を 1 行ずつ、標準エラーには人向けの記録を書く。

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  createBackupKeyStore,
  createMockBackupKeyStore,
  createMockOAuthTokenStore,
  createMockTlsKeyStore,
  createNodeCommandRunner,
  createOAuthTokenStore,
  createTailscaleStatusSource,
  createTlsKeyStore,
  tailscaleCommandsFor,
} from '@buddy/platform';
import type {
  BackupKeyStore,
  OAuthTokenStore,
  TlsKeyStore,
} from '@buddy/platform';
import { DEFAULT_HTTPS_PORT } from './api-server.js';
import { runAutostart, runAutostartLaunch } from './autostart.js';
import {
  checkHttpsListenConfig,
  loadHttpsConfig,
  saveHttpsConfig,
} from './https-config.js';
import { fingerprintLines } from './tls-certificate.js';
import type { AutostartAction } from './autostart.js';
import { join, resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { createApiContract } from './api-contract.js';
import { runBackupSetup } from './backup-setup.js';
import { callControl } from './control-channel.js';
import { runRestoreCheck } from './restore-check.js';
import { runRestoreLedgerRepair } from './restore-repair.js';
import { runRestoreRun } from './restore-run.js';
import { readRecoveryKeyFromTty, stderrPrompt } from './restore-tty.js';
import { CoreStartError, startCore } from './core.js';
import {
  householdOptionsFor,
  researchOptionsFor,
  takeStartupSecrets,
} from './cli-secrets.js';
import type { StartupSecrets } from './cli-secrets.js';
import type { CoreHandle, CoreHttpsOptions } from './core.js';
import { parseLockRecord } from './lock.js';
import {
  LOCK_FILE,
  controlEndpoint,
  defaultDataDir,
  legacyDataDirNotice,
} from './paths.js';
import { createCoreKeyStore, keyProtectionCheck } from './preflight.js';
import type { KeyProtectionMode } from './preflight.js';

const EXIT = {
  ok: 0,
  error: 1,
  usage: 2,
  // status / stop: 動いている Core がない。
  not_running: 3,
  // start: 排他・保存の検査により拒否（二重起動・旧担当の終了を確認できない・状態ファイル・DB）。
  refused: 4,
  // start: 起動前の検査（鍵保護）が理由を返した、またはロックの後のデータ鍵の読み直し・照合で拒否した。
  preflight_failed: 5,
  // autostart: この OS では対応しない、または登録・解除に失敗した。
  autostart_failed: 6,
  // first-device: Core が拒否した（有効な端末がある・HTTPS がない・申請がないなど）。
  first_device_refused: 7,
  // device: Core が拒否した（端末がない・DB に書けないなど）。
  device_refused: 8,
  // budget: Core が拒否した（本人が見た値が今の状態と違う・確かめ直すものがないなど）。
  budget_refused: 9,
  // backup: Core が拒否した（置き場所・鍵・設定の不備など）。
  backup_refused: 11,
  // clock: Core が拒否した（本人が見た値が今の状態と違う・採り直すものがないなど）。
  clock_refused: 10,
  // restore: 復元を続けられない（鍵の入力・置き場所・台帳の確認・期限切れの削除）。
  restore_refused: 12,
} as const;

// 鍵保護・データ鍵の照合による拒否（終了コード 5）。それ以外の起動の拒否は 4。
const KEY_REFUSALS: ReadonlySet<string> = new Set([
  'preflight_failed',
  'data_key_unavailable',
  'data_key_mismatch',
  // TLS の秘密鍵を鍵保護から取得できない（HTTPS を開かない）。
  'tls_unavailable',
]);

const USAGE = `使い方: buddy-core <start|status|stop> [--data-dir <path>]
  start  フォアグラウンドで起動する
         （既定では実行中の OS の鍵保護を確かめ、使えなければ起動しない）
         --mock-key-protection              模擬の鍵保護で起動する（試験・模擬起動）
         --mock-key-protection-unavailable  模擬の鍵保護が使えない状態を再現する
         --https-host <ip>                  HTTPS を待ち受ける IP アドレス（製品は Tailscale のアドレス）。
                                            省略すれば HTTPS を開かない
         --https-port <port>                HTTPS のポート（既定 ${DEFAULT_HTTPS_PORT}。0 は OS が選ぶ）
         --save                             --https-host・--https-port をデータディレクトリの https.json に
                                            保存してから起動する（Tailscale のアドレスだけ。次からは省略できる）。
                                            --https-host がなければ https.json を読む（自動起動の Core も同じ）
  status 状態を JSON で表示する（動いていなければ終了コード 3）
  stop   停止を要求し、解放まで待つ
  autostart <enable|disable|status>
         ログイン後の自動起動（macOS の LaunchAgent、Windows のログオン時のタスク）。enable は次のログインから
         有効で、すぐには起動しない。enable --https-host <ip> [--https-port <port>] で HTTPS の待ち受けを
         https.json に保存する（自動起動の Core はこれを読んで HTTPS を開く）
  autostart launch
         Windows のタスクが呼ぶ起動役。start を窓のない別のプロセスとして起動し、ログをデータディレクトリの
         logs/ に書かせてすぐ終わる（Windows だけ）
  first-device start
         登録済みの端末が 0 台のときだけ、最初の端末のペアリングを始める（動いている Core に頼む）。
         ワンタイムコード（有効 5 分）と証明書の指紋を表示する。端末で指紋を確かめてからコードを入力する
  first-device approve --pairing-id <id>
         start で始めたペアリングの、同じマシンからの申請を承認する（登録済みの端末があれば拒否）
  device list
         登録した端末の一覧（端末 ID・名前・中枢と同じマシンか・登録日時・最終接続・失効の時刻）を表示する。
         トークン・その hash・証明書の指紋は表示しない（中枢の画面が使えないときの保守の手段）
  device revoke --device-id <id>
         端末を失効する（接続範囲を無効にし、開いている接続を閉じる）。有効な端末が 0 台になれば
         first-device からやり直せる。承認はできない
  backup setup
         バックアップの復旧キーを作り、3 つの鍵（本体・DB の暗号文・台帳の HMAC）を包む。復旧キーは画面に 1 度だけ表示する
         （Core には渡さない）。動いている Core が要る。設定をやり直すと復旧キーは新しくなる（古いバックアップは古い復旧キー）
  backup run
         今すぐバックアップを取り、古いバックアップを掃除する（期限・世代の数・忘却の置き換え）。置き場所は
         backup-config.json（データディレクトリ）に書く
  backup status
         設定・置き場所の検査・鍵・最後の成功を表示する（置き場所のパス・鍵は表示しない）
  restore check --backup <path>
         復元できるかを確かめる（段階 1〜2）。封筒・鍵・本体を確かめ、中枢の台帳と照合し、作業用の DB に期限切れの
         削除を当てる。復旧キーは端末の標準入力からのみ読み、画面には出さない。記憶と会話はまだ戻さない。Core は
         止めておく（動いていると拒否する）
  restore run --backup <path>
         復元する（段階 1〜6）。check と同じ確認の後、忘却の適用・DB の検証・作り直し・鍵の導入・承認の失効（J3）・
         store_generation の更新を行い、DB を差し替える。復旧キーは端末の標準入力からのみ読む。Core は止めておく
  restore repair-ledger
         壊れた・DB より進んだ忘却台帳のファイル（forget-ledger.json）を、DB の台帳から作り直す。中枢・複製・
         バックアップの封筒で DB が最新であることを確かめ、ファイルを退避してから作り直す。DB が古いときは
         復元（restore check）に進ませる。Core は止めておく
  budget calendar status
         予算月の状態（今の月・始まり・記録の始まりと tz データで求め直した始まり・時計の戻りの下限・受付を
         止めている理由）を表示する。金額は表示しない
  budget calendar confirm --reason <clock_regressed|calendar_mismatch> --month <YYYY-MM> --month-start <UTC>
                          --revision <confirmation_revision> --observed-at <checked_at>
         status で見た値を確かめ、予算月の保留を解く（本人の承認）。calendar_mismatch は記録の始まりと tz データの
         食い違いで、--month-start に求め直した始まりを渡す。clock_regressed は時計の戻りで、--month-start に今の
         月の始まりを渡す（予算月は戻さず、status で見た時計を下限にして今の月のまま受け付ける）。--revision と
         --observed-at は status の confirmation_revision と checked_at。値が今の状態と違えば・古ければ拒否
  clock status
         時計の最終確認時刻の状態（ファイルの有無・最終確認時刻・時計が戻っているか・版・過去の採り直し）を表示する。
         ファイルが無い・読めない・時計が最終確認時刻より前のとき、検索・クラウド送信・自動利用は止まる
  clock recheck --clock-revision <revision> --observed-last-checked-at <UTC|none> --observed-now <UTC>
         status で見た値を確かめ、最終確認時刻を今の時計に置き直す（中枢の機器の前での本人の承認。記録が残る）。
         --clock-revision・--observed-last-checked-at・--observed-now は status の revision・last_checked_at
         （ファイルが無いときは none）・now。値が今の状態と違えば・now が古ければ拒否。時計を進めすぎた後に
         正しい時刻へ戻した場合と、ファイルが無い・読めない場合に使う`;

const out = (value: object) =>
  process.stdout.write(`${JSON.stringify(value)}\n`);
const log = (message: string) =>
  process.stderr.write(`buddy-core: ${message}\n`);

async function main(argv: readonly string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        'data-dir': { type: 'string' },
        'mock-key-protection': { type: 'boolean' },
        'mock-key-protection-unavailable': { type: 'boolean' },
        'https-host': { type: 'string' },
        'https-port': { type: 'string' },
        save: { type: 'boolean' },
        'pairing-id': { type: 'string' },
        'device-id': { type: 'string' },
        reason: { type: 'string' },
        month: { type: 'string' },
        'month-start': { type: 'string' },
        revision: { type: 'string' },
        'observed-at': { type: 'string' },
        'clock-revision': { type: 'string' },
        'observed-last-checked-at': { type: 'string' },
        'observed-now': { type: 'string' },
        backup: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    log((error as Error).message);
    process.stderr.write(`${USAGE}\n`);
    return EXIT.usage;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    process.stdout.write(`${USAGE}\n`);
    return EXIT.ok;
  }
  const command = positionals[0];
  const action = positionals[1];
  const autostartCommand =
    command === 'autostart' &&
    positionals.length === 2 &&
    ['enable', 'disable', 'status', 'launch'].includes(action ?? '');
  const firstDeviceCommand =
    command === 'first-device' &&
    positionals.length === 2 &&
    ['start', 'approve'].includes(action ?? '');
  const deviceCommand =
    command === 'device' &&
    positionals.length === 2 &&
    ['list', 'revoke'].includes(action ?? '');
  const budgetCommand =
    command === 'budget' &&
    positionals.length === 3 &&
    action === 'calendar' &&
    ['status', 'confirm'].includes(positionals[2] ?? '');
  const backupCommand =
    command === 'backup' &&
    positionals.length === 2 &&
    ['setup', 'run', 'status'].includes(action ?? '');
  const restoreCommand =
    command === 'restore' &&
    positionals.length === 2 &&
    (action === 'check' || action === 'run' || action === 'repair-ledger');
  const restoreBackupCommand = restoreCommand && action !== 'repair-ledger';
  const clockCommand =
    command === 'clock' &&
    positionals.length === 2 &&
    ['status', 'recheck'].includes(action ?? '');
  if (
    !autostartCommand &&
    !firstDeviceCommand &&
    !deviceCommand &&
    !budgetCommand &&
    !backupCommand &&
    !restoreCommand &&
    !clockCommand &&
    (positionals.length !== 1 ||
      !['start', 'status', 'stop'].includes(command ?? ''))
  ) {
    process.stderr.write(`${USAGE}\n`);
    return EXIT.usage;
  }
  if (
    command !== 'start' &&
    (values['mock-key-protection'] || values['mock-key-protection-unavailable'])
  ) {
    log('鍵保護の指定は start だけで使えます。');
    return EXIT.usage;
  }
  if (
    command !== 'start' &&
    !(autostartCommand && action === 'enable') &&
    (values['https-host'] !== undefined || values['https-port'] !== undefined)
  ) {
    log('HTTPS の指定は start と autostart enable だけで使えます。');
    return EXIT.usage;
  }
  if (
    values.save === true &&
    (command !== 'start' || values['https-host'] === undefined)
  ) {
    log('--save は start で --https-host と一緒に使います。');
    return EXIT.usage;
  }
  if (
    (values['pairing-id'] !== undefined) !==
    (firstDeviceCommand && action === 'approve')
  ) {
    log(
      '--pairing-id は first-device approve で必ず指定し、他では使えません。',
    );
    return EXIT.usage;
  }
  if (
    (values['device-id'] !== undefined) !==
    (deviceCommand && action === 'revoke')
  ) {
    log('--device-id は device revoke で必ず指定し、他では使えません。');
    return EXIT.usage;
  }
  if ((values.backup !== undefined) !== restoreBackupCommand) {
    log(
      '--backup は restore check・restore run で必ず指定し、他では使えません。',
    );
    return EXIT.usage;
  }
  const confirmCommand = budgetCommand && positionals[2] === 'confirm';
  const confirmValues = [
    values.reason,
    values.month,
    values['month-start'],
    values.revision,
    values['observed-at'],
  ];
  if (
    confirmCommand
      ? confirmValues.some((item) => item === undefined)
      : confirmValues.some((item) => item !== undefined)
  ) {
    log(
      '--reason・--month・--month-start・--revision・--observed-at は budget calendar confirm で必ず指定し、他では使えません。',
    );
    return EXIT.usage;
  }
  const recheckCommand = clockCommand && action === 'recheck';
  const recheckValues = [
    values['clock-revision'],
    values['observed-last-checked-at'],
    values['observed-now'],
  ];
  if (
    recheckCommand
      ? recheckValues.some((item) => item === undefined)
      : recheckValues.some((item) => item !== undefined)
  ) {
    log(
      '--clock-revision・--observed-last-checked-at・--observed-now は clock recheck で必ず指定し、他では使えません。',
    );
    return EXIT.usage;
  }
  let httpsPort = DEFAULT_HTTPS_PORT;
  if (values['https-port'] !== undefined) {
    if (values['https-host'] === undefined) {
      log('--https-port には --https-host が必要です。');
      return EXIT.usage;
    }
    if (!/^(?:0|[1-9][0-9]{0,4})$/u.test(values['https-port'])) {
      log('--https-port は 0 から 65535 までの整数です。');
      return EXIT.usage;
    }
    httpsPort = Number(values['https-port']);
    if (httpsPort > 65_535) {
      log('--https-port は 0 から 65535 までの整数です。');
      return EXIT.usage;
    }
  }
  const dataDir = resolve(
    values['data-dir'] ??
      defaultDataDir({
        platform: process.platform,
        env: process.env,
        homedir: homedir(),
      }),
  );
  if (command === 'start') {
    const mode: KeyProtectionMode = values['mock-key-protection-unavailable']
      ? 'mock_unavailable'
      : values['mock-key-protection']
        ? 'mock'
        : 'os';
    // 秘密は読んだ直後に環境から消す（以降に起動する子プロセスへ受け継がせない）。
    const secrets = takeStartupSecrets(process.env);
    // Windows の旧い既定のデータディレクトリが残っていれば一度だけ知らせる（パスの値は出さない。ADR 0202）。
    const legacy = legacyDataDirNotice({
      platform: process.platform,
      env: process.env,
      homedir: homedir(),
      dataDirGiven: values['data-dir'] !== undefined,
      exists: existsSync,
    });
    if (legacy !== null)
      log(
        `旧い既定のデータディレクトリ（%APPDATA%\\Buddy\\core）が残っています。自動では移しません（${legacy}）。そこのデータは模擬の鍵で作ったもので、本物の鍵では開けません。`,
      );
    let https: StartHttps | null = null;
    if (values['https-host'] !== undefined) {
      https = { host: values['https-host'], port: httpsPort, saved: false };
      if (values.save === true) {
        const saved = await saveHttps(dataDir, https.host, httpsPort);
        if (saved !== null) return saved;
      }
    } else {
      // コマンドラインの指定がなければ、保存した https.json を読む（自動起動の Core、ADR 0203 の U723）。
      const loaded = await loadHttpsConfig(dataDir);
      if (loaded.kind === 'invalid') {
        log(`HTTPS の設定（https.json）を使えません: ${loaded.reason}`);
        out({
          event: 'refused',
          code: 'https_config_invalid',
          reasons: [loaded.reason],
        });
        return EXIT.refused;
      }
      if (loaded.kind === 'ok') https = { ...loaded.config, saved: true };
    }
    return start(dataDir, mode, https, secrets);
  }
  if (restoreCommand)
    return restore(
      dataDir,
      values.backup as string | undefined,
      action as 'check' | 'run' | 'repair-ledger',
    );
  if (backupCommand)
    return backup(dataDir, action as 'setup' | 'run' | 'status');
  if (autostartCommand) {
    if (action === 'enable' && values['https-host'] !== undefined) {
      const saved = await saveHttps(dataDir, values['https-host'], httpsPort);
      if (saved !== null) return saved;
    }
    return autostart(action as AutostartAction | 'launch', dataDir);
  }
  if (firstDeviceCommand)
    return firstDevice(dataDir, values['pairing-id'] ?? null);
  if (deviceCommand) return device(dataDir, values['device-id'] ?? null);
  if (clockCommand)
    return clockState(
      dataDir,
      recheckCommand
        ? {
            revision: values['clock-revision'] as string,
            observed_last_checked_at:
              values['observed-last-checked-at'] === 'none'
                ? null
                : (values['observed-last-checked-at'] as string),
            observed_now: values['observed-now'] as string,
          }
        : null,
    );
  if (budgetCommand)
    return budgetCalendar(
      dataDir,
      confirmCommand
        ? {
            reason: values.reason as string,
            month: values.month as string,
            month_start: values['month-start'] as string,
            revision: values.revision as string,
            observed_at: values['observed-at'] as string,
          }
        : null,
    );
  return command === 'status' ? status(dataDir) : stop(dataDir);
}

// 起動の HTTPS の指定。saved は https.json から読んだか（自動起動の Core。アドレスを標準出力に出さず、
// アドレスがまだないときは待ち受けをやり直す）。
interface StartHttps {
  readonly host: string;
  readonly port: number;
  readonly saved: boolean;
}

// 保存した https.json の Core が、アドレスを待つときにやり直す間隔（ADR 0203 の U723）。
const HTTPS_LISTEN_RETRY_MS = 15_000;

// HTTPS の待ち受けを https.json に保存する。保存できなければ終了コードを返す（できれば null）。
async function saveHttps(
  dataDir: string,
  host: string,
  port: number,
): Promise<number | null> {
  const checked = checkHttpsListenConfig(host, port);
  if (!checked.ok) {
    log(
      `保存できる HTTPS の待ち受けは Tailscale のアドレス（100.64.0.0/10・fd7a:115c:a1e0::/48）と 1〜65535 のポートだけです: ${checked.reason}`,
    );
    return EXIT.usage;
  }
  try {
    await saveHttpsConfig(dataDir, checked.config);
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    log(
      `https.json を書けませんでした: ${typeof code === 'string' ? code : 'unknown'}`,
    );
    return EXIT.error;
  }
  out({ event: 'https_config_saved', port: checked.config.port });
  return null;
}

async function autostart(
  action: AutostartAction | 'launch',
  dataDir: string,
): Promise<number> {
  const outcome =
    action === 'launch'
      ? await runAutostartLaunch(dataDir, {
          nodePlatform: process.platform,
          nodePath: process.execPath,
          coreCliPath: fileURLToPath(import.meta.url),
        })
      : await runAutostart(action, dataDir, {
          nodePlatform: process.platform,
          // PowerShell の起動は遅いことがあるので、自動起動の設定のコマンドは 30 秒まで待つ（ADR 0203）。
          runner: createNodeCommandRunner({ timeoutMs: 30_000 }),
          homeDir: homedir(),
          uid: process.getuid?.(),
          systemRoot: process.env['SystemRoot'],
          // シンボリックリンク（Homebrew など）を辿った実体のパスを登録する。node を入れ替えたら enable をやり直す。
          nodePath: realpathSync(process.execPath),
          coreCliPath: fileURLToPath(import.meta.url),
          coreState: async () => {
            const endpoint = await endpointFor(dataDir);
            const result = endpoint
              ? await callControl(endpoint, 'status', 2000)
              : { kind: 'absent' as const };
            return result.kind === 'response' && result.body['ok'] === true
              ? 'running'
              : 'not_running';
          },
        });
  out(outcome.output);
  return outcome.ok ? EXIT.ok : EXIT.autostart_failed;
}

// 起動の種類に合う TLS の秘密鍵の KeyStore。模擬は実機の保護領域に触れない（メモリ上で、起動ごとに作り直す）。
function createCoreTlsKeyStore(mode: KeyProtectionMode): TlsKeyStore {
  if (mode === 'mock') return createMockTlsKeyStore();
  if (mode === 'mock_unavailable')
    return createMockTlsKeyStore({ available: false });
  return createTlsKeyStore(process.platform);
}

// 起動の種類に合う OAuth トークンの KeyStore（B03-04、ADR 0144）。模擬はメモリ上だけ。
function createCoreOAuthTokenStore(mode: KeyProtectionMode): OAuthTokenStore {
  if (mode === 'mock') return createMockOAuthTokenStore();
  if (mode === 'mock_unavailable')
    return createMockOAuthTokenStore({ available: false });
  return createOAuthTokenStore(process.platform);
}

// OAuth のクライアント設定は環境変数から読む（クライアント ID は秘密ではない）。
// Google はデスクトップ型でもトークンエンドポイントがシークレットを要求するため、
// BUDDY_GOOGLE_OAUTH_CLIENT_SECRET があれば渡す（ADR 0144 追補）。シークレットは環境変数からだけ受け取り、
// DB・KeyStore・ファイル・ログには出さず、読んだ直後に process.env から消す（takeStartupSecrets。子プロセスへ
// 受け継がせない）。Microsoft は公開クライアントなのでシークレットを使わない。
// 設定が無いプロバイダは認可を開始できない（接続の作成は閉じたまま、ADR 0144）。
function oauthProvidersFromEnv(
  env: NodeJS.ProcessEnv,
  googleClientSecret: string | null,
) {
  const providers: {
    google?: { clientId: string; clientSecret?: string };
    microsoft?: { clientId: string; tenant?: string };
  } = {};
  const googleClientId = env['BUDDY_GOOGLE_OAUTH_CLIENT_ID'];
  if (googleClientId !== undefined && googleClientId !== '')
    providers.google = {
      clientId: googleClientId,
      ...(googleClientSecret === null
        ? {}
        : { clientSecret: googleClientSecret }),
    };
  const microsoftClientId = env['BUDDY_MICROSOFT_OAUTH_CLIENT_ID'];
  if (microsoftClientId !== undefined && microsoftClientId !== '')
    providers.microsoft = {
      clientId: microsoftClientId,
      ...(env['BUDDY_MICROSOFT_OAUTH_TENANT'] === undefined ||
      env['BUDDY_MICROSOFT_OAUTH_TENANT'] === ''
        ? {}
        : { tenant: env['BUDDY_MICROSOFT_OAUTH_TENANT'] }),
    };
  return providers;
}

async function start(
  dataDir: string,
  mode: KeyProtectionMode,
  https: StartHttps | null,
  secrets: StartupSecrets,
): Promise<number> {
  let handle: CoreHandle | null = null;
  let stopReason: string | null = null;
  let signals = 0;
  const onSignal = (signal: NodeJS.Signals) => {
    signals += 1;
    if (signals > 1) {
      log(`${signal} を再度受け取りました。終了処理を待たずに終了します。`);
      process.exit(EXIT.error);
    }
    stopReason = signal;
    void handle?.stop(signal);
  };
  const signalNames: NodeJS.Signals[] =
    process.platform === 'win32'
      ? ['SIGINT', 'SIGBREAK']
      : ['SIGINT', 'SIGTERM'];
  for (const name of signalNames) process.on(name, onSignal);
  try {
    if (mode !== 'os')
      log(
        '模擬の鍵保護で起動します（試験・模擬起動。模擬の鍵は公開の値で、DB は保護されません）。',
      );
    // 起動前の検査とロックの後の読み直しに同じ KeyStore を使う（ADR 0019）。
    const keyStore = createCoreKeyStore(mode);
    // バックアップの鍵。模擬の起動の鍵はメモリ上だけで、別のプロセスの backup setup とは共有しない。
    const backupKeys: BackupKeyStore =
      mode === 'os'
        ? createBackupKeyStore(process.platform)
        : createMockBackupKeyStore();
    const httpsOptions: CoreHttpsOptions | undefined =
      https === null
        ? undefined
        : {
            host: https.host,
            port: https.port,
            // 保存した設定の Core（自動起動）は、ログインの直後で Tailscale のアドレスがまだなくても起動し、
            // 待ち受けをやり直す（U723）。コマンドラインの指定は従来どおり、待ち受けられなければ起動を拒否する。
            ...(https.saved ? { listenRetryMs: HTTPS_LISTEN_RETRY_MS } : {}),
            tlsKeyStore: createCoreTlsKeyStore(mode),
            // 自宅判定の Tailscale の状態（ADR 0022）。模擬の起動では実機の tailscale を呼ばない
            // （取得できない扱いで、中枢と同じマシンのクライアントだけが通る）。
            ...(mode === 'os'
              ? {
                  tailscale: createTailscaleStatusSource({
                    runner: createNodeCommandRunner(),
                    // Windows は Program Files と PATH の各ディレクトリの tailscale.exe（ADR 0203）。
                    commands: tailscaleCommandsFor(
                      process.platform,
                      process.env,
                    ),
                  }),
                }
              : {}),
            // レシートの写真の読み取りの鍵（ADR 0178）。起動の環境変数 BUDDY_GEMINI_API_KEY からだけ受け取り（読んだ直後に
            // process.env から消す）、DB・KeyStore・ファイル・ログには出さない。模擬の起動では外部のモデルへ送らない
            // （鍵を渡さない）。鍵がなければ読み取りは unavailable のまま。
            ...householdOptionsFor(mode, secrets.receiptApiKey),
          };
    try {
      handle = await startCore({
        dataDir,
        preflight: [keyProtectionCheck(mode, { keyStore })],
        keyStore,
        log,
        backup: { keyStore: backupKeys, scheduler: {} },
        // 接続の作成・OAuth（B03-04、ADR 0144）。トークンの KeyStore と、環境変数のクライアント設定を渡す。
        // クライアント設定が無いプロバイダは認可を開始できない。
        oauth: {
          tokenStore: createCoreOAuthTokenStore(mode),
          providers: oauthProvidersFromEnv(
            process.env,
            secrets.googleClientSecret,
          ),
        },
        // 同期の周期起動（B08-06）。対象とトークンの出所は OAuth サービス（B03-04）が既定で用意するので、
        // 接続があれば起動時の回復に続いて実スキャンが走る。
        sync: { scheduler: {} },
        // 公開 Web 調査（ADR 0214）。検索の鍵 BUDDY_BRAVE_SEARCH_API_KEY と要約の鍵 BUDDY_GEMINI_API_KEY を起動の環境変数
        // からだけ受け取り（読んだ直後に process.env から消す）、DB・KeyStore・ファイル・ログには出さない。模擬の起動では
        // 渡さない。鍵と確認済みの単価の版がそろわなければ、調査は従来どおり「未対応」のまま。
        ...researchOptionsFor(mode, secrets),
        ...(httpsOptions === undefined ? {} : { https: httpsOptions }),
      });
    } catch (error) {
      if (!(error instanceof CoreStartError)) throw error;
      log(`起動を拒否しました: ${error.reasons.join(', ')}`);
      out({ event: 'refused', code: error.code, reasons: error.reasons });
      return KEY_REFUSALS.has(error.code)
        ? EXIT.preflight_failed
        : EXIT.refused;
    }
    // DB の状態（機械向け）。操作 ID は個人情報ではない。鍵の値・照合値・パスは出さない。
    out({
      event: 'store_opened',
      schema_version: handle.schemaVersion,
      store_generation: handle.storeGeneration,
      store_generation_source: handle.storeGenerationSource,
      data_key_check: handle.dataKeyCheck,
      held_after_restart: handle.recovery.held,
      resumable_preparing: handle.recovery.resumable,
    });
    if (handle.https !== null)
      // 証明書の指紋は秘密ではない（端末が中枢の画面の表示と比べる値）。保存した設定で起動したとき（自動起動。
      // 標準出力はログのファイルに残る）は、待ち受けのアドレスを出さない（U723）。
      out({
        event: handle.https.listening ? 'https_listening' : 'https_pending',
        ...(https?.saved === true ? {} : { host: handle.https.host }),
        port: handle.https.port,
        certificate_fingerprint: handle.https.certificateFingerprint,
        certificate_creation: handle.https.certificateCreation,
      });
    out({ event: 'running', ...handle.status() });
    log('起動しました。');
    // 起動中に受け取ったシグナルは、起動完了後に停止として扱う。
    if (stopReason) void handle.stop(stopReason);
    try {
      await handle.closed;
    } catch (error) {
      log(`終了処理で失敗しました: ${(error as Error).message}`);
      out({ event: 'stopped', ok: false });
      return EXIT.error;
    }
    out({
      event: 'stopped',
      ok: true,
      core_instance_id: handle.coreInstanceId,
    });
    return EXIT.ok;
  } finally {
    for (const name of signalNames) process.off(name, onSignal);
  }
}

async function endpointFor(dataDir: string): Promise<string | null> {
  try {
    return controlEndpoint(await realpath(dataDir), process.platform);
  } catch {
    return null;
  }
}

async function status(dataDir: string): Promise<number> {
  const endpoint = await endpointFor(dataDir);
  const result = endpoint
    ? await callControl(endpoint, 'status', 2000)
    : { kind: 'absent' as const };
  if (result.kind !== 'response' || result.body['ok'] !== true) {
    out({ ok: false, state: 'not_running' });
    return EXIT.not_running;
  }
  out(result.body);
  return EXIT.ok;
}

// 最初の端末のペアリング（ADR 0021）。動いている Core の制御チャネルへ頼む（DB を直接開かない）。
// 開始の応答のワンタイムコードは、本人が端末に入力するために標準出力へ出す（Core のログには出さない）。
async function firstDevice(
  dataDir: string,
  pairingId: string | null,
): Promise<number> {
  const endpoint = await endpointFor(dataDir);
  const result = endpoint
    ? pairingId === null
      ? await callControl(endpoint, 'pairing_first_start', 5000)
      : await callControl(endpoint, 'pairing_first_approve', 5000, {
          pairing_id: pairingId,
        })
    : { kind: 'absent' as const };
  if (result.kind !== 'response') {
    out({ ok: false, state: 'not_running' });
    return EXIT.not_running;
  }
  out(result.body);
  if (result.body['ok'] === true) {
    const fingerprint = result.body['certificate_fingerprint'];
    if (pairingId === null && typeof fingerprint === 'string')
      log(
        [
          '中枢の証明書の指紋（SHA-256・64 桁）:',
          ...fingerprintLines(fingerprint).map((line) => `  ${line}`),
        ].join('\n'),
      );
    log(
      pairingId === null
        ? '端末の画面の指紋と 1 行ずつ見比べ、最後の 4 桁を端末に入力してから、ワンタイムコードを入力してください（有効 5 分）。'
        : '申請を承認しました。端末がトークンを受け取ると登録が終わります。',
    );
    return EXIT.ok;
  }
  if (result.body['error'] === 'unavailable') return EXIT.not_running;
  if (result.body['error'] === 'invalid_request') return EXIT.usage;
  return EXIT.first_device_refused;
}

// 端末の一覧と失効（ADR 0021 の追記）。動いている Core の制御チャネルへ頼む（DB を直接開かない）。
// 中枢の画面が使えないときの保守の手段で、承認はできない。出力にトークン・その hash・指紋は含まれない。
async function device(
  dataDir: string,
  deviceId: string | null,
): Promise<number> {
  const endpoint = await endpointFor(dataDir);
  const result = endpoint
    ? deviceId === null
      ? await callControl(endpoint, 'device_list', 5000)
      : await callControl(endpoint, 'device_revoke', 5000, {
          device_id: deviceId,
        })
    : { kind: 'absent' as const };
  if (result.kind !== 'response') {
    out({ ok: false, state: 'not_running' });
    return EXIT.not_running;
  }
  out(result.body);
  if (result.body['ok'] === true) {
    if (deviceId !== null)
      log(
        '端末を失効しました（接続範囲を無効にし、開いている接続を閉じました）。有効な端末が 0 台なら first-device からやり直せます。',
      );
    return EXIT.ok;
  }
  if (result.body['error'] === 'unavailable') return EXIT.not_running;
  if (result.body['error'] === 'invalid_request') return EXIT.usage;
  return EXIT.device_refused;
}

// 予算月の状態と、本人による確かめ直し（ADR 0037）。動いている Core の制御チャネルへ頼む（DB を直接開かない）。
// 確かめ直しは status で見た値を本人が明示して渡す承認の操作で、値が今の状態と違えば Core が拒否する。
async function budgetCalendar(
  dataDir: string,
  confirm: {
    readonly reason: string;
    readonly month: string;
    readonly month_start: string;
    readonly revision: string;
    readonly observed_at: string;
  } | null,
): Promise<number> {
  const endpoint = await endpointFor(dataDir);
  const result = endpoint
    ? confirm === null
      ? await callControl(endpoint, 'budget_calendar_status', 5000)
      : await callControl(endpoint, 'budget_calendar_confirm', 5000, confirm)
    : { kind: 'absent' as const };
  if (result.kind !== 'response') {
    out({ ok: false, state: 'not_running' });
    return EXIT.not_running;
  }
  out(result.body);
  if (result.body['ok'] === true) {
    const calendar = result.body['budget_calendar'] as
      { readonly hold_reasons?: readonly string[] } | undefined;
    const holds = calendar?.hold_reasons ?? [];
    log(
      holds.length === 0
        ? '予算月は受付を止めていません。'
        : `予算月が有料の受付を止めています（${holds.join(', ')}）。値を確かめてから budget calendar confirm を実行してください。`,
    );
    return EXIT.ok;
  }
  if (result.body['error'] === 'unavailable') return EXIT.not_running;
  if (result.body['error'] === 'invalid_request') return EXIT.usage;
  return EXIT.budget_refused;
}

// 復元（ADR 0056）と、台帳の手での復旧（ADR 0057）。`check` は段階 1〜2、`run` は段階 1〜6 と差し替えを行う。
// 復旧キーは端末の標準入力からだけ読む（U128。repair-ledger は鍵を使わない）。Core は止めておく。
async function restore(
  dataDir: string,
  backupPath: string | undefined,
  action: 'check' | 'run' | 'repair-ledger',
): Promise<number> {
  if (action === 'repair-ledger') {
    const report = await runRestoreLedgerRepair({
      dataDir,
      contract: createApiContract(),
      now: () => new Date(),
      log,
    });
    out(report);
    if (report.outcome === 'refused') {
      log('台帳を復旧できませんでした。Core は起動しないでください。');
      return EXIT.restore_refused;
    }
    if (report.outcome === 'rebuilt')
      log('台帳の別ファイルを DB から作り直しました。');
    else log('台帳の別ファイルは DB と一致しています。');
    return EXIT.ok;
  }
  if (backupPath === undefined) return EXIT.usage;
  const input = await readRecoveryKeyFromTty(process.stdin, stderrPrompt);
  if (!input.ok) {
    log(
      `復旧キーを読めませんでした（${input.reason}）。端末から入力してください。`,
    );
    out({ ok: false, state: 'recovery_key', reason: input.reason });
    return EXIT.restore_refused;
  }
  try {
    const common = {
      dataDir,
      contract: createApiContract(),
      backupPath: resolve(backupPath),
      recoveryKey: input.key,
      dataKeys: createCoreKeyStore('os'),
      backupKeys: createBackupKeyStore(process.platform),
      now: () => new Date(),
      log,
    };
    if (action === 'run') {
      const report = await runRestoreRun(common);
      out(report.result ?? report);
      if (report.outcome !== 'restored') {
        if (report.installed)
          log(
            '中枢の DB は差し替えましたが、台帳の別ファイルを作り直せませんでした。Core を起動する前に台帳を確認してください。',
          );
        else log('復元できませんでした。中枢の DB は差し替えていません。');
        if (!report.plaintext_deleted)
          log(
            '作業用の平文の DB を消せませんでした。復旧のために残しています。',
          );
        return EXIT.restore_refused;
      }
      if (!report.plaintext_deleted)
        log('作業用の平文の DB を消せませんでした。手で削除してください。');
      log('復元しました。中枢の Core を起動してください。');
      return EXIT.ok;
    }
    const report = await runRestoreCheck(common);
    out(report);
    if (report.outcome !== 'ready') {
      log('復元を続けられません。記憶と会話は戻していません。');
      return EXIT.restore_refused;
    }
    log('復元の段階 1〜2 を通りました。');
    return EXIT.ok;
  } finally {
    input.key.fill(0);
  }
}

// バックアップの設定・実行・状態（ADR 0055）。実行と状態は動いている Core の制御チャネルへ頼む（DB を直接開かない）。
// 設定は復旧キーを CLI のプロセスで作る（Core には渡さず、画面に 1 度だけ出す）。
async function backup(
  dataDir: string,
  action: 'setup' | 'run' | 'status',
): Promise<number> {
  const endpoint = await endpointFor(dataDir);
  if (endpoint === null) {
    out({ ok: false, state: 'not_running' });
    return EXIT.not_running;
  }
  if (action === 'setup') return backupSetup(dataDir, endpoint);
  // 実行はスナップショットと暗号化に時間がかかるので長く待つ。
  const result = await callControl(
    endpoint,
    action === 'run' ? 'backup_run' : 'backup_status',
    action === 'run' ? 30 * 60_000 : 10_000,
  );
  if (result.kind !== 'response') {
    out({ ok: false, state: 'not_running' });
    return EXIT.not_running;
  }
  out(result.body);
  if (result.body['ok'] !== true) {
    if (result.body['error'] === 'unavailable') return EXIT.not_running;
    if (result.body['error'] === 'invalid_request') return EXIT.usage;
    return EXIT.backup_refused;
  }
  const detail = result.body['backup'] as
    { readonly ok?: boolean; readonly reasons?: readonly string[] } | undefined;
  if (action === 'run') {
    if (detail?.ok === true) {
      log('バックアップを取りました。');
      return EXIT.ok;
    }
    log(
      `バックアップを取れませんでした（${(detail?.reasons ?? []).join(', ')}）。`,
    );
    return EXIT.backup_refused;
  }
  return EXIT.ok;
}

type ControlBackupDetail = Readonly<Record<string, unknown>> | undefined;

// 制御チャネルの応答から backup の本体を取り出す。拒否・応答なしは理由コードだけにする。
function controlBackup(result: Awaited<ReturnType<typeof callControl>>):
  | {
      readonly ok: true;
      readonly detail: Exclude<ControlBackupDetail, undefined>;
    }
  | { readonly ok: false; readonly reasons: readonly string[] } {
  if (result.kind !== 'response')
    return { ok: false, reasons: ['not_running'] };
  const detail = result.body['backup'] as ControlBackupDetail;
  if (result.body['ok'] === true && detail !== undefined)
    return { ok: true, detail };
  return {
    ok: false,
    reasons: [
      String(result.body['reason'] ?? result.body['error'] ?? 'refused'),
    ],
  };
}

async function backupSetup(dataDir: string, endpoint: string): Promise<number> {
  const outcome = await runBackupSetup({
    dataDir,
    contract: createApiContract(),
    dataKeys: createCoreKeyStore('os'),
    backupKeys: createBackupKeyStore(process.platform),
    now: () => new Date(),
    async inspect() {
      const got = controlBackup(
        await callControl(endpoint, 'backup_setup_inspect', 10_000),
      );
      if (!got.ok) return got;
      return {
        ok: true,
        recorded_ledger_key_id: got.detail['recorded_ledger_key_id'] as
          string | null,
        forgetting_generation: got.detail['forgetting_generation'] as string,
        db_blob_key_ids: got.detail['db_blob_key_ids'] as readonly string[],
      };
    },
    async record(ledgerHmacKeyId) {
      const got = controlBackup(
        await callControl(endpoint, 'backup_setup_record', 10_000, {
          ledger_hmac_key_id: ledgerHmacKeyId,
        }),
      );
      if (!got.ok) return got;
      return {
        ok: true,
        ledger_id: got.detail['ledger_id'] as string,
        ledger_hmac_key_id: got.detail['ledger_hmac_key_id'] as string,
        forgetting_generation: got.detail['forgetting_generation'] as string,
      };
    },
    // 復旧キーは端末の画面（標準エラー）にだけ出す。標準出力の機械向けの JSON・ログ・Core には出さない。
    display(display) {
      process.stderr.write(
        [
          '',
          '復旧キー（この画面に 1 度だけ表示します。紙などに書き写し、バックアップの置き場所とは別の安全な場所に保管してください）:',
          `  ${display.recovery_code}`,
          'このキーがないと、この機器を失ったときにバックアップを開けません。再表示はできません。',
          '',
        ].join('\n'),
      );
    },
  });
  if (!outcome.ok) {
    out({ ok: false, stage: outcome.stage, reasons: outcome.reasons });
    log(
      `バックアップの設定を止めました（${outcome.stage}: ${outcome.reasons.join(', ')}）。`,
    );
    return outcome.stage === 'inspect' &&
      outcome.reasons.includes('not_running')
      ? EXIT.not_running
      : EXIT.backup_refused;
  }
  // 復旧キーそのものは出力しない。
  out({
    ok: true,
    event: 'backup_setup',
    recovery_key_id: outcome.recovery_key_id,
    ledger_id: outcome.ledger_id,
    actions: outcome.actions,
    forgetting_generation: outcome.forgetting_generation,
    shown: outcome.shown,
  });
  if (!outcome.shown) {
    log(
      '復旧キーを記録できませんでした。もう一度 backup setup を実行してください。',
    );
    return EXIT.backup_refused;
  }
  log(
    'バックアップの設定を終えました。backup-config.json に置き場所を書き、backup run で確かめてください。',
  );
  return EXIT.ok;
}

// 時計の最終確認時刻の状態と、本人による採り直し（ADR 0058 の U136）。動いている Core の制御チャネルへ頼む
// （ファイルを直接書かない）。採り直しは status で見た値を本人が明示して渡す承認の操作で、値が今の状態と違えば Core が拒否する。
async function clockState(
  dataDir: string,
  recheck: {
    readonly revision: string;
    readonly observed_last_checked_at: string | null;
    readonly observed_now: string;
  } | null,
): Promise<number> {
  const endpoint = await endpointFor(dataDir);
  const result = endpoint
    ? recheck === null
      ? await callControl(endpoint, 'clock_status', 5000)
      : await callControl(endpoint, 'clock_recheck', 5000, recheck)
    : { kind: 'absent' as const };
  if (result.kind !== 'response') {
    out({ ok: false, state: 'not_running' });
    return EXIT.not_running;
  }
  out(result.body);
  if (result.body['ok'] === true) {
    const clock = result.body['clock'] as
      { readonly needs_recheck?: boolean } | undefined;
    log(
      clock?.needs_recheck === true
        ? '時計の最終確認時刻を判定できないか、時計が最終確認時刻より前です。検索・クラウドへの送信・自動利用を止めています。値を確かめてから clock recheck を実行してください。'
        : '時計の最終確認時刻は判定できています。',
    );
    return EXIT.ok;
  }
  if (result.body['error'] === 'unavailable') return EXIT.not_running;
  if (result.body['error'] === 'invalid_request') return EXIT.usage;
  return EXIT.clock_refused;
}

async function stop(dataDir: string): Promise<number> {
  const endpoint = await endpointFor(dataDir);
  const result = endpoint
    ? await callControl(endpoint, 'stop', 2000)
    : { kind: 'absent' as const };
  if (result.kind !== 'response' || result.body['ok'] !== true) {
    out({ ok: false, state: 'not_running' });
    return EXIT.not_running;
  }
  // 停止した Core のロックが消えるまで待つ（その後に別の Core が作ったロックは待たない）。
  // 期限を過ぎたら失敗として返し、強制終了はしない。
  const instance = result.body['core_instance_id'];
  const lock = join(dataDir, LOCK_FILE);
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const text = await readFile(lock, 'utf8').catch(() => null);
    if (text === null || parseLockRecord(text)?.core_instance_id !== instance) {
      out({ ok: true, state: 'stopped', core_instance_id: instance });
      return EXIT.ok;
    }
    await delay(50);
  }
  log('停止の完了を確認できませんでした。');
  out({ ok: false, state: 'stopping', core_instance_id: instance });
  return EXIT.error;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    log(`予期しない障害: ${(error as Error).stack ?? String(error)}`);
    process.exitCode = EXIT.error;
  },
);
