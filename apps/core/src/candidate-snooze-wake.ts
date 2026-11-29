// スヌーズの期限の時刻に、気づき（候補）の時間による遷移を回す（B11-05 の P2 の残り、Issue #283、ADR 0207。設計 04 通知の
// 重複と再通知、ADR 0073・0120・0132・0196）。
//
// スヌーズの終わり（snooze_elapsed）は、一覧の要求の前の保守（candidate-list-refresh.ts）でしか見つからなかった。端末が一覧を
// 読まない間は、期限が来ても new に戻らず、本人の指定した再通知（candidate-alerts.ts）も出ない。そこで Core が、スヌーズ中の
// 候補の最も早い期限に、一覧の前と同じ保守（時間による遷移と保持の掃除。根拠の再確認は始めない）を回す（U756）。
// - 予定を立てる時機: start（起動の後、startDelayMs 待ってから。端末が繋ぎ直して一覧を読む間を空ける。U757）、スヌーズの
//   遷移が書けた後（onCandidateWrite）、タイマーが鳴った後。読み取りは 1 つずつ（重ねない）。
// - 待つ時間は、最も早い期限までと上限（maxDelayMs、既定 5 分）の短い方。上限ごとに読み直すので、スリープで単調な時計が
//   止まっても、遅れは上限ほどに収まる。スヌーズ中の候補が無ければタイマーを置かない。
// - 期限が来ていれば保守を回す。回した直後も期限の来た候補が残る（時計の保留・タイムゾーンが無い・保存の失敗）ときは、
//   retryMs（既定 1 分）空けてから回し直す（回し続けない）。
// - 時計とタイマーは注入する（試験は実時間を待たない）。stop の後は予定を立てず、鳴ったタイマーも何もしない。
// - ログは理由のコードだけ（候補 ID・題・時刻を出さない）。
import type {
  CandidateOpValues,
  CandidateWriteListener,
  DbWorkerClient,
} from '@buddy/storage';
import type { CandidateListCursor } from '@buddy/storage';

export const CANDIDATE_SNOOZE_WAKE_MAX_DELAY_MS = 5 * 60_000;
export const CANDIDATE_SNOOZE_WAKE_RETRY_MS = 60_000;
export const CANDIDATE_SNOOZE_WAKE_START_DELAY_MS = 60_000;
// スヌーズ中の候補を読む 1 頁の件数と頁数の上限（異常な件数で止まらなくなるのを防ぐ）。
const PAGE_LIMIT = 500;
const MAX_PAGES = 20;

export interface CandidateSnoozeWakeTimers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface CandidateSnoozeWakeOptions {
  readonly store: Pick<DbWorkerClient, 'candidate'>;
  // 時間による遷移を回す（製品は一覧の前と同じ保守を、根拠の再確認なしで。candidate-list-refresh.ts）。例外を投げてもよい。
  readonly run: () => Promise<void>;
  readonly now: () => Date;
  // 既定は setTimeout（unref）・clearTimeout。
  readonly timers?: CandidateSnoozeWakeTimers;
  readonly maxDelayMs?: number;
  readonly retryMs?: number;
  readonly startDelayMs?: number;
  readonly log: (message: string) => void;
}

export interface CandidateSnoozeWake {
  // 最初の予定を startDelayMs の後に立てる。2 回目以降の呼び出しは何もしない。
  start(): void;
  // DbWorkerClient.onCandidateWrite に渡す受け手。スヌーズの遷移（snooze と snoozed からの遷移）で予定を立て直す。
  readonly observe: CandidateWriteListener;
  // タイマーを外し、以後は予定を立てない。走っている読み取り・保守は止めない（idle で待つ）。
  stop(): void;
  // 走っている読み取り・保守が終わるまで待つ（試験・停止）。
  idle(): Promise<void>;
}

type Earliest =
  | { readonly kind: 'none' }
  | { readonly kind: 'at'; readonly at: number }
  | { readonly kind: 'unreadable' };

const defaultTimers: CandidateSnoozeWakeTimers = {
  set: (run, ms) => {
    const timer = setTimeout(run, ms);
    timer.unref();
    return timer;
  },
  clear: (handle) => {
    clearTimeout(handle as NodeJS.Timeout);
  },
};

export function createCandidateSnoozeWake(
  options: CandidateSnoozeWakeOptions,
): CandidateSnoozeWake {
  const timers = options.timers ?? defaultTimers;
  const maxDelay = options.maxDelayMs ?? CANDIDATE_SNOOZE_WAKE_MAX_DELAY_MS;
  const retry = options.retryMs ?? CANDIDATE_SNOOZE_WAKE_RETRY_MS;
  const startDelay =
    options.startDelayMs ?? CANDIDATE_SNOOZE_WAKE_START_DELAY_MS;
  let timer: unknown = null;
  let started = false;
  let stopped = false;
  // 次の読み取りを待っているか（重ねて頼まれたら 1 回にまとめる）。
  let queued = false;
  let chain: Promise<void> = Promise.resolve();
  // 前に保守を回した時刻（注入した時計のミリ秒）。
  let lastRunAt: number | null = null;

  const disarm = (): void => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };

  const arm = (ms: number): void => {
    disarm();
    if (stopped) return;
    const wait = Math.min(Math.max(0, Math.ceil(ms)), maxDelay);
    timer = timers.set(() => {
      timer = null;
      plan();
    }, wait);
  };

  // スヌーズ中の候補の最も早い期限。期限の欠けた候補（U276）は今すぐ戻す対象なので 0。
  const earliest = async (): Promise<Earliest> => {
    let found: number | null = null;
    let after: CandidateListCursor | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const listed = await options.store.candidate({
        kind: 'candidate.list',
        states: ['snoozed'],
        limit: PAGE_LIMIT,
        ...(after === undefined ? {} : { after }),
      });
      if (!listed.ok) return { kind: 'unreadable' };
      const value = listed.value as CandidateOpValues['candidate.list'];
      for (const row of value.candidates) {
        if (row.state !== 'snoozed') continue;
        const at = row.snooze_until ?? 0;
        found = found === null ? at : Math.min(found, at);
      }
      if (!value.truncated || value.next_after === null) break;
      after = value.next_after;
      if (page + 1 >= MAX_PAGES) options.log('candidate_snooze_wake_truncated');
    }
    return found === null ? { kind: 'none' } : { kind: 'at', at: found };
  };

  const cycle = async (): Promise<void> => {
    for (let pass = 0; pass < 2 && !stopped; pass += 1) {
      const next = await earliest();
      if (stopped) return;
      const now = options.now().getTime();
      if (next.kind === 'unreadable') {
        options.log('candidate_snooze_wake_unreadable');
        arm(retry);
        return;
      }
      if (next.kind === 'none') {
        disarm();
        return;
      }
      if (next.at > now) {
        arm(next.at - now);
        return;
      }
      // 期限が来ている。直前に回したばかりなら（遷移できなかった）、間を空けてから回し直す。
      // 時計が戻ったときも、回した時刻から retry 以内なら回さない。
      if (lastRunAt !== null && Math.abs(now - lastRunAt) < retry) {
        arm(retry - Math.abs(now - lastRunAt));
        return;
      }
      lastRunAt = now;
      try {
        await options.run();
      } catch {
        options.log('candidate_snooze_wake_failed');
      }
      // 回した後にもう一度読み、次の予定を立てる（2 回目は回さずに予定だけ）。
    }
    // 2 回目も回した（時計が大きく戻った）ときは、間を空けて読み直す。
    if (!stopped) arm(retry);
  };

  function plan(): void {
    if (stopped || !started || queued) return;
    queued = true;
    chain = chain
      .then(async () => {
        queued = false;
        await cycle();
      })
      .catch(() => {
        options.log('candidate_snooze_wake_failed');
      });
  }

  return {
    start() {
      if (started || stopped) return;
      started = true;
      arm(startDelay);
    },
    observe: (op, value) => {
      if (op.kind !== 'candidate.transition') return;
      const moved = value as CandidateOpValues['candidate.transition'];
      if (op.input.event === 'snooze' || moved.from === 'snoozed') plan();
    },
    stop() {
      stopped = true;
      disarm();
    },
    async idle() {
      for (;;) {
        const current = chain;
        await current;
        if (current === chain) return;
      }
    },
  };
}
