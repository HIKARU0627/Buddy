// 気づき（候補）の保存（設計 11 §4、設計 03、ADR 0073・0115〜0118、マイグレーション 0013、B11-03）。
//
// - candidate.create: 候補を 1 行で作る。同じ transaction の中で次の順に判定する（読んでから書くまでの間に別の writer が入らない）。
//     0. 形の検査と、由来（発言・元情報）がまだあること（忘却・期限切れで消えた由来から候補を作らない最後のガード）。
//     1. 同じ notification_key の行があれば、書かずに duplicate（再同期・再接続で二重に作らない。却下・解決の後も
//        識別子が残る間は作らない）。
//     2. 題と抄録（暗号化済みの封筒）・候補の行・由来の辺（derivations）を書く。辺がないと忘却の閉包の対象にならない。
// - candidate.transition: 状態を 1 つ遷移させる。呼び出し側が見ていた状態（expected_state）と今の状態を照合し、
//   domain の candidateTransition が許す遷移だけを書く。期限切れ・スヌーズの終わりは、行を読み直して
//   candidateDueEvent が同じ遷移を返すときだけ書く（時計の判断を呼び出し側だけに任せない）。閉じる遷移は
//   閉じた時刻と識別子の削除日（7 日 + 90 日）を同時に書く。
// - candidate.list / candidate.get / candidate.counts: 読み取り。題・抄録は暗号化した封筒のまま返す（復号は Core）。
//   candidate.get は由来の辺（origins）と由来の位置（locations。0026、ADR 0201）も返す（根拠の再取得の取り直し先。ADR 0130）。
//   由来の位置は候補の作成と同じ transaction で書き、候補の行・題と抄録と一緒に消える（0026 の外部キーと trigger）。
// - candidate.sweep: 閉じた候補の保持の掃除。解決・却下から 7 日で題・抄録（封筒）を消し、97 日で識別子の行ごと消す
//   （段階は domain の candidateRetentionPhase）。活動中の候補は消さない。元情報（source_item）の期限では消えない
//   （期限の掃除は元情報を由来の期限に数えない。expiry-store・ADR 0118）。
// - candidate.alert_settings_get / candidate.alert_settings_set: 気づきの OS 通知の入・切（マイグレーション 0025、ADR 0196）。
//   行がなければ切・版 0。版は本人の変更ごとに 1 進み、違う版からの変更は settings_revision_conflict（入・切のどちらも）。
// - candidate.alert_records: 1 つの識別子の配信の記録（deliveries、0001）。domain の candidateAlertDecision の材料。
// - candidate.alert_intent: OS 通知の送出意図を書く（設計 08 §7: 配信の前に意図を保存する）。同じ transaction で、設定が入で
//   版が判定を始めた時点と同じこと・候補が残っていて閉じていないこと・同じ識別子と再通知の ID の記録がないことを確かめる
//   （最後の保証）。
// - candidate.alert_settle: 意図を書いた記録を、端末の購読へ渡せた（delivered）か分からない（delivery_unknown）にする。
//   意図のままの記録だけを変える（delivered と delivery_unknown は変えない。鳴らし直さない）。
// - candidate.alert_recover: 起動の直後に、前の起動で意図のまま残った OS 通知の記録を delivery_unknown にする（送ったかどうか
//   分からない。鳴らし直さない。ADR 0196 の U596）。
// 時刻は呼び出し側の値を信じる（DB は時計を持たない）。結果には ID・件数・状態だけを入れ、SQL・パスを入れない。

import Database from 'better-sqlite3';
import {
  CANDIDATE_EVENTS,
  CANDIDATE_STATES,
  candidateDueEvent,
  candidateRetentionPhase,
  candidateTransition,
  checkSnoozeUntil,
  isCandidateZone,
} from '@buddy/domain';
import type { CandidateEvent, CandidateState, Deadline } from '@buddy/domain';
import { writeConnectionReasons } from './connection.js';
import type { SqliteDatabase, StoragePlatform } from './connection.js';
import {
  readDerivationsByArtifact,
  writeDerivation,
} from './derivation-store.js';
import { isHex64, isUuid } from './forget-store.js';
import { isSealedBlob } from './operation-commands.js';
import type { SealedBlobInput } from './operation-commands.js';
import { runImmediate } from './operation-store.js';

const DAY_MS = 86_400_000;
// 閉じてから識別子を消すまで（抄録 7 日 + 識別子 90 日。ADR 0073。0013 の CHECK と同じ値）。
export const CANDIDATE_KEY_RETENTION_MS = 97 * DAY_MS;
export const CANDIDATE_LIST_LIMIT = 1000;

const UTC_TIME =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-5][0-9](\.[0-9]+)?Z$/u;
const REVISION = /^(0|[1-9][0-9]{0,15})$/u;
const LOCAL_DATE_TIME =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?$/u;
const LOCAL_DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u;
const KINDS: ReadonlySet<string> = new Set([
  'schedule_overlap',
  'mail_deadline',
  'mail_reply',
  'research_done',
]);
const UNRESOLVED_REASONS: ReadonlySet<string> = new Set([
  'missing_year',
  'missing_date',
  'relative',
  'conflict',
  'missing_zone',
]);
const ORIGIN_KINDS: ReadonlySet<string> = new Set(['turn', 'source_item']);

export class CandidateRejection extends Error {
  readonly reasons: readonly string[];
  constructor(reasons: readonly string[]) {
    super(reasons.join(', '));
    this.name = 'CandidateRejection';
    this.reasons = reasons;
  }
}

export type CandidateKind =
  'schedule_overlap' | 'mail_deadline' | 'mail_reply' | 'research_done';

// 契約の Deadline の列（原文 original_text は題の封筒の中に入れる。ADR 0118）。
export type CandidateDeadlineInput =
  | {
      readonly kind: 'instant';
      readonly local_datetime: string;
      readonly zone: string;
    }
  | { readonly kind: 'date'; readonly date: string }
  | { readonly kind: 'unresolved'; readonly reason: string }
  | { readonly kind: 'none' };

export interface CandidateRelatedAnalysisInput {
  readonly group_id: string;
  readonly analysis_revision: number;
  readonly source_set_hash: string;
  readonly published_generation: number;
}

export interface CandidateOriginInput {
  readonly source_kind: 'turn' | 'source_item';
  // turn は発言の ID、source_item は remote_id（期限の掃除・忘却の閉包と同じ呼び方）。
  readonly source_id: string;
}

// 由来の元情報の位置（マイグレーション 0026、ADR 0201）。根拠を許可範囲から取り直す先で、候補を作った取り込みが控える。
// 予定はカレンダーの ID（container_id）、メールは空文字。メールの引用の位置（quote）は抽出の根拠の位置をそのまま写す。
export interface CandidateOriginLocationInput {
  // 由来の辺（source_kind が source_item）の source_id（remote_id）。
  readonly source_id: string;
  readonly provider: 'google' | 'microsoft';
  readonly connection_id: string;
  readonly account_id: string;
  readonly scope_id: string;
  readonly resource: 'calendar' | 'mail';
  readonly container_id: string;
  // メールの根拠の引用の位置（コードポイント、end は含まない）。予定と、位置を控えないメールは null。
  readonly quote: {
    readonly part: 'subject' | 'body';
    readonly start: number;
    readonly end: number;
  } | null;
}

export interface CandidateCreateInput {
  readonly candidate_id: string;
  readonly candidate_kind: CandidateKind;
  readonly notification_key: string;
  readonly request_entity_id: string | null;
  // 依頼エンティティの版（0 を除く整数の文字列）。request_entity_id があるときだけ。
  readonly request_revision: string | null;
  readonly source_revision: string | null;
  readonly deadline: CandidateDeadlineInput;
  readonly initial_import: boolean;
  readonly unread_partial: boolean;
  readonly related_analysis: CandidateRelatedAnalysisInput | null;
  // 受信（元情報の受信。予定の重複と調査では作った時刻）と、作った時刻。UTC の ISO 8601。
  readonly received_at: string;
  readonly created_at: string;
  // 暗号化済みの題（題と期限の原文を入れる）と抄録。Core が封をして渡す。
  readonly title: SealedBlobInput;
  readonly excerpt: SealedBlobInput | null;
  readonly origins: readonly CandidateOriginInput[];
  // 由来の元情報の位置（ADR 0201）。省略・空は位置を控えない（根拠を取り直せず、未確認になる）。
  readonly locations?: readonly CandidateOriginLocationInput[];
}

export interface CandidateTransitionInput {
  readonly candidate_id: string;
  readonly event: CandidateEvent;
  // 呼び出し側が見ていた状態。今の状態と違えば書かない（古い画面からの操作で別の遷移を上書きしない）。
  readonly expected_state: CandidateState;
  // 時計から起こす遷移の再確認に使う本人のタイムゾーン（IANA）。
  readonly zone: string;
  // snooze のときだけ必要な再通知の時刻（UTC）。ほかの遷移では null。
  readonly snooze_until: string | null;
  readonly now: string;
}

// 気づきの OS 通知の入・切（ADR 0073 の既定は切）。
export type CandidateAlertSetting = 'on' | 'off';

export interface CandidateAlertSettingsValue {
  readonly os_notification: CandidateAlertSetting;
  // 行がなければ 0。
  readonly settings_revision: string;
}

export interface CandidateAlertIntentInput {
  readonly delivery_id: string;
  readonly notification_key: string;
  // 本人の指定した再通知の ID。新しい候補の通知は空文字（deliveries の既定と同じ）。
  readonly reminder_id: string;
  // 通知を出すと判定したときに読んだ設定の版。今の版と違えば書かない。
  readonly settings_revision: string;
  readonly intent_at: string;
}

export interface CandidateDeliveryRecord {
  readonly notification_key: string;
  readonly reminder_id: string;
  readonly status: 'intent_saved' | 'delivered' | 'delivery_unknown';
}

export interface CandidateBlobOutput {
  readonly blob_id: string;
  readonly format_version: number;
  readonly key_id: string;
  readonly nonce: Uint8Array;
  readonly ciphertext: Uint8Array;
  readonly tag: Uint8Array;
}

// 候補の行（題・抄録は封筒のまま）。時刻は UTC の Unix ミリ秒。
export interface CandidateRow {
  readonly candidate_id: string;
  readonly candidate_kind: CandidateKind;
  readonly state: CandidateState;
  readonly notification_key: string;
  readonly request_entity_id: string | null;
  readonly request_revision: number | null;
  readonly source_revision: string | null;
  readonly deadline: CandidateDeadlineInput;
  readonly initial_import: boolean;
  readonly unread_partial: boolean;
  readonly related_analysis: CandidateRelatedAnalysisInput | null;
  readonly created_at: number;
  readonly received_at: number;
  readonly state_changed_at: number;
  readonly snooze_until: number | null;
  readonly closed_at: number | null;
  readonly key_delete_at: number | null;
  readonly content_deleted_at: number | null;
  readonly title: CandidateBlobOutput | null;
  readonly excerpt: CandidateBlobOutput | null;
  // この候補を起点に方針で自動承認した操作の ID（承認の行の candidate_id から読む。ADR 0148・0199、U282）。承認の古い順、
  // 同じ時刻は操作 ID の昇順。操作の行と承認の行が保持の期限（90 日）で消えれば、ここからも消える。
  readonly operation_ids: readonly string[];
}

// 一覧の続きの位置（受信時刻のミリ秒と候補 ID）。
export interface CandidateListCursor {
  readonly received_at: number;
  readonly candidate_id: string;
}

export type CandidateOp =
  | { readonly kind: 'candidate.create'; readonly input: CandidateCreateInput }
  | {
      readonly kind: 'candidate.transition';
      readonly input: CandidateTransitionInput;
    }
  | {
      readonly kind: 'candidate.list';
      // 省略は全状態。
      readonly states?: readonly CandidateState[];
      readonly limit: number;
      // 続きの読み取り位置（前の応答の next_after）。省略は先頭から。順は受信の新しい順、同じ受信は候補 ID の昇順。
      readonly after?: CandidateListCursor;
    }
  | { readonly kind: 'candidate.get'; readonly candidate_id: string }
  // 候補の由来のうち元情報（source_item）が、今どの口座・取得集合の公開済みの行にあるか（ADR 0194）。予定の重複の解消を、
  // その候補を作った接続の取り込みだけが判断するために使う。行が無い由来は空の配列（期限・同期・忘却のどれで消えたかは
  // 区別できない。U545）。
  | { readonly kind: 'candidate.origin_scopes'; readonly candidate_id: string }
  | { readonly kind: 'candidate.counts' }
  | { readonly kind: 'candidate.alert_settings_get' }
  // 本人の画面操作の設定の変更。expected_revision が今の版と違えば settings_revision_conflict。同じ値でも版は進む。
  | {
      readonly kind: 'candidate.alert_settings_set';
      readonly expected_revision: string;
      readonly os_notification: CandidateAlertSetting;
      readonly now: string;
    }
  | {
      readonly kind: 'candidate.alert_records';
      readonly notification_key: string;
    }
  | {
      readonly kind: 'candidate.alert_intent';
      readonly input: CandidateAlertIntentInput;
    }
  | {
      readonly kind: 'candidate.alert_settle';
      readonly delivery_id: string;
      readonly status: 'delivered' | 'delivery_unknown';
    }
  | { readonly kind: 'candidate.alert_recover' }
  | {
      readonly kind: 'candidate.sweep';
      // 呼び出し側が判定済みの現在時刻（UTC）。時計の巻き戻りの保留は掃除の job が先に行う。
      readonly now: string;
    };

export type CandidateOpKind = CandidateOp['kind'];

export type CandidateCreateResult =
  | { readonly result: 'created'; readonly candidate_id: string }
  | {
      readonly result: 'duplicate';
      // すでにある候補。作り直さず、この候補を使う。
      readonly candidate_id: string;
      readonly state: CandidateState;
    };

export interface CandidateOpValues {
  'candidate.create': CandidateCreateResult;
  'candidate.transition': {
    readonly candidate_id: string;
    readonly from: CandidateState;
    readonly to: CandidateState;
    readonly state_changed_at: number;
    // スヌーズの終わり（snooze_elapsed）のときだけ: 遷移の前に行にあったスヌーズの期限（UTC の Unix ミリ秒。snoozed の行は
    // 表の CHECK で必ず持つ。型の null は読み出しの形に合わせたもので、来たら再通知の ID を作らない）。遷移で行の期限は消えるので、本人の指定した再通知の ID（スヌーズの期限ごと。ADR 0207）は、同じ
    // transaction で読んだこの値から作る。ほかの遷移では付けない。
    readonly elapsed_snooze_until?: number | null;
  };
  'candidate.list': {
    readonly candidates: readonly CandidateRow[];
    // limit で切ったときに true。
    readonly truncated: boolean;
    // truncated のとき、続きを読む位置（次の命令の after に渡す）。切れなければ null。
    readonly next_after: CandidateListCursor | null;
  };
  // origins は由来の辺（derivations）。候補が無いときは空。根拠の再取得で取り直す先を引く（ADR 0130）。
  // locations は由来の元情報の位置（ADR 0201）。控えていない候補・題と抄録を消した候補は空。
  'candidate.get': {
    readonly candidate: CandidateRow | null;
    readonly origins: readonly CandidateOriginInput[];
    readonly locations: readonly CandidateOriginLocationInput[];
  };
  'candidate.origin_scopes': {
    readonly origins: readonly {
      readonly source_kind: CandidateOriginInput['source_kind'];
      readonly source_id: string;
      readonly scopes: readonly {
        readonly account_id: string;
        readonly scope_id: string;
      }[];
    }[];
  };
  'candidate.counts': Readonly<Record<CandidateState, number>>;
  'candidate.alert_settings_get': CandidateAlertSettingsValue;
  'candidate.alert_settings_set': CandidateAlertSettingsValue;
  'candidate.alert_records': {
    readonly records: readonly CandidateDeliveryRecord[];
  };
  'candidate.alert_intent': { readonly delivery_id: string };
  'candidate.alert_settle': {
    readonly delivery_id: string;
    readonly status: 'delivered' | 'delivery_unknown';
  };
  // delivery_unknown にした記録の数。
  'candidate.alert_recover': { readonly recovered: number };
  'candidate.sweep': {
    // 題・抄録を消した候補の ID。
    readonly content_deleted: readonly string[];
    // 識別子の行ごと消した候補の ID。
    readonly deleted: readonly string[];
  };
}

export type CandidateOpValue = CandidateOpValues[CandidateOpKind];

export type CandidateOpResult =
  | { readonly ok: true; readonly value: CandidateOpValue }
  | {
      readonly ok: false;
      // rejected: 書いていないことが確か。unknown: COMMIT の失敗で成否不明。
      readonly outcome: 'rejected' | 'unknown';
      readonly reasons: readonly string[];
    };

export interface CandidateStoreResult {
  readonly result: CandidateOpResult;
  readonly halt: boolean;
}

export const CANDIDATE_WRITE_OPS: ReadonlySet<CandidateOpKind> = new Set([
  'candidate.create',
  'candidate.transition',
  'candidate.sweep',
  'candidate.alert_settings_set',
  'candidate.alert_intent',
  'candidate.alert_settle',
  'candidate.alert_recover',
]);

const OP_KINDS: ReadonlySet<string> = new Set<CandidateOpKind>([
  'candidate.create',
  'candidate.transition',
  'candidate.list',
  'candidate.get',
  'candidate.origin_scopes',
  'candidate.counts',
  'candidate.alert_settings_get',
  'candidate.alert_settings_set',
  'candidate.alert_records',
  'candidate.alert_intent',
  'candidate.alert_settle',
  'candidate.alert_recover',
  'candidate.sweep',
]);

// --- 形の検査 ---

function utcMillis(value: unknown): number | null {
  if (typeof value !== 'string' || !UTC_TIME.test(value)) return null;
  const millis = Date.parse(value);
  if (!Number.isFinite(millis)) return null;
  // 暦にない日時（2 月 30 日）は Date.parse が繰り上げる。繰り上げた値を行に入れない。
  return new Date(millis).toISOString().slice(0, 19) === value.slice(0, 19)
    ? millis
    : null;
}

function deadlineReasons(deadline: unknown): string[] {
  if (deadline === null || typeof deadline !== 'object')
    return ['deadline_invalid'];
  const item = deadline as Record<string, unknown>;
  switch (item['kind']) {
    case 'instant':
      return typeof item['local_datetime'] === 'string' &&
        LOCAL_DATE_TIME.test(item['local_datetime']) &&
        typeof item['zone'] === 'string' &&
        isCandidateZone(item['zone'])
        ? []
        : ['deadline_invalid'];
    case 'date':
      return typeof item['date'] === 'string' && LOCAL_DATE.test(item['date'])
        ? []
        : ['deadline_invalid'];
    case 'unresolved':
      return typeof item['reason'] === 'string' &&
        UNRESOLVED_REASONS.has(item['reason'])
        ? []
        : ['deadline_invalid'];
    case 'none':
      return [];
    default:
      return ['deadline_invalid'];
  }
}

function createReasons(input: unknown): string[] {
  if (input === null || typeof input !== 'object') return ['input_invalid'];
  const item = input as Partial<CandidateCreateInput>;
  const reasons: string[] = [];
  if (!isUuid(item.candidate_id)) reasons.push('candidate_id_invalid');
  if (
    typeof item.candidate_kind !== 'string' ||
    !KINDS.has(item.candidate_kind)
  )
    reasons.push('candidate_kind_invalid');
  if (!isHex64(item.notification_key)) reasons.push('notification_key_invalid');
  if (item.request_entity_id !== null && !isUuid(item.request_entity_id))
    reasons.push('request_entity_id_invalid');
  if (
    (item.request_entity_id === null) !== (item.request_revision === null) ||
    (item.request_revision !== null &&
      (typeof item.request_revision !== 'string' ||
        !REVISION.test(item.request_revision) ||
        item.request_revision === '0'))
  )
    reasons.push('request_revision_invalid');
  if (
    item.source_revision !== null &&
    (typeof item.source_revision !== 'string' ||
      item.source_revision === '' ||
      item.source_revision.length > 256)
  )
    reasons.push('source_revision_invalid');
  reasons.push(...deadlineReasons(item.deadline));
  if (typeof item.initial_import !== 'boolean')
    reasons.push('initial_import_invalid');
  if (typeof item.unread_partial !== 'boolean')
    reasons.push('unread_partial_invalid');
  const related = item.related_analysis;
  if (
    related !== null &&
    (related === undefined ||
      typeof related !== 'object' ||
      !isUuid(related.group_id) ||
      !Number.isSafeInteger(related.analysis_revision) ||
      related.analysis_revision < 1 ||
      !isHex64(related.source_set_hash) ||
      !Number.isSafeInteger(related.published_generation) ||
      related.published_generation < 0)
  )
    reasons.push('related_analysis_invalid');
  const received = utcMillis(item.received_at);
  const created = utcMillis(item.created_at);
  if (received === null) reasons.push('received_at_invalid');
  if (created === null) reasons.push('created_at_invalid');
  if (!isSealedBlob(item.title)) reasons.push('title_invalid');
  if (item.excerpt !== null && !isSealedBlob(item.excerpt))
    reasons.push('excerpt_invalid');
  if (
    Array.isArray(item.origins) &&
    item.origins.length >= 1 &&
    item.origins.length <= 64 &&
    item.origins.every(
      (origin) =>
        origin !== null &&
        typeof origin === 'object' &&
        ORIGIN_KINDS.has(origin.source_kind) &&
        typeof origin.source_id === 'string' &&
        origin.source_id !== '' &&
        origin.source_id.length <= 512,
    )
  ) {
    const keys = item.origins.map(
      (origin) => `${origin.source_kind}\u0000${origin.source_id}`,
    );
    if (new Set(keys).size !== keys.length) reasons.push('origins_invalid');
  } else reasons.push('origins_invalid');
  if (item.locations !== undefined) reasons.push(...locationReasons(item));
  return reasons;
}

const SHORT_TEXT = (value: unknown, max: number): boolean =>
  typeof value === 'string' && value !== '' && value.length <= max;

// 由来の位置の形。由来の元情報（source_item の辺）ごとに高々 1 つ。予定はカレンダーの ID を持ち、引用の位置はメールだけ。
function locationReasons(item: Partial<CandidateCreateInput>): string[] {
  const locations = item.locations;
  if (!Array.isArray(locations) || locations.length > 64)
    return ['locations_invalid'];
  const sourceItems = new Set(
    (Array.isArray(item.origins) ? item.origins : [])
      .filter((origin) => origin?.source_kind === 'source_item')
      .map((origin) => origin.source_id),
  );
  const seen = new Set<string>();
  for (const location of locations as readonly unknown[]) {
    if (location === null || typeof location !== 'object')
      return ['locations_invalid'];
    const entry = location as Partial<CandidateOriginLocationInput>;
    const quote = entry.quote;
    const quoteOk =
      quote === null ||
      (quote !== undefined &&
        typeof quote === 'object' &&
        entry.resource === 'mail' &&
        (quote.part === 'subject' || quote.part === 'body') &&
        Number.isSafeInteger(quote.start) &&
        Number.isSafeInteger(quote.end) &&
        quote.start >= 0 &&
        quote.end > quote.start);
    if (
      !SHORT_TEXT(entry.source_id, 256) ||
      !sourceItems.has(entry.source_id as string) ||
      seen.has(entry.source_id as string) ||
      (entry.provider !== 'google' && entry.provider !== 'microsoft') ||
      !SHORT_TEXT(entry.connection_id, 256) ||
      !SHORT_TEXT(entry.account_id, 256) ||
      !SHORT_TEXT(entry.scope_id, 256) ||
      (entry.resource !== 'calendar' && entry.resource !== 'mail') ||
      typeof entry.container_id !== 'string' ||
      entry.container_id.length > 1024 ||
      (entry.resource === 'calendar') !== (entry.container_id !== '') ||
      !quoteOk
    )
      return ['locations_invalid'];
    seen.add(entry.source_id as string);
  }
  return [];
}

function transitionReasons(input: unknown): string[] {
  if (input === null || typeof input !== 'object') return ['input_invalid'];
  const item = input as Partial<CandidateTransitionInput>;
  const reasons: string[] = [];
  if (!isUuid(item.candidate_id)) reasons.push('candidate_id_invalid');
  if (
    typeof item.event !== 'string' ||
    !(CANDIDATE_EVENTS as readonly string[]).includes(item.event)
  )
    reasons.push('event_invalid');
  if (
    typeof item.expected_state !== 'string' ||
    !(CANDIDATE_STATES as readonly string[]).includes(item.expected_state)
  )
    reasons.push('expected_state_invalid');
  if (typeof item.zone !== 'string' || !isCandidateZone(item.zone))
    reasons.push('zone_invalid');
  if (utcMillis(item.now) === null) reasons.push('now_invalid');
  // snooze だけが再通知の時刻を持つ。ほかの遷移に付けた時刻は黙って捨てず拒否する。
  if (item.event === 'snooze') {
    if (item.snooze_until === null || utcMillis(item.snooze_until) === null)
      reasons.push('snooze_until_invalid');
  } else if (item.snooze_until !== null)
    reasons.push('snooze_until_unexpected');
  return reasons;
}

// 命令の形の検査。理由が空なら形は正しい。
export function candidateOpShapeReasons(op: CandidateOp): string[] {
  if (op === null || typeof op !== 'object' || !OP_KINDS.has(op.kind))
    return ['kind_invalid'];
  switch (op.kind) {
    case 'candidate.create':
      return createReasons(op.input);
    case 'candidate.transition':
      return transitionReasons(op.input);
    case 'candidate.list': {
      const reasons: string[] = [];
      if (
        !Number.isSafeInteger(op.limit) ||
        op.limit < 1 ||
        op.limit > CANDIDATE_LIST_LIMIT
      )
        reasons.push('limit_invalid');
      if (
        op.states !== undefined &&
        (!Array.isArray(op.states) ||
          op.states.length === 0 ||
          !op.states.every((state) =>
            (CANDIDATE_STATES as readonly string[]).includes(state),
          ))
      )
        reasons.push('states_invalid');
      if (
        op.after !== undefined &&
        (op.after === null ||
          typeof op.after !== 'object' ||
          !Number.isSafeInteger(op.after.received_at) ||
          !isUuid(op.after.candidate_id))
      )
        reasons.push('after_invalid');
      return reasons;
    }
    case 'candidate.get':
    case 'candidate.origin_scopes':
      return isUuid(op.candidate_id) ? [] : ['candidate_id_invalid'];
    case 'candidate.counts':
    case 'candidate.alert_settings_get':
    case 'candidate.alert_recover':
      return [];
    case 'candidate.alert_settings_set': {
      const reasons: string[] = [];
      if (
        typeof op.expected_revision !== 'string' ||
        !REVISION.test(op.expected_revision)
      )
        reasons.push('expected_revision_invalid');
      if (op.os_notification !== 'on' && op.os_notification !== 'off')
        reasons.push('os_notification_invalid');
      if (utcMillis(op.now) === null) reasons.push('now_invalid');
      return reasons;
    }
    case 'candidate.alert_records':
      return isHex64(op.notification_key) ? [] : ['notification_key_invalid'];
    case 'candidate.alert_intent':
      return alertIntentReasons(op.input);
    case 'candidate.alert_settle': {
      const reasons: string[] = [];
      if (!isUuid(op.delivery_id)) reasons.push('delivery_id_invalid');
      if (op.status !== 'delivered' && op.status !== 'delivery_unknown')
        reasons.push('status_invalid');
      return reasons;
    }
    case 'candidate.sweep':
      return utcMillis(op.now) === null ? ['now_invalid'] : [];
  }
}

function alertIntentReasons(input: CandidateAlertIntentInput): string[] {
  if (input === null || typeof input !== 'object') return ['input_invalid'];
  const reasons: string[] = [];
  if (!isUuid(input.delivery_id)) reasons.push('delivery_id_invalid');
  if (!isHex64(input.notification_key))
    reasons.push('notification_key_invalid');
  if (
    typeof input.reminder_id !== 'string' ||
    (input.reminder_id !== '' && !isUuid(input.reminder_id))
  )
    reasons.push('reminder_id_invalid');
  if (
    typeof input.settings_revision !== 'string' ||
    !REVISION.test(input.settings_revision)
  )
    reasons.push('settings_revision_invalid');
  if (utcMillis(input.intent_at) === null) reasons.push('intent_at_invalid');
  return reasons;
}

// --- 読み取り ---

interface SqlRow {
  candidate_id: string;
  kind: CandidateKind;
  state: CandidateState;
  notification_key: string;
  request_entity_id: string | null;
  request_revision: number | null;
  source_revision: string | null;
  deadline_kind: 'instant' | 'date' | 'unresolved' | 'none';
  deadline_local: string | null;
  deadline_zone: string | null;
  deadline_reason: string | null;
  initial_import: number;
  unread_partial: number;
  related_group_id: string | null;
  related_analysis_revision: number | null;
  related_source_set_hash: string | null;
  related_published_generation: number | null;
  created_at: number;
  received_at: number;
  state_changed_at: number;
  snooze_until: number | null;
  closed_at: number | null;
  key_delete_at: number | null;
  content_deleted_at: number | null;
  title_blob_id: string | null;
  excerpt_blob_id: string | null;
}

const COLUMNS = `candidate_id, kind, state, notification_key, request_entity_id, request_revision, source_revision,
  deadline_kind, deadline_local, deadline_zone, deadline_reason, initial_import, unread_partial,
  related_group_id, related_analysis_revision, related_source_set_hash, related_published_generation,
  created_at, received_at, state_changed_at, snooze_until, closed_at, key_delete_at, content_deleted_at,
  title_blob_id, excerpt_blob_id`;

interface BlobSqlRow {
  blob_id: string;
  format_version: number;
  key_id: string;
  nonce: Buffer;
  ciphertext: Buffer;
  tag: Buffer;
}

function readBlob(
  db: SqliteDatabase,
  blobId: string | null,
): CandidateBlobOutput | null {
  if (blobId === null) return null;
  const row = db
    .prepare(
      'SELECT blob_id, format_version, key_id, nonce, ciphertext, tag FROM sealed_blobs WHERE blob_id = ?',
    )
    .get(blobId) as BlobSqlRow | undefined;
  if (row === undefined) return null;
  return {
    blob_id: row.blob_id,
    format_version: row.format_version,
    key_id: row.key_id,
    nonce: new Uint8Array(row.nonce),
    ciphertext: new Uint8Array(row.ciphertext),
    tag: new Uint8Array(row.tag),
  };
}

function deadlineOf(row: SqlRow): CandidateDeadlineInput {
  switch (row.deadline_kind) {
    case 'instant':
      return {
        kind: 'instant',
        local_datetime: row.deadline_local ?? '',
        zone: row.deadline_zone ?? '',
      };
    case 'date':
      return { kind: 'date', date: row.deadline_local ?? '' };
    case 'unresolved':
      return { kind: 'unresolved', reason: row.deadline_reason ?? '' };
    case 'none':
      return { kind: 'none' };
  }
}

// domain の Deadline（原文は封筒の中なので空にする。期限の判定は原文を使わない）。
function domainDeadline(row: SqlRow): Deadline {
  switch (row.deadline_kind) {
    case 'instant':
      return {
        kind: 'instant',
        local_datetime: row.deadline_local ?? '',
        zone: row.deadline_zone ?? '',
        original_text: '',
      };
    case 'date':
      return {
        kind: 'date',
        date: row.deadline_local ?? '',
        original_text: '',
      };
    case 'unresolved':
      return {
        kind: 'unresolved',
        reason: (row.deadline_reason ?? 'conflict') as Extract<
          Deadline,
          { kind: 'unresolved' }
        >['reason'],
        original_text: '',
      };
    case 'none':
      return { kind: 'none' };
  }
}

// 候補ごとの結び付いた操作の ID（ADR 0199）。結び付きは承認の行（approvals.candidate_id。方針による自動承認で候補を
// 起点にしたものだけが持つ。0015 の trigger）にだけあり、別の表を持たない。取り消しの補償の操作は画面の承認で
// candidate_id を持たないので入らない。
function operationIdsByCandidate(
  db: SqliteDatabase,
  candidateIds: readonly string[],
): Map<string, string[]> {
  const linked = new Map<string, string[]>();
  if (candidateIds.length === 0) return linked;
  const rows = db
    .prepare(
      `SELECT candidate_id, operation_id, min(approved_at) AS approved_at FROM approvals
        WHERE candidate_id IN (SELECT value FROM json_each(?))
        GROUP BY candidate_id, operation_id
        ORDER BY candidate_id, approved_at, operation_id`,
    )
    .all(JSON.stringify(candidateIds)) as {
    candidate_id: string;
    operation_id: string;
  }[];
  for (const row of rows) {
    const list = linked.get(row.candidate_id);
    if (list === undefined) linked.set(row.candidate_id, [row.operation_id]);
    else list.push(row.operation_id);
  }
  return linked;
}

function toRow(
  db: SqliteDatabase,
  row: SqlRow,
  withExcerpt: boolean,
  operationIds: readonly string[],
): CandidateRow {
  return {
    candidate_id: row.candidate_id,
    candidate_kind: row.kind,
    state: row.state,
    notification_key: row.notification_key,
    request_entity_id: row.request_entity_id,
    request_revision: row.request_revision,
    source_revision: row.source_revision,
    deadline: deadlineOf(row),
    initial_import: row.initial_import === 1,
    unread_partial: row.unread_partial === 1,
    related_analysis:
      row.related_group_id === null
        ? null
        : {
            group_id: row.related_group_id,
            analysis_revision: row.related_analysis_revision ?? 0,
            source_set_hash: row.related_source_set_hash ?? '',
            published_generation: row.related_published_generation ?? 0,
          },
    created_at: row.created_at,
    received_at: row.received_at,
    state_changed_at: row.state_changed_at,
    snooze_until: row.snooze_until,
    closed_at: row.closed_at,
    key_delete_at: row.key_delete_at,
    content_deleted_at: row.content_deleted_at,
    title: readBlob(db, row.title_blob_id),
    excerpt: withExcerpt ? readBlob(db, row.excerpt_blob_id) : null,
    operation_ids: [...operationIds],
  };
}

function listCandidates(
  db: SqliteDatabase,
  op: Extract<CandidateOp, { kind: 'candidate.list' }>,
): CandidateOpValues['candidate.list'] {
  const states = op.states ?? CANDIDATE_STATES;
  const placeholders = states.map(() => '?').join(', ');
  // 位置の指定は keyset（受信の新しい順・同じ受信は ID の昇順）。途中で状態が変わった行があっても、同じ行を 2 度読まず、
  // 読み残さない。
  const after = op.after;
  const cursorSql =
    after === undefined
      ? ''
      : ' AND (received_at < ? OR (received_at = ? AND candidate_id > ?))';
  const cursorArgs =
    after === undefined
      ? []
      : [after.received_at, after.received_at, after.candidate_id];
  const rows = db
    .prepare(
      `SELECT ${COLUMNS} FROM notification_candidates WHERE state IN (${placeholders})${cursorSql}
        ORDER BY received_at DESC, candidate_id LIMIT ?`,
    )
    .all(...states, ...cursorArgs, op.limit + 1) as SqlRow[];
  const truncated = rows.length > op.limit;
  const page = rows.slice(0, op.limit);
  const last = page[page.length - 1];
  const linked = operationIdsByCandidate(
    db,
    page.map((row) => row.candidate_id),
  );
  return {
    candidates: page.map((row) =>
      toRow(db, row, false, linked.get(row.candidate_id) ?? []),
    ),
    truncated,
    next_after:
      truncated && last !== undefined
        ? { received_at: last.received_at, candidate_id: last.candidate_id }
        : null,
  };
}

function getCandidate(
  db: SqliteDatabase,
  candidateId: string,
): CandidateOpValues['candidate.get'] {
  const row = db
    .prepare(
      `SELECT ${COLUMNS} FROM notification_candidates WHERE candidate_id = ?`,
    )
    .get(candidateId) as SqlRow | undefined;
  if (row === undefined) return { candidate: null, origins: [], locations: [] };
  const origins = readDerivationsByArtifact(db, {
    artifact_kind: 'notification_candidate',
    artifact_id: candidateId,
  }).map((edge) => ({
    // 候補の由来は作成時に turn か source_item だけを書く（createReasons の ORIGIN_KINDS）。
    source_kind: edge.source_kind as CandidateOriginInput['source_kind'],
    source_id: edge.source_id,
  }));
  const linked = operationIdsByCandidate(db, [candidateId]);
  return {
    candidate: toRow(db, row, true, linked.get(candidateId) ?? []),
    origins,
    locations: readLocations(db, candidateId),
  };
}

interface LocationSqlRow {
  source_id: string;
  provider: 'google' | 'microsoft';
  connection_id: string;
  account_id: string;
  scope_id: string;
  resource: 'calendar' | 'mail';
  container_id: string;
  quote_part: 'subject' | 'body' | null;
  quote_start: number | null;
  quote_end: number | null;
}

function readLocations(
  db: SqliteDatabase,
  candidateId: string,
): CandidateOriginLocationInput[] {
  const rows = db
    .prepare(
      'SELECT source_id, provider, connection_id, account_id, scope_id, resource, container_id, quote_part, quote_start, quote_end FROM candidate_origin_locations WHERE candidate_id = ? ORDER BY source_id',
    )
    .all(candidateId) as LocationSqlRow[];
  return rows.map((row) => ({
    source_id: row.source_id,
    provider: row.provider,
    connection_id: row.connection_id,
    account_id: row.account_id,
    scope_id: row.scope_id,
    resource: row.resource,
    container_id: row.container_id,
    quote:
      row.quote_part === null ||
      row.quote_start === null ||
      row.quote_end === null
        ? null
        : { part: row.quote_part, start: row.quote_start, end: row.quote_end },
  }));
}

export function countCandidates(
  db: SqliteDatabase,
): Record<CandidateState, number> {
  const counts = Object.fromEntries(
    CANDIDATE_STATES.map((state) => [state, 0]),
  ) as Record<CandidateState, number>;
  const rows = db
    .prepare(
      'SELECT state, count(*) AS value FROM notification_candidates GROUP BY state',
    )
    .all() as { state: CandidateState; value: number }[];
  for (const row of rows) counts[row.state] = row.value;
  return counts;
}

function originScopes(
  db: SqliteDatabase,
  candidateId: string,
): CandidateOpValues['candidate.origin_scopes'] {
  const edges = readDerivationsByArtifact(db, {
    artifact_kind: 'notification_candidate',
    artifact_id: candidateId,
  });
  const scopesOf = db.prepare(
    'SELECT account_id, scope_id FROM source_items WHERE remote_id = ? ORDER BY account_id, scope_id',
  );
  return {
    origins: edges.map((edge) => ({
      source_kind: edge.source_kind as CandidateOriginInput['source_kind'],
      source_id: edge.source_id,
      scopes:
        edge.source_kind === 'source_item'
          ? (scopesOf.all(edge.source_id) as {
              account_id: string;
              scope_id: string;
            }[])
          : [],
    })),
  };
}

// --- 書込み ---

function originExists(
  db: SqliteDatabase,
  origin: CandidateOriginInput,
): boolean {
  const sql =
    origin.source_kind === 'turn'
      ? 'SELECT 1 FROM turns WHERE turn_id = ?'
      : 'SELECT 1 FROM source_items WHERE remote_id = ? LIMIT 1';
  return db.prepare(sql).get(origin.source_id) !== undefined;
}

function insertBlob(
  db: SqliteDatabase,
  purpose: 'candidate_title' | 'candidate_excerpt',
  candidateId: string,
  blob: SealedBlobInput,
  now: number,
): void {
  db.prepare(
    "INSERT INTO sealed_blobs (blob_id, purpose, owner_table, owner_id, owner_version, format_version, key_id, nonce, ciphertext, tag, created_at, delete_at) VALUES (?, ?, 'notification_candidates', ?, 0, ?, ?, ?, ?, ?, ?, NULL)",
  ).run(
    blob.blob_id,
    purpose,
    candidateId,
    blob.format_version,
    blob.key_id,
    Buffer.from(blob.nonce),
    Buffer.from(blob.ciphertext),
    Buffer.from(blob.tag),
    now,
  );
}

function createCandidate(
  db: SqliteDatabase,
  input: CandidateCreateInput,
): CandidateCreateResult {
  // 0. 由来がまだあること。忘却・期限切れで消えた発言・元情報から候補を作らない。
  for (const origin of input.origins)
    if (!originExists(db, origin))
      throw new CandidateRejection(['origin_not_found']);
  // 1. 同じ識別子の候補があれば作らない（状態が何でも。却下・解決の後も、識別子が残る間は作らない）。
  const existing = db
    .prepare(
      'SELECT candidate_id, state FROM notification_candidates WHERE notification_key = ?',
    )
    .get(input.notification_key) as
    { candidate_id: string; state: CandidateState } | undefined;
  if (existing !== undefined)
    return {
      result: 'duplicate',
      candidate_id: existing.candidate_id,
      state: existing.state,
    };
  const sameId = db
    .prepare('SELECT 1 FROM notification_candidates WHERE candidate_id = ?')
    .get(input.candidate_id);
  if (sameId !== undefined)
    throw new CandidateRejection(['candidate_id_exists']);
  // 2. 題・抄録・行・由来の辺。
  const created = utcMillis(input.created_at) as number;
  const received = utcMillis(input.received_at) as number;
  insertBlob(db, 'candidate_title', input.candidate_id, input.title, created);
  if (input.excerpt !== null)
    insertBlob(
      db,
      'candidate_excerpt',
      input.candidate_id,
      input.excerpt,
      created,
    );
  const deadline = input.deadline;
  db.prepare(
    `INSERT INTO notification_candidates (
       candidate_id, request_entity_id, request_revision, source_revision, kind, notification_key,
       title_blob_id, excerpt_blob_id, state, closed_at, key_delete_at,
       created_at, received_at, state_changed_at,
       deadline_kind, deadline_local, deadline_zone, deadline_reason,
       initial_import, unread_partial, snooze_until,
       related_group_id, related_analysis_revision, related_source_set_hash, related_published_generation,
       content_deleted_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL)`,
  ).run(
    input.candidate_id,
    input.request_entity_id,
    input.request_revision === null ? null : Number(input.request_revision),
    input.source_revision,
    input.candidate_kind,
    input.notification_key,
    input.title.blob_id,
    input.excerpt === null ? null : input.excerpt.blob_id,
    created,
    received,
    created,
    deadline.kind,
    deadline.kind === 'instant'
      ? deadline.local_datetime
      : deadline.kind === 'date'
        ? deadline.date
        : null,
    deadline.kind === 'instant' ? deadline.zone : null,
    deadline.kind === 'unresolved' ? deadline.reason : null,
    input.initial_import ? 1 : 0,
    input.unread_partial ? 1 : 0,
    input.related_analysis?.group_id ?? null,
    input.related_analysis?.analysis_revision ?? null,
    input.related_analysis?.source_set_hash ?? null,
    input.related_analysis?.published_generation ?? null,
  );
  for (const origin of input.origins)
    writeDerivation(db, {
      artifact_kind: 'notification_candidate',
      artifact_id: input.candidate_id,
      source_kind: origin.source_kind,
      source_id: origin.source_id,
      created_at: created,
    });
  // 由来の位置は辺の後に書く（0026 の trigger が辺のある元情報だけを受ける）。
  const writeLocation = db.prepare(
    'INSERT INTO candidate_origin_locations (candidate_id, source_id, provider, connection_id, account_id, scope_id, resource, container_id, quote_part, quote_start, quote_end) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const location of input.locations ?? [])
    writeLocation.run(
      input.candidate_id,
      location.source_id,
      location.provider,
      location.connection_id,
      location.account_id,
      location.scope_id,
      location.resource,
      location.container_id,
      location.quote?.part ?? null,
      location.quote?.start ?? null,
      location.quote?.end ?? null,
    );
  return { result: 'created', candidate_id: input.candidate_id };
}

const CLOSING: ReadonlySet<CandidateState> = new Set(['dismissed', 'resolved']);

function transitionCandidate(
  db: SqliteDatabase,
  input: CandidateTransitionInput,
): CandidateOpValues['candidate.transition'] {
  const row = db
    .prepare(
      `SELECT ${COLUMNS} FROM notification_candidates WHERE candidate_id = ?`,
    )
    .get(input.candidate_id) as SqlRow | undefined;
  if (row === undefined) throw new CandidateRejection(['candidate_not_found']);
  if (row.state !== input.expected_state)
    throw new CandidateRejection(['state_mismatch']);
  const now = utcMillis(input.now) as number;
  if (now < row.state_changed_at)
    throw new CandidateRejection(['time_backwards']);
  const next = candidateTransition(row.state, input.event);
  if (next === null) throw new CandidateRejection(['transition_not_allowed']);

  // 時計から起こす遷移は、行を読み直して同じ判断になるときだけ書く。
  if (input.event === 'deadline_passed' || input.event === 'snooze_elapsed') {
    const due = candidateDueEvent(
      {
        state: row.state,
        deadline: domainDeadline(row),
        initial_import: row.initial_import === 1,
        created_at: new Date(row.created_at).toISOString(),
        snooze_until:
          row.snooze_until === null
            ? null
            : new Date(row.snooze_until).toISOString(),
      },
      input.now,
      input.zone,
    );
    if (!due.ok || due.event !== input.event)
      throw new CandidateRejection(['event_not_due']);
  }

  let snooze: number | null = null;
  if (input.event === 'snooze') {
    const check = checkSnoozeUntil(input.now, input.snooze_until as string);
    if (!check.ok) throw new CandidateRejection([`snooze_${check.reason}`]);
    snooze = utcMillis(input.snooze_until) as number;
  }
  const closed = CLOSING.has(next);
  const result = db
    .prepare(
      `UPDATE notification_candidates
          SET state = ?, state_changed_at = ?, snooze_until = ?, closed_at = ?, key_delete_at = ?
        WHERE candidate_id = ? AND state = ?`,
    )
    .run(
      next,
      now,
      snooze,
      closed ? now : null,
      closed ? now + CANDIDATE_KEY_RETENTION_MS : null,
      input.candidate_id,
      input.expected_state,
    );
  if (result.changes !== 1) throw new CandidateRejection(['state_mismatch']);
  return {
    candidate_id: input.candidate_id,
    from: row.state,
    to: next,
    state_changed_at: now,
    ...(input.event === 'snooze_elapsed'
      ? { elapsed_snooze_until: row.snooze_until }
      : {}),
  };
}

// --- 気づきの OS 通知（ADR 0196） ---

export function readCandidateAlertSettings(
  db: SqliteDatabase,
): CandidateAlertSettingsValue {
  const row = db
    .prepare(
      'SELECT os_notification, settings_revision FROM candidate_alert_settings WHERE setting_id = 1',
    )
    .get() as
    | { os_notification: CandidateAlertSetting; settings_revision: number }
    | undefined;
  if (row === undefined)
    return { os_notification: 'off', settings_revision: '0' };
  return {
    os_notification: row.os_notification,
    settings_revision: String(row.settings_revision),
  };
}

function setCandidateAlertSettings(
  db: SqliteDatabase,
  op: Extract<CandidateOp, { kind: 'candidate.alert_settings_set' }>,
): CandidateAlertSettingsValue {
  const current = readCandidateAlertSettings(db);
  if (current.settings_revision !== op.expected_revision)
    throw new CandidateRejection(['settings_revision_conflict']);
  const now = utcMillis(op.now) as number;
  if (current.settings_revision === '0')
    db.prepare(
      'INSERT INTO candidate_alert_settings (setting_id, os_notification, settings_revision, updated_at) VALUES (1, ?, 1, ?)',
    ).run(op.os_notification, now);
  else
    db.prepare(
      'UPDATE candidate_alert_settings SET os_notification = ?, settings_revision = settings_revision + 1, updated_at = ? WHERE setting_id = 1',
    ).run(op.os_notification, now);
  return readCandidateAlertSettings(db);
}

function readDeliveryRecords(
  db: SqliteDatabase,
  notificationKey: string,
): CandidateOpValues['candidate.alert_records'] {
  const records = db
    .prepare(
      'SELECT notification_key, reminder_id, status FROM deliveries WHERE notification_key = ? ORDER BY reminder_id',
    )
    .all(notificationKey) as CandidateDeliveryRecord[];
  return {
    records: records.map((record) => ({
      notification_key: record.notification_key,
      reminder_id: record.reminder_id,
      status: record.status,
    })),
  };
}

// 送出意図を書く。判定（domain の candidateAlertDecision）は Core が先に行い、ここは同じ transaction で最後の保証を確かめる。
function writeAlertIntent(
  db: SqliteDatabase,
  input: CandidateAlertIntentInput,
): CandidateOpValues['candidate.alert_intent'] {
  const settings = readCandidateAlertSettings(db);
  if (settings.os_notification !== 'on')
    throw new CandidateRejection(['alert_setting_off']);
  if (settings.settings_revision !== input.settings_revision)
    throw new CandidateRejection(['settings_revision_conflict']);
  const candidate = db
    .prepare(
      'SELECT state FROM notification_candidates WHERE notification_key = ?',
    )
    .get(input.notification_key) as { state: CandidateState } | undefined;
  if (candidate === undefined)
    throw new CandidateRejection(['candidate_not_found']);
  if (CLOSING.has(candidate.state))
    throw new CandidateRejection(['candidate_closed']);
  const delivered = db
    .prepare(
      'SELECT 1 FROM deliveries WHERE notification_key = ? AND reminder_id = ?',
    )
    .get(input.notification_key, input.reminder_id);
  if (delivered !== undefined)
    throw new CandidateRejection(['already_delivered']);
  const sameId = db
    .prepare('SELECT 1 FROM deliveries WHERE delivery_id = ?')
    .get(input.delivery_id);
  if (sameId !== undefined)
    throw new CandidateRejection(['delivery_id_exists']);
  db.prepare(
    "INSERT INTO deliveries (delivery_id, notification_key, reminder_id, device_id, channel, status, intent_at) VALUES (?, ?, ?, NULL, 'os_notification', 'intent_saved', ?)",
  ).run(
    input.delivery_id,
    input.notification_key,
    input.reminder_id,
    utcMillis(input.intent_at) as number,
  );
  return { delivery_id: input.delivery_id };
}

function settleAlert(
  db: SqliteDatabase,
  op: Extract<CandidateOp, { kind: 'candidate.alert_settle' }>,
): CandidateOpValues['candidate.alert_settle'] {
  const changed = db
    .prepare(
      "UPDATE deliveries SET status = ? WHERE delivery_id = ? AND status = 'intent_saved'",
    )
    .run(op.status, op.delivery_id).changes;
  if (changed !== 1) throw new CandidateRejection(['delivery_not_pending']);
  return { delivery_id: op.delivery_id, status: op.status };
}

function recoverAlerts(
  db: SqliteDatabase,
): CandidateOpValues['candidate.alert_recover'] {
  const recovered = db
    .prepare(
      "UPDATE deliveries SET status = 'delivery_unknown' WHERE status = 'intent_saved' AND channel = 'os_notification'",
    )
    .run().changes;
  return { recovered };
}

// --- 保持の掃除 ---

function deleteBlobs(
  db: SqliteDatabase,
  blobIds: readonly (string | null)[],
): void {
  for (const id of blobIds)
    if (id !== null)
      db.prepare('DELETE FROM sealed_blobs WHERE blob_id = ?').run(id);
}

// 閉じた候補の保持（設計 11 §4・03）。段階は domain の candidateRetentionPhase。
// - identifier_only（閉じてから 7 日以上 97 日未満）: 題・抄録の封筒を消し、識別子と状態だけ残す。
// - delete（97 日以上）: 由来の辺・封筒・行を消す。同じ識別子はここで初めて作り直せる。
// 活動中の候補（closed_at が無い行）は読まない。
function sweepCandidates(
  db: SqliteDatabase,
  nowIso: string,
  nowMs: number,
): CandidateOpValues['candidate.sweep'] {
  const rows = db
    .prepare(
      `SELECT candidate_id, notification_key, state, closed_at, title_blob_id, excerpt_blob_id
         FROM notification_candidates WHERE closed_at IS NOT NULL ORDER BY candidate_id`,
    )
    .all() as {
    candidate_id: string;
    notification_key: string;
    state: CandidateState;
    closed_at: number;
    title_blob_id: string | null;
    excerpt_blob_id: string | null;
  }[];
  const contentDeleted: string[] = [];
  const deleted: string[] = [];
  for (const row of rows) {
    const result = candidateRetentionPhase(
      row.state,
      new Date(row.closed_at).toISOString(),
      nowIso,
    );
    // 時計が読めないときは 1 行も消さない（全体を巻き戻して拒否する）。
    if (!result.ok) throw new CandidateRejection([result.reason]);
    const phase = result.phase;
    if (phase === 'delete') {
      db.prepare(
        'DELETE FROM notification_candidates WHERE candidate_id = ?',
      ).run(row.candidate_id);
      deleteBlobs(db, [row.title_blob_id, row.excerpt_blob_id]);
      db.prepare(
        "DELETE FROM derivations WHERE artifact_kind = 'notification_candidate' AND artifact_id = ?",
      ).run(row.candidate_id);
      // 配信の記録も識別子と一緒に消す（保持は候補の識別子と同じ。policy の candidate_key。ADR 0196）。
      db.prepare('DELETE FROM deliveries WHERE notification_key = ?').run(
        row.notification_key,
      );
      deleted.push(row.candidate_id);
    } else if (
      phase === 'identifier_only' &&
      (row.title_blob_id !== null || row.excerpt_blob_id !== null)
    ) {
      db.prepare(
        'UPDATE notification_candidates SET title_blob_id = NULL, excerpt_blob_id = NULL, content_deleted_at = ? WHERE candidate_id = ?',
      ).run(nowMs, row.candidate_id);
      deleteBlobs(db, [row.title_blob_id, row.excerpt_blob_id]);
      contentDeleted.push(row.candidate_id);
    }
  }
  return { content_deleted: contentDeleted, deleted };
}

const rejected = (reasons: readonly string[]): CandidateOpResult => ({
  ok: false,
  outcome: 'rejected',
  reasons,
});

function failure(error: unknown): CandidateStoreResult {
  if (error instanceof CandidateRejection)
    return { result: rejected(error.reasons), halt: false };
  if (error instanceof Error && error.name === 'CommitUncertain')
    return {
      result: { ok: false, outcome: 'unknown', reasons: ['commit_failed'] },
      halt: true,
    };
  const code = error instanceof Database.SqliteError ? error.code : null;
  if (code === 'SQLITE_BUSY' || code === 'SQLITE_LOCKED')
    return { result: rejected(['database_busy']), halt: false };
  if (code?.startsWith('SQLITE_CONSTRAINT'))
    return {
      result: rejected([
        error instanceof Error && /^[a-z_]{1,64}$/u.test(error.message)
          ? error.message
          : 'constraint_violation',
      ]),
      halt: false,
    };
  return {
    result: rejected([
      code === 'SQLITE_FULL' ? 'database_full' : 'transaction_failed',
    ]),
    halt: true,
  };
}

export interface CandidateContext {
  readonly platform: StoragePlatform;
  readonly halted: boolean;
  // 故障注入の試験用。transaction の本体の後・COMMIT の前に呼ぶ。
  readonly beforeCommit?: (op: CandidateOp) => void;
}

// 候補の命令と照会を 1 件処理する。DB worker の中から呼ぶ。
export function executeCandidateOp(
  db: SqliteDatabase,
  op: CandidateOp,
  context: CandidateContext,
): CandidateStoreResult {
  const shape = candidateOpShapeReasons(op);
  if (shape.length > 0) return { result: rejected(shape), halt: false };
  switch (op.kind) {
    case 'candidate.list':
      return {
        result: { ok: true, value: listCandidates(db, op) },
        halt: false,
      };
    case 'candidate.get':
      return {
        result: { ok: true, value: getCandidate(db, op.candidate_id) },
        halt: false,
      };
    case 'candidate.origin_scopes':
      return {
        result: { ok: true, value: originScopes(db, op.candidate_id) },
        halt: false,
      };
    case 'candidate.counts':
      return {
        result: { ok: true, value: countCandidates(db) },
        halt: false,
      };
    case 'candidate.alert_settings_get':
      return {
        result: { ok: true, value: readCandidateAlertSettings(db) },
        halt: false,
      };
    case 'candidate.alert_records':
      return {
        result: {
          ok: true,
          value: readDeliveryRecords(db, op.notification_key),
        },
        halt: false,
      };
    default:
      break;
  }
  // 書込みを止めた worker は書かない（ADR 0018）。照会は続ける。
  if (context.halted)
    return { result: rejected(['worker_halted']), halt: false };
  const durability = writeConnectionReasons(db, context.platform);
  if (durability.length > 0)
    return {
      result: rejected(['durability_mismatch', ...durability]),
      halt: true,
    };
  const beforeCommit =
    context.beforeCommit === undefined
      ? undefined
      : () => context.beforeCommit?.(op);
  try {
    const run = runImmediate(
      db,
      (): CandidateOpValue => {
        if (op.kind === 'candidate.create')
          return createCandidate(db, op.input);
        if (op.kind === 'candidate.sweep')
          return sweepCandidates(db, op.now, utcMillis(op.now) as number);
        if (op.kind === 'candidate.alert_settings_set')
          return setCandidateAlertSettings(db, op);
        if (op.kind === 'candidate.alert_intent')
          return writeAlertIntent(db, op.input);
        if (op.kind === 'candidate.alert_settle') return settleAlert(db, op);
        if (op.kind === 'candidate.alert_recover') return recoverAlerts(db);
        return transitionCandidate(
          db,
          (op as Extract<CandidateOp, { kind: 'candidate.transition' }>).input,
        );
      },
      beforeCommit,
    );
    return { result: { ok: true, value: run.value }, halt: false };
  } catch (error) {
    return failure(error);
  }
}
