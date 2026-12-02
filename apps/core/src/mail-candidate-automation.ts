// 抽出の結果の入口から、気づき（候補）の保存と候補起点の自動実行をつなぐ（B13、ADR 0218。設計 11 §4・§5・§5A・§5B、
// 08 §1・§9、04 の自動実行の範囲）。
//
// - 候補の保存は intakeMailExtraction（ADR 0194）のまま。保存で新しく作った候補（created）だけを、判定表と最終ガード
//   （runCandidateAutoExecution、ADR 0146〜0151）へ渡す。すでにあった候補（duplicate。再同期・再接続）・拒否・成否不明・
//   送らなかった候補からは判定しない（同じメールの取り込みで二度目の判定を起こさない。一度だけの記録は保存層も持つ）。
// - 判定の材料のうち、Core が持つもの（方針・本人が割り当てたラベル・下書きの本文を作る口・今の許可の版）は Core が
//   決め、抽出の結果（依頼・根拠・完全性・取消や完了の変更）と関連解析の計画は呼び出し側（抽出の流れ）から受ける。
//   関連解析の計画が無い取り込みでは判定しない（関連解析未完了として自動変更しない）。どちらも判定の材料にすぎず、
//   作成の transaction で保存層が候補・依頼・関連解析の行から版を読み直して照合する（ADR 0148）。
// - 方針の既定は D6 のとおり 4 種類とも無効（DEFAULT_AUTO_EXECUTION_POLICY）。製品の起動は方針を渡さないので、この入口を
//   呼んでも操作は作らない。予定の作成（create_event）は判定だけで作らない（not_wired。予定の取り消しも閉じたまま。
//   U310・U624）。カレンダーは渡さない（own_calendar_not_selected で気づきだけ）。
// - 記録しない会話に入った・区切りが変わったら、残りの候補の判定をしない（保存の照合と同じ区切り）。
// - 拒否・成否不明の作成は作り直さない（U302）。この入口は再送しない。
// - 本文（題・抄録・メール本文・依頼の要約）をログに出さない。
import type { ExtractedRequest, ExtractionResult } from '@buddy/contracts';
import {
  DEFAULT_AUTO_EXECUTION_POLICY,
  candidateLocalClock,
  parseCandidateUtc,
} from '@buddy/domain';
import type {
  AnalysisState,
  AutoExecutionPolicy,
  LabelProvider,
} from '@buddy/domain';
import type {
  CandidateDraft,
  MailCandidateContext,
} from './candidate-intake.js';
import { runCandidateAutoExecution } from './candidate-auto-execution.js';
import type {
  CandidateAutoExecutionPorts,
  CandidateAutoExecutionResult,
} from './candidate-auto-execution.js';
import { intakeMailExtraction } from './mail-candidate-intake.js';
import type {
  MailCandidateIntakePorts,
  MailCandidateIntakeResult,
  StorageSegment,
} from './mail-candidate-intake.js';
import type { MailExtractionOutcome } from './mail-extraction.js';

// 本人が割り当てた既存のラベル（U307）。provider のラベル ID と、そのラベルの元サービス。
export interface AssignedLabel {
  readonly provider: LabelProvider;
  readonly label_id: string;
}

// Core が持つ自動実行の設定。製品の起動は渡さない（既定は D6 の 4 種類とも無効・ラベルなし・本文を作る口なし）。
export interface CandidateAutomationSettings {
  readonly policy?: AutoExecutionPolicy;
  readonly labelFor?: (accountId: string) => AssignedLabel | null;
  readonly composeReply?: CandidateAutoExecutionPorts['composeReply'];
}

export interface MailCandidateAutomationPorts {
  readonly intake: Omit<MailCandidateIntakePorts, 'dataKey'>;
  // 判定と作成の口（方針・ラベル・本文を作る口は settings から入れる）。
  readonly automation: Omit<
    CandidateAutoExecutionPorts,
    'policy' | 'current_policy_version' | 'composeReply' | 'dataKey'
  >;
  // 要求ごとに読むデータ鍵（保持しない）。読めなければ null（候補も作らない）。
  readonly dataKey: () => Promise<
    CandidateAutoExecutionPorts['dataKey'] | null
  >;
  readonly settings: CandidateAutomationSettings;
}

export interface MailCandidateAutomationInput {
  readonly outcome: MailExtractionOutcome;
  readonly context: MailCandidateContext;
  // 抽出を始めたときの区切り。
  readonly started: StorageSegment;
  // 関連解析の計画（planRelatedAnalysis の analysis）と、今の公開世代。無ければ判定しない（関連解析未完了）。
  readonly analysis: {
    readonly state: AnalysisState;
    readonly current_published_generation: string;
  } | null;
  // 抽出に使ったメールの許可の版。今の許可の版と違えば、判定は保留（permission_changed）になる。
  readonly permission_revision: string | null;
  // 同じスレッドに Buddy の下書きがすでにあるか（呼び出し側が提供元で確かめた値。11 §5 の下書きの行の条件）。
  readonly thread_draft_exists: boolean;
}

export type CandidateAutomationOutcome =
  | {
      readonly candidate_id: string;
      readonly kind: 'skipped';
      readonly reasons: readonly string[];
    }
  | {
      readonly candidate_id: string;
      readonly kind: 'judged';
      readonly result: Extract<
        CandidateAutoExecutionResult,
        { readonly kind: 'judged' }
      >;
    };

export type MailCandidateAutomationResult =
  | { readonly status: 'skipped'; readonly reason: 'data_key_unavailable' }
  | {
      readonly status: 'done';
      readonly intake: MailCandidateIntakeResult;
      // 新しく作った候補ごとの判定（作った順）。
      readonly automation: readonly CandidateAutomationOutcome[];
    };

// 受信時刻を本人のタイムゾーンの地域日時にする（YYYY-MM-DDTHH:MM:SS）。読めなければ null。
export function receivedAtLocal(
  receivedAt: string,
  zone: string,
): string | null {
  const at = parseCandidateUtc(receivedAt);
  if (at === null) return null;
  const clock = candidateLocalClock(at, zone);
  return clock === null ? null : `${clock.date}T${clock.time}`;
}

// 下書きに対応する抽出の依頼（依頼 ID・版・候補の種類が同じもの）。
function requestOf(
  result: ExtractionResult,
  draft: CandidateDraft,
): ExtractedRequest | null {
  return (
    result.requests.find(
      (request) =>
        request.request_entity_id === draft.request_entity_id &&
        request.request_revision === draft.request_revision &&
        (request.kind === 'reply_required' ? 'mail_reply' : 'mail_deadline') ===
          draft.candidate_kind,
    ) ?? null
  );
}

export async function intakeMailWithAutomation(
  ports: MailCandidateAutomationPorts,
  input: MailCandidateAutomationInput,
): Promise<MailCandidateAutomationResult> {
  const dataKey = await ports.dataKey();
  if (dataKey === null)
    return { status: 'skipped', reason: 'data_key_unavailable' };
  const intake = await intakeMailExtraction(
    { ...ports.intake, dataKey },
    {
      outcome: input.outcome,
      context: input.context,
      started: input.started,
    },
  );
  if (
    intake.status !== 'persisted' ||
    input.outcome.status !== 'extraction' ||
    input.outcome.extraction.status !== 'extracted'
  )
    return { status: 'done', intake, automation: [] };
  const extraction = input.outcome.extraction.result;
  const settings = ports.settings;
  const policy = settings.policy ?? DEFAULT_AUTO_EXECUTION_POLICY;
  const label = settings.labelFor?.(extraction.source_account_id) ?? null;
  // 今の許可の版。読めなければ現在の版とはしない（保留）。判定する候補があるときだけ、1 回だけ提供元から読む（再同期で
  // 新しい候補が無い取り込みでは読まない）。
  let permissionRead: Promise<boolean> | null = null;
  const readPermissionCurrent = async (): Promise<boolean> => {
    const provider = ports.automation.provider;
    if (provider === null || input.permission_revision === null) return false;
    try {
      const read = await provider.readPermission(extraction.source_account_id);
      return (
        read !== null &&
        read.account_id === extraction.source_account_id &&
        read.permission_revision === input.permission_revision
      );
    } catch {
      return false;
    }
  };
  const permissionCurrent = (): Promise<boolean> =>
    (permissionRead ??= readPermissionCurrent());
  const local = receivedAtLocal(input.context.received_at, input.context.zone);
  // 保存の照合と同じ区切り（記録しない会話に入った・区切りが変わったら、残りを判定しない）。
  const current = (): boolean => {
    const present = ports.intake.storage.origin();
    return (
      !ports.intake.storage.privateConversation() &&
      present.segment_id === input.started.segment_id &&
      present.segment_generation === input.started.segment_generation
    );
  };
  const automation: CandidateAutomationOutcome[] = [];
  for (const [index, persisted] of intake.results.entries()) {
    if (persisted.outcome !== 'created') continue;
    const candidateId = persisted.candidate_id;
    const skip = (reasons: readonly string[]): void => {
      automation.push({ candidate_id: candidateId, kind: 'skipped', reasons });
    };
    const draft = intake.drafts[index];
    const request = draft === undefined ? null : requestOf(extraction, draft);
    if (request === null) {
      skip(['request_not_found']);
      continue;
    }
    if (input.analysis === null) {
      skip(['related_analysis_missing']);
      continue;
    }
    if (local === null) {
      skip(['received_at_invalid']);
      continue;
    }
    if (!current()) {
      skip(['storage_boundary_changed']);
      continue;
    }
    const result = await runCandidateAutoExecution(
      {
        ...ports.automation,
        dataKey,
        policy,
        current_policy_version: policy.policy_version,
        composeReply: settings.composeReply ?? null,
      },
      {
        candidate_id: candidateId,
        summary: request.summary,
        request,
        completeness: extraction.completeness,
        received_at_local: local,
        zone: input.context.zone,
        initial_import: input.context.initial_import,
        analysis: input.analysis.state,
        current_published_generation:
          input.analysis.current_published_generation,
        changes: extraction.changes.map((change) => ({
          relation: change.relation,
          target_request_entity_id: change.target_request_entity_id,
          resolution: change.resolution,
        })),
        account_id: extraction.source_account_id,
        source_id: extraction.message_id,
        // 予定の作成は範囲の外（U310・U624）。カレンダーを渡さず、予定の行は気づきだけにする。
        calendar_id: null,
        context: {
          ownCalendarSelected: false,
          labelAssigned: label !== null,
          draftExists: input.thread_draft_exists,
          // 本文を作る口が予算の門を通す（無ければ下書きは composer_unavailable で作らない）。
          budgetAvailable: true,
        },
        label_provider: label?.provider ?? null,
        label_id: label?.label_id ?? null,
        // 方針は Core が今持つ 1 つだけで、判定のたびに読む。
        policy_current: true,
        permission_current: await permissionCurrent(),
      },
    );
    if (result.kind === 'skipped') skip(result.reasons);
    else automation.push({ candidate_id: candidateId, kind: 'judged', result });
  }
  return { status: 'done', intake, automation };
}
