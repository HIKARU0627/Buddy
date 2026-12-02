// デスクトップの UI レンダラーと main の間の限定 IPC の受付と、端末の入出力・ロックの状態の規則
// （設計 10 §1・§1A、07 §2・§5、01 いつも見える状態、02 停止、ADR 0014）。
// 形式（JSON Schema の DesktopIpcRequest）は main が先に検査し、不正なら invalid_request にする。
// 中枢の停止・来客モード・全体停止はこの規則の対象外（B03 以降に Core が扱う）。

export const DESKTOP_IPC_CHANNELS = [
  'desktop.get_state',
  'desktop.io_stop',
  'desktop.io_resume',
  'desktop.window_hide',
  'desktop.client_quit',
  // B03-05: 中枢との接続・ペアリング（ADR 0025）。
  'desktop.get_connection',
  'desktop.pairing_begin',
  'desktop.pairing_confirm',
  'desktop.pairing_submit',
  'desktop.pairing_cancel',
  // B03-06: 中枢の画面の端末の申請の承認・端末の管理（ADR 0026）。
  'desktop.claims_list',
  'desktop.claim_decide',
  'desktop.devices_list',
  'desktop.device_revoke',
  'desktop.pairing_open',
  // B03-08: 中枢の画面の端末の自宅のネットワークの登録（ADR 0022）。
  'desktop.home_status',
  'desktop.home_register',
  // B04-05: 発言・承認表示の準備・承認・取消・照合（ADR 0031）。
  'desktop.turn_submit',
  'desktop.operation_preview',
  'desktop.operation_approve',
  'desktop.operation_cancel',
  'desktop.operation_reconcile',
  'desktop.operation_retry',
  'desktop.operation_check',
  // UI-02: デスクトップの層のキャンバスを前に出す（状態の層と入力バーから。ADR 0032）。
  'desktop.canvas_summon',
  // UI-04: 状態の層のパネルを出す・しまう（状態の層からだけ。ADR 0032）。
  'desktop.status_panel',
  // UI-06: キャンバスの物を動かす・大きさを変える・閉じる・棚へ片付ける・棚から出す（キャンバスの窓からだけ。ADR 0032）。
  'desktop.canvas_user_op',
  // UI-07: キャンバスの物の中身（本文）を main に求める（キャンバスの窓からだけ。ADR 0032）。
  'desktop.canvas_content',
  // B07-05: 超過枠の承認・見送り、M 超過の確認、不明な費用の手での精算（状態の層からだけ。ADR 0039）。
  'desktop.budget_overage_decide',
  'desktop.budget_overrun_review',
  'desktop.budget_manual_settle',
  // B05-06: 音声の状態の取得・最小の「続ける」・外部への送信の同意の取り消し（状態の層からだけ。ADR 0050）。
  'desktop.get_voice',
  'desktop.voice_continue',
  'desktop.voice_consent_revoke',
  // B05-05: 音声の会話の操作（読み上げの停止・会話の終了・返し方の切り替え）。状態の層からだけ。
  'desktop.voice_control',
  // B11-05: 気づきの一覧の取得と状態の変更（開く・今回は扱わない・再通知）。従来の窓と状態の層から（ADR 0132）。
  'desktop.candidates_list',
  'desktop.candidate_state',
  // 気づきの OS 通知の入・切の変更（ADR 0196）。従来の窓と状態の層から。
  'desktop.candidate_alert_setting',
  // 気づきの根拠を見る（ADR 0201）。従来の窓と状態の層から。
  'desktop.candidate_evidence',
  // B08-02 P3・B09-05: 連携の接続の一覧の取得と取得範囲の変更。中枢の画面でだけ（ADR 0142）。
  'desktop.connections_list',
  'desktop.connection_targets_update',
  // 連携の接続で選べる取得対象の読み取り（中枢が提供元から読む）。中枢の画面でだけ（ADR 0145）。
  'desktop.connection_targets_discover',
  // B13-05: 自動実行の一覧（安全停止の状態を含む）・取り消し・安全停止の解除。従来の窓と状態の層から（ADR 0154）。
  'desktop.auto_actions_list',
  'desktop.auto_action_undo',
  'desktop.safety_resume',
  // 家計簿の月ごとの合計と 1 か月の記録の取得・分類の変更・削除。従来の窓と状態の層から（ADR 0162）。
  'desktop.household_view',
  'desktop.household_category',
  'desktop.household_delete',
  // 利用通知の取り込みの入・切（ADR 0163）。
  'desktop.household_intake',
  // 外部の家計簿サービスの書き出しの取り込み（ADR 0164）。
  'desktop.household_import',
  // 分類ごとの予算の変更（ADR 0166）。
  'desktop.household_budget',
  // 家計の記録の手入力（ADR 0167）。
  'desktop.household_add',
  // 家計の記録の中身の変更（ADR 0169）。
  'desktop.household_edit',
  // 家計の記録の CSV への書き出し（ADR 0172）。
  'desktop.household_export',
  // レシートの写真の読み取りの入・切と、写真 1 枚の読み取り（ADR 0177）。
  'desktop.household_receipt_setting',
  'desktop.household_receipt_read',
  // 請求予定を消す（ADR 0179）。
  'desktop.household_bill_delete',
  // 忘却の画面（UI-10、ADR 0183）: 記憶の一覧・忘却の計画を作らせる・確かめた計画の実行。従来の窓と状態の層から。
  'desktop.memories_list',
  'desktop.forget_plan',
  'desktop.forget_execute',
  // 保存してよい記憶の種類の設定の変更（ADR 0191）。従来の窓と状態の層から。
  'desktop.memory_settings_change',
  // UI-05 の段階 6（ADR 0189）: 保存モードの切り替え（記録しないモードに入る・出る、通常と継続相談）。従来の窓と状態の層から。
  'desktop.storage_mode_change',
  // UI-05 の段階 5（ADR 0193）: 流れの表示先をこの端末へ移す「このPCに出す」。状態の層のパネルから。
  'desktop.display_handoff',
  // 記録しない会話の独立した確認の承認・断る（ADR 0197、U503）。状態の層のパネルと従来の窓から。
  'desktop.private_confirmation_decide',
  // UI-05 の段階 2-ii（ADR 0205）: 流れの新しい区切りを始める「話を区切る」。従来の窓の会話のページと状態の層のパネルから。
  'desktop.segment_start',
  // 本体に接続し直す「再接続」（ADR 0215）。接続し直し待ち・接続の途中が長く続いたときの本人の操作。従来の窓と状態の層から。
  'desktop.connection_retry',
] as const;

export type DesktopIpcChannel = (typeof DESKTOP_IPC_CHANNELS)[number];

export const DESKTOP_NOTIFICATION_CHANNELS = [
  'desktop.state_changed',
  'desktop.power_event',
  'desktop.connection_changed',
  // UI-03: キャンバスの記述が変わった・捨てた（キャンバスの窓だけ。ADR 0032）。
  'desktop.canvas_changed',
  // UI-06: キャンバスの窓の作業領域の外の幅が変わった（キャンバスの窓だけ。ADR 0032）。
  'desktop.canvas_work_area',
  // B05-06: 音声の状態が変わった（状態の層だけ。ADR 0050）。
  'desktop.voice_changed',
] as const;

export const DESKTOP_POWER_EVENTS = [
  'lock_screen',
  'unlock_screen',
  'suspend',
  'resume',
  'shutdown',
] as const;

export type DesktopPowerEvent = (typeof DESKTOP_POWER_EVENTS)[number];

export const DESKTOP_IPC_REJECT_REASONS = [
  'invalid_request',
  'untrusted_sender',
  'device_locked',
  'screen_operation_required',
  'not_stopped',
  'core_required',
  'io_epoch_mismatch',
  // ペアリングの手順と合わない要求（指紋の確認の前の申請など。ADR 0025）。
  'pairing_step_mismatch',
  // 保護の弱い方式しか使えずトークンを保存できない（ADR 0025）。
  'secure_storage_unavailable',
  // B03-06: 中枢の画面でない・接続していない・一覧にない参照・中枢が拒否した・結果が分からない（ADR 0026）。
  'hub_screen_required',
  'not_connected',
  'entry_not_found',
  'core_rejected',
  'outcome_unknown',
  // 入力した指紋の最後の 4 桁が、受け取った証明書の指紋と合わない（本人の判断 2026-10-21、ADR 0025）。
  'fingerprint_tail_mismatch',
  // ペアリングの宛先が Tailscale のアドレス・ループバック・*.ts.net の名前でない（ADR 0025、hub-host.ts）。
  'pairing_host_not_allowed',
  // 承認・拒否・失効の OS の確認で「やめる」を選んだ・別の確認を表示している（本人の判断 2026-10-22、ADR 0026）。
  'confirmation_declined',
  'confirmation_pending',
  // 一覧の要求が、後から始めた一覧・変更の操作に追い越された（古い一覧で表示と参照を戻さない）。
  'list_superseded',
  // 自宅の登録の確認を出した後に、このマシンのネットワークの指紋が変わった・読み取れなくなった（B03-08）。
  'home_network_changed',
  // 承認の確認に出した内容・状態が、確認の後に変わった（承認しない。内容を確かめ直す。B04-05、ADR 0031）。
  'preview_stale',
  // 入出力が止まっている間は、発言と承認を受け付けない（B04-05、ADR 0031）。
  'input_stopped',
  // 取消・再試行の確認に出す操作の内容（見出し）を、今の内容版で確かめられない（確認へ進ませない。B04-05、ADR 0031）。
  'content_unavailable',
  // キャンバスのユーザーの操作が古い版への操作で、その物の置き場所・存在が後から変わっていた（捨てた。UI-06、ADR 0032）。
  'canvas_conflict',
  // 音声の会話を始められない（音声レンダラーが使えない・始めている途中・会話中・接続できない。B05-06、ADR 0050）。
  'voice_unavailable',
  // 自動実行の取り消しで、対象がその後に変わっていたため中枢が自動では戻さなかった（B13-05、ADR 0153・0154）。
  'undo_target_changed',
  // 中枢が忘却の計画・実行を受け付けなかった（503。忘却の公開ゲートが閉じている・台帳の鍵がない・計画の数の上限など。
  // 理由は区別しない。UI-10、ADR 0183）。何も消していない。
  'forget_unavailable',
] as const;

export type DesktopIpcRejectReason =
  (typeof DESKTOP_IPC_REJECT_REASONS)[number];

export interface DesktopIoState {
  // ロック状態が取得できなければ unknown（07 §2）。
  readonly lockState: 'unlocked' | 'locked' | 'unknown';
  readonly stopScope: 'none' | 'local' | 'guest' | 'global';
  readonly ioEpoch: string;
}

export interface DesktopIpcSender {
  // 送信元が main の作った UI レンダラーの主フレームである（main が webContents から判定する）。
  readonly trustedSender: boolean;
  // ウィンドウが表示中かつ前面にある。再開を画面操作として扱う条件。
  readonly windowFocused: boolean;
}

export type DesktopAdmission =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: DesktopIpcRejectReason };

const reject = (reason: DesktopIpcRejectReason): DesktopAdmission => ({
  ok: false,
  reason,
});

const isChannel = (channel: string): channel is DesktopIpcChannel =>
  (DESKTOP_IPC_CHANNELS as readonly string[]).includes(channel);

// 本人の画面操作として受け付けるペアリングの手順（ADR 0025）。指紋の確認・コードの入力は本人の操作なので、
// ロック解除済みで、ウィンドウが表示中かつ前面のときだけ受け付ける。やめる（pairing_cancel）はいつでも。
export const DESKTOP_PAIRING_SCREEN_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.pairing_begin',
  'desktop.pairing_confirm',
  'desktop.pairing_submit',
  // 申請の承認・拒否と端末の失効も本人の画面操作（B03-06）。
  'desktop.claim_decide',
  'desktop.device_revoke',
  'desktop.pairing_open',
  // 自宅の登録（登録し直しを含む）も本人の画面操作（B03-08）。
  'desktop.home_register',
  // 発言・承認表示の準備・承認・取消・照合も本人の画面操作（B04-05）。
  'desktop.turn_submit',
  'desktop.operation_preview',
  'desktop.operation_approve',
  'desktop.operation_cancel',
  'desktop.operation_reconcile',
  'desktop.operation_retry',
  'desktop.operation_check',
  // キャンバスを前に出すのも本人の画面操作（UI-02。ロック中は呼ばず、キャンバスの中身を出さない）。
  'desktop.canvas_summon',
  // キャンバスのユーザーの操作も本人の画面操作（UI-06。前に出ているかは main が別に確かめる）。
  'desktop.canvas_user_op',
  // 予算の確認（超過枠の承認・見送り、M 超過の確認、手での精算）も本人の画面操作（B07-05）。
  'desktop.budget_overage_decide',
  'desktop.budget_overrun_review',
  'desktop.budget_manual_settle',
  // 最小の「続ける」も本人の画面操作（B05-06。外部への送信の同意の確認ダイアログを出す入口になる）。
  'desktop.voice_continue',
  // 音声の会話の操作（読み上げの停止・会話の終了・返し方の切り替え）も本人の画面操作（B05-05）。
  'desktop.voice_control',
  // 気づきの状態の変更（開く・今回は扱わない・再通知）も本人の画面操作（B11-05、ADR 0132）。外部へは送らない記録の操作
  // なので、入出力の停止中も受け付ける（停止の検査はしない）。
  'desktop.candidate_state',
  // 気づきの OS 通知の入・切の変更（ADR 0196）も本人の画面操作（前面）。音声・チャット・発言・島・キャンバスからは変えない。
  // 中枢の設定を変えるだけで外部へは送らないので、この端末の入出力の停止中も受け付ける（停止の検査はしない）。
  'desktop.candidate_alert_setting',
  // 気づきの根拠を見る（ADR 0201）も本人の画面操作（前面）。中枢が提供元から読み直すので、本人が前面で押したときだけ受け
  // 付ける（一覧のように後ろで読まない）。保存も外部への変更もしないので、入出力の停止中も受け付ける（停止の検査はしない）。
  'desktop.candidate_evidence',
  // 連携の取得範囲の変更も本人の画面操作（B08-02 P3・B09-05、ADR 0142）。保存そのものは送信ではなく、実際の取得は
  // 中枢の走査の調停を通るので、入出力の停止中も受け付ける（停止の検査はしない）。中枢の画面かどうかは main が別に確かめる。
  'desktop.connection_targets_update',
  // 選べる取得対象の読み取り（ADR 0145）も本人の画面操作。提供元への読み取りを伴うので、本人が前面で押したときだけ
  // 受け付ける（一覧のように後ろで読まない）。保存はせず外部へ送るものでもないので、入出力の停止中も受け付ける。
  'desktop.connection_targets_discover',
  // 自動実行の取り消しと安全停止の解除も本人の画面操作（B13-05、ADR 0154。設計 03 取り消しと安全停止）。どちらも中枢へ
  // 記録して中枢の検査（安全停止・版の照合）を通るので、この端末の入出力の停止中も受け付ける（停止の検査はしない）。
  'desktop.auto_action_undo',
  'desktop.safety_resume',
  // 家計の記録の分類の変更と削除も本人の画面操作（ADR 0162）。中枢へ記録するだけで外部へは送らないので、この端末の
  // 入出力の停止中も受け付ける（停止の検査はしない）。
  'desktop.household_category',
  'desktop.household_delete',
  // 利用通知の取り込みの入・切（ADR 0163）も本人の画面操作。止める側も再開する側も中枢の設定を変えるだけ。
  'desktop.household_intake',
  // 書き出しの取り込み（ADR 0164）も本人の画面操作。ファイルは main が OS のファイル選択で本人に選ばせる。
  'desktop.household_import',
  // 分類ごとの予算の変更（ADR 0166）も本人の画面操作。
  'desktop.household_budget',
  // 家計の記録の手入力（ADR 0167）も本人の画面操作。
  'desktop.household_add',
  // 家計の記録の中身の変更（ADR 0169）も本人の画面操作。
  'desktop.household_edit',
  // 家計の記録の CSV への書き出し（ADR 0172）も本人の画面操作。保存先は main が OS の保存先の選択で本人に選ばせる。
  'desktop.household_export',
  // レシートの写真の読み取りの入・切と読み取り（ADR 0177）も本人の画面操作。入にするときは main が OS の確認ダイアログを
  // 挟む。写真は main が OS のファイル選択で本人に選ばせる。
  'desktop.household_receipt_setting',
  'desktop.household_receipt_read',
  // 請求予定を消す（ADR 0179）も本人の画面操作。中枢へ記録するだけで外部へは送らないので、この端末の入出力の停止中も
  // 受け付ける（家計の記録の削除と同じ）。
  'desktop.household_bill_delete',
  // 忘却の計画を作らせる・確かめた計画の実行（UI-10、ADR 0183）も本人の画面操作。中枢の記録を消すだけで外部へは送らない
  // ので、この端末の入出力の停止中も受け付ける（停止の検査はしない）。実行は main が OS の確認ダイアログを 1 回挟む。
  'desktop.forget_plan',
  'desktop.forget_execute',
  // 保存してよい記憶の種類の設定の変更（ADR 0191）も本人の画面操作（前面）。音声・チャット・発言・島・キャンバスからは
  // 変えない。中枢の設定を変えるだけで外部へは送らないので、この端末の入出力の停止中も受け付ける（停止の検査はしない）。
  'desktop.memory_settings_change',
  // 保存モードの切り替え（UI-05 の段階 6、ADR 0189）も本人の画面操作。音声・チャット・発言・島・キャンバスからは切り替えない。
  // 中枢の保存の範囲を変えるだけで外部へは送らないので、この端末の入出力の停止中も受け付ける（記録しないモードに入るのを
  // 止めない）。
  'desktop.storage_mode_change',
  // 流れの表示先の移動（UI-05 の段階 5、ADR 0193）も本人の画面操作。音声・チャット・発言・島・キャンバスからは移さない。
  // 中枢の表示先の記録を変えるだけで外部へは送らないので、受付は止めない（停止中の端末へ移すことは、main が中枢へ送らずに断り、
  // 中枢も io_suspended で断る）。
  'desktop.display_handoff',
  // 記録しない会話の独立した確認の承認・断る（ADR 0197、U503）も本人の画面操作（前面）。音声・チャット・発言・島・キャンバス
  // からは承認しない。承認は外部変更につながるので、この端末の入出力の停止中は main が承認を送らない（断るは送る。main が
  // 決定ごとに確かめる。U603）。
  'desktop.private_confirmation_decide',
  // 区切りの指示（UI-05 の段階 2-ii、ADR 0205）も本人の画面操作（前面）。音声・チャット・島・キャンバス・入力バーからは
  // 送らない（文字の発言の照合表の言い回しは、中枢が発言の処理の中で行う別の入口）。中枢の区切りを変えるだけで外部へは
  // 送らないので、この端末の入出力の停止中も受け付ける（停止の検査はしない）。
  'desktop.segment_start',
  // 本体に接続し直す「再接続」（ADR 0215）も本人の画面操作（前面）。中枢への読み取り（bootstrap・snapshot・購読）を
  // やり直すだけで、結果の分からない変更を送り直さない。外部へは送らないので、この端末の入出力の停止中も受け付ける。
  'desktop.connection_retry',
];

// 外部へ送る画面操作（ADR 0177）。この端末の入出力の停止中は受け付けない（停止は外部への送信を止める操作なので）。
// 発言（turn_submit）の停止の検査は main が別に行う。
export const DESKTOP_EXTERNAL_SEND_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.household_receipt_read',
];

// ロック解除済みのときだけ受け付ける一覧（内容なので、ロック中・不明は出さない。B03-06）。
export const DESKTOP_UNLOCKED_CHANNELS: readonly DesktopIpcChannel[] = [
  'desktop.claims_list',
  'desktop.devices_list',
  // 自宅の登録の状態とこのマシンのネットワークの伏せた表示（B03-08）。
  'desktop.home_status',
  // キャンバスの物の中身（UI-07）。内容なので、ロック中・不明は出さない。描いている物の中身は後ろにある間も取るので、
  // 前面は求めない（メールの本文を開くときだけ、main が前に出ていることを別に確かめる）。
  'desktop.canvas_content',
  // 気づきの一覧（B11-05、ADR 0132）。題と期限は内容なので、ロック中・不明は出さない。前面は求めない。
  'desktop.candidates_list',
  // 連携の接続の一覧（B08-02 P3・B09-05、ADR 0142）。権限と取得対象は内容なので、ロック中・不明は出さない。前面は求めない。
  'desktop.connections_list',
  // 自動実行の一覧と安全停止の状態（B13-05、ADR 0154）。何を自動で行ったかは内容なので、ロック中・不明は出さない。
  // 前面は求めない。
  'desktop.auto_actions_list',
  // 家計簿の月ごとの合計と 1 か月の記録（ADR 0162）。金額・店名は内容なので、ロック中・不明は出さない。前面は求めない。
  'desktop.household_view',
  // 記憶の一覧（UI-10、ADR 0183）。記憶の本文は内容なので、ロック中・不明は出さない。前面は求めない（画面を開いたときに読む）。
  'desktop.memories_list',
];

// 要求を受け付けてよいか。最初に満たさない検査の拒否を返す。
// 状態欄・接続の状態の取得・入出力停止・ウィンドウを閉じる・クライアント終了・ペアリングをやめる・状態の層のパネルを
// 出す／しまう（UI-04。ロック中でも停止へ届くように。中身はロック中・不明なら main と画面が隠す）・音声の状態の取得と
// 外部への送信の同意の取り消し（B05-06。取り消しは送らない側の操作。中身はロック中・不明なら main が隠す）は、
// ロック中・不明・停止中でも受け付ける。ペアリングの手順は ロック解除済み → 画面操作 の順に検査する
// （手順の順序は main が検査する）。
// 再開は ロック解除済み → 画面操作 → この端末の停止 → 期待する io_epoch の一致 の順に検査する。
export function admitDesktopRequest(
  channel: string,
  expectedIoEpoch: string | null,
  state: DesktopIoState,
  sender: DesktopIpcSender,
): DesktopAdmission {
  if (!isChannel(channel)) return reject('invalid_request');
  if (!sender.trustedSender) return reject('untrusted_sender');
  if (DESKTOP_UNLOCKED_CHANNELS.includes(channel))
    return state.lockState === 'unlocked'
      ? { ok: true }
      : reject('device_locked');
  if (DESKTOP_PAIRING_SCREEN_CHANNELS.includes(channel)) {
    if (state.lockState !== 'unlocked') return reject('device_locked');
    if (!sender.windowFocused) return reject('screen_operation_required');
    if (
      DESKTOP_EXTERNAL_SEND_CHANNELS.includes(channel) &&
      state.stopScope !== 'none'
    )
      return reject('input_stopped');
    return { ok: true };
  }
  if (channel !== 'desktop.io_resume') return { ok: true };
  if (state.lockState !== 'unlocked') return reject('device_locked');
  if (!sender.windowFocused) return reject('screen_operation_required');
  if (state.stopScope === 'none') return reject('not_stopped');
  // 来客モード・全体停止の解除は中枢の操作（B03 以降）。デスクトップだけでは解除しない。
  if (state.stopScope !== 'local') return reject('core_required');
  if (expectedIoEpoch === null || expectedIoEpoch !== state.ioEpoch)
    return reject('io_epoch_mismatch');
  return { ok: true };
}

// 窓の役割（ADR 0032・0181）。キャンバス（画面ぴったりの 1 枚。AI が宣言的に置く物を描く）・状態の層（右の端に出す
// パネル。状態・停止・確認の一覧）・入力バー（画面の下）・島（画面の上の中央。ADR 0181 の段階 4 で足した 4 つ目の窓）。
// 窓ごとに使えるチャネルを分け、main は送信元の窓の役割でも受付を絞る（UI-02 で接続する。今の窓の受付
// admitDesktopRequest は変えない）。
export const DESKTOP_WINDOW_ROLES = [
  'canvas',
  'status',
  'input',
  'island',
] as const;

export type DesktopWindowRole = (typeof DESKTOP_WINDOW_ROLES)[number];

// 役割ごとに使える要求のチャネル。キャンバスは承認・停止・再開・取消・登録・失効・終了のチャネルを使えない
// （AI の部品が状態や停止を隠す・承認の画面に見せかけることを、構造で防ぐ）。入力バーは状態の取得と発言
// （B04-05 の desktop.turn_submit）と、キャンバスを前に出す（UI-02）だけ。承認表示の準備・承認・取消・照合・再試行・
// 状態の確認は状態の層だけ。キャンバスは自分を前に出せない（呼ぶのは本人の操作: 全体のショートカット・つまみ・入力バー）。
// 状態の層のパネルを出す・しまう（UI-04）も状態の層だけ。キャンバスは状態の層を隠せない・動かせない。
// 予算の確認（超過枠の承認・見送り、M 超過の確認、手での精算。B07-05）も状態の層だけ。
// キャンバスの物のユーザーの操作（UI-06）はキャンバスの窓だけ。承認・停止のチャネルとは別で、物の置き場所だけを変える。
// キャンバスの物の中身（UI-07）もキャンバスの窓だけ。読み取りだけで、状態の層・入力バー・従来の窓には本文を渡さない。
// 島（ADR 0181 の段階 4・U391 の暫定 (b)）は、状態の取得（状態欄・接続の状態・音声の状態を読むだけ）・停止・パネルを出す
// だけ。承認・取消・再開・登録・終了・発言・キャンバスを前に出すは使えない（島から確認を出さない。確認の入口はパネルのまま）。
export const DESKTOP_ROLE_CHANNELS: Readonly<
  Record<DesktopWindowRole, readonly DesktopIpcChannel[]>
> = {
  canvas: [
    'desktop.get_state',
    'desktop.canvas_user_op',
    'desktop.canvas_content',
  ],
  status: [
    'desktop.get_state',
    'desktop.io_stop',
    'desktop.io_resume',
    'desktop.window_hide',
    'desktop.client_quit',
    'desktop.get_connection',
    'desktop.pairing_begin',
    'desktop.pairing_confirm',
    'desktop.pairing_submit',
    'desktop.pairing_cancel',
    'desktop.claims_list',
    'desktop.claim_decide',
    'desktop.devices_list',
    'desktop.device_revoke',
    'desktop.pairing_open',
    'desktop.home_status',
    'desktop.home_register',
    'desktop.operation_preview',
    'desktop.operation_approve',
    'desktop.operation_cancel',
    'desktop.operation_reconcile',
    'desktop.operation_retry',
    'desktop.operation_check',
    'desktop.canvas_summon',
    'desktop.status_panel',
    // 予算の確認（B07-05）。承認・取消と同じく状態の層だけ。キャンバスの部品が承認の画面に見せかけられない。
    'desktop.budget_overage_decide',
    'desktop.budget_overrun_review',
    'desktop.budget_manual_settle',
    // 音声の状態の取得・最小の「続ける」・同意の取り消し（B05-06）。状態の層だけ。キャンバスの部品が「続ける」や同意に見せかけられない。
    'desktop.get_voice',
    'desktop.voice_continue',
    'desktop.voice_consent_revoke',
    'desktop.voice_control',
    // 気づきの一覧・状態の変更（B11-05、ADR 0132）。画面は従来の窓に置く（状態の層の画面は後の段階）。キャンバスの部品が
    // 気づきの操作に見せかけられないよう、キャンバス・入力バーには渡さない。
    'desktop.candidates_list',
    'desktop.candidate_state',
    // 気づきの OS 通知の入・切の変更（ADR 0196）。気づきの欄と同じく状態の層（と従来の窓）だけ。
    'desktop.candidate_alert_setting',
    // 気づきの根拠を見る（ADR 0201）。気づきの欄と同じく状態の層（と従来の窓）だけ。
    'desktop.candidate_evidence',
    // 連携の接続の一覧・取得範囲の変更（B08-02 P3・B09-05、ADR 0142）。画面は従来の窓の中枢の画面に置く。
    // キャンバスの部品が連携の操作に見せかけられないよう、キャンバス・入力バーには渡さない。
    'desktop.connections_list',
    'desktop.connection_targets_update',
    'desktop.connection_targets_discover',
    // 自動実行の一覧・取り消し・安全停止の解除（B13-05、ADR 0154）。画面は従来の窓に置く。キャンバスの部品が取り消しや
    // 解除に見せかけられないよう、キャンバス・入力バーには渡さない。
    'desktop.auto_actions_list',
    'desktop.auto_action_undo',
    'desktop.safety_resume',
    // 家計簿（ADR 0162）。画面は従来の窓に置く。キャンバスの部品が家計の記録の変更・削除に見せかけられないよう、
    // キャンバス・入力バーには渡さない。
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
    // 忘却の画面（UI-10、ADR 0183）。画面は従来の窓に置く。キャンバスの部品・入力バー・島が記憶の一覧を読んだり、忘却の
    // 計画・実行に見せかけたりできないよう、状態の層（と従来の窓）だけに渡す。
    'desktop.memories_list',
    'desktop.forget_plan',
    'desktop.forget_execute',
    // 保存してよい記憶の種類の設定の変更（ADR 0191）。忘却の画面と同じく状態の層（と従来の窓）だけ。
    'desktop.memory_settings_change',
    // 保存モードの切り替え（UI-05 の段階 6、ADR 0189）。パネル（と従来の窓）だけ。キャンバスの部品が記録しないモードの
    // 出入りに見せかけられないよう、キャンバス・入力バーには渡さない。島は記録しないモードの印を出すだけで、切り替えない
    // （U391 の島の最小のチャネルのまま）。
    'desktop.storage_mode_change',
    // 流れの表示先の移動（UI-05 の段階 5、ADR 0193）。状態の層のパネルだけ。キャンバスの部品が表示先の移動に見せかけ
    // られないよう、キャンバス・入力バー・島には渡さない。従来の窓（legacy）は全チャネルを持つが、表示のリースを取らない
    // 組み立て（キャンバス表示でない）では main が断る（U473）。
    'desktop.display_handoff',
    // 記録しない会話の独立した確認の承認・断る（ADR 0197、U503）。承認・取消と同じく状態の層だけ。キャンバスの部品が確認の
    // 承認に見せかけられないよう、キャンバス・入力バー・島には渡さない（島は承認を待つ確認があることを広げて知らせるだけ）。
    'desktop.private_confirmation_decide',
    // 区切りの指示「話を区切る」（UI-05 の段階 2-ii、ADR 0205）。状態の層のパネル（と従来の窓の会話のページ）だけ。
    // キャンバスの部品・入力バー・島が区切りの指示に見せかけられないよう、ほかの役割には渡さない。
    'desktop.segment_start',
    // 本体に接続し直す「再接続」（ADR 0215）。状態の層（と従来の窓）だけ。読み取りの接続をやり直すだけで、変更は送らない。
    'desktop.connection_retry',
  ],
  input: ['desktop.get_state', 'desktop.turn_submit', 'desktop.canvas_summon'],
  island: [
    'desktop.get_state',
    'desktop.io_stop',
    // 確認が必要な操作の数と操作の結果（島を広げるきっかけ）を読む。内容を変えるチャネルではない。
    'desktop.get_connection',
    'desktop.status_panel',
    // プライバシーと権限の専用の記号の「音声を外部へ送っている」を読む。
    'desktop.get_voice',
  ],
};

// 役割ごとに main から送る通知。電源・ロックの記録は状態の層だけ。接続の状態は状態の層と島だけ。キャンバスの記述はキャンバスの窓だけ。
export const DESKTOP_ROLE_NOTIFICATIONS: Readonly<
  Record<
    DesktopWindowRole,
    readonly (typeof DESKTOP_NOTIFICATION_CHANNELS)[number][]
  >
> = {
  // キャンバスの記述はキャンバスの窓だけに送る（状態の層・入力バーへは送らない）。
  canvas: [
    'desktop.state_changed',
    'desktop.canvas_changed',
    // 作業領域の外の幅（UI-06）。配置のエンジンの空ける場所の計算し直しに使う。
    'desktop.canvas_work_area',
  ],
  status: [
    'desktop.state_changed',
    'desktop.power_event',
    'desktop.connection_changed',
    // 音声の状態（B05-06）。外部へ送っている印・「続ける」は状態の層だけが描く。
    'desktop.voice_changed',
  ],
  input: ['desktop.state_changed'],
  // 島は状態欄・接続の状態（確認が必要な操作の数と結果）・音声の状態（外部へ送っている印）だけ。電源とロックの記録・
  // キャンバスの記述は受けない。
  island: [
    'desktop.state_changed',
    'desktop.connection_changed',
    'desktop.voice_changed',
  ],
};

// 送信元の窓の役割がそのチャネルを使えるか。未知のチャネルは使えない。
export function desktopChannelAllowedForRole(
  role: DesktopWindowRole,
  channel: string,
): boolean {
  return (DESKTOP_ROLE_CHANNELS[role] as readonly string[]).includes(channel);
}

export function desktopInputPermitted(state: DesktopIoState): boolean {
  return state.lockState === 'unlocked' && state.stopScope === 'none';
}

// ロック中・ロック状態不明では状態欄の内容を隠す（01 いつも見える状態）。
export function statusBarVisibility(
  lockState: DesktopIoState['lockState'],
): 'shown' | 'hidden' {
  return lockState === 'unlocked' ? 'shown' : 'hidden';
}

export type DesktopIoEvent =
  | { readonly kind: 'io_stop' }
  | { readonly kind: 'io_resume' }
  | { readonly kind: 'power'; readonly event: DesktopPowerEvent };

// 停止していなければこの端末の停止にして io_epoch を進める。既に停止中なら範囲も世代も変えない
// （来客モード・全体停止を local で上書きしない）。
function stopLocally(state: DesktopIoState): DesktopIoState {
  if (state.stopScope !== 'none') return state;
  return {
    ...state,
    stopScope: 'local',
    ioEpoch: (BigInt(state.ioEpoch) + 1n).toString(),
  };
}

// 端末の入出力・ロックの状態の遷移。io_resume は admitDesktopRequest で受け付けた後だけ適用する。
// ロック解除・スリープからの復帰では自動で再開しない（01、10 §1）。
export function nextDesktopIoState(
  state: DesktopIoState,
  event: DesktopIoEvent,
): DesktopIoState {
  if (event.kind === 'io_stop') return stopLocally(state);
  if (event.kind === 'io_resume')
    return state.stopScope === 'local'
      ? { ...state, stopScope: 'none' }
      : state;
  switch (event.event) {
    case 'lock_screen':
      return { ...stopLocally(state), lockState: 'locked' };
    case 'unlock_screen':
      return { ...state, lockState: 'unlocked' };
    case 'suspend':
      // 復帰後のロック状態を確かめるまで解除済みと扱わない（07 §2・§5）。
      return {
        ...stopLocally(state),
        lockState: state.lockState === 'unlocked' ? 'unknown' : state.lockState,
      };
    case 'resume':
      return state;
    case 'shutdown':
      return stopLocally(state);
  }
}

// 本人が中枢の画面の指紋から入力した最後の 4 桁が、端末が受け取った証明書の指紋（DER 全体の SHA-256 の
// 小文字の 16 進 64 桁）の最後の 4 桁と同じか（本人の判断 2026-10-21、ADR 0025）。大文字・小文字と空白は区別しない。
// 指紋の形が正しくないとき・4 桁の 16 進でないときは一致としない。
export function fingerprintTailMatches(
  fingerprint: string,
  typedTail: string,
): boolean {
  if (!/^[0-9a-f]{64}$/u.test(fingerprint)) return false;
  const tail = typedTail.replace(/\s/gu, '').toLowerCase();
  return /^[0-9a-f]{4}$/u.test(tail) && fingerprint.endsWith(tail);
}
