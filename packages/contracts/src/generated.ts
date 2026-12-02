// Generated from buddy.schema.json. Do not edit; run contracts:generate.

/**
 * B00 の契約（ADR 0002〜0011）。形式だけを表し、認可・状態遷移・意味の検査は domain と Core が行う。
 */
export type BuddyContract =
  | InputSnapshot
  | WireResponse
  | ModelOutcome
  | Interpretation
  | WorkflowRequest
  | WorkContext
  | ActionReadiness
  | OperationIntent
  | DispatchGuard
  | CommandContext
  | PreviewRequest
  | OperationPreview
  | OperationDisplay
  | ApprovalRequest
  | StateCommand
  | CommandReceipt
  | OperationSnapshot
  | EventEnvelope
  | EventPage
  | ApiError
  | BudgetReservation
  | CreditObservation
  | ModelEvaluationPlan
  | InteractionMode
  | ConversationContext
  | DelegationIntent
  | DelegationResult
  | PendingClarification
  | ResultView
  | ResponsePlan
  | AudioControl
  | Lease
  | LiveSessionRequest
  | LiveSessionAnswer
  | LiveSessionClose
  | LiveControlState
  | DeviceIOState
  | VoiceEvent
  | SessionControlPhrases
  | BudgetConfig
  | BudgetAdmissionRequest
  | BudgetAdmissionResult
  | BudgetTopUp
  | BudgetSettlement
  | PriceVersion
  | BudgetRuntimeConfig
  | BudgetUsageSummary
  | BudgetOverageApproval
  | BudgetOverageDecision
  | BudgetOverrunReview
  | BudgetManualSettlement
  | ExtractionWire
  | ExtractionResult
  | RequestEntity
  | RelatedAnalysis
  | CandidateSnapshot
  | CandidateListResponse
  | CandidateAlertSettings
  | CandidateAlertSettingsChangeRequest
  | CandidateNotice
  | SafetyNotice
  | CandidateEvidence
  | CandidateStateCommand
  | HouseholdOverview
  | HouseholdMonth
  | HouseholdCategoryChangeRequest
  | HouseholdCategoryChangeResult
  | HouseholdEntryDeleteRequest
  | HouseholdEntryDeleteResult
  | HouseholdBillDeleteRequest
  | HouseholdBillDeleteResult
  | HouseholdSettingsChangeRequest
  | HouseholdSettings
  | HouseholdImportRequest
  | HouseholdImportResult
  | HouseholdBudgetChangeRequest
  | HouseholdBudget
  | HouseholdEntryCreateRequest
  | HouseholdEntryContentChangeRequest
  | HouseholdReceiptSettingRequest
  | HouseholdReceiptSetting
  | HouseholdReceiptImageRequest
  | HouseholdReceiptResult
  | DesktopHouseholdReceiptView
  | CandidateEvidenceRequest
  | WebSearchRequest
  | WebSearchResponse
  | WebFetchRequest
  | WebFetchResult
  | WebResearchSource
  | WebResearchLimits
  | WebUsagePolicy
  | WebQueryScreening
  | WebSourceRecord
  | WebResearchStatus
  | WebResearchAttempts
  | SyncBatch
  | SyncScopeState
  | SyncStateResponse
  | ConnectorCapability
  | GraphAccountState
  | MemoryCandidateWire
  | MemoryCandidate
  | MemoryRecord
  | ForgetLedgerEntry
  | UserDirective
  | DeploymentManifest
  | EvaluationResult
  | IntentShadowRecord
  | ShadowCampaignState
  | ShadowCampaignSummary
  | IntentEvalCase
  | Bootstrap
  | Snapshot
  | SessionCreateRequest
  | SessionReceipt
  | TurnRequest
  | TurnResponse
  | HandoffRequest
  | HandoffState
  | AutoActionList
  | PolicyApprovalRecord
  | AutoExecutionPolicy
  | SafetyResumeRequest
  | SafetyState
  | IoStopRequest
  | IoStopResult
  | IoResumeRequest
  | EventStreamMessage
  | PairingStartRequest
  | PairingSession
  | PairingClaimRequest
  | PairingClaim
  | PairingDecisionRequest
  | PairingTokenRequest
  | DeviceCredential
  | PairingClaimList
  | DeviceList
  | DeviceRevokeRequest
  | HomeFingerprint
  | HomeFingerprintReport
  | HomeNetworkStatus
  | HomeRegistrationRequest
  | HomeRegistration
  | HomeRegistrationState
  | ConnectionList
  | ConnectionSummary
  | OAuthStartRequest
  | OAuthStart
  | ConnectionTargetsRequest
  | ConnectionDisconnectRequest
  | ConnectionTargetDiscovery
  | DesktopIpcRequest
  | DesktopIpcResponse
  | DesktopIpcNotification
  | DesktopStatusBar
  | CanvasDocument
  | CanvasOpBatch
  | DesktopCanvasView
  | StreamTurnRequest
  | StreamTurnResponse
  | StorageModeChangeRequest
  | StorageModeChangeResponse
  | StreamSegmentStartRequest
  | StreamSegmentStartResponse
  | StreamStorageModeView
  | PrivateConfirmationEntry
  | PrivateConfirmationList
  | PrivateConfirmationApprovalRequest
  | PrivateConfirmationDeclineRequest
  | PrivateConfirmationResult
  | CanvasUserOpRequest
  | CanvasUserOpResponse
  | CanvasContent
  | CanvasContentRequest
  | CanvasContentResponse
  | DesktopCanvasDisplaySettings
  | VoiceRendererRequest
  | VoiceRendererAck
  | LiveControlTransition
  | LeaseRenewalRequest
  | LeaseRenewalResponse
  | InputKindRule
  | ExternalSendConsent
  | ExternalSendConsentChange
  | ForgetLedgerFile
  | ForgetLedgerReplica
  | ForgetPlanRequest
  | ForgetPlanView
  | ForgetExecuteRequest
  | ForgetExecuteResult
  | MemoryListResponse
  | MemorySettings
  | MemorySettingsChangeRequest
  | ForgetLedgerSyncRequest
  | ForgetLedgerDelta
  | ForgetLedgerNotice
  | BackupManifest
  | RestoreResult
  | RetentionNotice
  | StorageBoundaryNotice
  | StorageModeState
  | RecoveryKeyRecord
  | RecoveryKeyDisplay
  | BackupConfig
  | BackupLocationCheck
  | RestoredOperation
  | DesktopVoiceView;
/**
 * Coreが付与する入力根拠。LLMや端末の申告をそのまま信用しない。sealedだけでは実行許可にならない。
 */
export type InputSnapshot =
  | {
      schema: 'buddy.input.v1';
      input_id: Id;
      session_id: Id;
      workflow_id: Id;
      turn_id: Id;
      origin: 'typed';
      request_revision: RequestRevision;
      transcript_revision: TranscriptRevision | null;
      text: string;
      captured_at: UtcTime;
      state: 'sealed';
      seal_reason: 'submitted_text';
      input_evidence: 'submitted_text';
      audio: null;
      policy_version: null;
      permission_revision: PermissionRevision;
      forgetting_generation: ForgettingGeneration;
    }
  | {
      schema: 'buddy.input.v1';
      input_id: Id;
      session_id: Id;
      workflow_id: Id;
      turn_id: Id;
      origin: 'typed';
      request_revision: RequestRevision;
      transcript_revision: TranscriptRevision | null;
      text: string;
      captured_at: UtcTime;
      state: 'sealed';
      seal_reason: 'user_corrected';
      input_evidence: 'submitted_text';
      audio: null;
      policy_version: null;
      permission_revision: PermissionRevision;
      forgetting_generation: ForgettingGeneration;
    }
  | {
      schema: 'buddy.input.v1';
      input_id: Id;
      session_id: Id;
      workflow_id: Id;
      turn_id: Id;
      origin: 'local_asr';
      request_revision: RequestRevision;
      transcript_revision: TranscriptRevision;
      text: string;
      captured_at: UtcTime;
      state: 'sealed';
      seal_reason: 'local_asr_segment';
      input_evidence: 'full_audio_segment';
      audio: AudioRange;
      policy_version: null;
      permission_revision: PermissionRevision;
      forgetting_generation: ForgettingGeneration;
    }
  | {
      schema: 'buddy.input.v1';
      input_id: Id;
      session_id: Id;
      workflow_id: Id;
      turn_id: Id;
      origin: 'live_fragment';
      request_revision: RequestRevision;
      transcript_revision: TranscriptRevision;
      text: string;
      captured_at: UtcTime;
      state: 'sealed';
      seal_reason: 'live_transcript_policy';
      input_evidence: 'live_policy_observed';
      audio: AudioRange;
      policy_version: PolicyVersion;
      permission_revision: PermissionRevision;
      forgetting_generation: ForgettingGeneration;
    }
  | {
      schema: 'buddy.input.v1';
      input_id: Id;
      session_id: Id;
      workflow_id: Id;
      turn_id: Id;
      origin: 'typed' | 'local_asr' | 'live_fragment';
      request_revision: RequestRevision;
      transcript_revision: TranscriptRevision | null;
      text: string;
      captured_at: UtcTime;
      state: 'collecting' | 'end_candidate' | 'superseded' | 'blocked';
      seal_reason: null;
      input_evidence:
        | 'submitted_text'
        | 'full_audio_segment'
        | 'live_policy_observed'
        | 'unverified';
      audio: AudioRange | null;
      policy_version: PolicyVersion | null;
      permission_revision: PermissionRevision;
      forgetting_generation: ForgettingGeneration;
    };
/**
 * B00初版のランダムUUID v4。認証情報ではない。
 */
export type Id = string;
/**
 * 本人の依頼（入力）の版。訂正が一つの依頼に確定したときだけ上がる（設計 07 §1、10 §5A）。抽出した依頼の版とは別の型。
 */
export type RequestRevision = string;
/**
 * 文字起こしの版（設計 10 §5A）。
 */
export type TranscriptRevision = string;
/**
 * UTC の RFC 3339 表現。区切りは大文字の T と Z だけ。JavaScript の Date で扱えないうるう秒は拒否する。元の地域時間と終日は別に扱う。
 */
export type UtcTime = string;
/**
 * Buddy 側の許可設定の版（設計 07 §1、08 §1）。
 */
export type PermissionRevision = string;
/**
 * 忘却台帳の世代（設計 03、08 §1・§6）。
 */
export type ForgettingGeneration = string;
/**
 * 音声接続・収音区間の世代。再接続・端末交代で進める（設計 07 §1、10 §1A・§5A）。
 */
export type AudioEpoch = string;
/**
 * 連番・カウンタ（イベント連番、音声 frame 番号、sample 位置）。版ではない。
 */
export type Sequence = string;
/**
 * 自動実行などの方針の版（設計 08 §1）。外部への送信の同意の文面の版にも使う（ADR 0038）。
 */
export type PolicyVersion = string;
export type IntentName =
  | 'query_schedule'
  | 'query_mail'
  | 'query_tasks'
  | 'query_memory'
  | 'create_task'
  | 'create_note'
  | 'label_mail'
  | 'draft_reply'
  | 'create_event'
  | 'update_event'
  | 'send_mail'
  | 'trash_mail'
  | 'undo_action'
  | 'update_task'
  | 'research'
  | 'memory_save'
  | 'memory_forget'
  | 'memory_correct'
  | 'dev_status'
  | 'handoff_screen'
  | 'smalltalk'
  | 'general_question'
  | 'consult'
  | 'unclear';
/**
 * 日付だけ、または地域日時。日付だけの値を 23:59 などの時刻に変換しない（設計 11 §5 D15）。
 */
export type DateOrDateTime = LocalDate | LocalDateTime;
export type LocalDate = string;
/**
 * タイムゾーンなしの地域日時。タイムゾーンは本人の設定から Core が付ける（設計 11 §3）。実在の日時かは意味検査で確認する。
 */
export type LocalDateTime = string;
/**
 * モデル呼出しの結果（ADR 0070）。成功と失敗を分け、失敗の原因を保つ。失敗は自動では再試行しない。
 */
export type ModelOutcome =
  | {
      kind: 'ok';
      value: WireResponse;
      profile_id: ProfileId;
      usage: ModelUsage;
      retryable: false;
    }
  | {
      kind:
        | 'refused'
        | 'truncated'
        | 'invalid_schema'
        | 'invalid_semantics'
        | 'timeout'
        | 'unavailable'
        | 'budget_denied'
        | 'cancelled'
        | 'stale';
      /**
       * 利用者が手で再試行したときに成功し得るか。true でも自動の再送・JSON 修復・上位モデルでの再試行をしない（ADR 0070）。
       */
      retryable: boolean;
      /**
       * 出力の一部を受け取ったときの usage。観測できないときは null にし、推測で埋めない。
       */
      usage: ModelUsage | null;
    };
/**
 * モデル・endpoint 別の profile の ID（ModelProfile.profile_id、設計 05 P02）。予約・受付で同じ型を使う（ADR 0034）。
 */
export type ProfileId = string;
/**
 * 元サービスが返す対象の版（etag、履歴 ID など）。不透明な文字列で、大小比較しない（設計 07 §1、11 §3）。
 */
export type SourceRevision = string;
/**
 * 取得範囲（scope）の版（設計 11 §1A）。
 */
export type ScopeRevision = string;
/**
 * 同期の公開世代（設計 11 §1・§1A）。外部サービスの同時点 snapshot を意味しない。
 */
export type PublishedGeneration = string;
export type Hash = string;
/**
 * 結果の出力先とした会話接続の世代（設計 07 §5、08 §5）。
 */
export type SessionEpoch = string;
/**
 * 関連解析の判定の版（設計 11 §5B）。
 */
export type AnalysisRevision = string;
/**
 * 承認対象として確定した変更内容。ラベル変更（H01）・返信の下書き・用事の登録（ADR 0027）と、送信・予定の変更・参加者のいる予定の作成・ごみ箱（ADR 0075）。content_hash はこの確定 intent 全体の JCS+SHA-256。依頼ID・表示端末・state_revisionを混ぜない。
 */
export type OperationIntent =
  | LabelOperationIntent
  | DraftReplyOperationIntent
  | TaskOperationIntent
  | MailSendOperationIntent
  | CalendarUpdateOperationIntent
  | CalendarCreateWithAttendeesOperationIntent
  | MailTrashOperationIntent
  | DraftDeleteOperationIntent
  | TaskDeleteOperationIntent
  | CalendarEventCreateOperationIntent
  | CalendarEventDeleteOperationIntent;
/**
 * 承認対象の内容版。宛先・本文・対象・影響・前提が変わったときだけ上がる（設計 07 §1、08 §1）。
 */
export type ContentVersion = string;
/**
 * IANA タイムゾーン名。実在の確認は意味検査で行う（設計 07 §1）。
 */
export type TimeZone = string;
/**
 * 画面承認が必要な外部変更の 4 種類（設計 04 表、08 §1〜§4、ADR 0075）。完全削除の操作はない。
 */
export type ApprovalRequiredOperationKind =
  | 'mail.send'
  | 'calendar.event.update'
  | 'calendar.event.create_with_attendees'
  | 'mail.trash';
/**
 * 処理状態の更新番号。競合検査用で、内容が同じなら ContentVersion は変えない（設計 07 §1、08 §1）。
 */
export type StateRevision = string;
/**
 * 受付ACKとdurable ACK。どちらも外部変更の成功ではない。
 */
export type CommandReceipt =
  | {
      request_id: Id;
      command_id: Id;
      operation_id: Id;
      state_revision: StateRevision;
      status: 'accepted';
      committed_state_revision: null;
    }
  | {
      request_id: Id;
      command_id: Id;
      operation_id: Id;
      state_revision: StateRevision;
      status: 'durable';
      committed_state_revision: StateRevision;
    };
/**
 * 操作の種類。確定 intent の action.kind と同じ値（ADR 0027・0075・0156・0157・0198）。経路（Read / LocalCommand / RemoteMutation）はコードの表が決める。
 */
export type OperationKind =
  | 'mail.labels.change'
  | 'mail.draft.create'
  | 'task.create'
  | 'mail.send'
  | 'calendar.event.update'
  | 'calendar.event.create_with_attendees'
  | 'mail.trash'
  | 'mail.draft.delete'
  | 'task.delete'
  | 'calendar.event.create'
  | 'calendar.event.delete';
/**
 * DB の世代。通常の再起動では維持し、バックアップ復元・新規作成で新しい値にする。等値比較だけに使う（設計 07 §1・§4、ADR 0003）。
 */
export type StoreGeneration = string;
/**
 * 中枢が発行する不透明なイベント位置。認証の代わりにしない（設計 07 §4）。
 */
export type EventCursor = string;
/**
 * 予約行の版。追加予約（top-up）ごとに上がる（ADR 0006）。
 */
export type ReservationRevision = string;
/**
 * 単価の版の ID（設計 05 費用の計算 D15）。設定で決める不透明な ID で、順序比較しない（ADR 0006・0034）。
 */
export type PriceVersionId = string;
/**
 * 暦月（予算月など）。
 */
export type YearMonth = string;
/**
 * 予算枠の ID（設定で決める。例: llm、llm.background）。個人の金額は設定の値に置き、契約には含めない。
 */
export type BudgetPoolId = string;
/**
 * 通貨単位の百万分の一を整数文字列で表す。通貨変換はしない。18 桁まで（SQLite の 64 ビット整数に収まる。ADR 0034）。合計の桁あふれは保存・集計の側で検査する。
 */
export type Amount = string;
/**
 * 付帯クレジットの更新周期の ID。provider と周期の開始日（UTC の日付）を : でつなぐ（例: anthropic:2030-10-01）。予算月とは別。メールアドレス・自由文・キーを入れない（ADR 0034）。
 */
export type CreditCycleId = string;
/**
 * 入力と出力の組み合わせ（設計 10 §6A、D14）。④文字→音声は作らない。
 */
export type InteractionMode =
  | {
      input_kind: 'voice_live';
      output_mode: 'voice';
    }
  | {
      input_kind: 'text';
      output_mode: 'text';
    }
  | {
      input_kind: 'voice_local';
      output_mode: 'text';
    };
/**
 * 発言の入力の種類（設計 10 §4）。voice_live は GPT-Live-1 の文字起こし、voice_local は端末内の音声認識（③）、text は文字入力。
 */
export type InputKind = 'voice_live' | 'voice_local' | 'text';
/**
 * サイドバンド制御経路の世代（設計 10 §2A）。
 */
export type ControlEpoch = string;
/**
 * 結果の種類と画面部品（設計 10 §6A、ADR 0005）。
 */
export type ResultViewKind =
  | 'schedule_cards'
  | 'task_rows'
  | 'insight_rows'
  | 'mail_rows'
  | 'memory_rows'
  | 'completion_line'
  | 'approval_link'
  | 'clarification'
  | 'speech_bubble'
  | 'accepted_line'
  | 'status_line'
  | 'undo_list_link';
/**
 * 定型文の版。定型文はコードの部品として版管理する（設計 10 §5、§6A）。
 */
export type TemplateVersion = string;
/**
 * キャンバスの記述の版（ADR 0032）。Core が変更の束ごとに 1 進める。state_revision・request_revision とは別。
 */
export type CanvasRevision = string;
/**
 * キャンバスの中の物の名前（ADR 0032）。同じキャンバスの中だけで一意。操作 ID・会話 ID などの内部の識別子を使わない。
 */
export type CanvasItemId = string;
/**
 * まとまりの名前（ADR 0032）。同じまとまりの物を近くに置く。
 */
export type CanvasGroupId = string;
/**
 * 停止命令（設計 10 §1A F03、02 停止）。現在の世代にだけ作用し、古い世代の開始・再生・ASR 結果・遅着 ACK では解除しない。理由ごとの再開条件は domain の表（ADR 0005）。会話の終了と処理の取消は別の命令。
 */
export type AudioControl =
  | {
      action: 'stop_playback';
      reason: 'user_stop' | 'barge_in';
      device_id: Id;
      scope: null;
      io_epoch: IoEpoch;
      audio_epoch: AudioEpoch | null;
      output_epoch: OutputEpoch;
      issued_by: 'device' | 'core';
      issued_at: UtcTime;
    }
  | {
      action: 'close_voice_session';
      reason:
        | 'silence'
        | 'output_mode_text'
        | 'budget_reached'
        | 'private_conversation'
        | 'conversation_ended'
        | 'device_move'
        | 'provider_failure'
        | 'sideband_lost'
        | 'consent_revoked';
      device_id: Id;
      scope: null;
      io_epoch: IoEpoch;
      audio_epoch: AudioEpoch;
      output_epoch: OutputEpoch;
      issued_by: 'device' | 'core';
      issued_at: UtcTime;
    }
  | {
      action: 'suspend_io';
      reason:
        | 'device_io_stop'
        | 'os_lock'
        | 'guest_mode'
        | 'global_stop'
        | 'device_revoked'
        | 'core_lease_lost';
      device_id: Id;
      scope: 'local' | 'guest' | 'global';
      io_epoch: IoEpoch;
      audio_epoch: AudioEpoch | null;
      output_epoch: OutputEpoch;
      issued_by: 'device' | 'core';
      issued_at: UtcTime;
    };
/**
 * 端末入出力の世代。進めた後は古い世代の要求・結果を拒否する（設計 10 §1A）。
 */
export type IoEpoch = string;
/**
 * 再生出力の世代。読み上げ停止で進める（設計 10 §1A）。
 */
export type OutputEpoch = string;
/**
 * OS のロック状態（設計 07 §2）。取得できなければ unknown とし、解除済みと扱わない。
 */
export type LockState = 'unlocked' | 'locked' | 'unknown';
/**
 * 入出力停止の範囲（設計 02 停止、07 §2・§5）。none は停止していない、local はこの端末、guest は来客モード、global は全体停止。来客モードと全体停止は全端末の入出力許可を止めるが、外部へ送った処理の取消ではない。
 */
export type IoStopScope = 'none' | 'local' | 'guest' | 'global';
/**
 * 状態欄の音声状態（設計 01 いつも見える状態）。呼びかけ待ち・会話中・読み上げ中・この端末では停止中・全体停止中・会話予算の上限で音声停止中・記録しない会話のため音声OFF・聞き取り中（文字で返す）。
 */
export type VoiceState =
  | 'waiting_wake_word'
  | 'conversation_live'
  | 'reading_aloud'
  | 'device_stopped'
  | 'global_stopped'
  | 'budget_voice_stopped'
  | 'private_voice_off'
  | 'listening_text_reply';
/**
 * 同じ課金対象（provider・モデル・endpoint・課金の種類）の単価の系列。同じ price_key の版は適用期間が重ならない（ADR 0034）。
 */
export type PriceKey = string;
/**
 * 単価の適用期間の境目の時刻。UTC の RFC 3339 で、小数秒はミリ秒（3 桁）まで。期間の重なりと隣接をミリ秒で正確に比べるため（ADR 0034）。
 */
export type PriceTime = string;
/**
 * 課金区分（設計 05 費用の計算 D15・F02）。output_tokens は思考を含む。cached_input_tokens は精算だけに使い、M は非命中の input_tokens の単価で見積もる。search_requests は検索、live_seconds は会話の接続時間。
 */
export type PriceCategory =
  | 'input_tokens'
  | 'cached_input_tokens'
  | 'output_tokens'
  | 'tool_calls'
  | 'search_requests'
  | 'live_seconds';
/**
 * 課金量（token・秒・回）を表す負でない整数の文字列。18 桁まで（ADR 0034）。
 */
export type QuantityString = string;
/**
 * 負でない 10 進の小数（小数点以下 6 桁まで）。為替・安全係数に使う。浮動小数点数にしない（ADR 0034）。
 */
export type DecimalString = string;
/**
 * 枠の予算保留の理由（01 いつも見える状態の「予算保留」）。limit_reached は精算済み額＋未精算の M が上限に達した、overrun_review_pending は M 超過の確認待ち、ancestor_held は祖先の枠の保留、config_invalid は設定の検査に失敗して有料処理を止めている。理由のコードを利用者に見せない。
 */
export type BudgetHoldReason =
  | 'limit_reached'
  | 'overrun_review_pending'
  | 'ancestor_held'
  | 'config_invalid';
/**
 * 期限（設計 11 §3 D15、§5 D15、修正案 R03）。
 */
export type Deadline =
  | {
      kind: 'instant';
      local_datetime: LocalDateTime;
      zone: TimeZone;
      original_text: string;
    }
  | {
      kind: 'date';
      date: LocalDate;
      original_text: string;
    }
  | {
      kind: 'unresolved';
      reason:
        | 'missing_year'
        | 'missing_date'
        | 'relative'
        | 'conflict'
        | 'missing_zone';
      original_text: string;
    }
  | {
      kind: 'none';
    };
/**
 * 抽出した依頼（request_entity）の版（設計 11 §5A）。本人の依頼の版 RequestRevision と同じ object に並べない。
 */
export type RequestEntityRevision = string;
/**
 * 気づきの OS 通知の入・切の設定の版（ADR 0003 の共通の 10 進の形）。まだ変えていなければ 0、変えるたびに 1 進む（ADR 0196）。
 */
export type CandidateAlertSettingsRevision = string;
/**
 * 本人の家計簿の設定の版（ADR 0003 の共通の 10 進の形）。まだ変えていなければ 0、変えるたびに 1 進む（ADR 0163）。利用通知の取り込みの入・切とレシートの写真の読み取りの入・切で共通の版（ADR 0179）。
 */
export type HouseholdSettingsRevision = string;
/**
 * 家計簿の分類（ADR 0158、U319）。支出の 16 分類（一般的な家計簿の大項目）・その他・未分類は支出、income は収入、transfer は振替だけに使う。表示名は domain の HOUSEHOLD_CATEGORIES が持つ。
 */
export type HouseholdCategoryId =
  | 'food'
  | 'cash_card'
  | 'transport'
  | 'hobby'
  | 'daily_goods'
  | 'clothing_beauty'
  | 'special'
  | 'social'
  | 'housing'
  | 'utilities'
  | 'car'
  | 'insurance'
  | 'tax_social'
  | 'education'
  | 'communication'
  | 'health_medical'
  | 'other'
  | 'uncategorized'
  | 'income'
  | 'transfer';
/**
 * 分類ごとの予算の版（ADR 0003 の共通の 10 進の形）。まだ決めていなければ 0、変えるたびに 1 進む（ADR 0166）。
 */
export type HouseholdBudgetRevision = string;
/**
 * レシートの写真を外部のモデルの画像の読み取りへ送る設定（ADR 0177、U363）。既定は off（送らない）。on は本人が家計簿の欄で明示的に入にした状態で、本人が選んだ一枚の写真をその都度の画面操作でだけ送る。unavailable は中枢に読み取りの口（provider と profile）がないので入にできない（保存した値によらない）。入・切は家計簿の設定として DB に保存し、中枢を起動し直しても変わらない（ADR 0179、U364）。
 */
export type HouseholdReceiptReadingState = 'on' | 'off' | 'unavailable';
/**
 * 家計の記録の内容版（ADR 0003 の共通の 10 進の形。保存する値は 1 から始まり、分類を変えるたびに 1 進む。ADR 0158）。変更・削除の照合に使う。
 */
export type HouseholdRevision = string;
/**
 * 家計の記録の向き（ADR 0158）。振替（カードの引き落とし・口座間の移動）は支出・収入の合計に入れない（U321）。
 */
export type HouseholdDirection = 'expense' | 'income' | 'transfer';
/**
 * レシートの写真 1 枚の読み取りの結果（ADR 0177）。外部のモデルの応答を中枢が家計の記録の検査で確かめ直した後の値で、候補か、候補にしなかった理由。
 */
export type HouseholdReceiptResult =
  | {
      result: 'candidate';
      candidate: HouseholdReceiptCandidate;
      /**
       * @maxItems 0
       */
      reasons: [];
    }
  | {
      result: 'not_candidate';
      candidate: null;
      /**
       * @minItems 1
       */
      reasons: [HouseholdReceiptReason, ...HouseholdReceiptReason[]];
    };
/**
 * 読み取りの結果を候補にしなかった理由（ADR 0177）。unreadable は写真から読めなかった、several_receipts は一枚にレシートが二枚以上、currency_not_yen は円と確かめられない、total_unreadable は合計を読めない、items_total_mismatch は品目の和が合計と合わない、long_digits はカード番号らしい 12 桁以上の数字の並びがある、reply_invalid は応答が決まった形でない・記録の検査に合わない、refused は外部のモデルが断った。
 */
export type HouseholdReceiptReason =
  | 'unreadable'
  | 'several_receipts'
  | 'currency_not_yen'
  | 'total_unreadable'
  | 'items_total_mismatch'
  | 'long_digits'
  | 'reply_invalid'
  | 'refused';
/**
 * 端末の main が画像を送らなかった理由（ADR 0177）。形式が JPEG・PNG でない、壊れている・読めない、大きすぎる（20 MiB を超える、縮めても 180 KiB に収まらない）、縦横が大きすぎる（1 辺 12,000 または 5,000 万画素を超える）、小さすぎる（短い辺が 64 未満）、細長すぎる（長い辺が短い辺の 16 倍を超える）、JPEG にし直した後も付帯情報（APP1 の Exif・XMP、APP11、APP13、コメント、画像の終わりの後ろのバイト列）が残っている。
 */
export type HouseholdReceiptImageProblem =
  | 'image_format_unsupported'
  | 'image_unreadable'
  | 'image_too_large'
  | 'image_dimensions_too_large'
  | 'image_too_small'
  | 'image_aspect_ratio_too_large'
  | 'image_metadata_present';
/**
 * 検索語の機械検査が拒否した理由（B12-02、ADR 0127）。検査は下限で、氏名・予定の詳細などの私的情報を見分けられない。見分けられない分は、検索語の入力元を本人の質問に限る前提で守る。
 */
export type WebQueryRejectReason =
  | 'empty'
  | 'too_long'
  | 'too_many_words'
  | 'line_break'
  | 'email_address'
  | 'phone_number'
  | 'secret_like_token'
  | 'contains_url';
/**
 * 公開 Web 調査の状態（B12-02、ADR 0125）。completed だけが結果と出典を持ち、完了と表示できる。no_results・failed・canceled は終端、held は本人の操作や予算の回復を待つ保留。
 */
export type WebResearchState =
  | 'accepted'
  | 'searching'
  | 'reading'
  | 'summarizing'
  | 'completed'
  | 'no_results'
  | 'held'
  | 'failed'
  | 'canceled';
/**
 * 完了にならなかった理由（B12-02、ADR 0125）。検索の失敗と 0 件は区別し、読めたページが無いときは完了にしない。低い層の原因（取得の失敗の種類）は B12-02 の PR2 で足す。
 */
export type WebResearchStopReason =
  | 'zero_hits'
  | 'budget_held'
  | 'query_rejected'
  | 'search_failed'
  | 'no_readable_page'
  | 'summary_failed'
  | 'user_canceled'
  | 'superseded';
/**
 * 検索の呼出しが失敗した原因（B12-02 P2、ADR 0129）。0 件（zero_hits）は失敗ではない。
 */
export type WebSearchFailureCause =
  | 'timeout'
  | 'http_error'
  | 'rate_limited'
  | 'unauthorized'
  | 'invalid_response'
  | 'network_error';
/**
 * 検索を送らずに断った理由（B12-02 P2、ADR 0128）。search_limit は 1 依頼 3 検索の上限、budget_denied は予算の門（B07）、query_rejected は検索語の検査（ADR 0127）。送っていないので検索の回数には数えない。
 */
export type WebSearchDenial =
  'search_limit' | 'budget_denied' | 'query_rejected';
/**
 * ページの取得の結果の種類（B12-02 P2、ADR 0129）。read だけが根拠になる。読めない形式（PDF 等）・会員限定・本文が空は、取得はできても根拠にならないので別に数える。blocked_target は接続の前に拒否した（B12-04）。
 */
export type WebPageOutcome =
  | 'read'
  | 'unreadable_format'
  | 'login_required'
  | 'empty_text'
  | 'blocked_target'
  | 'too_large'
  | 'timeout'
  | 'redirect_limit'
  | 'redirect_loop'
  | 'http_error'
  | 'network_error';
/**
 * 要約の結果（B12-02 P2、ADR 0129）。読めたページがあっても、要約が作れなければ完了にしない。
 */
export type WebResearchSummaryOutcome =
  'not_attempted' | 'ok' | 'budget_denied' | 'failed';
/**
 * 同期の実行担当の世代（設計 11 §1A）。再起動で新しい担当になると上がり、旧担当の遅着ページ・公開要求を拒否する。
 */
export type ExecutorGeneration = string;
/**
 * 連携の提供元（設計 04 接続・権限）。
 */
export type ConnectionProvider = 'google' | 'microsoft';
/**
 * connector が読める対象（設計 04 接続・権限、08 §3）。書込みの前提の読み直しと結果の照合もこの読み取りだけを使う。
 */
export type ConnectorReadKind =
  'permission' | 'mail.message' | 'mail.draft' | 'calendar.events';
/**
 * 送出の直前に前提（対象の版・許可）を確かめる方法（設計 08 §3、ADR 0027）。
 */
export type PreconditionMethod =
  'conditional_request' | 'recheck_before_dispatch' | 'not_required';
/**
 * 結果不明のときに外部の状態を探す方法（設計 08 §3、ADR 0027）。
 */
export type LookupMethod = 'by_remote_id' | 'by_operation_marker' | 'none';
/**
 * 結果の照合の範囲（設計 08 §3、ADR 0027）。
 */
export type ReconcileScope =
  'exact_target' | 'operation_marker' | 'local_transaction';
/**
 * 操作の工程（設計 08 §4、ADR 0027・0198）。2 工程の操作はこの順にだけ進める。
 */
export type OperationStepKind =
  | 'apply_labels'
  | 'create_draft'
  | 'send'
  | 'create_task'
  | 'send_mail'
  | 'update_event'
  | 'create_event_with_attendees'
  | 'trash_mail'
  | 'delete_draft'
  | 'delete_task'
  | 'create_event'
  | 'delete_event';
/**
 * Outlook のアカウント種別（設計 04 接続・権限）。接続時に特定し、個人と職場・学校で使える範囲を分ける。
 */
export type GraphAccountKind = 'personal' | 'work_or_school';
/**
 * Microsoft Graph の委任されたユーザー権限だけを使う（設計 04 接続・権限）。組織全体のアプリ権限へ切り替えない。
 */
export type GraphDelegationScope = 'delegated_user';
/**
 * 接続・取得を拒否された理由（設計 04 接続・権限、QA22・QA23）。拒否を成功として扱わないための語彙。
 */
export type GraphRejectionReason =
  | 'insufficient_permission'
  | 'organization_policy'
  | 'admin_consent_required'
  | 'tenant_restriction'
  | 'unknown';
/**
 * Outlook のカテゴリの扱い（設計 11 §5A、D7）。初期版は案の表示だけで、If-Match の検証ができるまで自動付与しない。
 */
export type GraphCategoryUpdateMode = 'display_only';
/**
 * 要約記憶の種類（設計 11 §7）。保存できるのは本人が初期設定で許可した種類だけ。
 */
export type MemoryKind =
  'preference' | 'goal' | 'person' | 'routine' | 'lexicon' | 'progress';
/**
 * 記憶の由来（発言・元情報・別の記憶）。本文は持たない（設計 03 忘却と再取り込み）。発言（turn）と別の記憶（memory）は Buddy 内の ID（Id）、元情報（source_item）は元サービスの ID（OriginalSourceId）に限る（ADR 0040）。
 */
export type MemorySourceRef =
  | {
      source_kind: 'turn' | 'memory';
      source_id: Id;
    }
  | {
      source_kind: 'source_item';
      source_id: OriginalSourceId;
    };
/**
 * 元サービスの対象 ID（メール・予定・添付などの provider の ID）の文字列表現（ADR 0040）。英数字と . _ : = + ~ - だけで 256 文字まで。これは文字種と長さの制限で、文（Forget. など許可文字だけの文字列）と ID は区別できない。ID であることは、Core が信頼できる元情報（自分の DB の行）から解決した値だけを書くことで守る（台帳・複製には生の値を書かず HMAC にする。LedgerSourceRef）。内部の ID（turn・memory）は Id を使う。
 */
export type OriginalSourceId = string;
/**
 * 忘却台帳の由来の参照（ADR 0040）。発言（turn）と別の記憶（memory）は Buddy 内の ID（Id）。元情報（source_item）は元サービスの ID の生の値を書かず、台帳用の鍵による用途別の HMAC-SHA256（64 桁の小文字 16 進。source_id_hmac）だけを書く。HMAC の入力と鍵は ADR 0040。Core が信頼できる元情報（自分の DB の行）から解決した値を HMAC に通したものだけを書く。形の検査は 64 桁の 16 進かどうかだけで、HMAC であること自体は保証しない。
 */
export type LedgerSourceRef =
  | {
      source_kind: 'turn' | 'memory';
      source_id: Id;
    }
  | {
      source_kind: 'source_item';
      source_id_hmac: Hash;
    };
/**
 * 採否を決める用途（設計 05 評価の進め方）。全用途をまとめた値は置かない。memory_extraction は独立した用途で、正解付きセットができるまで未評価（ADR 0008）。
 */
export type EvaluationUse =
  | 'intent_args'
  | 'mail_extraction'
  | 'reply_draft'
  | 'research_summary'
  | 'consult_summary'
  | 'memory_extraction'
  | 'voice_conversation'
  | 'local_asr';
/**
 * 有料の受付全体を止めている理由（B07-04、ADR 0037）。config_invalid は実行時の設定ファイルが読めない・検査に通らない、clock_regressed は時計が今の予算月の始まりより前へ戻った、calendar_mismatch は記録した予算月の始まりと tz データで求め直した値が食い違う（U23）、reservation_pool_unknown は今の設定で経路を解けない予約がある、calendar_unavailable は予算月の状態を読めない。予算月の確かめ直しは本人の確認で行う。理由のコードを利用者に見せない。
 */
export type BudgetGateHoldReason =
  | 'config_invalid'
  | 'clock_regressed'
  | 'calendar_mismatch'
  | 'reservation_pool_unknown'
  | 'calendar_unavailable';
/**
 * クレジットを充てる profile（Claude）の保留の理由（MA05、ADR 0042）。credit_unknown は残高の観測がない・不明・読めない、credit_expired は周期が終わった・失効、credit_stale は共有の組織の観測が古い、credit_exhausted は残高から未精算の最大負担を引くと残りがない。枠の予算保留（BudgetHoldReason）とは別で、その profile だけを止める。理由のコードを利用者に見せない。
 */
export type BudgetCreditHoldReason =
  'credit_unknown' | 'credit_expired' | 'credit_stale' | 'credit_exhausted';
/**
 * 保存モード（設計 03 保存期限）。normal は発言から 7 日、extended は本人指定の継続相談で 30 日、private は記録しない会話。
 */
export type StorageMode = 'normal' | 'extended' | 'private';
/**
 * 会話の表示先の版（設計 07 §2 handoff の expected_route_revision）。
 */
export type RouteRevision = string;
/**
 * 保存の区切りの世代（ADR 0045・0059）。記録しない区切りに入る・出るたびに 1 進み、Core の再起動をまたいでも戻らない（時計の状態ファイルの storage_boundary に番号だけを置く）。
 */
export type SegmentGeneration = string;
/**
 * 会話そのものの操作（設計 10 §5 v0.6、質問 126）。照合表（SessionControlPhrases）と画面のボタンが同じ操作を指す。「処理を取り消す」（cancel_workflow）はここに含めない別の命令。start_new_segment は区切りの指示（ADR 0032 の user_requested。UI-05 の段階 2-ii、ADR 0205）で、中枢が流れの新しい区切りを始める（画面のボタンは POST /v1/stream/segment）。音声の接続への効果を持たず、開いている Live（①）の発話では照合しない。
 */
export type SessionControlAction =
  | 'extend_silence'
  | 'stop_playback'
  | 'end_conversation'
  | 'start_private_conversation'
  | 'reply_in_text'
  | 'start_new_segment';
/**
 * 自動実行の安全停止の状態の版（設計 03 取り消しと安全停止、07 §2）。
 */
export type SafetyRevision = string;
/**
 * WSS /v1/events/stream で流れるメッセージ（設計 07 §2・§4、ADR 0009）。本文・宛先・認証情報を含めない。秘密を URL クエリーに入れない。
 */
export type EventStreamMessage =
  | {
      type: 'event';
      event: EventEnvelope;
    }
  | {
      type: 'voice';
      event: VoiceEvent;
    }
  | {
      type: 'canvas';
      canvas_revision: CanvasRevision;
    }
  | {
      type: 'notice';
      notice:
        | RetentionNotice
        | ForgetLedgerNotice
        | StorageBoundaryNotice
        | StorageModeNotice
        | CandidateNotice
        | SafetyNotice;
    }
  | {
      type: 'resnapshot_required';
      reason: 'store_generation_changed' | 'history_expired' | 'scope_expired';
    };
/**
 * 期限切れ・忘却の知らせ（キャンバス向け。UI-05、ADR 0040）。ID と理由だけで、本文・要約・検索語を入れない。受け取った側は該当の物を表示から消す。期限切れは forgetting_generation が null、忘却は台帳の世代を持つ。
 */
export type RetentionNotice =
  | {
      schema: 'buddy.retention-notice.v1';
      notice_id: Id;
      occurred_at: UtcTime;
      kind: 'expired';
      reason: 'retention_due' | 'review_unanswered' | 'summary_origin_expired';
      forgetting_generation: null;
      /**
       * @minItems 1
       * @maxItems 256
       */
      items: [RetentionNoticeItem, ...RetentionNoticeItem[]];
    }
  | {
      schema: 'buddy.retention-notice.v1';
      notice_id: Id;
      occurred_at: UtcTime;
      kind: 'forgotten';
      reason: 'forgotten' | 'derived_from_forgotten';
      forgetting_generation: ForgettingGeneration;
      /**
       * @minItems 1
       * @maxItems 256
       */
      items: [RetentionNoticeItem, ...RetentionNoticeItem[]];
    };
export type DevicePlatform = 'windows' | 'macos' | 'linux';
/**
 * MAC アドレス（小文字の 16 進 2 桁をコロンでつないだ 6 組）。中枢は受け取った値を HMAC にしてから保存し、平文を DB に置かない（ADR 0022）。
 */
export type MacAddress = string;
/**
 * 自宅のサブネット（IPv4 の CIDR、接頭辞の長さは 8〜30）。ネットワークのアドレス（ホスト部が 0）でなければ中枢が 422 で拒否する（形式だけでは表せない検査、ADR 0022）。
 */
export type HomeSubnet = string;
/**
 * Wi-Fi の SSID。中枢は HMAC にしてから保存する（ADR 0022）。
 */
export type WifiSsid = string;
/**
 * 申請の確認コード（B03-06、ADR 0026）。申請用の秘密の SHA-256（claim_secret_hash の小文字の 16 進）から、SHA-256("buddy/pairing-claim-check/v1" NUL claim_secret_hash) の先頭 4 バイトの小文字の 16 進として求める。端末の画面と中枢の画面に同じ値を出し、本人が承認する申請を見分ける。認証情報ではない（受取りには申請用の秘密が要る）。
 */
export type PairingClaimCheck = string;
/**
 * 自宅判定が成り立たない理由（診断用、domain の homeNetworkDecision）。MAC・SSID・アドレスの値を含めない。
 */
export type HomeNetworkReason =
  | 'home_not_registered'
  | 'report_missing'
  | 'report_stale'
  | 'report_clock_inconsistent'
  | 'gateway_mac_unavailable'
  | 'gateway_mac_mismatch'
  | 'subnet_unavailable'
  | 'subnet_mismatch'
  | 'ssid_mismatch'
  | 'tailscale_unavailable'
  | 'tailscale_peer_not_found'
  | 'tailscale_derp'
  | 'tailscale_peer_relay'
  | 'direct_address_missing'
  | 'direct_address_invalid'
  | 'direct_address_outside_home';
/**
 * UI レンダラーから main への要求（設計 10 §1、07 §2、02 停止、ADR 0014）。main は受け取ったら最初にこの定義で検査し、未知のチャネル・未知の項目・型違いは invalid_request で拒否する。引数のない要求の payload は null。端末 ID は名乗れず、送信元は main が webContents から判定する。
 */
export type DesktopIpcRequest =
  | {
      channel: 'desktop.get_state';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.io_stop';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.io_resume';
      request_id: Id;
      payload: {
        expected_io_epoch: IoEpoch;
      };
    }
  | {
      channel: 'desktop.window_hide';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.client_quit';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.get_connection';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.pairing_begin';
      request_id: Id;
      payload: {
        /**
         * 中枢の宛先（Tailscale の IP アドレスか名前）。端末は名前ではなく証明書の指紋で中枢を確かめる（ADR 0020）。URL・パス・ポートを含めない。名前の形は domain の HUB_HOSTNAME_PATTERN と同じ一つの正規表現（末尾のドットを一つ許す）。main はペアリングの開始で正規化し（末尾のドットを除いて小文字にする）、ペアリングで受け付ける宛先を Tailscale のアドレス（100.64.0.0/10・fd7a:115c:a1e0::/48）・ループバック・*.ts.net の名前に限る（ADR 0025）。
         */
        host: DesktopHubHost & DesktopHubHost1;
        port: number;
      };
    }
  | {
      channel: 'desktop.pairing_confirm';
      request_id: Id;
      payload: {
        fingerprint: Hash;
        fingerprint_tail: string;
      };
    }
  | {
      channel: 'desktop.pairing_submit';
      request_id: Id;
      payload: {
        pairing_code: string;
        device_name: string;
      };
    }
  | {
      channel: 'desktop.pairing_cancel';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.claims_list';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.claim_decide';
      request_id: Id;
      payload: {
        ref: Id;
        decision: 'approve' | 'reject';
      };
    }
  | {
      channel: 'desktop.devices_list';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.device_revoke';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.pairing_open';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.home_status';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.home_register';
      request_id: Id;
      payload: {
        ref: Id;
        include_ssid: boolean;
      };
    }
  | {
      channel: 'desktop.turn_submit';
      request_id: Id;
      payload: {
        text: string;
      };
    }
  | {
      channel: 'desktop.operation_preview';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.operation_approve';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.operation_cancel';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.operation_reconcile';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.operation_retry';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.operation_check';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.canvas_summon';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.status_panel';
      request_id: Id;
      payload: {
        open: boolean;
      };
    }
  | {
      channel: 'desktop.canvas_user_op';
      request_id: Id;
      payload: {
        expected_canvas_revision: CanvasRevision;
        op: CanvasUserOp;
      };
    }
  | {
      channel: 'desktop.canvas_content';
      request_id: Id;
      payload: {
        item_id: CanvasItemId;
        expected_canvas_revision: CanvasRevision;
        open_ref: Id | null;
      };
    }
  | {
      channel: 'desktop.budget_overage_decide';
      request_id: Id;
      payload: {
        ref: Id;
        decision: 'approve' | 'reject';
      };
    }
  | {
      channel: 'desktop.budget_overrun_review';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.budget_manual_settle';
      request_id: Id;
      payload: {
        ref: Id;
        /**
         * 手で入力した照合 ID。manual: で始め、英数字と . _ - だけ（メールアドレス・氏名・自由文を入れない）。
         */
        reconciliation_id: string;
        /**
         * 通貨単位の百万分の一を整数文字列で表す。通貨変換はしない。18 桁まで（SQLite の 64 ビット整数に収まる。ADR 0034）。合計の桁あふれは保存・集計の側で検査する。
         */
        actual_amount: string;
      };
    }
  | {
      channel: 'desktop.get_voice';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.voice_continue';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.voice_consent_revoke';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.voice_control';
      request_id: Id;
      payload: {
        action:
          | 'stop_playback'
          | 'end_conversation'
          | 'reply_in_voice'
          | 'reply_in_text';
      };
    }
  | {
      channel: 'desktop.candidates_list';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.candidate_state';
      request_id: Id;
      payload: {
        ref: Id;
        /**
         * 開く（open）・今回は扱わない（dismiss）・本人の指定した時刻に再通知（snooze）。
         */
        event: 'open' | 'dismiss' | 'snooze';
        /**
         * snooze のときだけ再通知の時刻（UTC。画面が本人のタイムゾーンで解釈した日時を直したもの）。ほかの操作では null。
         */
        snooze_until: UtcTime | null;
      };
    }
  | {
      channel: 'desktop.candidate_alert_setting';
      request_id: Id;
      payload: {
        settings_ref: Id;
        os_notification: 'on' | 'off';
      };
    }
  | {
      channel: 'desktop.candidate_evidence';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.connections_list';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.connection_targets_update';
      request_id: Id;
      payload: {
        ref: Id;
        targets: ConnectionTargets;
      };
    }
  | {
      channel: 'desktop.connection_targets_discover';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.auto_actions_list';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.auto_action_undo';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.safety_resume';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.household_view';
      request_id: Id;
      payload: {
        /**
         * 見る月。null は中枢が決めた今月。
         */
        month: YearMonth | null;
      };
    }
  | {
      channel: 'desktop.household_category';
      request_id: Id;
      payload: {
        ref: Id;
        category: HouseholdCategoryId;
      };
    }
  | {
      channel: 'desktop.household_delete';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.household_intake';
      request_id: Id;
      payload: {
        mail_intake: 'on' | 'off';
      };
    }
  | {
      channel: 'desktop.household_import';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.household_budget';
      request_id: Id;
      payload: {
        /**
         * @maxItems 18
         */
        items:
          | []
          | [HouseholdBudgetItem]
          | [HouseholdBudgetItem, HouseholdBudgetItem]
          | [HouseholdBudgetItem, HouseholdBudgetItem, HouseholdBudgetItem]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ]
          | [
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
              HouseholdBudgetItem,
            ];
      };
    }
  | {
      channel: 'desktop.household_add';
      request_id: Id;
      payload: {
        entry: HouseholdManualEntry;
      };
    }
  | {
      channel: 'desktop.household_edit';
      request_id: Id;
      payload: {
        ref: Id;
        entry: HouseholdManualEntry;
      };
    }
  | {
      channel: 'desktop.household_export';
      request_id: Id;
      payload: {
        from: YearMonth;
        to: YearMonth;
      };
    }
  | {
      channel: 'desktop.household_receipt_setting';
      request_id: Id;
      payload: {
        receipt_reading: 'on' | 'off';
      };
    }
  | {
      channel: 'desktop.household_receipt_read';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.household_bill_delete';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.memories_list';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.forget_plan';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.forget_execute';
      request_id: Id;
      payload: {
        ref: Id;
      };
    }
  | {
      channel: 'desktop.memory_settings_change';
      request_id: Id;
      payload: {
        settings_ref: Id;
        /**
         * @maxItems 6
         */
        allowed_kinds:
          | []
          | [MemoryKind]
          | [MemoryKind, MemoryKind]
          | [MemoryKind, MemoryKind, MemoryKind]
          | [MemoryKind, MemoryKind, MemoryKind, MemoryKind]
          | [MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind]
          | [
              MemoryKind,
              MemoryKind,
              MemoryKind,
              MemoryKind,
              MemoryKind,
              MemoryKind,
            ];
      };
    }
  | {
      channel: 'desktop.storage_mode_change';
      request_id: Id;
      payload: {
        storage_mode: StorageMode;
      };
    }
  | {
      channel: 'desktop.display_handoff';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.private_confirmation_decide';
      request_id: Id;
      payload: {
        ref: Id;
        decision: 'approve' | 'decline';
      };
    }
  | {
      channel: 'desktop.segment_start';
      request_id: Id;
      payload: null;
    }
  | {
      channel: 'desktop.connection_retry';
      request_id: Id;
      payload: null;
    };
export type DesktopHubHost = string;
export type DesktopHubHost1 = string;
/**
 * ユーザーのキャンバスの操作（UI-06、ADR 0032）。move（動かす）・resize（大きさを変える）は置く先のマス（配置のエンジンの格子のマス）、close は閉じる、shelve は下の棚へ片付ける、unshelve は棚から出す。ピクセル・座標・本文を持たない。キャンバスが前に出ている間の本人の操作だけ。
 */
export type CanvasUserOp =
  | {
      kind: 'move' | 'resize';
      item_id: CanvasItemId;
      cell: CanvasCell;
    }
  | {
      kind: 'close' | 'shelve' | 'unshelve';
      item_id: CanvasItemId;
    };
/**
 * main から UI レンダラーへの応答（ADR 0014・0025）。どの拒否を返すかは domain の desktop.ts の規則と main のペアリングの手順が決める。
 */
export type DesktopIpcResponse =
  | {
      request_id: Id;
      channel: 'desktop.get_state' | 'desktop.io_stop' | 'desktop.io_resume';
      outcome: 'ok';
      status: DesktopStatusBar;
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.window_hide'
        | 'desktop.client_quit'
        | 'desktop.canvas_summon'
        | 'desktop.status_panel'
        | 'desktop.segment_start';
      outcome: 'ok';
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.get_connection'
        | 'desktop.pairing_begin'
        | 'desktop.pairing_confirm'
        | 'desktop.pairing_submit'
        | 'desktop.pairing_cancel'
        | 'desktop.connection_retry';
      outcome: 'ok';
      connection: DesktopConnectionView;
    }
  | {
      request_id: Id;
      channel: 'desktop.claims_list' | 'desktop.claim_decide';
      outcome: 'ok';
      claims: DesktopClaimEntry[];
      /**
       * main が付ける一覧の通し番号（申請・端末ごとに増える）。画面は同じ種類の一覧でこれより小さい番号の応答を反映しない（届いた順ではなく main の順で比べる。ADR 0026）。
       */
      list_seq: number;
    }
  | {
      request_id: Id;
      channel: 'desktop.devices_list' | 'desktop.device_revoke';
      outcome: 'ok';
      devices: DesktopDeviceEntry[];
      /**
       * main が付ける一覧の通し番号（申請・端末ごとに増える）。画面は同じ種類の一覧でこれより小さい番号の応答を反映しない（届いた順ではなく main の順で比べる。ADR 0026）。
       */
      list_seq: number;
    }
  | {
      request_id: Id;
      channel: 'desktop.claim_decide' | 'desktop.device_revoke';
      outcome: 'ok';
      /**
       * 承認・拒否・失効は中枢に適用されたが、その後の一覧の取り直しだけが失敗した。画面は前の一覧からその行を除き、一覧の更新を促す（失敗として扱わない）。
       */
      list_refreshed: false;
      /**
       * 変更の結果が分かった時点の一覧の境目（main の通し番号）。画面はこれより小さい番号の一覧を反映しない（ADR 0026）。
       */
      list_seq: number;
    }
  | {
      request_id: Id;
      channel: 'desktop.pairing_open';
      outcome: 'ok';
      session: DesktopPairingSession;
    }
  | {
      request_id: Id;
      channel: 'desktop.home_status' | 'desktop.home_register';
      outcome: 'ok';
      home: DesktopHomeView;
      /**
       * main が付ける自宅の要求の通し番号（読み取りはその番号、登録は成功の後の境目）。画面はこれより小さい番号の自宅の応答を反映しない（届いた順ではなく main の順で比べる。ADR 0022・0026）。
       */
      list_seq: number;
    }
  | {
      request_id: Id;
      channel: 'desktop.turn_submit';
      outcome: 'ok';
      turn: DesktopTurnResult;
    }
  | {
      request_id: Id;
      channel: 'desktop.operation_preview';
      outcome: 'ok';
      preview: DesktopOperationPreview;
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.operation_approve'
        | 'desktop.operation_cancel'
        | 'desktop.operation_reconcile'
        | 'desktop.operation_retry'
        | 'desktop.budget_overage_decide'
        | 'desktop.budget_overrun_review'
        | 'desktop.budget_manual_settle';
      outcome: 'ok';
      receipt: 'accepted' | 'durable';
    }
  | {
      request_id: Id;
      channel: 'desktop.operation_check';
      outcome: 'ok';
      /**
       * state_changed は読み取った状態が保留を付けたときより進んでいた。state_unchanged は変わっていなかった。どちらも読み取った事実だけで、命令が届いたかは断定しない（読み取った状態は一覧に反映する）。
       */
      resolved: 'state_changed' | 'state_unchanged';
    }
  | {
      request_id: Id;
      channel: 'desktop.canvas_user_op';
      outcome: 'ok';
      canvas_revision: CanvasRevision;
    }
  | {
      request_id: Id;
      channel: 'desktop.canvas_content';
      outcome: 'ok';
      canvas_revision: CanvasRevision;
      item_id: CanvasItemId;
      open_index: CanvasOpenIndex | null;
      content: CanvasContent;
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.get_voice'
        | 'desktop.voice_continue'
        | 'desktop.voice_consent_revoke'
        | 'desktop.voice_control';
      outcome: 'ok';
      voice: DesktopVoiceView;
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.candidates_list'
        | 'desktop.candidate_state'
        | 'desktop.candidate_alert_setting';
      outcome: 'ok';
      candidates: DesktopCandidateView;
    }
  | {
      request_id: Id;
      channel: 'desktop.candidate_evidence';
      outcome: 'ok';
      evidence: DesktopCandidateEvidenceView;
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.connections_list'
        | 'desktop.connection_targets_update'
        | 'desktop.connection_targets_discover';
      outcome: 'ok';
      connections: DesktopProviderConnectionsView;
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.auto_actions_list'
        | 'desktop.auto_action_undo'
        | 'desktop.safety_resume';
      outcome: 'ok';
      auto_actions: DesktopAutoActionView;
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.household_view'
        | 'desktop.household_category'
        | 'desktop.household_delete'
        | 'desktop.household_intake'
        | 'desktop.household_import'
        | 'desktop.household_budget'
        | 'desktop.household_add'
        | 'desktop.household_edit'
        | 'desktop.household_export'
        | 'desktop.household_receipt_setting'
        | 'desktop.household_bill_delete';
      outcome: 'ok';
      household: DesktopHouseholdView;
    }
  | {
      request_id: Id;
      channel: 'desktop.household_receipt_read';
      outcome: 'ok';
      receipt: DesktopHouseholdReceiptView;
    }
  | {
      request_id: Id;
      channel:
        | 'desktop.memories_list'
        | 'desktop.forget_plan'
        | 'desktop.forget_execute'
        | 'desktop.memory_settings_change';
      outcome: 'ok';
      memories: DesktopMemoryView;
    }
  | {
      request_id: Id;
      channel: 'desktop.storage_mode_change';
      outcome: 'ok';
      storage_mode: StorageMode;
    }
  | {
      request_id: Id;
      channel: 'desktop.display_handoff';
      outcome: 'ok';
      handoff_state: 'moving' | 'completed';
    }
  | {
      request_id: Id;
      channel: 'desktop.private_confirmation_decide';
      outcome: 'ok';
      result: 'recorded' | 'record_failed' | 'record_unknown' | 'declined';
    }
  | {
      request_id: Id | null;
      channel: DesktopIpcChannel | null;
      outcome: 'rejected';
      reason:
        | 'invalid_request'
        | 'untrusted_sender'
        | 'device_locked'
        | 'screen_operation_required'
        | 'not_stopped'
        | 'core_required'
        | 'io_epoch_mismatch'
        | 'pairing_step_mismatch'
        | 'secure_storage_unavailable'
        | 'hub_screen_required'
        | 'not_connected'
        | 'entry_not_found'
        | 'core_rejected'
        | 'outcome_unknown'
        | 'fingerprint_tail_mismatch'
        | 'pairing_host_not_allowed'
        | 'confirmation_declined'
        | 'confirmation_pending'
        | 'list_superseded'
        | 'home_network_changed'
        | 'preview_stale'
        | 'input_stopped'
        | 'content_unavailable'
        | 'canvas_conflict'
        | 'voice_unavailable'
        | 'undo_target_changed'
        | 'forget_unavailable';
      /**
       * outcome_unknown のときだけ: 結果が分からなかった時点の一覧の通し番号（自宅の登録では自宅の要求の通し番号）。画面はこれより大きい番号の同じ種類の一覧・自宅の読み取りを受け取るまで、その行・登録を操作させない（ADR 0022・0026）。
       */
      list_seq?: number;
    };
/**
 * 上部の状態欄の値（設計 01 いつも見える状態、07 §2）。main が端末状態から作り、UI レンダラーは表示するだけ。端末 ID・端末名・トークン・本文を含めない。
 */
export type DesktopStatusBar =
  | {
      visibility: 'hidden';
      lock_state: 'locked' | 'unknown';
    }
  | {
      visibility: 'shown';
      lock_state: 'unlocked';
      stop_scope: IoStopScope;
      input_permitted: boolean;
      io_epoch: IoEpoch;
      voice_state: VoiceState | null;
      hub_connection: 'not_connected' | 'connected' | 'unreachable';
      hub_last_confirmed_at: UtcTime | null;
      display_target: ('this_device' | 'other_device') | null;
      storage_mode: StorageMode | null;
      budget_held: boolean | null;
      safety_stopped: boolean | null;
    };
/**
 * 中枢との接続・登録・ペアリングの状態（設計 02 端末登録と接続、07 §2〜§4、ADR 0025）。main が作り、UI レンダラーは表示するだけ。端末トークン・申請用の秘密・端末 ID・中枢の証明書の本体・自宅の指紋の値を含めない。
 */
export type DesktopConnectionView =
  | {
      visibility: 'hidden';
      lock_state: 'locked' | 'unknown';
    }
  | {
      visibility: 'shown';
      registration:
        | 'unregistered'
        | 'registered'
        | 'reregistration_required'
        | 'secure_storage_unavailable';
      link:
        | 'not_connected'
        | 'connecting'
        | 'connected'
        | 'waiting_retry'
        | 'upgrade_required'
        | 'reregistration_required';
      link_reason: DesktopLinkReason | null;
      last_confirmed_at: UtcTime | null;
      retry_at: UtcTime | null;
      pairing: {
        step:
          | 'fetching_certificate'
          | 'fingerprint_check'
          | 'code_entry'
          | 'claiming'
          | 'waiting_approval'
          | 'failed';
        /**
         * 中枢の宛先（Tailscale の IP アドレスか名前）。端末は名前ではなく証明書の指紋で中枢を確かめる（ADR 0020）。URL・パス・ポートを含めない。名前の形は domain の HUB_HOSTNAME_PATTERN と同じ一つの正規表現（末尾のドットを一つ許す）。main はペアリングの開始で正規化し（末尾のドットを除いて小文字にする）、ペアリングで受け付ける宛先を Tailscale のアドレス（100.64.0.0/10・fd7a:115c:a1e0::/48）・ループバック・*.ts.net の名前に限る（ADR 0025）。
         */
        host: DesktopHubHost & DesktopHubHost1;
        port: number;
        fingerprint: Hash | null;
        claim_expires_at: UtcTime | null;
        failure: DesktopPairingFailure | null;
        claim_check: PairingClaimCheck | null;
        /**
         * 今「やめる」をすぐに受け付けるか。受取りの要求が進んでいる間は false で、画面は「やめる」を押せなくする（main は受取りの結果を捨てず、トークンが届けば保存する。ADR 0025）。
         */
        cancelable: boolean;
      } | null;
      home_network: {
        allowed: boolean;
        exempt: boolean;
        reasons: HomeNetworkReason[];
        reported_at: UtcTime;
      } | null;
      operations: DesktopOperationEntry[];
      budget_items: DesktopBudgetEntry[];
      private_confirmations: DesktopPrivateConfirmationEntry[];
      hub_screen: boolean;
      hub_target: {
        /**
         * 中枢の宛先（Tailscale の IP アドレスか名前）。端末は名前ではなく証明書の指紋で中枢を確かめる（ADR 0020）。URL・パス・ポートを含めない。名前の形は domain の HUB_HOSTNAME_PATTERN と同じ一つの正規表現（末尾のドットを一つ許す）。main はペアリングの開始で正規化し（末尾のドットを除いて小文字にする）、ペアリングで受け付ける宛先を Tailscale のアドレス（100.64.0.0/10・fd7a:115c:a1e0::/48）・ループバック・*.ts.net の名前に限る（ADR 0025）。
         */
        host: DesktopHubHost & DesktopHubHost1;
        port: number;
      } | null;
    };
/**
 * 中枢との接続が切れた・使えない理由（packages/client の LinkReason、ADR 0025）。値・宛先を含めない。
 */
export type DesktopLinkReason =
  | 'unreachable'
  | 'outside_home_network'
  | 'rate_limited'
  | 'dependency_unavailable'
  | 'protocol_error'
  | 'core_stopping'
  | 'slow_consumer'
  | 'stream_closed'
  | 'alive_timeout'
  | 'resnapshot'
  | 'unauthenticated'
  | 'device_revoked'
  | 'certificate_mismatch'
  | 'api_major_mismatch';
/**
 * ペアリングが失敗した理由（ADR 0025）。pickup_unknown は受取りの結果が分からない（自動で再送しない。中枢で失効してやり直す）。
 */
export type DesktopPairingFailure =
  | 'certificate_unavailable'
  | 'certificate_changed'
  | 'unreachable'
  | 'pairing_failed'
  | 'outside_home_network'
  | 'rate_limited'
  | 'claim_expired'
  | 'pickup_refused'
  | 'pickup_unknown'
  | 'secure_storage_unavailable'
  | 'storage_failed'
  | 'protocol_error';
/**
 * 有料処理の起点（本人の判断 2026-10-23）。owner_request は本人の依頼（本人が頼んだ背景の処理を含む）で本人の依頼の枠を使う。自発的な解析・自動実行・初回の読み込み・影モードは自発の枠を使う。
 */
export type BudgetOrigin =
  | 'owner_request'
  | 'autonomous_analysis'
  | 'auto_execution'
  | 'initial_import'
  | 'shadow_mode';
/**
 * 物のデータの参照（item_refs）の位置（UI-07）。メールの本文を開く行。
 */
export type CanvasOpenIndex = number;
/**
 * キャンバスの物の中身（UI-07、ADR 0032）。記述（CanvasDocument）は参照だけで本文を持たず、中身は物ごとに、描くときに許可範囲内で取る（postCanvasContent）。中枢の識別子を含まない（行は item_refs と同じ順の位置で参照に結び付ける）。端末に保存せず、イベントにも入れない。ロック・停止・切断・世代の変化で捨てる。
 */
export type CanvasContent =
  | CanvasContentList
  | CanvasContentTable
  | CanvasContentTimeline
  | CanvasContentMail
  | CanvasContentCompare
  | CanvasContentProgress
  | CanvasContentChart
  | CanvasContentSources
  | CanvasContentPlain;
/**
 * キャンバスの部品の本文の 1 行の文字列（UI-07、ADR 0032）。プレーンテキストとしてだけ描く（React の文字列の子。HTML として解釈せず、リンクにしない）。制御文字・改行・双方向の制御文字を拒否する。マークアップや URL の文字は文字として見えるだけ。
 */
export type CanvasContentText = string;
/**
 * 表・見比べるの値（UI-07）。空の文字列は値がないことを表す。1 行のプレーンテキスト。
 */
export type CanvasContentCell = string;
/**
 * キャンバスの部品の短い名前（ラベル・列の名前・軸の名前。UI-07）。24 文字まで、1 行のプレーンテキスト。
 */
export type CanvasContentLabel = string;
/**
 * 話の本体・メールの本文（UI-07）。改行（U+000A）だけを許すプレーンテキストで、2000 文字（UTF-16 の単位）まで。HTML として解釈せず、リンクにしない。
 */
export type CanvasContentBody = string;
/**
 * グラフの値（UI-07）。有限の数。
 */
export type CanvasChartValue = number;
/**
 * 出典の URL（UI-07）。https だけ。ユーザー名・パスワードを含まない。画面は外部のブラウザーで開く（main の window.open の規則。アプリの中では開かない）。
 */
export type CanvasContentUrl = string;
/**
 * 状態の層に出す音声の状態（設計 10 §1〜§3、01 いつも見える状態、B05-06、ADR 0050）。main が音声レンダラーと端末状態から作り、画面は表示するだけ。voice_state は状態欄と同じ値（null は音声レンダラーがまだ使えない）。external_send は音声を外部（Live の接続）へ送っている、または送っているかもしれない間（開始の命令を出してから、閉じる・停止の ACK を受けるか音声レンダラーを強制終了するまで）の true で、印を早く消さない側へ倒す。consent は端末が最後に記録した外部への送信の同意で、表示と確認ダイアログを出すかの判断にだけ使い、送ってよいかの正本ではない（正本は中枢。ADR 0038）。notice は入力の中断（再生停止の ACK が返らず全停止した）・始められなかった（接続できない・待っている間にリースを失った）・同意の取り消しを保存できなかった（次の起動で同意が戻るおそれがある。取り消しをやり直させる）の知らせ。理由のコード・送り先の名前は含めない。 reply_mode は返し方（声／文字）。文字のときは音声の接続を開かず、③（聞き取って文字で返す）にする（B05-05、ADR 0052）。
 */
export type DesktopVoiceView =
  | {
      visibility: 'hidden';
    }
  | {
      visibility: 'shown';
      voice_state: 'waiting_wake_word';
      external_send: false;
      consent: 'granted' | 'required';
      can_continue: true;
      notice:
        ('input_interrupted' | 'not_started' | 'consent_not_saved') | null;
      /**
       * この端末の返し方（声で返す・文字で返す。質問 107）。端末ごとの設定で、main が持つ。呼びかけ語は共通。
       */
      reply_mode: 'voice' | 'text';
    }
  | {
      visibility: 'shown';
      voice_state: VoiceState | null;
      external_send: boolean;
      consent: 'granted' | 'required';
      can_continue: false;
      notice:
        ('input_interrupted' | 'not_started' | 'consent_not_saved') | null;
      /**
       * この端末の返し方（声で返す・文字で返す。質問 107）。端末ごとの設定で、main が持つ。呼びかけ語は共通。
       */
      reply_mode: 'voice' | 'text';
    };
/**
 * 忘却で消える物の種類（domain の FORGET_DELETE_ORDER と、確定内容の暗号文を消す操作の operation_content。ADR 0180）。
 */
export type ForgetRemovedKind =
  | 'intent_shadow'
  | 'canvas_item'
  | 'notification_candidate'
  | 'related_analysis'
  | 'request_entity'
  | 'async_guard'
  | 'carried_summary'
  | 'session_summary'
  | 'memory'
  | 'user_directive'
  | 'turn'
  | 'source_item'
  | 'operation_content';
/**
 * UI レンダラーから main への限定 IPC のチャネル（設計 10 §1、07 §2、ADR 0014・0025）。端末トークン・端末 ID・中枢の停止・任意の URL や HTTP の実行を表すチャネルはない。中枢との接続・ペアリングは用途別のチャネルだけで、要求の宛先・本文を Renderer が決められない。音声レンダラーの IPC（B05）は別に定める。 発言・承認表示の準備・承認・取消・照合は用途別のチャネルで、操作は main が持つ参照（ref）で指す（B04-05、ADR 0031）。 キャンバスを前に出す（canvas_summon）は状態の層と入力バーからだけ使う（UI-02、ADR 0032）。状態の層のパネルを出す・しまう（status_panel）は状態の層と島からだけ使う（UI-04、ADR 0032・0181）。 島（画面の上の中央の島の窓。ADR 0181 の段階 4）は、状態の取得（get_state・get_connection・get_voice）・この端末の入出力の停止（io_stop）・パネルを出す（status_panel）だけを使う。承認・取消・再開・登録・終了・発言・キャンバスを前に出すは使えず、島から確認を出さない（確認の入口は状態の層のパネルのまま）。キャンバスのユーザーの操作（canvas_user_op）はキャンバスの窓からだけ、キャンバスが前に出ている間だけ使う（UI-06、ADR 0032）。 予算の確認（超過枠の承認・見送り budget_overage_decide、M 超過の確認 budget_overrun_review、不明な費用の手での精算 budget_manual_settle）は状態の層からだけ使う。承認・確認・精算は main の OS の確認ダイアログを 1 回だけ挟み、画面が持つのは main が作る参照（ref）だけ（B07-05、ADR 0039）。 音声（B05-06、ADR 0050）: 音声の状態の取得（get_voice）・呼びかけなしで音声の会話を始める「続ける」（voice_continue）・外部への送信の同意の取り消し（voice_consent_revoke）は状態の層からだけ使う（音声の状態の取得だけは島も使う。ADR 0181）。外部への送信の同意は main の OS の確認ダイアログで 1 回だけ取り、画面は同意を作れない。音声レンダラーへの IPC は VoiceRendererRequest で、このチャネルとは別。 気づき（B11-05、ADR 0132）: 一覧の取得（candidates_list）と状態の変更（candidate_state。開く・今回は扱わない・再通知）は従来の窓（標準の端末画面）と状態の層から使い、キャンバス・入力バーは使えない。候補は main が作る参照（ref）で指し、候補 ID・expected_state・接続範囲は main が持つ。OS 通知の入・切の変更（candidate_alert_setting、ADR 0196）も同じ窓から、ロック解除済みの画面操作（前面）でだけ使う。設定の版は main が持ち、正本は中枢の設定。根拠を見る（candidate_evidence、ADR 0201）も同じ窓から、ロック解除済みの画面操作（前面）でだけ使う。中枢が許可範囲から取り直した根拠を応答で受け取るだけで、main も画面も保存しない。 連携の接続（B08-02 P3・B09-05、ADR 0142）: 一覧の取得（connections_list）と取得範囲の変更（connection_targets_update）は中枢の画面（接続・端末）でだけ使い、キャンバス・入力バーは使えない。接続は main が作る参照（ref）で指し、接続 ID・permission_revision は main が持つ。画面が送れるのは今の保存値と、この世代で中枢から読んだ選べる対象（connection_targets_discover）のうちの選択と、期間・添付の範囲だけ（ADR 0145）。選べる対象の読み取りは提供元への読み取りを伴うので、中枢の画面のロック解除済みの画面操作だけ。 自動実行（B13-05、ADR 0154）: 一覧と安全停止の状態の取得（auto_actions_list）・取り消し（auto_action_undo）・安全停止の解除（safety_resume）は従来の窓（標準の端末画面）と状態の層から使い、キャンバス・入力バーは使えない。自動実行した操作と安全停止の状態は main が作る参照（ref）で指し、操作 ID・state_revision・safety_revision・接続範囲は main が持つ。 家計簿（ADR 0162）: 月ごとの合計と 1 か月の記録の取得（household_view）・分類の変更（household_category）・削除（household_delete）・利用通知の取り込みの入・切（household_intake、ADR 0163）・書き出しの取り込み（household_import、ADR 0164。ファイルは main が OS のファイル選択で本人に選ばせ、画面はパスも中身も渡さない）・分類ごとの予算の変更（household_budget、ADR 0166）・記録の手入力（household_add、ADR 0167）・記録の中身の変更（household_edit、ADR 0169）・記録の CSV への書き出し（household_export、ADR 0172。保存先は main が OS の保存先の選択で本人に選ばせ、画面はパスも中身も渡さない）・レシートの写真の読み取りの入・切（household_receipt_setting、ADR 0177。入にするときは main の OS の確認ダイアログを挟む）・レシートの写真の読み取り（household_receipt_read、ADR 0177。写真は main が OS のファイル選択で本人に選ばせ、画面はパスも中身も渡さない。結果は手入力の欄に入れる候補だけ）・請求予定を消す（household_bill_delete、ADR 0179）は従来の窓（標準の端末画面）から使い、キャンバス・入力バーは使えない。記録と請求予定は main が作る参照（ref）で指し、記録・請求予定の ID・内容版・接続範囲は main が持つ。 忘却の画面（UI-10、ADR 0183）: 記憶の一覧の取得（memories_list）・忘却の計画を作らせる（forget_plan）・確かめた計画の実行（forget_execute。main の OS の確認ダイアログを 1 回だけ挟む）は従来の窓（標準の端末画面）と状態の層から使い、キャンバス・入力バー・島は使えない。記憶と計画は main が作る参照（ref）で指し、記憶 ID・計画 ID・台帳の世代の照合・接続範囲は main が持つ。計画は中枢が作り、承認・実行権限・閉包の判定の正本は中枢にある。保存してよい記憶の種類の設定の変更（memory_settings_change、ADR 0191）も同じ窓から、ロック解除済みの画面操作（前面）でだけ使う。設定の版は main が持ち、正本は中枢の設定。 保存モードの切り替え（UI-05 の段階 6、ADR 0189）: 記録しないモードに入る・出る、通常（7 日）と継続相談（30 日）の切り替え（storage_mode_change）は、従来の窓（標準の端末画面）と状態の層のパネルから、ロック解除済みの画面操作（前面）でだけ使う。キャンバス・入力バー・島は使えない（島は記録しないモードの印を出すだけ）。音声・チャット・文字の発言からは切り替えない。main は中枢の流れの経路（POST /v1/stream/storage-mode）へ画面操作として送り、結果が分からなければ送り直さずに今の保存モードを読み直す。 流れの表示先の移動（UI-05 の段階 5、ADR 0193）: 呼び出したこの端末へ流れの表示先を移す「このPCに出す」（display_handoff）は、状態の層のパネルから、ロック解除済みの画面操作（前面）でだけ使う。キャンバス・入力バー・島・従来の窓は使えない。端末 ID・会話の ID・route_revision は main が持ち、画面は送らない。main は中枢の流れの経路（POST /v1/stream/handoff）へ画面操作として 1 回だけ送り、結果が分からなければ送り直さずに今の表示先を読み直す。 記録しない会話の独立した確認（ADR 0197、U503）: 承認・断る（private_confirmation_decide）は、状態の層のパネルと従来の窓から、ロック解除済みの画面操作（前面）でだけ使う。キャンバス・入力バー・島は使えない（島は承認を待つ確認があることを広げて知らせるだけ）。確認は main が作る参照（ref）で指し、確認の ID・内容の hash・接続範囲は main が持つ。承認は main の OS の確認ダイアログを 1 回だけ挟み、断るは挟まない。音声・チャット・発言からは承認しない。結果が分からなければ送り直さずに一覧を読み直す。 区切りの指示（UI-05 の段階 2-ii、ADR 0205）: 「話を区切る」（segment_start）は、従来の窓（標準の端末画面）の会話のページと状態の層のパネルから、ロック解除済みの画面操作（前面）でだけ使う。キャンバス・入力バー・島は使えない（文字の発言の照合表の言い回しは別の入口）。区切り・会話の ID・理由は送らない（区切りと理由は中枢が選ぶ）。main は中枢の流れの経路（POST /v1/stream/segment）へ画面操作として 1 回だけ送り、結果が分からなければ送り直さない。受け付けたら従来の窓の会話を次の発言で作り直す。 本体に接続し直す「再接続」（ADR 0215）: connection_retry は、従来の窓と状態の層のパネルから、ロック解除済みの画面操作（前面）でだけ使う。キャンバス・入力バー・島は使えない。登録済みの端末が本体に接続していない（接続し直し待ち・接続の途中）ときに、中枢への読み取り（bootstrap・snapshot・購読）を今すぐやり直すだけで、宛先・本文は送らず、結果の分からない変更を送り直さない。
 */
export type DesktopIpcChannel =
  | 'desktop.get_state'
  | 'desktop.io_stop'
  | 'desktop.io_resume'
  | 'desktop.window_hide'
  | 'desktop.client_quit'
  | 'desktop.get_connection'
  | 'desktop.pairing_begin'
  | 'desktop.pairing_confirm'
  | 'desktop.pairing_submit'
  | 'desktop.pairing_cancel'
  | 'desktop.claims_list'
  | 'desktop.claim_decide'
  | 'desktop.devices_list'
  | 'desktop.device_revoke'
  | 'desktop.pairing_open'
  | 'desktop.home_status'
  | 'desktop.home_register'
  | 'desktop.turn_submit'
  | 'desktop.operation_preview'
  | 'desktop.operation_approve'
  | 'desktop.operation_cancel'
  | 'desktop.operation_reconcile'
  | 'desktop.operation_retry'
  | 'desktop.operation_check'
  | 'desktop.canvas_summon'
  | 'desktop.status_panel'
  | 'desktop.canvas_user_op'
  | 'desktop.canvas_content'
  | 'desktop.budget_overage_decide'
  | 'desktop.budget_overrun_review'
  | 'desktop.budget_manual_settle'
  | 'desktop.get_voice'
  | 'desktop.voice_continue'
  | 'desktop.voice_consent_revoke'
  | 'desktop.voice_control'
  | 'desktop.candidates_list'
  | 'desktop.candidate_state'
  | 'desktop.candidate_alert_setting'
  | 'desktop.candidate_evidence'
  | 'desktop.connections_list'
  | 'desktop.connection_targets_update'
  | 'desktop.connection_targets_discover'
  | 'desktop.auto_actions_list'
  | 'desktop.auto_action_undo'
  | 'desktop.safety_resume'
  | 'desktop.household_view'
  | 'desktop.household_category'
  | 'desktop.household_delete'
  | 'desktop.household_intake'
  | 'desktop.household_import'
  | 'desktop.household_budget'
  | 'desktop.household_add'
  | 'desktop.household_edit'
  | 'desktop.household_export'
  | 'desktop.household_receipt_setting'
  | 'desktop.household_receipt_read'
  | 'desktop.household_bill_delete'
  | 'desktop.memories_list'
  | 'desktop.forget_plan'
  | 'desktop.forget_execute'
  | 'desktop.memory_settings_change'
  | 'desktop.storage_mode_change'
  | 'desktop.display_handoff'
  | 'desktop.private_confirmation_decide'
  | 'desktop.segment_start'
  | 'desktop.connection_retry';
/**
 * main から UI レンダラーへの通知（設計 10 §1、07 §2、ADR 0014）。本文・端末 ID・認証情報を含めない。
 */
export type DesktopIpcNotification =
  | {
      channel: 'desktop.state_changed';
      status: DesktopStatusBar;
    }
  | {
      channel: 'desktop.power_event';
      event:
        'lock_screen' | 'unlock_screen' | 'suspend' | 'resume' | 'shutdown';
      source: 'os_event' | 'os_query';
      observed_at: UtcTime;
    }
  | {
      channel: 'desktop.connection_changed';
      connection: DesktopConnectionView;
    }
  | {
      channel: 'desktop.canvas_changed';
      canvas: DesktopCanvasView | null;
    }
  | {
      channel: 'desktop.canvas_changed';
      canvas: null;
      withheld_reason: 'display_lease_lost';
    }
  | {
      channel: 'desktop.canvas_work_area';
      insets: {
        top: number;
        right: number;
        bottom: number;
        left: number;
      };
    }
  | {
      channel: 'desktop.voice_changed';
      voice: DesktopVoiceView;
    };
/**
 * 物の種類（ADR 0032）。card はキャンバスの格子に置くカード、float はキャンバスの窓の中に浮かぶフローティングウィンドウ。どちらもキャンバスの窓の外に出られない。
 */
export type CanvasItemKind = 'card' | 'float';
/**
 * 決まった部品の集合（ADR 0032）。描画は HeroUI で作った部品だけで行い、AI はコード・HTML・CSS を出さない。text は 1 回の答えにつき 1 つまで（意味の検査）。
 */
export type CanvasComponent =
  | 'list'
  | 'table'
  | 'schedule_timeline'
  | 'mail_card'
  | 'compare'
  | 'progress'
  | 'chart'
  | 'source_list'
  | 'text';
/**
 * 物の見出し（ADR 0032）。24 文字（コードポイント）まで・1 行。制御文字・改行・双方向の上書きと埋め込み・分離の文字（U+202A〜202E・U+2066〜2069）・方向の印（U+200E・200F・061C）を拒否する。マークアップ（閉じたタグ（空白なしの自己終了 <br/> を含む）・終わりのタグ・<! と <?・属性の形）と、URL のスキーム（http・https・javascript・vbscript・data・file・ftp・blob・mailto の後の :。直前が ASCII の英数字でないとき）、www. で始まる表現も拒否する。大文字・小文字は ASCII の文字集合で明示し、domain の検査と同じパターンを使う。描画はプレーンテキストだけ。空白だけの見出しは意味の検査で拒否する。
 */
export type CanvasHeading = string;
/**
 * 強調の度合い（ADR 0032）。色・大きさ・置き場所は部品と配置のエンジンが決める。
 */
export type CanvasEmphasis = 'low' | 'normal' | 'high';
/**
 * 置き場所（ADR 0032）。canvas は見える物、shelf は下の棚に片付けた物。
 */
export type CanvasPlacement = 'canvas' | 'shelf';
/**
 * キャンバスの 1 つの操作（ADR 0032）。add・update・move・close・relayout だけ。move は grid と placement の少なくとも 1 つを持つ（ピクセル・座標は持たない）。relayout は読む順とまとまりに沿って配置のエンジンに置き直させる。
 */
export type CanvasOp =
  | {
      op: 'add';
      item: CanvasItem;
    }
  | {
      op: 'update';
      item_id: CanvasItemId;
      changes: CanvasItemChanges;
    }
  | {
      op: 'move';
      item_id: CanvasItemId;
      grid?: CanvasGrid;
      placement?: CanvasPlacement;
    }
  | {
      op: 'close';
      item_id: CanvasItemId;
    }
  | {
      op: 'relayout';
    };
/**
 * 区切り（segment）を新しく始めた理由（ADR 0032）。Core だけが選ぶ。idle_timeout は 30 分やりとりがない、date_changed は本人の時間帯で日付が変わった、private_started・private_ended は記録しない会話（StorageMode private）に入った・出た、storage_mode_changed はそれ以外の保存モードの変更、user_requested は区切りの指示、forget_requested は忘却の指示。
 */
export type SegmentBoundaryReason =
  | 'stream_started'
  | 'idle_timeout'
  | 'date_changed'
  | 'private_started'
  | 'private_ended'
  | 'storage_mode_changed'
  | 'user_requested'
  | 'forget_requested';
/**
 * キャンバスを置く画面の設定（UI-06、ADR 0032）。端末に保存してよい配置の設定はこれだけで、キャンバスの本文・見出し・参照・置き場所を持たない。primary（既定）は主の画面、display は OS の画面の ID の画面（なければ主の画面）。キャンバス・状態の層・入力バーを同じ画面に置く。すべての画面を 1 枚につなぐ形はない。
 */
export type DesktopCanvasDisplaySettings =
  | {
      schema_version: 1;
      target: 'primary';
    }
  | {
      schema_version: 1;
      target: 'display';
      display_id: number;
    };
/**
 * main から音声レンダラーへの限定 IPC の要求（設計 10 §1、ADR 0038）。ack_timeout_ms は ACK の待ち時間で、チャネルごとの上限と、ACK が来ないときの動作は domain の表（VOICE_IPC_TIMEOUTS）。理由と範囲の組・世代の新旧は意味検査。
 */
export type VoiceRendererRequest =
  | {
      channel: 'voice.start';
      request_id: Id;
      ack_timeout_ms: number;
      payload: {
        live_session_id: Id;
        purpose: 'conversation' | 'notification';
        sdp_answer: string;
        io_epoch: IoEpoch;
        audio_epoch: AudioEpoch;
        output_epoch: OutputEpoch;
        session_epoch: SessionEpoch;
      };
    }
  | {
      channel: 'voice.stop_playback';
      request_id: Id;
      ack_timeout_ms: number;
      payload: {
        reason: 'user_stop' | 'barge_in';
        scope: null;
        io_epoch: IoEpoch;
        audio_epoch: AudioEpoch | null;
        output_epoch: OutputEpoch;
      };
    }
  | {
      channel: 'voice.close_voice_session';
      request_id: Id;
      ack_timeout_ms: number;
      payload: {
        reason:
          | 'silence'
          | 'output_mode_text'
          | 'budget_reached'
          | 'private_conversation'
          | 'conversation_ended'
          | 'device_move'
          | 'provider_failure'
          | 'sideband_lost'
          | 'consent_revoked';
        scope: null;
        io_epoch: IoEpoch;
        audio_epoch: AudioEpoch;
        output_epoch: OutputEpoch;
      };
    }
  | {
      channel: 'voice.suspend_io';
      request_id: Id;
      ack_timeout_ms: number;
      payload: {
        reason:
          | 'device_io_stop'
          | 'os_lock'
          | 'guest_mode'
          | 'global_stop'
          | 'device_revoked'
          | 'core_lease_lost';
        scope: 'local' | 'guest' | 'global';
        io_epoch: IoEpoch;
        audio_epoch: AudioEpoch | null;
        output_epoch: OutputEpoch;
      };
    }
  | {
      channel: 'voice.play';
      request_id: Id;
      ack_timeout_ms: number;
      payload: {
        clip_id: VoiceClipId;
        io_epoch: IoEpoch;
        output_epoch: OutputEpoch;
      };
    }
  | {
      channel: 'voice.set_silence_timeout';
      request_id: Id;
      ack_timeout_ms: number;
      payload: {
        timeout_ms: number;
        audio_epoch: AudioEpoch;
      };
    };
/**
 * 音声レンダラーが再生してよい効果音の識別子（設計 10 §2、質問 99）。定型句（話し言葉）の識別子は持たない。呼びかけの検知・聞き取り開始・まだ接続中・条件を満たさず開けない・文字で返す呼びかけ・通知の呼びかけ。
 */
export type VoiceClipId =
  | 'wake_detected'
  | 'listening_started'
  | 'still_connecting'
  | 'refused'
  | 'text_reply_wake'
  | 'notification_wake';
/**
 * main から音声レンダラーへの限定 IPC のチャネル（設計 10 §1、ADR 0038）。start・stop_playback・close_voice_session・suspend_io・play・set_silence_timeout の 6 つだけ。これ以外の名前は拒否する。音声レンダラーは中枢・端末トークン・OpenAI の資格情報を持たず、中枢への通信もしない。
 */
export type VoiceIpcChannel =
  | 'voice.start'
  | 'voice.stop_playback'
  | 'voice.close_voice_session'
  | 'voice.suspend_io'
  | 'voice.play'
  | 'voice.set_silence_timeout';
/**
 * Live の制御接続（サイドバンド）の状態を動かす出来事（設計 10 §2A、ADR 0038）。session_closed_received と usage_reconciled は OpenAI が数えた使用秒数を伴う。
 */
export type LiveControlTrigger =
  | 'sideband_connected'
  | 'sideband_connect_failed'
  | 'sideband_disconnected'
  | 'ping_timeout'
  | 'core_restarted'
  | 'close_requested'
  | 'session_closed_received'
  | 'close_unconfirmed'
  | 'usage_reconciled';
/**
 * リースの更新の応答（設計 07 §5）。端末は nonce が自分の要求と一致するときだけ受け取る。遅れて届いても、受信時刻から期限を足し直さない。 使う前に、待っている要求（要求 ID・リース ID・nonce）と今の中枢の起動 ID・接続範囲・入出力の世代・端末の停止の状態を照合する（domain の applyLeaseResponse）。使い済みの nonce は中枢が拒否する。
 */
export type LeaseRenewalResponse =
  | {
      request_id: Id;
      lease_id: Id;
      nonce: string;
      result: 'renewed';
      /**
       * @maxItems 0
       */
      reasons: [];
      ttl_ms: number;
    }
  | {
      request_id: Id;
      lease_id: Id;
      nonce: string;
      result: 'rejected';
      /**
       * @minItems 1
       */
      reasons: [LeaseRenewalRejectReason, ...LeaseRenewalRejectReason[]];
      ttl_ms: null;
    };
/**
 * リースの更新を中枢が拒否する理由（設計 07 §5、10 §2A）。lease_rotation_required は、同じリースで受け付けた更新の数が上限に達したこと（nonce の履歴の保持量の上限。端末は新しい lease_id・previous_nonce null で取り直す。ADR 0046・U69）。display_owned_elsewhere は、流れの表示先が別の端末に移っていて、この端末が表示のリース（kind が display）を取れない・保てないこと（UI-05 の段階 5、ADR 0193。端末は表示を失い（ADR 0188 の「失う」と同じ）、間隔を置いた取り直しを続ける。表示先の端末の失効・中枢の再起動で表示先が未決定に戻れば自動で取り戻せ、そうでなければ本人が「このPCに出す」を押すまで取れない）。
 */
export type LeaseRenewalRejectReason =
  | 'core_restarted'
  | 'scope_changed'
  | 'stale_io_epoch'
  | 'unknown_io_epoch'
  | 'device_revoked'
  | 'io_suspended'
  | 'sideband_lost'
  | 'unexpected_previous_nonce'
  | 'device_mismatch'
  | 'lease_kind_mismatch'
  | 'nonce_reused'
  | 'nonce_replayed'
  | 'mono_clock_regressed'
  | 'heartbeat_not_shorter_than_ttl'
  | 'lease_rotation_required'
  | 'display_owned_elsewhere';
/**
 * input_kind の受付の規則（設計 10 §4・§6・§6A、ADR 0038）。どの経路で受け付け、何が必要か。表の値は domain の INPUT_KIND_RULES と一致する。
 */
export type InputKindRule =
  | {
      input_kind: 'text';
      route: 'http_turn';
      origin: 'client';
      output_mode: 'text';
      requires: InputCondition[];
    }
  | {
      input_kind: 'voice_local';
      route: 'http_turn';
      origin: 'client';
      output_mode: 'text';
      requires: InputCondition[];
    }
  | {
      input_kind: 'voice_live';
      route: 'sideband_transcript';
      origin: 'core';
      output_mode: 'voice';
      requires: InputCondition[];
    };
/**
 * 入力を受け付けるために満たす条件（設計 07 §2・§5、10 §6・§6A、ADR 0038）。
 */
export type InputCondition =
  | 'device_authenticated'
  | 'home_network'
  | 'command_scope_current'
  | 'device_unlocked'
  | 'io_permitted'
  | 'local_asr_on_device'
  | 'live_control_ready'
  | 'audio_epoch_current'
  | 'session_epoch_current'
  | 'audio_lease_valid'
  | 'voice_output_mode'
  | 'not_private_conversation'
  | 'external_send_consent'
  | 'budget_reserved';
/**
 * 外部への送信の同意の記録（本人の判断 2026-10-23、ADR 0038）。端末ごと・送り先ごとに、初めて使うときに main の OS の確認ダイアログで 1 回だけ取り、中枢が正本として保存する。送り先か同意の文面の版（policy_version）が変わったら取り直す。音声・文字起こし・認証情報を含めない。
 */
export type ExternalSendConsent =
  | {
      consent_id: Id;
      device_id: Id;
      kind: 'voice_live_audio';
      provider: 'openai_live';
      policy_version: PolicyVersion;
      confirmation: {
        method: 'os_dialog_main';
        confirmed_at: UtcTime;
      };
      state: 'granted';
      granted_at: UtcTime;
      revoked_at: null;
    }
  | {
      consent_id: Id;
      device_id: Id;
      kind: 'voice_live_audio';
      provider: 'openai_live';
      policy_version: PolicyVersion;
      confirmation: {
        method: 'os_dialog_main';
        confirmed_at: UtcTime;
      };
      state: 'revoked';
      granted_at: UtcTime;
      revoked_at: UtcTime;
    };
/**
 * 外部への送信の同意の変更の要求（ADR 0038）。main が中枢へ送る。経路の追加は B05-02 以降。
 */
export type ExternalSendConsentChange =
  | {
      request_id: Id;
      command_scope_id: Id;
      kind: 'voice_live_audio';
      provider: 'openai_live';
      policy_version: PolicyVersion;
      action: 'grant';
      confirmation: {
        method: 'os_dialog_main';
        confirmed_at: UtcTime;
      };
    }
  | {
      request_id: Id;
      command_scope_id: Id;
      kind: 'voice_live_audio';
      provider: 'openai_live';
      policy_version: PolicyVersion;
      action: 'revoke';
      confirmation: {
        method: 'os_dialog_main';
        confirmed_at: UtcTime;
      } | null;
    };
/**
 * 保存してよい記憶の種類の設定の版（ADR 0003 の共通の 10 進の形）。まだ変えていなければ 0、変えるたびに 1 進む（ADR 0191）。
 */
export type MemorySettingsRevision = string;
/**
 * 忘却台帳の端末への配信（B06-07b-2。端末側の保存は #179。ADR 0180）。entries は端末の世代の次から最大 256 件で、続きがあれば has_more。diverged は端末の複製が中枢の台帳の続きでない（系譜か hash が違う）ことで、端末は保存せずに世代 0 から取り直す。replica_ahead は端末が中枢より新しい世代を持つことで、端末は複製を巻き戻さない。本文・生の元サービス ID を持たない（台帳の 1 件は ForgetLedgerEntry のまま）。
 */
export type ForgetLedgerDelta =
  | {
      schema: 'buddy.forget-ledger-delta.v1';
      outcome: 'entries';
      ledger_id: Id | null;
      head: ForgetLedgerHead;
      /**
       * @maxItems 256
       */
      entries: ForgetLedgerChainEntry[];
      has_more: boolean;
    }
  | {
      schema: 'buddy.forget-ledger-delta.v1';
      outcome: 'diverged' | 'replica_ahead';
      ledger_id: Id | null;
      head: ForgetLedgerHead;
      /**
       * @maxItems 0
       */
      entries: [];
      has_more: false;
    };
/**
 * 区切りの保存モードの状態（設計 03 保存期限・記録しない会話の境界、ADR 0040）。モードごとに何を保存し何を禁じるかを固定の値で持ち、private では発言・要約・記憶・抽出・影モードの記録・Live の接続を持てない。端末内の音声認識（③）は使える。判定は Core のコードが持ち、クライアントは表示にだけ使う。
 */
export type StorageModeState =
  | {
      schema: 'buddy.storage-mode-state.v1';
      segment_id: Id;
      storage_mode: 'normal';
      since: UtcTime;
      effects: {
        persist_turns: true;
        persist_summary: true;
        save_memory: true;
        extract_memory: true;
        record_shadow: true;
        open_live: true;
        local_asr: true;
        turn_retention_days: 7;
        operation_record: 'full';
      };
    }
  | {
      schema: 'buddy.storage-mode-state.v1';
      segment_id: Id;
      storage_mode: 'extended';
      since: UtcTime;
      effects: {
        persist_turns: true;
        persist_summary: true;
        save_memory: true;
        extract_memory: true;
        record_shadow: true;
        open_live: true;
        local_asr: true;
        turn_retention_days: 30;
        operation_record: 'full';
      };
    }
  | {
      schema: 'buddy.storage-mode-state.v1';
      segment_id: Id;
      storage_mode: 'private';
      since: UtcTime;
      effects: {
        persist_turns: false;
        persist_summary: false;
        save_memory: false;
        extract_memory: false;
        record_shadow: false;
        open_live: false;
        local_asr: true;
        turn_retention_days: null;
        operation_record: 'minimal_after_confirmation';
      };
    };
/**
 * 復旧キーの記録（J1、ADR 0040）。Core が保存する秘密でない情報で、復旧キーそのものを持たない（Core は復旧キーを知らない）。check_value は CLI が復旧キーから別の用途ラベルで導いた 32 ビットの確認用の値で、復元で入力したキーの打ち間違いを先に見つけるためだけに使う。shown は本人へ 1 度だけ表示した後の状態で、以後キーは再表示できない。
 */
export type RecoveryKeyRecord =
  | {
      schema: 'buddy.recovery-key-record.v1';
      recovery_key_id: Id;
      created_at: UtcTime;
      check_value: string;
      state: 'not_shown';
      shown_at: null;
    }
  | {
      schema: 'buddy.recovery-key-record.v1';
      recovery_key_id: Id;
      created_at: UtcTime;
      check_value: string;
      state: 'shown';
      shown_at: UtcTime;
    };

export interface AudioRange {
  audio_epoch: AudioEpoch;
  first_frame_seq: Sequence;
  last_frame_seq: Sequence;
  start_sample: Sequence;
  end_sample: Sequence;
}
/**
 * モデルの生出力のローカル完全検証用（設計 10 §6A D15）。承認・effect_kind・実行経路・状態を持たない。provider へ送る wire schema は、ここから pattern・format を除いた部分集合を adapter が作る。confidence は観測値で、認可に使わない。
 */
export interface WireResponse {
  intent: IntentName;
  args: IntentArgs;
  relation: 'new' | 'clarification' | 'correction' | 'cancel';
  target_workflow_id: Id | null;
  reply_text: string | null;
  clarify_question: string | null;
  confidence: number;
}
/**
 * 24 意図共通の引数（ADR 0004）。全項目必須で、使わない項目は null。意図ごとの必須・許可は domain の意図表で検査する。対象 ID は Core が渡した候補から選ぶ。
 */
export interface IntentArgs {
  target_candidate_id: Id | null;
  start: DateOrDateTime | null;
  end: DateOrDateTime | null;
  due: DateOrDateTime | null;
  title: string | null;
  body: string | null;
  subject: string | null;
  add_labels: string[] | null;
  remove_labels: string[] | null;
  task_change: ('complete' | 'reschedule' | 'delete') | null;
  memory_kind:
    | ('preference' | 'goal' | 'person' | 'routine' | 'lexicon' | 'progress')
    | null;
  query: string | null;
  device_name: string | null;
}
/**
 * モデル呼出しの usage（ADR 0070）。費用の計算と予約の精算は B07 の規則を使い、この契約は金額を持たない。
 */
export interface ModelUsage {
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number | null;
  /**
   * usage をすべて観測できたか。false のとき、予約を実費として精算しない（ADR 0070）。
   */
  usage_complete: boolean;
}
/**
 * Core が対象解決と意味検証を終えた後だけ作る。schema に合格しただけでは検証済みにならない。
 */
export interface Interpretation {
  schema: 'buddy.interpretation.v1';
  input_id: Id;
  workflow_id: Id;
  request_revision: RequestRevision;
  intent: IntentName;
  relation: 'new' | 'clarification' | 'correction' | 'cancel';
  target_workflow_id: Id | null;
  args: IntentArgs;
  evidence: InputFieldEvidence[];
}
/**
 * 入力引数の根拠。位置は JavaScript の UTF-16 コード単位（ADR 0002）。抽出の根拠 FieldEvidence（設計 03・11、コードポイント）とは別の型（ADR 0003）。
 */
export interface InputFieldEvidence {
  field:
    | 'target_candidate_id'
    | 'start'
    | 'end'
    | 'due'
    | 'title'
    | 'body'
    | 'subject'
    | 'add_labels'
    | 'remove_labels'
    | 'task_change'
    | 'memory_kind'
    | 'query'
    | 'device_name';
  input_id: Id;
  request_revision: RequestRevision;
  quote: string;
  start_utf16: number;
  end_utf16: number;
}
/**
 * 一つの依頼の版（設計 10 §5A）。訂正・補足が一つの workflow に確定したときだけ版を上げ、別件は別の workflow にする。
 */
export interface WorkflowRequest {
  workflow_id: Id;
  request_revision: RequestRevision;
  supersedes_request_revision: RequestRevision | null;
  session_id: Id;
  turn_id: Id;
  input_id: Id;
  relation: 'new' | 'clarification' | 'correction' | 'cancel';
  state: 'active' | 'superseded' | 'cancelled' | 'completed';
  created_at: UtcTime;
}
/**
 * 非同期処理が参照した最小の集合（設計 08 §5 D15、11 §5B）。クラウド送信・保存・表示・commit の直前に共通の検査で現在値と照合する。
 */
export interface WorkContext {
  cause_id: Id;
  input: {
    input_id: Id;
    request_revision: RequestRevision;
  } | null;
  permission_revision: PermissionRevision;
  read_set: {
    source_id: string;
    source_revision: SourceRevision;
    expires_at: UtcTime;
    forgetting_generation: ForgettingGeneration;
  }[];
  query_scopes: {
    scope_id: Id;
    scope_revision: ScopeRevision;
    published_generation: PublishedGeneration;
    query_hash: Hash;
  }[];
  output: OutputTarget | null;
  related_analysis: {
    group_id: Id;
    analysis_revision: AnalysisRevision;
    source_set_hash: Hash;
    published_generation: PublishedGeneration;
  } | null;
}
/**
 * 入力時に固定した結果の出力先（設計 07 §5 D15）。音声は対象端末・接続世代・音声リースが有効なときだけ使う。
 */
export interface OutputTarget {
  mode: 'text' | 'voice';
  device_id: Id;
  session_epoch: SessionEpoch | null;
}
/**
 * 変更操作の実行可否を Core のコードが計算した結果（設計 10 §6A D15）。経路は意図表から決め、モデルや端末が指定しない。auto_eligible も最終 transaction の再検査を省略しない。
 */
export interface ActionReadiness {
  workflow_id: Id;
  request_revision: RequestRevision;
  reason_codes: string[];
  policy_version: PolicyVersion;
  permission_revision: PermissionRevision;
  route: 'local_command' | 'remote_mutation';
  state: 'blocked' | 'preview_only' | 'needs_approval' | 'auto_eligible';
}
/**
 * H01のラベル変更のみ。content_hashはこの確定intent全体のJCS+SHA-256。依頼ID・表示端末・state_revisionを混ぜない。
 */
export interface LabelOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  target: {
    remote_id: string;
    source_revision: SourceRevision;
  };
  action: {
    kind: 'mail.labels.change';
    add: string[];
    remove: string[];
  };
  effects: {
    /**
     * @maxItems 0
     */
    external_recipients: [];
    reconcile_scope: 'exact_target';
  };
}
/**
 * 返信の下書きの作成（draft_reply、RemoteMutation、ADR 0027）。target は返信元のメール。下書きは送らないので external_recipients は空。宛先は返信元から Core が決め、モデルに作らせない（ADR 0004）。結果不明は操作の目印（operation_id と content_version）でアカウント内を照合する。
 */
export interface DraftReplyOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  target: {
    remote_id: string;
    source_revision: SourceRevision;
  };
  action: {
    kind: 'mail.draft.create';
    /**
     * @minItems 1
     */
    to: [string, ...string[]];
    cc: string[];
    subject: string;
    body: string;
  };
  effects: {
    /**
     * @maxItems 0
     */
    external_recipients: [];
    reconcile_scope: 'operation_marker';
  };
}
/**
 * Buddy 内の用事の登録（create_task、LocalCommand、ADR 0027）。外部 HTTP を使わず、承認の後に一つの transaction で適用する。target.list_id は登録先の一覧、permission_revision は Buddy 内の用事の保存先の許可の版。
 */
export interface TaskOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  target: {
    list_id: string;
  };
  action: {
    kind: 'task.create';
    title: string;
    due: DateOrDateTime | null;
    body: string | null;
  };
  effects: {
    /**
     * @maxItems 0
     */
    external_recipients: [];
    reconcile_scope: 'local_transaction';
  };
}
/**
 * メールの送信（mail.send、RemoteMutation、設計 04 表、ADR 0075）。宛先・CC・BCC・件名・本文は承認の対象で、送出の直前に変えない。外部の相手に届くので external_recipients を空にしない。送信は取り消せないため、結果不明は再送せず保留する。
 */
export interface MailSendOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  /**
   * 送る下書き・返信元のメール。新規作成の送信では null。
   */
  target: {
    remote_id: string;
    source_revision: SourceRevision;
  } | null;
  action: {
    kind: 'mail.send';
    /**
     * @minItems 1
     */
    to: [string, ...string[]];
    cc: string[];
    bcc: string[];
    subject: string;
    body: string;
  };
  effects: {
    /**
     * @maxItems 50
     */
    external_recipients: string[];
    reconcile_scope: 'operation_marker';
  };
}
/**
 * 予定の変更（calendar.event.update、RemoteMutation、設計 04 表、ADR 0075）。対象の予定と版、カレンダー、時刻、参加者、通知の有無を承認の対象にする。参加者の有無にかかわらず毎回確認する。
 */
export interface CalendarUpdateOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  target: {
    remote_id: string;
    source_revision: SourceRevision;
  };
  action: {
    kind: 'calendar.event.update';
    calendar_id: string;
    summary: string;
    start: DateOrDateTime;
    end: DateOrDateTime;
    time_zone: TimeZone;
    attendees: string[];
    notify_attendees: boolean;
  };
  effects: {
    /**
     * @maxItems 50
     */
    external_recipients: string[];
    reconcile_scope: 'exact_target';
  };
}
/**
 * 参加者のいる予定の作成（calendar.event.create_with_attendees、RemoteMutation、設計 04 表、ADR 0075）。参加者が 1 人以上いるので、自分だけの予定の自動実行とは別の種類にし、毎回画面で承認する。作成物は操作の目印で照合する。
 */
export interface CalendarCreateWithAttendeesOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  /**
   * 参加者のいる予定の作成は新しい予定なので、既存の対象を持たない。
   */
  target: null;
  action: {
    kind: 'calendar.event.create_with_attendees';
    calendar_id: string;
    summary: string;
    start: DateOrDateTime;
    end: DateOrDateTime;
    time_zone: TimeZone;
    /**
     * @minItems 1
     */
    attendees: [string, ...string[]];
    notify_attendees: boolean;
  };
  effects: {
    /**
     * @minItems 1
     * @maxItems 50
     */
    external_recipients: [string, ...string[]];
    reconcile_scope: 'operation_marker';
  };
}
/**
 * メールをごみ箱へ移す（mail.trash、RemoteMutation、設計 04 表、ADR 0075）。Gmail の trash・Outlook の deleteditems への移動だけを行い、完全削除・空にする操作は作らない。外部の相手へは送らないので external_recipients は空。
 */
export interface MailTrashOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  target: {
    remote_id: string;
    source_revision: SourceRevision;
  };
  action: {
    kind: 'mail.trash';
  };
  effects: {
    /**
     * @maxItems 0
     */
    external_recipients: [];
    reconcile_scope: 'exact_target';
  };
}
/**
 * Buddy が自動で作った返信の下書きを、取り消しで削除する（mail.draft.delete、RemoteMutation、ADR 0156）。自動実行の取り消しの補償の操作だけに使い、方針では承認しない。target は削除する下書きと、取り消しを押したときに読んだその版。created_by は下書きを作った操作と内容版で、目印（buddy-op）が同じ下書きだけを消す。送信済み・本人が手を加えた下書きは消さない。外部の相手へは送らないので external_recipients は空。
 */
export interface DraftDeleteOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  target: {
    remote_id: string;
    source_revision: SourceRevision;
  };
  action: {
    kind: 'mail.draft.delete';
    created_by: {
      operation_id: Id;
      content_version: ContentVersion;
    };
  };
  effects: {
    /**
     * @maxItems 0
     */
    external_recipients: [];
    reconcile_scope: 'exact_target';
  };
}
/**
 * Buddy が自動で登録した用事を、取り消しで削除する（task.delete、LocalCommand、ADR 0157）。自動実行の取り消しの補償の操作だけに使い、方針では承認しない。target.task_id は削除する用事、created_by はその用事を登録した操作と内容版。保存層は、用事がその操作で登録されたもので、開いたままのときだけ消す。外部 HTTP を使わず、外部の相手へも送らない。
 */
export interface TaskDeleteOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  target: {
    task_id: Id;
  };
  action: {
    kind: 'task.delete';
    created_by: {
      operation_id: Id;
      content_version: ContentVersion;
    };
  };
  effects: {
    /**
     * @maxItems 0
     */
    external_recipients: [];
    reconcile_scope: 'local_transaction';
  };
}
/**
 * 参加者のいない自分だけの予定の作成（calendar.event.create、RemoteMutation、ADR 0146・0147・0198）。判定表の create_event の行（方針 event.create_own）に当たる操作で、方針による自動承認の対象になる。参加者を持たず（参加者がいる作成は calendar.event.create_with_attendees）、外部の相手へは送らない。作成物は操作の目印（buddy-op）で照合する。繰り返しの予定は作らない。実行担当の送出は、予定の自動作成を配線するときに作る（ADR 0198 の時点では契約・種類の表・自動承認の対応表だけ）。
 */
export interface CalendarEventCreateOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  /**
   * 自分だけの予定の作成は新しい予定なので、既存の対象を持たない。
   */
  target: null;
  action: {
    kind: 'calendar.event.create';
    calendar_id: string;
    summary: string;
    start: DateOrDateTime;
    end: DateOrDateTime;
    time_zone: TimeZone;
  };
  effects: {
    /**
     * @maxItems 0
     */
    external_recipients: [];
    reconcile_scope: 'operation_marker';
  };
}
/**
 * Buddy が自動で作った自分だけの予定を、取り消しで削除する（calendar.event.delete、RemoteMutation、ADR 0198）。自動実行の取り消しの補償の操作だけに使い、方針では承認しない。target は削除する予定と、取り消しを押したときに読んだその版（etag など）で、版を条件にして 1 回だけ消す。created_by は予定を作った操作と内容版で、目印（buddy-op）が同じ予定だけを消す。参加者がいる・繰り返しになった・本人が手を加えた予定は消さない。外部の相手へは送らないので external_recipients は空。
 */
export interface CalendarEventDeleteOperationIntent {
  schema: 'buddy.operation.v1';
  operation_id: Id;
  content_version: ContentVersion;
  permission_revision: PermissionRevision;
  provider: 'mock' | 'gmail' | 'microsoft_graph';
  account_id: Id;
  target: {
    remote_id: string;
    source_revision: SourceRevision;
  };
  action: {
    kind: 'calendar.event.delete';
    calendar_id: string;
    created_by: {
      operation_id: Id;
      content_version: ContentVersion;
    };
  };
  effects: {
    /**
     * @maxItems 0
     */
    external_recipients: [];
    reconcile_scope: 'exact_target';
  };
}
/**
 * 画面承認が必要な外部変更の送出直前の照合（設計 08 §2・§3、ADR 0075）。未承認・取消済み・内容変更・宛先変更・対象変更・旧版を形式として表し、結果不明の再送を許可しない。
 */
export interface DispatchGuard {
  schema: 'buddy.dispatch-guard.v1';
  operation_id: Id;
  operation_kind: ApprovalRequiredOperationKind;
  content_version: ContentVersion;
  content_hash: Hash;
  state_revision: StateRevision;
  /**
   * この内容版に対する有効な画面承認。null は未承認。
   */
  approval: ApprovalBinding | null;
  /**
   * 送出の直前に読み直した対象の版。予定の変更とごみ箱では必須、送信は下書き・返信元があればその版、新規送信では null。参加者のいる予定の作成では null。
   */
  target: OperationTargetVersion | null;
  /**
   * 承認の時点で確かめた対象の版。target と食い違えば対象の変更として拒否する。
   */
  expected_target: OperationTargetVersion | null;
  /**
   * 送出の直前に読み直した宛先（送信）または参加者（予定）。ごみ箱では null。
   */
  recipients: string[] | null;
  /**
   * 承認の時点で確かめた宛先・参加者。recipients と食い違えば宛先の変更として拒否する。
   */
  expected_recipients: string[] | null;
}
/**
 * 画面承認の記録の写し（設計 08 §1、ADR 0010・0075）。取消済みの承認を新しい内容へ流用しない。
 */
export interface ApprovalBinding {
  content_version: ContentVersion;
  content_hash: Hash;
  state_revision: StateRevision;
  cancelled: boolean;
}
/**
 * 対象（メール・予定）の版。承認の時点と送出の直前で比べる（ADR 0075）。
 */
export interface OperationTargetVersion {
  content_version: ContentVersion;
  content_hash: Hash;
}
export interface CommandContext {
  request_id: Id;
  command_scope_id: Id;
}
export interface PreviewRequest {
  request_id: Id;
  command_scope_id: Id;
}
/**
 * 承認表示の準備の応答。確定 intent（種類は action.kind）と content_hash。承認ではない（ADR 0027 で LabelPreview を一般化）。
 */
export interface OperationPreview {
  preview_id: Id;
  intent: OperationIntent;
  content_hash: Hash;
  state_revision: StateRevision;
  /**
   * 承認画面で口座と対象のメールを見分ける表示用の値（B04-05、ADR 0031）。外部変更の preview で Core が provider から読む。読めない項目は null で、画面は対象を確認できないと言い、承認へ進ませない。LocalCommand は両方 null。確定 intent の一部ではなく、content_hash に含めない。
   */
  display?: {
    account_label: string | null;
    target: {
      subject: string | null;
      sender: string | null;
      received_at: string | null;
    } | null;
  };
}
/**
 * 操作の内容の表示用の読み取り（B04-05、ADR 0031）。取消・再試行の確認に出す見出しを、承認待ち以外の状態でも取り直すための応答。preview と同じ確定 intent と表示用の値を、preview_id なしで返す（preview は発行せず、承認にも使えない）。content_version と content_hash は、画面が今の操作の内容版・hash と照合するための値。認可は preview と同じ。内容はこの応答だけで、イベント・スナップショットには入れない。
 */
export interface OperationDisplay {
  content_version: ContentVersion;
  content_hash: Hash;
  state_revision: StateRevision;
  intent: OperationIntent;
  /**
   * 承認画面で口座と対象のメールを見分ける表示用の値（B04-05、ADR 0031）。外部変更の preview で Core が provider から読む。読めない項目は null で、画面は対象を確認できないと言い、承認へ進ませない。LocalCommand は両方 null。確定 intent の一部ではなく、content_hash に含めない。
   */
  display: {
    account_label: string | null;
    target: {
      subject: string | null;
      sender: string | null;
      received_at: string | null;
    } | null;
  };
}
export interface ApprovalRequest {
  request_id: Id;
  command_scope_id: Id;
  preview_id: Id;
  content_version: ContentVersion;
  content_hash: Hash;
  expected_state_revision: StateRevision;
}
export interface StateCommand {
  request_id: Id;
  command_scope_id: Id;
  expected_state_revision: StateRevision;
}
/**
 * 操作の状態投影。operation_kind は確定 intent の action.kind（ADR 0027）。allowed_actionsは表示補助であり、実行時の認可ではない。
 */
export interface OperationSnapshot {
  operation_id: Id;
  operation_kind: OperationKind;
  content_version: ContentVersion;
  content_hash: Hash;
  state_revision: StateRevision;
  state:
    | 'awaiting_approval'
    | 'approved'
    | 'preparing'
    | 'dispatching'
    | 'reconciling'
    | 'succeeded'
    | 'unknown_held'
    | 'not_executed'
    | 'cancelled'
    | 'superseded';
  approval_state: 'none' | 'valid' | 'revoked' | 'expired';
  allowed_actions: ('preview' | 'approve' | 'cancel' | 'reconcile' | 'retry')[];
  result: {
    status: 'confirmed_success' | 'confirmed_not_executed' | 'unknown';
    provider_receipt_id: string | null;
  } | null;
}
/**
 * 最初の操作通知のみ。本文、宛先、認証情報を含めない。カーソルは認証の代わりではない。
 */
export interface EventEnvelope {
  schema: 'buddy.event.v1';
  event_id: Id;
  store_generation: StoreGeneration;
  sequence: Sequence;
  event_cursor: EventCursor;
  operation_id: Id;
  state_revision: StateRevision;
  event_type: 'operation.updated' | 'command.durable';
  occurred_at: UtcTime;
}
export interface EventPage {
  events: EventEnvelope[];
  event_cursor: EventCursor;
  resnapshot_required: boolean;
}
/**
 * HTTP の拒否（設計 07 §3）。対象の本文を返さない。どのコードを返すかは domain の経路ごとの検査表（ADR 0009）が決め、形式の不正は invalid_input にする。io_suspended・audio_lease_invalid・output_mode_text・external_send_consent_required は Live の接続の受付（domain の admitLiveStart。ADR 0038・0046）。not_sent は送出意図の前に止めた（外部へ送っていない・費用はかかっていない）ことを、結果の分からない dependency_unavailable と分けて示す（レシートの写真の読み取り。ADR 0177）。outcome_unknown は変更の確定（COMMIT）の成否が分からないことを示す（忘却の実行。ADR 0180）。計画は中枢に残っておらず、自動では送り直さない。消えた可能性がある。
 */
export interface ApiError {
  code:
    | 'unauthenticated'
    | 'forbidden'
    | 'conflict'
    | 'expired_scope'
    | 'invalid_input'
    | 'budget_held'
    | 'rate_limited'
    | 'dependency_unavailable'
    | 'device_locked'
    | 'screen_operation_required'
    | 'hub_screen_required'
    | 'outside_home_network'
    | 'audio_owned_elsewhere'
    | 'audio_ownership_required'
    | 'payload_too_large'
    | 'private_conversation'
    | 'io_suspended'
    | 'audio_lease_invalid'
    | 'output_mode_text'
    | 'external_send_consent_required'
    | 'target_changed'
    | 'undo_expired'
    | 'pairing_failed'
    | 'unsupported_api_version'
    | 'not_sent'
    | 'outcome_unknown';
  message: string;
  request_id: Id | null;
}
/**
 * 予約 R と最大負担 M（設計 05 予約と最大負担の区別 F02、ADR 0006）。R と M は加算しない。予算月は受付時の元の月で、月替わりでも変えない。usage が不明なら R と M を保持する。released は provider へ送っていないことが記録上確実な場合だけ。実費が M を超えても切り捨てずに記録し、確認（overrun_reviewed）まで同じ枠の新規受付を止める。
 */
export interface BudgetReservation {
  reservation_id: Id;
  reservation_revision: ReservationRevision;
  request_id: Id;
  profile_id: ProfileId;
  price_version: PriceVersionId;
  budget_month: YearMonth;
  pool_id: BudgetPoolId;
  reserved_amount: Money;
  max_liability: Money;
  status: 'reserved' | 'usage_unknown' | 'settled' | 'released';
  provider_reconciliation_id: string | null;
  actual_gross: Money | null;
  credit_applied: Money | null;
  additional_spend: Money | null;
  credit_cycle_id: CreditCycleId | null;
  approval_id: Id | null;
  overrun_reviewed: boolean;
  /**
   * UTC の RFC 3339 表現。区切りは大文字の T と Z だけ。JavaScript の Date で扱えないうるう秒は拒否する。元の地域時間と終日は別に扱う。
   */
  created_at?: string;
  /**
   * 予約の処理の起点（本人の依頼か、自発の処理か。表示用）。記録のない古い行では省く。
   */
  origin?:
    | 'owner_request'
    | 'autonomous_analysis'
    | 'auto_execution'
    | 'initial_import'
    | 'shadow_mode';
}
export interface Money {
  currency: string;
  amount: Amount;
}
/**
 * 残高の観測であり将来の利用保証ではない。取得APIや認証を規定しない。組織内共有消費・失効を別検査する。
 */
export interface CreditObservation {
  provider: 'anthropic';
  organization_ref: string;
  cycle_id: CreditCycleId;
  observed_at: UtcTime;
  expires_at: UtcTime;
  balance: Money | null;
  status: 'observed' | 'unknown' | 'expired';
  shared: boolean;
}
export interface ModelEvaluationPlan {
  schema: 'buddy.model-evaluation.v1';
  candidates: ModelCandidate[];
  automatic_upgrade: false;
  automatic_paid_fallback: false;
  prices_verified_at: UtcTime | null;
}
export interface ModelCandidate {
  candidate_id: string;
  provider: 'openai' | 'anthropic' | 'local';
  model: string;
  role:
    'voice' | 'intent' | 'background_text' | 'advanced_consult' | 'local_asr';
  priority: 'primary' | 'comparison';
  status: 'candidate';
  requires_explicit_request: boolean;
  activation: 'requires_evaluation';
}
/**
 * GPT-Live-1 の接続作成時に渡す会話文脈（設計 10 §4）。メール本文・予定の詳細・記憶の全文、個人のメールアドレスを入れない。記録しない会話では RAM だけに置く。
 */
export interface ConversationContext {
  schema: 'buddy.context.v1';
  session_id: Id;
  store_generation: StoreGeneration;
  summary: string | null;
  /**
   * @maxItems 6
   *
   * Items: 直近の発言。本人の発言は入力の種類を持ち、Buddy の発言は null。
   */
  recent_turns:
    | []
    | [
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
      ]
    | [
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
      ]
    | [
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
      ]
    | [
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
      ]
    | [
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
      ]
    | [
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
        {
          role: 'user' | 'buddy';
          text: string;
          at: UtcTime;
          input_kind: InputKind | null;
        },
      ];
  /**
   * @maxItems 10
   *
   * Items: 承認待ち・結果不明・新しい気づきの順に並べる。
   */
  active_items:
    | []
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ]
    | [
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
        {
          kind: 'candidate' | 'operation';
          id: Id;
          title: string;
          state: string;
        },
      ];
  directives_temporary: string[];
  directives_persistent: string[];
  /**
   * 会話中の端末。
   */
  device: {
    name: string;
    screen_available: boolean;
  };
  /**
   * 予算の目安。実際の予約・受付は Core が別に検査する。
   */
  budget_hint: {
    conversation_minutes_left: number | null;
    llm_state: 'normal' | 'saving' | 'stopped';
  };
}
/**
 * Live からの委譲の受付（設計 10 §5）。依頼の文字は含まない。対象の発話・文字起こしの版は Core が 5A 節の手順で確定する。delegation_id は provider の不透明な ID。
 */
export interface DelegationIntent {
  delegation_id: string;
  live_session_id: Id;
  session_id: Id;
  audio_epoch: AudioEpoch;
  control_epoch: ControlEpoch;
  offset_ms: number | null;
  received_at: UtcTime;
}
/**
 * 音声で返す委譲の結果（設計 10 §5・§6A、ADR 0005）。読み上げ文はコードの定型文だけから作る。1 回の追記は 400 トークン以内、最大 3 回で、超える分は画面に出す。出力先は音声に固定され、文字の依頼の結果には使わない。
 */
export interface DelegationResult {
  delegation_id: string;
  workflow_id: Id;
  request_revision: RequestRevision;
  live_session_id: Id;
  audio_epoch: AudioEpoch;
  output: OutputTarget;
  facts: ResultFact[];
  more_count: number;
  template_id: string;
  template_version: TemplateVersion;
  /**
   * @minItems 1
   * @maxItems 3
   */
  commentary_parts: [string] | [string, string] | [string, string, string];
}
/**
 * 構造化した事実の 1 項目。モデルが作った自由文を入れない。
 */
export interface ResultFact {
  kind: ResultViewKind;
  ref_id: Id | null;
  title: string | null;
  start: DateOrDateTime | null;
  end: DateOrDateTime | null;
  due: DateOrDateTime | null;
  count: number | null;
}
/**
 * 聞き返しの保留（設計 10 §5A-5）。回答は対象が一意な場合だけ元の依頼へ補完する。期限切れ・複数対象・話題転換では自動補完しない。記録しない会話では ram_only。
 */
export interface PendingClarification {
  workflow_id: Id;
  request_revision: RequestRevision;
  session_id: Id;
  intent: IntentName;
  /**
   * @minItems 1
   */
  missing_fields: [
    (
      | 'target_candidate_id'
      | 'start'
      | 'end'
      | 'due'
      | 'title'
      | 'body'
      | 'subject'
      | 'add_labels'
      | 'remove_labels'
      | 'task_change'
      | 'memory_kind'
      | 'query'
      | 'device_name'
    ),
    ...(
      | 'target_candidate_id'
      | 'start'
      | 'end'
      | 'due'
      | 'title'
      | 'body'
      | 'subject'
      | 'add_labels'
      | 'remove_labels'
      | 'task_change'
      | 'memory_kind'
      | 'query'
      | 'device_name'
    )[],
  ];
  original_args: IntentArgs;
  question: string;
  created_at: UtcTime;
  expires_at: UtcTime;
  persistence: 'session' | 'ram_only';
}
/**
 * 文字で返すときの結果表示。本文を複製しない。
 */
export interface ResultView {
  workflow_id: Id;
  request_revision: RequestRevision;
  intent: IntentName;
  kind: ResultViewKind;
  /**
   * 利用者に見せる状態（設計 01 いつも見える状態 D15）。内部の理由コードや API 名は見せない。
   */
  status:
    | 'ready'
    | 'needs_review'
    | 'confirming_input'
    | 'budget_held'
    | 'preparing'
    | 'reconciling'
    | 'unknown_result'
    | 'partial_success';
  /**
   * Items: 表示する対象の参照。本文は開いたときに許可範囲内で取得する。
   */
  item_refs: {
    kind: string;
    id: Id;
  }[];
  more_count: number;
  template_id: string | null;
  template_version: TemplateVersion | null;
}
/**
 * Core が決めた表示と読み上げの計画（ADR 0070）。モデルの生出力（WireResponse）でも、検証済みの解釈（Interpretation）でも、実行可否（ActionReadiness）でもない。応答文の本文・宛先・承認・実行経路の欄を持たない。配置のヒント（layout_hint）は候補だけを持つ（ADR 0200）。
 */
export interface ResponsePlan {
  schema: 'buddy.response-plan.v1';
  workflow_id: Id;
  request_revision: RequestRevision;
  intent: IntentName;
  /**
   * この計画の結果の状態。聞き返しと承認は、通常完了の結果の種類より優先する（ADR 0005・0070）。
   */
  outcome: 'done' | 'needs_approval' | 'needs_clarification';
  view: ResultView;
  facts: ResultFact[];
  speech: ResponseSpeech | null;
  /**
   * モデルが出した配置のヒント（UI-09、ADR 0200）。配置の候補だけで、承認・実行権限・処理状態・表示してよい内容の正本にならない。Core は形の検査（CanvasLayoutHint）に通ったヒントだけをここへ入れ、通らなければ null にして理由 schema を記録する（計画全体を Schema 違反にしない）。キャンバスへ置く時点で意味を検査し、反すれば捨ててコードの配置に戻す。なければ null。
   */
  layout_hint: CanvasLayoutHint | null;
}
/**
 * 読み上げの定型文（ADR 0005・0070）。文はコードの定型文だけから作り、モデルの自由文を入れない。
 */
export interface ResponseSpeech {
  template_id: string;
  template_version: TemplateVersion;
  /**
   * 読み上げる文。1 回 400 トークン以内・最大 3 回の上限に合わせ、1 部は 200 文字まで（ADR 0005）。
   *
   * @minItems 1
   * @maxItems 3
   */
  parts: [string] | [string, string] | [string, string, string];
}
/**
 * モデルが出す配置のヒント（UI-09、ADR 0200）。今のキャンバスにある見える物の名前だけを指し、強調・読む順・まとまりの候補だけを持つ。物の追加・閉じる・動かす・棚への出し入れ・見出し・本文・承認・実行・処理状態の項目を持たない。Core は置く時点の記述で意味を検査し、反すればヒントを捨ててコードの配置に戻す。ヒントはその発言だけの上乗せで、次の発言ではコードの強調・まとまりへ戻す。まとまりの名前は記述へ入れず、Core が g1〜g4 に付け直す。base_canvas_revision はモデルが見た記述の版。
 */
export interface CanvasLayoutHint {
  base_canvas_revision: CanvasRevision;
  /**
   * 目立たせる（強調を high にする）物の候補。
   *
   * @maxItems 2
   */
  focus: [] | [CanvasItemId] | [CanvasItemId, CanvasItemId];
  /**
   * 周辺に回す（強調を low にする）物の候補。Core が守る物（コードが焦点にした物・文字の結果・保留を捨てた知らせ）は指せない（意味の検査）。
   *
   * @maxItems 10
   */
  peripheral:
    | []
    | [CanvasItemId]
    | [CanvasItemId, CanvasItemId]
    | [CanvasItemId, CanvasItemId, CanvasItemId]
    | [CanvasItemId, CanvasItemId, CanvasItemId, CanvasItemId]
    | [CanvasItemId, CanvasItemId, CanvasItemId, CanvasItemId, CanvasItemId]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ];
  /**
   * 読む順の候補。空なら変えない。空でなければ、Core の配置を当てた後の見える物をちょうど 1 回ずつ含む（意味の検査）。
   *
   * @maxItems 24
   */
  order: CanvasItemId[];
  /**
   * @maxItems 4
   */
  groups:
    | []
    | [CanvasLayoutHintGroup]
    | [CanvasLayoutHintGroup, CanvasLayoutHintGroup]
    | [CanvasLayoutHintGroup, CanvasLayoutHintGroup, CanvasLayoutHintGroup]
    | [
        CanvasLayoutHintGroup,
        CanvasLayoutHintGroup,
        CanvasLayoutHintGroup,
        CanvasLayoutHintGroup,
      ];
}
/**
 * 配置のヒントのまとまりの候補（UI-09、ADR 0200）。members の物を 1 つのまとまりにする候補。group はヒントの中の対応付けにだけ使い、記述には Core が付け直した名前（g1〜g4）を入れる。
 */
export interface CanvasLayoutHintGroup {
  group: CanvasGroupId;
  /**
   * @minItems 2
   * @maxItems 12
   */
  members:
    | [CanvasItemId, CanvasItemId]
    | [CanvasItemId, CanvasItemId, CanvasItemId]
    | [CanvasItemId, CanvasItemId, CanvasItemId, CanvasItemId]
    | [CanvasItemId, CanvasItemId, CanvasItemId, CanvasItemId, CanvasItemId]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ]
    | [
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
        CanvasItemId,
      ];
}
/**
 * 音声・機密表示のリース（設計 07 §5、10 §2A）。端末は要求送信時の単調時計から期限を計算し、遅れた応答の受信時刻から足し直さない。heartbeat 2 秒・期限 6 秒は設計初期値。
 */
export interface Lease {
  lease_id: Id;
  kind: 'audio' | 'display';
  device_id: Id;
  core_instance_id: Id;
  command_scope_id: Id;
  io_epoch: IoEpoch;
  nonce: string;
  heartbeat_ms: number;
  ttl_ms: number;
}
/**
 * 端末の SDP offer で Live の接続を求める（設計 07 §2、10 §2）。音声所有権のある端末だけが呼べる。予算不足は 422、記録しない会話中は 409。
 */
export interface LiveSessionRequest {
  request_id: Id;
  command_scope_id: Id;
  session_id: Id;
  purpose: 'conversation' | 'notification';
  sdp_offer: string;
}
/**
 * 中枢が返す SDP answer。端末はサイドバンド接続済みのイベントを受けるまで送信トラックを無効にする（設計 10 §2）。OpenAI の資格情報は含めない。
 */
export interface LiveSessionAnswer {
  live_session_id: Id;
  purpose: 'conversation' | 'notification';
  sdp_answer: string;
  audio_epoch: AudioEpoch;
  control_epoch: ControlEpoch;
  session_epoch: SessionEpoch;
}
/**
 * 端末からの Live 終了の通知（設計 07 §2）。使用秒数が確認できるまで予約を精算済みにしない。
 */
export interface LiveSessionClose {
  request_id: Id;
  command_scope_id: Id;
  reason:
    | 'silence'
    | 'output_mode_text'
    | 'budget_reached'
    | 'private_conversation'
    | 'conversation_ended'
    | 'device_move'
    | 'provider_failure'
    | 'sideband_lost'
    | 'device_io_stop'
    | 'os_lock'
    | 'guest_mode'
    | 'global_stop'
    | 'device_revoked'
    | 'core_lease_lost'
    | 'consent_revoked';
  audio_epoch: AudioEpoch;
}
/**
 * Live のサイドバンド制御の状態（設計 10 §2A）。lost では新規委譲・読み上げ・送出前の変更を止める。終了や使用量が確認できなければ予約を保持する。
 */
export interface LiveControlState {
  live_session_id: Id;
  control_state: 'connecting' | 'ready' | 'lost' | 'closing' | 'closed';
  control_epoch: ControlEpoch;
  closure: 'open' | 'close_requested' | 'close_confirmed' | 'close_unconfirmed';
  usage_seconds: number | null;
  reservation_state: 'reserved' | 'held' | 'settled';
}
/**
 * 端末の入出力状態（設計 07 §2・§5、01 いつも見える状態）。ロック状態が取得できなければ解除済みと扱わない。
 */
export interface DeviceIOState {
  device_id: Id;
  io_epoch: IoEpoch;
  output_epoch: OutputEpoch;
  lock_state: LockState;
  stop_scope: IoStopScope;
  input_permitted: boolean;
  voice_state: VoiceState;
  output_mode: 'voice' | 'text';
  private_conversation: boolean;
  audio_lease_valid: boolean;
}
/**
 * 音声の制御イベント（設計 10 §2・§3・§7）。本文・文字起こし・認証情報を含めない。読み上げ要求は候補 ID だけを最大 5 件。委譲の状態は 3 つのイベントで伝える: delegation_processing は前面で結果を待つ間（端末は無音で会話を終えない）、delegation_backgrounded は 8 秒を超えて裏へ移した（通常の無音の判定へ戻る）、delegation_finished は待つ委譲がなくなった（設計 10 §5A-7・§5、09 X29、ADR 0109）。同じ接続（live_session_id と audio_epoch）のものだけを使い、古い世代・別の接続のものは捨てる。 silence_extension は本人の「ちょっと待って」を中枢が照合したときの、無音の猶予の延長（本文・文字起こしは載せない）。
 */
export interface VoiceEvent {
  schema: 'buddy.voice-event.v1';
  event_id: Id;
  event_type:
    | 'sideband_connected'
    | 'delegation_processing'
    | 'delegation_backgrounded'
    | 'delegation_finished'
    | 'read_aloud_requested'
    | 'audio_control'
    | 'silence_extension';
  device_id: Id;
  session_id: Id | null;
  live_session_id: Id | null;
  audio_epoch: AudioEpoch | null;
  control_epoch: ControlEpoch | null;
  /**
   * @maxItems 5
   */
  candidate_ids:
    | []
    | [Id]
    | [Id, Id]
    | [Id, Id, Id]
    | [Id, Id, Id, Id]
    | [Id, Id, Id, Id, Id];
  audio_control: AudioControl | null;
  occurred_at: UtcTime;
  /**
   * event_type が silence_extension のときだけ（それ以外は省略）。「ちょっと待って」で、次の 1 つの無音の区間だけ猶予をこの値（ms）にする（設計 10 §3、ADR 0041・0052）。無音の判定は main だけが行う。
   */
  silence_extension_ms?: number;
}
/**
 * 会話そのものの操作の照合表（設計 10 §5 v0.6、質問 126）。意図判定（LLM）に入れず、画面のボタンと同じ処理をする。版を管理する。
 */
export interface SessionControlPhrases {
  version: TemplateVersion;
  /**
   * @minItems 1
   *
   * Items: 短い発話の全体がこの言い回しに一致したときだけ使う。
   */
  phrases: [
    {
      phrase: string;
      action:
        | 'extend_silence'
        | 'stop_playback'
        | 'end_conversation'
        | 'start_private_conversation'
        | 'reply_in_text'
        | 'start_new_segment';
    },
    ...{
      phrase: string;
      action:
        | 'extend_silence'
        | 'stop_playback'
        | 'end_conversation'
        | 'start_private_conversation'
        | 'reply_in_text'
        | 'start_new_segment';
    }[],
  ];
}
/**
 * 実行時の予算設定（設計 05 F02、J17 の構造）。金額は本人の設定で、公開する契約・試験には合成値だけを使う。価格が確認されていない版の profile は受け付けない。
 */
export interface BudgetConfig {
  schema: 'buddy.budget-config.v1';
  currency: string;
  /**
   * @minItems 1
   */
  pools: [BudgetPool, ...BudgetPool[]];
  verified_price_versions: PriceVersionId[];
}
/**
 * 予算の枠。予約は葉の枠に計上し、受付時は祖先の枠もすべて検査する。requires_approval の枠（個別承認の超過枠）は承認 ID のある予約だけが使う。
 */
export interface BudgetPool {
  pool_id: BudgetPoolId;
  parent_pool_id: BudgetPoolId | null;
  limit: Money;
  requires_approval: boolean;
}
/**
 * 有料処理の受付要求。精算済み額＋未精算の R＋今回の R と、精算済み額＋未精算の M＋今回の M の両方が、経路上のすべての枠で上限以下のときだけ受け付ける。
 */
export interface BudgetAdmissionRequest {
  request_id: Id;
  pool_id: BudgetPoolId;
  budget_month: YearMonth;
  profile_id: ProfileId;
  price_version: PriceVersionId;
  reserved_amount: Money;
  max_liability: Money;
  approval_id: Id | null;
}
/**
 * 受付の結果。予算不足のときに出力上限を無断で削らない。
 */
export interface BudgetAdmissionResult {
  request_id: Id;
  admitted: boolean;
  reason_codes: string[];
  reservation_id: Id | null;
}
/**
 * 追加予約。同じ予約行の R と M を増やし、追加分だけを受付検査する（ADR 0006）。
 */
export interface BudgetTopUp {
  reservation_id: Id;
  expected_reservation_revision: ReservationRevision;
  delta_reserved: Money;
  delta_max_liability: Money;
}
/**
 * 確定した usage による精算。request_id と provider の照合 ID で一度だけ適用し、元の月・元の枠に計上する。同じ値の再適用は変化なし、異なる値は競合。 provider_reconciliation_id は manual: で始めない（手での精算と区別する、ADR 0034）。
 */
export interface BudgetSettlement {
  reservation_id: Id;
  request_id: Id;
  provider_reconciliation_id: string;
  actual_gross: Money;
  credit_applied: Money;
  additional_spend: Money;
  credit_cycle_id: CreditCycleId | null;
}
/**
 * 単価の版（設計 05 費用の計算 D15・F02、ADR 0034）。適用期間は effective_from 以上 effective_to 未満（null は終わりを決めていない）。適用期間の境界を跨ぐ要求は、跨ぐ版のうち高い方の単価で M を出す。価格が確認されていない版（BudgetConfig.verified_price_versions にない版）の profile は受け付けない。単価は実行時の設定ファイルに置き、リポジトリに置かない。
 */
export interface PriceVersion {
  price_version: PriceVersionId;
  price_key: PriceKey;
  currency: string;
  effective_from: PriceTime;
  effective_to: PriceTime | null;
  /**
   * @minItems 1
   */
  rates: [PriceRate, ...PriceRate[]];
  conversion: CurrencyConversion;
}
/**
 * 課金区分ごとの単価。unit_price は版の通貨の百万分の一で、per_quantity 単位あたり。minimum_quantity は 1 回の最低課金量（会話の接続の 15 秒など。なければ 0）。max_quantity_per_request は 1 要求で課金され得る最大量で、M の算出に使う。null は入力（送る量が要求の時点で決まる）だけに許し、他の区分で null なら M を有限にできないので profile を有効にしない（設計 05 F02）。
 */
export interface PriceRate {
  category: PriceCategory;
  unit_price: Amount;
  /**
   * unit_price が何単位あたりか（例: 1000000 token）。
   */
  per_quantity: string;
  minimum_quantity: QuantityString;
  max_quantity_per_request: QuantityString | null;
}
/**
 * 単価の通貨から予算の通貨への換算（設計 05 費用の計算）。rate は 1 単位あたりの予算の通貨の量、safety_factor は換算・税・見積りの誤差の係数で 1 以上。値は本人の設定で、契約・試験には合成値だけを使う。同じ通貨なら rate は 1。
 */
export interface CurrencyConversion {
  /**
   * 為替と安全係数の版の ID。
   */
  conversion_version: string;
  to_currency: string;
  rate: DecimalString;
  safety_factor: DecimalString;
}
/**
 * 予算の実行時の設定ファイル（本人の判断 2026-10-23、ADR 0034）。リポジトリの外に置き、中枢の起動時にこの定義と意味検査で確かめてから読み込む。検査に通らなければ有料処理を始めない。time_zone は予算月の境目を決める IANA タイムゾーンで、null は中枢の OS の設定。変えた値は翌月から反映し、その月に使ったタイムゾーンは Core が記録する。routing は起点から計上する枠と超過枠（B07-04）。credit は付帯クレジットの区分の設定（B07-07、ADR 0042）で、省略するとクレジットを使わない（精算はクレジット 0・追加の支出＝実費）。秘密情報（API キーなど）を含めない。
 */
export interface BudgetRuntimeConfig {
  schema: 'buddy.budget-runtime.v1';
  time_zone: TimeZone | null;
  budget: BudgetConfig;
  price_versions: PriceVersion[];
  routing: BudgetRouting;
  credit?: BudgetCreditConfig;
}
/**
 * 起点から計上する葉の枠と、個別承認の超過枠（B07-04、ADR 0037）。超過枠へ回せる通常の枠の許可リストは、本人の依頼（owner_request）の LLM・検索の枠から Core が作る（音声は入れない）。overage_pool_id が null なら超過枠へ回さない。枠の木（ADR 0006）の形は変えない。
 */
export interface BudgetRouting {
  routes: {
    owner_request: BudgetServiceRoutes;
    autonomous_analysis: BudgetServiceRoutes;
    auto_execution: BudgetServiceRoutes;
    initial_import: BudgetServiceRoutes;
    shadow_mode: BudgetServiceRoutes;
  };
  overage_pool_id: BudgetPoolId | null;
}
/**
 * ひとつの起点の処理を、サービス（LLM・検索・音声）ごとにどの葉の枠へ計上するか（B07-04、ADR 0037）。null はその起点でそのサービスの有料処理を受け付けない。
 */
export interface BudgetServiceRoutes {
  llm: BudgetPoolId | null;
  search: BudgetPoolId | null;
  voice: BudgetPoolId | null;
}
/**
 * 付帯クレジットの区分の設定（設計 05 クレジットの追補、09 MA03〜MA06、B07-07、ADR 0042）。通常料金の R と M で上限を守る規則は変えず、精算を通常料金・クレジット・追加の支出に分ける。クレジットを充てる profile は、残高が不明・失効・枯渇・古い・M に足りないとき受け付けない（購入残高・後払いへ自動で移らない）。残高の観測は別のファイル（BudgetCreditObservations）に本人が書く。
 */
export interface BudgetCreditConfig {
  provider: 'anthropic';
  /**
   * クレジットを充てる profile。ここにない profile（音声・検索・他社の LLM）には充てない（MA06）。LLM のサービスの要求だけが対象で、音声・検索の要求はここにあっても充てない。
   *
   * @minItems 1
   */
  profile_ids: [ProfileId, ...ProfileId[]];
  /**
   * 残高の観測の通貨（provider が示す通貨）。
   */
  balance_currency: string;
  /**
   * 負でない 10 進の小数（小数点以下 6 桁まで）。為替・安全係数に使う。浮動小数点数にしない（ADR 0034）。
   */
  balance_to_budget_rate: string;
  /**
   * 共有の組織の残高の観測（shared: true）を、観測の時刻からこの時間より後は古いものとして扱い、Claude の処理を保留する長さ（ミリ秒）。共有の組織では他の用途が残高を減らすので、新しい観測が届くまで残高を信じ続けない。専用の組織の観測（shared: false）には使わない。
   */
  shared_observation_max_age_ms: number;
}
/**
 * 予算の利用状況（GET /v1/budget/usage、ADR 0034）。months は今月と、未精算・usage 不明・M 超過の確認待ちが残る前の月。time_zone は今月の予算月の境目に使っているタイムゾーン。overage_approvals は承認待ちの超過枠の承認。pending_reservations は本人の操作を待つ予約（usage 不明で手での精算を待つものと、M 超過の確認を待つもの）で、手での精算・M 超過の確認の要求に使う reservation_id・予約の版・個別の R と M・実費・月・枠を持つ。表示はキャンバス UI で作る。
 */
export interface BudgetUsageSummary {
  currency: string;
  time_zone: TimeZone;
  current_month: YearMonth;
  generated_at: UtcTime;
  /**
   * @minItems 1
   */
  months: [BudgetMonthUsage, ...BudgetMonthUsage[]];
  overage_approvals: BudgetOverageApproval[];
  pending_reservations: BudgetReservation[];
}
/**
 * 予算月ごとの利用状況。
 */
export interface BudgetMonthUsage {
  budget_month: YearMonth;
  /**
   * @minItems 1
   */
  pools: [BudgetPoolUsage, ...BudgetPoolUsage[]];
}
/**
 * 月と枠ごとの利用状況。settled は精算済みの実費（クレジット適用前の通常料金）、unsettled_reserved と unsettled_max_liability は reserved と usage_unknown の R と M の合計。子孫の枠の分を含む（ADR 0006 の数え方）。usage_unknown_count は手で精算するまで保持している件数。
 */
export interface BudgetPoolUsage {
  pool_id: BudgetPoolId;
  parent_pool_id: BudgetPoolId | null;
  limit: Money;
  settled: Money;
  unsettled_reserved: Money;
  unsettled_max_liability: Money;
  usage_unknown_count: number;
  overrun_review_count: number;
  hold_reasons: BudgetHoldReason[];
}
/**
 * 超過枠の個別の承認（設計 05 F02、01 承認画面、本人の判断 2026-10-23、ADR 0034）。1 つの request_id（予算の要求）と M に固定し、承認は main の OS の確認ダイアログで 1 回だけ行う。overage_remaining は承認を求めた時点の超過枠の残り（画面に M と並べて見せる値）。consumed はその承認で予約を受け付けた後。期限を過ぎた承認・別の M の予約には使わない。自発的な解析・自動実行には作らない。
 */
export interface BudgetOverageApproval {
  approval_id: Id;
  request_id: Id;
  pool_id: BudgetPoolId;
  budget_month: YearMonth;
  max_liability: Money;
  overage_remaining: Money;
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'consumed';
  requested_at: UtcTime;
  expires_at: UtcTime;
  decided_at: UtcTime | null;
}
/**
 * 超過枠の承認・拒否（POST /v1/budget/overage-approvals/{approval_id}/decision、ADR 0034）。request_id はこの命令の ID で、budget_request_id は承認する予算の要求（BudgetOverageApproval.request_id）。budget_request_id と M が承認待ちの記録と一致しなければ拒否する。同じ命令の再送は同じ結果を返し、二度押しで承認を 2 件にしない。
 */
export interface BudgetOverageDecision {
  request_id: Id;
  command_scope_id: Id;
  budget_request_id: Id;
  max_liability: Money;
  decision: 'approve' | 'reject';
}
/**
 * M 超過の確認（POST /v1/budget/reservations/{reservation_id}/overrun-review、設計 05 F02、ADR 0006・0034）。本人が見た実費と M を送り、記録と一致して実費が M を超えるときだけ overrun_reviewed にする。確認しても実費は変えず、他の枠へ振り替えない。
 */
export interface BudgetOverrunReview {
  request_id: Id;
  command_scope_id: Id;
  expected_reservation_revision: ReservationRevision;
  actual_gross: Money;
  max_liability: Money;
}
/**
 * 不明な費用の手での精算（POST /v1/budget/reservations/{reservation_id}/manual-settlement、本人の判断 2026-10-23、ADR 0034）。usage_unknown の予約だけに、元の月・元の枠のまま一度だけ適用する。推測の値を実費として記録しない。請求の照合（B15）で結び付けた実額を入れる。
 */
export interface BudgetManualSettlement {
  request_id: Id;
  command_scope_id: Id;
  expected_reservation_revision: ReservationRevision;
  /**
   * 手で入力した照合 ID。manual: で始め、provider の照合 ID と区別する。英数字と . _ - だけで、メールアドレス・氏名・自由文を入れない。
   */
  manual_reconciliation_id: string;
  actual_gross: Money;
  credit_applied: Money;
  additional_spend: Money;
  credit_cycle_id: CreditCycleId | null;
}
/**
 * メール 1 通の抽出でモデルが返す生の出力（設計 11 §3・§5B）。未読・切り詰め・位置・依頼 ID を持たない。依頼 0 件だけで取消・完了の解析を省かない。
 */
export interface ExtractionWire {
  language: 'ja' | 'en' | 'other';
  /**
   * Items: 依頼の候補。
   */
  requests: {
    kind: 'reply_required' | 'action_required' | 'fyi';
    summary: string;
    /**
     * モデルが返す期限。年が書かれていない日付は relative_unresolved とし、日時は null にする。
     */
    deadline: {
      resolution:
        'exact_datetime' | 'date_only' | 'relative_unresolved' | 'none';
      local_datetime: LocalDateTime | null;
      local_date: LocalDate | null;
      original_text: string | null;
      unresolved_reason:
        | (
            | 'missing_year'
            | 'missing_date'
            | 'relative'
            | 'conflict'
            | 'missing_zone'
          )
        | null;
    };
    evidence: SourceQuote[];
    in_quoted_text: boolean;
    confidence: 'low' | 'medium' | 'high';
  }[];
  /**
   * Items: 既存の依頼への変更の候補。request_entity_id をモデルに作らせない。
   */
  changes: {
    relation: 'new' | 'correction' | 'cancel' | 'complete' | 'uncertain';
    target_evidence: SourceQuote[];
    change_evidence: SourceQuote[];
    new_deadline: {
      resolution:
        'exact_datetime' | 'date_only' | 'relative_unresolved' | 'none';
      local_datetime: LocalDateTime | null;
      local_date: LocalDate | null;
      original_text: string | null;
      unresolved_reason:
        | (
            | 'missing_year'
            | 'missing_date'
            | 'relative'
            | 'conflict'
            | 'missing_zone'
          )
        | null;
    } | null;
  }[];
}
/**
 * モデルが返す根拠の引用（設計 11 §3）。位置はモデルに返させず、コードが該当版の抽出テキストで検索して付ける。
 */
export interface SourceQuote {
  part: 'subject' | 'body' | 'attachment';
  source_id: string;
  source_revision: SourceRevision;
  quote: string;
}
/**
 * Core が検証した抽出結果 v2（設計 11 §3 D15・§5B、ADR 0007）。同じ source_revision・profile・prompt・schema の結果は再利用できる。v1 の例を現行契約にしない。
 */
export interface ExtractionResult {
  schema: 'buddy.extraction.v2';
  source_account_id: Id;
  thread_id: string;
  message_id: string;
  source_revision: SourceRevision;
  profile_id: Id;
  prompt_hash: Hash;
  schema_hash: Hash;
  requests: ExtractedRequest[];
  changes: RequestChange[];
  completeness: SourceCompleteness;
}
/**
 * Core が検証した依頼。宛先と自動配信の判定はヘッダーからコードが決め、モデルに判定させない（設計 11 §3）。request_entity_id は 5A 節の規則で Core が解決し、一意に対応しなければ null。
 */
export interface ExtractedRequest {
  request_index: number;
  kind: 'reply_required' | 'action_required' | 'fyi';
  summary: string;
  deadline: Deadline;
  fields: FieldEvidence[];
  in_quoted_text: boolean;
  confidence_observed: 'low' | 'medium' | 'high';
  addressed_to_me: boolean;
  from_automated_sender: boolean;
  request_entity_id: Id | null;
  request_revision: RequestEntityRevision | null;
}
/**
 * 抽出の項目ごとの根拠（設計 03 データ表、11 §3 D15、ADR 0007）。入力引数の根拠 InputFieldEvidence とは別の型。モデルの自己申告 confidence を正答確率や承認権限に変換しない。
 */
export interface FieldEvidence {
  field: 'summary' | 'kind' | 'target' | 'deadline' | 'change';
  status: 'explicit' | 'derived' | 'missing' | 'conflicting' | 'unread';
  refs: SourceRef[];
  rule_id: string | null;
}
/**
 * Core が一意に照合できた根拠の位置。Unicode コードポイント単位で end は含まない（設計 11 §3、QA11）。位置を一意に決められない引用は照合未確定とし、ここには入れない。
 */
export interface SourceRef {
  source_id: string;
  source_revision: SourceRevision;
  quote: string;
  start: number;
  end: number;
}
/**
 * 既存の依頼への変更（設計 11 §5B F05）。取消・完了は期限なしでも表現できる。対象は根拠と一意性で Core が解決し、類似度だけで結び付けない。
 */
export interface RequestChange {
  relation: 'new' | 'correction' | 'cancel' | 'complete' | 'uncertain';
  target_request_entity_id: Id | null;
  resolution: 'resolved' | 'ambiguous' | 'unresolved';
  fields: FieldEvidence[];
  new_deadline: Deadline | null;
}
/**
 * 入力の完全性。モデルではなく入力を組み立てるコードが確定し、モデルに変更させない（設計 11 §3 D15）。
 */
export interface SourceCompleteness {
  /**
   * Items: 入力に使った根拠の版。
   */
  source_revisions: {
    source_id: string;
    source_revision: SourceRevision;
  }[];
  unread_source_ids: string[];
  truncated_source_ids: string[];
}
/**
 * 抽出した依頼の固定 ID と版（設計 11 §5A）。期限の変更は同じ ID で版を上げる。本人が取消を選んだ時点で再作成を抑止し、補償操作の結果不明中も再解析から作り直さない。
 */
export interface RequestEntity {
  request_entity_id: Id;
  request_revision: RequestEntityRevision;
  source_account_id: Id;
  thread_id: string;
  origin_message_id: string;
  anchor: SourceRef;
  state: 'active' | 'cancelled' | 'completed';
  recreation_suppressed: boolean;
  /**
   * Items: 自動作成した操作。同じ依頼・操作種別・対象につき一度だけ。
   */
  created_operations: {
    operation_kind:
      'create_task' | 'create_event' | 'label_mail' | 'draft_reply';
    operation_id: Id;
    account_id: Id;
    calendar_id: string | null;
  }[];
}
/**
 * 関連集合（同じ provider・アカウント・thread）の解析状態（設計 11 §5B F05）。列挙と必要な解析と関係の解決が揃うまで ready にしない。
 */
export interface RelatedAnalysis {
  group_id: Id;
  analysis_revision: AnalysisRevision;
  source_set_hash: Hash;
  published_generation: PublishedGeneration;
  plan_complete: boolean;
  status: 'ready' | 'pending' | 'blocked';
  /**
   * Items: 関連集合の必要ソース。除外は規則 ID 付きのときだけ。
   */
  sources: {
    source_id: string;
    source_revision: SourceRevision;
    state: 'analyzed' | 'pending' | 'unread' | 'failed' | 'excluded';
    rule_id: string | null;
  }[];
  unresolved_change_count: number;
}
/**
 * 気づきの候補（設計 11 §4・§5B）。メールの候補は対応済みかを断定しない。本文は持たず、抄録は暗号化した別の保存に置く。
 */
export interface CandidateSnapshot {
  candidate_id: Id;
  kind: 'schedule_overlap' | 'mail_deadline' | 'mail_reply' | 'research_done';
  state: 'new' | 'seen' | 'acted' | 'dismissed' | 'snoozed' | 'resolved';
  request_entity_id: Id | null;
  request_revision: RequestEntityRevision | null;
  source_revision: SourceRevision | null;
  notification_key: Hash;
  title: string;
  deadline: Deadline;
  initial_import: boolean;
  unread_partial: boolean;
  related_analysis: {
    group_id: Id;
    analysis_revision: AnalysisRevision;
    source_set_hash: Hash;
    published_generation: PublishedGeneration;
  } | null;
  operation_ids: Id[];
}
/**
 * 気づきの一覧（設計 11 §4、ADR 0073・0132）。表示順は domain が決める。見出しそのものは含めず、見出しを分けるのに要る本人のタイムゾーンと並べた時刻を返す。本文・添付の内容は含めない。
 */
export interface CandidateListResponse {
  candidates: CandidateSnapshot[];
  counts: CandidateStateCounts;
  next_cursor: EventCursor | null;
  /**
   * IANA タイムゾーン名。実在の確認は意味検査で行う（設計 07 §1）。
   */
  zone: string;
  /**
   * UTC の RFC 3339 表現。区切りは大文字の T と Z だけ。JavaScript の Date で扱えないうるう秒は拒否する。元の地域時間と終日は別に扱う。
   */
  as_of: string;
}
/**
 * 気づきの状態ごとの件数（設計 11 §4、ADR 0073）。一覧の見出しと端末のバッジに使う。
 */
export interface CandidateStateCounts {
  new: number;
  seen: number;
  acted: number;
  dismissed: number;
  snoozed: number;
  resolved: number;
}
/**
 * 気づきの OS 通知の入・切（ADR 0073・0196）。中枢が正本で、本人の画面操作だけが変える。すべての端末で同じ値を使う。通知を出すかの判定は中枢のコード（candidateAlertDecision）が持ち、端末は出す時点の前面・ロックだけを見る。
 */
export interface CandidateAlertSettings {
  schema: 'buddy.candidate-alert-settings.v1';
  /**
   * 新しい気づきの OS 通知と、トレイ（macOS はメニューバー）の new の件数を出すか。既定は off（ADR 0073）。
   */
  os_notification: 'on' | 'off';
  candidate_alert_settings_revision: CandidateAlertSettingsRevision;
}
/**
 * 気づきの OS 通知の入・切の変更（POST /v1/candidates/alert-settings、ADR 0196）。本人の画面操作だけが送る。同じ値でも版は進む。版が今と違えば、入にするときも切にするときも 409（同じ要求の再送も 409）。
 */
export interface CandidateAlertSettingsChangeRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_candidate_alert_settings_revision: CandidateAlertSettingsRevision;
  os_notification: 'on' | 'off';
}
/**
 * 気づきが増えた・状態が変わったことの知らせ（ADR 0196）。中枢は OS 通知の設定が入のときだけ、開いている購読へ流す。題・期限・種類・候補 ID・通知の識別子を入れない。端末は受けたら気づきの一覧を読み直してトレイの new の件数を合わせ、alert_count が 1 以上で、ロック解除済みで、アプリが前面でないときだけ、音なしの OS 通知「新しい気づきが N 件あります」を出す。知らせの値を状態の正本にしない。
 */
export interface CandidateNotice {
  schema: 'buddy.candidate-notice.v1';
  notice_id: Id;
  occurred_at: UtcTime;
  /**
   * この知らせで OS 通知を出す新しい気づきの数。中枢が candidateAlertDecision で出すと決め、送出意図を保存できたものだけを数える。0 なら OS 通知を出さない（件数が変わっただけ）。
   */
  alert_count: number;
}
/**
 * 自動実行の安全停止の状態が変わった（止まった・再開した）ことの知らせ（U315、ADR 0198）。Core が安全停止の版の変化を見つけたときに、開いている購読へ流す。停止の理由・状態・版・操作の ID・本文を入れない。端末は受けたら GET /v1/auto-actions で安全停止の状態を読み直して状態欄に出す（知らせを状態の正本にしない）。ロック中・記録しない会話の間も送るが、端末はロック中は読まず、解除したときに読む。
 */
export interface SafetyNotice {
  schema: 'buddy.safety-notice.v1';
  notice_id: Id;
  occurred_at: UtcTime;
}
/**
 * 気づきの根拠（設計 11 §4、ADR 0073）。許可範囲から取り直した根拠の版と引用だけを返し、本文を無期限に複製しない。
 */
export interface CandidateEvidence {
  candidate_id: Id;
  request_entity_id: Id | null;
  request_revision: RequestEntityRevision | null;
  /**
   * 許可範囲から取り直した元情報で、Core が一意に照合できた根拠の位置と引用（ADR 0201）。予定の重複は重なる予定ごとの題（題の無い予定は入れない）、メールは候補を作ったときに控えた位置の引用（取り直した本文で照合できなければ入れない）。照合できたものが無ければ空で、推測で埋めない。引用は応答に載せるだけで、中枢も端末も保存しない。
   *
   * @maxItems 8
   */
  sources:
    | []
    | [SourceRef]
    | [SourceRef, SourceRef]
    | [SourceRef, SourceRef, SourceRef]
    | [SourceRef, SourceRef, SourceRef, SourceRef]
    | [SourceRef, SourceRef, SourceRef, SourceRef, SourceRef]
    | [SourceRef, SourceRef, SourceRef, SourceRef, SourceRef, SourceRef]
    | [
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
      ]
    | [
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
        SourceRef,
      ];
  unread: boolean;
  /**
   * 表示用の抄録（200 文字以内）。本文全体ではない。
   */
  excerpt: string | null;
}
/**
 * 気づきの状態の変更（設計 11 §4、ADR 0073・0130）。本人の画面操作だけが送る。時計・根拠の観測による遷移（snooze_elapsed・deadline_passed・source_out_of_scope・overlap_resolved）は受け付けない。expected_state が今の状態と違えば 409。
 */
export interface CandidateStateCommand {
  request_id: Id;
  command_scope_id: Id;
  event: 'open' | 'act' | 'dismiss' | 'snooze' | 'resolve';
  expected_state:
    'new' | 'seen' | 'acted' | 'dismissed' | 'snoozed' | 'resolved';
  /**
   * snooze のときだけ再通知の時刻（いまより後の UTC）。ほかの操作では null。
   */
  snooze_until: UtcTime | null;
}
/**
 * 家計簿の月ごとの合計（GET /v1/household/months、ADR 0161）。今月は Core が本人のタイムゾーンで決め、端末の時計で代用しない。月は今月から 1 か月ずつさかのぼる（意味検査）。
 */
export interface HouseholdOverview {
  /**
   * IANA タイムゾーン名。実在の確認は意味検査で行う（設計 07 §1）。
   */
  time_zone: string;
  current_month: YearMonth;
  generated_at: UtcTime;
  /**
   * 今月から 11 か月前までの 12 か月。新しい月から並べ、記録のない月も 0 で入れる。
   *
   * @minItems 12
   * @maxItems 12
   */
  months: [
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
    HouseholdMonthTotals,
  ];
  /**
   * 一度に読む件数の上限で古い記録を切ったか。切ったときは古い月の合計が一部だけ。
   */
  truncated: boolean;
  settings: HouseholdSettings;
  recurring: HouseholdRecurringSummary;
  budget: HouseholdBudget;
  receipt_reading: HouseholdReceiptReadingState;
}
/**
 * 月ごとの合計（一覧用）。差額は収入 − 支出（意味検査）。
 */
export interface HouseholdMonthTotals {
  month: YearMonth;
  expense_yen: number;
  income_yen: number;
  balance_yen: number;
  transfer_yen: number;
  entry_count: number;
  unreadable: number;
}
/**
 * 本人の家計簿の設定（ADR 0163）。
 */
export interface HouseholdSettings {
  /**
   * カードの利用通知メールの取り込み。on は Gmail の接続があれば本人の操作なしに取り込む（U326）、off は本人が止めている。
   */
  mail_intake: 'on' | 'off';
  settings_revision: HouseholdSettingsRevision;
}
/**
 * 定期の支出と固定費の目安（ADR 0165）。月ごとの合計と同じ 12 か月の記録から、中枢が毎回計算する（保存しない）。毎月決まって払っている支出（3 か月以上・最後が今月か先月・月 2 回以下・金額の幅が 2 倍以内）だけ。
 */
export interface HouseholdRecurringSummary {
  /**
   * 目安の大きい順。
   */
  items: HouseholdRecurringItem[];
  /**
   * 固定費の目安（目安の合計）。
   */
  monthly_total_yen: number;
}
/**
 * 定期の支出 1 件（ADR 0165）。
 */
export interface HouseholdRecurringItem {
  /**
   * 最後に現れた記録の店名。
   */
  merchant: string;
  category: HouseholdCategoryId;
  /**
   * 月の金額の目安（現れた月ごとの合計の中央値）。
   */
  typical_yen: number;
  months_seen: number;
  last_on: string;
}
/**
 * 分類ごとの月の予算（ADR 0166）。金額は中枢の DB で暗号文にしている。分類は重ならず、合計は予算の和（意味検査）。
 */
export interface HouseholdBudget {
  budget_revision: HouseholdBudgetRevision;
  /**
   * 予算のある分類（分類の表示の順）。予算のない分類は入れない。
   *
   * @maxItems 18
   */
  items:
    | []
    | [HouseholdBudgetItem]
    | [HouseholdBudgetItem, HouseholdBudgetItem]
    | [HouseholdBudgetItem, HouseholdBudgetItem, HouseholdBudgetItem]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ];
  /**
   * 予算の合計。
   */
  total_budget_yen: number;
}
/**
 * 分類の月の予算（ADR 0166）。
 */
export interface HouseholdBudgetItem {
  /**
   * 支出の分類だけ（収入・振替には予算を置かない）。
   */
  category:
    | 'food'
    | 'cash_card'
    | 'transport'
    | 'hobby'
    | 'daily_goods'
    | 'clothing_beauty'
    | 'special'
    | 'social'
    | 'housing'
    | 'utilities'
    | 'car'
    | 'insurance'
    | 'tax_social'
    | 'education'
    | 'communication'
    | 'health_medical'
    | 'other'
    | 'uncategorized';
  budget_yen: number;
}
/**
 * 家計簿の 1 か月（GET /v1/household/months/{month}、ADR 0161）。記録はすべてその月の日付で、集計は返した記録から作る（意味検査）。請求予定（bills、ADR 0176）は記録とは別で、集計に入れない。
 */
export interface HouseholdMonth {
  month: YearMonth;
  /**
   * その月の記録。利用した日・時刻の新しい順（同じなら作った新しい順）。
   */
  entries: HouseholdEntry[];
  summary: HouseholdMonthSummary;
  /**
   * 復号できなかった記録の数。集計に入れていない（0 円として扱わない）。
   */
  unreadable: number;
  /**
   * 一度に読む件数の上限で記録を切ったか。切ったときの集計はその月の一部だけ。
   */
  truncated: boolean;
  bills: HouseholdMonthBills;
}
/**
 * 家計の記録 1 件（ADR 0158・0161）。Core が暗号文を開いて返す。分類の向きは記録の向きと同じ（意味検査）。
 */
export interface HouseholdEntry {
  entry_id: Id;
  content_revision: HouseholdRevision;
  /**
   * 出所の種類（利用通知メール・書き出しの取り込み・手入力）。出所の識別子（メールの ID など）は返さない。
   */
  source_kind: 'mail_notice' | 'csv_import' | 'manual';
  direction: HouseholdDirection;
  /**
   * 円の正の整数。支出・収入は向きで分ける。
   */
  amount_yen: number;
  /**
   * 利用した日（本人の地域の日付）。暦に実在する日かは意味検査で確かめる。
   */
  occurred_on: string;
  /**
   * 利用した時刻（HH:MM）。わからなければ null。
   */
  occurred_time: string | null;
  category: HouseholdCategoryId;
  /**
   * 店名・相手の名前。わからなければ null。
   */
  merchant: string | null;
  memo: string | null;
  /**
   * 支払い手段の表示名。カード番号・口座番号は入らない（ADR 0158）。
   */
  payment: string | null;
  created_at: UtcTime;
  updated_at: UtcTime;
}
/**
 * 1 か月の集計（domain の summarizeHouseholdMonth、ADR 0158）。差額は収入 − 支出、分類ごとの合計の和は支出の合計（意味検査）。
 */
export interface HouseholdMonthSummary {
  expense_yen: number;
  income_yen: number;
  /**
   * 収入 − 支出（負にもなる）。
   */
  balance_yen: number;
  entry_count: number;
  /**
   * 支出の分類ごとの合計。多い順、同じなら分類の表示の順。0 円の分類は入れない。
   */
  expense_by_category: HouseholdCategoryTotal[];
  /**
   * 振替の合計（支出・収入には入れない。U321）。
   */
  transfer_yen: number;
}
/**
 * 支出の分類ごとの合計。
 */
export interface HouseholdCategoryTotal {
  category: HouseholdCategoryId;
  total_yen: number;
  count: number;
}
/**
 * 1 か月の請求予定（ADR 0176）。請求の金額は利用の記録（支払い済み）を後からまとめて知らせるものなので、家計の記録・月の集計・予算・定期の支出に入れない（二重に数えない）。合計は並べた請求予定の和で、どれも引き落とし日がその月、請求予定の ID は重ならない（意味検査）。本人が消した請求予定は並べず、合計にも入れない（ADR 0179）。
 */
export interface HouseholdMonthBills {
  /**
   * 引き落とし日がその月の請求予定。引き落とし日の早い順（同じなら会社の表示名の順、金額の小さい順）。
   *
   * @maxItems 100
   */
  items: HouseholdBill[];
  /**
   * 請求予定の合計。支出の合計・予算・定期の支出には入れない。
   */
  total_yen: number;
  /**
   * 復号できなかった請求予定の数（並べず、合計に入れていない）。
   */
  unreadable: number;
  /**
   * 一度に読む上限（100 件）で請求予定を切ったか。
   */
  truncated: boolean;
}
/**
 * 請求予定 1 件（ADR 0176）。カード会社の請求のお知らせから読んだ、引き落としの予定。出所の識別子（メールの ID など）は返さない。本人が消した請求予定は返さない（ADR 0179）。
 */
export interface HouseholdBill {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  bill_id: string;
  /**
   * 家計の記録の内容版（ADR 0003 の共通の 10 進の形。保存する値は 1 から始まり、分類を変えるたびに 1 進む。ADR 0158）。変更・削除の照合に使う。
   */
  content_revision: string;
  /**
   * 請求したカード会社の表示名（送信元の一覧の名前）。
   */
  issuer: string;
  /**
   * 請求の金額（円の正の整数）。
   */
  amount_yen: number;
  /**
   * 引き落とし日（本人の地域の日付）。暦に実在する日かは意味検査で確かめる。
   */
  due_on: string;
}
/**
 * 家計の記録の分類の変更（POST /v1/household/entries/{entry_id}/category、ADR 0161）。本人の画面操作だけが送る。内容版が今と違えば 409。向きの違う分類は 422。店名があれば本人の規則として覚え、次から同じ店の未分類の利用に当てる（ADR 0158）。
 */
export interface HouseholdCategoryChangeRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_content_revision: HouseholdRevision;
  category: HouseholdCategoryId;
}
/**
 * 分類の変更の結果。画面は月を読み直して集計を出し直す。
 */
export interface HouseholdCategoryChangeResult {
  entry_id: Id;
  content_revision: HouseholdRevision;
  /**
   * 店名の規則として覚えたか（店名がない・取り込みの規則より本人の規則が先にあるなどで覚えないときは false）。
   */
  rule_learned: boolean;
}
/**
 * 家計の記録の削除（POST /v1/household/entries/{entry_id}/delete、ADR 0161）。本人の画面操作だけが送る。内容版が今と違う・削除済みなら 409。削除した出所からは作り直さない（ADR 0158）。
 */
export interface HouseholdEntryDeleteRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_content_revision: HouseholdRevision;
}
/**
 * 削除の結果。
 */
export interface HouseholdEntryDeleteResult {
  entry_id: Id;
  state: 'deleted';
}
/**
 * 請求予定を消す（POST /v1/household/bills/{bill_id}/delete、ADR 0179）。本人の画面操作だけが送る（チャット・音声からは受けない）。内容版が今と違う・消した後なら 409、ない請求予定は 422。行は残して月と中身を消し、同じメールからは作り直さない。直す操作はない。
 */
export interface HouseholdBillDeleteRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_content_revision: HouseholdRevision;
}
/**
 * 請求予定を消した結果（ADR 0179）。
 */
export interface HouseholdBillDeleteResult {
  bill_id: Id;
  state: 'deleted';
}
/**
 * 本人の家計簿の設定の変更（POST /v1/household/settings、ADR 0163）。本人の画面操作だけが送る。版が今と違えば 409。止めていた取り込みを再開すると、止めていた間に届いたメールは読まない（U334）。
 */
export interface HouseholdSettingsChangeRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_settings_revision: HouseholdSettingsRevision;
  mail_intake: 'on' | 'off';
}
/**
 * 外部の家計簿サービスの書き出しの取り込み（POST /v1/household/imports、ADR 0164）。本人の画面操作だけが送る。一度に 100 行まで。同じ行は二度記録しない（取り込み直しても増えない）。
 */
export interface HouseholdImportRequest {
  request_id: Id;
  command_scope_id: Id;
  /**
   * 書き出しの元（今はマネーフォワード ME だけ）。
   */
  origin: 'moneyforward';
  /**
   * @minItems 1
   * @maxItems 100
   */
  rows: [HouseholdImportRow, ...HouseholdImportRow[]];
}
/**
 * 書き出しから読んだ 1 行（ADR 0164）。端末の main が domain の規則で読んだ値で、中枢は家計の記録の検査をし直す。
 */
export interface HouseholdImportRow {
  /**
   * 書き出しの行の ID（同じ行を二度取り込まない鍵の材料。ADR 0158）。
   */
  row_id: string;
  direction: HouseholdDirection;
  amount_yen: number;
  occurred_on: string;
  category: HouseholdCategoryId;
  merchant: string | null;
  memo: string | null;
  payment: string | null;
}
/**
 * 取り込みの結果（ADR 0164）。
 */
export interface HouseholdImportResult {
  /**
   * 新しく記録した行の数。
   */
  created: number;
  /**
   * 取り込み済み（または消した）行の数。作り直さない。
   */
  duplicate: number;
  /**
   * 同じ日・同じ金額の利用通知の記録があったので取り込まなかった支出の行の数（U335）。
   */
  matched: number;
  /**
   * 家計の記録の検査に合わなかった行の数。
   */
  rejected: number;
  /**
   * 店名の分類の規則として覚えた数（本人の規則は上書きしない）。
   */
  rules_learned: number;
}
/**
 * 分類ごとの予算の変更（POST /v1/household/budget、ADR 0166）。予算の一覧を丸ごと差し替える（空なら予算なし）。本人の画面操作だけが送る。版が今と違えば 409。同じ分類が二つあれば 422。
 */
export interface HouseholdBudgetChangeRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_budget_revision: HouseholdBudgetRevision;
  /**
   * @maxItems 18
   */
  items:
    | []
    | [HouseholdBudgetItem]
    | [HouseholdBudgetItem, HouseholdBudgetItem]
    | [HouseholdBudgetItem, HouseholdBudgetItem, HouseholdBudgetItem]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ]
    | [
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
        HouseholdBudgetItem,
      ];
}
/**
 * 家計の記録の手入力（POST /v1/household/entries、ADR 0167）。本人の画面操作だけが送る。出所の鍵は request_id から作るので、同じ要求の再送は二つ目を作らず、記録済みの記録を返す。
 */
export interface HouseholdEntryCreateRequest {
  request_id: Id;
  command_scope_id: Id;
  entry: HouseholdManualEntry;
}
/**
 * 本人が手で入れる家計の記録 1 件の中身（ADR 0167）。中枢は家計の記録の検査（向きと分類・長さ・長い数字の並び）をし直す。
 */
export interface HouseholdManualEntry {
  direction: HouseholdDirection;
  amount_yen: number;
  occurred_on: string;
  occurred_time: string | null;
  category: HouseholdCategoryId;
  merchant: string | null;
  memo: string | null;
  payment: string | null;
}
/**
 * 家計の記録の中身の変更（POST /v1/household/entries/{entry_id}/content、ADR 0169）。本人の画面操作だけが送る。金額・日付・時刻・店名・メモ・支払い手段・分類を直せるが、向きは変えられない（向きが今と違えば 422）。内容版が今と違う・削除済みは 409。店名があり分類が未分類でなければ、本人の規則として覚える。
 */
export interface HouseholdEntryContentChangeRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_content_revision: HouseholdRevision;
  entry: HouseholdManualEntry;
}
/**
 * レシートの写真の読み取りの入・切（POST /v1/household/receipt-setting、ADR 0177・0179）。本人の画面操作だけが送る。望む値をそのまま送り、家計簿の設定として保存する（同じ値でも版は進む）。設定の版が今と違えば 409（同じ要求の再送も 409）。読み取りの口がないときに on を求めると 503。切にすると、送っている途中の読み取りを止める（送る前なら送らない）。
 */
export interface HouseholdReceiptSettingRequest {
  request_id: Id;
  command_scope_id: Id;
  /**
   * 本人の家計簿の設定の版（ADR 0003 の共通の 10 進の形）。まだ変えていなければ 0、変えるたびに 1 進む（ADR 0163）。利用通知の取り込みの入・切とレシートの写真の読み取りの入・切で共通の版（ADR 0179）。
   */
  expected_settings_revision: string;
  receipt_reading: 'on' | 'off';
}
/**
 * レシートの写真の読み取りの今の設定（ADR 0177・0179）。
 */
export interface HouseholdReceiptSetting {
  receipt_reading: HouseholdReceiptReadingState;
  /**
   * 本人の家計簿の設定の版（ADR 0003 の共通の 10 進の形）。まだ変えていなければ 0、変えるたびに 1 進む（ADR 0163）。利用通知の取り込みの入・切とレシートの写真の読み取りの入・切で共通の版（ADR 0179）。
   */
  settings_revision: string;
}
/**
 * レシートの写真 1 枚の読み取り（POST /v1/household/receipt-readings、ADR 0177）。本人の画面操作だけが送る。設定が off なら 403 external_send_consent_required で送らない。同じ request_id は二度送らない（409）。中枢は画像も読み取りの結果も保存せず、送った後に捨てる。結果は記録ではなく、手入力の欄に入れる候補だけ。
 */
export interface HouseholdReceiptImageRequest {
  request_id: Id;
  command_scope_id: Id;
  image: {
    media_type: 'image/jpeg';
    /**
     * 端末の main が縮めて JPEG にし直した画像（180 KiB まで）の base64。中枢は形式・バイト数・長い辺（1600）を確かめ直す。
     */
    data_base64: string;
  };
}
/**
 * レシートの写真から読んだ、手入力の欄に入れる値の候補（ADR 0177）。記録ではない。向きは支出、分類は未分類で、本人が欄で確かめて「足す」を押したときだけ記録になる。品目は合計との突き合わせにだけ使い、ここに入れない。
 */
export interface HouseholdReceiptCandidate {
  amount_yen: number;
  /**
   * 読めない・今日より後なら null（本人が入れる）。
   */
  occurred_on: string | null;
  occurred_time: string | null;
  merchant: string | null;
  payment: string | null;
}
/**
 * レシートの写真の読み取りの結果の表示用の値（ADR 0177）。候補は画面のメモリーにだけ置き、main は持たない。画像とファイルのパスは含めない。
 */
export interface DesktopHouseholdReceiptView {
  /**
   * candidate は候補を読めた、not_candidate は読めたが候補にしなかった、cancelled は本人がファイルを選ばなかった・選ぶ間にロック・切断した（何も送っていない）、image_rejected は画像の検査に合わず送らなかった、setting_off は中枢の設定が切で送らなかった、budget_held は予算を予約できず送らなかった、not_sent は中枢が送出意図の前に止めた（予算の拒否・保存期限の掃除の途中・今日が決まらない・送出意図の前の中断。外部へ送っていない・費用はかかっていない）。送ったかどうか分からないときはこの値を返さず、IPC の拒否（outcome_unknown）にする。
   */
  outcome:
    | 'candidate'
    | 'not_candidate'
    | 'cancelled'
    | 'image_rejected'
    | 'setting_off'
    | 'budget_held'
    | 'not_sent';
  candidate: HouseholdReceiptCandidate | null;
  reasons: (HouseholdReceiptReason | HouseholdReceiptImageProblem)[];
}
/**
 * 気づきの根拠の再取得の要求（設計 11 §4、ADR 0073・0130）。許可範囲から取り直すので接続範囲を本文で示す（postCanvasContent と同じ）。
 */
export interface CandidateEvidenceRequest {
  request_id: Id;
  command_scope_id: Id;
}
/**
 * 公開 Web 検索の 1 回分の要求（B12-01、ADR 0077、設計 05）。検索語は本人の質問から作る一般語だけで、メール全文・API キー・個人の予定を含めない。検索は 1 依頼 3 回まで。
 */
export interface WebSearchRequest {
  schema: 'buddy.web-search.v1';
  query_id: Id;
  query: string;
  language: string;
  country: string;
  max_results: number;
  safesearch: 'strict';
}
/**
 * 公開 Web 検索の結果（B12-01、ADR 0077）。Brave の利用条件 3(b)(i) に合わせて操作中の一時保持だけにし、3(b)(xiii) に合わせてモデルの訓練・評価に使わない。検索結果をデータベース化しない。
 */
export interface WebSearchResponse {
  schema: 'buddy.web-search-result.v1';
  provider: 'brave';
  search_index: number;
  query: string;
  searched_at: UtcTime;
  /**
   * @maxItems 10
   */
  hits:
    | []
    | [WebSearchHit]
    | [WebSearchHit, WebSearchHit]
    | [WebSearchHit, WebSearchHit, WebSearchHit]
    | [WebSearchHit, WebSearchHit, WebSearchHit, WebSearchHit]
    | [WebSearchHit, WebSearchHit, WebSearchHit, WebSearchHit, WebSearchHit]
    | [
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
      ]
    | [
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
      ]
    | [
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
      ]
    | [
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
      ]
    | [
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
        WebSearchHit,
      ];
  retention: 'transient_only';
  model_use: 'grounding_only';
}
/**
 * 検索の 1 件。snippet は検索サービスの要約で、永続保存しない。出典の抜粋は自分で取得した本文から作る（ADR 0077）。
 */
export interface WebSearchHit {
  title: string | null;
  url: string;
  snippet: string | null;
  page_age: UtcTime | null;
}
/**
 * 自分で公開ページを取得する要求（B12-01、ADR 0077、設計 05）。HTTPS の公開ページだけを、1 ページ 2MB・15 秒・リダイレクト 3 回まで取得する。認証 Cookie を付けず、ローカル・プライベート・リンクローカルへの取得を拒否する。
 */
export interface WebFetchRequest {
  schema: 'buddy.web-fetch.v1';
  url: string;
  max_bytes: number;
  timeout_ms: number;
  max_redirects: number;
  /**
   * @minItems 1
   */
  content_types: [
    'text/html' | 'text/plain',
    ...('text/html' | 'text/plain')[],
  ];
  send_cookies: false;
}
/**
 * 公開ページの取得結果（B12-01、ADR 0077）。読めた本文だけを根拠の抜粋・要約に使い、検索サービスの要約だけのものと区別する。
 */
export interface WebFetchResult {
  schema: 'buddy.web-fetch-result.v1';
  requested_url: string;
  final_url: string;
  status: number;
  content_type: string;
  fetched_at: UtcTime;
  bytes: number;
  redirects: number;
  readable: boolean;
  /**
   * 本文。実行要素を除いたテキストで、読めない形式（PDF 等）は null。
   */
  text: string | null;
}
/**
 * 公開 Web の出典（B12-01、ADR 0077）。page_read は自分で取得した本文の抜粋・要約だけを持つ。search_summary_only は検索結果の要約を永続保存せず、抜粋・要約を null にする。
 */
export interface WebResearchSource {
  schema: 'buddy.web-source.v1';
  source_id: string;
  /**
   * 出典の URL（その場の表示用）。本人決定 A（2026-11-14、ADR 0126）により検索結果の URL は永続保存しない。保存する出典は WebSourceRecord で、その url は WebUsagePolicy.url_storage が allowed のときだけ非 null にできる（U183・U290）。
   */
  url: string | null;
  title: string | null;
  fetched_at: UtcTime | null;
  basis: 'page_read' | 'search_summary_only';
  excerpt: string | null;
  summary: string | null;
}
/**
 * 1 依頼あたりの公開 Web 調査の上限（設計 05 の初期値、ADR 0077）。品質の保証ではなく、処理と費用の上限。予算不足では範囲を減らすか保留する。
 */
export interface WebResearchLimits {
  schema: 'buddy.web-research-limits.v1';
  max_searches: 3;
  max_pages: 5;
  max_bytes_per_page: 2000000;
  timeout_ms: 15000;
  max_redirects: 3;
}
/**
 * 公開 Web 調査の利用条件（B12-01、ADR 0077）。検索結果は操作中の一時保持だけにし、モデルの訓練・評価に使わない。URL は永続保存しない（本人決定 A、2026-11-14、ADR 0126）ので url_storage は disallowed とし、allowed にしない。決定前の undecided も disallowed と同じく URL を持てない扱い。
 */
export interface WebUsagePolicy {
  schema: 'buddy.web-usage.v1';
  provider: 'brave';
  retention: 'transient_only';
  model_use: 'grounding_only';
  url_storage: 'undecided' | 'allowed' | 'disallowed';
}
/**
 * 検索語を検査した記録（B12-02、ADR 0127、設計 05「検索語は本人の質問から必要な一般語を作り、メール全文、API キー、個人の詳細予定を含めません」）。passed のときだけ検索の要求を受け付け、rejected のときは拒否した検索語を保存しない（screened_query は null）。
 */
export interface WebQueryScreening {
  schema: 'buddy.web-query-screening.v1';
  query_id: Id;
  screened_query: string | null;
  /**
   * 検索語の元にした入力。本人の質問だけで、メール・予定・記憶・取得済みページの本文を元にしない。
   *
   * @minItems 1
   * @maxItems 1
   */
  input_sources: ['user_question'];
  rules_version: 1;
  outcome: 'passed' | 'rejected';
  rejected_reasons: WebQueryRejectReason[];
  screened_at: UtcTime;
}
/**
 * 永続保存してよい出典（B12-02、ADR 0126）。自分で取得した本文（page_read）から作った短い抜粋・要約と取得時刻・本文の hash だけを持つ。検索結果のタイトル・スニペット・要約は持たず、page_title は自分で取得したページの title。url は WebUsagePolicy.url_storage が allowed のときだけ非 null にできる（U183・U290）。
 */
export interface WebSourceRecord {
  schema: 'buddy.web-source-record.v1';
  source_id: Id;
  query_id: Id;
  basis: 'page_read';
  fetched_at: UtcTime;
  page_title: string | null;
  excerpt: string | null;
  summary: string | null;
  content_hash: Hash;
  url: string | null;
}
/**
 * 公開 Web 調査の受付・進捗・完了の応答（B12-02、ADR 0125、設計 10 §5「裏のジョブ」）。completed だけが result を持ち、no_results・held・failed・canceled は stop を持つ。transient_links は応答の時点でメモリにあるときだけ付き、保存する形には含めない。
 */
export interface WebResearchStatus {
  schema: 'buddy.web-research-status.v1';
  workflow_id: Id;
  request_revision: RequestRevision;
  state_revision: StateRevision;
  state: WebResearchState;
  accepted_at: UtcTime;
  updated_at: UtcTime;
  finished_at: UtcTime | null;
  result: WebResearchResult | null;
  stop: WebResearchStop | null;
  transient_links: WebTransientLinks | null;
}
/**
 * 完了した調査の結果（B12-02、ADR 0125）。出典は 1 件以上で、すべて自分で取得した本文（page_read）。読めなかったページの数と、上限や予算で範囲を減らしたかを必ず示す。
 */
export interface WebResearchResult {
  summary: string;
  /**
   * @minItems 1
   * @maxItems 5
   */
  sources:
    | [WebSourceRecord]
    | [WebSourceRecord, WebSourceRecord]
    | [WebSourceRecord, WebSourceRecord, WebSourceRecord]
    | [WebSourceRecord, WebSourceRecord, WebSourceRecord, WebSourceRecord]
    | [
        WebSourceRecord,
        WebSourceRecord,
        WebSourceRecord,
        WebSourceRecord,
        WebSourceRecord,
      ];
  unread_count: number;
  scope_reduced: boolean;
}
/**
 * 完了にならなかった状態の種類と理由（B12-02、ADR 0125）。kind は状態と同じ名前で、kind と reason の組み合わせは domain が検査する。
 */
export interface WebResearchStop {
  kind: 'no_results' | 'held' | 'failed' | 'canceled';
  reason: WebResearchStopReason;
}
/**
 * 出典のリンクの一時表示（B12-02、ADR 0126）。中枢のメモリの中だけに置き、データベース・イベントの記録・ファイル・キャッシュに書かない。再起動や表示の後は無くなってよい。
 */
export interface WebTransientLinks {
  retention: 'transient_only';
  /**
   * @maxItems 5
   */
  items:
    | []
    | [WebTransientLink]
    | [WebTransientLink, WebTransientLink]
    | [WebTransientLink, WebTransientLink, WebTransientLink]
    | [WebTransientLink, WebTransientLink, WebTransientLink, WebTransientLink]
    | [
        WebTransientLink,
        WebTransientLink,
        WebTransientLink,
        WebTransientLink,
        WebTransientLink,
      ];
}
/**
 * その場で表示する出典のリンク（B12-02、ADR 0126）。検索結果に由来するので保存しない。
 */
export interface WebTransientLink {
  source_id: Id;
  url: string;
  title: string | null;
}
/**
 * 1 依頼の検索・取得・要約の試行の記録（B12-02 P2、ADR 0128・0129）。上限（3 検索・5 ページ）の数え方と、完了・0 件・保留・失敗の最終状態の根拠になる。検索結果・URL・本文を持たず、件数と種類だけを残す。
 */
export interface WebResearchAttempts {
  schema: 'buddy.web-research-attempts.v1';
  workflow_id: Id;
  request_revision: RequestRevision;
  /**
   * @maxItems 3
   */
  searches:
    | []
    | [WebSearchAttempt]
    | [WebSearchAttempt, WebSearchAttempt]
    | [WebSearchAttempt, WebSearchAttempt, WebSearchAttempt];
  /**
   * @maxItems 8
   */
  search_denials:
    | []
    | [WebSearchDenial]
    | [WebSearchDenial, WebSearchDenial]
    | [WebSearchDenial, WebSearchDenial, WebSearchDenial]
    | [WebSearchDenial, WebSearchDenial, WebSearchDenial, WebSearchDenial]
    | [
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
      ]
    | [
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
      ]
    | [
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
      ]
    | [
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
        WebSearchDenial,
      ];
  /**
   * @maxItems 5
   */
  pages:
    | []
    | [WebPageAttempt]
    | [WebPageAttempt, WebPageAttempt]
    | [WebPageAttempt, WebPageAttempt, WebPageAttempt]
    | [WebPageAttempt, WebPageAttempt, WebPageAttempt, WebPageAttempt]
    | [
        WebPageAttempt,
        WebPageAttempt,
        WebPageAttempt,
        WebPageAttempt,
        WebPageAttempt,
      ];
  page_limit_denials: number;
  summary: WebResearchSummaryOutcome;
}
/**
 * 送った検索 1 回分の記録（B12-02 P2、ADR 0128・0129）。結果（URL・タイトル・スニペット）は持たず、件数だけを残す。hits は 1 件以上、zero_hits は 0 件、failed は原因を持つ。失敗した検索も 1 回に数える。
 */
export interface WebSearchAttempt {
  search_index: number;
  query_id: Id;
  outcome: 'hits' | 'zero_hits' | 'failed';
  hit_count: number;
  failure_cause: WebSearchFailureCause | null;
}
/**
 * 取得を試みたページ 1 件の記録（B12-02 P2、ADR 0128・0129）。URL・タイトルは持たない（検索結果に由来するので保存しない。ADR 0126）。取得の試行はすべて 1 ページに数える。source_id は read のときだけ持ち、永続の出典（WebSourceRecord）と対応する。
 */
export interface WebPageAttempt {
  page_index: number;
  query_id: Id;
  outcome: WebPageOutcome;
  source_id: Id | null;
  http_status: number | null;
  redirects: number;
  bytes: number;
  elapsed_ms: number;
}
/**
 * 同期の 1 回の走査（設計 11 §1・§1A F04、03 データ表）。最初のページ取得から公開または abandoned まで、同じ取得集合で有効な走査は 1 件だけ。開始時の世代・watermark・cursor・担当世代を公開時に照合する。
 */
export interface SyncBatch {
  scan_id: Id;
  scope_id: Id;
  scope_revision: ScopeRevision;
  kind: 'incremental' | 'full';
  status: 'fetching' | 'staged' | 'validated' | 'published' | 'abandoned';
  scan_started_at: UtcTime;
  window_start: UtcTime;
  window_end: UtcTime;
  query_fingerprint: Hash;
  base_generation: PublishedGeneration;
  base_watermark: UtcTime | null;
  base_provider_cursor: string | null;
  executor_generation: ExecutorGeneration;
  page_cursor: string | null;
  diff_count: number | null;
}
/**
 * 取得集合（scope）ごとの同期状態（設計 11 §1・§1A）。watermark は走査の開始時刻で、後退させない。差分ゼロの公開では active_generation を進めない。
 */
export interface SyncScopeState {
  scope_id: Id;
  scope_revision: ScopeRevision;
  active_scan_id: Id | null;
  active_generation: PublishedGeneration;
  committed_watermark: UtcTime | null;
  provider_cursor: string | null;
  executor_generation: ExecutorGeneration;
  last_incremental_completed_at: UtcTime | null;
  last_full_reconciled_at: UtcTime | null;
  pending_incremental: boolean;
  pending_full: boolean;
  analysis_plan_complete_generation: PublishedGeneration | null;
}
/**
 * 接続の同期の状態（設計 11 §1・§1A、ADR 0071）。走査中の batch と、次の走査に使う再試行の初期値を返す。トークンと取得した本文は返さない。
 */
export interface SyncStateResponse {
  connection_id: Id;
  provider: ConnectionProvider;
  scope_revision: ScopeRevision;
  state: SyncScopeState;
  active_batch: SyncBatch | null;
  retry: ConnectorRetryPolicy;
  last_attempt_at: UtcTime | null;
}
/**
 * 参照と書込みの再試行の初期値（設計 04 再試行の初期値、ADR 0071）。測定済みの最適値ではない。値は設定で差し替えられるが、書込みの自動再送は 0 のままにする。
 */
export interface ConnectorRetryPolicy {
  read_timeout_ms: number;
  /**
   * 初回を含む参照の試行の上限（設計 04 再試行の初期値は 3）。
   */
  read_max_attempts: number;
  /**
   * 再試行の待機の基本値。ジッターを加え、Retry-After があれば優先する。
   *
   * @minItems 1
   */
  read_base_delay_ms: [number, ...number[]];
  /**
   * 1 つのジョブで待つ合計の上限。超える場合はジョブを保留する。
   */
  read_max_total_wait_ms: number;
  /**
   * この回数失敗した接続は要確認にする。
   */
  read_failure_threshold: number;
  write_automatic_retries: 0;
}
/**
 * connector（模擬 provider を含む）が宣言する能力（設計 08 §3、ADR 0027・0071）。書込みの能力を宣言しても、承認・最終検査・結果の照合を省略しない。
 */
export interface ConnectorCapability {
  provider: string;
  reads: ConnectorReadCapability[];
  writes: ConnectorWriteCapability[];
}
/**
 * connector が宣言する読み取りの能力（ADR 0027・0071）。Read 以外を宣言できない。
 */
export interface ConnectorReadCapability {
  kind: ConnectorReadKind;
  effect_kind: 'Read';
}
/**
 * connector が宣言する変更の能力（ADR 0027・0071）。種類ごとの規則は domain の表が正本で、宣言が規則に合わなければ拒否する。
 */
export interface ConnectorWriteCapability {
  action_kind: OperationKind;
  effect_kind: 'RemoteMutation';
  /**
   * 外部書込みの自動再送の回数。常に 0（設計 04 再試行の初期値、08 §3）。
   */
  automatic_http_retries: 0;
  precondition: PreconditionMethod;
  lookup: LookupMethod;
  reconcile_scope: ReconcileScope;
  /**
   * @minItems 1
   */
  steps: [OperationStepKind, ...OperationStepKind[]];
}
/**
 * Outlook の接続の状態（設計 04 接続・権限、ADR 0072）。拒否の理由と、カテゴリを自動付与しないことを表す。トークンを持たない。
 */
export interface GraphAccountState {
  account_kind: GraphAccountKind;
  delegation: GraphDelegationScope;
  rejection_reason: GraphRejectionReason | null;
  category_updates: GraphCategoryUpdateMode;
}
/**
 * モデルが返す記憶の候補（設計 11 §7）。文は 80 文字以内（コードポイント）。忘却世代・許可・重複の判定はモデルに返させず Core が付ける。
 */
export interface MemoryCandidateWire {
  kind: MemoryKind;
  text: string;
  /**
   * @minItems 1
   */
  source_turn_ids: [string, ...string[]];
  target_key: string;
}
/**
 * Core が検証した記憶の候補（設計 11 §7、03 memories / memory_sources）。forgetting_generation と permission_revision は処理開始時の値で、保存直前に現在値と照合する（08 §6）。dedupe_key は種類と正規化した文の HMAC で、Core が計算する。explicit_request は本人がはっきり頼んだ保存（memory_save）。
 */
export interface MemoryCandidate {
  schema: 'buddy.memory-candidate.v1';
  memory_candidate_id: Id;
  origin: 'auto_extraction' | 'explicit_request';
  session_id: Id;
  kind: MemoryKind;
  text: string;
  target_key: string;
  /**
   * @minItems 1
   */
  sources: [MemorySourceRef, ...MemorySourceRef[]];
  dedupe_key: Hash;
  forgetting_generation: ForgettingGeneration;
  permission_revision: PermissionRevision;
  created_at: UtcTime;
}
/**
 * 保存した要約記憶（設計 03 保存期限）。保存から 90 日で見直し待ち、見直し待ちは自動提案の根拠から外し 30 日未応答で削除する。利用・再要約・重複の再抽出で期限を延ばさない。
 */
export interface MemoryRecord {
  memory_id: Id;
  origin: 'auto_extraction' | 'explicit_request';
  kind: MemoryKind;
  text: string;
  target_key: string;
  /**
   * @minItems 1
   */
  sources: [MemorySourceRef, ...MemorySourceRef[]];
  dedupe_key: Hash;
  status: 'active' | 'review_pending' | 'deleted';
  created_at: UtcTime;
  review_at: UtcTime;
  delete_at: UtcTime | null;
}
/**
 * 忘却台帳の 1 件（設計 03 forget_ledger、忘却と再取り込み・バックアップ）。本文を持たず、忘れた対象（発言・記憶は Buddy 内の ID、元情報は用途別の HMAC）と、再登録を禁じる元の由来の HMAC、同じ内容の自動記憶化を止める HMAC だけを記録する。元サービスの ID の生の値は書かない（ADR 0040）。世代は 1 件ごとに 1 つ進む。
 */
export interface ForgetLedgerEntry {
  schema: 'buddy.forget-ledger.v1';
  entry_id: Id;
  forgetting_generation: ForgettingGeneration;
  recorded_at: UtcTime;
  /**
   * @minItems 1
   */
  forgotten: [LedgerSourceRef, ...LedgerSourceRef[]];
  blocked_source_hmacs: Hash[];
  blocked_content_keys: Hash[];
}
/**
 * 本人の指示（設計 03 user_directives、10 §4）。this_time（今回は）は会話の明示終了で破棄し、from_now_on（今後は）は設定として保存して設定画面で確認・取り消しできる。
 */
export interface UserDirective {
  directive_id: Id;
  text: string;
  scope: 'this_time' | 'from_now_on';
  session_id: Id;
  turn_id: Id;
  active: boolean;
  created_at: UtcTime;
}
/**
 * モデル配備の記録（設計 05 再選定する条件 P09、03 データ表）。downloaded→integrity_checked→contract_tested→evaluated→active の順に進め、可変名の変化を検知したら suspended にして新規の自動処理を止める。モデルの思考全文や元本文は持たない。
 */
export interface DeploymentManifest {
  schema: 'buddy.deployment.v1';
  deployment_id: Id;
  profile: ModelProfile;
  version_kind: 'immutable_snapshot' | 'mutable_alias' | 'local_digest';
  response_model_id: string | null;
  artifacts: ModelArtifact[];
  quantization: string | null;
  tokenizer_hash: Hash | null;
  chat_template_hash: Hash | null;
  runtime_version: string | null;
  schema_hash: Hash | null;
  prompt_hash: Hash | null;
  stage:
    | 'downloaded'
    | 'integrity_checked'
    | 'contract_tested'
    | 'evaluated'
    | 'active'
    | 'suspended'
    | 'retired';
  adoptions: DeploymentAdoption[];
  rollback_deployment_id: Id | null;
  recorded_at: UtcTime;
}
/**
 * モデル・endpoint 別の profile（設計 05 P02）。変更の単位はモデル名ではなく profile。verified_capabilities は endpoint ごとに試験で確かめた能力だけで、schema の記載から登録しない。measured_p95 は意図判定の比較 profile だけに使う（05 質問132）。
 */
export interface ModelProfile {
  profile_id: ProfileId;
  role:
    'voice' | 'intent' | 'background_text' | 'advanced_consult' | 'local_asr';
  provider: string;
  endpoint: string;
  api_version: string | null;
  sdk_version: string | null;
  model_request_id: string;
  reasoning: string | null;
  structured_output: 'json_schema_strict' | 'json_mode' | 'none';
  output_limit_tokens: number | null;
  timeout_ms: number;
  max_concurrency: number;
  price_version: PriceVersionId | null;
  reservation_method: 'max_liability' | 'measured_p95';
  verified_capabilities: string[];
}
/**
 * ローカル一式の成果物（設計 05 P09）。
 */
export interface ModelArtifact {
  path: string;
  bytes: number;
  sha256: Hash;
}
/**
 * 用途ごとの採否（設計 05 評価の進め方）。結果を本人に示して決める。判断のない用途は未評価として扱い、ここに書かない。根拠にできるのは同じ配備・同じ用途の EvaluationResult だけで、影モードの集計は参照できない。
 */
export interface DeploymentAdoption {
  use: EvaluationUse;
  decision: 'adopted' | 'rejected';
  /**
   * @minItems 1
   */
  evaluation_ids: [Id, ...Id[]];
  decided_by: 'user';
  decided_at: UtcTime;
}
/**
 * 用途別の評価結果（設計 05 評価の進め方、09 X57・X66・MA01・MA02）。1 件は 1 つの配備・1 つの用途だけを表す。必須境界例の違反が 1 件でもあれば pass にできない。
 */
export interface EvaluationResult {
  schema: 'buddy.evaluation-result.v1';
  evaluation_id: Id;
  deployment_id: Id;
  use: EvaluationUse;
  suite: {
    suite_id: string;
    suite_version: string;
    split: 'tuning' | 'judgment';
  };
  /**
   * 評価したときの条件。配備の現在値と一つでも違えば、その配備の評価として使わない。
   */
  conditions: {
    base_time: UtcTime;
    model_request_id: string;
    response_model_id: string | null;
    schema_hash: Hash | null;
    prompt_hash: Hash | null;
    artifact_digest: Hash | null;
    reasoning: string | null;
    output_limit_tokens: number | null;
    warm_state: 'cold' | 'warm' | 'not_applicable';
  };
  /**
   * 証拠の種類。模擬・実 API・実機を分ける（設計 09 §8）。
   */
  evidence: {
    kind: 'mock_provider' | 'real_api' | 'real_device';
    run_id: string;
    commit: string;
    executed_at: UtcTime;
  };
  /**
   * 本人が確認済みの例だけを集計する。未確認・保留・対象外は除外数として残す。
   */
  samples: {
    confirmed: number;
    excluded_unconfirmed: number;
    excluded_out_of_scope: number;
  };
  latency_ms: {
    p50: number;
    p95: number;
  } | null;
  cost_per_case: Money | null;
  metrics: {
    name: string;
    value: string;
  }[];
  mandatory_violations: number;
  verdict: 'pass' | 'fail' | 'incomplete';
}
/**
 * 影モードの比較記録（設計 03 intent_shadow、10 §5）。発話の本文は持たず input_id で参照し、会話全文と同じ期限で削除する。記録しない会話では作らない。影の判定は実行に使わない。
 */
export interface IntentShadowRecord {
  schema: 'buddy.intent-shadow.v1';
  record_id: Id;
  campaign_id: Id;
  input_id: Id;
  request_revision: RequestRevision;
  primary: ShadowJudgment;
  /**
   * @minItems 1
   */
  shadows: [ShadowJudgment, ...ShadowJudgment[]];
  recorded_at: UtcTime;
  expires_at: UtcTime;
  used_for_execution: false;
}
/**
 * 1 つのモデルの判定。空・途中・拒否の出力を「意図なし」と読み替えず outcome で分ける。
 */
export interface ShadowJudgment {
  deployment_id: Id;
  outcome:
    | 'ok'
    | 'needs_clarification'
    | 'refused'
    | 'truncated'
    | 'invalid_output'
    | 'timeout'
    | 'unavailable'
    | 'skipped';
  intent: IntentName | null;
  args: IntentArgs | null;
  probability: string | null;
  latency_ms: number | null;
}
/**
 * 比較 campaign の状態（設計 05・11 §9 P05）。確定した入力の件数・比較実費・開始からの日数の最初の到達で止める。費用の受付は予算の枠（ADR 0006）でも検査する。
 */
export interface ShadowCampaignState {
  campaign_id: Id;
  budget_pool_id: BudgetPoolId;
  started_at: UtcTime;
  confirmed_inputs: number;
  spent: Money;
  /**
   * 停止条件。金額は設定の値で、契約に本人の金額を含めない。
   */
  limits: {
    max_inputs: number;
    max_spend: Money;
    max_days: number;
  };
  status: 'running' | 'stopped';
  stop_reason:
    ('max_inputs' | 'max_spend' | 'max_days' | 'user_stopped') | null;
}
/**
 * 影モードの集計（ADR 0008）。本番モデルとの一致率と遅延だけで、正答率・合否・採用の欄を持たない。採否の根拠（DeploymentAdoption）にできない。
 */
export interface ShadowCampaignSummary {
  campaign_id: Id;
  primary_deployment_id: Id;
  shadow_deployment_id: Id;
  compared: number;
  intent_agreement: string | null;
  args_agreement: string | null;
  latency_ms: {
    p50: number;
    p95: number;
  } | null;
  cost_total: Money;
}
/**
 * 意図判定の評価の 1 例（tests/eval の書き出し形式。設計 10 §10、05 評価の進め方）。採否の集計に使えるのは review_status が confirmed で split が judgment の例だけ。同じ元例の言い換えは同じ group_id にし、調整用と判定用へまたがらせない。
 */
export interface IntentEvalCase {
  schema: 'buddy.eval-case.v1';
  case_id: string;
  use: 'intent_args';
  split: 'tuning' | 'judgment';
  group_id: string;
  review_status: 'confirmed' | 'unconfirmed' | 'needs_fix' | 'on_hold';
  input: {
    text: string;
    input_kind: InputKind;
    base_time: UtcTime;
    zone: TimeZone;
    context: string | null;
  };
  categories: (
    | 'basic'
    | 'datetime'
    | 'deixis'
    | 'clarification'
    | 'boundary'
    | 'recognition_error'
    | 'casual'
    | 'multiple_requests'
    | 'honorific'
  )[];
  expected: {
    intent: IntentName;
    args: ExpectedIntentArgs;
  };
}
/**
 * 評価の正解の引数。IntentArgs の項目名だけを使い、書いた項目だけを比べる。評価セットの「キー=値」は対応表で変換し、表にないキーは変換の失敗にする（ADR 0008）。
 */
export interface ExpectedIntentArgs {
  target_candidate_id?: Id;
  start?: DateOrDateTime;
  end?: DateOrDateTime;
  due?: DateOrDateTime;
  title?: string;
  body?: string;
  subject?: string;
  add_labels?: string[];
  remove_labels?: string[];
  task_change?: 'complete' | 'reschedule' | 'delete';
  memory_kind?:
    'preference' | 'goal' | 'person' | 'routine' | 'lexicon' | 'progress';
  query?: string;
  device_name?: string;
}
/**
 * 認証後の接続情報（設計 07 §2）。本文を含めない。device_id は認証結果から中枢が決める。command_scope_id は再接続・失効・中枢の再起動で無効になり、最長 24 時間。api_version は major が一致する端末だけが使う。
 */
export interface Bootstrap {
  api_version: string;
  core_instance_id: Id;
  store_generation: StoreGeneration;
  device_id: Id;
  command_scope_id: Id;
  command_scope_expires_at: UtcTime;
  capabilities: string[];
  io_state: DeviceIOState;
}
/**
 * 一つの整合した DB 読取りで得た現在の表示状態と、その境界のイベント位置（設計 07 §4）。表示権限に応じて返し、ロック中・停止中は再開用の管理情報だけ（management_only）にする。budget_hold は予算保留（ADR 0037）で、management_only では null。
 */
export interface Snapshot {
  store_generation: StoreGeneration;
  core_instance_id: Id;
  event_cursor: EventCursor;
  view: 'full' | 'management_only';
  io_state: DeviceIOState;
  budget_hold: BudgetHoldState | null;
  sessions: {
    session_id: Id;
    storage_mode: StorageMode;
    display_device_id: Id | null;
    route_revision: RouteRevision;
    turns: SnapshotTurn[];
  }[];
  candidates: CandidateSnapshot[];
  operations: OperationSnapshot[];
}
/**
 * 状態欄の「予算保留」（設計 01 いつも見える状態、B07-04、ADR 0037）。reasons は有料の受付全体を止めている理由、held_pools は今月に保留している枠とその理由、credit_hold はクレジットを充てる profile の保留（B07-07、省略は保留なし）。held はどれかがあるとき true。金額を含めない。
 */
export interface BudgetHoldState {
  held: boolean;
  reasons: BudgetGateHoldReason[];
  held_pools: {
    pool_id: BudgetPoolId;
    /**
     * @minItems 1
     */
    hold_reasons: [BudgetHoldReason, ...BudgetHoldReason[]];
  }[];
  credit_hold?: BudgetCreditHold;
}
/**
 * クレジットを充てる profile の保留（MA05）。金額・残高を含めない。
 */
export interface BudgetCreditHold {
  reason: BudgetCreditHoldReason;
  /**
   * @minItems 1
   */
  profile_ids: [ProfileId, ...ProfileId[]];
}
/**
 * 表示用の発言。保存期限を過ぎた発言と記録しない会話の発言は返さない。
 */
export interface SnapshotTurn {
  turn_id: Id;
  role: 'user' | 'buddy';
  text: string;
  at: UtcTime;
  input_kind: InputKind | null;
}
export interface SessionCreateRequest {
  request_id: Id;
  command_scope_id: Id;
  storage_mode: StorageMode;
}
/**
 * 会話の作成の受付。segment_generation はこの受付の時点の区切りの世代（ADR 0045・0059）。端末は発言の由来（origin）にこの値を入れる。受付の後に世代が進んだ場合は、端末は新しい世代を受け取り直すまで発言が 409 になる。
 */
export interface SessionReceipt {
  request_id: Id;
  session_id: Id;
  storage_mode: StorageMode;
  segment_generation: SegmentGeneration;
  route_revision: RouteRevision;
}
/**
 * 画面からの発言（設計 07 §2、10 §6）。文字入力と、端末内で文字にした声（③）だけ。Live の文字起こしはこの経路で送らない。発言から外部変更を直接実行しない。origin は端末が見ていた区切り（会話の ID と世代）で、Core が今の区切りと照合する（ADR 0045・0059）。
 */
export interface TurnRequest {
  request_id: Id;
  command_scope_id: Id;
  text: string;
  input_kind: 'text' | 'voice_local';
  origin: TurnOrigin;
}
/**
 * 端末が見ていた区切り（ADR 0045 の P2-1・ADR 0059）。画面からの発言の由来。会話の ID と、作成の受付で受け取った世代。
 */
export interface TurnOrigin {
  segment_id: Id;
  segment_generation: SegmentGeneration;
}
/**
 * 文字で返す結果（設計 10 §6A）。結果は構造化した事実の表示で、文章は雑談・相談・調査のまとめだけ。外部変更の完了は操作の状態で別に示す。
 */
export interface TurnResponse {
  request_id: Id;
  session_id: Id;
  turn_id: Id;
  input_id: Id;
  workflow_id: Id | null;
  status: 'answered' | 'clarification' | 'background' | 'session_control';
  result_view: ResultView | null;
  reply_text: string | null;
  /**
   * status が session_control のときの操作（それ以外は省略か null）。LLM を呼ばずに照合表で決めた値で、画面・端末は同じ操作をボタンと同じ処理で行う。
   */
  session_control?: SessionControlAction | null;
}
/**
 * 表示の移動（設計 07 §2・§5、01 流れ C）。呼び出した端末の画面操作だけ。音声の移動は次の呼びかけで別に行う。承認は取り直さない。
 */
export interface HandoffRequest {
  request_id: Id;
  command_scope_id: Id;
  target_device_id: Id;
  expected_route_revision: RouteRevision;
}
/**
 * 旧端末の表示退避か期限切れを確認するまで moving のまま。流れの経路（GET・POST /v1/stream/handoff。UI-05 の段階 5、ADR 0193）では、会話の ID を見せないため session_id と、表示先が決まっていないときの display_device_id は全て 0 の ID（00000000-0000-4000-8000-000000000000。どの会話・端末でもない印）で、端末は読まない。moving は、前の端末の表示のリースを取り消したが、その端末の更新を拒否した（または中枢の見積もりの期限が来た）ことをまだ確かめていないこと。拒否を返した時点で中枢は completed とするので、拒否を受け取れなかった前の端末は、自分の期限まで描き続け得る。
 */
export interface HandoffState {
  session_id: Id;
  route_revision: RouteRevision;
  display_device_id: Id;
  state: 'moving' | 'completed';
}
export interface AutoActionList {
  safety: SafetyState;
  items: AutoActionItem[];
}
/**
 * 安全停止の状態（設計 03 取り消しと安全停止）。解除は登録済み・ロック解除済み端末の画面操作だけ。restored_from_backup はバックアップからの復元の後の停止で、本人が再開するまで自動実行を止める（ADR 0047）。
 */
export interface SafetyState {
  state: 'running' | 'stopped';
  safety_revision: SafetyRevision;
  stop_reason:
    | (
        | 'rate_exceeded'
        | 'same_target_repeated'
        | 'compensation_failures'
        | 'restored_from_backup'
      )
    | null;
  stopped_at: UtcTime | null;
  /**
   * 自動承認の時間窓の件数。停止の判定と同じ transaction で更新する。
   */
  auto_approvals?: SafetyStopCounters | null;
}
/**
 * 自動承認の時間窓の件数（設計 08 §9、ADR 0074）。初期値は 10 分間に 20 件で、T10 で調整する。
 */
export interface SafetyStopCounters {
  window_started_at: UtcTime;
  auto_approvals: number;
  limit: number;
  window_minutes: number;
}
/**
 * 自動実行した操作（設計 03 auto_actions / undo_records、J12）。本文を含めない。取り消しは完了から 30 日まで。
 */
export interface AutoActionItem {
  operation_id: Id;
  action_kind:
    | 'create_task'
    | 'create_note'
    | 'label_mail'
    | 'draft_reply'
    | 'create_event';
  policy_version: PolicyVersion;
  state_revision: StateRevision;
  completed_at: UtcTime;
  undo_state:
    | 'available'
    | 'target_changed'
    | 'expired'
    | 'in_progress'
    | 'undone'
    | 'unavailable';
  undo_deadline: UtcTime;
  /**
   * 取り消す対象の内容版。対象が変わっていたら自動で補償しない。
   */
  undo_target?: UndoTarget | null;
}
/**
 * 取り消す対象の内容版（設計 08 §9、ADR 0074）。取り消しの直前に現在値と照合し、変わっていれば補償を行わず差分を表示する。
 */
export interface UndoTarget {
  content_version: ContentVersion;
  content_hash: Hash;
}
/**
 * 方針による自動承認の記録（設計 08 §1・§9、ADR 0074）。古い方針の版で判定した承認を使わない。承認の正本は Core の記録で、connector やモデルの申告から作らない。
 */
export interface PolicyApprovalRecord {
  schema: 'buddy.policy-approval.v1';
  operation_id: Id;
  policy_version: PolicyVersion;
  rule_id: string;
  content_version: ContentVersion;
  content_hash: Hash;
  approved_at: UtcTime;
}
/**
 * 自動実行の有効・無効の方針（設計 08 §9、D6、ADR 0074）。4 種類すべてを明示し、未設定・初期状態はすべて無効（false）。T10 の合格後に本人が有効化する。
 */
export interface AutoExecutionPolicy {
  schema: 'buddy.auto-execution.v1';
  policy_version: PolicyVersion;
  rules: {
    'task.register': boolean;
    'event.create_own': boolean;
    'mail.apply_existing_label': boolean;
    'mail.save_draft': boolean;
  };
}
export interface SafetyResumeRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_safety_revision: SafetyRevision;
}
/**
 * 端末単位・来客・全体の入出力停止（設計 07 §2）。停止は版の一致を求めず常に受け付ける。外部操作の取消とは別。
 */
export interface IoStopRequest {
  request_id: Id;
  command_scope_id: Id;
  scope: 'local' | 'guest' | 'global';
}
/**
 * 停止の到達状況（設計 07 §5）。停止確認済みと端末の応答待ちを分ける。リースの失効は端末が自分で止まる期限で、停止の確認ではない。
 */
export interface IoStopResult {
  scope: 'local' | 'guest' | 'global';
  io_epoch: IoEpoch;
  /**
   * @minItems 1
   */
  devices: [
    {
      device_id: Id;
      stop_state: 'confirmed' | 'awaiting_ack' | 'lease_expired';
    },
    ...{
      device_id: Id;
      stop_state: 'confirmed' | 'awaiting_ack' | 'lease_expired';
    }[],
  ];
  all_confirmed: boolean;
}
/**
 * 入出力の再開（設計 07 §2、10 §1A）。登録済み・ロック解除済み端末の画面操作だけ。接続復帰・ロック解除・呼びかけだけでは再開しない。
 */
export interface IoResumeRequest {
  request_id: Id;
  command_scope_id: Id;
  scope: 'local' | 'guest' | 'global';
  expected_io_epoch: IoEpoch;
}
/**
 * 知らせの対象 1 件。ID だけ（OriginalSourceId の文字種と長さに限る。文字種の制限は文と ID を区別しないので、Core が自分の DB の行から作った ID だけを入れる）。carried_summary の item_id は要約をつないだ区間の ID。
 */
export interface RetentionNoticeItem {
  item_kind: 'turn' | 'source_item' | 'memory' | 'carried_summary';
  item_id: OriginalSourceId;
}
/**
 * 忘却台帳が進んだことの知らせ（B06-07b-2、ADR 0180）。台帳の系譜と新しい head だけで、項目・本文を持たない。端末は受け取ったら台帳の配信（ForgetLedgerDelta）から続きを取る。1 回だけ渡し、再送・永続しない（取りこぼしは次の接続の配信で追いつく）。運び方は UI-05（U40）。
 */
export interface ForgetLedgerNotice {
  schema: 'buddy.forget-ledger-notice.v1';
  notice_id: Id;
  occurred_at: UtcTime;
  kind: 'ledger_advanced';
  ledger_id: Id;
  forgetting_generation: ForgettingGeneration;
  entry_hash: Hash;
}
/**
 * 記録しない会話が終わったことの知らせ（キャンバス向け。UI-05、ADR 0059）。Core が再起動して記録しない区切りの RAM を失ったので、通常の区切りへ戻した。ended_generation は終わった記録しない区切りの世代、segment_id と segment_generation は戻った先の通常の区切り。区切りの本文・発言・要約を入れない。端末は ended_generation 以前の由来の入力・結果を送らない（送っても Core が拒否する）。
 */
export interface StorageBoundaryNotice {
  schema: 'buddy.storage-boundary-notice.v1';
  notice_id: Id;
  occurred_at: UtcTime;
  kind: 'private_ended';
  reason: 'core_restarted';
  ended_generation: SegmentGeneration;
  segment_id: Id;
  segment_generation: SegmentGeneration;
}
/**
 * 流れの保存モードが変わったことの知らせ（UI-05 の段階 6、ADR 0189、U477）。Core が POST /v1/stream/storage-mode で区切りを開き直したときに、開いている購読へ流す。reason は区切りを開き直した理由（記録しない会話に入った・出た・それ以外の保存モードの変更）、storage_mode は変えた後の保存モード。区切り・会話の ID・世代・本文・要約を入れない。端末は受けたら GET /v1/stream/storage-mode で読み直す（知らせの値をそのまま正本にしない）。
 */
export interface StorageModeNotice {
  schema: 'buddy.storage-mode-notice.v1';
  occurred_at: UtcTime;
  storage_mode: StorageMode;
  reason: 'private_started' | 'private_ended' | 'storage_mode_changed';
}
export interface PairingStartRequest {
  request_id: Id;
  command_scope_id: Id;
}
/**
 * 中枢の画面に出すワンタイムコードと中枢の証明書の指紋（設計 02 端末登録と接続）。certificate_fingerprint は中枢の TLS 証明書の DER 全体の SHA-256 を小文字の 16 進 64 桁にした値で、端末は TLS で見えた証明書から同じ方法で求めて比べ、以後の接続でピン留めする（ADR 0020）。有効 5 分・連続 5 回失敗で無効は設計初期値。中枢の画面の端末だけが受け取る。
 */
export interface PairingSession {
  pairing_id: Id;
  pairing_code: string;
  certificate_fingerprint: Hash;
  expires_at: UtcTime;
  attempts_left: number;
  hub_endpoint: HubEndpoint;
}
/**
 * 中枢の HTTPS の待ち受けのアドレスとポート（Core の設定の値。待ち受けは具体的な IP アドレスで、0.0.0.0 などは使わない。ADR 0020）。登録する端末で入力する宛先として、中枢の画面に表示する（ADR 0026）。秘密ではない。
 */
export interface HubEndpoint {
  host: string;
  port: number;
}
/**
 * 登録する端末の申請（認証前）。端末が作った申請用の秘密の SHA-256 だけを送る。claim_secret_hash は PairingTokenRequest.claim_secret の ASCII の 43 文字の SHA-256 を小文字の 16 進 64 桁にした値（ADR 0021）。指紋の照合は端末の画面で本人が行い、この要求の前に済ませる（ADR 0009）。 home_fingerprint は申請する端末が見た自宅の指紋で、中枢は申請の自宅判定（home_network）に使う（ADR 0022）。
 */
export interface PairingClaimRequest {
  request_id: Id;
  pairing_code: string;
  device_name: string;
  platform: DevicePlatform;
  claim_secret_hash: Hash;
  home_fingerprint: HomeFingerprint;
}
/**
 * 端末が見た自宅の指紋（設計 11 §10、ADR 0022）。既定のゲートウェイの MAC・端末のサブネット・Wi-Fi の SSID。取得できない要素は null（推測で埋めない）。ゲートウェイの MAC とサブネットは自宅判定に必須で、SSID は登録値と報告の両方にあるときだけ比べる。指紋だけでは許可せず、Tailscale の直接経路が自宅 LAN の中にあることも求める。
 */
export interface HomeFingerprint {
  gateway_mac: MacAddress | null;
  subnet: HomeSubnet | null;
  ssid: WifiSsid | null;
}
/**
 * 登録の申請。expires_at は申請の期限（申請を受け付けた時刻から 5 分、ADR 0021）で、承認とトークンの受取りはこの前だけ。
 */
export interface PairingClaim {
  claim_id: Id;
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'consumed';
  device_name: string;
  platform: DevicePlatform;
  expires_at: UtcTime;
}
/**
 * 中枢の画面での承認・拒否。
 */
export interface PairingDecisionRequest {
  request_id: Id;
  command_scope_id: Id;
  decision: 'approve' | 'reject';
}
/**
 * 申請用の秘密（256 ビット、base64url）。承認後に 1 回だけトークンと交換できる。URL に入れない。 home_fingerprint は受取りの時点の自宅の指紋（登録前の端末は報告を持たないため、受取りの自宅判定に使う。ADR 0022）。
 */
export interface PairingTokenRequest {
  claim_secret: string;
  home_fingerprint: HomeFingerprint;
}
/**
 * 端末別トークン（256 ビット）。端末は OS の保護領域に保存し、中枢は照合用の hash（device_token の ASCII の 43 文字の SHA-256、ADR 0020）と失効状態だけを持つ。この応答は 1 回だけ返す。
 */
export interface DeviceCredential {
  device_id: Id;
  device_token: string;
  issued_at: UtcTime;
}
/**
 * 承認待ちの申請の一覧（B03-06、ADR 0026）。今の中枢の証明書で始めたペアリングの、期限の前の pending の申請だけを、申請の時刻の順に返す。
 */
export interface PairingClaimList {
  claims: PendingPairingClaim[];
}
/**
 * 承認待ちの申請（B03-06、ADR 0026）。中枢の画面で承認・拒否するための最小限の値で、コード・申請用の秘密・その hash・トークンを含めない。claimed_at は申請を受け付けた時刻（期限の 5 分前）。
 */
export interface PendingPairingClaim {
  claim_id: Id;
  device_name: string;
  platform: DevicePlatform;
  claimed_at: UtcTime;
  expires_at: UtcTime;
  claim_check: PairingClaimCheck;
}
export interface DeviceList {
  devices: DeviceSummary[];
}
/**
 * 登録済みの端末。hub_local は中枢と同じマシンのクライアント（自宅判定だけ免除）。
 */
export interface DeviceSummary {
  device_id: Id;
  device_name: string;
  platform: DevicePlatform;
  hub_local: boolean;
  registered_at: UtcTime;
  last_seen_at: UtcTime | null;
  revoked_at: UtcTime | null;
}
export interface DeviceRevokeRequest {
  request_id: Id;
  command_scope_id: Id;
}
/**
 * 端末からの自宅の指紋の報告。中枢は受け取った時刻から 6 分の間だけ使い、端末の時計は使わない（ADR 0022）。
 */
export interface HomeFingerprintReport {
  request_id: Id;
  fingerprint: HomeFingerprint;
}
/**
 * 報告を受け取った後の自宅判定（ADR 0022）。allowed は理由が一つもないときだけ true。exempt は中枢と同じマシンのクライアントの免除。不成立のとき、中枢はその端末の接続範囲を失効させ、WSS を閉じる。report_expires_at は報告を使わなくなる時刻（免除のときは null）。
 */
export interface HomeNetworkStatus {
  allowed: boolean;
  exempt: boolean;
  reasons: HomeNetworkReason[];
  report_expires_at: UtcTime | null;
}
/**
 * 自宅の登録（中枢の画面だけ、家ごとに 1 つで登録し直すと置き換える。ADR 0022）。ゲートウェイの MAC とサブネットは必須、SSID は取れなければ null。
 */
export interface HomeRegistrationRequest {
  request_id: Id;
  command_scope_id: Id;
  gateway_mac: MacAddress;
  subnet: HomeSubnet;
  ssid: WifiSsid | null;
}
/**
 * 登録した自宅（ADR 0022）。MAC と SSID は HMAC だけを保存するので返さない。
 */
export interface HomeRegistration {
  subnet: HomeSubnet;
  ssid_registered: boolean;
  registered_at: UtcTime;
}
/**
 * 自宅の登録の状態（中枢の画面だけ。B03-08、ADR 0022）。未登録なら registration は null。登録済みならサブネット・SSID を登録したか・最終更新の時刻だけを返し、MAC・SSID・その HMAC・登録した端末は返さない。
 */
export interface HomeRegistrationState {
  registration: HomeRegistration | null;
}
export interface ConnectionList {
  connections: ConnectionSummary[];
}
/**
 * 連携の接続（設計 04 接続・権限）。OAuth トークンは返さない。
 */
export interface ConnectionSummary {
  connection_id: Id;
  provider: ConnectionProvider;
  status: 'active' | 'needs_reauth' | 'needs_attention' | 'disconnected';
  access: 'read' | 'read_write';
  granted_scopes: string[];
  targets: ConnectionTargets;
  permission_revision: PermissionRevision;
  scope_revision: ScopeRevision;
  /**
   * Outlook（microsoft）の接続だけが持つ。Google の接続では null。
   */
  graph_account?: GraphAccountState | null;
}
/**
 * 本人が選んだ取得対象と、取得範囲を狭める設定（設計 04 取得する対象、J13・J16、D5、ADR 0087）。新しいカレンダー・フォルダーを見つけても自動で追加しない。期間とサイズの項目は設計の初期値を上限とし、上限を超える値を契約で拒否する。OAuth の権限より狭い範囲を Buddy 側で検査する。
 */
export interface ConnectionTargets {
  calendar_ids: string[];
  mail_container_ids: string[];
  attachment_kinds: ('pdf' | 'text')[];
  /**
   * メールを遡る日数。設計の初期値 90 日が上限で、狭くだけできる。
   */
  mail_lookback_days: number;
  /**
   * カレンダーを遡る日数。設計の初期値 30 日が上限。
   */
  calendar_past_days: number;
  /**
   * カレンダーの先の日数。設計の初期値 90 日が上限。
   */
  calendar_future_days: number;
  /**
   * 添付 1 件のバイト数の上限。設計の初期値 10MB（10,000,000 バイト）が上限。
   */
  attachment_max_bytes: number;
}
/**
 * OAuth の開始（設計 04 接続・権限）。中枢の画面だけ。PKCE と loopback の戻り先は中枢内で処理し、/v1 の経路にしない。
 */
export interface OAuthStartRequest {
  request_id: Id;
  command_scope_id: Id;
  provider: 'google' | 'microsoft';
  access: 'read' | 'read_write';
}
/**
 * システムブラウザーで開く認可 URL。PKCE の challenge と state だけを含み、秘密を含めない。
 */
export interface OAuthStart {
  authorization_url: string;
  expires_at: UtcTime;
}
/**
 * 取得対象の変更。許可版と取得範囲の版を上げ、旧範囲の走査を無効にする（設計 11 §1A）。
 */
export interface ConnectionTargetsRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_permission_revision: PermissionRevision;
  targets: ConnectionTargets;
}
/**
 * 接続解除。進行中の操作の照合に必要な最小情報は残し、取得と自動処理を止める。
 */
export interface ConnectionDisconnectRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_permission_revision: PermissionRevision;
}
/**
 * 接続で選べる取得対象の一覧（ADR 0145。設計 01 接続・端末の対象選択、設計 04 取得する対象）。中枢がそのときに提供元から読んだ値で、保存しない。選択済みかどうかは取得対象（ConnectionSummary.targets）と照らして画面が示す。OAuth トークン・本文は返さない。新しいカレンダー・フォルダーを見つけても自動では足さない。
 */
export interface ConnectionTargetDiscovery {
  connection_id: Id;
  provider: ConnectionProvider;
  calendars: ConnectionTargetOptionList;
  mail_containers: ConnectionTargetOptionList;
  categories: ConnectionCategoryList;
}
/**
 * 1 種類の対象（カレンダー、またはフォルダー／ラベル）の発見の結果（ADR 0145）。並びは提供元が返した順。
 */
export interface ConnectionTargetOptionList {
  /**
   * 読み取りの結果。loaded は提供元から全ページを読めた（一覧は見つかった対象のすべて）。rejected は提供元が拒否した（権限・組織の方針など。理由のコードは載せない）。unavailable は読めなかった（通信・提供元の障害・待ち時間の上限・トークンの期限切れ・形の違う応答）。not_supported はこの提供元にこの種類の対象が Buddy では無い（Outlook のカレンダー、Google のカテゴリ）。loaded 以外では一覧は空。
   */
  status: 'loaded' | 'rejected' | 'unavailable' | 'not_supported';
  options: ConnectionTargetOption[];
}
/**
 * 接続で選べる取得対象 1 件（ADR 0145。設計 04 取得する対象、設計 01 接続・端末の対象選択）。見つけた対象を取得対象へ足すのは本人の選択（取得対象の変更）だけで、自動では足さない。
 */
export interface ConnectionTargetOption {
  /**
   * 提供元の対象の ID（カレンダー ID・Gmail のラベル ID・Outlook のフォルダー ID）。取得対象（ConnectionTargets）に入れる値と同じ。
   */
  id: string;
  /**
   * 提供元が返した表示名（Google のカレンダーは本人が付けた名前を優先）。提供元が名前を返さなければ null で、推測で作らない。
   */
  display_name: string | null;
  /**
   * calendar は calendar_ids へ、mail_label（Gmail）と mail_folder（Outlook）は mail_container_ids へ入る対象。
   */
  kind: 'calendar' | 'mail_label' | 'mail_folder';
  /**
   * Google の本人のメインのカレンダー。ほかは false。
   */
  primary: boolean;
}
/**
 * Outlook の既存のカテゴリの一覧（設計 06 B09 のカテゴリ一覧。表示だけ、ADR 0072・0145）。MailboxSettings.Read が無ければ rejected になりうる（設計 04 接続・権限）。
 */
export interface ConnectionCategoryList {
  /**
   * 読み取りの結果。loaded は提供元から全ページを読めた（一覧は見つかった対象のすべて）。rejected は提供元が拒否した（権限・組織の方針など。理由のコードは載せない）。unavailable は読めなかった（通信・提供元の障害・待ち時間の上限・トークンの期限切れ・形の違う応答）。not_supported はこの提供元にこの種類の対象が Buddy では無い（Outlook のカレンダー、Google のカテゴリ）。loaded 以外では一覧は空。
   */
  status: 'loaded' | 'rejected' | 'unavailable' | 'not_supported';
  categories: ConnectionCategoryOption[];
}
/**
 * Outlook の既存のカテゴリ 1 件（表示だけ。ADR 0072 の display_only、ADR 0145）。カテゴリの付与はしない。
 */
export interface ConnectionCategoryOption {
  category_id: string;
  display_name: string;
  /**
   * Outlook のカテゴリの色の名前（preset0 など）。無ければ null。
   */
  color: string | null;
}
/**
 * 配置のエンジンの格子のマス（UI-06、ADR 0032）。12 列で、列・行は 1 から。column + span − 1 が 12 を超えないこと（意味の検査）。ピクセル・座標は持たない。ユーザーの置き場所と、ユーザーの操作の置く先に使う。
 */
export interface CanvasCell {
  column: number;
  row: number;
  span: number;
  rows: number;
}
/**
 * 画面に出す操作（B04-05、ADR 0031）。ref は main が操作ごとに作る参照で、操作 ID・内容版・hash・provider の受領 ID を含めない。allowed_actions は表示補助で、実行時の認可ではない。
 */
export interface DesktopOperationEntry {
  ref: Id;
  operation_kind: OperationKind;
  state:
    | 'awaiting_approval'
    | 'approved'
    | 'preparing'
    | 'dispatching'
    | 'reconciling'
    | 'succeeded'
    | 'unknown_held'
    | 'not_executed'
    | 'cancelled'
    | 'superseded';
  approval_state: 'none' | 'valid' | 'revoked' | 'expired';
  allowed_actions: ('preview' | 'approve' | 'cancel' | 'reconcile' | 'retry')[];
  result: ('confirmed_success' | 'confirmed_not_executed' | 'unknown') | null;
  state_revision: StateRevision;
  /**
   * 承認・取消の命令を送ったが、中枢に届いたか確かめられていない（結果不明）。操作の状態が進むまで、同じ命令を自動で送り直さず、画面からも送らせない。
   */
  delivery_unknown: boolean;
  /**
   * 一覧の行の見出しにする内容の 1 行（用事の題名・メールの件名など）。main が承認表示の準備で読んだ値で、イベント・スナップショットには入れない。読めていなければ null（画面は操作の種類を見出しにする）。
   */
  headline: string | null;
  /**
   * 見出しの補足（期限・宛先・ラベルの変更など）。
   */
  detail: string | null;
}
/**
 * 状態の層の確認の一覧に出す予算の確認（B07-05、ADR 0039）。ref は main が項目ごとに作る参照で、承認 ID・予算の要求 ID・予約 ID・予約の版・照合値を含めない。kind: overage_approval は超過枠の個別の承認（max_liability は承認する依頼の M、overage_remaining は承認を求めた時点の超過枠の残り、expires_at は承認の期限。actual_gross は null）、overrun_review は M 超過の確認（actual_gross は記録した実費、max_liability は M。overage_remaining・expires_at は null）、manual_settlement は不明な費用の手での精算（max_liability は保持している M。actual_gross・overage_remaining・expires_at は null で、本人が実費を入力する）。金額は本人の設定に基づく実行時の値で、契約・fixture・撮影には合成の通貨 XTS だけを使う。 origin・profile_id・occurred_at は、同じ月・枠・金額の項目を本人が見分けるための表示用の値で、依頼の本文は含めない。
 */
export interface DesktopBudgetEntry {
  ref: Id;
  kind: 'overage_approval' | 'overrun_review' | 'manual_settlement';
  pool_id: BudgetPoolId;
  budget_month: YearMonth;
  /**
   * 処理の起点（本人の依頼・自動の解析など。表示の用途）。中枢が記録していなければ null。
   */
  origin: BudgetOrigin | null;
  /**
   * 予約したモデルの名前（profile の ID。表示用）。承認待ちには記録がないので null。
   */
  profile_id: ProfileId | null;
  /**
   * 対象が発生した日時（承認は求めた時刻、予約は受け付けた時刻）。本人が同じ金額・同じ枠の項目を見分けるために出す。中枢が記録していなければ null。
   */
  occurred_at: UtcTime | null;
  /**
   * 表示が重なる項目（同じ種類・枠・月・金額・用途・モデルの名前・発生した分）の中での順番。受付の時刻（ミリ秒）の順に数え、同じ時刻なら内部の参照の順で決める。重ならない項目は null。一覧・読み上げの名前・確認のダイアログで同じ言い方（「同じ時刻の 2 件のうち 1 件目」）にして、本人が項目を取り違えないようにする。
   */
  ordinal: {
    position: number;
    of: number;
  } | null;
  max_liability: Money;
  overage_remaining: Money | null;
  actual_gross: Money | null;
  expires_at: UtcTime | null;
  /**
   * 決定・確認・精算の命令を送ったが、中枢に届いたか確かめられていない（結果不明）。次の利用状況の読み取りで解くまで、同じ命令を自動で送り直さず、画面からも送らせない。
   */
  delivery_unknown: boolean;
}
/**
 * 画面に出す記録しない会話の独立した確認 1 件（ADR 0197、U503）。ref は main が確認ごとに作る参照で、確認の ID・内容版・内容の hash・操作の ID・区切りの世代を含めない。何をどう変えるか（どのメールのラベルを付ける・外すか）だけを出す。
 */
export interface DesktopPrivateConfirmationEntry {
  ref: Id;
  service: 'mock' | 'gmail' | 'microsoft_graph';
  account_label: string | null;
  target: {
    subject: string | null;
    sender: string | null;
    received_at: string | null;
  } | null;
  /**
   * @maxItems 100
   */
  labels_add: string[];
  /**
   * @maxItems 100
   */
  labels_remove: string[];
  /**
   * 口座の表示名と対象のメール（件名か差出人）を確認できたか。できなければ画面は承認を出さない（断るだけ。通常の承認と同じ）。
   */
  approvable: boolean;
  /**
   * 承認・断るを送ったが結果が分からない。一覧を読み直すまで、同じ確認から送らせない（自動では送り直さない）。
   */
  delivery_unknown: boolean;
}
/**
 * 画面に出す承認待ちの申請（B03-06、ADR 0026）。ref は main が一覧ごとに作る参照で、申請 ID・コード・秘密を含めない。
 */
export interface DesktopClaimEntry {
  ref: Id;
  device_name: string;
  platform: DevicePlatform;
  claimed_at: UtcTime;
  expires_at: UtcTime;
  claim_check: PairingClaimCheck;
}
/**
 * 画面に出す登録済みの端末（B03-06、ADR 0026）。ref は失効できる端末（この端末・失効済みでない）だけにある main の参照で、端末 ID・トークンを含めない。
 */
export interface DesktopDeviceEntry {
  ref: Id | null;
  device_name: string;
  platform: DevicePlatform;
  hub_local: boolean;
  this_device: boolean;
  registered_at: UtcTime;
  last_seen_at: UtcTime | null;
  revoked_at: UtcTime | null;
}
/**
 * 中枢の画面に出すワンタイムコードと中枢の証明書の指紋（B03-06、ADR 0026）。コードは本人が登録する端末に入力するための表示で、中枢の画面の端末の画面にだけ返す（申請の一覧・端末の一覧・ログには出さない）。hub_endpoint は端末で入力する中枢の宛先（表示用）。
 */
export interface DesktopPairingSession {
  pairing_code: string;
  certificate_fingerprint: Hash;
  expires_at: UtcTime;
  hub_endpoint: HubEndpoint;
}
/**
 * 中枢の画面の「自宅のネットワーク」（B03-08、ADR 0022）。registration は中枢の登録（未登録は null）。observation はこのマシンが今つながっているネットワークの伏せた表示で、読み取れなかった（失敗・時間切れ・どの要素も取れない）ときは null。MAC・SSID の生の値とその HMAC を含めない。
 */
export interface DesktopHomeView {
  registration: HomeRegistration | null;
  observation: DesktopHomeObservation | null;
}
/**
 * このマシン（中枢）が今つながっているネットワークの指紋の伏せた表示（B03-08）。ゲートウェイの MAC は最後の 2 組だけ、サブネットはそのまま、SSID は先頭の 1 文字と文字数だけ。取れない要素は null。ref は登録に使う main の参照で、ゲートウェイの MAC とサブネットの両方が取れたときだけある。ssid_unavailable_reason は SSID が取れない理由（redacted は OS の位置情報の許可がなく伏せられた、ambiguous は無線の接続口が複数、unavailable はそれ以外・有線）で、SSID が取れたときは null。
 */
export interface DesktopHomeObservation {
  ref: Id | null;
  collected_at: UtcTime;
  gateway_mac_tail: string | null;
  subnet: HomeSubnet | null;
  ssid_hint: DesktopSsidHint | null;
  ssid_unavailable_reason: ('redacted' | 'ambiguous' | 'unavailable') | null;
}
/**
 * SSID の伏せた表示（B03-08）。length は文字数（Unicode のコードポイントの数）。first は先頭の 1 文字で、SSID が 3 文字以下なら null（短い SSID は先頭の文字で大半が分かるため、文字数だけを出す）。
 */
export interface DesktopSsidHint {
  first: string | null;
  length: number;
}
/**
 * 発言への文字の結果（B04-05、ADR 0031）。main が中枢の TurnResponse から作る表示用の値で、会話・発言・依頼・入力の ID と item_refs の ID を含めない。予定の照会は件数だけ（本文は開いたときに許可範囲内で取得する設計で、B04 にその経路はない）、承認が要る操作は operation_ref（desktop.operation_preview に渡す参照）で指す。
 */
export interface DesktopTurnResult {
  status: 'answered' | 'clarification' | 'background' | 'session_control';
  reply_text: string | null;
  result: {
    kind: ResultViewKind;
    /**
     * 利用者に見せる状態（設計 01 いつも見える状態 D15）。内部の理由コードや API 名は見せない。
     */
    status:
      | 'ready'
      | 'needs_review'
      | 'confirming_input'
      | 'budget_held'
      | 'preparing'
      | 'reconciling'
      | 'unknown_result'
      | 'partial_success';
    intent: IntentName;
    event_count: number;
    overlap_count: number;
    more_count: number;
    operation_ref: Id | null;
  } | null;
  /**
   * status が session_control のときの操作（それ以外は省略か null）。LLM を呼ばずに照合表で決めた値で、画面・端末は同じ操作をボタンと同じ処理で行う。
   */
  session_control?: SessionControlAction | null;
  /**
   * 保存モードの食い違いの印（UI-05 の段階 6、ADR 0189、U477）。recorded_while_private_shown は、送る時点で画面が記録しないと表示していたのに、中枢が記録しない区切りでない区切りで受けた（発言は記録された）こと。main が流れへの発言の応答の区切りの保存モードと、送る前の表示の値を比べて付ける。segment_kept_private は、区切りの指示（session_control が start_new_segment）を記録しない区切りの間に受けたため、中枢が新しい区切りを始めなかったこと（UI-05 の段階 2-ii、ADR 0205）。main が流れへの発言の応答の区切りの保存モードで付ける。食い違いがなければ省略する。
   */
  storage_notice?: 'recorded_while_private_shown' | 'segment_kept_private';
}
/**
 * 承認画面に出す確定した変更の内容（設計 01 承認画面の必須内容。B04-05、ADR 0031）。main が中枢の OperationPreview から作る表示用の値で、preview_id・content_hash・state_revision・アカウント ID・操作 ID を含めない（main が preview_ref の裏に持つ）。service は変更先（buddy は Buddy 内の用事）、target は対象（メールの ID・用事の一覧）。
 */
export interface DesktopOperationPreview {
  preview_ref: Id;
  operation_kind: OperationKind;
  service: 'mock' | 'gmail' | 'microsoft_graph' | 'buddy';
  target: string | null;
  fields: {
    field:
      | 'labels_add'
      | 'labels_remove'
      | 'draft_to'
      | 'draft_cc'
      | 'draft_subject'
      | 'draft_body'
      | 'task_title'
      | 'task_due'
      | 'task_body';
    values: string[];
  }[];
  /**
   * 口座の表示名（メールアドレスなど）。Buddy 内の用事は null。
   */
  account_label: string | null;
  /**
   * 対象のメールの件名・差出人・受信日時。読めない項目は null。
   */
  target_detail: {
    subject: string | null;
    sender: string | null;
    received_at: string | null;
  } | null;
  /**
   * 承認へ進めてよいか。外部変更で、口座の表示名と対象のメールの件名・差出人・受信日時がすべてそろわないときは false で、画面は承認を出さず、main も承認を送らない。
   */
  approvable: boolean;
}
/**
 * list の中身（UI-07）。rows は物のデータの参照（item_refs）と同じ順・同じ件数（意味の検査）。
 */
export interface CanvasContentList {
  component: 'list';
  /**
   * @maxItems 50
   */
  rows: CanvasContentListRow[];
}
/**
 * 用事・気づきの行（UI-07）。題名・期限・状態（open は未了、done は済み、attention は気づき）。
 */
export interface CanvasContentListRow {
  title: CanvasContentText;
  due_at: UtcTime | null;
  state: 'open' | 'done' | 'attention';
}
/**
 * table の中身（UI-07）。列は 8 まで、行は 50 まで。rows は item_refs と同じ順・同じ件数で、各行の cells の数は columns と同じ（意味の検査）。
 */
export interface CanvasContentTable {
  component: 'table';
  /**
   * @maxItems 8
   */
  columns:
    | []
    | [CanvasContentText]
    | [CanvasContentText, CanvasContentText]
    | [CanvasContentText, CanvasContentText, CanvasContentText]
    | [
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
      ]
    | [
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
      ]
    | [
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
      ]
    | [
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
      ]
    | [
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
        CanvasContentText,
      ];
  /**
   * @maxItems 50
   */
  rows: CanvasContentTableRow[];
}
/**
 * 表の 1 行（UI-07）。cells の数は columns と同じ（意味の検査）。
 */
export interface CanvasContentTableRow {
  /**
   * @maxItems 8
   */
  cells:
    | []
    | [CanvasContentCell]
    | [CanvasContentCell, CanvasContentCell]
    | [CanvasContentCell, CanvasContentCell, CanvasContentCell]
    | [
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
      ]
    | [
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
      ]
    | [
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
      ]
    | [
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
      ]
    | [
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
        CanvasContentCell,
      ];
}
/**
 * schedule_timeline の中身（UI-07）。時間の軸は 0 時からの分で day_start_minute から day_end_minute まで。events は item_refs と同じ順・同じ件数で、軸の範囲の中・開始が終了より前（意味の検査）。重なりは画面が位置で示す（決まった順に列を割り当てる）。
 */
export interface CanvasContentTimeline {
  component: 'schedule_timeline';
  day_start_minute: number;
  day_end_minute: number;
  /**
   * @maxItems 50
   */
  events: CanvasContentEvent[];
}
/**
 * 予定の 1 件（UI-07）。0 時からの分で開始と終了（開始が終了より前。意味の検査）。
 */
export interface CanvasContentEvent {
  title: CanvasContentText;
  start_minute: number;
  end_minute: number;
}
/**
 * mail_card の中身（UI-07）。差出人・件名・受信の時刻・ラベル。本文（body）は開いたときだけ（open_index の 1 通だけが非 null。ほかは null。意味の検査）。mails は item_refs と同じ順・同じ件数。
 */
export interface CanvasContentMail {
  component: 'mail_card';
  /**
   * @maxItems 50
   */
  mails: CanvasContentMailEntry[];
}
/**
 * メールの 1 通（UI-07）。差出人・件名・受信の時刻・ラベル。本文は開いた 1 通だけ（それ以外は null）。
 */
export interface CanvasContentMailEntry {
  from: CanvasContentText;
  subject: CanvasContentText;
  received_at: UtcTime;
  /**
   * @maxItems 5
   */
  labels:
    | []
    | [CanvasContentLabel]
    | [CanvasContentLabel, CanvasContentLabel]
    | [CanvasContentLabel, CanvasContentLabel, CanvasContentLabel]
    | [
        CanvasContentLabel,
        CanvasContentLabel,
        CanvasContentLabel,
        CanvasContentLabel,
      ]
    | [
        CanvasContentLabel,
        CanvasContentLabel,
        CanvasContentLabel,
        CanvasContentLabel,
        CanvasContentLabel,
      ];
  body: CanvasContentBody | null;
}
/**
 * compare の中身（UI-07）。2〜3 列を横に並べ、行ごとの値を比べる。各行の values の数は columns と同じ（意味の検査。参照の数とは結び付けない）。違いは画面が位置で示す（同じ値は 1 つにまとめ、違う値は列ごとに分ける）。
 */
export interface CanvasContentCompare {
  component: 'compare';
  /**
   * @maxItems 3
   */
  columns:
    | []
    | [CanvasContentText]
    | [CanvasContentText, CanvasContentText]
    | [CanvasContentText, CanvasContentText, CanvasContentText];
  /**
   * @maxItems 12
   */
  rows:
    | []
    | [CanvasContentCompareRow]
    | [CanvasContentCompareRow, CanvasContentCompareRow]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ]
    | [
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
        CanvasContentCompareRow,
      ];
}
/**
 * 見比べるの 1 行（UI-07）。values の数は columns と同じ（意味の検査）。
 */
export interface CanvasContentCompareRow {
  label: CanvasContentLabel;
  /**
   * @maxItems 3
   */
  values:
    | []
    | [CanvasContentCell]
    | [CanvasContentCell, CanvasContentCell]
    | [CanvasContentCell, CanvasContentCell, CanvasContentCell];
}
/**
 * progress の中身（UI-07）。進み具合（done / total）。done が total を超えない（意味の検査。参照の数とは結び付けない）。
 */
export interface CanvasContentProgress {
  component: 'progress';
  /**
   * @maxItems 12
   */
  steps:
    | []
    | [CanvasContentStep]
    | [CanvasContentStep, CanvasContentStep]
    | [CanvasContentStep, CanvasContentStep, CanvasContentStep]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ]
    | [
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
        CanvasContentStep,
      ];
}
/**
 * 進み具合の 1 つ（UI-07）。done が total を超えない（意味の検査）。
 */
export interface CanvasContentStep {
  label: CanvasContentText;
  done: number;
  total: number;
}
/**
 * chart の中身（UI-07）。棒（bar）と折れ線（line）の系列。値の数は x_labels と同じ（意味の検査）。画面は SVG を React で描き、系列を色だけでなく形（棒の模様・線の種類・印）と直接のラベルで分ける。
 */
export interface CanvasContentChart {
  component: 'chart';
  /**
   * @maxItems 24
   */
  x_labels: CanvasContentLabel[];
  /**
   * @maxItems 3
   */
  series:
    | []
    | [CanvasContentSeries]
    | [CanvasContentSeries, CanvasContentSeries]
    | [CanvasContentSeries, CanvasContentSeries, CanvasContentSeries];
}
/**
 * グラフの系列（UI-07）。棒（bar）か折れ線（line）。values の数は x_labels と同じ（意味の検査）。
 */
export interface CanvasContentSeries {
  label: CanvasContentLabel;
  mark: 'bar' | 'line';
  /**
   * @maxItems 24
   */
  values: CanvasChartValue[];
}
/**
 * source_list の中身（UI-07）。出典の題名と https の URL。sources は item_refs と同じ順・同じ件数。
 */
export interface CanvasContentSources {
  component: 'source_list';
  /**
   * @maxItems 50
   */
  sources: CanvasContentSource[];
}
/**
 * 出典の 1 件（UI-07）。題名と https の URL。
 */
export interface CanvasContentSource {
  title: CanvasContentText;
  url: CanvasContentUrl;
}
/**
 * text の中身（UI-07）。話の本体（プレーンテキスト）。1 回の答えにつき 1 つまで（キャンバスの意味の検査）。
 */
export interface CanvasContentPlain {
  component: 'text';
  text: CanvasContentBody;
}
/**
 * 気づきの画面に出す値（B11-05、ADR 0132。設計 01 気づき、11 §4）。見出しは画面が domain の orderCandidates で zone と fetched_at から分ける。
 */
export interface DesktopCandidateView {
  /**
   * 取得の状態。loaded は直近の読み取りが成功、stale は直近の読み取りに失敗して前に読めた値を出している、unavailable はこの世代でまだ読めていない（「候補なし」と区別する）。
   */
  fetch: 'loaded' | 'stale' | 'unavailable';
  /**
   * 最後に読めた一覧を中枢が並べた時刻（CandidateListResponse の as_of）。見出しの基準時刻にも使う。読めていなければ null。
   */
  fetched_at: UtcTime | null;
  /**
   * 最後に読めた一覧で中枢が使った本人のタイムゾーン。見出しと再通知の日時の解釈に使う（端末の OS のタイムゾーンで代用しない）。読めていなければ null。
   */
  zone: TimeZone | null;
  counts: CandidateStateCounts | null;
  entries: DesktopCandidateEntry[];
  /**
   * 件数の上限で一覧が切れた（中枢の next_cursor があった）。
   */
  truncated: boolean;
  /**
   * main が付ける一覧の通し番号。画面はこれより小さい番号の応答を反映しない（ADR 0026 と同じ）。
   */
  list_seq: number;
  /**
   * 気づきの OS 通知の入・切（ADR 0196）。中枢から読めたことがなければ null（「切」と区別する）。
   */
  alert: DesktopCandidateAlertView | null;
  /**
   * 行の auto_actions の元にした自動実行の一覧の取得の状態（ADR 0199。DesktopAutoActionView の fetch と同じ意味）。unavailable のとき、結び付いた操作はすべて auto_actions_unlisted に数える（「結果なし」と言わない）。
   */
  auto_action_fetch: 'loaded' | 'stale' | 'unavailable';
}
/**
 * 気づきの一覧の 1 行の表示用の値（B11-05、ADR 0132）。候補 ID・通知キー・依頼の版・根拠の版・期待する状態は main の中にだけ持ち、画面へ渡さない。
 */
export interface DesktopCandidateEntry {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  /**
   * 中枢が並べた順（0 から）。画面は見出しの中をこの順に並べる。
   */
  position: number;
  kind: 'schedule_overlap' | 'mail_deadline' | 'mail_reply' | 'research_done';
  state: 'new' | 'seen' | 'acted' | 'dismissed' | 'snoozed' | 'resolved';
  /**
   * 題（中枢の検査済み）。本文・件名・差出人は含めない。
   */
  title: string;
  deadline: Deadline;
  initial_import: boolean;
  /**
   * 本文・添付の一部は未読。
   */
  unread_partial: boolean;
  /**
   * 自動実行の操作が結び付いている（CandidateSnapshot の operation_ids が空でない）。操作 ID そのものは渡さない。
   */
  has_operations: boolean;
  /**
   * この候補に結び付いた自動実行のうち、自動実行の一覧（GET /v1/auto-actions）で読めた操作の行（ADR 0199）。参照（ref）は自動実行の欄と同じ main の参照で、取り消しは desktop.auto_action_undo にそのまま渡す。並びは自動実行の一覧の順。操作 ID・版は渡さない。
   */
  auto_actions: DesktopAutoActionEntry[];
  /**
   * 結び付いた操作のうち、自動実行の一覧に無い件数（まだ完了していない・止まった・一覧の上限の外・一覧を読めていない）。この欄では結果を確かめられない（ADR 0199）。
   */
  auto_actions_unlisted: number;
  /**
   * この候補への状態の変更の結果が分からない。次に一覧を読み直せるまで操作させない（自動では送り直さない）。
   */
  delivery_unknown: boolean;
}
/**
 * 自動実行した操作の 1 行の表示用の値（B13-05、ADR 0154）。操作 ID・state_revision・方針の版・取り消しの対象の内容版は main の中にだけ持ち、画面へ渡さない。本文は中枢も返さない。
 */
export interface DesktopAutoActionEntry {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  /**
   * 中枢が並べた順（0 から）。
   */
  position: number;
  kind:
    | 'create_task'
    | 'create_note'
    | 'label_mail'
    | 'draft_reply'
    | 'create_event';
  completed_at: UtcTime;
  undo_state:
    | 'available'
    | 'target_changed'
    | 'expired'
    | 'in_progress'
    | 'undone'
    | 'unavailable';
  undo_deadline: UtcTime;
  /**
   * この操作の取り消しの結果が分からない。次に一覧を読み直せるまで取り消させない（自動では送り直さない）。
   */
  delivery_unknown: boolean;
}
/**
 * 気づきの欄の「OS の通知」の表示用の値（ADR 0196）。設定の版は main が持ち、画面へは渡さない。
 */
export interface DesktopCandidateAlertView {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  os_notification: 'on' | 'off';
}
/**
 * 気づきの「根拠を見る」の表示用の値（ADR 0201）。未確認（unconfirmed）・変わった（changed）のときは引用を空、未読と抄録を null に縛る（根拠を確かめていない値を出さない）。候補 ID・元情報の ID・版・位置は main が持ち、画面へは渡さない。根拠を確かめられないときは未確認として示し、推測で埋めない。
 */
export interface DesktopCandidateEvidenceView {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  /**
   * confirmed: 中枢が許可範囲から取り直し、根拠が今も有効だった。unconfirmed: 根拠を確かめられなかった（取り直せない・接続や鍵が使えない・記録しない会話の間・応答が読めない）。状態は変えていない。changed: 根拠の元が新しい版になった・取得範囲から外れた・消えた・重複が解消したなど、根拠か気づきの状態が変わった（main は一覧を読み直した）。今の根拠は確かめていない。
   */
  status: 'confirmed' | 'unconfirmed' | 'changed';
  /**
   * confirmed のときだけ、中枢が照合できた根拠の引用（予定の重複は予定の題、メールは控えた位置の引用）。照合できたものが無ければ空。ほかの状態では空。main・画面は保存しない。
   *
   * @maxItems 8
   */
  quotes:
    | []
    | [string]
    | [string, string]
    | [string, string, string]
    | [string, string, string, string]
    | [string, string, string, string, string]
    | [string, string, string, string, string, string]
    | [string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string];
  /**
   * confirmed のときだけ、根拠の元情報に未読の部分があるか。ほかの状態では null。
   */
  unread: boolean | null;
  /**
   * confirmed のときだけ、候補を作ったときの抄録（200 文字以内）。ほかの状態では null。
   */
  excerpt: string | null;
}
/**
 * 連携の接続の画面に出す値（B08-02 P3・B09-05、ADR 0142。設計 01 接続・端末）。
 */
export interface DesktopProviderConnectionsView {
  /**
   * 取得の状態。loaded は直近の読み取りが成功、stale は直近の読み取りに失敗して前に読めた値を出している、unavailable はこの世代でまだ読めていない（「接続なし」と区別する）。
   */
  fetch: 'loaded' | 'stale' | 'unavailable';
  entries: DesktopConnectionEntry[];
  /**
   * main が付ける一覧の通し番号。画面はこれより小さい番号の応答を反映しない（ADR 0026 と同じ）。
   */
  list_seq: number;
}
/**
 * 連携の接続 1 件の、画面に出す値（B08-02 P3・B09-05、ADR 0142・0145。設計 01 接続・端末、04 接続・権限／取得する対象）。接続 ID・permission_revision・scope_revision は main が持ち、画面へ出さない。
 */
export interface DesktopConnectionEntry {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  provider: ConnectionProvider;
  status: 'active' | 'needs_reauth' | 'needs_attention' | 'disconnected';
  access: 'read' | 'read_write';
  /**
   * OAuth で許可された権限（表示用）。取得範囲はこの権限より Buddy 側の対象で狭める（設計 04 接続・権限）。
   */
  granted_scopes: string[];
  targets: ConnectionTargets1;
  /**
   * Microsoft の接続だけ。アカウント種別・委任・拒否の理由・カテゴリの扱い（設計 04 接続・権限、ADR 0072）。Google の接続では null。
   */
  graph_account: GraphAccountState | null;
  /**
   * この世代で中枢から読んだ選べる対象（ADR 0145）。まだ読んでいなければ null。
   */
  discovery: DesktopConnectionDiscovery | null;
  /**
   * この接続への取得範囲の変更の結果が分からなかった（自動では送り直さない）。一覧を取り直すまで変更させない。
   */
  delivery_unknown: boolean;
}
/**
 * 本人が選んだ取得対象と、取得範囲を狭める設定（設計 04 取得する対象、J13・J16、D5、ADR 0087）。新しいカレンダー・フォルダーを見つけても自動で追加しない。期間とサイズの項目は設計の初期値を上限とし、上限を超える値を契約で拒否する。OAuth の権限より狭い範囲を Buddy 側で検査する。
 */
export interface ConnectionTargets1 {
  calendar_ids: string[];
  mail_container_ids: string[];
  attachment_kinds: ('pdf' | 'text')[];
  /**
   * メールを遡る日数。設計の初期値 90 日が上限で、狭くだけできる。
   */
  mail_lookback_days: number;
  /**
   * カレンダーを遡る日数。設計の初期値 30 日が上限。
   */
  calendar_past_days: number;
  /**
   * カレンダーの先の日数。設計の初期値 90 日が上限。
   */
  calendar_future_days: number;
  /**
   * 添付 1 件のバイト数の上限。設計の初期値 10MB（10,000,000 バイト）が上限。
   */
  attachment_max_bytes: number;
}
/**
 * 画面に出す選べる対象（ADR 0145）。中枢の ConnectionTargetDiscovery から接続 ID と提供元を除いたもの（提供元は行が持つ）。
 */
export interface DesktopConnectionDiscovery {
  calendars: ConnectionTargetOptionList;
  mail_containers: ConnectionTargetOptionList;
  categories: ConnectionCategoryList;
}
/**
 * 自動実行の一覧と安全停止の状態の表示用の値（B13-05、ADR 0154。設計 03 取り消しと安全停止、J12）。
 */
export interface DesktopAutoActionView {
  /**
   * 取得の状態。loaded は直近の読み取りが成功、stale は直近の読み取りに失敗して前に読めた値を出している、unavailable はこの世代でまだ読めていない（「自動実行なし」と区別する）。
   */
  fetch: 'loaded' | 'stale' | 'unavailable';
  /**
   * 最後に一覧を読めた時刻（main の時計）。経過の表示の基準にも使う。読めていなければ null。
   */
  fetched_at: UtcTime | null;
  /**
   * 最後に読めた安全停止の状態。読めていなければ null（「動いている」と見せない）。
   */
  safety: DesktopSafetyView | null;
  entries: DesktopAutoActionEntry[];
  /**
   * main が付ける一覧の通し番号。画面はこれより小さい番号の応答を反映しない（ADR 0026 と同じ）。
   */
  list_seq: number;
}
/**
 * 安全停止の状態の表示用の値（B13-05、ADR 0154）。safety_revision と自動承認の件数は main の中にだけ持つ。
 */
export interface DesktopSafetyView {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  state: 'running' | 'stopped';
  stop_reason:
    | (
        | 'rate_exceeded'
        | 'same_target_repeated'
        | 'compensation_failures'
        | 'restored_from_backup'
      )
    | null;
  stopped_at: UtcTime | null;
}
/**
 * 家計簿の表示用の値（ADR 0162）。月ごとの合計と、1 か月の記録と集計。記録の ID・内容版・出所の識別子は含めない。
 */
export interface DesktopHouseholdView {
  /**
   * 取得の状態。loaded は直近の読み取りが成功、stale は直近の読み取りに失敗して前に読めた値を出している、unavailable はこの世代でまだ読めていない（「記録なし」と区別する）。
   */
  fetch: 'loaded' | 'stale' | 'unavailable';
  /**
   * 最後に読めた時刻（main の時計）。読めていなければ null。
   */
  fetched_at: UtcTime | null;
  /**
   * 中枢が本人のタイムゾーンで決めた今月。読めていなければ null。
   */
  current_month: YearMonth | null;
  /**
   * 今月から 11 か月前までの月ごとの合計（新しい月から）。読めていなければ空。
   *
   * @maxItems 12
   */
  months:
    | []
    | [HouseholdMonthTotals]
    | [HouseholdMonthTotals, HouseholdMonthTotals]
    | [HouseholdMonthTotals, HouseholdMonthTotals, HouseholdMonthTotals]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ]
    | [
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
        HouseholdMonthTotals,
      ];
  /**
   * 記録を出している月。読めていなければ null。
   */
  month: YearMonth | null;
  entries: DesktopHouseholdEntry[];
  /**
   * 記録を出している月の集計。読めていなければ null。
   */
  summary: HouseholdMonthSummary | null;
  /**
   * 記録を出している月の、復号できなかった記録の数（集計に入れていない）。
   */
  unreadable: number;
  /**
   * 一度に読む件数の上限で記録を切ったか（月ごとの合計か、出している月）。
   */
  truncated: boolean;
  /**
   * main が付ける通し番号。画面はこれより小さい番号の応答を反映しない（ADR 0026 と同じ）。
   */
  list_seq: number;
  /**
   * カードの利用通知メールの取り込みの入・切（ADR 0163）。読めていなければ null（入・切を推測で見せない）。設定の版は main の中にだけ持つ。
   */
  mail_intake: ('on' | 'off') | null;
  /**
   * レシートの写真を外部のモデルの画像の読み取りへ送る設定（ADR 0177）。読めていなければ null。
   */
  receipt_reading: HouseholdReceiptReadingState | null;
  /**
   * 分類ごとの予算（ADR 0166）。読めていなければ null。予算の版は main の中にだけ持つ。
   */
  budget: {
    /**
     * @maxItems 18
     */
    items:
      | []
      | [HouseholdBudgetItem]
      | [HouseholdBudgetItem, HouseholdBudgetItem]
      | [HouseholdBudgetItem, HouseholdBudgetItem, HouseholdBudgetItem]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ]
      | [
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
          HouseholdBudgetItem,
        ];
    total_budget_yen: number;
  } | null;
  /**
   * 定期の支出と固定費の目安（ADR 0165）。読めていなければ null。
   */
  recurring: HouseholdRecurringSummary | null;
  /**
   * 記録を出している月の請求予定（ADR 0176）。支出の合計とは別に見せる。行ごとに消す操作の参照を付ける（ADR 0179）。読めていなければ null。
   */
  bills: DesktopHouseholdBills | null;
  /**
   * この世代で最後に行った書き出しの取り込みの結果（ADR 0164）。まだなければ null。
   */
  last_import: {
    /**
     * done は全部の行を送れた、stopped は途中で中枢に送れなくなった（取り込み直せば記録済みの行は増えない）、unreadable はファイルを読めなかった（形が違う・見出しが足りない・大きすぎる）。
     */
    outcome: 'done' | 'stopped' | 'unreadable';
    created: number;
    duplicate: number;
    matched: number;
    rejected: number;
    /**
     * ファイルの中で取り込まなかった行（集計から外した行・金額 0・読めない行）の数。
     */
    skipped: number;
    rules_learned: number;
  } | null;
  /**
   * この世代で最後に行った家計の記録の CSV への書き出しの結果（ADR 0172）。まだなければ null。保存先のパス・ファイルの中身は入れない。
   */
  last_export: {
    /**
     * saved は本人が選んだ場所へ書けた、incomplete は打ち切られた月か読めない記録があったのでファイルを作らなかった、read_failed は月を読めなかった（接続の失敗・形の違う応答・記録の不整合）のでファイルを作らなかった、write_failed は保存先へ書けず、新しく作った書きかけのファイルを消した、write_failed_unchanged は保存先を開けず、何も作らず何も変えなかった（すでにあるファイルはそのまま）、write_failed_left は保存先へ書けず、書きかけのファイルが残っているか、選んだファイルの中身が不完全になっているか、保存先の状態を確かめられない（消せなかった・すでにあるファイルを上書きの途中・保存の処理の例外）、link_refused は保存先がシンボリックリンクなので何も書かなかった。本人が保存先を選ばずにやめたときは結果を残さない（null）。
     */
    outcome:
      | 'saved'
      | 'incomplete'
      | 'read_failed'
      | 'write_failed'
      | 'write_failed_unchanged'
      | 'write_failed_left'
      | 'link_refused';
    /**
     * 読めた月の数。
     */
    months: number;
    /**
     * ファイルに書いた（書けた以外ではファイルに入れるはずだった）記録の数。
     */
    entries: number;
    /**
     * 件数の上限で切られていた月の数。
     */
    truncated_months: number;
    /**
     * 復号できなかった記録の数（読めた月の合計）。
     */
    unreadable: number;
  } | null;
}
/**
 * 家計の記録 1 行の表示用の値（ADR 0162）。記録の ID・内容版は main の中にだけ持ち、画面へ渡さない。
 */
export interface DesktopHouseholdEntry {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  /**
   * 中枢が並べた順（0 から。利用した日・時刻の新しい順）。
   */
  position: number;
  source_kind: 'mail_notice' | 'csv_import' | 'manual';
  direction: HouseholdDirection;
  amount_yen: number;
  occurred_on: string;
  occurred_time: string | null;
  category: HouseholdCategoryId;
  merchant: string | null;
  memo: string | null;
  payment: string | null;
  /**
   * この記録の変更・削除の結果が分からない。次に読み直せるまで操作させない（自動では送り直さない）。
   */
  delivery_unknown: boolean;
}
/**
 * 記録を出している月の請求予定の表示用の値（ADR 0176・0179）。中枢の HouseholdMonthBills から請求予定の ID と内容版を除き、行ごとに参照を付けた形。並び・合計は、中枢の応答を契約で確かめた値をそのまま写す。
 */
export interface DesktopHouseholdBills {
  /**
   * 中枢が並べた順（引き落とし日の早い順）。
   *
   * @maxItems 100
   */
  items: DesktopHouseholdBill[];
  total_yen: number;
  unreadable: number;
  truncated: boolean;
}
/**
 * 請求予定 1 行の表示用の値（ADR 0179）。請求予定の ID・内容版は main の中にだけ持ち、画面へ渡さない。
 */
export interface DesktopHouseholdBill {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  issuer: string;
  amount_yen: number;
  due_on: string;
  /**
   * この請求予定を消した結果が分からない。次に読み直せるまで操作させない（自動では送り直さない）。
   */
  delivery_unknown: boolean;
}
/**
 * 忘却の画面（UI-10、ADR 0183）の表示用の値。左の記憶の一覧、右の計画、下の確認の帯の材料。
 */
export interface DesktopMemoryView {
  /**
   * 取得の状態（DesktopAutoActionView と同じ意味。「記憶なし」と区別する）。
   */
  fetch: 'loaded' | 'stale' | 'unavailable';
  fetched_at: UtcTime | null;
  /**
   * 忘却の操作を使えるか。closed は中枢の一覧が公開ゲートの閉を返した、unavailable は中枢が計画・実行に 503 を返した（理由は区別しない）か一覧を読めていない。open 以外の間、画面は計画・実行の操作を無効にする。
   */
  forget: 'open' | 'closed' | 'unavailable';
  truncated: boolean;
  /**
   * @maxItems 1000
   */
  entries: DesktopMemoryEntry[];
  plan: DesktopForgetPlanView | null;
  result: DesktopForgetResultView | null;
  /**
   * main が付ける一覧の通し番号。画面はこれより小さい番号の応答を反映しない。
   */
  list_seq: number;
  /**
   * 保存してよい記憶の種類の設定（ADR 0191）。中枢から読めたことがなければ null（「何も許可していない」と区別する）。
   */
  settings: DesktopMemorySettingsView | null;
}
/**
 * 忘却の画面の記憶の 1 行（UI-10、ADR 0183）。記憶 ID の代わりに main が作る参照（ref）を持つ。
 */
export interface DesktopMemoryEntry {
  ref: Id;
  kind: MemoryKind;
  origin: 'auto_extraction' | 'explicit_request';
  text: string;
  status: 'active' | 'review_pending';
  created_at: UtcTime;
  review_at: UtcTime;
  delete_at: UtcTime | null;
  /**
   * 由来の種類ごとの件数（発言・元情報・別の記憶）。由来の ID・元サービスの生の ID・HMAC は出さない（UI-10、ADR 0183）。
   */
  source_counts: {
    turn: number;
    source_item: number;
    memory: number;
  };
}
/**
 * 忘却の計画の表示用の値（UI-10、ADR 0180・0183）。中枢の ForgetPlanView から、計画 ID・記憶 ID・指示 ID・操作 ID を main の参照・件数に置き換えた形（指示は参照と本文と範囲。ADR 0185）。計画を作ったのは中枢で、画面は見せて確認を返すだけ。
 */
export interface DesktopForgetPlanView {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  target_ref: string;
  /**
   * 忘却台帳の世代（設計 03、08 §1・§6）。
   */
  forgetting_generation: string;
  expires_at: UtcTime;
  removed: {
    /**
     * @minItems 1
     * @maxItems 13
     */
    counts:
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ];
    /**
     * 消える記憶のうち、一覧にある行の参照。
     *
     * @maxItems 1000
     */
    memory_refs: Id[];
    /**
     * 消える記憶のうち、一覧にない（上限で切った・一覧の後に増えた）ものの数。
     */
    unlisted_memory_count: number;
    /**
     * 消える本人の指示（U112）の本文と参照（U433、ADR 0185）。指示 ID は出さない。
     *
     * @maxItems 1000
     */
    directives: {
      /**
       * B00初版のランダムUUID v4。認証情報ではない。
       */
      ref: string;
      scope: 'this_time' | 'from_now_on';
      /**
       * 指示の本文。null は中枢が本文を読めなかった指示（それでも一緒に消える）。
       */
      text: string | null;
    }[];
  };
  kept: {
    /**
     * 残る操作の状態（送出禁止の印だけを付け、状態・承認・試行は変えない）。操作 ID は出さない。
     *
     * @maxItems 1000
     */
    operation_states: (
      | 'awaiting_approval'
      | 'approved'
      | 'preparing'
      | 'dispatching'
      | 'reconciling'
      | 'unknown_held'
      | 'not_executed'
      | 'unknown'
    )[];
    lineage_only: number;
  };
  blocked_source_count: number;
}
/**
 * 最後に実行した忘却の結果（UI-10、ADR 0183）。消えた記憶の本文は持たない。
 */
export interface DesktopForgetResultView {
  /**
   * forgotten は中枢が忘却を適用した。outcome_unknown は送ったが結果が分からない（消えたかもしれない。自動では送り直さない）。
   */
  outcome: 'forgotten' | 'outcome_unknown';
  /**
   * 計画で消える物の件数の合計（見せた計画の値）。
   */
  removed_total: number;
  at: UtcTime;
}
/**
 * 忘却の画面の上の「保存してよい記憶の種類」の欄の表示用の値（ADR 0191）。設定の版は main が持ち、画面へは渡さない。
 */
export interface DesktopMemorySettingsView {
  /**
   * B00初版のランダムUUID v4。認証情報ではない。
   */
  ref: string;
  /**
   * @maxItems 6
   */
  allowed_kinds:
    | []
    | [MemoryKind]
    | [MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind];
}
/**
 * 画面へ渡すキャンバスの今の記述（ADR 0032）。main が中枢から取り、形式（CanvasDocument）と意味（domain）の検査を通してから、参照を不透明な参照に置き換えて渡す。ロック・切断・世代の変化では渡した記述を捨てる（canvas を null にして通知する）。
 */
export interface DesktopCanvasView {
  canvas_revision: CanvasRevision;
  /**
   * @maxItems 48
   */
  items: DesktopCanvasItem[];
  /**
   * @maxItems 24
   */
  reading_order: CanvasItemId[];
  /**
   * ユーザーの置き場所（UI-06）。省略は空と同じ（UI-05 までの記述との互換）。
   *
   * @maxItems 24
   */
  user_pins?: CanvasUserPin[];
}
/**
 * 画面へ渡すキャンバスの物（ADR 0032）。CanvasItem と同じ項目で、データの参照だけを不透明な参照にする。説明文の項目・承認・停止・取消の操作を持たない。見出しはプレーンテキストとしてだけ描く。
 */
export interface DesktopCanvasItem {
  item_id: CanvasItemId;
  kind: CanvasItemKind;
  component: CanvasComponent;
  heading: CanvasHeading;
  emphasis: CanvasEmphasis;
  group: CanvasGroupId | null;
  /**
   * @maxItems 4
   */
  relations:
    | []
    | [CanvasRelation]
    | [CanvasRelation, CanvasRelation]
    | [CanvasRelation, CanvasRelation, CanvasRelation]
    | [CanvasRelation, CanvasRelation, CanvasRelation, CanvasRelation];
  grid: CanvasGrid;
  placement: CanvasPlacement;
  data: DesktopCanvasData;
}
/**
 * ほかの物との関係（ADR 0032）。compare は見比べる、sequence は target の次、detail_of は target の詳細。関係はレイアウトで見せ、説明文にしない。
 */
export interface CanvasRelation {
  kind: 'compare' | 'sequence' | 'detail_of';
  target: CanvasItemId;
}
/**
 * 12 列の格子のヒント（ADR 0032）。column + span − 1 が 12 を超えないこと（意味の検査）。ピクセル・座標・画面の大きさは持たない。最後の配置は配置のエンジンが決める。
 */
export interface CanvasGrid {
  column: number;
  span: number;
  rows: number;
}
/**
 * 画面へ渡す物のデータ（ADR 0032）。CanvasData と同じ上限で、参照の ID だけを不透明な参照にする。本文・説明文を持たない。
 */
export interface DesktopCanvasData {
  /**
   * @maxItems 50
   */
  item_refs: DesktopCanvasRef[];
  more_count: number;
}
/**
 * 画面へ渡す表示対象の参照（ADR 0032）。中枢の識別子（予定・メールの ID など）を main の中に持ち、画面には main が作った不透明な参照だけを渡す。ref は中枢の識別子から作らず、同じ世代の中では同じ物の同じ対象に同じ参照を保ち（配置だけが変わった版で画面の本文を取り直さないため）、世代が進むと作り直す。
 */
export interface DesktopCanvasRef {
  kind: string;
  ref: Id;
}
/**
 * ユーザーが動かした・大きさを変えた物の置き場所（UI-06、ADR 0032）。配置のエンジンはこのマスにそのまま置く。AI の束がその物を動かす（move）・閉じる・置き直す（relayout）・棚へ移すと消える（AI が優先）。見える物だけが持ち、1 つの物に 1 つ（意味の検査）。
 */
export interface CanvasUserPin {
  item_id: CanvasItemId;
  cell: CanvasCell;
}
/**
 * キャンバスの今の記述（ADR 0032）。見える物（placement が canvas）は 24 個まで、棚を含めて 48 個まで。reading_order は見える物をちょうど 1 回ずつ含む（意味の検査）。 user_pins はユーザーの置き場所（UI-06）。
 */
export interface CanvasDocument {
  canvas_revision: CanvasRevision;
  /**
   * @maxItems 48
   */
  items: CanvasItem[];
  /**
   * @maxItems 24
   */
  reading_order: CanvasItemId[];
  /**
   * ユーザーの置き場所（UI-06）。省略は空と同じ（UI-05 までの記述との互換）。
   *
   * @maxItems 24
   */
  user_pins?: CanvasUserPin[];
}
/**
 * キャンバスに置く物（ADR 0032）。宣言的な記述だけで、説明文の項目（description・note・caption など）を持たない。承認・停止・取消の操作を持たない。
 */
export interface CanvasItem {
  item_id: CanvasItemId;
  kind: CanvasItemKind;
  component: CanvasComponent;
  heading: CanvasHeading;
  emphasis: CanvasEmphasis;
  group: CanvasGroupId | null;
  /**
   * @maxItems 4
   */
  relations:
    | []
    | [CanvasRelation]
    | [CanvasRelation, CanvasRelation]
    | [CanvasRelation, CanvasRelation, CanvasRelation]
    | [CanvasRelation, CanvasRelation, CanvasRelation, CanvasRelation];
  grid: CanvasGrid;
  placement: CanvasPlacement;
  data: CanvasData;
}
/**
 * 物が見せるデータの参照（ADR 0032）。50 件まで、残りは more_count（50 件に満たないときは 0。意味の検査）。本文・説明文を持たない。
 */
export interface CanvasData {
  /**
   * @maxItems 50
   */
  item_refs: CanvasDataRef[];
  more_count: number;
}
/**
 * 表示する対象の参照（ResultView の item_refs と同じ考え）。本文は開いたときに許可範囲内で取得する。
 */
export interface CanvasDataRef {
  kind: string;
  id: Id;
}
/**
 * 1 回の答えのキャンバスの変更（ADR 0032）。操作は 12 個まで。reading_order は適用した後の見える物の読む順で、見える物をちょうど 1 回ずつ含む（意味の検査）。canvas_revision は base_canvas_revision + 1。
 */
export interface CanvasOpBatch {
  base_canvas_revision: CanvasRevision;
  canvas_revision: CanvasRevision;
  /**
   * @minItems 1
   * @maxItems 12
   */
  ops:
    | [CanvasOp]
    | [CanvasOp, CanvasOp]
    | [CanvasOp, CanvasOp, CanvasOp]
    | [CanvasOp, CanvasOp, CanvasOp, CanvasOp]
    | [CanvasOp, CanvasOp, CanvasOp, CanvasOp, CanvasOp]
    | [CanvasOp, CanvasOp, CanvasOp, CanvasOp, CanvasOp, CanvasOp]
    | [CanvasOp, CanvasOp, CanvasOp, CanvasOp, CanvasOp, CanvasOp, CanvasOp]
    | [
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
      ]
    | [
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
      ]
    | [
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
      ]
    | [
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
      ]
    | [
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
        CanvasOp,
      ];
  /**
   * @maxItems 24
   */
  reading_order: CanvasItemId[];
}
/**
 * update で変える項目（ADR 0032）。種類・部品・置き場所は変えない（部品を変えるなら close と add、置き場所は move）。
 */
export interface CanvasItemChanges {
  heading?: CanvasHeading;
  emphasis?: CanvasEmphasis;
  group?: CanvasGroupId | null;
  /**
   * @maxItems 4
   */
  relations?:
    | []
    | [CanvasRelation]
    | [CanvasRelation, CanvasRelation]
    | [CanvasRelation, CanvasRelation, CanvasRelation]
    | [CanvasRelation, CanvasRelation, CanvasRelation, CanvasRelation];
  data?: CanvasData;
}
/**
 * 流れへの発言（ADR 0032）。会話の ID・区切りの ID・保存モードを送らない（区切りは Core が選ぶ）。expected_canvas_revision は端末が今描いているキャンバスの版。
 */
export interface StreamTurnRequest {
  request_id: Id;
  command_scope_id: Id;
  text: string;
  input_kind: 'text' | 'voice_local';
  expected_canvas_revision: CanvasRevision;
}
/**
 * 流れへの発言の結果（ADR 0032）。segment は発言を受けた区切り。canvas は Core が意味の検査を通したキャンバスの変更（なければ null）。外部変更の完了は操作の状態で別に示し、承認・停止はキャンバスに置かない。
 */
export interface StreamTurnResponse {
  request_id: Id;
  segment: StreamSegment;
  turn_id: Id;
  input_id: Id;
  workflow_id: Id | null;
  status: 'answered' | 'clarification' | 'background' | 'session_control';
  result_view: ResultView | null;
  reply_text: string | null;
  canvas: CanvasOpBatch | null;
  /**
   * status が session_control のときの操作（それ以外は省略か null）。LLM を呼ばずに照合表で決めた値で、画面・端末は同じ操作をボタンと同じ処理で行う。
   */
  session_control?: SessionControlAction | null;
}
/**
 * 流れ（stream）の中の今の区切り（ADR 0032）。画面には区切りとして見せず、保存モードの表示と表示の権限の判定に使う。carried_summary は前の区切りからつないだ要約の由来と期限。記録しない区切り・記録しない会話から出た区切り・流れの最初・忘却の指示で始めた区切りはつながない。期限が区切りの始まり以前の要約・自分を由来に含む要約は持たない（意味の検査）。
 */
export interface StreamSegment {
  segment_id: Id;
  storage_mode: StorageMode;
  opened_at: UtcTime;
  open_reason: SegmentBoundaryReason;
  carried_summary: CarriedSummary | null;
}
/**
 * 区切りにつないだ要約の由来と期限（ADR 0032）。source_segment_ids は要約の材料になった区切り（要約し直しても前の由来を引き継ぐ）。expires_at は由来の発言のうち最も早い期限で、その時に要約全体を捨てる。本文は持たない。
 */
export interface CarriedSummary {
  /**
   * @minItems 1
   * @maxItems 256
   */
  source_segment_ids: [Id, ...Id[]];
  expires_at: UtcTime;
}
/**
 * 保存モードの切り替えの要求（U170、ADR 0060）。流れの経路（POST /v1/stream/storage-mode）が保存モードの唯一の入口・出口で、private の出入りもここへ寄せる。端末は会話・区切りの ID を送らない（UI-01。区切りは Core が選ぶ）。
 */
export interface StorageModeChangeRequest {
  request_id: Id;
  command_scope_id: Id;
  storage_mode: StorageMode;
}
/**
 * 保存モードの切り替えの結果（U170、ADR 0060）。切り替えた後の区切り（StreamSegment）を返す。private の出入りでは要約をつながず、normal ⇔ extended は nextCarriedSummary の規則の範囲でだけつなぐ。外部変更の完了ではない。
 */
export interface StorageModeChangeResponse {
  request_id: Id;
  segment: StreamSegment;
}
/**
 * 区切りの指示の要求（画面の「話を区切る」。UI-05 の段階 2-ii、ADR 0205）。端末は会話・区切りの ID・理由・保存モードを送らない（UI-01。区切りと理由は Core が選ぶ）。
 */
export interface StreamSegmentStartRequest {
  request_id: Id;
  command_scope_id: Id;
}
/**
 * 区切りの指示の結果（UI-05 の段階 2-ii、ADR 0205）。始めた区切り（理由は user_requested。始める前の区切りが忘却の指示を受けていれば forget_requested で、要約をつながない）。流れにまだ区切りがなければ null（区切る前のやりとりがない。次の発言で流れの最初の区切りを始める）。外部変更の完了ではない。
 */
export interface StreamSegmentStartResponse {
  request_id: Id;
  segment: StreamSegment | null;
}
/**
 * 流れの今の保存モードの読み取り（GET /v1/stream/storage-mode。UI-05 の段階 6、ADR 0189）。端末が状態欄・島・パネルに保存モードを出すために読む。記録しない区切りが開いていれば private、そうでなければ今の区切りの保存モード（まだ区切りがなければ保存境界の保持者のモード）。区切り・会話の ID・世代・発言・要約を入れない。
 */
export interface StreamStorageModeView {
  storage_mode: StorageMode;
}
/**
 * 記録しない会話の独立した確認 1 件の、画面で承認に要る値だけ（ADR 0045 の独立した確認の中身、ADR 0192・0197、U503）。何をどう変えるか（どのメールのラベルを付ける・外すか）と、承認に結び付ける内容版・内容の hash。account_label と target は中枢が確認を出したときに提供元から読んだ表示用の値（RAM だけ。読めない項目は null で、画面は対象を確認できないと言い、承認へ進ませない）。conversation_saved は常に false（会話の内容は保存されないこと）。区切りの ID・世代・操作の ID・発言・応答・口座の ID・対象の ID と版は含めない（会話へたどれる値と内部の値を返さない。U601）。confirmation_id は記録しない会話の応答（item_refs の private_confirmation）と同じ値で、記録しない会話を出る・ロック・忘却・中枢の停止で無効になる。
 */
export interface PrivateConfirmationEntry {
  confirmation_id: Id;
  intent: 'label_mail';
  service: 'mock' | 'gmail' | 'microsoft_graph';
  account_label: string | null;
  target: {
    subject: string | null;
    sender: string | null;
    received_at: string | null;
  } | null;
  /**
   * @maxItems 100
   */
  add: string[];
  /**
   * @maxItems 100
   */
  remove: string[];
  content_version: ContentVersion;
  content_hash: Hash;
  conversation_saved: false;
}
/**
 * 承認を待つ記録しない会話の独立した確認の一覧（GET /v1/private-confirmations。ADR 0197、U503）。認証した端末が頼んだ確認だけ（他の端末の確認は返さない。U600）。記録しない会話の外・口が閉じている間は空。
 */
export interface PrivateConfirmationList {
  confirmations: PrivateConfirmationEntry[];
}
/**
 * 記録しない会話の独立した確認の画面での承認（ADR 0197、U503）。画面が見た確認の内容版と内容の hash を返す。承認する端末の ID は本文で名乗れない（中枢が認証した要求の端末を使う）。区切りの世代・操作の ID は送らない（中枢が確認に結び付けて持つ。U601）。
 */
export interface PrivateConfirmationApprovalRequest {
  request_id: Id;
  command_scope_id: Id;
  content_version: ContentVersion;
  content_hash: Hash;
}
/**
 * 記録しない会話の独立した確認を断る（取り下げる。ADR 0197）。記録も外部変更も作らない。
 */
export interface PrivateConfirmationDeclineRequest {
  request_id: Id;
  command_scope_id: Id;
}
/**
 * 記録しない会話の独立した確認の承認・断るの結果（ADR 0192・0197）。recorded は最小の操作記録を書き、実行担当へ渡した（外部変更の完了ではない。結果は操作のイベント・スナップショットで配る。U508）。record_failed は承認を受けたが記録を書けず、外部変更も作らない（本人はもう一度頼む。U505）。record_unknown は記録の書き込みの結果が分からない（中枢も端末も自動では送り直さない）。declined は断った。同じ確認への承認の再送（request_id が違っても）は最初の結果を返し、記録を書き直さない。操作の ID・区切りの世代は返さない。
 */
export interface PrivateConfirmationResult {
  request_id: Id;
  confirmation_id: Id;
  result: 'recorded' | 'record_failed' | 'record_unknown' | 'declined';
}
/**
 * ユーザーのキャンバスの操作の記録（UI-06、ADR 0032）。expected_canvas_revision は端末が描いている版。版が今と同じか、古くてもその物の置き場所・存在がその版より後に変わっていなければ当てる。それ以外は 409（conflict）で捨てる（自動では送り直さない）。
 */
export interface CanvasUserOpRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_canvas_revision: CanvasRevision;
  op: CanvasUserOp;
}
/**
 * ユーザーの操作を当てた後のキャンバスの版（UI-06、ADR 0032）。記述そのものは getCanvas で取る（購読の canvas の知らせも届く）。
 */
export interface CanvasUserOpResponse {
  request_id: Id;
  canvas_revision: CanvasRevision;
}
/**
 * 物の中身の読み取り（UI-07、ADR 0032）。expected_canvas_revision は端末が描いている版で、今と同じでなければ 409（中身と参照の位置がずれるため）。open_index は mail_card の本文を開く行（item_refs の位置）。null は本文を開かない。
 */
export interface CanvasContentRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_canvas_revision: CanvasRevision;
  item_id: CanvasItemId;
  open_index: CanvasOpenIndex | null;
}
/**
 * 物の中身（UI-07、ADR 0032）。canvas_revision は中身を作ったときの版（要求の版と同じ）。
 */
export interface CanvasContentResponse {
  request_id: Id;
  canvas_revision: CanvasRevision;
  item_id: CanvasItemId;
  open_index: CanvasOpenIndex | null;
  content: CanvasContent;
}
/**
 * 音声レンダラーから main への ACK（設計 10 §1・§1A、X30）。applied は要求の世代をそのまま返す（世代を進めるのは main）。ignored_stale_epoch は音声レンダラーの現在の世代（要求より新しい）を返す。遅れて届いた古い世代の ACK で再開しない。 使う前に、待っている要求との対応と今の世代・入出力の状態を照合する（domain の acceptVoiceAck）。停止・失効・世代の更新で捨てた要求の ACK は、後から届いても使わない。
 */
export interface VoiceRendererAck {
  request_id: Id;
  channel: VoiceIpcChannel;
  outcome: 'applied' | 'ignored_stale_epoch' | 'rejected_invalid' | 'failed';
  io_epoch: IoEpoch;
  audio_epoch: AudioEpoch | null;
  output_epoch: OutputEpoch;
  session_epoch: SessionEpoch | null;
  acked_at: UtcTime;
}
/**
 * 制御接続の状態の遷移の記録（設計 10 §2A）。lost・closing・closed から ready へは戻らず、lost へ入るとき control_epoch を進める。使用秒数が確認できるまで予約を精算済みにしない。遷移の可否は domain の表（nextLiveControl）。 使用秒数つきの session.closed は、こちらが閉じる要求を出した後のほか、provider が先に閉じた場合と、終了を待つ時間が切れた後に届いた場合も受け付ける。
 */
export interface LiveControlTransition {
  live_session_id: Id;
  trigger: LiveControlTrigger;
  usage_seconds: number | null;
  before: LiveControlState;
  after: LiveControlState;
  occurred_at: UtcTime;
}
/**
 * リースの更新の入力（設計 07 §5、10 §2A）。リースは中枢の起動 ID・端末・接続範囲・入出力の世代に結び付ける。nonce は更新ごとに新しく、previous_nonce は前に受け付けられた nonce（初回は null）。requested_at_mono_ms は要求を送った時点の端末の単調時計で、期限はここから数える。初回と更新で形は同じ。heartbeat_ms は ttl_ms より短い。
 */
export interface LeaseRenewalRequest {
  request_id: Id;
  lease_id: Id;
  kind: 'audio' | 'display';
  device_id: Id;
  core_instance_id: Id;
  command_scope_id: Id;
  io_epoch: IoEpoch;
  nonce: string;
  previous_nonce: string | null;
  requested_at_mono_ms: number;
  heartbeat_ms: number;
  ttl_ms: number;
}
/**
 * 忘却台帳の別ファイル（設計 03 バックアップ・復元、ADR 0040）。DB の forget_ledger とは別に、本文なしで世代を 1 から欠番なく並べ、hash で連鎖させる。追記だけで、先頭を削らない。ledger_id は台帳の系譜で、復元しても変わらない。意味検査: 世代の欠番・重複、previous_hash の不一致、entry_hash の不一致、head の不一致。
 */
export interface ForgetLedgerFile {
  schema: 'buddy.forget-ledger-file.v1';
  ledger_id: Id;
  /**
   * @maxItems 100000
   */
  entries: ForgetLedgerChainEntry[];
  /**
   * 最新の世代とその entry_hash。台帳が空なら世代 0・64 個の 0。
   */
  head: {
    forgetting_generation: ForgettingGeneration;
    entry_hash: Hash;
  };
  written_at: UtcTime;
}
/**
 * 忘却台帳の別ファイルの 1 件（ADR 0040）。entry は DB の ForgetLedgerEntry と同じ（本文なし）。previous_hash は 1 つ前の entry_hash（最初の世代は 64 個の 0）、entry_hash は {entry, previous_hash} の JCS（RFC 8785）の UTF-8 に SHA-256 を掛けた小文字 16 進。
 */
export interface ForgetLedgerChainEntry {
  entry: ForgetLedgerEntry;
  previous_hash: Hash;
  entry_hash: Hash;
}
/**
 * 登録済み端末へ複製した忘却台帳（設計 03、ADR 0040）。部分の複製は作らず、世代 1 から head までの全体だけを持つ（完全でない複製は意味検査に通らない）。端末は複製を忘却の判定に使えるだけで、台帳の正本にはならない。
 */
export interface ForgetLedgerReplica {
  schema: 'buddy.forget-ledger-replica.v1';
  device_id: Id;
  replicated_at: UtcTime;
  ledger: ForgetLedgerFile;
}
/**
 * 記憶の忘却の計画を求める要求（B06-07b-2、ADR 0180）。端末は記憶の ID だけを送り、検索語・本文を送らない（U41）。計画は中枢が作り、承認・実行権限・閉包の判定の正本は中枢にある。
 */
export interface ForgetPlanRequest {
  request_id: Id;
  command_scope_id: Id;
  memory_id: Id;
}
/**
 * 忘却の計画を本人が確かめる形（B06-07b-2、UI-10 の画面の材料。ADR 0180）。消える物（種類ごとの件数・記憶の ID・本人の指示の ID と本文）、残る物（送出禁止の印だけを付けて状態・承認・試行を変えない操作と、行がなく系譜だけに残る確定内容の数）、再登録を禁じる由来の数を持つ。本文は消える本人の指示の本文だけを持つ（指示を一覧する経路がないため。U433、ADR 0185）。記憶の本文（記憶の一覧の経路が返す）・検索語・元サービスの ID・HMAC・対象キーを持たない。forgetting_generation は計画を作ったときの台帳の世代で、実行の要求に同じ値を入れる。expires_at を過ぎた計画・台帳の世代が変わった計画は実行せず、作り直す。
 */
export interface ForgetPlanView {
  schema: 'buddy.forget-plan-view.v1';
  plan_id: Id;
  target: {
    source_kind: 'memory';
    source_id: Id;
  };
  forgetting_generation: ForgettingGeneration;
  expires_at: UtcTime;
  removed: {
    /**
     * @minItems 1
     * @maxItems 13
     */
    counts:
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ]
      | [
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
          {
            kind: ForgetRemovedKind;
            count: number;
          },
        ];
    /**
     * @minItems 1
     * @maxItems 1000
     */
    memory_ids: [Id, ...Id[]];
    /**
     * 消える本人の指示（U112）と、その本文（U433、ADR 0185）。ID の順。
     *
     * @maxItems 1000
     */
    directives: {
      directive_id: Id;
      /**
       * this_time は今回だけ（会話の間）、from_now_on は今後ずっと。
       */
      scope: 'this_time' | 'from_now_on';
      /**
       * 指示の本文（データ鍵で封筒を開いた値。UserDirective.text と同じ 200 文字まで）。封筒がない・開けない・UTF-8 でない・空・200 文字を超える指示は null（読めない指示。計画からは外さず、一緒に消える）。
       */
      text: string | null;
    }[];
  };
  kept: {
    /**
     * @maxItems 1000
     */
    operations: {
      operation_id: Id;
      state:
        | 'awaiting_approval'
        | 'approved'
        | 'preparing'
        | 'dispatching'
        | 'reconciling'
        | 'unknown_held'
        | 'not_executed'
        | 'unknown';
    }[];
    lineage_only: number;
  };
  blocked_source_count: number;
}
/**
 * 本人が確かめた忘却の計画の実行（B06-07b-2、ADR 0180）。計画の ID は経路に置き、forgetting_generation は計画の表示に出した世代。中枢は計画を作り直さずに、同じ計画を DB の今の系譜と照合して適用する。食い違えば何も消さずに 409 を返し、端末は計画を取り直して本人に見せ直す。
 */
export interface ForgetExecuteRequest {
  request_id: Id;
  command_scope_id: Id;
  forgetting_generation: ForgettingGeneration;
}
/**
 * 忘却を適用した結果（B06-07b-2、ADR 0180）。forgetting_generation は適用で進んだ台帳の世代。同じ計画の実行の再送には、同じ結果を返す（二度は消さない）。
 */
export interface ForgetExecuteResult {
  schema: 'buddy.forget-execute-result.v1';
  plan_id: Id;
  forgetting_generation: ForgettingGeneration;
}
/**
 * 記憶の一覧（UI-10 の忘却の画面の左の一覧。ADR 0040 U40・0183）。並びは保存の新しい順。本文を返すので、ロック解除済みの本人の画面操作だけに返す。本文の封筒を開けない行があれば一覧全体を 503 にする（黙って落とさない）。
 */
export interface MemoryListResponse {
  schema: 'buddy.memory-list.v1';
  /**
   * 忘却の公開ゲート（U112・U382）の今の値。closed の間、中枢は忘却の計画も実行もしない（503）。画面は計画・実行の操作を「まだ使えません」と無効にする。開けるのは中枢のコードの定数だけで、この値は表示のためだけに返す。
   */
  forget_gate: 'open' | 'closed';
  /**
   * @maxItems 1000
   */
  items: MemoryListItem[];
  /**
   * 上限（1000 件）で切った（ほかにも記憶がある）か。
   */
  truncated: boolean;
}
/**
 * 記憶の一覧の 1 行（UI-10、ADR 0183）。本文（text）は保存した記憶の要約で、対象キー・内容の HMAC（dedupe_key）・由来の ID は返さない。status は保存中（active）か見直し待ち（review_pending）。削除済み・削除の期限を過ぎた記憶は一覧に出さない。
 */
export interface MemoryListItem {
  memory_id: Id;
  origin: 'auto_extraction' | 'explicit_request';
  kind: MemoryKind;
  text: string;
  status: 'active' | 'review_pending';
  created_at: UtcTime;
  review_at: UtcTime;
  delete_at: UtcTime | null;
  /**
   * 由来の種類ごとの件数（発言・元情報・別の記憶）。由来の ID・元サービスの生の ID・HMAC は出さない（UI-10、ADR 0183）。
   */
  source_counts: {
    turn: number;
    source_item: number;
    memory: number;
  };
}
/**
 * 保存してよい記憶の種類の設定（#180 の Q10・U432、ADR 0191）。中枢が正本で、本人の画面操作だけが変える。許可から外しても、保存済みの記憶は消さない（忘れるのは忘却の画面）。
 */
export interface MemorySettings {
  schema: 'buddy.memory-settings.v1';
  /**
   * 保存してよい記憶の種類。並びは好み・目標・人・習慣・言葉の使い方・進み具合の順。空（既定）なら何も保存しない。本人の明示の依頼（「〇〇を覚えて」）の保存も、自動の抽出も、この種類だけを保存する。
   *
   * @maxItems 6
   */
  allowed_kinds:
    | []
    | [MemoryKind]
    | [MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind];
  memory_settings_revision: MemorySettingsRevision;
}
/**
 * 保存してよい記憶の種類の設定の変更（POST /v1/memory/settings、ADR 0191）。本人の画面操作だけが送る。望む種類の全部をそのまま送り、同じ値でも版は進む。版が今と違えば 409（同じ要求の再送も 409）。
 */
export interface MemorySettingsChangeRequest {
  request_id: Id;
  command_scope_id: Id;
  expected_memory_settings_revision: MemorySettingsRevision;
  /**
   * 変えた後に保存してよい種類の全部（差分ではない）。
   *
   * @maxItems 6
   */
  allowed_kinds:
    | []
    | [MemoryKind]
    | [MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind]
    | [MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind, MemoryKind];
}
/**
 * 端末が最後に保存できた忘却台帳の head（B06-07b-2・#179、ADR 0180）。何も持たない端末は系譜 null・世代 0・64 個の 0 を送る。
 */
export interface ForgetLedgerSyncRequest {
  ledger_id: Id | null;
  forgetting_generation: ForgettingGeneration;
  entry_hash: Hash;
}
/**
 * 中枢の忘却台帳の最新の世代とその entry_hash（空なら世代 0・64 個の 0。ADR 0180）。
 */
export interface ForgetLedgerHead {
  forgetting_generation: ForgettingGeneration;
  entry_hash: Hash;
}
/**
 * バックアップの封筒（manifest。設計 03 バックアップ・復元、ADR 0040）。本文を持たず、復元の最初の判定に要る値だけを平文で持つ。included_storage_modes に private を入れられない。excluded_data の 4 つ（生音声・記録しない会話・OAuth トークン・API キー）は必ず記録する。store_generation は取った時点の DB の世代で、復元では新しい値にする。forgetting_generation と ledger_head_hash は取った時点の台帳の最新（世代 0 なら 64 個の 0）。
 */
export interface BackupManifest {
  schema: 'buddy.backup-manifest.v1';
  backup_id: Id;
  created_at: UtcTime;
  store_generation: StoreGeneration;
  db_schema_version: number;
  forgetting_generation: ForgettingGeneration;
  ledger_id: Id;
  ledger_head_hash: Hash;
  /**
   * @minItems 1
   */
  included_storage_modes: ['normal' | 'extended', ...('normal' | 'extended')[]];
  /**
   * @minItems 4
   */
  excluded_data: unknown[] &
    [
      'raw_audio' | 'private_conversation' | 'oauth_tokens' | 'api_keys',
      'raw_audio' | 'private_conversation' | 'oauth_tokens' | 'api_keys',
      'raw_audio' | 'private_conversation' | 'oauth_tokens' | 'api_keys',
      'raw_audio' | 'private_conversation' | 'oauth_tokens' | 'api_keys',
      ...('raw_audio' | 'private_conversation' | 'oauth_tokens' | 'api_keys')[],
    ];
  /**
   * @maxItems 64
   */
  excluded_tables: string[];
  payload: {
    bytes: number;
    sha256: Hash;
  };
  /**
   * @minItems 3
   * @maxItems 3
   */
  key_wraps: unknown[] & [BackupKeyWrap, BackupKeyWrap, BackupKeyWrap];
}
/**
 * 復旧キーで包んだ鍵 1 つ（J1、ADR 0040）。復旧キーは 256 ビットの乱数で、HKDF-SHA256（salt 付き）で導いた鍵で AES-256-GCM により包む。包むのは設定のときに CLI のプロセスが 1 度だけ行い（Core は復旧キーを持たない）、毎回の封筒には同じ包みを写す。purpose が backup_file ならバックアップ本体の鍵（毎回の暗号化はこの鍵と backup_id から導く）、data_key なら DB の暗号文（sealed_blobs）の鍵、ledger_hmac_key なら台帳・記憶の用途別の HMAC の鍵（忘却の再取り込みの阻止を、復元・端末交代の後も続けるため。データ鍵とは別に持ち、データ鍵を入れ替えても変えない）。包んだ値だけで、平文の鍵・復旧キーを持たない。
 */
export interface BackupKeyWrap {
  purpose: 'backup_file' | 'data_key' | 'ledger_hmac_key';
  key_id: string;
  recovery_key_id: Id;
  kdf: {
    algorithm: 'hkdf-sha256';
    salt: string;
  };
  cipher: 'aes-256-gcm';
  nonce: string;
  wrapped_material: string;
  tag: string;
}
/**
 * 復元の結果（設計 03 バックアップ・復元、ADR 0040）。6 段階（台帳の確認 → 期限切れの削除 → 忘却の適用 → DB の検証 → 画面と索引の作り直し → 外部の状態の照合）をこの順に必ず記録する。restored は全段階が成功（外部の照合は再認証待ちの pending も可）、settings_only は台帳の確認で止まったときに非機密の設定だけを戻す場合、rejected は何も戻さない場合。
 */
export interface RestoreResult {
  schema: 'buddy.restore-result.v1';
  restore_id: Id;
  backup_id: Id;
  backup_store_generation: StoreGeneration;
  started_at: UtcTime;
  finished_at: UtcTime;
  outcome: 'restored' | 'settings_only' | 'rejected';
  failed_stage:
    | (
        | 'ledger_check'
        | 'expiry_purge'
        | 'forget_apply'
        | 'db_verify'
        | 'rebuild_views'
        | 'external_reconcile'
      )
    | null;
  /**
   * @minItems 6
   * @maxItems 6
   */
  stages: [unknown, unknown, unknown, unknown, unknown, unknown];
  after_restore: RestoreAftermath | null;
}
/**
 * 復元で戻した後の状態（J3、ADR 0040）。DB の世代は新しい値にし、有効だった承認はすべて失効、進行中の操作は結果不明として保留（operations_held_count）、バックアップの後に実行された可能性のある外部変更の操作（承認待ちを含む）は通常の承認・送出から隔離して照合する（operations_unverified_count）、外部への送信の同意は取り直し、外部サービスの接続は再認証。件数だけで ID・本文を持たない。
 */
export interface RestoreAftermath {
  new_store_generation: StoreGeneration;
  applied_forgetting_generation: ForgettingGeneration;
  expired_deleted_count: number;
  forgotten_applied_count: number;
  approvals_revoked_count: number;
  operations_held_count: number;
  operations_unverified_count: number;
  consents_reset: true;
  connections_reauth_required: true;
}
/**
 * 復旧キーの初回の表示（J1、ADR 0040）。CLI のプロセスが OS の乱数で作った 256 ビットを Crockford base32（4 文字 × 13 組）にした文字列で、作った直後に 1 度だけ端末の画面へ出す。Core には渡さず（Core へ渡すのは包んだ鍵 BackupKeyWrap と確認値だけ）、HTTP・制御チャネル・イベント・ログ・DB・バックアップへ出さない。
 */
export interface RecoveryKeyDisplay {
  schema: 'buddy.recovery-key-display.v1';
  recovery_key_id: Id;
  created_at: UtcTime;
  recovery_code: string;
  display_once: true;
}
/**
 * バックアップの置き場所の設定（J2、ADR 0040）。中枢のローカルの設定ファイル（リポジトリの外。予算の設定と同じ方式）に書き、起動時に Schema で検査して読み込む。ディレクトリは絶対パスで、.. を含められない。保持する世代の数の初期値は 7（設計 03）。同期フォルダーも使えるが警告する（BackupLocationCheck）。
 */
export interface BackupConfig {
  schema: 'buddy.backup-config.v1';
  directory: string;
  keep_generations: number;
}
/**
 * バックアップの置き場所の検査の結果（J2、ADR 0040）。同期フォルダーは使えるが warnings に sync_folder_detected を出す（クラウド側に古い版が残る可能性）。problems があれば使えない。意味検査: usable は problems が空のときだけ true、sync_provider_hint は sync_folder_detected があるときだけ値を持つ。
 */
export interface BackupLocationCheck {
  schema: 'buddy.backup-location-check.v1';
  directory: string;
  usable: boolean;
  problems: ('not_a_directory' | 'not_writable' | 'is_data_directory')[];
  warnings: 'sync_folder_detected'[];
  sync_provider_hint:
    ('icloud' | 'onedrive' | 'dropbox' | 'google_drive' | 'other') | null;
}
/**
 * 復元の直後の操作の記録（ADR 0040）。外部サービスを変える操作（remote_mutation）で、復元の時点から再実行に届き得る 7 つの状態（awaiting_approval・approved・preparing・dispatching・reconciling・unknown_held・not_executed）はすべて restore_unverified_at を持つ。有効な承認は、経路・状態・印の有無によらずすべて失効している（valid_approval_count は 0。J3、ADR 0047）。進行中の 4 つ（approved・preparing・dispatching・reconciling）は復元の後に unknown_held になる。終端（succeeded・cancelled・superseded）と LocalCommand には印を付けない。印のある操作は、承認・送出準備・試行の作成ができない。印を外せるのは、実行済みの積極的な証拠で結果を取り込んだとき（状態は succeeded）と、本人が手で決着させたときだけ。意味検査は restoreGuard（scripts/contract-tools.mjs）の表と同じ。
 */
export interface RestoredOperation {
  schema: 'buddy.restored-operation.v1';
  operation_id: Id;
  effect_route: 'local_command' | 'remote_mutation';
  state:
    | 'awaiting_approval'
    | 'approved'
    | 'preparing'
    | 'dispatching'
    | 'reconciling'
    | 'succeeded'
    | 'unknown_held'
    | 'not_executed'
    | 'cancelled'
    | 'superseded';
  content_version: ContentVersion;
  restore_unverified_at: UtcTime | null;
  valid_approval_count: number;
}
