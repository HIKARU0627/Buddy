// Buddy Core（ADR 0012・0019・0020）。Electron に依存しない独立プロセスの起動・停止とローカル制御チャネル、
// DB の組み込み（鍵の照合値・store_generation・起動時の回復）、HTTPS の受付と経路の検査（B03-01）。
export {
  LIFECYCLE_STATES,
  LIFECYCLE_TRANSITIONS,
  Lifecycle,
  controlOpDisposition,
  nextLifecycleState,
} from './lifecycle.js';
export type { LifecycleEvent, LifecycleState } from './lifecycle.js';
export {
  CONTROL_OPS,
  MAX_CONTROL_LINE_BYTES,
  encodeControlMessage,
  parseControlRequest,
} from './control-protocol.js';
export type {
  ControlBudgetCalendar,
  ControlOp,
  ControlParseResult,
  ControlRejectReason,
  ControlRequest,
  ControlResponse,
  ControlStatus,
} from './control-protocol.js';
export { callControl } from './control-channel.js';
export type { ControlCallResult } from './control-channel.js';
export {
  DB_FILE,
  LOCK_FILE,
  SOCKET_FILE,
  STATE_FILE,
  controlEndpoint,
  defaultDataDir,
  socketPathTooLong,
} from './paths.js';
export { parseCoreState } from './data-dir.js';
export type { CoreState } from './data-dir.js';
export { defaultIsPidAlive, parseLockRecord } from './lock.js';
export type { LockRecord, LockRefusal } from './lock.js';
export {
  MOCK_DATA_KEY_SEED,
  createCoreKeyStore,
  keyProtectionCheck,
  runPreflight,
} from './preflight.js';
export type { KeyProtectionMode, PreflightCheck } from './preflight.js';
export { CoreStartError, startCore } from './core.js';
// B08-05: 同期の走査の実行器（設計 11 §1・§1A、ADR 0136）。周期の起動は B08-06 のゲートが呼ぶ。
export { createSyncExecutor } from './sync-executor.js';
export type {
  SyncExecutor,
  SyncExecutorOptions,
  SyncResourceKind,
  SyncScanKind,
  SyncScanOutcome,
  SyncScanRequest,
} from './sync-executor.js';
// B09-04: Outlook（Graph）の同期の走査の実行器と、provider で振り分ける実行器（設計 11 §1、ADR 0138）。
export { createGraphSyncExecutor } from './graph-sync-executor.js';
export type {
  GraphAccessTokenSource,
  GraphSyncExecutorOptions,
} from './graph-sync-executor.js';
export { createProviderSyncExecutor } from './provider-sync-executor.js';
export type { ProviderSyncExecutorOptions } from './provider-sync-executor.js';
// B12-05: 公開 Web 調査の受付と実行器（設計 05・10 §5、ADR 0141）。実アダプターは B12-03・B12-04。
export { createResearchExecutor } from './research-executor.js';
export type {
  ResearchExecutor,
  ResearchExecutorOptions,
  ResearchFetchOutcome,
  ResearchFetchPort,
  ResearchRecoverSummary,
  ResearchRunOutcome,
  ResearchSearchHit,
  ResearchSearchOutcome,
  ResearchSearchPort,
  ResearchSummarizeOutcome,
  ResearchSummarizePort,
} from './research-executor.js';
// B12-04: 公開 Web 調査のページの取得と本文の取り出し（ADR 0208）。製品の起動へは research-ports.ts（ADR 0214）。
export {
  WEB_FETCH_USER_AGENT,
  blockedAddress,
  createResearchFetchPort,
  createWebPageFetcher,
  webFetchRequestFor,
  webFetchTargetReason,
} from './web-page-fetch.js';
export type {
  ResearchFetchPortOptions,
  ResolvedAddress,
  WebFetchBlockReason,
  WebPageFetchReport,
  WebPageFetcher,
  WebPageFetcherOptions,
  WebPageOutcome,
} from './web-page-fetch.js';
// B12-03: 公開 Web 調査の検索の実アダプター（Brave、予算の門の検索の枠。ADR 0210）。製品の起動へは research-ports.ts（ADR 0214）。
export {
  WEB_SEARCH_API_KEY_ENV,
  createResearchSearchPort,
  createWebSearchTransport,
  createWebSearcher,
  webSearchApiKeyFromEnv,
  webSearchPortSetup,
  webSearchRequestFor,
} from './web-search.js';
export type {
  WebSearchBudget,
  WebSearchFailureCause,
  WebSearchHttpResult,
  WebSearchReport,
  WebSearchTransport,
  WebSearcher,
} from './web-search.js';
// B12: 公開 Web 調査の要約の口（Gemini、予算の門の LLM の枠）と、検索・取得・要約の口の組み立て（ADR 0214）。
export {
  RESEARCH_SUMMARY_INSTRUCTIONS,
  createResearchSummarizePort,
  createResearchSummarizer,
  readResearchSummaryReply,
  researchSummarizeSetup,
  researchSummaryProfile,
} from './research-summary.js';
export type {
  ResearchSummarizer,
  ResearchSummaryBudget,
  ResearchSummaryHttpTransport,
  ResearchSummaryReport,
} from './research-summary.js';
export { researchPortsSetup } from './research-ports.js';
export type {
  ResearchPorts,
  ResearchProviderOptions,
} from './research-ports.js';
// B08-06: 同期の周期起動（設計 11 §1、ADR 0137）。起動時の回復と全量照合、60 秒ポーリング＋ジッター。
export { createSyncScheduler } from './sync-scheduler.js';
export type {
  SyncScheduler,
  SyncSchedulerOptions,
  SyncSchedulerTarget,
} from './sync-scheduler.js';
// B07-04: 予算の門と設定ファイルの読み込み（ADR 0037）。
export { BudgetGate } from './budget-gate.js';
export type {
  AdmitResult,
  BudgetGateHoldReason,
  BudgetHoldStateView,
  BudgetResumeEvent,
  BudgetTicket,
  PaidOutcome,
  PaidRequest,
  PaidSendContext,
  PaidUsage,
  ReconcileReport,
  RunResult,
  UsageReconciler,
} from './budget-gate.js';
export {
  BUDGET_CONFIG_FILE,
  checkBudgetConfigText,
  loadBudgetConfig,
} from './budget-config.js';
export type { LoadedBudgetConfig } from './budget-config.js';
export type {
  CoreBudgetOptions,
  CoreHandle,
  CoreHttpsInfo,
  CoreHttpsOptions,
  CoreStartRefusal,
  CoreTurnOptions,
  StartCoreOptions,
} from './core.js';
export {
  API_VERSION,
  ApiListenError,
  DEFAULT_API_LIMITS,
  DEFAULT_HTTPS_PORT,
  INPUT_ORIGINS,
  createApiServer,
  listenHostReason,
  listenPortReason,
} from './api-server.js';
export type {
  ApiLimits,
  ApiServer,
  ApiServerOptions,
  ApiStore,
} from './api-server.js';
export { API_ROUTES, matchRoute } from './api-routes.js';
export type { ApiRoute, HttpMethod, RouteMatch } from './api-routes.js';
export {
  DEVICE_TOKEN_PATTERN,
  commandScopeState,
  createDeviceToken,
  deviceTokenHash,
  parseBearerToken,
} from './api-auth.js';
export type { CommandScopeState } from './api-auth.js';
export {
  DECLARED_LOCK_STATES,
  SAFE_REQUEST_ENVIRONMENT,
  declaredLockState,
} from './api-environment.js';
export type {
  DeclaredLockState,
  EnvironmentInput,
  RequestEnvironment,
} from './api-environment.js';
export {
  CERTIFICATE_NOT_AFTER,
  certificateFingerprint,
  fingerprintLines,
  isCertificateFingerprint,
} from './tls-certificate.js';
export {
  TLS_CERTIFICATE_FILE,
  TlsIdentityError,
  loadOrCreateTlsIdentity,
} from './tls-identity.js';
export type { TlsIdentity, TlsIdentityCreation } from './tls-identity.js';
export { RecoveryError, recoverInterruptedOperations } from './recovery.js';
export type { RecoveryReport } from './recovery.js';
// B03-04: スナップショット・イベントの配信（WSS）・操作の経路（ADR 0023）。
export {
  EVENT_CURSOR_TTL_MS,
  cursorReplayDecision,
  decodeEventCursor,
  encodeEventCursor,
} from './event-cursor.js';
export type {
  EventCursorValue,
  ReplayRange,
  ResnapshotReason,
} from './event-cursor.js';
export { EventFeed } from './event-feed.js';
export type {
  EventEnvelope,
  EventFeedOptions,
  EventQueryStore,
} from './event-feed.js';
export { STREAM_CLOSE_CODES, createEventStream } from './event-stream.js';
export type { EventStreamManager, EventStreamOptions } from './event-stream.js';
export {
  REVISION_CHECKED_ROUTES,
  createOperationRoutes,
  deviceCommandId,
  requestHash,
} from './api-operations.js';
export type { OperationRoutes, PreviewCheck } from './api-operations.js';
export { DeviceConnections } from './device-connections.js';
export type { DeviceCloseReason } from './device-connections.js';
// 模擬メールのアダプターを Core の差し込み口へつなぐ部品（B04-07。デスクトップの統合試験が中枢へ渡す）。
export {
  MOCK_DRAFT_WRITE_SCOPE,
  MOCK_LABEL_WRITE_SCOPE,
  mockMailPorts,
} from './mock-mail-ports.js';
export type { MockMailPorts } from './mock-mail-ports.js';
export { canRead, canWrite } from './turn-ports.js';
export type {
  CandidateSource,
  ProviderConnection,
  ProviderDraft,
  ProviderReader,
  ProviderWriter,
} from './turn-ports.js';
