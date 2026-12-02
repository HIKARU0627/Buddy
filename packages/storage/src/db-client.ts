// Core main 側の DB worker のクライアントと送出の許可（設計 11 §9 P06、08 §3、07 §2、ADR 0018）。
//
// - 命令を DB worker へ送り、受付 ACK（received）と結果（durable・accepted・rejected・unknown）を待つ。
//   受付 ACK だけでは「保存済み」「送出」へ進まない。
// - worker の異常終了・応答なし・起動の失敗は成否不明（unknown）として扱い、以後の命令を受け付けない
//   （broken）。commit の応答を失った命令は未 commit と決めつけず、新しい worker で永続レコードを照会する。
// - 送出の許可（DispatchPermit）は、この世代の worker が送出意図の COMMIT の成功を返したときにだけ作る。
//   再到着（replayed）・失敗・成否不明・耐久設定の不一致・古い世代の応答からは作らない。
//   許可は一度だけ使える（consumeDispatchPermit）。外部送出そのものは B04 の担当。

import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { storagePlatform } from './connection.js';
import type { StoragePlatform } from './connection.js';
import { timestamp } from './db-protocol.js';
import type {
  DbQuery,
  DbQueryValue,
  DbWorkerData,
  DbWorkerFaults,
  MainToWorker,
  WorkerTimings,
  WorkerToMain,
} from './db-protocol.js';
import { StorageError } from './errors.js';
import type {
  DbCommand,
  DbCommandKind,
  SealedBlobInput,
  StoreOutcome,
} from './operation-commands.js';
import type {
  CommandReceiptRecord,
  InterruptedOperation,
  OperationRecord,
  OutboxEventRecord,
} from './operation-store.js';
import type { StoreBindingInput, StoreBindingResult } from './store-binding.js';
import { DEVICE_WRITE_OPS } from './device-store.js';
import type { EventQuery, EventQueryValues } from './event-store.js';
import type { AutoExecutionStateRecord } from './auto-execution-state.js';
import type {
  CommandScopeRecord,
  DeviceOp,
  DeviceOpResult,
  DeviceRecord,
} from './device-store.js';
import { PAIRING_WRITE_OPS } from './pairing-store.js';
import type {
  PairingOp,
  PairingOpKind,
  PairingOpResult,
  PairingOpValues,
} from './pairing-store.js';
import { HOME_NETWORK_WRITE_OPS } from './home-network-store.js';
import { CONNECTION_TARGETS_WRITE_OPS } from './connection-targets-store.js';
import type {
  ConnectionRecord,
  ConnectionTargetsOp,
  ConnectionTargetsOpResult,
  ConnectionTargetsUpdated,
} from './connection-targets-store.js';
import type {
  HomeNetworkOp,
  HomeNetworkOpResult,
  HomeRegistrationRecord,
  HomeReportRecord,
} from './home-network-store.js';
import { CONVERSATION_WRITE_OPS } from './conversation-store.js';
import type {
  ConversationOp,
  ConversationOpResult,
  OperationIntentBlob,
  SessionRecord,
  TurnRecordValue,
} from './conversation-store.js';
import { BUDGET_WRITE_OPS } from './budget-store.js';
import { VOICE_WRITE_OPS } from './voice-store.js';
import { SAFETY_WRITE_OPS } from './safety-store.js';
import { RETENTION_WRITE_OPS } from './retention-store.js';
import { MEMORY_WRITE_OPS } from './memory-store.js';
import { INTENT_SHADOW_WRITE_OPS } from './intent-shadow-store.js';
import { CANDIDATE_WRITE_OPS } from './candidate-store.js';
import { SYNC_WRITE_OPS } from './sync-store.js';
import type {
  SyncBeginValue,
  SyncBatchValue,
  SyncOp,
  SyncOpResult,
  SyncPublishValue,
  SyncPublishedItem,
  SyncScopeSnapshot,
} from './sync-store.js';
import { RESEARCH_WRITE_OPS } from './research-store.js';
import { HOUSEHOLD_WRITE_OPS } from './household-store.js';
import type {
  HouseholdEntryRecord,
  HouseholdListValue,
  HouseholdOp,
  HouseholdOpResult,
  HouseholdRecordValue,
  HouseholdRevisionValue,
  HouseholdMailPendingValue,
  HouseholdSettingsValue,
  HouseholdBudgetValue,
  HouseholdBillRecordValue,
  HouseholdBillListValue,
  HouseholdBillDeleteValue,
  HouseholdRuleValue,
} from './household-store.js';
import type {
  ResearchAcceptValue,
  ResearchJobRecord,
  ResearchOp,
  ResearchOpResult,
  ResearchPurgeValue,
  ResearchRecoverValue,
  ResearchRunnableEntry,
} from './research-store.js';
import type {
  CandidateOp,
  CandidateOpKind,
  CandidateOpResult,
  CandidateOpValues,
} from './candidate-store.js';
import type {
  IntentShadowOp,
  IntentShadowOpKind,
  IntentShadowOpResult,
  IntentShadowOpValues,
} from './intent-shadow-store.js';
import type {
  MemoryOp,
  MemoryOpKind,
  MemoryOpResult,
  MemoryOpValues,
} from './memory-store.js';
import type {
  RetentionOp,
  RetentionOpKind,
  RetentionOpResult,
  RetentionOpValues,
} from './retention-store.js';
import type {
  VoiceOp,
  VoiceOpKind,
  VoiceOpResult,
  VoiceOpValues,
} from './voice-store.js';
import type {
  SafetyOp,
  SafetyOpKind,
  SafetyOpResult,
  SafetyOpValues,
} from './safety-store.js';
import type {
  BudgetOp,
  BudgetOpKind,
  BudgetOpResult,
  BudgetOpValues,
} from './budget-store.js';

const MINT = Symbol('DispatchPermit');

// 送出意図の durable commit が成功したことを表す値。DbWorkerClient だけが作る。
export class DispatchPermit {
  readonly operation_id: string;
  readonly attempt_id: string;
  readonly content_version: string;
  readonly content_hash: string;
  readonly command_id: string;
  readonly committed_state_revision: string;
  readonly worker_generation: string;
  readonly store_generation: string;

  constructor(
    token: symbol,
    fields: {
      readonly operation_id: string;
      readonly attempt_id: string;
      readonly content_version: string;
      readonly content_hash: string;
      readonly command_id: string;
      readonly committed_state_revision: string;
      readonly worker_generation: string;
      readonly store_generation: string;
    },
  ) {
    if (token !== MINT)
      throw new StorageError(
        'dispatch_permit_forged',
        '送出の許可は DB worker のクライアントだけが作ります。',
      );
    this.operation_id = fields.operation_id;
    this.attempt_id = fields.attempt_id;
    this.content_version = fields.content_version;
    this.content_hash = fields.content_hash;
    this.command_id = fields.command_id;
    this.committed_state_revision = fields.committed_state_revision;
    this.worker_generation = fields.worker_generation;
    this.store_generation = fields.store_generation;
    Object.freeze(this);
  }
}

export type DbCommandOutcome =
  | (Extract<StoreOutcome, { outcome: 'durable' }> & {
      readonly dispatch_permit: DispatchPermit | null;
    })
  | Exclude<StoreOutcome, { outcome: 'durable' }>;

export interface DbSubmission {
  // 受付 ACK。worker が受け取れば true、受け取る前に失われれば false。保存済みの意味はない。
  readonly received: Promise<boolean>;
  readonly result: Promise<DbCommandOutcome>;
}

// 命令ごとの計測（11 §9 の transaction・commit・IPC の待ち）。
export interface DbCommandMetrics {
  readonly command_id: string;
  readonly kind: DbCommandKind;
  readonly outcome: StoreOutcome['outcome'];
  // 送ってから worker が処理を始めるまで。
  readonly queue_wait_ms: number | null;
  readonly transaction_ms: number | null;
  readonly commit_ms: number | null;
  // 送ってから結果を受け取るまで。
  readonly round_trip_ms: number;
}

export interface DbWorkerOptions {
  // DB ファイルの絶対パス。
  readonly path: string;
  readonly platform?: StoragePlatform;
  // 初回の store_generation（試験用）。既存の値は書き換えない。binding を渡したときは使わない。
  readonly storeGeneration?: string;
  // Core の起動で、命令の受付の前に DB と鍵・世代を結び付ける（ADR 0019）。
  // 健全性・鍵の照合値・store_generation のどれかが合わなければ起動に失敗する。
  readonly binding?: StoreBindingInput;
  // 応答を待つ上限。超えたら成否不明として扱う。
  readonly responseTimeoutMs?: number;
  readonly startTimeoutMs?: number;
  readonly onMetrics?: (metrics: DbCommandMetrics) => void;
  // 故障注入の試験用（製品の起動では渡さない）。
  readonly connectionSql?: string;
  readonly faults?: DbWorkerFaults;
}

export type DbWorkerState = 'running' | 'broken' | 'closed';

interface PendingCommand {
  readonly kind: 'command';
  readonly command: DbCommand;
  readonly sentAt: number;
  readonly timer: NodeJS.Timeout;
  readonly resolveReceived: (received: boolean) => void;
  readonly resolve: (outcome: DbCommandOutcome) => void;
}

interface PendingQuery {
  readonly kind: 'query';
  readonly timer: NodeJS.Timeout;
  readonly resolve: (value: DbQueryValue) => void;
  readonly reject: (error: Error) => void;
}

interface PendingDevice {
  readonly kind: 'device';
  readonly op: DeviceOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: DeviceOpResult) => void;
}

interface PendingPairing {
  readonly kind: 'pairing';
  readonly op: PairingOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: PairingOpResult) => void;
}

// ペアリング・端末の一覧の命令と照会の結果の型（ADR 0021）。
export type PairingOpOutcome<K extends PairingOpKind> =
  | { readonly ok: true; readonly value: PairingOpValues[K] }
  | Extract<PairingOpResult, { ok: false }>;

// 自宅の命令と照会（ADR 0022）。
interface PendingHome {
  readonly kind: 'home';
  readonly op: HomeNetworkOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: HomeNetworkOpResult) => void;
}

// 連携の接続の取得対象の命令と照会（B08-02、ADR 0088）。
interface PendingConnectionTargets {
  readonly kind: 'connection_targets';
  readonly op: ConnectionTargetsOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: ConnectionTargetsOpResult) => void;
}

// 会話の命令と照会（ADR 0029）。
interface PendingConversation {
  readonly kind: 'conversation';
  readonly op: ConversationOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: ConversationOpResult) => void;
}

// 予算の命令と照会（ADR 0036）。
interface PendingBudget {
  readonly kind: 'budget';
  readonly op: BudgetOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: BudgetOpResult) => void;
}

interface PendingVoice {
  readonly kind: 'voice';
  readonly op: VoiceOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: VoiceOpResult) => void;
}

// 自動実行の一覧と安全停止の解除（ADR 0152）。
interface PendingSafety {
  readonly kind: 'safety';
  readonly op: SafetyOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: SafetyOpResult) => void;
}

interface PendingRetention {
  readonly kind: 'retention';
  readonly op: RetentionOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: RetentionOpResult) => void;
}

interface PendingMemory {
  readonly kind: 'memory';
  readonly op: MemoryOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: MemoryOpResult) => void;
}

interface PendingIntentShadow {
  readonly kind: 'intent_shadow';
  readonly op: IntentShadowOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: IntentShadowOpResult) => void;
}

interface PendingCandidate {
  readonly kind: 'candidate';
  readonly op: CandidateOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: CandidateOpResult) => void;
}

interface PendingSync {
  readonly kind: 'sync';
  readonly op: SyncOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: SyncOpResult) => void;
}

interface PendingResearch {
  readonly kind: 'research';
  readonly op: ResearchOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: ResearchOpResult) => void;
}

interface PendingHousehold {
  readonly kind: 'household';
  readonly op: HouseholdOp;
  readonly timer: NodeJS.Timeout;
  readonly resolve: (result: HouseholdOpResult) => void;
}

export type SyncOpOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | Extract<SyncOpResult, { ok: false }>;

export type ResearchOpOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | Extract<ResearchOpResult, { ok: false }>;

export type HouseholdOpOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | Extract<HouseholdOpResult, { ok: false }>;

export type CandidateOpOutcome<K extends CandidateOpKind> =
  | { readonly ok: true; readonly value: CandidateOpValues[K] }
  | Extract<CandidateOpResult, { ok: false }>;

// 書けた後に受け手へ渡す候補の命令（作成と状態の遷移だけ。ADR 0196）。
export type CandidateWriteOp = Extract<
  CandidateOp,
  { kind: 'candidate.create' | 'candidate.transition' }
>;
export type CandidateWriteListener = (
  op: CandidateWriteOp,
  value: CandidateOpValues[CandidateWriteOp['kind']],
) => void;

// 安全停止を変え得る書込み（操作の命令 operation.* と停止の解除 safety.resume）が終わった後に呼ぶ受け手（ADR 0198、U315）。
// 結果（成功・拒否・不明）を問わず、命令の種類だけを渡す。受け手は安全停止の今の状態を読み直して変化を確かめる。
export type SafetyWriteListener = (kind: string) => void;

export type MemoryOpOutcome<K extends MemoryOpKind> =
  | { readonly ok: true; readonly value: MemoryOpValues[K] }
  | Extract<MemoryOpResult, { ok: false }>;

export type IntentShadowOpOutcome<K extends IntentShadowOpKind> =
  | { readonly ok: true; readonly value: IntentShadowOpValues[K] }
  | Extract<IntentShadowOpResult, { ok: false }>;

export type RetentionOpOutcome<K extends RetentionOpKind> =
  | { readonly ok: true; readonly value: RetentionOpValues[K] }
  | Extract<RetentionOpResult, { ok: false }>;

export type VoiceOpOutcome<K extends VoiceOpKind> =
  | { readonly ok: true; readonly value: VoiceOpValues[K] }
  | Extract<VoiceOpResult, { ok: false }>;

export type SafetyOpOutcome<K extends SafetyOpKind> =
  | { readonly ok: true; readonly value: SafetyOpValues[K] }
  | Extract<SafetyOpResult, { ok: false }>;

export type BudgetOpOutcome<K extends BudgetOpKind> =
  | { readonly ok: true; readonly value: BudgetOpValues[K] }
  | Extract<BudgetOpResult, { ok: false }>;

export type ConversationOpOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | Extract<ConversationOpResult, { ok: false }>;

export type ConnectionTargetsOpOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | Extract<ConnectionTargetsOpResult, { ok: false }>;

export type HomeNetworkOpOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | Extract<HomeNetworkOpResult, { ok: false }>;

// 端末・接続範囲の命令と照会の結果の型（ADR 0020）。
export type DeviceOpOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | Extract<DeviceOpResult, { ok: false }>;

const DEFAULT_RESPONSE_TIMEOUT_MS = 30_000;
const DEFAULT_START_TIMEOUT_MS = 30_000;
const WORKER_URL = new URL('./db-worker.js', import.meta.url);

export class DbWorkerClient {
  readonly workerGeneration: string;
  readonly storeGeneration: string;
  readonly schemaVersion: number;
  // binding を渡して起動したときの結果。渡していなければ null。
  readonly binding: StoreBindingResult | null;
  #worker: Worker;
  #state: DbWorkerState = 'running';
  #brokenReason: string | null = null;
  #nextId = 1;
  #pending = new Map<
    number,
    | PendingCommand
    | PendingQuery
    | PendingDevice
    | PendingPairing
    | PendingHome
    | PendingConnectionTargets
    | PendingConversation
    | PendingBudget
    | PendingVoice
    | PendingSafety
    | PendingRetention
    | PendingMemory
    | PendingIntentShadow
    | PendingCandidate
    | PendingSync
    | PendingResearch
    | PendingHousehold
  >();
  #issued = new WeakSet<DispatchPermit>();
  #consumed = new WeakSet<DispatchPermit>();
  #responseTimeoutMs: number;
  #onMetrics: ((metrics: DbCommandMetrics) => void) | undefined;
  #exited: Promise<number>;
  // 候補の作成・状態の遷移が書けた後に呼ぶ受け手（気づきの OS 通知とトレイの件数の知らせ。ADR 0196）。
  readonly #candidateWriteListeners = new Set<CandidateWriteListener>();
  // 安全停止を変え得る書込みが終わった後に呼ぶ受け手（Core の安全停止の知らせ。ADR 0198）。
  readonly #safetyWriteListeners = new Set<SafetyWriteListener>();

  private constructor(
    worker: Worker,
    ready: Extract<WorkerToMain, { type: 'ready' }>,
    exited: Promise<number>,
    options: DbWorkerOptions,
  ) {
    this.#worker = worker;
    this.workerGeneration = ready.worker_generation;
    this.storeGeneration = ready.store_generation;
    this.schemaVersion = ready.schema_version;
    this.binding = ready.binding;
    this.#exited = exited;
    this.#responseTimeoutMs =
      options.responseTimeoutMs ?? DEFAULT_RESPONSE_TIMEOUT_MS;
    this.#onMetrics = options.onMetrics;
    worker.on('message', (message: WorkerToMain) => this.#onMessage(message));
    worker.on('error', () => this.#break('worker_error'));
    worker.on('exit', () => {
      if (this.#state === 'running') this.#break('worker_exited');
      else this.#failPending(this.#brokenReason ?? 'worker_closed');
    });
  }

  // worker を起動し、接続の耐久設定とマイグレーションの確認が終わるまで待つ。
  // 失敗すれば worker の終了を待ってから StorageError を投げる（送出の許可は出せない）。
  static async start(options: DbWorkerOptions): Promise<DbWorkerClient> {
    const data: DbWorkerData = {
      path: options.path,
      platform: options.platform ?? storagePlatform(),
      workerGeneration: randomUUID(),
      storeGeneration: options.storeGeneration ?? null,
      connectionSql: options.connectionSql ?? null,
      faults: options.faults ?? {},
      binding: options.binding ?? null,
    };
    const worker = new Worker(WORKER_URL, { workerData: data });
    const exited = new Promise<number>((resolve) =>
      worker.once('exit', resolve),
    );
    const ready = await new Promise<Extract<WorkerToMain, { type: 'ready' }>>(
      (resolve, reject) => {
        const fail = (error: StorageError): void => {
          cleanup();
          reject(error);
        };
        const timer = setTimeout(
          () =>
            fail(
              new StorageError(
                'db_worker_start_timeout',
                'DB worker の起動が時間内に終わりませんでした。',
              ),
            ),
          options.startTimeoutMs ?? DEFAULT_START_TIMEOUT_MS,
        );
        const onMessage = (message: WorkerToMain): void => {
          if (message.type === 'ready') {
            cleanup();
            resolve(message);
          } else if (message.type === 'start_failed')
            fail(
              new StorageError(
                message.reason,
                'DB worker が書込み接続を開けませんでした。',
                message.reasons,
              ),
            );
        };
        const onError = (): void =>
          fail(
            new StorageError(
              'db_worker_start_failed',
              'DB worker の起動に失敗しました。',
            ),
          );
        const onExit = (): void =>
          fail(
            new StorageError(
              'db_worker_start_failed',
              'DB worker が起動の途中で終了しました。',
            ),
          );
        const cleanup = (): void => {
          clearTimeout(timer);
          worker.off('message', onMessage);
          worker.off('error', onError);
          worker.off('exit', onExit);
        };
        worker.on('message', onMessage);
        worker.on('error', onError);
        worker.on('exit', onExit);
      },
    ).catch(async (error: unknown) => {
      await worker.terminate();
      await exited;
      throw error;
    });
    if (ready.worker_generation !== data.workerGeneration) {
      await worker.terminate();
      await exited;
      throw new StorageError(
        'db_worker_generation_mismatch',
        'DB worker の世代が一致しません。',
      );
    }
    return new DbWorkerClient(worker, ready, exited, options);
  }

  get state(): DbWorkerState {
    return this.#state;
  }

  // 書込みを止めた理由（broken のとき）。
  get brokenReason(): string | null {
    return this.#brokenReason;
  }

  submit(command: DbCommand): DbSubmission {
    let resolveReceived: (received: boolean) => void = () => undefined;
    const received = new Promise<boolean>((resolve) => {
      resolveReceived = resolve;
    });
    const result = new Promise<DbCommandOutcome>((resolve) => {
      if (this.#state !== 'running') {
        resolveReceived(false);
        // 送っていないので適用していないことが確か。
        resolve({
          outcome: 'rejected',
          command_id: command.command_id,
          kind: command.kind,
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const sentAt = timestamp();
      const timer = setTimeout(() => {
        // 応答なし。worker の中で commit したかどうか分からない。
        this.#break('worker_timeout');
      }, this.#responseTimeoutMs);
      this.#pending.set(id, {
        kind: 'command',
        command,
        sentAt,
        timer,
        resolveReceived,
        resolve,
      });
      const message: MainToWorker = {
        type: 'command',
        id,
        sent_at: sentAt,
        command,
      };
      this.#worker.postMessage(message);
    });
    // 操作の命令は安全停止（自動承認の件数・補償の失敗の連続）を変え得る。終わった後に受け手へ知らせる（ADR 0198）。
    if (
      command.kind.startsWith('operation.') &&
      this.#safetyWriteListeners.size > 0
    )
      void result.then(() => {
        this.#notifySafetyWrite(command.kind);
      });
    return { received, result };
  }

  // 安全停止を変え得る書込み（operation.* の命令・safety.resume）が終わった後に呼ぶ受け手を足す。戻り値で外す。
  // 受け手の例外は命令の結果に影響させない（ADR 0198）。
  onSafetyWrite(listener: SafetyWriteListener): () => void {
    this.#safetyWriteListeners.add(listener);
    return () => {
      this.#safetyWriteListeners.delete(listener);
    };
  }

  #notifySafetyWrite(kind: string): void {
    for (const listener of [...this.#safetyWriteListeners]) {
      try {
        listener(kind);
      } catch {
        // 受け手の失敗は命令の結果にしない。
      }
    }
  }

  query(query: {
    kind: 'operation';
    operation_id: string;
  }): Promise<OperationRecord | null>;
  query(query: {
    kind: 'command';
    command_id: string;
  }): Promise<CommandReceiptRecord | null>;
  query(query: {
    kind: 'events';
    after_sequence: number;
    limit: number;
  }): Promise<readonly OutboxEventRecord[]>;
  query(query: {
    kind: 'interrupted';
  }): Promise<readonly InterruptedOperation[]>;
  query(query: {
    kind: 'auto_execution_state';
    candidate_id: string;
  }): Promise<AutoExecutionStateRecord>;
  // スナップショット・イベント・操作の表示用の照会（ADR 0023）。
  query<Q extends EventQuery>(query: Q): Promise<EventQueryValues[Q['kind']]>;
  query(query: DbQuery): Promise<DbQueryValue> {
    return new Promise<DbQueryValue>((resolve, reject) => {
      if (this.#state !== 'running') {
        reject(
          new StorageError(
            'worker_unavailable',
            'DB worker が利用できません。',
          ),
        );
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'query', timer, resolve, reject });
      const message: MainToWorker = { type: 'query', id, query };
      this.#worker.postMessage(message);
    });
  }

  // 端末・接続範囲の命令と照会（ADR 0020）。worker が使えなければ送らずに rejected を返す。
  // 書込みの応答を失ったときは成否不明（unknown）とし、以後の命令を送らない（broken）。
  device(
    op: Extract<DeviceOp, { kind: 'device.insert' }>,
  ): Promise<DeviceOpOutcome<DeviceRecord>>;
  device(
    op: Extract<DeviceOp, { kind: 'device.revoke' }>,
  ): Promise<DeviceOpOutcome<{ readonly revoked_scopes: number }>>;
  device(
    op: Extract<DeviceOp, { kind: 'device.find_by_token_hash' }>,
  ): Promise<DeviceOpOutcome<DeviceRecord | null>>;
  device(
    op: Extract<DeviceOp, { kind: 'scope.issue' }>,
  ): Promise<DeviceOpOutcome<CommandScopeRecord>>;
  device(
    op: Extract<DeviceOp, { kind: 'scope.find' }>,
  ): Promise<DeviceOpOutcome<CommandScopeRecord | null>>;
  device(op: DeviceOp): Promise<DeviceOpResult> {
    return new Promise<DeviceOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'device', op, timer, resolve });
      const message: MainToWorker = { type: 'device', id, op };
      this.#worker.postMessage(message);
    });
  }

  // ペアリング・端末の一覧の命令と照会（ADR 0021）。扱いは device と同じで、worker が使えなければ
  // 送らずに rejected、書込みの応答を失ったときは成否不明（unknown）にして以後の命令を送らない。
  pairing<K extends PairingOpKind>(
    op: Extract<PairingOp, { kind: K }>,
  ): Promise<PairingOpOutcome<K>> {
    return new Promise<PairingOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'pairing', op, timer, resolve });
      const message: MainToWorker = { type: 'pairing', id, op };
      this.#worker.postMessage(message);
    }) as Promise<PairingOpOutcome<K>>;
  }

  // 自宅の命令と照会（ADR 0022）。扱いは device と同じ（使えなければ送らずに rejected、
  // 書込みの応答を失えば成否不明で broken）。
  home(
    op: Extract<HomeNetworkOp, { kind: 'home.register' }>,
  ): Promise<HomeNetworkOpOutcome<HomeRegistrationRecord>>;
  home(
    op: Extract<HomeNetworkOp, { kind: 'home.get' }>,
  ): Promise<HomeNetworkOpOutcome<HomeRegistrationRecord | null>>;
  home(
    op: Extract<HomeNetworkOp, { kind: 'home.report' }>,
  ): Promise<HomeNetworkOpOutcome<HomeReportRecord>>;
  home(
    op: Extract<HomeNetworkOp, { kind: 'home.find_report' }>,
  ): Promise<HomeNetworkOpOutcome<HomeReportRecord | null>>;
  home(
    op: Extract<HomeNetworkOp, { kind: 'home.revoke_scopes' }>,
  ): Promise<HomeNetworkOpOutcome<{ readonly revoked_scopes: number }>>;
  home(op: HomeNetworkOp): Promise<HomeNetworkOpResult> {
    return new Promise<HomeNetworkOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'home', op, timer, resolve });
      const message: MainToWorker = { type: 'home', id, op };
      this.#worker.postMessage(message);
    });
  }

  // 連携の接続の取得対象の命令と照会（B08-02、ADR 0088）。扱いは home と同じ（使えなければ送らずに rejected、
  // 書込みの応答を失えば成否不明で broken）。
  connectionTargets(
    op: Extract<ConnectionTargetsOp, { kind: 'connections.list' }>,
  ): Promise<ConnectionTargetsOpOutcome<readonly ConnectionRecord[]>>;
  connectionTargets(
    op: Extract<ConnectionTargetsOp, { kind: 'connections.get' }>,
  ): Promise<ConnectionTargetsOpOutcome<ConnectionRecord | null>>;
  connectionTargets(
    op: Extract<ConnectionTargetsOp, { kind: 'connections.update_targets' }>,
  ): Promise<ConnectionTargetsOpOutcome<ConnectionTargetsUpdated>>;
  connectionTargets(
    op: Extract<ConnectionTargetsOp, { kind: 'connections.create' }>,
  ): Promise<ConnectionTargetsOpOutcome<ConnectionRecord>>;
  connectionTargets(
    op: Extract<ConnectionTargetsOp, { kind: 'connections.account_blob' }>,
  ): Promise<ConnectionTargetsOpOutcome<SealedBlobInput | null>>;
  connectionTargets(
    op: Extract<ConnectionTargetsOp, { kind: 'connections.disconnect' }>,
  ): Promise<ConnectionTargetsOpOutcome<ConnectionTargetsUpdated>>;
  connectionTargets(
    op: Extract<ConnectionTargetsOp, { kind: 'connections.reactivate' }>,
  ): Promise<ConnectionTargetsOpOutcome<ConnectionRecord>>;
  connectionTargets(
    op: Extract<ConnectionTargetsOp, { kind: 'connections.mark_needs_reauth' }>,
  ): Promise<ConnectionTargetsOpOutcome<ConnectionRecord | null>>;
  connectionTargets(
    op: ConnectionTargetsOp,
  ): Promise<ConnectionTargetsOpResult> {
    return new Promise<ConnectionTargetsOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, {
        kind: 'connection_targets',
        op,
        timer,
        resolve,
      });
      const message: MainToWorker = { type: 'connection_targets', id, op };
      this.#worker.postMessage(message);
    });
  }

  // 会話・発言・依頼・入力スナップショットの命令と照会（ADR 0029）。扱いは home と同じ。
  conversation(
    op: Extract<ConversationOp, { kind: 'session.create' | 'session.get' }>,
  ): Promise<ConversationOpOutcome<SessionRecord | null>>;
  conversation(
    op: Extract<ConversationOp, { kind: 'turn.record' }>,
  ): Promise<ConversationOpOutcome<TurnRecordValue>>;
  conversation(
    op: Extract<ConversationOp, { kind: 'turn.find' }>,
  ): Promise<ConversationOpOutcome<TurnRecordValue | null>>;
  conversation(
    op: Extract<ConversationOp, { kind: 'operation.intent' }>,
  ): Promise<ConversationOpOutcome<OperationIntentBlob | null>>;
  conversation(op: ConversationOp): Promise<ConversationOpResult> {
    return new Promise<ConversationOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'conversation', op, timer, resolve });
      const message: MainToWorker = { type: 'conversation', id, op };
      this.#worker.postMessage(message);
    });
  }

  // 予算の命令と照会（ADR 0036）。扱いは home と同じ（使えなければ送らずに rejected、書込みの応答を失えば
  // 成否不明で broken。成否不明の受付は、新しい worker で同じ request_id を送り直すと保存済みの予約を返す）。
  budget<K extends BudgetOpKind>(
    op: Extract<BudgetOp, { kind: K }>,
  ): Promise<BudgetOpOutcome<K>> {
    return new Promise<BudgetOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'budget', op, timer, resolve });
      const message: MainToWorker = { type: 'budget', id, op };
      this.#worker.postMessage(message);
    }) as Promise<BudgetOpOutcome<K>>;
  }

  // 音声の世代・入出力の停止・Live の制御の状態の命令と照会（ADR 0046）。扱いは budget と同じ（使えなければ送らずに
  // rejected、書込みの応答を失えば成否不明で broken）。
  voice<K extends VoiceOpKind>(
    op: Extract<VoiceOp, { kind: K }>,
  ): Promise<VoiceOpOutcome<K>> {
    return new Promise<VoiceOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'voice', op, timer, resolve });
      const message: MainToWorker = { type: 'voice', id, op };
      this.#worker.postMessage(message);
    }) as Promise<VoiceOpOutcome<K>>;
  }

  // 自動実行の一覧と安全停止の解除（ADR 0152）。扱いは budget と同じ（使えなければ送らずに rejected、
  // 書込みの応答を失えば成否不明で broken）。
  safety<K extends SafetyOpKind>(
    op: Extract<SafetyOp, { kind: K }>,
  ): Promise<SafetyOpOutcome<K>> {
    const result = this.#safety(op);
    // 停止の解除が終わった後に受け手へ知らせる（ADR 0198）。読み取りの op では知らせない。
    if (op.kind === 'safety.resume' && this.#safetyWriteListeners.size > 0)
      void result.then(() => {
        this.#notifySafetyWrite(op.kind);
      });
    return result;
  }

  #safety<K extends SafetyOpKind>(
    op: Extract<SafetyOp, { kind: K }>,
  ): Promise<SafetyOpOutcome<K>> {
    return new Promise<SafetyOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'safety', op, timer, resolve });
      const message: MainToWorker = { type: 'safety', id, op };
      this.#worker.postMessage(message);
    }) as Promise<SafetyOpOutcome<K>>;
  }

  // 終わった操作の本文の削除・90 日の削除・用事の正本の移行（ADR 0051）。扱いは budget と同じ。
  retention<K extends RetentionOpKind>(
    op: Extract<RetentionOp, { kind: K }>,
  ): Promise<RetentionOpOutcome<K>> {
    return new Promise<RetentionOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'retention', op, timer, resolve });
      const message: MainToWorker = { type: 'retention', id, op };
      this.#worker.postMessage(message);
    }) as Promise<RetentionOpOutcome<K>>;
  }

  // 記憶と忘却の命令と照会（ADR 0054）。扱いは retention と同じ。
  memory<K extends MemoryOpKind>(
    op: Extract<MemoryOp, { kind: K }>,
  ): Promise<MemoryOpOutcome<K>> {
    return new Promise<MemoryOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'memory', op, timer, resolve });
      const message: MainToWorker = { type: 'memory', id, op };
      this.#worker.postMessage(message);
    }) as Promise<MemoryOpOutcome<K>>;
  }

  // 影モードの比較記録の保存と件数（ADR 0092・0110）。扱いは memory と同じ。
  intentShadow<K extends IntentShadowOpKind>(
    op: Extract<IntentShadowOp, { kind: K }>,
  ): Promise<IntentShadowOpOutcome<K>> {
    return new Promise<IntentShadowOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'intent_shadow', op, timer, resolve });
      const message: MainToWorker = { type: 'intent_shadow', id, op };
      this.#worker.postMessage(message);
    }) as Promise<IntentShadowOpOutcome<K>>;
  }

  // 候補の作成（candidate.create）・状態の遷移（candidate.transition）が書けた（ok）後に呼ぶ受け手を足す。戻り値で外す。
  // 受け手の例外・失敗は命令の結果に影響させない（書けた後の知らせ。ADR 0196）。
  onCandidateWrite(listener: CandidateWriteListener): () => void {
    this.#candidateWriteListeners.add(listener);
    return () => {
      this.#candidateWriteListeners.delete(listener);
    };
  }

  // 気づき（候補）の作成・状態の遷移・一覧（ADR 0118）。扱いは memory と同じ。
  candidate<K extends CandidateOpKind>(
    op: Extract<CandidateOp, { kind: K }>,
  ): Promise<CandidateOpOutcome<K>> {
    const result = this.#candidate(op);
    if (
      (op.kind === 'candidate.create' || op.kind === 'candidate.transition') &&
      this.#candidateWriteListeners.size > 0
    )
      void result.then((outcome) => {
        if (!outcome.ok) return;
        for (const listener of [...this.#candidateWriteListeners]) {
          try {
            listener(
              op as CandidateWriteOp,
              outcome.value as CandidateOpValues[CandidateWriteOp['kind']],
            );
          } catch {
            // 受け手の失敗は命令の結果にしない。
          }
        }
      });
    return result;
  }

  #candidate<K extends CandidateOpKind>(
    op: Extract<CandidateOp, { kind: K }>,
  ): Promise<CandidateOpOutcome<K>> {
    return new Promise<CandidateOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'candidate', op, timer, resolve });
      const message: MainToWorker = { type: 'candidate', id, op };
      this.#worker.postMessage(message);
    }) as Promise<CandidateOpOutcome<K>>;
  }

  // 同期の走査の命令と照会（B08-05、設計 11 §1A）。扱いは candidate と同じ。
  sync(
    op: Extract<SyncOp, { kind: 'sync.get_scope' }>,
  ): Promise<SyncOpOutcome<SyncScopeSnapshot | null>>;
  sync(
    op: Extract<SyncOp, { kind: 'sync.list_scopes' }>,
  ): Promise<SyncOpOutcome<readonly SyncScopeSnapshot[]>>;
  sync(
    op: Extract<SyncOp, { kind: 'sync.list_published' }>,
  ): Promise<SyncOpOutcome<readonly SyncPublishedItem[]>>;
  sync(
    op: Extract<SyncOp, { kind: 'sync.begin' }>,
  ): Promise<SyncOpOutcome<SyncBeginValue>>;
  sync(
    op: Extract<SyncOp, { kind: 'sync.stage_page' }>,
  ): Promise<SyncOpOutcome<SyncBatchValue>>;
  sync(
    op: Extract<SyncOp, { kind: 'sync.validate' }>,
  ): Promise<SyncOpOutcome<SyncBatchValue>>;
  sync(
    op: Extract<SyncOp, { kind: 'sync.publish' }>,
  ): Promise<SyncOpOutcome<SyncPublishValue>>;
  sync(
    op: Extract<SyncOp, { kind: 'sync.abandon' }>,
  ): Promise<SyncOpOutcome<SyncBatchValue>>;
  sync(
    op: Extract<SyncOp, { kind: 'sync.recover' }>,
  ): Promise<SyncOpOutcome<SyncScopeSnapshot>>;
  sync(op: SyncOp): Promise<SyncOpResult> {
    return new Promise<SyncOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'sync', op, timer, resolve });
      const message: MainToWorker = { type: 'sync', id, op };
      this.#worker.postMessage(message);
    });
  }

  // 公開 Web 調査の受付・保存の命令と照会（B12-05、設計 05・10 §5）。
  research(
    op: Extract<ResearchOp, { kind: 'research.accept' }>,
  ): Promise<ResearchOpOutcome<ResearchAcceptValue>>;
  research(
    op: Extract<ResearchOp, { kind: 'research.get' }>,
  ): Promise<ResearchOpOutcome<ResearchJobRecord | null>>;
  research(
    op: Extract<ResearchOp, { kind: 'research.list_runnable' }>,
  ): Promise<ResearchOpOutcome<readonly ResearchRunnableEntry[]>>;
  research(
    op: Extract<ResearchOp, { kind: 'research.record_progress' }>,
  ): Promise<ResearchOpOutcome<null>>;
  research(
    op: Extract<ResearchOp, { kind: 'research.advance' }>,
  ): Promise<ResearchOpOutcome<ResearchJobRecord>>;
  research(
    op: Extract<ResearchOp, { kind: 'research.mark_notified' }>,
  ): Promise<ResearchOpOutcome<null>>;
  research(
    op: Extract<ResearchOp, { kind: 'research.recover' }>,
  ): Promise<ResearchOpOutcome<ResearchRecoverValue>>;
  research(
    op: Extract<ResearchOp, { kind: 'research.purge_expired' }>,
  ): Promise<ResearchOpOutcome<ResearchPurgeValue>>;
  research(op: ResearchOp): Promise<ResearchOpResult> {
    return new Promise<ResearchOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'research', op, timer, resolve });
      const message: MainToWorker = { type: 'research', id, op };
      this.#worker.postMessage(message);
    });
  }

  // 家計の記録と分類の規則（ADR 0158）。暗号文は封筒のまま受け渡す（暗号化・復号は呼び出し側）。
  household(
    op: Extract<HouseholdOp, { kind: 'household.record' }>,
  ): Promise<HouseholdOpOutcome<HouseholdRecordValue>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.update' | 'household.delete' }>,
  ): Promise<HouseholdOpOutcome<HouseholdRevisionValue>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.list' }>,
  ): Promise<HouseholdOpOutcome<HouseholdListValue>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.get' }>,
  ): Promise<HouseholdOpOutcome<HouseholdEntryRecord | null>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.rule_get' }>,
  ): Promise<HouseholdOpOutcome<HouseholdRuleValue | null>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.rule_set' }>,
  ): Promise<HouseholdOpOutcome<{ readonly written: boolean }>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.mail_pending' }>,
  ): Promise<HouseholdOpOutcome<HouseholdMailPendingValue>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.mail_checked' }>,
  ): Promise<HouseholdOpOutcome<{ readonly written: boolean }>>;
  household(
    op: Extract<
      HouseholdOp,
      { kind: 'household.settings_get' | 'household.settings_set' }
    >,
  ): Promise<HouseholdOpOutcome<HouseholdSettingsValue>>;
  household(
    op: Extract<
      HouseholdOp,
      { kind: 'household.budget_get' | 'household.budget_set' }
    >,
  ): Promise<HouseholdOpOutcome<HouseholdBudgetValue>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.bill_record' }>,
  ): Promise<HouseholdOpOutcome<HouseholdBillRecordValue>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.bill_list' }>,
  ): Promise<HouseholdOpOutcome<HouseholdBillListValue>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.bill_delete' }>,
  ): Promise<HouseholdOpOutcome<HouseholdBillDeleteValue>>;
  household(
    op: Extract<HouseholdOp, { kind: 'household.receipt_setting_set' }>,
  ): Promise<HouseholdOpOutcome<HouseholdSettingsValue>>;
  household(op: HouseholdOp): Promise<HouseholdOpResult> {
    return new Promise<HouseholdOpResult>((resolve) => {
      if (this.#state !== 'running') {
        resolve({
          ok: false,
          outcome: 'rejected',
          reasons: [
            this.#state === 'closed' ? 'worker_closed' : 'worker_unavailable',
          ],
        });
        return;
      }
      const id = this.#nextId++;
      const timer = setTimeout(
        () => this.#break('worker_timeout'),
        this.#responseTimeoutMs,
      );
      this.#pending.set(id, { kind: 'household', op, timer, resolve });
      const message: MainToWorker = { type: 'household', id, op };
      this.#worker.postMessage(message);
    });
  }

  // 許可がこのクライアントの現在の世代で作られ、まだ使っておらず、worker が動いているか。
  isDispatchPermitCurrent(permit: DispatchPermit): boolean {
    return (
      this.#state === 'running' &&
      this.#issued.has(permit) &&
      !this.#consumed.has(permit) &&
      permit.worker_generation === this.workerGeneration
    );
  }

  // 送出の直前に一度だけ呼ぶ。true のときだけ外部へ一度送ってよい（自動リトライ 0 回）。
  consumeDispatchPermit(permit: DispatchPermit): boolean {
    if (!this.isDispatchPermitCurrent(permit)) return false;
    this.#consumed.add(permit);
    return true;
  }

  // 処理中の命令を終えてから接続を閉じ、worker の終了を待つ。
  async close(): Promise<void> {
    if (this.#state === 'running') {
      const id = this.#nextId++;
      const message: MainToWorker = { type: 'close', id };
      this.#state = 'closed';
      this.#worker.postMessage(message);
      const timer = setTimeout(() => {
        void this.#worker.terminate();
      }, this.#responseTimeoutMs);
      await this.#exited;
      clearTimeout(timer);
      return;
    }
    await this.#worker.terminate();
    await this.#exited;
  }

  // worker を強制終了する（応答なしの後始末・試験）。処理中の命令は成否不明になる。
  async terminate(): Promise<void> {
    if (this.#state === 'running') this.#break('worker_terminated');
    await this.#worker.terminate();
    await this.#exited;
  }

  #break(reason: string): void {
    if (this.#state === 'running') {
      this.#state = 'broken';
      this.#brokenReason = reason;
    }
    this.#failPending(reason);
    // 応答のない worker を残さない。前の世代の終了は exited で確かめられる。
    void this.#worker.terminate();
  }

  #failPending(reason: string): void {
    for (const [id, pending] of this.#pending) {
      clearTimeout(pending.timer);
      this.#pending.delete(id);
      if (pending.kind === 'query') {
        pending.reject(
          new StorageError(reason, 'DB worker から応答がありませんでした。'),
        );
        continue;
      }
      if (pending.kind === 'pairing') {
        pending.resolve({
          ok: false,
          outcome: PAIRING_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'device') {
        // 照会は何も書いていない。書込みは commit したかどうか分からない。
        pending.resolve({
          ok: false,
          outcome: DEVICE_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'home') {
        pending.resolve({
          ok: false,
          outcome: HOME_NETWORK_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'connection_targets') {
        pending.resolve({
          ok: false,
          outcome: CONNECTION_TARGETS_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'budget') {
        pending.resolve({
          ok: false,
          outcome: BUDGET_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'retention') {
        pending.resolve({
          ok: false,
          outcome: RETENTION_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'memory') {
        pending.resolve({
          ok: false,
          outcome: MEMORY_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'intent_shadow') {
        pending.resolve({
          ok: false,
          outcome: INTENT_SHADOW_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'candidate') {
        pending.resolve({
          ok: false,
          outcome: CANDIDATE_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'sync') {
        pending.resolve({
          ok: false,
          outcome: SYNC_WRITE_OPS.has(pending.op.kind) ? 'unknown' : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'research') {
        pending.resolve({
          ok: false,
          outcome: RESEARCH_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'household') {
        pending.resolve({
          ok: false,
          outcome: HOUSEHOLD_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'voice') {
        pending.resolve({
          ok: false,
          outcome: VOICE_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'safety') {
        pending.resolve({
          ok: false,
          outcome: SAFETY_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      if (pending.kind === 'conversation') {
        pending.resolve({
          ok: false,
          outcome: CONVERSATION_WRITE_OPS.has(pending.op.kind)
            ? 'unknown'
            : 'rejected',
          reasons: [reason],
        });
        continue;
      }
      pending.resolveReceived(false);
      const outcome: DbCommandOutcome = {
        outcome: 'unknown',
        command_id: pending.command.command_id,
        kind: pending.command.kind,
        reason,
      };
      this.#report(pending, outcome, null);
      pending.resolve(outcome);
    }
  }

  #report(
    pending: PendingCommand,
    outcome: DbCommandOutcome,
    timings: WorkerTimings | null,
  ): void {
    if (this.#onMetrics === undefined) return;
    try {
      this.#onMetrics({
        command_id: pending.command.command_id,
        kind: pending.command.kind,
        outcome: outcome.outcome,
        queue_wait_ms: timings?.queue_wait_ms ?? null,
        transaction_ms: timings?.transaction_ms ?? null,
        commit_ms: timings?.commit_ms ?? null,
        round_trip_ms: timestamp() - pending.sentAt,
      });
    } catch {
      // 計測の失敗で結果を変えない。
    }
  }

  #onMessage(message: WorkerToMain): void {
    if (message.type === 'received') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind === 'command') pending.resolveReceived(true);
      return;
    }
    if (message.type === 'query_result' || message.type === 'query_failed') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'query') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.type === 'query_result') pending.resolve(message.value);
      else
        pending.reject(
          new StorageError(message.reason, 'DB の照会に失敗しました。'),
        );
      return;
    }
    if (message.type === 'device_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'device') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'pairing_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'pairing') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'home_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'home') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'connection_targets_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'connection_targets') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'conversation_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'conversation') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'memory_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'memory') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'retention_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'retention') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'voice_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'voice') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'safety_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'safety') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'budget_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'budget') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'intent_shadow_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'intent_shadow') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'sync_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'sync') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'research_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'research') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'household_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'household') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type === 'candidate_result') {
      const pending = this.#pending.get(message.id);
      if (pending?.kind !== 'candidate') return;
      clearTimeout(pending.timer);
      this.#pending.delete(message.id);
      if (message.halted && this.#state === 'running') {
        this.#state = 'broken';
        this.#brokenReason = 'worker_halted';
      }
      pending.resolve(message.result);
      return;
    }
    if (message.type !== 'result') return;
    const pending = this.#pending.get(message.id);
    if (pending?.kind !== 'command') return;
    clearTimeout(pending.timer);
    this.#pending.delete(message.id);
    pending.resolveReceived(true);
    if (message.halted && this.#state === 'running') {
      // worker が書込みを止めた。以後の命令は送らない（接続の作り直しは新しい世代で）。
      this.#state = 'broken';
      this.#brokenReason = 'worker_halted';
    }
    const outcome = this.#toOutcome(pending.command, message);
    this.#report(pending, outcome, message.timings);
    pending.resolve(outcome);
  }

  #toOutcome(
    command: DbCommand,
    message: Extract<WorkerToMain, { type: 'result' }>,
  ): DbCommandOutcome {
    const outcome = message.outcome;
    if (outcome.outcome !== 'durable') return outcome;
    // 古い世代・別の命令の応答を送出の根拠にしない。
    const current =
      message.worker_generation === this.workerGeneration &&
      outcome.command_id === command.command_id &&
      outcome.operation_id === command.operation_id &&
      outcome.kind === command.kind;
    if (!current)
      return {
        outcome: 'unknown',
        command_id: command.command_id,
        kind: command.kind,
        reason: 'response_mismatch',
      };
    let permit: DispatchPermit | null = null;
    if (
      command.kind === 'operation.dispatch_intent' &&
      !outcome.replayed &&
      outcome.dispatched !== null &&
      outcome.dispatched.attempt_id === command.attempt_id &&
      this.#state === 'running'
    ) {
      permit = new DispatchPermit(MINT, {
        operation_id: outcome.operation_id,
        attempt_id: outcome.dispatched.attempt_id,
        content_version: outcome.dispatched.content_version,
        content_hash: outcome.dispatched.content_hash,
        command_id: outcome.command_id,
        committed_state_revision: outcome.committed_state_revision,
        worker_generation: this.workerGeneration,
        store_generation: this.storeGeneration,
      });
      this.#issued.add(permit);
    }
    return { ...outcome, dispatch_permit: permit };
  }
}
