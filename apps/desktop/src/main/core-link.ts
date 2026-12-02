// デスクトップの main の中枢との接続（設計 02 端末登録と接続、07 §2〜§4、ADR 0014・0025）。
//
// - 登録（保存したトークン）・ペアリング（pairing-flow）・接続の状態機械（@buddy/client）・自宅の指紋の報告
//   （home-reporter）をまとめ、画面へ出す接続の状態（DesktopConnectionView）と状態欄の中枢の欄を作る。
// - 限定 IPC のうち接続・ペアリングのチャネルを受け付ける。受付の順は ADR 0014 と同じ（形式 → 規則 → 処理 →
//   送る前の検査）。手順に合わない要求は pairing_step_mismatch、安全な保存がなければ secure_storage_unavailable。
// - トークン・申請用の秘密・端末 ID・自宅の指紋の値は画面・IPC・ログに出さない（ログは理由のコードだけ）。
//   中枢の画面の自宅の登録（B03-08）も、画面へは伏せた表示（home-registration.ts）と参照だけを渡す。
// - ロック状態は端末の状態（device-controller）から受け取り、要求の Buddy-Lock-State と表示の範囲に使う。
// Electron に依存しない。safeStorage・指紋の収集・接続口の一覧は Electron の層が注入する。

import type {
  DesktopCandidateView,
  DesktopCanvasView,
  DesktopHouseholdView,
  DesktopIpcNotification,
  DesktopIpcRequest,
  DeviceList,
  PairingClaimList,
  PairingSession,
  DesktopConnectionView,
  DesktopIpcChannel,
  DesktopIpcResponse,
  DevicePlatform,
  HomeFingerprint,
  HomeRegistration,
  HomeRegistrationState,
} from '@buddy/contracts';
import {
  ClientConnection,
  ForgetLedgerSync,
  hubConnectionOf,
  type BackoffPolicy,
  type ClientClock,
  type ClientLockState,
  type ClientTransport,
  type ForgetLedgerSyncState,
  type HubConnection,
  type LedgerSyncRequestOutcome,
  type LinkState,
} from '@buddy/client';
import {
  DESKTOP_IPC_CHANNELS,
  admitDesktopRequest,
  admitPairingHost,
  desktopInputPermitted,
  type DesktopIoState,
  type DesktopIpcRejectReason,
  type DesktopIpcSender,
  type SessionControlAction,
} from '@buddy/domain';
import type { DesktopContract } from './contract.js';
import {
  loadCredential,
  protectionCheck,
  saveCredential,
} from './credential-store.js';
import type { SecretProtector, StoredCredential } from './credential-store.js';
import { DesktopContractError } from './device-controller.js';
import {
  HOME_COLLECT_TIMEOUT_MS,
  macTailOf,
  maskHomeObservation,
  ssidHintOf,
  registrable,
  sameFingerprint,
} from './home-registration.js';
import { HomeReporter, sanitizeFingerprint } from './home-reporter.js';
import type { HomeObservation, HomeReportResult } from './home-reporter.js';
import {
  createHubTransport,
  fetchPeerCertificate,
  hubRequest,
} from './hub-transport.js';
import type {
  HubHttpRequest,
  PeerCertificateResult,
  PinnedHub,
} from './hub-transport.js';
import { BudgetBridge } from './budget-bridge.js';
import type { BudgetConfirmRequest } from './budget-bridge.js';
import { AutoActionBridge } from './auto-action-bridge.js';
import { MemoryBridge } from './memory-bridge.js';
import type { ForgetConfirmRequest } from './memory-bridge.js';
import { HouseholdBridge } from './household-bridge.js';
import type {
  HouseholdExportSaver,
  ReceiptImageCodec,
} from './household-bridge.js';
import { CandidateBridge } from './candidate-bridge.js';
import { ConnectionsBridge } from './connections-bridge.js';
import { CanvasBridge } from './canvas-bridge.js';
import type { CanvasWithheldReason } from './canvas-bridge.js';
import { DisplayLeaseKeeper } from './display-lease-keeper.js';
import { DisplayRouteBridge } from './display-route-bridge.js';
import type {
  DisplayLeaseContext,
  DisplayLeaseResponse,
  DisplayLeaseState,
} from './display-lease-keeper.js';
import type { LeaseClock } from './voice-lease-keeper.js';
import { OperationBridge } from './operation-bridge.js';
import type {
  BridgeOutcome,
  OperationConfirmRequest,
} from './operation-bridge.js';
import { PairingFlow } from './pairing-flow.js';
import { PrivateConfirmationBridge } from './private-confirmation-bridge.js';
import type { PrivateConfirmRequest } from './private-confirmation-bridge.js';
import { StorageModeBridge } from './storage-mode-bridge.js';
import {
  createReplicaFileStore,
  sha256Hex,
} from './forget-ledger-replica-store.js';

export const CONNECTION_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.get_connection',
  'desktop.pairing_begin',
  'desktop.pairing_confirm',
  'desktop.pairing_submit',
  'desktop.pairing_cancel',
  // 本体に接続し直す「再接続」（ADR 0215）。接続の状態を返す。
  'desktop.connection_retry',
];

// 中枢の画面の端末だけのチャネル（B03-06、ADR 0026）。
export const ADMIN_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.claims_list',
  'desktop.claim_decide',
  'desktop.devices_list',
  'desktop.device_revoke',
  'desktop.pairing_open',
  // B03-08: 自宅のネットワークの登録（ADR 0022）。
  'desktop.home_status',
  'desktop.home_register',
];

// 発言・承認・取消・照合のチャネル（B04-05、ADR 0031）。登録済みでロック解除済みの端末なら、中枢の画面の端末でなくても使える。
export const OPERATION_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.turn_submit',
  'desktop.operation_preview',
  'desktop.operation_approve',
  'desktop.operation_cancel',
  'desktop.operation_reconcile',
  'desktop.operation_retry',
  'desktop.operation_check',
  // 予算の確認（B07-05、ADR 0039）。超過枠の承認・見送り、M 超過の確認、不明な費用の手での精算。
  'desktop.budget_overage_decide',
  'desktop.budget_overrun_review',
  'desktop.budget_manual_settle',
  // 記録しない会話の独立した確認の承認・断る（ADR 0197、U503）。
  'desktop.private_confirmation_decide',
];

// キャンバスのユーザーの操作のチャネル（UI-06、ADR 0032）。キャンバスの窓だけが使い、キャンバスが前に出ている間だけ受け付ける。
// 承認・停止のチャネルとは別。
export const CANVAS_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.canvas_user_op',
  // 物の中身（本文）を求める（UI-07）。読み取りだけ。後ろにある間も描いている物の中身を取る（メールの本文を開くときだけ前面）。
  'desktop.canvas_content',
];

// 気づきの一覧と状態の変更のチャネル（B11-05、ADR 0132）。登録済みでロック解除済みの端末なら、中枢の画面の端末でなくても使える。
export const CANDIDATE_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.candidates_list',
  'desktop.candidate_state',
  // 気づきの OS 通知の入・切の変更（ADR 0196）。
  'desktop.candidate_alert_setting',
  // 気づきの根拠を見る（ADR 0201）。
  'desktop.candidate_evidence',
];

// 自動実行の一覧・取り消し・安全停止の解除のチャネル（B13-05、ADR 0154）。登録済みでロック解除済みの端末なら、
// 中枢の画面の端末でなくても使える（中枢が端末と画面の操作を確かめる）。
export const AUTO_ACTION_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.auto_actions_list',
  'desktop.auto_action_undo',
  'desktop.safety_resume',
];

// 忘却の画面のチャネル（UI-10、ADR 0183）。登録済みでロック解除済みの端末なら、中枢の画面の端末でなくても使える
// （中枢が端末・ロック・画面の操作を確かめる。計画と実行の正本は中枢）。
export const MEMORY_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.memories_list',
  'desktop.forget_plan',
  'desktop.forget_execute',
  // 保存してよい記憶の種類の設定の変更（ADR 0191）。
  'desktop.memory_settings_change',
];

// 家計簿の月ごとの合計と 1 か月の記録・分類の変更・削除のチャネル（ADR 0162）。登録済みでロック解除済みの端末なら、
// 中枢の画面の端末でなくても使える（中枢が端末と画面の操作を確かめる）。
export const HOUSEHOLD_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.household_view',
  'desktop.household_category',
  'desktop.household_delete',
  'desktop.household_intake',
  'desktop.household_import',
  'desktop.household_budget',
  'desktop.household_add',
  'desktop.household_edit',
  'desktop.household_export',
  'desktop.household_receipt_setting',
  'desktop.household_receipt_read',
  'desktop.household_bill_delete',
];

// 連携の接続の一覧と取得範囲の変更のチャネル（B08-02 P3・B09-05、ADR 0142）。中枢の画面の端末でだけ使える
// （handleConnectionsIpc が中枢の画面かを確かめる。設計 01 接続・端末、ADR 0086・0089）。
export const CONNECTIONS_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.connections_list',
  'desktop.connection_targets_update',
  // 選べる対象の読み取り（ADR 0145）。
  'desktop.connection_targets_discover',
];

// 保存モードの切り替えのチャネル（UI-05 の段階 6、ADR 0189）。登録済みでロック解除済みの端末の本人の画面操作（前面）。
// 状態の層のパネルと従来の窓から（役割の表）。中枢の画面の端末でなくても使える（保存モードは流れの経路の値）。
export const STORAGE_MODE_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.storage_mode_change',
];

// 区切りの指示「話を区切る」のチャネル（UI-05 の段階 2-ii、ADR 0205）。登録済みでロック解除済みの端末の本人の画面操作（前面）。
// 従来の窓の会話のページと状態の層のパネルから（役割の表）。中枢の画面の端末でなくても使える（区切りは流れの経路の値）。
export const SEGMENT_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.segment_start',
];

// 流れの表示先の移動のチャネル（UI-05 の段階 5、ADR 0193）。登録済みでロック解除済みの端末の本人の画面操作（前面）。
// 状態の層のパネルから（役割の表）。キャンバス表示の組み立てでだけ受け付ける。
export const DISPLAY_HANDOFF_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.display_handoff',
];

// 中枢の画面のこのマシンの指紋の読み取り（main だけが持つ。画面へは伏せた表示だけを出す）。
interface HubHomeReading {
  readonly fingerprint: HomeFingerprint;
  readonly unavailable: readonly string[];
  readonly collectedAt: number;
}

export type Registration =
  | 'unregistered'
  | 'registered'
  | 'reregistration_required'
  | 'secure_storage_unavailable';

export interface HubStatus {
  readonly connection: HubConnection;
  readonly lastConfirmedAt: string | null;
  // 中枢のスナップショットの予算保留（budget_hold.held）。不明は null。
  readonly budgetHeld: boolean | null;
  // 中枢の流れの今の保存モード（GET /v1/stream/storage-mode。UI-05 の段階 6、ADR 0189）。不明は null。
  readonly storageMode: 'normal' | 'extended' | 'private' | null;
  // 流れの表示先（GET /v1/stream/handoff。UI-05 の段階 5、ADR 0193）。不明・キャンバス表示でない組み立ては null。
  readonly displayTarget: 'this_device' | 'other_device' | null;
  // 自動実行の安全停止（GET /v1/auto-actions の safety。U315、ADR 0198）。不明は null。
  readonly safetyStopped: boolean | null;
}

export interface DesktopCoreLinkOptions {
  readonly contract: DesktopContract;
  readonly credentialPath: string;
  readonly protector: SecretProtector;
  readonly clock: ClientClock;
  readonly platform: DevicePlatform;
  readonly collectHome: () => Promise<HomeObservation>;
  readonly networkSignature: () => string;
  readonly onChange: () => void;
  readonly log?: (code: string) => void;
  // 以下は試験で差し替える。
  readonly transportFor?: (
    hub: PinnedHub,
    token: () => string,
  ) => ClientTransport;
  readonly fetchCertificate?: (
    host: string,
    port: number,
  ) => Promise<PeerCertificateResult>;
  readonly pairingRequest?: typeof hubRequest;
  readonly backoff?: BackoffPolicy;
  readonly aliveTimeoutMs?: number;
  readonly pairingPollIntervalMs?: number;
  readonly homeReportIntervalMs?: number;
  readonly networkWatchIntervalMs?: number;
  // 中枢の画面の自宅の登録で、このマシンの指紋を読み取る上限（既定 HOME_COLLECT_TIMEOUT_MS）。
  readonly homeCollectTimeoutMs?: number;
  // ウィンドウが表示中かつ前面か（Electron の層が注入する）。自宅の登録の送る直前に確かめ直す（受付から送るまでに
  // 読み取りの時間が入るため）。省略すると受付の判定だけを使う（試験）。
  readonly windowFocused?: () => boolean;
  // 端末の今の入出力・ロックの状態（Electron の層が注入する）。承認・再試行を送る直前に、確認を出したときと同じ
  // 停止していない状態・io_epoch かを確かめる（確認の最中の停止）。省略すると受付の判定だけを使う（試験）。
  readonly ioState?: () => DesktopIoState;
  // 中枢の画面の端末かの判定の再試行の間隔の単位（試験で短くする）。
  readonly hubScreenProbeRetryMs?: number;
  // 承認・拒否・失効の前の本人の確認。省略すると確認できないので送らない。
  readonly confirmAdmin?: AdminConfirm;
  // 家計簿の書き出しの取り込みで、本人に OS のファイル選択でファイルを選ばせて中身を返す（ADR 0164）。やめたら null。
  // 省略するとファイルを選べないので、取り込みは何もしない。
  readonly pickHouseholdExport?: () => Promise<Uint8Array | null>;
  // 家計の記録の CSV の書き出しで、本人に OS の保存先の選択を出して選んだ場所へだけ書く（ADR 0172）。省略すると保存先を
  // 選べないので、何も書かない。
  readonly saveHouseholdExport?: HouseholdExportSaver;
  // レシートの写真の読み取り（ADR 0177）。pickReceiptImage は本人に OS のファイル選択で写真を 1 枚選ばせて中身を返す（やめたら
  // null、上限を超えるファイルは読まずに 'too_large'、読めなければ 'unreadable'）。receiptImageCodec は写真を開いて縮める口。
  // confirmReceiptSetting は外部へ送る設定を入にする前の OS の確認ダイアログ（「送る設定にする」で true）。省略すると、
  // 写真を選べず・入にできない。
  readonly pickReceiptImage?: () => Promise<
    Uint8Array | null | 'too_large' | 'unreadable'
  >;
  readonly receiptImageCodec?: ReceiptImageCodec;
  readonly confirmReceiptSetting?: () => Promise<boolean>;
  // 発言の結果が会話の操作（照合表に当たった発言。session_control）のとき、その操作を音声の制御へ渡す（B05-05）。
  // 画面のボタンと同じ処理を通す。省略すると何もしない（音声を使わない組み立て）。
  readonly onSessionControl?: (action: SessionControlAction) => void;
  // 予算の利用状況・予算保留を、接続・ロック解除・一定の間隔で自動で読むか（既定は読む。B07-05）。false なら、
  // refreshBudget() を呼んだときだけ読む（中枢への要求の数を数える試験で、背景の読み取りを混ぜないため）。
  readonly budgetAuto?: boolean;
  // キャンバスのモード（開発用のフラグ。UI-03、ADR 0032）。true のとき、入力バーの発言を流れ（POST /v1/stream/turns）へ
  // 送り、中枢のキャンバスの記述を取って onCanvas でキャンバスの窓へ渡す。false（既定）は従来どおり会話へ送る。
  readonly canvasMode?: boolean;
  // キャンバスが前に出ているか（UI-06。Electron の層が CanvasPresence から注入する）。省略は前に出ていない
  // （ユーザーの操作を受け付けない）。
  readonly canvasFront?: () => boolean;
  // キャンバスの記述の通知（検査済み。キャンバスの窓だけへ送るのは Electron の層）。
  readonly onCanvas?: (notification: CanvasChangedNotification) => void;
  // 表示のリース（UI-05 の段階 4、ADR 0188）。キャンバスのモードのとき、キャンバスの窓が見えている間だけ POST /v1/leases/renew の
  // display を保ち、持っている間だけキャンバスの記述を取る・渡す。省略は取る（時計は clock と単調時計 performance.now）。
  // clock を渡すと、その時計とタイマーで更新する（試験が実時間を待たないため）。false は取らない（リースと関係のない試験だけ。
  // 製品の起動では渡さない）。
  readonly displayLease?: false | { readonly clock?: LeaseClock };
  // キャンバスを前に出す（「このPCに出す」が、隠れているキャンバスの窓を出してから移すため。UI-05 の段階 5、ADR 0193）。
  // 省略すると出せないので、キャンバスの窓が隠れている間は移さない。Electron の層が canvas_summon と同じ処理を渡す。
  readonly summonCanvas?: () => void;
  // 忘却台帳の複製の保存先（Electron の userData 配下の forget-ledger-replica.json。B06-07b-3、ADR 0182）。省略すると
  // 複製しない（中枢への要求の数を数える試験で、背景の同期を混ぜないため）。
  readonly forgetLedgerReplicaPath?: string;
  // 試験で複製の rename の前の停止を再現する。
  readonly forgetLedgerBeforeRename?: () => void | Promise<void>;
  // 気づきの OS 通知とトレイの new の件数（ADR 0196）。渡したときだけ、中枢の気づきの知らせ・接続・ロック解除で、OS 通知の
  // 設定（入のときは一覧も）を後ろで読む。show は中枢が OS 通知を出すと決めた数（1 以上）で、設定が入・ロック解除済みのとき
  // だけ呼ぶ（前面かどうかは Electron の層が見る）。changed はトレイの件数（candidateTray）が変わり得たときに呼ぶ。省略すると
  // 後ろでは読まない（中枢への要求の数を数える試験で、背景の読み取りを混ぜないため）。
  readonly candidateAlerts?: {
    readonly show: (count: number) => void;
    readonly changed: () => void;
  };
}

// キャンバスの窓へ送る通知（記述・空・描かない理由つきの空）。
export type CanvasChangedNotification = Extract<
  DesktopIpcNotification,
  { channel: 'desktop.canvas_changed' }
>;

// 承認・拒否・失効の前の本人の確認（本人の判断 2026-10-22、ADR 0026）。main が OS の確認ダイアログで行う。
// 表示する値（端末名・OS・確認コード）は main が中枢から受け取った一覧の値で、画面からは受け取らない。
// 「やめる」を既定にし、signal で閉じられたら false を返す。Electron の層が dialog.showMessageBox で実装し、試験は注入する。
export type AdminConfirmRequest =
  | DeviceConfirmRequest
  | HomeConfirmRequest
  | OperationConfirmRequest
  | BudgetConfirmRequest
  | ForgetConfirmRequest
  | PrivateConfirmRequest;

export interface DeviceConfirmRequest {
  readonly action: 'approve' | 'reject' | 'revoke';
  readonly deviceName: string;
  readonly platform: string;
  // 承認・拒否の確認コード（8 桁の 16 進）。失効では null。
  readonly claimCheck: string | null;
  // 申請・登録の時刻（UTC）。
  readonly at: string;
}

// 自宅の登録・登録し直しの確認（B03-08）。値は main が読み取った指紋の伏せた表示だけで、生の値を入れない。
export interface HomeConfirmRequest {
  readonly action: 'register_home';
  // 登録し直し（今の登録を置き換える）か。
  readonly replacing: boolean;
  // ゲートウェイの MAC の最後の 2 組・サブネット。
  readonly macTail: string;
  readonly subnet: string;
  // Wi-Fi 名（SSID）も確かめるか。確かめるときだけ伏せた表示（先頭の 1 文字と文字数）を出す。
  readonly includeSsid: boolean;
  readonly ssidHint: {
    readonly first: string | null;
    readonly length: number;
  } | null;
  // 登録し直すと Wi-Fi 名の確認が付く・外れるか（変わらなければ null）。
  readonly ssidChange: 'added' | 'removed' | null;
}

// 確認の結果。true は「承認する」等を選んだ、false は「やめる」を選んだ。'not_shown' は確認を出せなかった
// （確認の親の窓・パネルが出ていない。UI-04）で、本人の画面操作からやり直す（screen_operation_required）。
export type AdminConfirm = (
  request: AdminConfirmRequest,
  signal: AbortSignal,
) => Promise<boolean | 'not_shown'>;

export interface ConnectionIpcOutcome {
  readonly response: DesktopIpcResponse;
}

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

// 最終確認時刻だけが変わったときに画面へ知らせる最短の間隔（レビューの指摘 L8）。中枢の ping（15 秒）の
// たびには知らせるが、イベントの取り直しなどで続けて変わるときは間引く。
export const CONFIRMED_ONLY_NOTIFY_INTERVAL_MS = 10_000;

// 予算の利用状況と予算保留を読み直す間隔（中枢から予算の変化を知らせる通知はないので、読み直す。B07-05）。
export const BUDGET_POLL_INTERVAL_MS = 30_000;

// 中枢の画面の端末かの判定が決まらなかったときの再試行（2・4・6 秒後、最大 3 回。接続し直すと数え直す）。
export const HUB_SCREEN_PROBE_RETRY_MS = 2_000;
export const HUB_SCREEN_PROBE_RETRIES = 3;

// 画面（接続の欄・状態欄）に出る接続の状態か。cursor・接続範囲・ID などの変化だけでは画面へ知らせない。
function visibleChange(previous: LinkState, state: LinkState): boolean {
  return (
    state.phase !== previous.phase ||
    state.reason !== previous.reason ||
    state.retryAt !== previous.retryAt ||
    state.view !== previous.view ||
    state.operations !== previous.operations ||
    (state.lastConfirmedAt === null) !== (previous.lastConfirmedAt === null)
  );
}

const iso = (ms: number | null): string | null =>
  ms === null ? null : new Date(ms).toISOString();

export class DesktopCoreLink {
  readonly #options: DesktopCoreLinkOptions;
  readonly #pairing: PairingFlow;
  #registration: Registration = 'unregistered';
  #connection: ClientConnection | null = null;
  #reporter: HomeReporter | null = null;
  #home: HomeReportResult | null = null;
  #lockState: ClientLockState = 'unknown';
  #started = false;
  // ロック状態が変わった回数。非同期の待機をまたいでロックされたかを判定する。
  #lockGeneration = 0;
  // ペアリングの取消の世代。保護の確認（非同期）を待つ間の「やめる」で、始めようとした手順を進めない。
  #pairingGeneration = 0;
  // 登録した中枢の宛先（再登録の宛先の初期値。秘密ではない）。
  #hubTarget: { readonly host: string; readonly port: number } | null = null;
  // 中枢の画面の端末として中枢が認めたか（承認待ちの申請の一覧が 200）。null は未確認（B03-06）。
  #hubScreen: boolean | null = null;
  // 判定が決まらなかったとき（503・429・時間切れ・形の違う 200）の再試行（回数と、待っている timer）。CR-L1。
  #probeRetries = 0;
  #probeTimer: (() => void) | null = null;
  // 一覧ごとに作る参照 → 申請 ID・端末 ID。参照だけを画面へ渡す（ID を画面に持たせない）。
  #claimRefs = new Map<string, string>();
  #deviceRefs = new Map<string, string>();
  // 一覧の表示用の値（確認のダイアログに出す。参照 → 値）。
  #claimInfo = new Map<string, DeviceConfirmRequest>();
  #deviceInfo = new Map<string, DeviceConfirmRequest>();
  // 結果が分からなかった参照（申請・端末ごと）→ 結果が分かった後の通し番号。それより後に始めた同じ種類の一覧で
  // 照合できるまで、同じ参照では送らない。
  #held = {
    claims: new Map<string, number>(),
    devices: new Map<string, number>(),
  };
  // 表示の権限の世代: ロック・切断・接続のやり直しで進める。応答を返すときに照合し、またいだ内容は返さない。
  #viewGeneration = 0;
  // 一覧の要求の順: 一覧ごとの通し番号と、これより前に始めた一覧を古いとみなす境目（変更の操作・新しい一覧で進む）。
  #listSeq = { claims: 0, devices: 0 };
  #listFloor = { claims: 0, devices: 0 };
  // 表示している確認（同時に 1 つまで）。世代が進むと閉じる。
  #confirmAbort: AbortController | null = null;
  // 自宅の登録の参照 → 画面に伏せて見せた指紋（B03-08）。最後に見せた 1 つだけを持つ。
  #homeRef: {
    readonly ref: string;
    readonly fingerprint: HomeFingerprint;
  } | null = null;
  // 進行中のこのマシンの指紋の収集（コマンドの連鎖）。読み取りを時間切れで見限っても、収集が終わる（settle する）
  // まで残し、その間の要求は同じ収集を待つ（コマンドの連鎖を重ねない。コマンドそのものは runner の時間切れで止まる）。
  // 収集を始めたときの表示の権限の世代を持ち、世代が違う（ロック・切断をまたいだ）収集には相乗りしない（終わるのを
  // 待って結果を捨て、集め直す。PR #79 の Codex の最終確認）。
  #homeCollect: {
    readonly generation: number;
    readonly promise: Promise<HomeObservation | 'failed'>;
  } | null = null;
  // 自宅の要求の順（一覧と同じ形）: 読み取りごとの通し番号と、これより前に始めた読み取りを古いとみなす境目
  // （登録・新しい読み取りで進む）。結果が分からなかった登録の保留（結果が分かった後の通し番号。それより後に
  // 始めた読み取りで解く。それまで登録させない）。
  #homeSeq = 0;
  #homeFloor = 0;
  #homeHeld: number | null = null;
  // 最後に画面へ返した読み取り（通し番号・指紋・参照）。登録の最中に新しい読み取りを返していたら、登録の応答も
  // その読み取りを返す（画面は通し番号だけで新旧を比べ、表示をまるごと置き換える）。
  #homeShown: {
    readonly seq: number;
    readonly reading: HubHomeReading | null;
    readonly ref: string | null;
  } | null = null;
  // 最後に読んだ中枢の登録（登録し直しの確認に、置き換えと Wi-Fi 名の確認の変化を出すため）。
  #homeRegistration: HomeRegistration | null = null;

  // 発言・承認・取消・照合（参照だけを画面へ渡す。B04-05）。
  readonly #operations: OperationBridge;
  // キャンバスの記述と流れへの発言（キャンバスのモードだけ。UI-03）。
  readonly #canvas: CanvasBridge;
  // 予算の確認（超過枠の承認・M 超過の確認・手での精算）と予算保留（B07-05、ADR 0039）。
  readonly #budget: BudgetBridge;
  // 予算の利用状況を読み直す次の時刻の timer（接続している間だけ。ロック・切断で止める）。
  #budgetPoll: (() => void) | null = null;
  // 気づきの一覧と状態の変更（参照だけを画面へ渡す。B11-05、ADR 0132）。
  readonly #candidates: CandidateBridge;
  // 自動実行の一覧・取り消し・安全停止の解除（参照だけを画面へ渡す。B13-05、ADR 0154）。
  readonly #autoActions: AutoActionBridge;
  // 忘却の画面の一覧・計画・実行（参照だけを画面へ渡す。UI-10、ADR 0183）。
  readonly #memories: MemoryBridge;
  readonly #household: HouseholdBridge;
  // 連携の接続の一覧と取得範囲の変更（参照だけを画面へ渡す。B08-02 P3・B09-05、ADR 0142）。
  readonly #connections: ConnectionsBridge;
  // 忘却台帳の複製と追いつき（B06-07b-3、ADR 0182）。保存先がなければ null。
  readonly #ledger: ForgetLedgerSync | null;
  // 表示のリース（キャンバスのモードだけ。ADR 0188）。取らない組み立てでは null。
  readonly #display: DisplayLeaseKeeper | null;
  // 中枢の流れの今の保存モードと切り替え（UI-05 の段階 6、ADR 0189）。
  readonly #storage: StorageModeBridge;
  // 中枢の流れの表示先と「このPCに出す」（UI-05 の段階 5、ADR 0193）。キャンバス表示の組み立てだけが読む・呼ぶ。
  readonly #route: DisplayRouteBridge;
  // 記録しない会話の独立した確認の一覧と承認・断る（参照だけを画面へ渡す。ADR 0197、U503）。
  readonly #private: PrivateConfirmationBridge;
  // 移動の途中の要求（続けて押されたとき、2 つ目を送らずに同じ結果を返す）。
  #handoffInFlight: Promise<BridgeOutcome<'moving' | 'completed'>> | null =
    null;

  constructor(options: DesktopCoreLinkOptions) {
    this.#options = options;
    this.#route = new DisplayRouteBridge({
      contract: options.contract,
      connection: () => this.#connection,
      leaseHeld: () => this.#display?.state === 'held',
      changed: () => options.onChange(),
      log: (code) => this.#log(code),
    });
    this.#storage = new StorageModeBridge({
      contract: options.contract,
      connection: () => this.#connection,
      // 保存モードが変わったら、記録しない会話の確認の一覧も読み直す（入った・出た。ADR 0197）。
      changed: () => {
        options.onChange();
        void this.#private.refresh();
      },
      log: (code) => this.#log(code),
    });
    this.#private = new PrivateConfirmationBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      storageMode: () => this.#storage.mode,
      confirm: (request) => this.#confirm(request),
      io: () => {
        const state = options.ioState?.() ?? null;
        return state === null
          ? { permitted: true, epoch: '' }
          : { permitted: desktopInputPermitted(state), epoch: state.ioEpoch };
      },
      changed: () => options.onChange(),
      log: (code) => this.#log(code),
    });
    this.#operations = new OperationBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      // 従来の窓の会話の保存モード（中枢の流れの今の保存モード。ADR 0189）。
      storageMode: () => this.#storage.mode,
      observeStorageMode: (mode) => this.#storage.observe(mode),
      confirm: (request) => this.#confirm(request),
      io: () => {
        const state = options.ioState?.() ?? null;
        return state === null
          ? { permitted: true, epoch: '' }
          : { permitted: desktopInputPermitted(state), epoch: state.ioEpoch };
      },
      changed: () => options.onChange(),
      log: (code) => this.#log(code),
    });
    this.#budget = new BudgetBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      confirm: (request) => this.#confirm(request),
      io: () => {
        const state = options.ioState?.() ?? null;
        return state === null
          ? { permitted: true, epoch: '' }
          : { permitted: desktopInputPermitted(state), epoch: state.ioEpoch };
      },
      now: () => options.clock.now(),
      changed: () => options.onChange(),
      log: (code) => this.#log(code),
    });
    this.#autoActions = new AutoActionBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      now: () => options.clock.now(),
      // 安全停止の値が変わった（状態欄を作り直して通知する。ADR 0198）。
      changed: () => options.onChange(),
      log: (code) => this.#log(code),
    });
    // 気づきの欄に、候補に結び付いた自動実行の行を自動実行の経路の参照で出す（ADR 0199）。
    this.#candidates = new CandidateBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      now: () => options.clock.now(),
      log: (code) => this.#log(code),
      autoActions: this.#autoActions,
    });
    this.#memories = new MemoryBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      now: () => options.clock.now(),
      confirm: (request) => this.#confirm(request),
      log: (code) => this.#log(code),
    });
    this.#household = new HouseholdBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      now: () => options.clock.now(),
      log: (code) => this.#log(code),
    });
    this.#connections = new ConnectionsBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      log: (code) => this.#log(code),
    });
    this.#canvas = new CanvasBridge({
      contract: options.contract,
      connection: () => this.#connection,
      newRef: () => options.clock.newRequestId(),
      unlocked: () => this.#lockState === 'unlocked',
      io: () => {
        const state = options.ioState?.() ?? null;
        return state === null
          ? { permitted: true, epoch: '' }
          : { permitted: desktopInputPermitted(state), epoch: state.ioEpoch };
      },
      publish: (canvas, withheld) => this.#publishCanvas(canvas, withheld),
      displayHeld: () =>
        this.#display === null || this.#display.state === 'held',
      // 送る直前に画面（状態欄）が記録しないと表示しているか（U477）。
      shownPrivate: () => this.#storage.mode === 'private',
      turnResult: (turn, shownPrivate) => {
        // 流れへの発言の応答の区切りが今の保存モード（ADR 0189）。
        this.#storage.observe(turn.segment.storage_mode);
        return this.#operations.streamTurnResult(turn, shownPrivate);
      },
      log: (code) => this.#log(code),
    });
    const leaseOption = options.displayLease;
    this.#display =
      options.canvasMode !== true || leaseOption === false
        ? null
        : new DisplayLeaseKeeper({
            port: {
              wanted: () => this.#displayLeaseContext(),
              renew: (body) => this.#renewDisplayLease({ ...body }),
            },
            clock: leaseOption?.clock ?? {
              mono: () => Math.floor(performance.now()),
              wall: () => options.clock.now(),
              setTimer: (ms, run) => options.clock.setTimer(ms, run),
              newId: () => options.clock.newRequestId(),
            },
            onChange: (state) => this.#displayLeaseChanged(state),
            log: (code) => this.#log(code),
          });
    const replicaPath = options.forgetLedgerReplicaPath;
    this.#ledger =
      replicaPath === undefined
        ? null
        : new ForgetLedgerSync({
            store: createReplicaFileStore({
              path: replicaPath,
              valid: (name, value) => options.contract.valid(name, value),
              deviceId: () => this.#connection?.state.deviceId ?? null,
              now: () => new Date(options.clock.now()),
              ...(options.forgetLedgerBeforeRename === undefined
                ? {}
                : { beforeRename: options.forgetLedgerBeforeRename }),
            }),
            request: (body) => this.#ledgerRequest({ ...body }),
            valid: (name, value) => options.contract.valid(name, value),
            sha256: sha256Hex,
            log: (code) => this.#log(code),
            // 読んだ複製の持ち主と照合する（登録し直したら、次の保存で前のファイルを退避する。U404）。
            deviceId: () => this.#connection?.state.deviceId ?? null,
          });
    this.#pairing = new PairingFlow({
      fetchCertificate: options.fetchCertificate ?? fetchPeerCertificate,
      request: (hub: PinnedHub, request: HubHttpRequest) =>
        (options.pairingRequest ?? hubRequest)(hub, request),
      valid: (name, value) => options.contract.valid(name, value),
      collectHome: () => this.#collectHome(),
      store: (credential) =>
        saveCredential(options.credentialPath, options.protector, credential),
      onRegistered: (credential) => this.#registered(credential),
      onChange: () => options.onChange(),
      now: () => options.clock.now(),
      setTimer: (ms, run) => options.clock.setTimer(ms, run),
      newRequestId: () => options.clock.newRequestId(),
      platform: options.platform,
      ...(options.pairingPollIntervalMs === undefined
        ? {}
        : { pollIntervalMs: options.pairingPollIntervalMs }),
      log: (code) => this.#log(code),
    });
  }

  get registration(): Registration {
    return this.#registration;
  }

  // 試験用: 接続の状態機械の状態（トークンを含まない）。
  get linkState(): LinkState | null {
    return this.#connection?.state ?? null;
  }

  // 保存した認証情報を読んで接続を始める。後継の safeStorage は非同期なので、読み終わるまで待つ
  // （Electron の層は app の用意ができてからこれを待つ。ADR 0025 の追記）。
  async start(lockState: ClientLockState): Promise<void> {
    if (this.#started) return;
    this.#started = true;
    this.#lockState = lockState;
    const loaded = await loadCredential(
      this.#options.credentialPath,
      this.#options.protector,
    );
    // 読んでいる間に止められた（終了）なら、つながない。
    if (!this.#started) return;
    switch (loaded.kind) {
      case 'unprotected':
        this.#log(`credential_unprotected:${loaded.reason}`);
        this.#registration = 'secure_storage_unavailable';
        break;
      case 'missing':
        this.#registration = 'unregistered';
        break;
      case 'unreadable':
        this.#log('credential_unreadable');
        this.#registration = 'reregistration_required';
        break;
      case 'loaded':
        this.#connect(loaded.credential);
        break;
    }
    this.#options.onChange();
  }

  stop(): void {
    this.#started = false;
    // 終了では受取りの結果を待たない（受取りの最中なら、中枢で失効してやり直す）。
    this.#pairing.dispose();
    this.#disconnect();
    this.#display?.stop();
  }

  setLockState(lockState: ClientLockState): void {
    if (lockState === this.#lockState) return;
    this.#lockState = lockState;
    this.#lockGeneration += 1;
    if (lockState !== 'unlocked') this.#bumpGeneration();
    this.#connection?.setLockState(lockState);
    if (lockState === 'unlocked') {
      void this.#probeHubScreen();
      if (this.#options.budgetAuto !== false) void this.refreshBudget();
      // ロック中に捨てた記述を、解除したら中枢から取り直す（ロック中に届いた版の知らせは取っていない）。
      if (this.#options.canvasMode === true) void this.#canvas.refresh();
      // ロック中に捨てた保存モードを読み直す（ADR 0189）。
      void this.#storage.refresh();
      // ロック中に捨てた気づきの件数を読み直す（OS 通知は出し直さない。ADR 0196）。
      void this.#candidateNotice(0);
      // ロック中に捨てた記録しない会話の確認の一覧を読み直す（中枢はロックの申告で承認前の確認を取り下げる。ADR 0197）。
      void this.#private.refresh();
      // ロック中に捨てた安全停止を読み直す（状態欄。ロック中に届いた安全停止の知らせは読んでいない。ADR 0198）。
      void this.#autoActions.refresh();
      // ロック中に捨てた表示先を読み直す（キャンバス表示だけ。ADR 0193）。
      if (this.#options.canvasMode === true) void this.#route.refresh();
    }
    // ロックした・不明になったら、自宅の登録の参照を捨てる（解除の後に読み取り直して確かめ直す。B03-08）。
    else this.#homeRef = null;
    // ロック中・不明は表示のリースを取らない。解除したら取り直す（ADR 0188）。
    this.#display?.update();
    this.#options.onChange();
    // ロックした・不明になったら、トレイの件数を消す（bumpGeneration で一覧を捨てた）。
    if (lockState !== 'unlocked') this.#options.candidateAlerts?.changed();
  }

  // トレイ（macOS はメニューバー）に出す気づきの new の件数（ADR 0073・0196）。ロック解除済みで、OS 通知の設定が入で、
  // 一覧を読めているときだけ。それ以外は null（出さない）。
  candidateTray(): number | null {
    if (this.#lockState !== 'unlocked') return null;
    return this.#candidates.trayCount();
  }

  // iCUE のウィジェットの要約（ADR 0212）の材料。main が持っている最後の気づきの一覧と家計簿の値だけを返す（ここでは
  // 読み直さない）。ロック解除済みでなければ null（中身を渡さない）。
  edgeWidgetSources(): {
    readonly candidates: DesktopCandidateView;
    readonly household: DesktopHouseholdView;
  } | null {
    if (this.#lockState !== 'unlocked') return null;
    return {
      candidates: this.#candidates.view(),
      household: this.#household.view(),
    };
  }

  // iCUE のウィジェットが読むときに、気づきの一覧を後ろで読み直す（ADR 0212、U839）。ロック解除済みで中枢に接続している
  // 間だけ。間隔の制限は呼ぶ側（main.ts）が持つ。今の接続の読み取り（GET /v1/candidates）だけで、新しい経路を作らない。
  refreshEdgeCandidates(): void {
    if (this.#lockState !== 'unlocked') return;
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return;
    void this.#candidates.refresh().catch(() => {
      this.#log('edge_widget_candidates_refresh_failed');
    });
  }

  // 中枢の気づきの知らせ（または接続・ロック解除）で、設定と一覧を後ろで読み直し、トレイを合わせる。alertCount が 1 以上で
  // 設定が入なら OS 通知を出させる。読み直しの間にロック・切断した（世代が進んだ）ら何もしない。
  async #candidateNotice(alertCount: number): Promise<void> {
    const alerts = this.#options.candidateAlerts;
    if (alerts === undefined) return;
    const lock = this.#lockGeneration;
    const generation = this.#viewGeneration;
    await this.#candidates.background();
    if (
      lock !== this.#lockGeneration ||
      generation !== this.#viewGeneration ||
      this.#lockState !== 'unlocked'
    )
      return;
    alerts.changed();
    if (alertCount > 0 && this.#candidates.alertEnabled())
      alerts.show(alertCount);
  }

  // スリープからの復帰・ネットワークの変化（Electron の層が知らせる）。
  networkMayHaveChanged(reason: string): void {
    this.#reporter?.reportNow(reason);
    this.#connection?.retryNow();
  }

  hubStatus(): HubStatus {
    const state = this.#connection?.state;
    if (state === undefined)
      return {
        connection: 'not_connected',
        lastConfirmedAt: null,
        budgetHeld: null,
        storageMode: null,
        displayTarget: null,
        safetyStopped: null,
      };
    const connection = hubConnectionOf(state);
    return {
      connection,
      // 接続していない（未登録・再登録が必要）ときは最終確認時刻を出さない（状態欄の意味検査）。
      lastConfirmedAt:
        connection === 'not_connected' ? null : iso(state.lastConfirmedAt),
      // 予算保留は中枢のスナップショットの値。接続している間だけ（読めていなければ不明）。
      budgetHeld: connection === 'connected' ? this.#budget.hold : null,
      // 保存モードも中枢の値。接続している間だけ（読めていなければ不明。ADR 0189）。
      storageMode: connection === 'connected' ? this.#storage.mode : null,
      // 表示先も中枢の値（接続している間だけ。読めていなければ不明。ADR 0193）。
      displayTarget: connection === 'connected' ? this.#route.target : null,
      // 安全停止も中枢の値（接続している間だけ。読めていなければ不明。ADR 0198）。
      safetyStopped:
        connection === 'connected' ? this.#autoActions.safetyStopped() : null,
    };
  }

  // 画面へ出す接続の状態。ロック中・不明は内容を隠す。
  view(lockState: DesktopIoState['lockState']): DesktopConnectionView {
    if (lockState !== 'unlocked')
      return { visibility: 'hidden', lock_state: lockState };
    const state = this.#connection?.state ?? null;
    const registration = this.#registration;
    const link: Extract<
      DesktopConnectionView,
      { visibility: 'shown' }
    >['link'] =
      registration === 'reregistration_required'
        ? 'reregistration_required'
        : registration !== 'registered' || state === null
          ? 'not_connected'
          : state.phase === 'live'
            ? 'connected'
            : state.phase === 'waiting_retry'
              ? 'waiting_retry'
              : state.phase === 'upgrade_required'
                ? 'upgrade_required'
                : state.phase === 'stopped'
                  ? 'not_connected'
                  : 'connecting';
    const home = this.#home;
    const view: DesktopConnectionView = {
      visibility: 'shown',
      registration,
      link,
      link_reason:
        registration === 'registered' ||
        registration === 'reregistration_required'
          ? (state?.reason ?? null)
          : null,
      last_confirmed_at:
        link === 'not_connected' || link === 'reregistration_required'
          ? null
          : iso(state?.lastConfirmedAt ?? null),
      retry_at: link === 'waiting_retry' ? iso(state?.retryAt ?? null) : null,
      pairing: this.#pairing.view,
      hub_screen: link === 'connected' && this.#hubScreen === true,
      hub_target:
        registration === 'registered' ||
        registration === 'reregistration_required'
          ? this.#hubTarget
          : null,
      home_network:
        home === null || registration !== 'registered'
          ? null
          : {
              allowed: home.status.allowed,
              exempt: home.status.exempt,
              reasons: [...home.status.reasons],
              reported_at: new Date(home.reportedAt).toISOString(),
            },
      operations:
        link === 'connected' && state?.view === 'full'
          ? this.#operations.entries(state.operations)
          : [],
      budget_items:
        link === 'connected' && state?.view === 'full'
          ? this.#budget.entries()
          : [],
      private_confirmations:
        link === 'connected' && state?.view === 'full'
          ? this.#private.entries()
          : [],
    };
    const errors = this.#options.contract.connectionErrors(view);
    if (errors.length > 0) throw new DesktopContractError(errors);
    return view;
  }

  // 接続・ペアリングのチャネルの要求。ioState は端末の状態（ロック・停止）。
  // 保護の確認（後継の safeStorage は非同期）を待つため非同期。
  async handleIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      !CONNECTION_CHANNELS.includes(raw.channel)
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const lockGeneration = this.#lockGeneration;
    let responseLockState = ioState.lockState;
    switch (raw.channel) {
      case 'desktop.pairing_begin': {
        const pairingGeneration = this.#pairingGeneration;
        if (this.#registration === 'secure_storage_unavailable')
          return this.#reject(
            raw.request_id,
            raw.channel,
            'secure_storage_unavailable',
          );
        // 保護が使えなくなっていないかを始める前に確かめる（受け取っても保存できないトークンを作らない）。
        if (!(await protectionCheck(this.#options.protector)).ok) {
          this.#registration = 'secure_storage_unavailable';
          this.#options.onChange();
          return this.#reject(
            raw.request_id,
            raw.channel,
            'secure_storage_unavailable',
          );
        }
        // 確認を待つ間にロック・停止した、または取り消された開始は進めない（証明書の取得も始めない）。
        const current = this.#currentIoState(ioState, lockGeneration);
        responseLockState = current.lockState;
        const stillAllowed = admitDesktopRequest(
          raw.channel,
          null,
          current,
          sender,
        );
        if (!stillAllowed.ok)
          return this.#reject(raw.request_id, raw.channel, stillAllowed.reason);
        if (pairingGeneration !== this.#pairingGeneration)
          return this.#reject(
            raw.request_id,
            raw.channel,
            'pairing_step_mismatch',
          );
        if (this.#registration === 'registered')
          return this.#reject(
            raw.request_id,
            raw.channel,
            'pairing_step_mismatch',
          );
        // 宛先は Tailscale のアドレス・ループバック・*.ts.net の名前だけを受け付け、正規化して使う
        // （末尾のドットを除いて小文字にする。保存した宛先をそのまま読み戻せるように。ADR 0025）。
        const host = admitPairingHost(raw.payload.host);
        if (!host.ok)
          return this.#reject(raw.request_id, raw.channel, host.reason);
        if (this.#pairing.begin(host.host, raw.payload.port) !== 'ok')
          return this.#reject(
            raw.request_id,
            raw.channel,
            'pairing_step_mismatch',
          );
        break;
      }
      case 'desktop.pairing_confirm': {
        const confirmed = this.#pairing.confirm(
          raw.payload.fingerprint,
          raw.payload.fingerprint_tail,
        );
        if (confirmed !== 'ok')
          return this.#reject(
            raw.request_id,
            raw.channel,
            confirmed === 'tail_mismatch'
              ? 'fingerprint_tail_mismatch'
              : 'pairing_step_mismatch',
          );
        break;
      }
      case 'desktop.pairing_submit':
        if (
          this.#pairing.submit(
            raw.payload.pairing_code,
            raw.payload.device_name,
          ) !== 'ok'
        )
          return this.#reject(
            raw.request_id,
            raw.channel,
            'pairing_step_mismatch',
          );
        break;
      case 'desktop.pairing_cancel':
        // 保護の確認を待っている開始要求も、この取消で進めない。
        this.#pairingGeneration += 1;
        this.#pairing.cancel();
        break;
      case 'desktop.connection_retry':
        // 登録済みでない端末には接続がない。接続している・止めた接続ではやり直さず、今の接続の状態を返す（ADR 0215）。
        // やり直すのは中枢への読み取り（bootstrap・snapshot・購読）だけで、命令は送り直さない。
        if (this.#registration !== 'registered' || this.#connection === null)
          return this.#reject(raw.request_id, raw.channel, 'not_connected');
        if (this.#connection.reconnectNow()) this.#log('connection_retry');
        break;
      default:
        break;
    }
    return this.#respond({
      request_id: raw.request_id,
      channel: raw.channel as Extract<
        DesktopIpcResponse,
        { connection: unknown }
      >['channel'],
      outcome: 'ok',
      connection: this.view(responseLockState),
    });
  }

  // 非同期の待機をまたいだ後の入出力の状態。ロックは待機の間に変わったときだけ、このクラスが受け取った最新値を
  // 使う（試験は要求ごとに状態を渡すので、変わっていなければ渡された値のまま）。停止・io_epoch は Electron の
  // 層の今の値を優先する。
  #currentIoState(
    fallback: DesktopIoState,
    lockGeneration: number,
  ): DesktopIoState {
    let supplied: DesktopIoState;
    try {
      supplied = this.#options.ioState?.() ?? fallback;
    } catch {
      supplied = fallback;
    }
    return {
      ...supplied,
      lockState:
        this.#lockGeneration === lockGeneration
          ? fallback.lockState
          : this.#lockState,
    };
  }

  // --- 内部 ---

  #registered(credential: StoredCredential): void {
    // 止めた後には接続を始めない（保存した記録は次の start で読む）。
    if (!this.#started) return;
    this.#disconnect();
    this.#home = null;
    this.#connect(credential);
    this.#options.onChange();
  }

  #connect(credential: StoredCredential): void {
    this.#bumpGeneration();
    this.#registration = 'registered';
    this.#hubTarget = { host: credential.hub.host, port: credential.hub.port };
    const hub: PinnedHub = credential.hub;
    const token = () => credential.token.reveal();
    const transport = (
      this.#options.transportFor ??
      ((h, t) => createHubTransport({ hub: h, token: t }))
    )(hub, token);
    const connection = new ClientConnection({
      transport,
      clock: this.#options.clock,
      contract: {
        valid: (name, value) => this.#options.contract.valid(name, value),
      },
      lockState: this.#lockState,
      ...(this.#options.backoff === undefined
        ? {}
        : { backoff: this.#options.backoff }),
      ...(this.#options.aliveTimeoutMs === undefined
        ? {}
        : { aliveTimeoutMs: this.#options.aliveTimeoutMs }),
    });
    let previous: LinkState = connection.state;
    let notifiedAt = Number.NEGATIVE_INFINITY;
    connection.onChange((state) => {
      if (state.phase !== previous.phase || state.reason !== previous.reason)
        this.#log(
          `link:${state.phase}${state.reason ? `:${state.reason}` : ''}`,
        );
      if (
        state.phase === 'reregistration_required' &&
        this.#registration === 'registered'
      ) {
        this.#registration = 'reregistration_required';
        this.#hubScreen = null;
        this.#reporter?.stop();
      }
      // 接続が切れたら（待ち・再登録・版違い）・bootstrap をやり直したら（4410 など。接続範囲が変わる）、表示している
      // 確認を閉じ、またいだ応答を返さない。届いたイベントでの取り直し（snapshotting・subscribing）は同じ接続範囲の
      // 中なので世代を進めない。
      if (
        previous.phase !== state.phase &&
        (state.phase === 'waiting_retry' ||
          state.phase === 'bootstrapping' ||
          state.phase === 'reregistration_required' ||
          state.phase === 'upgrade_required' ||
          state.phase === 'idle' ||
          state.phase === 'stopped')
      )
        this.#bumpGeneration();
      // 接続するたびに中枢の画面の端末かを確かめる（B03-06）。
      if (state.phase === 'live' && previous.phase !== 'live') {
        this.#probeRetries = 0;
        void this.#probeHubScreen();
        // 接続するたびに、予算の利用状況と予算保留を読む（本人の確認が要る項目・状態欄の予算保留。B07-05）。
        if (this.#options.budgetAuto !== false) void this.refreshBudget();
        // 接続するたびに、中枢のキャンバスの今の記述を取る（捨てた記述の復元。UI-03）。
        if (this.#options.canvasMode === true) void this.#canvas.refresh();
        // 接続するたびに、流れの今の保存モードを読む（状態欄・島・パネルの記録しないモードの印。ADR 0189）。
        void this.#storage.refresh();
        // 接続するたびに、気づきの OS 通知の設定（入なら一覧も）を読む（トレイの new の件数。ADR 0196）。
        if (this.#lockState === 'unlocked') void this.#candidateNotice(0);
        // 接続するたびに、記録しない会話の承認を待つ確認を読む（ADR 0197）。
        void this.#private.refresh();
        // 接続するたびに、自動実行の安全停止を読む（状態欄。接続していない間の知らせは届かない。ロック中は読まず、解除で読む。
        // ADR 0198）。
        if (this.#lockState === 'unlocked') void this.#autoActions.refresh();
        // 接続するたびに、流れの今の表示先を読む（状態欄の表示先。キャンバス表示だけ。ADR 0193）。
        if (this.#options.canvasMode === true) void this.#route.refresh();
        // 接続するたびに、忘却台帳の複製の head を送って追いつく（B06-07b-3、ADR 0182）。ロック中でも送る（台帳は
        // 本文を持たない）。復元で DB の世代（store_generation）が変わったときも、bootstrap をやり直して live に
        // なるので、ここで中枢の台帳と照らし合わせ直す。
        void this.#ledger?.connected();
      }
      // 接続している間だけ表示のリースを保つ（ADR 0188。切れたら更新をやめる。接続し直したら新しい接続範囲で取り直す）。
      this.#display?.update();
      // 中枢の API の major が違えば、以後は要求を送らない。自宅の指紋の報告も止める（レビューの指摘 L4）。
      if (state.phase === 'upgrade_required') this.#reporter?.stop();
      // 自宅の外で拒否されたら、すぐに指紋を報告し直す（通れば次の接続で使える）。
      if (
        state.reason === 'outside_home_network' &&
        previous.reason !== 'outside_home_network'
      )
        this.#reporter?.reportNow('outside_home_network');
      const visible = visibleChange(previous, state);
      const confirmedOnly =
        !visible && state.lastConfirmedAt !== previous.lastConfirmedAt;
      previous = state;
      if (!visible && !confirmedOnly) return;
      const now = this.#options.clock.now();
      if (confirmedOnly && now - notifiedAt < CONFIRMED_ONLY_NOTIFY_INTERVAL_MS)
        return;
      notifiedAt = now;
      this.#options.onChange();
    });
    this.#connection = connection;
    // 中枢のキャンバスの版の知らせ（本文なし）。取るのは canvas の窓のためだけ（キャンバスのモード）。
    if (this.#options.canvasMode === true)
      connection.onCanvas((revision) => this.#canvas.onRevision(revision));
    // 中枢の知らせ（UI-05 の段階 3、ADR 0187）。忘却台帳の前進は台帳の複製の受け取り口へ（U403）、期限切れ・忘却・記録しない
    // 会話の終了はキャンバスの読み直しへ渡す。画面への表示（本人への知らせ）はしない（U409・U464）。
    connection.onNotice((notice) => {
      // 気づきの増減（ADR 0196）。ロック中は読まず、OS 通知も出さない（解除したときに件数だけ読み直す。出し直さない）。
      // キャンバスとは関係しないので、ここで終える。
      if (notice.schema === 'buddy.candidate-notice.v1') {
        if (this.#lockState === 'unlocked')
          void this.#candidateNotice(notice.alert_count);
        // ロック中に届いた知らせは捨てる（理由のコードだけを残す。件数・知らせの ID は出さない）。
        else this.#log('candidate_notice_dropped_locked');
        return;
      }
      // 自動実行の安全停止が変わった（止まった・再開した。U315、ADR 0198）。知らせの値を正本にせず、中枢の一覧を読み直して
      // 状態欄に出す。ロック中は読まない（解除したときに読む）。キャンバスとは関係しないので、ここで終える。
      if (notice.schema === 'buddy.safety-notice.v1') {
        if (this.#lockState === 'unlocked')
          void this.#autoActions.safetyNotice();
        else this.#log('safety_notice_deferred_locked');
        return;
      }
      if (notice.schema === 'buddy.forget-ledger-notice.v1') {
        // 失敗はログのコードだけ（知らせの ID・台帳の中身・例外の文は出さない）。次の知らせ・次の接続の同期で追いつく。
        this.forgetLedgerNotice(notice).catch(() => {
          this.#log('forget_ledger_notice_failed');
        });
        return;
      }
      // 保存モードが変わった知らせ（この端末・ほかの端末の切り替え。UI-05 の段階 6、ADR 0189、U477）。知らせの値を正本にせず、
      // 中枢の今の値を読み直す。ロック中は読まない（解除したときに読む）。キャンバスは読み直さない（記述は変わっていない）。
      if (notice.schema === 'buddy.storage-mode-notice.v1') {
        if (this.#lockState === 'unlocked') {
          void this.#storage.refresh();
          void this.#private.refresh();
        }
        return;
      }
      // 記録しない会話が終わった（中枢の再起動で通常の区切りへ戻した）知らせ。保存モードを読み直す（ADR 0189）。
      if (
        notice.schema === 'buddy.storage-boundary-notice.v1' &&
        this.#lockState === 'unlocked'
      ) {
        void this.#storage.refresh();
        void this.#private.refresh();
      }
      // 忘却で候補が消えると件数が変わり得る（候補の削除は気づきの知らせを出さない）。件数だけ読み直す（ADR 0196 の既知の制限。
      // 元情報だけの忘却の知らせは中枢が送らないので、その場合は次の知らせ・接続・ロック解除まで古いまま）。
      if (
        notice.schema === 'buddy.retention-notice.v1' &&
        notice.kind === 'forgotten' &&
        this.#lockState === 'unlocked'
      )
        void this.#candidateNotice(0);
      // 消えた物は中枢が記述から閉じて版を進める。版の知らせを取り逃しても、知らせで今の記述を取り直す（ロック中・停止中・
      // 隠れている間は取らない。CanvasBridge.refresh の判定のまま）。
      if (this.#options.canvasMode === true) void this.#canvas.refresh();
    });
    const reporter = new HomeReporter({
      collect: () => this.#options.collectHome(),
      send: (body) =>
        transport.request({
          method: 'POST',
          path: '/v1/home-network/reports',
          body,
          lockState: this.#lockState,
        }),
      valid: (name, value) => this.#options.contract.valid(name, value),
      networkSignature: this.#options.networkSignature,
      now: () => this.#options.clock.now(),
      setTimer: (ms, run) => this.#options.clock.setTimer(ms, run),
      newRequestId: () => this.#options.clock.newRequestId(),
      onResult: (result) => {
        this.#home = result;
        // 自宅の外で待っていた接続は、判定が通ればすぐに接続し直す。
        if (
          result.status.allowed &&
          connection.state.phase === 'waiting_retry' &&
          connection.state.reason === 'outside_home_network'
        )
          connection.retryNow();
        this.#options.onChange();
      },
      ...(this.#options.homeReportIntervalMs === undefined
        ? {}
        : { intervalMs: this.#options.homeReportIntervalMs }),
      ...(this.#options.networkWatchIntervalMs === undefined
        ? {}
        : { watchIntervalMs: this.#options.networkWatchIntervalMs }),
      log: (code) => this.#log(code),
    });
    this.#reporter = reporter;
    reporter.start();
    connection.start();
  }

  // 中枢の画面の端末か（承認待ちの申請の一覧の経路が 200 か、403 hub_screen_required か）。
  // 決まらなかったとき（送れない・結果不明・503・429・形の違う 200）は、間隔を空けて上限まで問い合わせ直す。
  // 接続が変わったら、古い接続の結果と待っている再試行は捨てる。
  async #probeHubScreen(): Promise<void> {
    const connection = this.#connection;
    if (connection === null || connection.state.phase !== 'live') return;
    if (this.#lockState !== 'unlocked') return;
    this.#cancelProbeRetry();
    const outcome = await connection.request({
      method: 'GET',
      path: '/v1/pairing/claims',
    });
    if (connection !== this.#connection) return;
    const before = this.#hubScreen;
    if (
      outcome.kind === 'response' &&
      outcome.status === 200 &&
      this.#options.contract.valid('PairingClaimList', outcome.body)
    )
      this.#hubScreen = true;
    else if (
      outcome.kind === 'response' &&
      outcome.status === 403 &&
      errorCodeOf(outcome.body) === 'hub_screen_required'
    )
      this.#hubScreen = false;
    if (this.#hubScreen !== null) this.#probeRetries = 0;
    else if (this.#probeRetries < HUB_SCREEN_PROBE_RETRIES) {
      this.#probeRetries += 1;
      this.#log(`hub_screen_probe_retry:${String(this.#probeRetries)}`);
      this.#probeTimer = this.#options.clock.setTimer(
        (this.#options.hubScreenProbeRetryMs ?? HUB_SCREEN_PROBE_RETRY_MS) *
          this.#probeRetries,
        () => {
          this.#probeTimer = null;
          if (connection === this.#connection && this.#hubScreen === null)
            void this.#probeHubScreen();
        },
      );
    }
    if (before !== this.#hubScreen) {
      this.#log(`hub_screen:${String(this.#hubScreen)}`);
      this.#options.onChange();
    }
  }

  #cancelProbeRetry(): void {
    this.#probeTimer?.();
    this.#probeTimer = null;
  }

  // 中枢の画面の端末の申請の承認・端末の管理（B03-06、ADR 0026）。中枢へ要求を送るので非同期。
  async handleAdminIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      !ADMIN_CHANNELS.includes(raw.channel)
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    if (this.#hubScreen === null) await this.#probeHubScreen();
    if (this.#hubScreen !== true)
      return this.#reject(raw.request_id, raw.channel, 'hub_screen_required');
    const outcome = await this.#admin(raw, connection, generation);
    return this.#withinGeneration(generation, outcome);
  }

  // 発言・承認表示の準備・承認・取消・照合（B04-05、ADR 0031）。中枢へ要求を送るので非同期。受付の規則は
  // ロック解除済み・前面・画面操作。承認は main の OS の確認ダイアログで 1 回だけ（本人の判断 D2）。
  async handleOperationIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      !OPERATION_CHANNELS.includes(raw.channel)
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    // 入出力が止まっている（この端末の停止・来客・全体停止）間は、発言も承認も受け付けない（01 いつも見える状態）。
    // 内容の確認・取消・照合は止まっていても使える（実行を増やさない）。
    // 予算の承認・M 超過の確認も支出を許すので止める（見送りと手での精算は止めない。B07-05）。
    if (
      (raw.channel === 'desktop.turn_submit' ||
        raw.channel === 'desktop.operation_approve' ||
        raw.channel === 'desktop.operation_retry' ||
        raw.channel === 'desktop.budget_overrun_review' ||
        (raw.channel === 'desktop.budget_overage_decide' &&
          raw.payload.decision === 'approve') ||
        // 記録しない会話の独立した確認の承認も外部変更につながるので止める（断るは止めない。ADR 0197、U603）。
        (raw.channel === 'desktop.private_confirmation_decide' &&
          raw.payload.decision === 'approve')) &&
      !desktopInputPermitted(ioState)
    )
      return this.#reject(raw.request_id, raw.channel, 'input_stopped');
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    const requestId = raw.request_id;
    let outcome: ConnectionIpcOutcome;
    switch (raw.channel) {
      case 'desktop.turn_submit': {
        // キャンバスのモードは流れへ（会話を作らない）。それ以外は従来の会話へ。
        const result =
          this.#options.canvasMode === true
            ? await this.#canvas.submitTurn(raw.payload.text)
            : await this.#operations.submitTurn(raw.payload.text);
        if (result.ok && result.value.session_control != null)
          this.#options.onSessionControl?.(result.value.session_control);
        // 発言の後に保存モードを読み直す（従来の窓の会話の応答は区切りを持たない。流れへの発言が拒否されたときは、記録しない
        // 区切りに入っている・別の端末が切り替えたことがある。ADR 0189）。記録しないと表示していたのに記録された（応答の区切りが
        // 記録しない区切りでない。U477）ときも、すぐ読み直して表示を中枢にそろえる。
        if (
          result.ok
            ? this.#options.canvasMode !== true ||
              result.value.storage_notice === 'recorded_while_private_shown'
            : result.reason !== 'not_connected'
        ) {
          if (result.ok && result.value.storage_notice !== undefined)
            this.#log('storage_mode_mismatch_on_turn');
          void this.#storage.refresh();
        }
        // 記録しない会話の間の発言は、独立した確認を作ったかもしれないので一覧を読み直す（ADR 0197）。
        if (result.ok && this.#storage.mode === 'private')
          void this.#private.refresh();
        outcome = this.#operationOutcome(
          requestId,
          raw.channel,
          result,
          (turn) => ({
            turn,
          }),
        );
        break;
      }
      case 'desktop.private_confirmation_decide': {
        const result = await this.#private.decide(
          raw.payload.ref,
          raw.payload.decision,
        );
        outcome = this.#operationOutcome(
          requestId,
          raw.channel,
          result,
          (decided) => ({ result: decided }),
        );
        break;
      }
      case 'desktop.operation_preview': {
        const result = await this.#operations.preview(raw.payload.ref);
        outcome = this.#operationOutcome(
          requestId,
          raw.channel,
          result,
          (preview) => ({
            preview,
          }),
        );
        break;
      }
      case 'desktop.operation_approve': {
        const result = await this.#operations.approve(raw.payload.ref);
        outcome = this.#operationOutcome(
          requestId,
          raw.channel,
          result,
          (receipt) => ({
            receipt,
          }),
        );
        break;
      }
      case 'desktop.operation_check': {
        const result = await this.#operations.check(raw.payload.ref);
        outcome = this.#operationOutcome(
          requestId,
          raw.channel,
          result,
          (resolved) => ({ resolved }),
        );
        break;
      }
      case 'desktop.budget_overage_decide':
      case 'desktop.budget_overrun_review':
      case 'desktop.budget_manual_settle': {
        const result =
          raw.channel === 'desktop.budget_overage_decide'
            ? await this.#budget.decide(raw.payload.ref, raw.payload.decision)
            : raw.channel === 'desktop.budget_overrun_review'
              ? await this.#budget.reviewOverrun(raw.payload.ref)
              : await this.#budget.settleManually(
                  raw.payload.ref,
                  raw.payload.reconciliation_id,
                  raw.payload.actual_amount,
                );
        outcome = this.#operationOutcome(
          requestId,
          raw.channel,
          result,
          (receipt) => ({ receipt }),
        );
        break;
      }
      case 'desktop.operation_cancel':
      case 'desktop.operation_reconcile':
      case 'desktop.operation_retry': {
        const result = await this.#operations.command(
          raw.channel === 'desktop.operation_cancel'
            ? 'cancel'
            : raw.channel === 'desktop.operation_retry'
              ? 'retry'
              : 'reconcile',
          raw.payload.ref,
        );
        outcome = this.#operationOutcome(
          requestId,
          raw.channel,
          result,
          (receipt) => ({
            receipt,
          }),
        );
        break;
      }
      default:
        return this.#reject(requestId, raw.channel, 'invalid_request');
    }
    // 世代（ロック・切断）が変わっていた場合の返し方。送った後の結果を「送っていない（not_connected）」と答えない:
    // 発言は中枢へ届いているので、内容を隠して結果不明にする（自動では送り直さない）。承認・取消・再試行・照合・確認の
    // 受付の応答は内容を含まないので、そのまま返す。承認表示の準備は内容を含むので隠す。
    if (
      (generation !== this.#viewGeneration || this.#lockState !== 'unlocked') &&
      outcome.response.outcome === 'ok'
    ) {
      if (raw.channel === 'desktop.turn_submit')
        return this.#reject(requestId, raw.channel, 'outcome_unknown');
      if (raw.channel !== 'desktop.operation_preview') return outcome;
    }
    return this.#withinGeneration(generation, outcome);
  }

  // 気づきの一覧と状態の変更（B11-05、ADR 0132）。一覧はロック解除済み、状態の変更はロック解除済みの画面操作（前面）。
  // 状態の変更は外部へ送らない記録の操作なので、入出力の停止中も受け付ける。ロック・切断をまたいだ一覧は渡さない。
  async handleCandidateIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      (raw.channel !== 'desktop.candidates_list' &&
        raw.channel !== 'desktop.candidate_state' &&
        raw.channel !== 'desktop.candidate_alert_setting' &&
        raw.channel !== 'desktop.candidate_evidence')
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    // 根拠を見る（ADR 0201）: 中枢が取り直した根拠を、表示用の値にしてそのまま返す（main は持たない）。ロック・切断を
    // またいだ根拠は渡さない。
    if (raw.channel === 'desktop.candidate_evidence') {
      const evidence = await this.#candidates.evidence(raw.payload.ref);
      return this.#withinGeneration(
        generation,
        this.#operationOutcome(
          raw.request_id,
          raw.channel,
          evidence,
          (value) => ({ evidence: value }),
        ),
      );
    }
    const result =
      raw.channel === 'desktop.candidates_list'
        ? await this.#candidates.list()
        : raw.channel === 'desktop.candidate_alert_setting'
          ? await this.#candidates.changeAlert(
              raw.payload.settings_ref,
              raw.payload.os_notification,
            )
          : await this.#candidates.change(
              raw.payload.ref,
              raw.payload.event,
              raw.payload.snooze_until,
            );
    // 件数・設定が変わり得たので、トレイを合わせる（ADR 0196）。
    if (generation === this.#viewGeneration)
      this.#options.candidateAlerts?.changed();
    return this.#withinGeneration(
      generation,
      this.#operationOutcome(
        raw.request_id,
        raw.channel,
        result,
        (candidates) => ({ candidates }),
      ),
    );
  }

  // 自動実行の一覧・取り消し・安全停止の解除（B13-05、ADR 0154）。一覧はロック解除済み、取り消しと解除はロック解除済みの
  // 画面操作（前面）。どちらも中枢へ記録して中枢の検査を通るので、この端末の入出力の停止中も受け付ける。ロック・切断を
  // またいだ一覧は渡さない。
  async handleAutoActionIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      (raw.channel !== 'desktop.auto_actions_list' &&
        raw.channel !== 'desktop.auto_action_undo' &&
        raw.channel !== 'desktop.safety_resume')
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    const result =
      raw.channel === 'desktop.auto_actions_list'
        ? await this.#autoActions.list()
        : raw.channel === 'desktop.auto_action_undo'
          ? await this.#autoActions.undo(raw.payload.ref)
          : await this.#autoActions.resume(raw.payload.ref);
    return this.#withinGeneration(
      generation,
      this.#operationOutcome(
        raw.request_id,
        raw.channel,
        result,
        (auto_actions) => ({ auto_actions }),
      ),
    );
  }

  // 忘却の画面（UI-10、ADR 0183）と保存してよい記憶の種類の設定（ADR 0191）。一覧はロック解除済み、計画・実行・設定の変更は
  // ロック解除済みの画面操作（前面）。実行は OS の確認
  // ダイアログを 1 回挟む（#confirm）。どちらも中枢の記録を消すだけで外部へは送らないので、この端末の入出力の停止中も
  // 受け付ける。ロック・切断をまたいだ値は渡さない。
  async handleMemoryIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      (raw.channel !== 'desktop.memories_list' &&
        raw.channel !== 'desktop.forget_plan' &&
        raw.channel !== 'desktop.forget_execute' &&
        raw.channel !== 'desktop.memory_settings_change')
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    const result =
      raw.channel === 'desktop.memories_list'
        ? await this.#memories.list()
        : raw.channel === 'desktop.forget_plan'
          ? await this.#memories.plan(raw.payload.ref)
          : raw.channel === 'desktop.memory_settings_change'
            ? await this.#memories.changeSettings(
                raw.payload.settings_ref,
                raw.payload.allowed_kinds,
              )
            : await this.#memories.execute(raw.payload.ref);
    return this.#withinGeneration(
      generation,
      this.#operationOutcome(
        raw.request_id,
        raw.channel,
        result,
        (memories) => ({ memories }),
      ),
    );
  }

  // 保存モードの切り替え（UI-05 の段階 6、ADR 0189）。ロック解除済みの本人の画面操作（前面）だけ。中枢の保存の範囲を
  // 変えるだけで外部へは送らないので、この端末の入出力の停止中も受け付ける（記録しないモードに入るのを止めない）。
  // 中枢へは画面操作として送る。結果が分からなければ送り直さずに読み直す。受け付けたら、従来の窓の会話を次の発言で
  // 作り直す（区切りの世代が進むため。OperationBridge が保存モードの違いで作り直す）。ロック・切断をまたいだ結果は渡さない。
  async handleStorageModeIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      raw.channel !== 'desktop.storage_mode_change'
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    const result = await this.#storage.change(raw.payload.storage_mode);
    if (result.ok) this.#operations.resetSession();
    return this.#withinGeneration(
      generation,
      this.#operationOutcome(
        raw.request_id,
        raw.channel,
        result,
        (storage_mode) => ({ storage_mode }),
      ),
    );
  }

  // 区切りの指示「話を区切る」（UI-05 の段階 2-ii、ADR 0205）。ロック解除済みの本人の画面操作（前面）だけ。中枢の区切りを
  // 変えるだけで外部へは送らないので、この端末の入出力の停止中も受け付ける。中枢へは画面操作として 1 回だけ送り、結果が
  // 分からなければ送り直さない。受け付けたら従来の窓の会話を次の発言で作り直す（OperationBridge）。ロック・切断をまたいだ
  // 結果は渡さない。記録しない区切りの間は中枢が断る（core_rejected）。
  async handleSegmentIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      raw.channel !== 'desktop.segment_start'
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    const result = await this.#operations.startSegment();
    if (!result.ok) this.#log(`segment_start_${result.reason}`);
    return this.#withinGeneration(
      generation,
      this.#operationOutcome(raw.request_id, raw.channel, result, () => ({})),
    );
  }

  // 流れの表示先の移動「このPCに出す」（UI-05 の段階 5、ADR 0193）。ロック解除済みの本人の画面操作（前面）だけ。中枢の表示先の
  // 記録を変えるだけで外部へは送らないので、この端末の入出力の停止中も受け付ける（停止中の端末へ移すことは中枢が断る）。
  // キャンバス表示の組み立て（表示のリースを取る組み立て）だけ。従来の窓は表示のリースを取らないので、移すと他の端末の表示だけが
  // 消える（U473）。中枢へは画面操作として 1 回だけ送り、結果が分からなければ送り直さずに読み直す。受け付けたら、失っていた表示の
  // リースを待たずに取り直す。ロック・切断をまたいだ結果は渡さない。
  async handleDisplayHandoffIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      raw.channel !== 'desktop.display_handoff'
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    // 表示のリースを取らない組み立てでは、移せない（表示先を移しても、この端末は表示のリースを取らず、他の端末の表示だけが消える）。
    if (this.#display === null)
      return this.#reject(raw.request_id, raw.channel, 'invalid_request');
    const generation = this.#viewGeneration;
    // 続けて押された（移動の途中）: 2 つ目は送らず、1 つ目と同じ結果を返す（「移せませんでした」を出さない）。
    let pending = this.#handoffInFlight;
    if (pending === null) {
      // 表示のリースを取る条件が揃っていないとき。キャンバスの窓が隠れているだけなら、「ここに表示する」意図なので
      // canvas_summon と同じ処理で前に出してから移す（出すと表示のリースを取る）。停止中など、ほかの理由で揃っていない
      // ときは、移すと他の端末の表示だけが消えるので、中枢へ送らずに断る。
      if (this.#displayLeaseContext() === null) {
        const hiddenOnly = this.#displayLeaseBlockedOnlyByWindow();
        if (!hiddenOnly || this.#options.summonCanvas === undefined)
          return this.#reject(raw.request_id, raw.channel, 'core_rejected');
        this.#options.summonCanvas();
      }
      pending = this.#route.handoff().finally(() => {
        this.#handoffInFlight = null;
      });
      this.#handoffInFlight = pending;
    }
    const result = await pending;
    // 移った: 失っていた表示のリースを待たずに取り直す。取れたら今の記述を読む（取り直しの経路は段階 4 のまま）。
    if (result.ok) this.#display.retryNow();
    return this.#withinGeneration(
      generation,
      this.#operationOutcome(
        raw.request_id,
        raw.channel,
        result,
        (handoff_state) => ({ handoff_state }),
      ),
    );
  }

  // 家計簿の月ごとの合計と 1 か月の記録（ロック解除済み）・分類の変更と削除（ロック解除済みの画面操作。前面）（ADR 0162）。
  // 変更と削除は中枢へ記録するだけで外部へ送らないので、この端末の入出力の停止中も受け付ける。ロック・切断をまたいだ
  // 値は渡さない。
  async handleHouseholdIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      (raw.channel !== 'desktop.household_view' &&
        raw.channel !== 'desktop.household_category' &&
        raw.channel !== 'desktop.household_delete' &&
        raw.channel !== 'desktop.household_intake' &&
        raw.channel !== 'desktop.household_import' &&
        raw.channel !== 'desktop.household_budget' &&
        raw.channel !== 'desktop.household_add' &&
        raw.channel !== 'desktop.household_edit' &&
        raw.channel !== 'desktop.household_export' &&
        raw.channel !== 'desktop.household_receipt_setting' &&
        raw.channel !== 'desktop.household_receipt_read' &&
        raw.channel !== 'desktop.household_bill_delete')
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    // レシートの写真の読み取り（ADR 0177）。結果は家計簿の表示ではなく候補なので、別の形で返す。写真を選ぶ間・縮める間に
    // ロック・入出力の停止があれば送らない。
    if (raw.channel === 'desktop.household_receipt_read') {
      const read = await this.#household.readReceipt(
        this.#options.pickReceiptImage ?? (() => Promise.resolve(null)),
        this.#options.receiptImageCodec ?? null,
        () =>
          this.#lockState === 'unlocked' &&
          desktopInputPermitted(this.#options.ioState?.() ?? ioState),
      );
      return this.#withinGeneration(
        generation,
        this.#operationOutcome(
          raw.request_id,
          raw.channel,
          read,
          (receipt) => ({
            receipt,
          }),
        ),
      );
    }
    const result =
      raw.channel === 'desktop.household_view'
        ? await this.#household.show(raw.payload.month)
        : raw.channel === 'desktop.household_category'
          ? await this.#household.category(
              raw.payload.ref,
              raw.payload.category,
            )
          : raw.channel === 'desktop.household_delete'
            ? await this.#household.remove(raw.payload.ref)
            : raw.channel === 'desktop.household_bill_delete'
              ? await this.#household.removeBill(raw.payload.ref)
              : raw.channel === 'desktop.household_intake'
                ? await this.#household.intake(raw.payload.mail_intake)
                : raw.channel === 'desktop.household_import'
                  ? await this.#household.importExport(
                      this.#options.pickHouseholdExport ??
                        (() => Promise.resolve(null)),
                    )
                  : raw.channel === 'desktop.household_budget'
                    ? await this.#household.budget(raw.payload.items)
                    : raw.channel === 'desktop.household_add'
                      ? await this.#household.add(raw.payload.entry)
                      : raw.channel === 'desktop.household_export'
                        ? await this.#household.exportCsv(
                            raw.payload.from,
                            raw.payload.to,
                            this.#options.saveHouseholdExport ??
                              (() => Promise.resolve('cancelled')),
                          )
                        : raw.channel === 'desktop.household_receipt_setting'
                          ? await this.#household.receiptSetting(
                              raw.payload.receipt_reading,
                              this.#options.confirmReceiptSetting ??
                                (() => Promise.resolve(false)),
                            )
                          : await this.#household.edit(
                              raw.payload.ref,
                              raw.payload.entry,
                            );
    return this.#withinGeneration(
      generation,
      this.#operationOutcome(
        raw.request_id,
        raw.channel,
        result,
        (household) => ({ household }),
      ),
    );
  }

  // 連携の接続の一覧と取得範囲の変更（B08-02 P3・B09-05、ADR 0142）と選べる対象の読み取り（ADR 0145。ロック解除済みの
  // 画面操作）。一覧はロック解除済み、変更はロック解除済みの
  // 画面操作（前面）。対象の選択は中枢の画面で行う（設計 01 接続・端末、ADR 0086・0089）ので、中枢の画面の端末で
  // なければ hub_screen_required で断る。ロック・切断をまたいだ一覧は渡さない。
  async handleConnectionsIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      (raw.channel !== 'desktop.connections_list' &&
        raw.channel !== 'desktop.connection_targets_update' &&
        raw.channel !== 'desktop.connection_targets_discover')
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    if (this.#hubScreen === null) await this.#probeHubScreen();
    if (this.#hubScreen !== true)
      return this.#reject(raw.request_id, raw.channel, 'hub_screen_required');
    const result =
      raw.channel === 'desktop.connections_list'
        ? await this.#connections.list()
        : raw.channel === 'desktop.connection_targets_discover'
          ? await this.#connections.discover(raw.payload.ref)
          : await this.#connections.updateTargets(
              raw.payload.ref,
              raw.payload.targets,
            );
    return this.#withinGeneration(
      generation,
      this.#operationOutcome(
        raw.request_id,
        raw.channel,
        result,
        (connections) => ({ connections }),
      ),
    );
  }

  // キャンバスのユーザーの操作（UI-06、ADR 0032）。受付の規則は ロック解除済み・前面（画面操作）→ キャンバスが前に出ている
  // → 入出力が止まっていない の順。中枢へ操作を記録し、当てた後の版を返す。古い版への操作で物が変わっていれば
  // canvas_conflict（記述を取り直す）。送った後に世代（ロック・停止・切断）が変わったら結果不明にする（自動では送り直さない）。
  async handleCanvasIpc(
    ipcChannel: string,
    raw: unknown,
    sender: DesktopIpcSender,
    ioState: DesktopIoState,
  ): Promise<ConnectionIpcOutcome> {
    const contract = this.#options.contract;
    if (
      !contract.isRequest(raw) ||
      raw.channel !== ipcChannel ||
      (raw.channel !== 'desktop.canvas_user_op' &&
        raw.channel !== 'desktop.canvas_content')
    )
      return this.#reject(
        echoRequestId(raw),
        echoChannel(raw, ipcChannel),
        'invalid_request',
      );
    const admission = admitDesktopRequest(raw.channel, null, ioState, sender);
    if (!admission.ok)
      return this.#reject(raw.request_id, raw.channel, admission.reason);
    // 動かす・閉じるなどは前に出ている間だけ。物の中身の読み取りは後ろにある間も受け付ける（描いている物の中身を取る）が、
    // メールの本文を開くのは本人の操作なので前に出ているときだけ。
    const needsFront =
      raw.channel === 'desktop.canvas_user_op' || raw.payload.open_ref !== null;
    if (needsFront && this.#options.canvasFront?.() !== true)
      return this.#reject(
        raw.request_id,
        raw.channel,
        'screen_operation_required',
      );
    if (!desktopInputPermitted(ioState))
      return this.#reject(raw.request_id, raw.channel, 'input_stopped');
    if (this.#options.canvasMode !== true)
      return this.#reject(raw.request_id, raw.channel, 'invalid_request');
    const connection = this.#connection;
    if (
      connection === null ||
      this.#registration !== 'registered' ||
      connection.state.phase !== 'live'
    )
      return this.#reject(raw.request_id, raw.channel, 'not_connected');
    const generation = this.#viewGeneration;
    if (raw.channel === 'desktop.canvas_content') {
      // 物の中身（UI-07）。読み取りだけなので、世代が変わったら中身を渡さず、ロック中なら device_locked にする。
      const content = await this.#canvas.content(
        raw.payload.item_id,
        raw.payload.expected_canvas_revision,
        raw.payload.open_ref,
      );
      const stale = this.#staleReason(generation);
      if (stale !== null)
        return this.#reject(raw.request_id, raw.channel, stale);
      return this.#operationOutcome(
        raw.request_id,
        raw.channel,
        content,
        (value) => ({ ...value }),
      );
    }
    const result = await this.#canvas.userOp(
      raw.payload.expected_canvas_revision,
      raw.payload.op,
    );
    if (generation !== this.#viewGeneration || this.#lockState !== 'unlocked')
      return this.#reject(raw.request_id, raw.channel, 'outcome_unknown');
    return this.#operationOutcome(
      raw.request_id,
      raw.channel,
      result,
      (revision) => ({ canvas_revision: revision }),
    );
  }

  // 操作の結果を応答にする。結果が分からない（outcome_unknown）はそのまま返す（自動では送り直さない）。
  #operationOutcome<T>(
    requestId: string,
    channel: DesktopIpcChannel,
    result: BridgeOutcome<T>,
    body: (value: T) => Record<string, unknown>,
  ): ConnectionIpcOutcome {
    if (!result.ok) return this.#reject(requestId, channel, result.reason);
    return this.#respond({
      request_id: requestId,
      channel,
      outcome: 'ok',
      ...body(result.value),
    } as DesktopIpcResponse);
  }

  // ロック・切断をまたいだ一覧・コードは返さない（またいだ変更の操作の結果も、表示の内容は渡さない）。
  #withinGeneration(
    generation: number,
    outcome: ConnectionIpcOutcome,
  ): ConnectionIpcOutcome {
    if (generation === this.#viewGeneration && this.#lockState === 'unlocked')
      return outcome;
    const response = outcome.response;
    if (response.outcome === 'rejected') return outcome;
    return this.#reject(
      response.request_id,
      response.channel,
      this.#lockState === 'unlocked' ? 'not_connected' : 'device_locked',
    );
  }

  // 世代が変わっていたら、その理由（ロック中なら device_locked、それ以外は not_connected）。変わっていなければ null。
  #staleReason(generation: number): DesktopIpcRejectReason | null {
    if (generation === this.#viewGeneration && this.#lockState === 'unlocked')
      return null;
    return this.#lockState === 'unlocked' ? 'not_connected' : 'device_locked';
  }

  // 本人の確認（OS の確認ダイアログ）。同時に 1 つまで。世代が進むと閉じて「送らない」。確認を出したときの
  // 接続範囲を返し、送る直前にもそれと一致するときだけ送る（bootstrap をやり直していれば送らない）。
  async #confirm(
    request: AdminConfirmRequest,
  ): Promise<{ readonly scope: string } | DesktopIpcRejectReason> {
    const scope = this.#connection?.state.commandScopeId ?? null;
    if (scope === null) return 'not_connected';
    const confirm = this.#options.confirmAdmin;
    if (confirm === undefined) return 'confirmation_declined';
    if (this.#confirmAbort !== null) return 'confirmation_pending';
    const generation = this.#viewGeneration;
    const controller = new AbortController();
    this.#confirmAbort = controller;
    let confirmed: boolean | 'not_shown';
    try {
      confirmed = await confirm(request, controller.signal);
    } catch {
      confirmed = false;
    } finally {
      if (this.#confirmAbort === controller) this.#confirmAbort = null;
    }
    if (generation !== this.#viewGeneration)
      return this.#lockState === 'unlocked' ? 'not_connected' : 'device_locked';
    // ウィンドウが隠れた・最小化された（前面でなくなった）ので閉じた。画面操作からやり直す。
    if (controller.signal.aborted) return 'screen_operation_required';
    // 確認を出せなかった（親の窓・パネルがない）。「やめる」を選んだのではないので、画面操作からやり直す。
    if (confirmed === 'not_shown') return 'screen_operation_required';
    if (this.#connection?.state.commandScopeId !== scope)
      return 'not_connected';
    return confirmed === true ? { scope } : 'confirmation_declined';
  }

  // 結果が分からなかった参照を、同じ種類の一覧で照合できるまで保留にする。
  // 返すのは保留を付けた時点の通し番号（画面にも渡し、同じ番号で保留を解く）。
  #hold(pane: 'claims' | 'devices', ref: string): number {
    const after = ++this.#listSeq[pane];
    this.#held[pane].set(ref, after);
    return after;
  }

  // 一覧（通し番号 seq）を反映した: それより前に結果が分かった保留だけを解く。
  #releaseHeld(pane: 'claims' | 'devices', seq: number): void {
    for (const [ref, after] of this.#held[pane])
      if (seq > after) this.#held[pane].delete(ref);
  }

  async #admin(
    raw: DesktopIpcRequest,
    connection: ClientConnection,
    generation: number,
  ): Promise<ConnectionIpcOutcome> {
    const requestId = raw.request_id;
    switch (raw.channel) {
      case 'desktop.claims_list':
        return this.#listClaims(requestId, raw.channel, generation);
      case 'desktop.devices_list':
        return this.#listDevices(requestId, raw.channel, generation);
      case 'desktop.claim_decide': {
        const claimId = this.#claimRefs.get(raw.payload.ref);
        const info = this.#claimInfo.get(raw.payload.ref);
        if (
          claimId === undefined ||
          info === undefined ||
          this.#held.claims.has(raw.payload.ref)
        )
          return this.#reject(requestId, raw.channel, 'entry_not_found');
        const confirmed = await this.#confirm({
          ...info,
          action: raw.payload.decision,
        });
        if (typeof confirmed === 'string')
          return this.#reject(requestId, raw.channel, confirmed);
        // これより前に始めた申請の一覧は古い（決めた申請を戻さない）。
        this.#listFloor.claims = ++this.#listSeq.claims;
        const outcome = await connection.request({
          method: 'POST',
          path: `/v1/pairing/claims/${encodeURIComponent(claimId)}/decision`,
          body: { decision: raw.payload.decision },
          screenOperation: true,
          scoped: true,
          expectedScopeId: confirmed.scope,
        });
        const failed = this.#adminFailure(outcome, 200);
        // 古い世代の処理は、今の世代の参照・順序の状態を進めない（応答も返さない）。
        const stale = this.#staleReason(generation);
        if (stale !== null) return this.#reject(requestId, raw.channel, stale);
        if (failed === 'outcome_unknown')
          return this.#unknown(
            requestId,
            raw.channel,
            this.#hold('claims', raw.payload.ref),
          );
        if (failed !== null) {
          this.#claimRefs.delete(raw.payload.ref);
          return this.#reject(requestId, raw.channel, failed);
        }
        this.#log(`hub_claim_decided:${raw.payload.decision}`);
        this.#claimRefs.delete(raw.payload.ref);
        // POST の最中に始めた一覧も古い（取り直しが失敗しても、この境目は保つ）。
        this.#listFloor.claims = ++this.#listSeq.claims;
        const claimsFloor = this.#listFloor.claims;
        return this.#afterApplied(
          requestId,
          await this.#listClaims(requestId, raw.channel, generation),
          claimsFloor,
        );
      }
      case 'desktop.device_revoke': {
        const deviceId = this.#deviceRefs.get(raw.payload.ref);
        const info = this.#deviceInfo.get(raw.payload.ref);
        if (
          deviceId === undefined ||
          info === undefined ||
          this.#held.devices.has(raw.payload.ref)
        )
          return this.#reject(requestId, raw.channel, 'entry_not_found');
        const confirmed = await this.#confirm(info);
        if (typeof confirmed === 'string')
          return this.#reject(requestId, raw.channel, confirmed);
        this.#listFloor.devices = ++this.#listSeq.devices;
        const outcome = await connection.request({
          method: 'POST',
          path: `/v1/devices/${encodeURIComponent(deviceId)}/revoke`,
          body: {},
          screenOperation: true,
          scoped: true,
          expectedScopeId: confirmed.scope,
        });
        const failed = this.#adminFailure(outcome, 200);
        const stale = this.#staleReason(generation);
        if (stale !== null) return this.#reject(requestId, raw.channel, stale);
        if (failed === 'outcome_unknown')
          return this.#unknown(
            requestId,
            raw.channel,
            this.#hold('devices', raw.payload.ref),
          );
        if (failed !== null)
          return this.#reject(requestId, raw.channel, failed);
        this.#deviceRefs.delete(raw.payload.ref);
        this.#log('hub_device_revoked');
        this.#listFloor.devices = ++this.#listSeq.devices;
        const devicesFloor = this.#listFloor.devices;
        return this.#afterApplied(
          requestId,
          await this.#listDevices(requestId, raw.channel, generation),
          devicesFloor,
        );
      }
      case 'desktop.pairing_open': {
        // 新しい端末のペアリングを始める。コードは本人が登録する端末に入力するための表示で、この応答にだけ入れる。
        const outcome = await connection.request({
          method: 'POST',
          path: '/v1/pairing/sessions',
          body: {},
          screenOperation: true,
          scoped: true,
        });
        const failed = this.#adminFailure(outcome, 201);
        if (failed !== null || outcome.kind !== 'response')
          return this.#reject(
            requestId,
            raw.channel,
            failed ?? 'not_connected',
          );
        // 2xx で本文が契約に合わなければ、ペアリングは始まった（前のコードは使えなくなった）かもしれない。
        // 外部の変更なので結果不明として扱い、自動では送り直さない。
        if (!this.#options.contract.valid('PairingSession', outcome.body)) {
          this.#log('hub_pairing_open_failed:outcome_unknown');
          return this.#reject(requestId, raw.channel, 'outcome_unknown');
        }
        const session = outcome.body as PairingSession;
        this.#log('hub_pairing_opened');
        return this.#respond({
          request_id: requestId,
          channel: raw.channel,
          outcome: 'ok',
          session: {
            pairing_code: session.pairing_code,
            certificate_fingerprint: session.certificate_fingerprint,
            expires_at: session.expires_at,
            hub_endpoint: {
              host: session.hub_endpoint.host,
              port: session.hub_endpoint.port,
            },
          },
        });
      }
      case 'desktop.home_status':
        return this.#homeStatus(requestId, raw.channel, generation);
      case 'desktop.home_register':
        return this.#homeRegister(
          requestId,
          raw.channel,
          raw.payload.ref,
          raw.payload.include_ssid,
          generation,
        );
      default:
        return this.#reject(requestId, raw.channel, 'invalid_request');
    }
  }

  async #listClaims(
    requestId: string,
    channel: 'desktop.claims_list' | 'desktop.claim_decide',
    generation: number,
  ): Promise<ConnectionIpcOutcome> {
    const connection = this.#connection;
    if (connection === null)
      return this.#reject(requestId, channel, 'not_connected');
    const seq = ++this.#listSeq.claims;
    const outcome = await connection.request({
      method: 'GET',
      path: '/v1/pairing/claims',
    });
    const failed = this.#adminFailure(outcome, 200, true);
    if (failed !== null || outcome.kind !== 'response')
      return this.#reject(requestId, channel, failed ?? 'not_connected');
    if (!this.#options.contract.valid('PairingClaimList', outcome.body))
      return this.#reject(requestId, channel, 'core_rejected');
    // 古い世代の一覧は、今の世代の参照・順序の状態を進めない。
    const staleClaims = this.#staleReason(generation);
    if (staleClaims !== null)
      return this.#reject(requestId, channel, staleClaims);
    // 後から始めた一覧・変更の操作に追い越された古い一覧では、参照も表示も戻さない。
    if (seq < this.#listFloor.claims)
      return this.#reject(requestId, channel, 'list_superseded');
    this.#listFloor.claims = seq;
    // 同じ申請には同じ参照を使う（取り直しの間に確認を開いていても参照が古くならない）。一覧から消えたものは捨てる。
    const previousClaims = this.#claimRefs;
    this.#claimRefs = new Map();
    this.#claimInfo = new Map();
    this.#releaseHeld('claims', seq);
    const claims = (outcome.body as PairingClaimList).claims.map((claim) => {
      const ref =
        refFor(previousClaims, claim.claim_id) ??
        this.#options.clock.newRequestId();
      this.#claimRefs.set(ref, claim.claim_id);
      this.#claimInfo.set(ref, {
        action: 'approve',
        deviceName: claim.device_name,
        platform: claim.platform,
        claimCheck: claim.claim_check,
        at: claim.claimed_at,
      });
      return {
        ref,
        device_name: claim.device_name,
        platform: claim.platform,
        claimed_at: claim.claimed_at,
        expires_at: claim.expires_at,
        claim_check: claim.claim_check,
      };
    });
    return this.#respond({
      request_id: requestId,
      channel,
      outcome: 'ok',
      claims,
      // 画面は届いた順ではなく、この番号で一覧の新旧を比べる。
      list_seq: seq,
    });
  }

  async #listDevices(
    requestId: string,
    channel: 'desktop.devices_list' | 'desktop.device_revoke',
    generation: number,
  ): Promise<ConnectionIpcOutcome> {
    const connection = this.#connection;
    if (connection === null)
      return this.#reject(requestId, channel, 'not_connected');
    const seq = ++this.#listSeq.devices;
    const outcome = await connection.request({
      method: 'GET',
      path: '/v1/devices',
    });
    const failed = this.#adminFailure(outcome, 200, true);
    if (failed !== null || outcome.kind !== 'response')
      return this.#reject(requestId, channel, failed ?? 'not_connected');
    if (!this.#options.contract.valid('DeviceList', outcome.body))
      return this.#reject(requestId, channel, 'core_rejected');
    const staleDevices = this.#staleReason(generation);
    if (staleDevices !== null)
      return this.#reject(requestId, channel, staleDevices);
    if (seq < this.#listFloor.devices)
      return this.#reject(requestId, channel, 'list_superseded');
    this.#listFloor.devices = seq;
    const self = connection.state.deviceId;
    const previousDevices = this.#deviceRefs;
    this.#deviceRefs = new Map();
    this.#deviceInfo = new Map();
    this.#releaseHeld('devices', seq);
    const devices = (outcome.body as DeviceList).devices.map((device) => {
      const thisDevice = device.device_id === self;
      // この端末と失効済みの端末には参照を作らない（画面から失効できない）。
      let ref: string | null = null;
      if (!thisDevice && device.revoked_at === null) {
        ref =
          refFor(previousDevices, device.device_id) ??
          this.#options.clock.newRequestId();
        this.#deviceRefs.set(ref, device.device_id);
        this.#deviceInfo.set(ref, {
          action: 'revoke',
          deviceName: device.device_name,
          platform: device.platform,
          claimCheck: null,
          at: device.registered_at,
        });
      }
      return {
        ref,
        device_name: device.device_name,
        platform: device.platform,
        hub_local: device.hub_local,
        this_device: thisDevice,
        registered_at: device.registered_at,
        last_seen_at: device.last_seen_at,
        revoked_at: device.revoked_at,
      };
    });
    return this.#respond({
      request_id: requestId,
      channel,
      outcome: 'ok',
      devices,
      list_seq: seq,
    });
  }

  // 自宅の登録の状態とこのマシンのネットワークの伏せた表示（B03-08）。中枢の登録の読み取りと指紋の読み取りを
  // 同時に行う。登録できる指紋なら参照を作る（前に見せた指紋と同じなら同じ参照。確認を開いている間に読み取り
  // 直しても参照が古くならない）。一覧と同じく、世代と要求の順を照合する（ADR 0026）。
  async #homeStatus(
    requestId: string,
    channel: 'desktop.home_status',
    generation: number,
  ): Promise<ConnectionIpcOutcome> {
    const connection = this.#connection;
    if (connection === null)
      return this.#reject(requestId, channel, 'not_connected');
    const seq = ++this.#homeSeq;
    const [outcome, reading] = await Promise.all([
      connection.request({
        method: 'GET',
        path: '/v1/home-network/registration',
      }),
      this.#readHubHome(),
    ]);
    // 古い世代（読み取りの間にロック・切断・bootstrap のやり直し）の読み取りは、参照・通し番号・境目を変えず、
    // 伏せた表示も返さない。
    const stale = this.#staleReason(generation);
    if (stale !== null) return this.#reject(requestId, channel, stale);
    if (connection !== this.#connection)
      return this.#reject(requestId, channel, 'not_connected');
    const failed = this.#adminFailure(outcome, 200, true);
    if (failed !== null || outcome.kind !== 'response')
      return this.#reject(requestId, channel, failed ?? 'not_connected');
    if (!this.#options.contract.valid('HomeRegistrationState', outcome.body))
      return this.#reject(requestId, channel, 'core_rejected');
    // 後から始めた読み取り・登録に追い越された古い読み取りでは、参照も表示も戻さない。
    if (seq < this.#homeFloor)
      return this.#reject(requestId, channel, 'list_superseded');
    this.#homeFloor = seq;
    // 結果が分からなかった登録の保留は、結果が分かった後に始めた読み取りでだけ解く。
    if (this.#homeHeld !== null && seq > this.#homeHeld) this.#homeHeld = null;
    const registration = (outcome.body as HomeRegistrationState).registration;
    this.#homeRegistration = registration;
    let ref: string | null = null;
    if (reading !== null && registrable(reading.fingerprint)) {
      const previous = this.#homeRef;
      ref =
        previous !== null &&
        sameFingerprint(previous.fingerprint, reading.fingerprint)
          ? previous.ref
          : this.#options.clock.newRequestId();
      this.#homeRef = { ref, fingerprint: reading.fingerprint };
    } else this.#homeRef = null;
    this.#homeShown = { seq, reading, ref };
    return this.#homeResponse(
      requestId,
      channel,
      registration,
      reading,
      ref,
      seq,
    );
  }

  // 画面で確かめた指紋を自宅として登録する（B03-08）。承認・失効と同じ OS の確認で本人に確かめ、参照の指紋と、
  // 確認の後に読み取り直した指紋が同じときだけ中枢へ送る（違う・読み取れなければ home_network_changed）。
  // 読み取りの間に切断・ロック・前面でなくなったら送らない。確認を出したときの接続範囲と違えば送らない。
  // includeSsid が false なら Wi-Fi 名（SSID）を送らずに登録する（中枢は SSID を比べない。本人の判断 2026-10-22）。
  // 結果が分からない（2xx で本文が契約に合わないときを含む）なら outcome_unknown で、自動では送り直さず、
  // 結果が分かった後に始めた読み取りまで登録させない。
  async #homeRegister(
    requestId: string,
    channel: 'desktop.home_register',
    ref: string,
    includeSsid: boolean,
    generation: number,
  ): Promise<ConnectionIpcOutcome> {
    const connection = this.#connection;
    if (connection === null)
      return this.#reject(requestId, channel, 'not_connected');
    const pending = this.#homeRef;
    if (pending === null || pending.ref !== ref || this.#homeHeld !== null)
      return this.#reject(requestId, channel, 'entry_not_found');
    // 本人の確認（承認・失効と同じ OS の確認ダイアログ。「やめる」が既定。ロック・切断・bootstrap のやり直し・
    // ウィンドウが隠れたときに閉じる。本人の判断 2026-10-22）。出すのは伏せた値だけ。
    const confirmed = await this.#confirm(
      homeConfirmRequest(
        pending.fingerprint,
        includeSsid,
        this.#homeRegistration,
      ),
    );
    if (typeof confirmed === 'string')
      return this.#reject(requestId, channel, confirmed);
    // これより前に始めた読み取りは古い（登録の前の表示・参照を戻さない）。
    const started = ++this.#homeSeq;
    this.#homeFloor = started;
    // 確認の後に始めた読み取りの値と比べる（進行中の読み取りに相乗りしない）。
    const reading = await this.#readHubHome(true);
    const staleRead = this.#staleReason(generation);
    if (staleRead !== null) return this.#reject(requestId, channel, staleRead);
    if (connection !== this.#connection)
      return this.#reject(requestId, channel, 'not_connected');
    // 前面でなくなったら送らない。参照は残す（前面に戻して、もう一度押せる）。
    if (this.#options.windowFocused?.() === false)
      return this.#reject(requestId, channel, 'screen_operation_required');
    if (
      reading === null ||
      !sameFingerprint(reading.fingerprint, pending.fingerprint)
    ) {
      // 画面は読み取り直してから、もう一度確かめる（古い参照では送らない）。
      if (this.#homeRef === pending) this.#homeRef = null;
      this.#log(reading === null ? 'hub_home_unreadable' : 'hub_home_changed');
      return this.#reject(requestId, channel, 'home_network_changed');
    }
    const outcome = await connection.request({
      method: 'PUT',
      path: '/v1/home-network/registration',
      body: {
        gateway_mac: pending.fingerprint.gateway_mac,
        subnet: pending.fingerprint.subnet,
        ssid: includeSsid ? pending.fingerprint.ssid : null,
      },
      screenOperation: true,
      scoped: true,
      expectedScopeId: confirmed.scope,
    });
    const failed = this.#adminFailure(outcome, 200);
    // 古い世代の処理は、今の世代の参照・通し番号・境目・保留を変えない（応答も返さない）。
    const stale = this.#staleReason(generation);
    if (stale !== null) return this.#reject(requestId, channel, stale);
    if (failed !== null || outcome.kind !== 'response') {
      this.#log(`hub_home_register_failed:${failed ?? 'not_connected'}`);
      if (failed === 'outcome_unknown') {
        this.#homeHeld = ++this.#homeSeq;
        return this.#unknown(requestId, channel, this.#homeHeld);
      }
      return this.#reject(requestId, channel, failed ?? 'not_connected');
    }
    // 2xx で本文が契約に合わなければ、登録は反映されたかもしれない（外部の変更）。結果不明として扱う。
    if (!this.#options.contract.valid('HomeRegistration', outcome.body)) {
      this.#log('hub_home_register_failed:outcome_unknown');
      this.#homeHeld = ++this.#homeSeq;
      return this.#unknown(requestId, channel, this.#homeHeld);
    }
    this.#log(
      `hub_home_registered:${includeSsid && pending.fingerprint.ssid !== null ? 'with_ssid' : 'without_ssid'}`,
    );
    // 登録の最中に始めた読み取りも古い（登録の前の登録の状態を戻さない）。
    const floor = ++this.#homeSeq;
    this.#homeFloor = floor;
    this.#homeRegistration = outcome.body as HomeRegistration;
    // 登録の最中に、登録の前の読み取りより新しい読み取りを画面へ返していたら、その表示と参照を返す（画面は
    // 通し番号で比べて表示をまるごと置き換えるので、新しい読み取りを古い読み取りで戻さない）。
    const shown = this.#homeShown;
    const newer = shown !== null && shown.seq > started ? shown : null;
    const shownReading = newer === null ? reading : newer.reading;
    const shownRef = newer === null ? pending.ref : newer.ref;
    this.#homeShown = { seq: floor, reading: shownReading, ref: shownRef };
    return this.#homeResponse(
      requestId,
      channel,
      outcome.body as HomeRegistration,
      shownReading,
      shownRef,
      floor,
    );
  }

  #homeResponse(
    requestId: string,
    channel: 'desktop.home_status' | 'desktop.home_register',
    registration: HomeRegistration | null,
    reading: HubHomeReading | null,
    ref: string | null,
    seq: number,
  ): ConnectionIpcOutcome {
    return this.#respond({
      request_id: requestId,
      channel,
      outcome: 'ok',
      list_seq: seq,
      home: {
        registration,
        observation:
          reading === null
            ? null
            : maskHomeObservation(
                reading.fingerprint,
                reading.unavailable,
                ref,
                new Date(reading.collectedAt).toISOString(),
              ),
      },
    });
  }

  // 指紋の収集を始める（進行中の収集があれば、それを返す）。
  #startHomeCollect(): Promise<HomeObservation | 'failed'> {
    const running = this.#homeCollect;
    // 呼ぶ側（#readHubHome）は、世代の違う収集が終わるのを待ってから呼ぶ。
    if (running !== null) return running.promise;
    const generation = this.#viewGeneration;
    let started: Promise<HomeObservation | 'failed'>;
    try {
      started = this.#options.collectHome().catch(() => 'failed' as const);
    } catch {
      started = Promise.resolve('failed' as const);
    }
    const tracked: Promise<HomeObservation | 'failed'> = started.finally(() => {
      if (this.#homeCollect?.promise === tracked) this.#homeCollect = null;
    });
    this.#homeCollect = { generation, promise: tracked };
    return tracked;
  }

  // このマシンの指紋を読み取る。同時の要求は進行中の収集を待つ。HOME_COLLECT_TIMEOUT_MS で見限る（コマンドは
  // 止めない）。fresh なら、進行中の収集が終わるのを待ってから新しく 1 回読む（登録の直前の読み取り直し）。
  // 失敗・時間切れ・どの要素も取れないときは null（値は記録しない）。
  async #readHubHome(fresh = false): Promise<HubHomeReading | null> {
    let cancel: () => void = () => undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      cancel = this.#options.clock.setTimer(
        this.#options.homeCollectTimeoutMs ?? HOME_COLLECT_TIMEOUT_MS,
        () => resolve('timeout'),
      );
    });
    let observation: HomeObservation | 'timeout' | 'failed' | null = null;
    try {
      // 新しく読む（fresh）ときは進行中の収集に相乗りせず、終わるのを待ってから集め直す。世代の違う（ロック・切断の
      // 前に始めた）収集も、終わるのを待って結果を捨てる（収集は重ねて起動しない）。
      let mustWait = fresh;
      for (;;) {
        const running = this.#homeCollect;
        if (
          running === null ||
          (!mustWait && running.generation === this.#viewGeneration)
        )
          break;
        const waited = await Promise.race([
          running.promise.then(() => 'settled' as const),
          timeout,
        ]);
        if (waited === 'timeout') {
          observation = 'timeout';
          break;
        }
        mustWait = false;
      }
      observation ??= await Promise.race([this.#startHomeCollect(), timeout]);
    } catch {
      observation = 'failed';
    } finally {
      cancel();
    }
    if (observation === 'timeout' || observation === 'failed') {
      this.#log(`hub_home_read_${observation}`);
      return null;
    }
    const fingerprint = sanitizeFingerprint(observation, (name, value) =>
      this.#options.contract.valid(name, value),
    );
    if (
      fingerprint.gateway_mac === null &&
      fingerprint.subnet === null &&
      fingerprint.ssid === null
    ) {
      this.#log('hub_home_read_empty');
      return null;
    }
    return {
      fingerprint,
      unavailable: observation.unavailable ?? [],
      collectedAt: this.#options.clock.now(),
    };
  }

  // 承認・拒否・失効は適用できたが、その後の一覧の取り直しだけが失敗したときは、拒否ではなく
  // 「適用した・一覧は古い」（list_refreshed: false）として返す（CR-L2）。
  // floor は変更の結果が分かった時点の境目（画面もこれより前の番号の一覧を反映しない）。
  #afterApplied(
    requestId: string,
    outcome: ConnectionIpcOutcome,
    floor: number,
  ): ConnectionIpcOutcome {
    const response = outcome.response;
    if (
      response.outcome !== 'rejected' ||
      (response.channel !== 'desktop.claim_decide' &&
        response.channel !== 'desktop.device_revoke')
    )
      return outcome;
    this.#log('hub_list_refresh_failed_after_apply');
    return this.#respond({
      request_id: requestId,
      channel: response.channel,
      outcome: 'ok',
      list_refreshed: false,
      list_seq: floor,
    });
  }

  // 結果が分からなかった: 保留を付けた時点の通し番号を添える（画面はそれより後の同じ種類の一覧で保留を解く）。
  #unknown(
    requestId: string,
    channel:
      | 'desktop.claim_decide'
      | 'desktop.device_revoke'
      | 'desktop.home_register',
    after: number,
  ): ConnectionIpcOutcome {
    return this.#respond({
      request_id: requestId,
      channel,
      outcome: 'rejected',
      reason: 'outcome_unknown',
      list_seq: after,
    });
  }

  // 中枢の画面の操作の結果の分類。null は成功。read は一覧（送れなかった・分からないは未接続として扱う）。
  #adminFailure(
    outcome: Awaited<ReturnType<ClientConnection['request']>>,
    okStatus: number,
    read = false,
  ): DesktopIpcRejectReason | null {
    if (outcome.kind === 'not_sent') return 'not_connected';
    if (outcome.kind === 'unknown')
      return read ? 'not_connected' : 'outcome_unknown';
    if (outcome.status === okStatus) return null;
    if (
      outcome.status === 403 &&
      errorCodeOf(outcome.body) === 'hub_screen_required'
    ) {
      this.#hubScreen = false;
      this.#options.onChange();
      return 'hub_screen_required';
    }
    return 'core_rejected';
  }

  // 今キャンバスの窓へ渡している記述（読み込み直した窓へ送る。キャンバスのモード以外は null）。
  canvasView(): DesktopCanvasView | null {
    return this.#options.canvasMode === true ? this.#canvas.view : null;
  }

  // 読み込み直したキャンバスの窓へ送る通知（記述か、描かない理由つきの空）。送る物がなければ null。
  canvasNotification(): CanvasChangedNotification | null {
    if (this.#options.canvasMode !== true) return null;
    const view = this.#canvas.view;
    const withheld = this.#canvas.withheld;
    if (view !== null)
      return { channel: 'desktop.canvas_changed', canvas: view };
    if (withheld !== null)
      return {
        channel: 'desktop.canvas_changed',
        canvas: null,
        withheld_reason: withheld,
      };
    return null;
  }

  // 試験用: 表示のリースの状態（取らない組み立てでは null）。
  get displayLeaseState(): DisplayLeaseState | null {
    return this.#display?.state ?? null;
  }

  // 表示のリースを取る条件（ADR 0188）: キャンバスの窓が隠れていない・ロック解除済み・入出力が止まっていない・中枢に接続中で、
  // 中枢の事実（端末 ID・起動 ID・接続範囲・中枢の入出力の世代）が揃っている。
  #displayLeaseContext(): DisplayLeaseContext | null {
    if (this.#canvas.hidden || this.#lockState !== 'unlocked') return null;
    const io = this.#options.ioState?.() ?? null;
    if (io !== null && !desktopInputPermitted(io)) return null;
    const state = this.#connection?.state ?? null;
    if (
      state === null ||
      state.phase !== 'live' ||
      state.deviceId === null ||
      state.coreInstanceId === null ||
      state.commandScopeId === null ||
      state.ioEpoch === null
    )
      return null;
    return {
      deviceId: state.deviceId,
      coreInstanceId: state.coreInstanceId,
      commandScopeId: state.commandScopeId,
      ioEpoch: state.ioEpoch,
    };
  }

  // 表示のリースを取る条件が揃っていないのが、キャンバスの窓が隠れているためだけか（ロック解除済み・入出力が止まって
  // いない・中枢に接続中で事実が揃っている）。
  #displayLeaseBlockedOnlyByWindow(): boolean {
    if (!this.#canvas.hidden || this.#lockState !== 'unlocked') return false;
    const io = this.#options.ioState?.() ?? null;
    if (io !== null && !desktopInputPermitted(io)) return false;
    const state = this.#connection?.state ?? null;
    return (
      state !== null &&
      state.phase === 'live' &&
      state.deviceId !== null &&
      state.coreInstanceId !== null &&
      state.commandScopeId !== null &&
      state.ioEpoch !== null
    );
  }

  // 表示のリースの更新を送る。本文は要求 ID・接続範囲を自分で持つ（ClientConnection の scoped で置き換えない）。送った時点の
  // 接続範囲と違えば送らない。200 で契約（LeaseRenewalResponse）に合う応答だけを返し、それ以外は結果が分からない（null）。
  async #renewDisplayLease(
    body: Record<string, unknown>,
  ): Promise<DisplayLeaseResponse | null> {
    const connection = this.#connection;
    const scope = body['command_scope_id'];
    if (connection === null || typeof scope !== 'string') return null;
    const outcome = await connection.request({
      method: 'POST',
      path: '/v1/leases/renew',
      body,
      expectedScopeId: scope,
    });
    if (outcome.kind !== 'response') return null;
    if (
      outcome.status !== 200 ||
      !this.#options.contract.valid('LeaseRenewalResponse', outcome.body)
    ) {
      this.#log(`display_lease_renew_failed:${outcome.status}`);
      return null;
    }
    return outcome.body as DisplayLeaseResponse;
  }

  #displayLeaseChanged(state: DisplayLeaseState): void {
    this.#log(`display_lease:${state}`);
    this.#canvas.displayChanged(state);
    // 取れた・失った: 中枢の表示先を読み直す（別の端末へ移されたか。未決定のときの表示先の値も変わる。ADR 0193）。
    if (state === 'held' || state === 'lost') void this.#route.refresh();
    this.#route.leaseChanged();
  }

  // 入出力の状態（停止・io_epoch）が変わった（Electron の層が呼ぶ）。停止・世代の変化ではキャンバスの記述を捨て、再開
  // したら取り直す（キャンバスのモードだけ）。
  ioStateChanged(): void {
    if (this.#options.canvasMode === true) this.#canvas.ioChanged();
    // 停止中は表示のリースを取らない。再開したら取り直す（ADR 0188）。
    this.#display?.update();
    // 入出力を止めたら、中枢へ送っている途中のレシートの写真の読み取りを止める（ADR 0177 の追補）。
    const io = this.#options.ioState?.();
    if (io !== undefined && !desktopInputPermitted(io))
      this.#household.stopReceipt();
  }

  // キャンバスの窓そのものが隠れた（hide・最小化。Electron の層が呼ぶ。UI-07）。画面が持つ本文と、main の参照・取っている途中の
  // 答えを捨てる（取得の世代を進め、画面へ空を通知する）。隠れている間は、版の知らせ・再接続・ロックの解除があっても取らない。
  // 後ろにあるが表示している間は呼ばない。表示し直したら canvasShown で今の記述を取り直す。
  canvasHidden(): void {
    if (this.#options.canvasMode === true) this.#canvas.hide();
    // 隠れている間は表示のリースを更新しない（ADR 0188）。
    this.#display?.update();
  }

  // キャンバスの窓が表示し直された（show・restore）。隠れていたなら、取れるようにして今の記述を取り直す。
  canvasShown(): void {
    if (this.#options.canvasMode === true) this.#canvas.show();
    // 見えたら表示のリースを取り直し、取れたら今の記述を取る（ADR 0188）。
    this.#display?.update();
  }

  // キャンバスの窓が通知を受け取る準備を終えた。今の記述を送り直す（なければ取り直す）。
  canvasSubscribed(): void {
    if (this.#options.canvasMode === true) this.#canvas.resend();
  }

  // 試験用: 進行中のキャンバスの取得がすべて終わるまで待つ。
  canvasIdle(): Promise<void> {
    return this.#canvas.idle();
  }

  // キャンバスの記述をキャンバスの窓へ通知する。送る前に契約で確かめる（形式に合わなければ送らず捨てる）。
  #publishCanvas(
    canvas: DesktopCanvasView | null,
    withheld?: CanvasWithheldReason,
  ): void {
    if (this.#options.canvasMode !== true) return;
    const notification: CanvasChangedNotification =
      canvas === null && withheld !== undefined
        ? {
            channel: 'desktop.canvas_changed',
            canvas: null,
            withheld_reason: withheld,
          }
        : { channel: 'desktop.canvas_changed', canvas };
    if (this.#options.contract.notificationErrors(notification).length > 0) {
      this.#log('canvas_notification_invalid');
      return;
    }
    this.#options.onCanvas?.(notification);
  }

  // 予算の利用状況と予算保留を読み直す（接続・ロック解除・パネルを出したとき・一定の間隔。B07-05、ADR 0039）。
  // 読めた値だけを反映し、画面に出す値が変わったときだけ知らせる。次の読み取りを予約する。
  async refreshBudget(): Promise<void> {
    this.#cancelBudgetPoll();
    const connection = this.#connection;
    if (
      connection === null ||
      connection.state.phase !== 'live' ||
      this.#lockState !== 'unlocked'
    )
      return;
    await this.#budget.refresh();
    // 読んでいる間に切断・ロックしていれば、次を予約しない（自動で読まない設定でも予約しない）。
    if (
      this.#options.budgetAuto !== false &&
      this.#connection === connection &&
      connection.state.phase === 'live' &&
      this.#lockState === 'unlocked' &&
      this.#started
    ) {
      // 読み取りが重なっても、次の予約は常に 1 つ（予約の直前に前の予約を取り消す）。
      this.#cancelBudgetPoll();
      this.#budgetPoll = this.#options.clock.setTimer(
        BUDGET_POLL_INTERVAL_MS,
        () => {
          this.#budgetPoll = null;
          void this.refreshBudget();
        },
      );
    }
  }

  #cancelBudgetPoll(): void {
    this.#budgetPoll?.();
    this.#budgetPoll = null;
  }

  // 表示している確認を閉じて「送らない」にする（ウィンドウが隠れた・最小化されたとき。Electron の層が呼ぶ）。
  // 表示の権限の世代は進めない（参照・一覧は残し、前面に戻して押し直せる）。
  closeConfirm(): void {
    this.#confirmAbort?.abort();
    this.#confirmAbort = null;
  }

  // 表示の権限の世代を進め、表示している確認を閉じる。
  #bumpGeneration(): void {
    this.#viewGeneration += 1;
    this.#operations.reset();
    this.#budget.reset();
    this.#cancelBudgetPoll();
    this.#candidates.reset();
    this.#autoActions.reset();
    this.#memories.reset();
    this.#household.reset();
    this.#connections.reset();
    this.#canvas.reset();
    this.#storage.reset();
    this.#route.reset();
    this.#private.reset();
    this.#confirmAbort?.abort();
    this.#confirmAbort = null;
  }

  #disconnect(): void {
    this.#bumpGeneration();
    this.#held.claims.clear();
    this.#held.devices.clear();
    this.#hubScreen = null;
    this.#cancelProbeRetry();
    this.#probeRetries = 0;
    this.#claimRefs.clear();
    this.#deviceRefs.clear();
    this.#homeRef = null;
    this.#homeHeld = null;
    this.#homeShown = null;
    this.#reporter?.stop();
    this.#reporter = null;
    this.#connection?.stop();
    this.#connection = null;
  }

  // 「忘却台帳が進んだ」知らせ（ForgetLedgerNotice）を受けたとき。中枢の購読の notice から呼ぶ（UI-05 の段階 3、ADR 0187。
  // U403）。形が違えば捨て、知らせの head をもう保存していれば何も取らない。
  forgetLedgerNotice(raw: unknown): Promise<void> {
    return this.#ledger?.notice(raw) ?? Promise.resolve();
  }

  // 試験用: 忘却台帳の複製の状態（head・残した理由のコード。台帳の中身は持たない）。
  get forgetLedgerState(): ForgetLedgerSyncState | null {
    return this.#ledger?.state ?? null;
  }

  // 試験用: 進行中の忘却台帳の同期が終わるまで待つ。
  async forgetLedgerIdle(): Promise<void> {
    await this.#ledger?.idle();
  }

  // 忘却台帳の同期の要求。送った後に接続が替わっていたら（切断・登録し直し）、応答を使わない。
  async #ledgerRequest(
    body: Readonly<Record<string, unknown>>,
  ): Promise<LedgerSyncRequestOutcome> {
    const connection = this.#connection;
    if (connection === null) return { kind: 'not_sent' };
    const outcome = await connection.request({
      method: 'POST',
      path: '/v1/forget-ledger/sync',
      body,
    });
    if (this.#connection !== connection) return { kind: 'not_sent' };
    return outcome.kind === 'not_sent' ? { kind: 'not_sent' } : outcome;
  }

  // 試験用: 接続の状態機械（命令の送信を確かめる）。トークンは含まない。
  get connection(): ClientConnection | null {
    return this.#connection;
  }

  // 試験用: 進行中の自宅の指紋の報告が終わるまで待つ。
  async homeReportIdle(): Promise<void> {
    await this.#reporter?.idle();
  }

  async #collectHome(): Promise<HomeFingerprint> {
    let observation: HomeObservation;
    try {
      observation = await this.#options.collectHome();
    } catch {
      observation = { gateway_mac: null, subnet: null, ssid: null };
    }
    return sanitizeFingerprint(observation, (name, value) =>
      this.#options.contract.valid(name, value),
    );
  }

  #reject(
    requestId: string | null,
    channel: DesktopIpcChannel | null,
    reason: DesktopIpcRejectReason,
  ): ConnectionIpcOutcome {
    return this.#respond({
      request_id: requestId,
      channel,
      outcome: 'rejected',
      reason,
    });
  }

  #respond(response: DesktopIpcResponse): ConnectionIpcOutcome {
    const errors = this.#options.contract.responseErrors(response);
    if (errors.length > 0) throw new DesktopContractError(errors);
    return { response };
  }

  #log(code: string): void {
    this.#options.log?.(code);
  }
}

// 前の一覧で同じ ID に渡した参照。
function refFor(refs: ReadonlyMap<string, string>, id: string): string | null {
  for (const [ref, value] of refs) if (value === id) return ref;
  return null;
}

function errorCodeOf(body: unknown): string | null {
  return typeof body === 'object' &&
    body !== null &&
    typeof (body as Record<string, unknown>)['code'] === 'string'
    ? ((body as Record<string, unknown>)['code'] as string)
    : null;
}

function echoRequestId(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const id = (raw as Record<string, unknown>)['request_id'];
  return typeof id === 'string' && UUID_V4.test(id) ? id : null;
}

function echoChannel(
  raw: unknown,
  ipcChannel: string,
): DesktopIpcChannel | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const channel = (raw as Record<string, unknown>)['channel'];
  return typeof channel === 'string' &&
    channel === ipcChannel &&
    (DESKTOP_IPC_CHANNELS as readonly string[]).includes(channel)
    ? (channel as DesktopIpcChannel)
    : null;
}

// 自宅の登録の確認に出す伏せた値（B03-08）。MAC は最後の 2 組、SSID は先頭の 1 文字と文字数だけ。
function homeConfirmRequest(
  fingerprint: HomeFingerprint,
  includeSsid: boolean,
  registration: HomeRegistration | null,
): HomeConfirmRequest {
  const sendsSsid = includeSsid && fingerprint.ssid !== null;
  return {
    action: 'register_home',
    replacing: registration !== null,
    macTail: macTailOf(fingerprint.gateway_mac ?? ''),
    subnet: fingerprint.subnet ?? '',
    includeSsid: sendsSsid,
    ssidHint:
      sendsSsid && fingerprint.ssid !== null
        ? ssidHintOf(fingerprint.ssid)
        : null,
    ssidChange:
      registration === null || registration.ssid_registered === sendsSsid
        ? null
        : sendsSsid
          ? 'added'
          : 'removed',
  };
}
