// 画面の文言（日本語、敬体）。状態は色だけで判別させず、必ず文言と記号を併記する（設計 01、ADR 0024 の約束）。
// 開発の段階名（B0x）・内部の理由のコード・「世代」の語は画面に出さない。エラーは「何が起きたか」と「次に何をするか」。
import type {
  DesktopConnectionView,
  DesktopIpcNotification,
  DesktopIpcRequest,
  DesktopIpcResponse,
} from '@buddy/contracts';

type Rejected = Extract<DesktopIpcResponse, { outcome: 'rejected' }>;
type RejectReason = Rejected['reason'];
type PowerEvent = Extract<
  DesktopIpcNotification,
  { channel: 'desktop.power_event' }
>;
type ShownConnection = Extract<DesktopConnectionView, { visibility: 'shown' }>;
type PairingFailure = NonNullable<
  NonNullable<ShownConnection['pairing']>['failure']
>;

export const REJECT_MESSAGES: Readonly<Record<RejectReason, string>> = {
  invalid_request: '受け付けられない操作でした。画面を開き直してください。',
  untrusted_sender: '送信元を確かめられないため、受け付けませんでした。',
  device_locked:
    'ロック中、またはロック状態を確かめられないため、受け付けませんでした。',
  screen_operation_required:
    'このウィンドウを一度クリックして前面にしてから、もう一度押してください。',
  not_stopped: 'この端末の声と入力は止まっていません。',
  core_required: '来客モード・全体停止の解除は、本体で行います。',
  io_epoch_mismatch:
    '画面の状態が古いため再開しませんでした。表示が更新されたら、もう一度押してください。',
  pairing_step_mismatch:
    '登録の手順と合わない操作でした。画面の表示を確かめてください。',
  secure_storage_unavailable:
    'この端末では安全な保存が使えないため、登録できません。',
  hub_screen_required: 'この操作は、本体と同じマシンの画面でだけ行えます。',
  not_connected: '本体に接続していないため、操作できません。',
  entry_not_found:
    '一覧が古くなっています。一覧を取り直してから、もう一度操作してください。',
  core_rejected:
    '本体が受け付けませんでした（期限切れ・決め済みなど）。一覧を取り直してください。',
  outcome_unknown:
    '結果を確かめられませんでした。自動では送り直しません。一覧を取り直して確かめてください。',
  fingerprint_tail_mismatch:
    '入力した 4\u00a0桁が、この端末が受け取った本体の証明書と合いません。申請はまだ送っていません。打ち間違いでなければ、別の機器につながっているおそれがあります。本体の画面の下線の 4\u00a0桁を確かめ、合わなければ「一致しない（やめる）」を押してください。',
  confirmation_declined: '確認で「やめる」を選んだため、送りませんでした。',
  confirmation_pending:
    '別の確認を表示しています。そちらを閉じてから、もう一度押してください。',
  list_superseded: '一覧は新しい結果に置き換わりました。',
  pairing_host_not_allowed:
    'Tailscale のアドレス（100.x.x.x）か、〜.ts.net の名前を入れてください。',
  home_network_changed:
    '確かめている間に、このマシンのネットワークが変わった（または読み取れなくなった）ため、登録しませんでした。「読み取り直す」を押して内容を確かめてから、もう一度登録してください。',
  preview_stale:
    '確かめた後に、内容か状態が変わりました。承認していません。内容をもう一度確かめてください。',
  content_unavailable:
    '操作の内容を本体から読めなかったため、確認へ進めません。本体との接続を確かめて、少し待ってから、もう一度押してください。',
  input_stopped:
    'この端末の声と入力が止まっているため、受け付けませんでした。再開してから、もう一度お願いします。',
  voice_unavailable:
    '今は声の会話を始められません。少し待ってから、もう一度押してください。',
  canvas_conflict:
    'その間にキャンバスの配置が変わったため、操作を取りやめました。今の配置を確かめて、もう一度動かしてください。',
  undo_target_changed:
    '対象がその後に変わっていたため、自動では元に戻しませんでした。必要なら、元のアプリで直してください。',
  forget_unavailable:
    '本体が今は忘却を受け付けていません。何も消していません。',
};

// 操作ごとに言い方を変える拒否（何が拒否されたかと、次の行動）。
export function rejectMessage(
  channel: DesktopIpcRequest['channel'] | null,
  reason: RejectReason,
): string {
  if (channel === 'desktop.io_resume') {
    if (reason === 'screen_operation_required')
      return '再開できませんでした。このウィンドウを一度クリックして前面にしてから、もう一度「この端末で再開する」を押してください。';
    if (reason === 'device_locked')
      return '再開できませんでした。ロックを解除してから、もう一度押してください。';
  }
  // 保存モードの切り替え（UI-05 の段階 6、ADR 0189）。何が起きたかと、表示の確かめ方。
  if (channel === 'desktop.storage_mode_change') {
    if (reason === 'core_rejected')
      return '保存モードを切り替えられませんでした。本体が受け付けなかったため、保存モードは変わっていません。少し待ってから、もう一度押してください。';
    if (reason === 'outcome_unknown')
      return '保存モードが切り替わったか確かめられませんでした。自動では送り直しません。上の島と「保存モード」の表示を確かめてから、必要ならもう一度押してください。';
  }
  // 流れの表示先の移動「このPCに出す」（UI-05 の段階 5、ADR 0193）。何が起きたかと、表示の確かめ方。
  if (channel === 'desktop.display_handoff') {
    if (reason === 'core_rejected')
      return '表示先を移せませんでした。他の端末が先に移したか、この端末の声と入力が止まっているなど、本体が受け付けませんでした。「表示先」の表示を確かめてから、もう一度押してください。';
    if (reason === 'outcome_unknown')
      return '表示先が移ったか確かめられませんでした。自動では送り直しません。「表示先」の表示を確かめてから、必要ならもう一度押してください。';
  }
  // 記録しない会話の独立した確認の承認・断る（ADR 0197、U503）。何が起きたかと、次に何をするか。
  if (channel === 'desktop.private_confirmation_decide') {
    if (reason === 'core_rejected')
      return 'この確認は取り下げられたか、内容が変わったため、本体が受け付けませんでした。変更はしていません。必要なら、もう一度頼んでください。';
    if (reason === 'outcome_unknown')
      return '承認・断るが届いたか確かめられませんでした。自動では送り直しません。一覧が更新されるのを待って確かめてください。';
    if (reason === 'entry_not_found')
      return 'この確認はもう一覧にありません（取り下げ・承認済み・記録しない会話の終了など）。変更はしていません。';
    if (reason === 'content_unavailable')
      return '対象のメールを確かめられないため、承認できません。断るか、記録しない会話を終えてから頼み直してください。';
    if (reason === 'confirmation_pending')
      return 'この確認は送っている途中です。結果が出るまで待ってください。';
  }
  return REJECT_MESSAGES[reason];
}

export const POWER_EVENT_LABELS: Readonly<Record<PowerEvent['event'], string>> =
  {
    lock_screen: '画面のロック',
    unlock_screen: 'ロックの解除',
    suspend: 'スリープ',
    resume: 'スリープからの復帰',
    shutdown: 'シャットダウン',
  };

export const POWER_SOURCE_LABELS: Readonly<
  Record<PowerEvent['source'], string>
> = {
  os_event: 'OS の通知',
  os_query: 'Buddy が確かめた',
};

// 入出力の主状態（記号は tones.ts、色は状態帯が付ける）。
export const IO_STATE_LABELS = {
  none: '受付中',
  local: '停止中',
  guest: '停止中（来客モード）',
  global: '全体停止中',
} as const;

// 値を受け取っていない項目。
export const NOT_RECEIVED = '—';
export const NOT_RECEIVED_NOTE = '（— は本体から未受信）';

export const STORAGE_MODE_LABELS: Readonly<Record<string, string>> = {
  normal: '通常（7\u00a0日）',
  extended: '継続相談（30\u00a0日）',
  private: '記録しない',
};

// 保存モードの切り替えと、記録しない間の印（UI-05 の段階 6、ADR 0189）。
export const STORAGE_MODE_CONTROL_LABELS = {
  // 切り替えの欄の見出し（読み上げの名前にも使う）。
  title: '保存モード',
  // 今の保存モードを中枢から受け取っていない。
  unknown: '今の保存モードを本体から受け取っていません。',
  // 記録しない間の島の印（記号と一緒に出す。色だけに頼らない）。
  privateMark: '記録しない',
  privateMarkName: '記録しないモード中',
} as const;

// 流れの表示先の移動「このPCに出す」の欄（UI-05 の段階 5、ADR 0193）。
export const DISPLAY_HANDOFF_LABELS = {
  // 欄の名前（読み上げの名前。今の表示先の値は状態の層の 8 項目の「表示先」に出る）。
  title: '表示先',
  // 押すボタン。
  button: 'このPCに出す',
  buttonName: 'キャンバスの表示先をこの端末に移す',
  // 押している間（移動の結果を待っている間）のボタンの読み上げの補足。
  pending: '移しています。',
  // この端末の入出力が止まっている間は移せない（main が断り、中枢も断る）。
  stopped: 'この端末の声と入力を止めている間は、表示先を移せません。',
} as const;

// 記録しないと表示していたのに、発言が記録されたときの 1 文（UI-05 の段階 6、ADR 0189、U477。発言の結果の
// storage_notice が recorded_while_private_shown のとき）。従来の窓は入力欄の下、キャンバス表示は入力バーに出す。
export const STORAGE_RECORDED_TEXT =
  '記録しないモードは送る前に終わっていたため、この発言は記録されました。';

// 区切りの指示（UI-05 の段階 2-ii、ADR 0205）。従来の窓の会話の欄の「話を区切る」と、区切りの行・知らせの文言。
// 区切りの指示の言い回し（「話を変える」）を入力したときも、同じ区切りの行を出す。
export const SEGMENT_LABELS = {
  // 押すボタン（送るの横。primary は「送る」のまま）。
  button: '話を区切る',
  // 読み上げの名前（見える文字に何が起きるかを足す）。
  buttonName: '話を区切る（ここから新しい区切りにする）',
  // 押している間。
  pending: '区切っています…',
  // 会話の履歴に足す区切りの行。
  boundary: 'ここから新しい区切りです。',
  // 記録しない会話の間（中枢は区切らない）。ボタンの補足と、言い回しを入力したときの答え。
  keptPrivate:
    '記録しない会話の間は区切りません。記録しない会話を終えると、新しい区切りになります。',
} as const;

// 区切りの知らせ（島の広がる形・従来の窓の会話の区切りの行）。中枢が区切りを開き直した理由
// （private_started・private_ended・storage_mode_changed）に当たる。
export function storageBoundaryText(
  before: string,
  after: string,
): string | null {
  if (before === after) return null;
  if (after === 'private') return 'ここから記録しない会話です。';
  const label = STORAGE_MODE_LABELS[after] ?? after;
  if (before === 'private')
    return `記録しない会話を終えました。ここから保存モードは「${label}」です。`;
  return `ここから保存モードは「${label}」です。`;
}

export const VOICE_STATE_LABELS: Readonly<Record<string, string>> = {
  waiting_wake_word: '呼びかけ待ち',
  conversation_live: '会話中',
  reading_aloud: '読み上げ中',
  device_stopped: 'この端末では停止中',
  global_stopped: '全体停止中',
  budget_voice_stopped: '予算の上限で停止中',
  private_voice_off: '記録しない会話のため OFF',
  listening_text_reply: '聞き取り中（文字で返す）',
};

export const DISPLAY_TARGET_LABELS: Readonly<Record<string, string>> = {
  this_device: 'この端末',
  other_device: '他の端末',
};

export const LINK_REASON_LABELS: Readonly<
  Record<NonNullable<ShownConnection['link_reason']>, string>
> = {
  unreachable: '本体に接続できません',
  outside_home_network: '自宅のネットワークの外です',
  rate_limited: '要求が多すぎるため待っています',
  dependency_unavailable: '本体が一時的に使えません',
  protocol_error: '本体の応答を読めませんでした',
  core_stopping: '本体が停止しました',
  slow_consumer: '受信が追いつかず切断されました',
  stream_closed: '接続が切れました',
  alive_timeout: '本体から応答がありません',
  resnapshot: '最新の状態を取り直しています',
  unauthenticated: 'この端末の登録が無効です（失効・未登録）',
  device_revoked: 'この端末は失効しました',
  certificate_mismatch: '本体の証明書が登録したときと違います',
  api_major_mismatch: '本体の版が違うため使えません',
};

// 自宅の判定の理由（内部のコードを画面の文言にする）。
export const HOME_REASON_LABELS: Readonly<Record<string, string>> = {
  home_not_registered: '自宅がまだ登録されていません',
  report_missing: 'ネットワークの報告がまだ届いていません',
  report_stale: 'ネットワークの報告が古くなっています',
  report_clock_inconsistent: '本体の時計が報告より前です',
  gateway_mac_unavailable: 'ルーターを確かめられません',
  gateway_mac_mismatch: '自宅のルーターと違います',
  subnet_unavailable: 'ネットワークの範囲を確かめられません',
  subnet_mismatch: '自宅のネットワークの範囲と違います',
  ssid_mismatch: '自宅の Wi-Fi と違います',
  tailscale_unavailable: '本体で Tailscale の状態を確かめられません',
  tailscale_peer_not_found: 'Tailscale でこの端末が見つかりません',
  tailscale_derp: 'Tailscale が中継（DERP）でつながっています',
  tailscale_peer_relay: 'Tailscale が他の端末の中継でつながっています',
  direct_address_missing: '直接の経路を確かめられません',
  direct_address_invalid: '直接の経路を読めません',
  direct_address_outside_home: '直接の経路が自宅の外です',
};

export const PAIRING_STEPS = {
  address: { index: 1, name: '宛先の入力' },
  fingerprint: { index: 2, name: '指紋の確認' },
  code: { index: 3, name: 'コードの入力' },
  waiting: { index: 4, name: '承認待ち' },
} as const;
export const PAIRING_STEP_COUNT = 4;

// 失敗の重さ: 証明書が変わった（ピン留めが外れた警報）だけ danger、ほかの失敗は warning（UI レビュー 2 回目 R1-M5）。
export type FailureSeverity = 'danger' | 'warning';

export interface FailureCopy {
  readonly severity: FailureSeverity;
  // 失敗した手順（失敗の画面でも「手順 n / 4」を残す）。
  readonly step: keyof typeof PAIRING_STEPS;
  readonly title: string;
  // 本文の先頭に等幅で出す値（試した宛先）。null なら本文だけ。
  readonly subject: string | null;
  readonly body: string;
  readonly action: string;
}

// 文言に入れる値（試した宛先・申請した端末名）。分からなければ null。
export interface FailureContext {
  readonly target: string | null;
  readonly deviceName: string | null;
}

const RESTART = '最初からやり直す';

// ペアリングの失敗ごとの重さ・題・本文・ボタン。失敗の後は宛先の入力（手順 1）から始め直す（ADR 0025）。
export function pairingFailureCopy(
  failure: PairingFailure,
  context: FailureContext,
): FailureCopy {
  const name =
    context.deviceName === null ? 'この端末' : `「${context.deviceName}」`;
  switch (failure) {
    case 'certificate_unavailable':
    case 'unreachable':
      return {
        severity: 'warning',
        step: failure === 'unreachable' ? 'code' : 'address',
        title: '本体に接続できませんでした',
        subject: context.target,
        body: `${context.target === null ? '本体' : ''}に接続できませんでした。宛先とポート、本体が起動しているか、Tailscale がつながっているかを確かめてください。`,
        action: '宛先を直す',
      };
    case 'certificate_changed':
      return {
        severity: 'danger',
        step: 'code',
        title: '本体の証明書が変わったため、申請を送りませんでした',
        subject: null,
        body: '指紋を確かめた後に、本体の証明書が変わりました。本体の画面で状態を確かめてから、最初からやり直してください。',
        action: RESTART,
      };
    case 'pairing_failed':
      return {
        severity: 'warning',
        step: 'code',
        title: 'コードを受け付けませんでした',
        subject: null,
        body: 'コードが違うか、5\u00a0分の期限が切れたか、5\u00a0回の上限に達しました。本体の画面で新しいコードを出してから、最初からやり直してください。',
        action: RESTART,
      };
    case 'outside_home_network':
      return {
        severity: 'warning',
        step: 'code',
        title: '自宅のネットワークの外からは登録できません',
        subject: null,
        body: '自宅の Wi-Fi・有線につないでから、最初からやり直してください。',
        action: RESTART,
      };
    case 'rate_limited':
      return {
        severity: 'warning',
        step: 'code',
        title: '要求が多すぎるため、受け付けられませんでした',
        subject: null,
        body: '1\u00a0分ほど待ってから、最初からやり直してください。',
        action: RESTART,
      };
    case 'claim_expired':
      return {
        severity: 'warning',
        step: 'waiting',
        title: '申請の期限が切れました',
        subject: null,
        body: '申請から 5\u00a0分以内に本体で承認されませんでした。本体の画面で新しいコードを出してから、最初からやり直してください。',
        action: RESTART,
      };
    case 'pickup_refused':
      return {
        severity: 'warning',
        step: 'waiting',
        title: '申請が受け付けられませんでした',
        subject: null,
        body: '本体で拒否されたか、期限が切れたか、すでに受け取り済みです。最初からやり直してください。',
        action: RESTART,
      };
    case 'pickup_unknown':
      return {
        severity: 'warning',
        step: 'waiting',
        title: '登録が済んだか確かめられませんでした',
        subject: null,
        body: `自動ではやり直しません。本体の画面の「登録済みの端末」に${name}があれば失効してから、もう一度登録してください。`,
        action: '確かめたので、もう一度登録する',
      };
    case 'secure_storage_unavailable':
      return {
        severity: 'warning',
        step: 'address',
        title: 'この端末では登録できません',
        subject: null,
        body: 'OS の鍵束（安全な保存）が使えないため、登録の情報を保存できません。',
        action: '最初に戻る',
      };
    case 'storage_failed':
      return {
        severity: 'warning',
        step: 'waiting',
        title: '登録の情報を保存できませんでした',
        subject: null,
        body: `本体の画面の「登録済みの端末」に${name}があれば失効してから、もう一度登録してください。`,
        action: '確かめたので、もう一度登録する',
      };
    case 'protocol_error':
      return {
        severity: 'warning',
        step: 'address',
        title: '本体の応答を読めませんでした',
        subject: null,
        body: '本体とこの端末の版を確かめてから、最初からやり直してください。',
        action: RESTART,
      };
  }
}

export const PLATFORM_LABELS: Readonly<Record<string, string>> = {
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
};

// 記録しない会話の独立した確認（ADR 0197、U503。ADR 0045 の確認の画面）。
export const PRIVATE_CONFIRMATION_LABELS = {
  title: '記録しない会話の確認',
  // 記録しない会話の間であることと、承認で残るもの（ADR 0040・0045）。
  lead: '記録しない会話から頼まれた変更です。会話の内容は保存しません。承認すると、この変更の最小の記録だけを残して実行します。',
  operation: 'メールのラベルの変更',
  add: '付ける',
  remove: '外す',
  subject: '件名',
  sender: '差出人',
  // 口座と対象のメールを確かめられない（承認を出さない）。
  unidentified:
    '対象のメールを確かめられないため、承認できません。断るか、記録しない会話を終えてから頼み直してください。',
  approve: '承認する',
  decline: '断る',
  sending: '送っています…',
  held: '結果を確かめています。一覧が更新されるまで操作できません。',
  stopped: '声と入力が止まっている間は承認できません（断ることはできます）。',
  recorded: '承認しました。最小の記録だけを残して実行します。',
  recordFailed:
    '承認しましたが、記録を残せなかったため変更はしていません。必要なら、もう一度頼んでください。',
  recordUnknown:
    '承認しましたが、記録を残せたか確かめられませんでした。自動では送り直しません。操作の一覧で結果を確かめてください。',
  declined: '断りました。変更はしていません。',
} as const;
