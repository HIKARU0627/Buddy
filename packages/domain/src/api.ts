// HTTP の経路ごとに Core が行う検査と、再送・イベント・リース・停止・ペアリングの規則
// （設計 07 §2〜§5、02 端末登録と接続、11 §10、ADR 0009）。
// 形式（OpenAPI と JSON Schema）の検査はこの前に別に行い、不正なら invalid_input（422）にする。

// 流れの表示先の移動（UI-05 の段階 5、ADR 0193）で、流れに会話の ID を見せないために `HandoffState.session_id` と、表示先が
// 決まっていないときの `display_device_id` に使う固定の印（全て 0 の ID。ID の形は満たすが、どの会話・端末でもない）。
// 中枢が返し、端末は読まない。実在の ID と取り違えないよう、両方がこの定数だけを参照する。
export const STREAM_UNDECIDED_ID = '00000000-0000-4000-8000-000000000000';

export const MAX_CONTROL_JSON_BYTES = 262_144;
// 認証前の要求の上限（02 の「認証前のサイズ制限」。値は設計初期値、ADR 0009）。
export const MAX_PREAUTH_JSON_BYTES = 16_384;

export type CoreCheck =
  | 'device_token'
  | 'claim_secret'
  | 'home_network'
  | 'command_scope'
  | 'unlocked'
  | 'screen_operation'
  | 'user_operation'
  | 'hub_screen'
  | 'audio_owner'
  | 'expected_revision';

const READ = ['device_token', 'home_network'] as const;
const COMMAND = [...READ, 'command_scope', 'unlocked'] as const;
const SCREEN = [...COMMAND, 'screen_operation'] as const;
// 本人の操作（画面操作か、チャット窓口＝ブリッジ経由の本人の指示。ADR 0143）。候補の状態の変更だけに使う。
// 承認・取消・予算などの経路は従来どおり screen_operation（画面操作だけ）で、ここは広げない。
const USER_OPERATION = [...COMMAND, 'user_operation'] as const;

// operationId ごとの検査。OpenAPI の x-buddy-core-checks と一致することを試験する。
export const ROUTE_CHECKS: Readonly<Record<string, readonly CoreCheck[]>> = {
  getBootstrap: READ,
  getSnapshot: READ,
  getEvents: READ,
  streamEvents: READ,
  getOperation: READ,
  listAutoActions: READ,
  listDevices: [...READ, 'unlocked'],
  listConnections: [...READ, 'unlocked'],
  createSession: COMMAND,
  postTurn: COMMAND,
  // 流れへの発言（ADR 0032）。会話への発言と同じ検査。区切りは Core が選ぶ。
  postStreamTurn: COMMAND,
  // 保存モードの切り替え（U170、ADR 0060）。入口・出口はこの経路だけ。本人の画面操作だけで受ける（音声・チャット・
  // システムの起点では切り替えない。UI-05 の段階 6、ADR 0189）。
  postStreamStorageMode: SCREEN,
  // 流れの今の保存モード（UI-05 の段階 6、ADR 0189）。状態欄に出す値なので、ロック中・不明は出さない。読み取りだけ。
  getStreamStorageMode: [...READ, 'unlocked'],
  // 流れの表示先の移動（UI-05 の段階 5、ADR 0193）。本人の画面操作だけ。版の照合（expected_route_revision）は経路の処理が
  // 流れの表示先の版で行うので、expected_revision の検査は付けない。
  postStreamHandoff: SCREEN,
  // 区切りの指示（「話を区切る」。UI-05 の段階 2-ii、ADR 0205）。本人の画面操作だけ。区切りの版の照合は持たない（区切りは
  // 中枢が選び、同じ要求の再送は受付の控えで同じ応答を返す）。
  postStreamSegment: SCREEN,
  // 流れの今の表示先（ADR 0193）。表示先の内容（どの端末か）なので、ロック中・不明は出さない。読み取りだけ。
  getStreamHandoff: [...READ, 'unlocked'],
  // 記録しない会話の独立した確認（ADR 0197、U503）。一覧は確認の中身（どのメールのラベルをどう変えるか）なので、ロック中・
  // 不明は出さない。承認・断るは本人の画面操作だけ（音声の「はい」・チャットでは承認しない）。版の照合は内容の hash で経路の
  // 処理が行うので、expected_revision の検査は付けない。
  listPrivateConfirmations: [...READ, 'unlocked'],
  approvePrivateConfirmation: SCREEN,
  declinePrivateConfirmation: SCREEN,
  // キャンバスの今の記述（ADR 0032）。内容なので、ロック中・不明は出さない。読み取りなので接続範囲は求めない。
  getCanvas: [...READ, 'unlocked'],
  // キャンバスのユーザーの操作の記録（UI-06、ADR 0032）。本人の画面操作。版の照合は経路の処理が物ごとに行う。
  postCanvasUserOp: SCREEN,
  // キャンバスの物の中身の読み取り（UI-07、ADR 0032）。本文を含むので、ロック中・不明は出さない。接続範囲（許可範囲）を求める。
  // 読み取りだけで外部変更を起こさないので、画面操作は求めない（後ろにある間も描いている物の中身を取る）。
  postCanvasContent: COMMAND,
  handoffSession: [...SCREEN, 'expected_revision'],
  previewOperation: COMMAND,
  displayOperation: COMMAND,
  approveOperation: [...SCREEN, 'expected_revision'],
  cancelOperation: [...COMMAND, 'expected_revision'],
  reconcileOperation: [...COMMAND, 'expected_revision'],
  retryOperation: [...SCREEN, 'expected_revision'],
  undoAutoAction: [...SCREEN, 'expected_revision'],
  resumeSafety: [...SCREEN, 'expected_revision'],
  // 停止は版もロック解除も求めない。古い接続範囲だけは新しい接続で送り直させる。
  stopIo: [...READ, 'command_scope'],
  resumeIo: [...SCREEN, 'expected_revision'],
  createLiveSession: [...COMMAND, 'audio_owner'],
  // 終了の通知はいつでも受け付ける。中枢はリース切れでも自分から閉じる。
  closeLiveSession: READ,
  // リースの取得と更新（heartbeat。ADR 0046）。ロック中でも端末が自分で止まるまでの更新の拒否は中身の検査で行う。
  // 古い接続範囲は新しい接続で取り直させる。
  renewLease: [...READ, 'command_scope'],
  startPairing: [...SCREEN, 'hub_screen'],
  // 承認待ちの申請の一覧は中枢の画面だけ（B03-06、ADR 0026）。読み取りなので接続範囲・画面操作は求めない。
  listPairingClaims: [...READ, 'unlocked', 'hub_screen'],
  claimPairing: ['home_network'],
  decidePairingClaim: [...SCREEN, 'hub_screen'],
  pickupPairingToken: ['home_network', 'claim_secret'],
  // 失効も中枢の画面だけ（本人の判断 2026-10-21、B03-07、ADR 0021）。乗っ取られた端末に他の端末を締め出させない。
  revokeDevice: [...SCREEN, 'hub_screen'],
  startOAuth: [...SCREEN, 'hub_screen'],
  // 取得対象と同期の状態（B08-01、ADR 0071）。接続の状態を含むのでロック解除を求める。
  getConnectionTargets: [...READ, 'unlocked'],
  getConnectionSync: [...READ, 'unlocked'],
  // 選べる取得対象（ADR 0145）。提供元への読み取りを伴い、本人の対象選択のための値なので、中枢の画面だけ
  // （設計 01 接続・端末。listPairingClaims・getHomeRegistration と同じ）。読み取りなので接続範囲・画面操作は求めない。
  listConnectionTargetOptions: [...READ, 'unlocked', 'hub_screen'],
  updateConnectionTargets: [...SCREEN, 'expected_revision'],
  disconnectConnection: [...SCREEN, 'expected_revision'],
  // 自宅の指紋の報告（B03-03、ADR 0022）。報告そのものが自宅判定の材料なので home_network を求めない。
  reportHomeFingerprint: ['device_token'],
  // 自宅の登録の状態は中枢の画面だけ（B03-08）。読み取りなので接続範囲・画面操作は求めない。
  getHomeRegistration: [...READ, 'unlocked', 'hub_screen'],
  // 自宅の登録は中枢の画面からだけ（家ごとに 1 つ）。
  registerHome: [...SCREEN, 'hub_screen'],
  // 予算（07 §2 にない経路の追加、ADR 0034）。利用状況は金額を含むのでロック解除を求める。
  getBudgetUsage: [...READ, 'unlocked'],
  // 超過枠の承認は登録済みでロック解除済みの画面から（01 承認画面）。予算の要求と M に固定する。
  decideBudgetOverage: SCREEN,
  reviewBudgetOverrun: [...SCREEN, 'expected_revision'],
  settleBudgetManually: [...SCREEN, 'expected_revision'],
  // 気づき（候補）の経路（B11-04 P2、ADR 0130）。一覧は題と期限の原文を含む読み取りなのでロック解除を求める。
  listCandidates: [...READ, 'unlocked'],
  // 気づきの OS 通知の入・切（ADR 0196）。読み取りは端末の main が後ろで読むので画面操作を求めない。変更は本人の画面操作。
  getCandidateAlertSettings: [...READ, 'unlocked'],
  changeCandidateAlertSettings: SCREEN,
  // 根拠の再取得は許可範囲（取得範囲）から取り直して抄録を返すので、接続範囲を求める（postCanvasContent と同じ）。
  // 状態は本人の操作でなく観測で変わり得るだけなので、画面操作は求めない。
  getCandidateEvidence: COMMAND,
  // 状態の変更（開いた・対応した・却下・スヌーズ・解決）は本人の操作だけ（画面操作か chat 起源。ADR 0143）。
  // 照合は expected_state で経路の処理が行う。
  changeCandidateState: USER_OPERATION,
  // 家計簿（ADR 0158・0161）。金額・店名を含む読み取りなのでロック解除を求める。
  listHouseholdMonths: [...READ, 'unlocked'],
  getHouseholdMonth: [...READ, 'unlocked'],
  // 分類の変更と削除は本人の画面操作だけ（チャット窓口からは受けない）。内容版の照合は経路の処理が行い、409 にする。
  changeHouseholdCategory: SCREEN,
  deleteHouseholdEntry: SCREEN,
  // 請求予定を消す（ADR 0179）。家計の記録の削除と同じ検査（本人の画面操作だけ。チャット・音声から受けない）。
  deleteHouseholdBill: SCREEN,
  // 利用通知の取り込みの入・切（ADR 0163）。本人の画面操作だけ。版の照合は経路の処理が行い、409 にする。
  changeHouseholdSettings: SCREEN,
  // 外部の家計簿サービスの書き出しの取り込み（ADR 0164）。本人が選んだファイルの行だけ。本人の画面操作だけ。
  importHouseholdRows: SCREEN,
  // 分類ごとの予算の変更（ADR 0166）。本人の画面操作だけ。版の照合は経路の処理が行い、409 にする。
  changeHouseholdBudget: SCREEN,
  // 家計の記録の手入力（ADR 0167）。本人の画面操作だけ。
  createHouseholdEntry: SCREEN,
  // 家計の記録の中身の変更（ADR 0169）。本人の画面操作だけ。内容版の照合は経路の処理が行い、409 にする。
  changeHouseholdEntry: SCREEN,
  // レシートの写真の読み取りの入・切と読み取り（ADR 0177）。どちらも本人の画面操作だけ。読み取りは外部へ送るので、設定・
  // 予算・保存期限の掃除の門・同じ要求の二度目の拒否は経路の処理が行う。設定の版の照合（ADR 0179）も経路の処理が行い、409 にする。
  changeHouseholdReceiptSetting: SCREEN,
  readHouseholdReceipt: SCREEN,
  // 記憶の一覧（UI-10 の忘却の画面、ADR 0183）。本文（要約）を返すので、ロック解除済みの本人の画面操作だけ（音声・チャット・
  // 中枢の自動の処理の起源からは読ませない）。読み取りなので接続範囲は求めない。端末をまたいだ本文の表示の範囲は U430。
  listMemories: [...READ, 'unlocked', 'screen_operation'],
  // 保存してよい記憶の種類の設定（ADR 0191）。読み取りは一覧と同じ検査、変更は本人の画面操作だけ（音声・チャット・発言からは
  // 変えない）。設定の版の照合は経路の処理が行い、409 にする。
  getMemorySettings: [...READ, 'unlocked', 'screen_operation'],
  changeMemorySettings: SCREEN,
  // 記憶の忘却の計画と、本人が確かめた計画の実行（B06-07b-2、ADR 0180）。どちらも本人の画面操作だけ（2026-11-01 Q2）。
  // 忘却の公開ゲート（U112）・計画の世代と期限の照合は経路の処理が行う。
  createForgetPlan: SCREEN,
  executeForgetPlan: SCREEN,
  // 忘却台帳の端末への配信（B06-07b-2、ADR 0180）。本文を持たない読み取りなので、ロック中でも返す（端末の複製を保つ）。
  getForgetLedgerEntries: READ,
};

export interface RequestContext {
  readonly bodyBytes: number;
  // 端末トークンが有効で失効していない。
  readonly deviceAuthenticated: boolean;
  readonly claimSecretMatches: boolean;
  // 自宅判定（11 §10）。中枢と同じマシンのクライアントは Core が免除して true にする。
  readonly homeNetwork: boolean;
  readonly commandScope: 'current' | 'stale';
  readonly lockState: 'unlocked' | 'locked' | 'unknown';
  readonly screenOperation: boolean;
  // 本人の操作の起源（Buddy-Input-Origin が screen か chat。ADR 0143）。chat はブリッジ経由の本人の指示。
  readonly userOperation: boolean;
  readonly hubLocal: boolean;
  readonly audioOwner: 'self' | 'other' | 'none';
  readonly revisionMatches: boolean;
}

export type Admission =
  | { readonly ok: true }
  | { readonly ok: false; readonly status: number; readonly code: string };

const reject = (status: number, code: string): Admission => ({
  ok: false,
  status,
  code,
});

// 経路の検査を表の順に行い、最初に満たさない検査の拒否を返す。
// 対象の存在・所有・状態遷移の可否はこの後に domain の各規則（operations.ts など）で判定する。
export function admitRequest(
  operationId: string,
  context: RequestContext,
): Admission {
  const checks = ROUTE_CHECKS[operationId];
  if (!checks) return reject(404, 'invalid_input');
  const limit = checks.includes('device_token')
    ? MAX_CONTROL_JSON_BYTES
    : MAX_PREAUTH_JSON_BYTES;
  if (context.bodyBytes > limit) return reject(413, 'payload_too_large');
  for (const check of checks) {
    if (check === 'device_token' && !context.deviceAuthenticated)
      return reject(401, 'unauthenticated');
    if (check === 'claim_secret' && !context.claimSecretMatches)
      return reject(401, 'unauthenticated');
    if (check === 'home_network' && !context.homeNetwork)
      return reject(403, 'outside_home_network');
    if (check === 'command_scope' && context.commandScope !== 'current')
      return reject(410, 'expired_scope');
    // ロック状態が取得できなければ解除済みと扱わない（07 §2）。
    if (check === 'unlocked' && context.lockState !== 'unlocked')
      return reject(403, 'device_locked');
    if (check === 'screen_operation' && !context.screenOperation)
      return reject(403, 'screen_operation_required');
    // 本人の操作でない（voice・system の起源）ときは、画面操作と同じ拒否で返す（コードは増やさない。ADR 0143）。
    if (check === 'user_operation' && !context.userOperation)
      return reject(403, 'screen_operation_required');
    if (check === 'hub_screen' && !context.hubLocal)
      return reject(403, 'hub_screen_required');
    if (check === 'audio_owner' && context.audioOwner === 'other')
      return reject(409, 'audio_owned_elsewhere');
    if (check === 'audio_owner' && context.audioOwner === 'none')
      return reject(403, 'audio_ownership_required');
    if (check === 'expected_revision' && !context.revisionMatches)
      return reject(409, 'conflict');
  }
  return { ok: true };
}

export interface StoredReceipt {
  readonly command_scope_id: string;
  readonly request_id: string;
  readonly request_hash: string;
}

// 同じ接続範囲・request_id・同じ要求内容は保存済みの受付結果へ。内容が違う再利用は 409（07 §3、X04）。
export function replayDecision(
  receipts: readonly StoredReceipt[],
  request: StoredReceipt,
): 'new' | 'replay' | 'conflict' {
  const found = receipts.find(
    (receipt) =>
      receipt.command_scope_id === request.command_scope_id &&
      receipt.request_id === request.request_id,
  );
  if (!found) return 'new';
  return found.request_hash === request.request_hash ? 'replay' : 'conflict';
}

export interface ClientView {
  readonly store_generation: string;
  readonly revisions: Readonly<Record<string, string>>;
  readonly seen_event_ids: readonly string[];
}

export interface EventLike {
  readonly event_id: string;
  readonly store_generation: string;
  readonly operation_id: string;
  readonly state_revision: string;
}

// スナップショットの後のイベントを端末へ反映する（07 §4、X11）。重複と古い版は無害に捨て、
// 連番の飛びだけでは欠落と判定しない。DB 世代が違えば再スナップショット。
export function applyEvents(
  view: ClientView,
  events: readonly EventLike[],
): {
  readonly view: ClientView;
  readonly applied: string[];
  readonly ignored: { readonly event_id: string; readonly reason: string }[];
  readonly resnapshot: boolean;
} {
  const revisions: Record<string, string> = { ...view.revisions };
  const seen = new Set(view.seen_event_ids);
  const applied: string[] = [];
  const ignored: { event_id: string; reason: string }[] = [];
  for (const event of events) {
    if (event.store_generation !== view.store_generation)
      return { view, applied: [], ignored: [], resnapshot: true };
    if (seen.has(event.event_id)) {
      ignored.push({ event_id: event.event_id, reason: 'duplicate' });
      continue;
    }
    seen.add(event.event_id);
    const current = revisions[event.operation_id];
    if (
      current !== undefined &&
      BigInt(event.state_revision) <= BigInt(current)
    ) {
      ignored.push({ event_id: event.event_id, reason: 'stale' });
      continue;
    }
    revisions[event.operation_id] = event.state_revision;
    applied.push(event.event_id);
  }
  return {
    view: {
      store_generation: view.store_generation,
      revisions,
      seen_event_ids: [...seen],
    },
    applied,
    ignored,
    resnapshot: false,
  };
}

export interface LeaseState {
  readonly core_instance_id: string;
  readonly command_scope_id: string;
  readonly io_epoch: string;
  readonly ttl_ms: number;
  // 更新要求を送った時点の端末の単調時計（ms）。
  readonly requested_at_mono_ms: number;
}

// リースで Live を開いたり機密表示を続けたりしてよいか（07 §5、X13）。
// 期限は要求を送った時点から数え、遅れて届いた応答の受信時刻から足し直さない。
export function leaseReasons(
  lease: LeaseState,
  current: {
    readonly core_instance_id: string;
    readonly command_scope_id: string;
    readonly io_epoch: string;
    readonly now_mono_ms: number;
    readonly clock_consistent: boolean;
  },
): string[] {
  const reasons: string[] = [];
  if (lease.core_instance_id !== current.core_instance_id)
    reasons.push('core_restarted');
  if (lease.command_scope_id !== current.command_scope_id)
    reasons.push('scope_changed');
  if (BigInt(lease.io_epoch) < BigInt(current.io_epoch))
    reasons.push('stale_io_epoch');
  if (!current.clock_consistent) reasons.push('clock_inconsistent');
  else if (current.now_mono_ms >= lease.requested_at_mono_ms + lease.ttl_ms)
    reasons.push('expired');
  return reasons;
}

// 停止の到達状況（07 §5、X14）。応答のない端末は、リースの期限を過ぎても確認済みにしない。
export function ioStopProgress(
  devices: readonly {
    readonly device_id: string;
    readonly acknowledged: boolean;
    readonly lease_expires_mono_ms: number;
  }[],
  nowMonoMs: number,
): {
  readonly devices: {
    readonly device_id: string;
    readonly stop_state: string;
  }[];
  readonly all_confirmed: boolean;
} {
  const states = devices.map((device) => ({
    device_id: device.device_id,
    stop_state: device.acknowledged
      ? 'confirmed'
      : nowMonoMs >= device.lease_expires_mono_ms
        ? 'lease_expired'
        : 'awaiting_ack',
  }));
  return {
    devices: states,
    all_confirmed: states.every((state) => state.stop_state === 'confirmed'),
  };
}

export interface PairingState {
  readonly pairing_code: string;
  readonly expires_at: string;
  readonly attempts_left: number;
  readonly used: boolean;
}

// ワンタイムコードの照合（02 端末登録と接続）。期限切れ・使用済み・失敗回数の上限で無効にし、
// 失敗のたびに残り回数を減らす。理由はどれも pairing_failed として返し、区別を外へ出さない。
export function checkPairingCode(
  pairing: PairingState,
  code: string,
  now: string,
): {
  readonly ok: boolean;
  readonly reason: string | null;
  readonly pairing: PairingState;
} {
  if (pairing.used) return { ok: false, reason: 'used', pairing };
  if (Date.parse(now) >= Date.parse(pairing.expires_at))
    return { ok: false, reason: 'expired', pairing };
  if (pairing.attempts_left <= 0)
    return { ok: false, reason: 'attempts_exhausted', pairing };
  if (code !== pairing.pairing_code)
    return {
      ok: false,
      reason: 'code_mismatch',
      pairing: { ...pairing, attempts_left: pairing.attempts_left - 1 },
    };
  return { ok: true, reason: null, pairing: { ...pairing, used: true } };
}

// 承認済みの申請と申請用の秘密で、トークンを 1 回だけ渡す（ADR 0009）。
export function tokenPickup(
  claim: {
    readonly status:
      'pending' | 'approved' | 'rejected' | 'expired' | 'consumed';
    readonly expires_at: string;
  },
  secretMatches: boolean,
  now: string,
): { readonly status: number; readonly code: string | null } {
  if (!secretMatches) return { status: 401, code: 'unauthenticated' };
  if (claim.status === 'consumed' || claim.status === 'rejected')
    return { status: 410, code: 'pairing_failed' };
  if (
    claim.status === 'expired' ||
    Date.parse(now) >= Date.parse(claim.expires_at)
  )
    return { status: 410, code: 'pairing_failed' };
  if (claim.status === 'pending') return { status: 409, code: 'conflict' };
  return { status: 200, code: null };
}

// 端末が使える API の版か。major が一致するときだけ使い、違えば更新を求める。
export function apiCompatibility(
  serverVersion: string,
  clientMajors: readonly number[],
): 'compatible' | 'upgrade_required' {
  const major = Number(serverVersion.split('.')[0]);
  return clientMajors.includes(major) ? 'compatible' : 'upgrade_required';
}
