// 保存案の表ごとの方針（ADR 0010。0003 の表は ADR 0022、0004 の表は ADR 0029、0005 の表は ADR 0030、0006 の表は ADR 0036、0008 の表は ADR 0042、0009 の表は ADR 0046）。migrations の全版を適用した表と一致することを scripts/storage.test.mjs で検査する。
// retention は domain の RETENTION_RULES の ID、または期限の持ち方の説明。body は本文の置き場所。
// transaction は同じ短い transaction で書く表の組（08 §3・§5、11 §1A・§9）。

export type BodyPolicy = 'none' | 'sealed_refs';

export interface TablePolicy {
  readonly body: BodyPolicy;
  readonly retention: string;
  readonly transaction: string;
}

export const TABLE_POLICIES: Readonly<Record<string, TablePolicy>> = {
  schema_meta: {
    body: 'none',
    retention: 'permanent',
    transaction: 'migration',
  },
  sealed_blobs: {
    body: 'sealed_refs',
    retention: 'delete_at_of_owner',
    transaction: 'owner',
  },
  devices: {
    body: 'none',
    retention: 'until_revoked_and_removed',
    transaction: 'pairing',
  },
  pairing_sessions: {
    body: 'none',
    retention: 'pairing_code',
    transaction: 'pairing',
  },
  pairing_claims: {
    body: 'none',
    retention: 'pairing_code',
    transaction: 'pairing',
  },
  command_scopes: {
    body: 'none',
    retention: 'command_scope',
    transaction: 'connection',
  },
  // 0003（B03-03、ADR 0022）。MAC・SSID は HMAC だけ。登録は家ごとに 1 つ、報告は端末ごとに最新の 1 件。
  home_networks: {
    body: 'none',
    retention: 'until_replaced',
    transaction: 'home_network',
  },
  home_network_reports: {
    body: 'none',
    retention: 'latest_per_device',
    transaction: 'home_network',
  },
  // 0004（B04-03、ADR 0029）。発言への応答（ID・状態・決まった文だけ）。発言と同じ期限。
  turn_responses: {
    body: 'none',
    retention: 'turn_normal_or_turn_extended',
    transaction: 'conversation',
  },
  connections: {
    body: 'sealed_refs',
    retention: 'until_disconnected',
    transaction: 'connection',
  },
  sessions: {
    body: 'sealed_refs',
    retention: 'turn_normal_or_turn_extended',
    transaction: 'conversation',
  },
  turns: {
    body: 'sealed_refs',
    retention: 'turn_normal_or_turn_extended',
    transaction: 'conversation',
  },
  workflows: {
    body: 'none',
    retention: 'workflow_result',
    transaction: 'conversation',
  },
  input_snapshots: {
    body: 'none',
    retention: 'turn_normal_or_turn_extended',
    transaction: 'conversation',
  },
  operations: {
    body: 'none',
    retention: 'operation_receipt',
    transaction: 'operation',
  },
  operation_versions: {
    body: 'sealed_refs',
    retention: 'operation_body_then_operation_receipt',
    transaction: 'operation',
  },
  approvals: {
    body: 'none',
    retention: 'operation_receipt',
    transaction: 'operation',
  },
  operation_attempts: {
    body: 'none',
    retention: 'operation_receipt',
    transaction: 'operation',
  },
  // 0005（ADR 0030）: 用事。0011（ADR 0051）で正本を操作のレシートから分け、題名・期限・本文を自分の暗号文
  // （content_blob_id）に持つ。本人の削除操作で消え、掃除（J5 の 7 日・90 日）の対象にしない（03）。
  tasks: {
    body: 'sealed_refs',
    retention: 'until_owner_deletes',
    transaction: 'operation',
  },
  operation_steps: {
    body: 'none',
    retention: 'operation_receipt',
    transaction: 'operation',
  },
  command_receipts: {
    body: 'none',
    retention: 'command_receipt',
    transaction: 'operation',
  },
  event_outbox: {
    body: 'none',
    retention: 'event_outbox',
    transaction: 'operation',
  },
  async_context_guards: {
    body: 'none',
    retention: 'until_job_finished',
    transaction: 'operation',
  },
  auto_actions: {
    body: 'none',
    retention: 'undo_window',
    transaction: 'operation',
  },
  undo_records: {
    body: 'none',
    retention: 'undo_window',
    transaction: 'operation',
  },
  safety_breaker: {
    body: 'none',
    retention: 'permanent',
    transaction: 'operation',
  },
  safety_window_counts: {
    body: 'none',
    retention: 'window_length',
    transaction: 'operation',
  },
  budget_reservations: {
    body: 'none',
    retention: 'budget_record_after_settled_and_month_closed',
    transaction: 'budget',
  },
  live_sessions: {
    body: 'none',
    retention: 'until_settled',
    transaction: 'budget',
  },
  // 0006（B07-03、ADR 0036）: 超過枠の個別の承認と、予算月の状態（月ごとに 1 行、書き換えない）。
  budget_overage_approvals: {
    body: 'none',
    retention: 'until_consumed_or_expired_and_month_closed',
    transaction: 'budget',
  },
  budget_months: {
    body: 'none',
    retention: 'permanent',
    transaction: 'budget',
  },
  // 0007（B07-04、ADR 0037）: 本人による予算月の確かめ直し（書き換えない）。
  budget_month_confirmations: {
    body: 'none',
    retention: 'permanent',
    transaction: 'budget',
  },
  // 0008（B07-07、ADR 0042）: 採用した付帯クレジットの残高の観測（書き換えず消さない。巻き戻りを拒否する）。
  budget_credit_observations: {
    body: 'none',
    retention: 'permanent',
    transaction: 'budget',
  },
  // 0009（B05-03、ADR 0046）: 端末ごとの音声の世代と端末単位の停止（戻さない・消さない）。
  device_epochs: {
    body: 'none',
    retention: 'permanent',
    transaction: 'voice',
  },
  // 0009（B05-03、ADR 0046）: 来客モードと全体停止（家ごとに 1 行。再起動で解除しない）。
  io_stop_state: {
    body: 'none',
    retention: 'permanent',
    transaction: 'voice',
  },
  sync_scopes: {
    body: 'none',
    retention: 'until_disconnected',
    transaction: 'sync_publish',
  },
  sync_batches: {
    body: 'none',
    retention: 'sync_batch',
    transaction: 'sync_publish',
  },
  sync_staging: {
    body: 'none',
    retention: 'sync_batch',
    transaction: 'sync_page',
  },
  // 公開 Web 調査（B12-05、ADR 0141）。URL は保存しない（本文の置き場所なし）。
  // 抜粋・要約は公開ページの引用とその要約（本人の私的な本文ではない）ので封筒には入れず、
  // 列名も excerpt_text / summary_text として本文の列（PLAINTEXT_COLUMN_NAMES）と区別する。
  // 保持は workflow_result（終端から 7 日）で、起動時の research.recover と定期の掃除の research.purge_expired が
  // 期限切れを消す（ADR 0216）。
  research_jobs: {
    body: 'none',
    retention: 'workflow_result',
    transaction: 'research',
  },
  research_screenings: {
    body: 'none',
    retention: 'workflow_result',
    transaction: 'research',
  },
  research_attempts: {
    body: 'none',
    retention: 'workflow_result',
    transaction: 'research',
  },
  research_sources: {
    body: 'none',
    retention: 'workflow_result',
    transaction: 'research',
  },
  source_items: {
    body: 'sealed_refs',
    retention: 'source_body',
    transaction: 'sync_publish',
  },
  request_entities: {
    body: 'sealed_refs',
    retention: 'candidate_key',
    transaction: 'analysis',
  },
  request_entity_operations: {
    body: 'none',
    retention: 'candidate_key',
    transaction: 'operation',
  },
  related_analyses: {
    body: 'none',
    retention: 'until_superseded',
    transaction: 'analysis',
  },
  notification_candidates: {
    body: 'sealed_refs',
    retention: 'candidate_excerpt_then_key',
    transaction: 'analysis',
  },
  deliveries: {
    body: 'none',
    retention: 'candidate_key',
    transaction: 'delivery',
  },
  memories: {
    body: 'sealed_refs',
    retention: 'memory_review',
    transaction: 'memory',
  },
  memory_sources: {
    body: 'none',
    retention: 'memory_review',
    transaction: 'memory',
  },
  // 0010（B06-06b、ADR 0048）: 派生物の系譜（要約・抄録・抽出結果などと、その由来）。派生物を作る transaction で書く。
  derivations: {
    body: 'none',
    retention: 'derived_deadline_of_origins',
    transaction: 'owner',
  },
  forget_ledger: {
    body: 'none',
    retention: 'permanent',
    transaction: 'forget',
  },
  forget_ledger_items: {
    body: 'none',
    retention: 'permanent',
    transaction: 'forget',
  },
  user_directives: {
    body: 'sealed_refs',
    retention: 'until_user_removes_or_session_ends',
    transaction: 'conversation',
  },
  intent_shadow: {
    body: 'none',
    retention: 'same_as_turn',
    transaction: 'shadow',
  },
  deployments: {
    body: 'none',
    retention: 'permanent',
    transaction: 'deployment',
  },
  evaluation_results: {
    body: 'none',
    retention: 'permanent',
    transaction: 'deployment',
  },
  // 0016（家計簿の段階 1、ADR 0158）。記録の内容は暗号文。平文は出所の種類と鍵・月・状態・版・時刻だけ。
  // 本人が消すまで残す（削除は行を残して暗号文を消し、出所の鍵で作り直しを止める）。
  household_entries: {
    body: 'sealed_refs',
    retention: 'until_user_deletes',
    transaction: 'household',
  },
  // 店名（HMAC）→ 分類の規則。店名の平文は持たない。
  household_category_rules: {
    body: 'none',
    retention: 'until_replaced',
    transaction: 'household',
  },
  // 0017（ADR 0160）。利用通知メールの確かめ済みの記録。同期のメールの行が消えれば一緒に消える。
  household_mail_checks: {
    body: 'none',
    retention: 'source_body',
    transaction: 'household',
  },
  // 取得集合（provider, account_id, scope_id）ごとの取り込みの開始の時刻（0020。ADR 0170）。
  household_mail_baselines: {
    body: 'none',
    retention: 'until_replaced',
    transaction: 'household',
  },
  // 0018（ADR 0163）。本人の家計簿の設定（1 行だけ）。0022 でレシートの写真の読み取りの入・切を足した（ADR 0179）。
  household_settings: {
    body: 'none',
    retention: 'until_replaced',
    transaction: 'household',
  },
  // 0024（ADR 0191）。保存してよい記憶の種類の設定（1 行だけ。6 種類の on・off と 1 ずつだけ進む版）。記憶の保存と同じ
  // transaction で読む。
  memory_settings: {
    body: 'none',
    retention: 'until_replaced',
    transaction: 'memory',
  },
  // 0025（ADR 0196）。気づきの OS 通知の入・切（1 行だけ。on・off と 1 ずつだけ進む版）。通知の送出意図（deliveries）と同じ
  // transaction で読む。
  candidate_alert_settings: {
    body: 'none',
    retention: 'until_replaced',
    transaction: 'delivery',
  },
  // 0026（ADR 0201）。気づきの由来の位置（根拠を取り直す先。接続・口座・取得集合・カレンダーの ID・メールの引用の位置）。
  // 本文・引用は持たない。候補の作成と同じ transaction で書き、候補の題・抄録（7 日）・行（97 日・忘却）と一緒に消える。
  candidate_origin_locations: {
    body: 'none',
    retention: 'candidate_excerpt',
    transaction: 'analysis',
  },
  // 0019（ADR 0166）。分類ごとの予算（1 行だけ。金額は暗号文）。
  household_budgets: {
    body: 'sealed_refs',
    retention: 'until_replaced',
    transaction: 'household',
  },
  // 0021（ADR 0176）。請求予定（会社・金額・引き落とし日は暗号文。平文は出所の種類と鍵・状態・内容版・引き落とし日の月・
  // 時刻だけ）。家計の記録と同じく本人が消すまで残す。本人が消すと、行は残して状態を deleted にし、月と暗号文を消す
  // （0022、ADR 0179。出所の鍵で同じメールから作り直さない）。行の削除は DB の trigger が拒否する。
  household_bills: {
    body: 'sealed_refs',
    retention: 'until_user_deletes',
    transaction: 'household',
  },
};

// 本文・宛先・要約を平文で持ってはいけない列名。暗号文は *_blob_id で sealed_blobs を参照する。
export const PLAINTEXT_COLUMN_NAMES: readonly string[] = [
  'body',
  'text',
  'subject',
  'quote',
  'title',
  'summary',
  'excerpt',
  'content',
  'transcript',
  'email',
  'address',
  'recipients',
  'token',
  'secret',
  'utterance',
];

export interface ObservedPragmas {
  readonly journal_mode: string;
  readonly synchronous: number;
  readonly fullfsync: number;
  readonly foreign_keys: number;
  readonly secure_delete: number;
}

// 書込み接続の PRAGMA の読み戻し（08 §3、11 §9）。一つでも違えば外部変更を開始しない。
// 一致しても電源断で記録が残ることの証明ではない（X60 は未実施）。
export function pragmaReasons(
  observed: ObservedPragmas,
  platform: 'macos' | 'windows' | 'linux',
): string[] {
  const reasons: string[] = [];
  if (observed.journal_mode.toLowerCase() !== 'wal')
    reasons.push('journal_mode_not_wal');
  if (observed.synchronous !== 2) reasons.push('synchronous_not_full');
  if (platform === 'macos' && observed.fullfsync !== 1)
    reasons.push('fullfsync_off');
  if (observed.foreign_keys !== 1) reasons.push('foreign_keys_off');
  if (observed.secure_delete !== 1) reasons.push('secure_delete_off');
  return reasons;
}
