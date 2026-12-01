// コネクターの MCP のツール（ADR 0211）。ブリッジが既に中継している Core の経路（actions.ts）だけを使う。
//
// - 読み取り（buddy.read、readOnlyHint）と書き込み（buddy.write、destructiveHint）を分ける。承認・実行・ペアリング・
//   端末管理の経路はツールにしない（ADR 0143 のまま）。
// - 出力は、人が読める短い日本語の文と、構造化の structuredContent の両方。本文・件名・添付・期限の原文（メールから
//   取った文の断片）・取得対象の ID（メールアドレスを含み得る）・会話の発言は出さない（必要な量に絞る）。
// - 入力は手で検査し、知らない項目・形の違いは具体的なツールのエラー（isError）で返す。
// - Core の拒否は、状態とコードだけを添えたツールのエラーにする。結果が分からない状態の変更・調べ物は自動で送り直さない。

import type { BridgeActions, Reply } from './actions.js';
import { isRecord } from './actions.js';
import type { ConnectorScope } from './connector-store.js';

export interface ToolResult {
  readonly content: readonly { readonly type: 'text'; readonly text: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

export interface ToolDefinition {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly annotations: Record<string, unknown>;
  readonly _meta?: Record<string, unknown>;
}

interface Tool {
  readonly definition: ToolDefinition;
  readonly scope: ConnectorScope;
  readonly run: (
    args: Record<string, unknown>,
    actions: BridgeActions,
  ) => Promise<ToolResult>;
}

export const CANDIDATES_VIEW_URI = 'ui://buddy/candidates.html';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const UTC_TIME =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-5][0-9](\.[0-9]+)?Z$/u;

const CANDIDATE_STATES = [
  'new',
  'seen',
  'acted',
  'dismissed',
  'snoozed',
  'resolved',
] as const;
const ACTIVE_STATES = ['new', 'seen', 'acted'] as const;
const CANDIDATE_EVENTS = [
  'open',
  'act',
  'dismiss',
  'snooze',
  'resolve',
] as const;

const KIND_LABEL: Readonly<Record<string, string>> = {
  schedule_overlap: '予定の重なり',
  mail_deadline: 'メールの期限',
  mail_reply: '返信が要りそうなメール',
  research_done: '調べ物の完了',
};
const STATE_LABEL: Readonly<Record<string, string>> = {
  new: '新着',
  seen: '確認済み',
  acted: '対応した',
  dismissed: '閉じた',
  snoozed: 'スヌーズ中',
  resolved: '解決',
};
const EVENT_LABEL: Readonly<Record<string, string>> = {
  open: '開いた',
  act: '対応した',
  dismiss: '閉じた',
  snooze: 'スヌーズした',
  resolve: '解決にした',
};
const OPERATION_STATE_LABEL: Readonly<Record<string, string>> = {
  awaiting_approval: '承認待ち',
  approved: '承認済み',
  preparing: '準備中',
  dispatching: '送信中',
  reconciling: '結果の確認中',
  succeeded: '完了',
  unknown_held: '結果不明のため保留',
  not_executed: '実行しなかった',
  cancelled: '取り消した',
  superseded: '新しい内容に置き換わった',
};
const OPERATION_KIND_LABEL: Readonly<Record<string, string>> = {
  'mail.labels.change': 'メールのラベルの変更',
  'mail.draft.create': 'メールの下書きの作成',
  'task.create': 'タスクの作成',
  'mail.send': 'メールの送信',
  'calendar.event.update': '予定の変更',
  'calendar.event.create_with_attendees': '参加者のいる予定の作成',
  'mail.trash': 'メールをごみ箱へ移す',
  'mail.draft.delete': 'メールの下書きの削除',
  'task.delete': 'タスクの削除',
  'calendar.event.create': '予定の作成',
  'calendar.event.delete': '予定の削除',
};
const CONNECTION_STATUS_LABEL: Readonly<Record<string, string>> = {
  active: '接続中',
  needs_reauth: '再認証が必要',
  needs_attention: '確認が必要',
  disconnected: '切断',
};
const PROVIDER_LABEL: Readonly<Record<string, string>> = {
  google: 'Google',
  microsoft: 'Microsoft',
};
// 予算の保留の理由（コードは利用者に見せない。ADR 0037 の契約の説明）。
const HOLD_REASON_LABEL: Readonly<Record<string, string>> = {
  config_invalid: '予算の設定の確認が必要',
  clock_regressed: '時計の確認が必要',
  calendar_mismatch: '予算月の確認が必要',
  reservation_pool_unknown: '予約の枠の確認が必要',
  calendar_unavailable: '予算月を読めない',
  limit_reached: '上限に達した',
  overrun_review_pending: '超過の確認待ち',
  ancestor_held: '上の枠が保留中',
};

const labelOf = (
  table: Readonly<Record<string, string>>,
  value: unknown,
): string => (typeof value === 'string' ? (table[value] ?? '不明') : '不明');

// ---- 入力の検査 ----

type Check = (value: unknown) => string | null;

const stringEnum =
  (values: readonly string[]): Check =>
  (value) =>
    typeof value === 'string' && values.includes(value)
      ? null
      : `${values.join('・')} のどれかにしてください。`;

const uuid: Check = (value) =>
  typeof value === 'string' && UUID.test(value)
    ? null
    : 'UUID（小文字の 8-4-4-4-12 の形）にしてください。';

function checkArgs(
  args: Record<string, unknown>,
  required: Readonly<Record<string, Check>>,
  optional: Readonly<Record<string, Check>> = {},
): string | null {
  for (const key of Object.keys(args))
    if (!(key in required) && !(key in optional))
      return `知らない入力の項目です: ${key}`;
  for (const [key, check] of Object.entries(required)) {
    if (!(key in args) || args[key] === undefined) return `${key} が必要です。`;
    const problem = check(args[key]);
    if (problem !== null) return `${key}: ${problem}`;
  }
  for (const [key, check] of Object.entries(optional)) {
    if (!(key in args) || args[key] === undefined || args[key] === null)
      continue;
    const problem = check(args[key]);
    if (problem !== null) return `${key}: ${problem}`;
  }
  return null;
}

export const inputError = (message: string): ToolResult => ({
  content: [{ type: 'text', text: `入力が正しくありません。${message}` }],
  structuredContent: { error: { code: 'invalid_input', message } },
  isError: true,
});

// ---- Core の応答の扱い ----

const CORE_HINT: Readonly<Record<string, string>> = {
  core_unreachable:
    '中枢（Buddy の Core）へ接続できません。中枢が動いているか確かめてください。',
  core_certificate_mismatch:
    '中枢の証明書がブリッジに登録したものと違います。中枢でブリッジのペアリングをやり直してください。',
  device_locked: '中枢がこの窓口からの読み取りを止めています。',
  conflict:
    '気づきの状態が変わっています。一覧を取り直し、今の状態を expected_state に入れてください。',
};

function coreError(reply: Reply): ToolResult {
  const code =
    typeof reply.body['code'] === 'string' ? reply.body['code'] : 'unknown';
  const hint =
    CORE_HINT[code] ??
    (reply.status === 409
      ? CORE_HINT['conflict']
      : reply.status === 422
        ? '中枢が入力を受け付けませんでした（存在しない ID や、許されない遷移・時刻など）。'
        : reply.status === 503
          ? '中枢が一時的に応答できません。成否が分からない変更は、状態を確かめてからやり直してください。'
          : '中枢が要求を断りました。');
  return {
    content: [
      {
        type: 'text',
        text: `${hint}（状態 ${reply.status}、コード ${code}）`,
      },
    ],
    structuredContent: { error: { status: reply.status, code } },
    isError: true,
  };
}

const ok = (reply: Reply): boolean => reply.status >= 200 && reply.status < 300;

// ---- 形を絞る ----

function deadlineOf(value: unknown): Record<string, unknown> {
  // 期限の原文（original_text）はメールなどから取った文の断片なので渡さない。
  if (!isRecord(value)) return { kind: 'none' };
  switch (value['kind']) {
    case 'instant':
      return {
        kind: 'instant',
        local_datetime: value['local_datetime'],
        zone: value['zone'],
      };
    case 'date':
      return { kind: 'date', date: value['date'] };
    case 'unresolved':
      return { kind: 'unresolved' };
    default:
      return { kind: 'none' };
  }
}

function deadlineText(deadline: Record<string, unknown>): string {
  if (deadline['kind'] === 'instant')
    return `期限 ${String(deadline['local_datetime']).replace('T', ' ')}（${String(deadline['zone'])}）`;
  if (deadline['kind'] === 'date') return `期限 ${String(deadline['date'])}`;
  if (deadline['kind'] === 'unresolved')
    return '期限あり（日時は決まっていない）';
  return '期限なし';
}

function candidateOf(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value) || typeof value['candidate_id'] !== 'string')
    return null;
  return {
    candidate_id: value['candidate_id'],
    kind: value['kind'],
    kind_label: labelOf(KIND_LABEL, value['kind']),
    state: value['state'],
    state_label: labelOf(STATE_LABEL, value['state']),
    title: typeof value['title'] === 'string' ? value['title'] : '',
    deadline: deadlineOf(value['deadline']),
    unread_partial: value['unread_partial'] === true,
    operation_count: Array.isArray(value['operation_ids'])
      ? value['operation_ids'].length
      : 0,
  };
}

function candidateLine(candidate: Record<string, unknown>): string {
  return `[${String(candidate['kind_label'])}] ${String(candidate['title'])} — ${deadlineText(candidate['deadline'] as Record<string, unknown>)}・${String(candidate['state_label'])}（id: ${String(candidate['candidate_id'])}）`;
}

// 金額（通貨単位の百万分の一の整数文字列）を、末尾の 0 を落とした 10 進の文字列にする。
export function formatAmount(money: unknown): string | null {
  if (!isRecord(money)) return null;
  const amount = money['amount'];
  const currency = money['currency'];
  if (typeof amount !== 'string' || !/^(0|[1-9][0-9]{0,17})$/u.test(amount))
    return null;
  if (typeof currency !== 'string') return null;
  const value = BigInt(amount);
  const whole = value / 1_000_000n;
  const fraction = (value % 1_000_000n)
    .toString()
    .padStart(6, '0')
    .replace(/0+$/u, '');
  return `${whole.toString()}${fraction === '' ? '' : `.${fraction}`} ${currency}`;
}

// ---- ツール ----

const readAnnotations = (title: string) => ({
  title,
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

const listCandidates: Tool = {
  scope: 'buddy.read',
  definition: {
    name: 'list_candidates',
    title: '気づきの一覧',
    description:
      'Buddy が予定とメールから見つけた「気づき」（予定の重なり・メールの期限・返信が要りそうなメール・調べ物の完了）のうち、いま見るもの（新着・確認済み・対応した）を表示の順に返す。題・期限・状態・状態ごとの件数だけを返し、メールの本文・件名・添付は含まない。',
    inputSchema: {
      type: 'object',
      properties: {
        state: {
          type: 'string',
          enum: [...ACTIVE_STATES],
          description: 'この状態の気づきだけにする（省略するとすべて）。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: '返す件数の上限（既定 20）。',
        },
      },
      additionalProperties: false,
    },
    annotations: readAnnotations('気づきの一覧'),
    _meta: {
      ui: { resourceUri: CANDIDATES_VIEW_URI },
      'ui/resourceUri': CANDIDATES_VIEW_URI,
    },
  },
  run: async (args, actions) => {
    const problem = checkArgs(
      args,
      {},
      {
        state: stringEnum(ACTIVE_STATES),
        limit: (value) =>
          typeof value === 'number' &&
          Number.isInteger(value) &&
          value >= 1 &&
          value <= 50
            ? null
            : '1〜50 の整数にしてください。',
      },
    );
    if (problem !== null) return inputError(problem);
    const reply = await actions.listCandidates();
    if (!ok(reply)) return coreError(reply);
    const list = Array.isArray(reply.body['candidates'])
      ? reply.body['candidates']
      : [];
    const state = args['state'];
    const limit = typeof args['limit'] === 'number' ? args['limit'] : 20;
    const all = list
      .map(candidateOf)
      .filter((value): value is Record<string, unknown> => value !== null)
      .filter(
        (candidate) => state === undefined || candidate['state'] === state,
      );
    const candidates = all.slice(0, limit);
    const counts = isRecord(reply.body['counts']) ? reply.body['counts'] : {};
    const truncated =
      all.length > candidates.length || reply.body['next_cursor'] != null;
    const structured = {
      as_of: reply.body['as_of'] ?? null,
      zone: reply.body['zone'] ?? null,
      counts: Object.fromEntries(
        CANDIDATE_STATES.map((key) => [
          key,
          typeof counts[key] === 'number' ? counts[key] : 0,
        ]),
      ),
      candidates,
      truncated,
    };
    const summary = `気づき ${candidates.length} 件（新着 ${String(structured.counts['new'])}・確認済み ${String(structured.counts['seen'])}・対応した ${String(structured.counts['acted'])}。スヌーズ中 ${String(structured.counts['snoozed'])}）`;
    const lines =
      candidates.length === 0
        ? ['いま見る気づきはありません。']
        : candidates.map(
            (candidate, index) => `${index + 1}. ${candidateLine(candidate)}`,
          );
    if (truncated) lines.push('（ほかにもあります）');
    return {
      content: [{ type: 'text', text: [summary, ...lines].join('\n') }],
      structuredContent: structured,
    };
  },
};

const getCandidateEvidence: Tool = {
  scope: 'buddy.read',
  definition: {
    name: 'get_candidate_evidence',
    title: '気づきの根拠の確かめ',
    description:
      '1 件の気づきについて、Buddy が許可範囲の元の情報を取り直して根拠を確かめられたかと、照合できた引用の数・未読の部分の有無を返す。引用・抄録・本文そのものは返さない。',
    inputSchema: {
      type: 'object',
      properties: {
        candidate_id: {
          type: 'string',
          description: '気づきの ID（list_candidates の candidate_id）。',
        },
      },
      required: ['candidate_id'],
      additionalProperties: false,
    },
    annotations: readAnnotations('気づきの根拠の確かめ'),
  },
  run: async (args, actions) => {
    const problem = checkArgs(args, { candidate_id: uuid });
    if (problem !== null) return inputError(problem);
    const reply = await actions.candidateEvidence(
      args['candidate_id'] as string,
    );
    if (!ok(reply)) return coreError(reply);
    const quotes = Number(reply.body['quote_count'] ?? 0);
    const text = [
      quotes > 0
        ? `根拠を確かめられました（照合できた引用 ${quotes} 件）。`
        : '元の情報を取り直しましたが、照合できた引用はありませんでした。',
      reply.body['unread'] === true ? '読んでいない部分があります。' : '',
      '引用と本文は、この接続には渡しません。',
    ]
      .filter((line) => line !== '')
      .join('');
    return { content: [{ type: 'text', text }], structuredContent: reply.body };
  },
};

const getConnectionStatus: Tool = {
  scope: 'buddy.read',
  definition: {
    name: 'get_connection_status',
    title: '接続と同期の状態',
    description:
      'Buddy が連携している Google・Microsoft のアカウントの接続の状態（接続中・再認証が必要など）と権限の種類を返す。connection_id を渡すと、その接続の同期の状態（最後に取り込んだ時刻・走査中か）も返す。トークン・取得対象の ID は返さない。',
    inputSchema: {
      type: 'object',
      properties: {
        connection_id: {
          type: 'string',
          description: '同期の状態も見る接続の ID（省略すると一覧だけ）。',
        },
      },
      additionalProperties: false,
    },
    annotations: readAnnotations('接続と同期の状態'),
  },
  run: async (args, actions) => {
    const problem = checkArgs(args, {}, { connection_id: uuid });
    if (problem !== null) return inputError(problem);
    const reply = await actions.listConnections();
    if (!ok(reply)) return coreError(reply);
    const connections = (
      Array.isArray(reply.body['connections']) ? reply.body['connections'] : []
    )
      .filter(isRecord)
      .map((entry) => {
        const targets = isRecord(entry['targets']) ? entry['targets'] : {};
        return {
          connection_id: entry['connection_id'],
          provider: entry['provider'],
          provider_label: labelOf(PROVIDER_LABEL, entry['provider']),
          status: entry['status'],
          status_label: labelOf(CONNECTION_STATUS_LABEL, entry['status']),
          access: entry['access'],
          calendar_count: Array.isArray(targets['calendar_ids'])
            ? targets['calendar_ids'].length
            : 0,
          mail_folder_count: Array.isArray(targets['mail_container_ids'])
            ? targets['mail_container_ids'].length
            : 0,
        };
      });
    const lines =
      connections.length === 0
        ? ['連携しているアカウントはありません。']
        : connections.map(
            (entry) =>
              `${entry.provider_label}: ${entry.status_label}（${entry.access === 'read_write' ? '読み書き' : '読み取り'}、カレンダー ${entry.calendar_count}・メールのフォルダー ${entry.mail_folder_count}。id: ${String(entry.connection_id)}）`,
          );
    const structured: Record<string, unknown> = { connections };
    const connectionId = args['connection_id'];
    if (typeof connectionId === 'string') {
      const sync = await actions.connectionSync(connectionId);
      if (!ok(sync)) return coreError(sync);
      const state = isRecord(sync.body['state']) ? sync.body['state'] : {};
      const batch = isRecord(sync.body['active_batch'])
        ? sync.body['active_batch']
        : null;
      const summary = {
        connection_id: connectionId,
        last_incremental_completed_at:
          state['last_incremental_completed_at'] ?? null,
        last_full_reconciled_at: state['last_full_reconciled_at'] ?? null,
        committed_watermark: state['committed_watermark'] ?? null,
        pending_incremental: state['pending_incremental'] === true,
        pending_full: state['pending_full'] === true,
        active_scan:
          batch === null
            ? null
            : { kind: batch['kind'], status: batch['status'] },
        last_attempt_at: sync.body['last_attempt_at'] ?? null,
      };
      structured['sync'] = summary;
      lines.push(
        `同期: 最後の差分の取り込み ${String(summary.last_incremental_completed_at ?? 'まだない')}、${summary.active_scan === null ? '走査はしていない' : '走査中'}。`,
      );
    }
    return {
      content: [{ type: 'text', text: lines.join('\n') }],
      structuredContent: structured,
    };
  },
};

const getStatusOverview: Tool = {
  scope: 'buddy.read',
  definition: {
    name: 'get_status_overview',
    title: '状態の概要',
    description:
      'Buddy の今の状態の概要を返す: 予算の保留の有無と理由、今月の予算の枠ごとの上限・精算済み額・未精算の見込み、承認待ちなど状態ごとの操作の数、気づきの数。会話の発言・操作の中身は返さない。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: readAnnotations('状態の概要'),
  },
  run: async (args, actions) => {
    const problem = checkArgs(args, {});
    if (problem !== null) return inputError(problem);
    const [snapshot, budget] = await Promise.all([
      actions.snapshot(),
      actions.budgetUsage(),
    ]);
    if (!ok(snapshot)) return coreError(snapshot);
    const hold = isRecord(snapshot.body['budget_hold'])
      ? snapshot.body['budget_hold']
      : null;
    const holdReasons =
      hold === null
        ? []
        : [
            ...(Array.isArray(hold['reasons']) ? hold['reasons'] : []),
            ...(Array.isArray(hold['held_pools'])
              ? hold['held_pools']
                  .filter(isRecord)
                  .flatMap((pool) =>
                    Array.isArray(pool['hold_reasons'])
                      ? pool['hold_reasons']
                      : [],
                  )
              : []),
          ].map((reason) => labelOf(HOLD_REASON_LABEL, reason));
    const operations = Array.isArray(snapshot.body['operations'])
      ? snapshot.body['operations'].filter(isRecord)
      : [];
    const operationCounts: Record<string, number> = {};
    for (const operation of operations) {
      const state = String(operation['state']);
      operationCounts[state] = (operationCounts[state] ?? 0) + 1;
    }
    const structured: Record<string, unknown> = {
      view: snapshot.body['view'] ?? null,
      budget_hold: {
        held: hold?.['held'] === true,
        reasons: [...new Set(holdReasons)],
      },
      candidate_count: Array.isArray(snapshot.body['candidates'])
        ? snapshot.body['candidates'].length
        : 0,
      operation_counts: operationCounts,
      budget: null,
    };
    const lines = [
      structured['view'] === 'management_only'
        ? '中枢は管理の情報だけを返しています（ロック中か停止中）。'
        : '中枢は動いています。',
      hold?.['held'] === true
        ? `予算を保留しています（${[...new Set(holdReasons)].join('・') || '理由は中枢の画面で確認'}）。`
        : '予算の保留はありません。',
      `承認待ちの操作 ${operationCounts['awaiting_approval'] ?? 0} 件（承認は Buddy のデスクトップで行います）。`,
    ];
    if (ok(budget)) {
      const months = Array.isArray(budget.body['months'])
        ? budget.body['months'].filter(isRecord)
        : [];
      const current = months.find(
        (month) => month['budget_month'] === budget.body['current_month'],
      );
      const pools = (
        current !== undefined && Array.isArray(current['pools'])
          ? current['pools']
          : []
      )
        .filter(isRecord)
        .map((pool) => ({
          pool_id: pool['pool_id'],
          limit: formatAmount(pool['limit']),
          settled: formatAmount(pool['settled']),
          unsettled_reserved: formatAmount(pool['unsettled_reserved']),
          held:
            Array.isArray(pool['hold_reasons']) &&
            pool['hold_reasons'].length > 0,
        }));
      structured['budget'] = {
        current_month: budget.body['current_month'] ?? null,
        pools,
        pending_reservation_count: Array.isArray(
          budget.body['pending_reservations'],
        )
          ? budget.body['pending_reservations'].length
          : 0,
      };
      for (const pool of pools)
        lines.push(
          `予算の枠 ${String(pool.pool_id)}: 精算済み ${pool.settled ?? '不明'} / 上限 ${pool.limit ?? '不明'}（未精算の見込み ${pool.unsettled_reserved ?? '不明'}）${pool.held ? '・保留中' : ''}`,
        );
    } else {
      lines.push('予算の利用状況は読めませんでした。');
    }
    return {
      content: [{ type: 'text', text: lines.join('\n') }],
      structuredContent: structured,
    };
  },
};

const getOperationStatus: Tool = {
  scope: 'buddy.read',
  definition: {
    name: 'get_operation_status',
    title: '操作の状態',
    description:
      'Buddy の 1 件の操作（メールの送信・予定の作成など、外部へ変更を加える処理）の今の状態（承認待ち・完了・結果不明など）と承認の状態を返す。操作の中身（宛先・本文）は返さない。承認・取り消しはできない。',
    inputSchema: {
      type: 'object',
      properties: {
        operation_id: {
          type: 'string',
          description: '操作の ID。',
        },
      },
      required: ['operation_id'],
      additionalProperties: false,
    },
    annotations: readAnnotations('操作の状態'),
  },
  run: async (args, actions) => {
    const problem = checkArgs(args, { operation_id: uuid });
    if (problem !== null) return inputError(problem);
    const reply = await actions.getOperation(args['operation_id'] as string);
    if (!ok(reply)) return coreError(reply);
    const result = isRecord(reply.body['result']) ? reply.body['result'] : null;
    const structured = {
      operation_id: reply.body['operation_id'] ?? null,
      operation_kind: reply.body['operation_kind'] ?? null,
      operation_kind_label: labelOf(
        OPERATION_KIND_LABEL,
        reply.body['operation_kind'],
      ),
      state: reply.body['state'] ?? null,
      state_label: labelOf(OPERATION_STATE_LABEL, reply.body['state']),
      approval_state: reply.body['approval_state'] ?? null,
      result_status: result?.['status'] ?? null,
    };
    const text = `${structured.operation_kind_label}: ${structured.state_label}${structured.state === 'awaiting_approval' ? '（承認は Buddy のデスクトップで行います）' : ''}${structured.state === 'unknown_held' ? '（結果が分からないため、Buddy は自動で送り直しません）' : ''}`;
    return { content: [{ type: 'text', text }], structuredContent: structured };
  },
};

const updateCandidateState: Tool = {
  scope: 'buddy.write',
  definition: {
    name: 'update_candidate_state',
    title: '気づきの状態の変更',
    description:
      '1 件の気づきの状態を 1 つ進める（open: 開いた、act: 対応した、dismiss: 閉じる、snooze: 指定の時刻まで後回し、resolve: 解決）。expected_state には今の状態を入れ、違えば変更しない。dismiss と resolve の後は元に戻せない。',
    inputSchema: {
      type: 'object',
      properties: {
        candidate_id: {
          type: 'string',
          description: '気づきの ID（list_candidates の candidate_id）。',
        },
        event: { type: 'string', enum: [...CANDIDATE_EVENTS] },
        expected_state: {
          type: 'string',
          enum: [...CANDIDATE_STATES],
          description: '今の状態（list_candidates の state）。',
        },
        snooze_until: {
          type: 'string',
          description:
            'snooze のときだけ必須。再び知らせる時刻（UTC の RFC 3339、末尾は Z）。',
        },
      },
      required: ['candidate_id', 'event', 'expected_state'],
      additionalProperties: false,
    },
    annotations: {
      title: '気づきの状態の変更',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  run: async (args, actions) => {
    const problem = checkArgs(
      args,
      {
        candidate_id: uuid,
        event: stringEnum(CANDIDATE_EVENTS),
        expected_state: stringEnum(CANDIDATE_STATES),
      },
      {
        snooze_until: (value) =>
          typeof value === 'string' &&
          UTC_TIME.test(value) &&
          !Number.isNaN(Date.parse(value))
            ? null
            : 'UTC の RFC 3339（例 2030-01-02T09:00:00Z）にしてください。',
      },
    );
    if (problem !== null) return inputError(problem);
    const event = args['event'] as string;
    const snoozeUntil =
      typeof args['snooze_until'] === 'string' ? args['snooze_until'] : null;
    if (event === 'snooze' && snoozeUntil === null)
      return inputError('snooze には snooze_until が必要です。');
    if (event !== 'snooze' && snoozeUntil !== null)
      return inputError('snooze_until は snooze のときだけ指定できます。');
    const reply = await actions.changeCandidateState(
      args['candidate_id'] as string,
      {
        event,
        expectedState: args['expected_state'] as string,
        snoozeUntil,
      },
    );
    if (!ok(reply)) return coreError(reply);
    const candidate = candidateOf(reply.body);
    if (candidate === null)
      return coreError({
        status: 502,
        body: { code: 'core_response_invalid' },
      });
    return {
      content: [
        {
          type: 'text',
          text: `気づきを${EVENT_LABEL[event] ?? '変更した'}。今の状態: ${String(candidate['state_label'])}（${String(candidate['title'])}）`,
        },
      ],
      structuredContent: { candidate },
    };
  },
};

const requestResearch: Tool = {
  scope: 'buddy.write',
  definition: {
    name: 'request_research',
    title: '調べ物の依頼',
    description:
      'Buddy に調べ物を頼む（Web を検索して要約する裏の処理。予算を使う）。受け付けると、結果は後で「調べ物の完了」の気づきとして届く。すぐに答えられる質問は、その場の答えが返ることもある。',
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          minLength: 1,
          maxLength: 4000,
          description: '調べてほしいこと（日本語の文でよい）。',
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
    annotations: {
      title: '調べ物の依頼',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  run: async (args, actions) => {
    const problem = checkArgs(args, {
      text: (value) =>
        typeof value === 'string' && value.trim() !== '' && value.length <= 4000
          ? null
          : '1〜4000 文字の文にしてください。',
    });
    if (problem !== null) return inputError(problem);
    const reply = await actions.research(args['text'] as string);
    if (!ok(reply)) return coreError(reply);
    const status = reply.body['status'];
    const replyText =
      typeof reply.body['reply_text'] === 'string'
        ? reply.body['reply_text']
        : null;
    const structured = {
      status: status ?? null,
      workflow_id: reply.body['workflow_id'] ?? null,
      reply_text: replyText,
    };
    const text =
      status === 'background'
        ? '調べ物を受け付けました。結果は「調べ物の完了」の気づきとして届きます。'
        : status === 'clarification'
          ? `Buddy が確かめたいことがあります: ${replyText ?? ''}`
          : (replyText ?? '受け付けました。');
    return { content: [{ type: 'text', text }], structuredContent: structured };
  },
};

export const TOOLS: readonly Tool[] = [
  listCandidates,
  getCandidateEvidence,
  getConnectionStatus,
  getStatusOverview,
  getOperationStatus,
  updateCandidateState,
  requestResearch,
];

export function toolsFor(
  scopes: readonly ConnectorScope[],
): readonly ToolDefinition[] {
  return TOOLS.filter((tool) => scopes.includes(tool.scope)).map(
    (tool) => tool.definition,
  );
}

export function findTool(name: string): Tool | undefined {
  return TOOLS.find((tool) => tool.definition.name === name);
}
