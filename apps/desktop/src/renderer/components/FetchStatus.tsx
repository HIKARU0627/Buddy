// 取得の状態の共通の部品（ADR 0213。UI 監査の M1）。気づき・Buddy がしたこと・家計簿・記憶・連携アカウントの欄で使う。
// - 正常（取得できている）: 欄の見出しの右に、取得からの経過（「3 分前」）と、読み直すアイコンボタンだけを置く（FetchAction）。
// - 古い（最新の取得に失敗した）・読めていない（まだ取得できていない）: 本文の頭に警告の 1 行を出す（FetchWarning）。
//   取れていないものを「ない」と言わない約束（設計 01）は各欄が持つ（読めていない間は「〜はありません」を出さない）。
// 文言は各欄の対応表（FETCH_LABELS など）を受け取る。色だけに頼らず、記号と文言で示す。
import { Button, Spinner, Tooltip } from '@heroui/react';
import { RefreshIcon } from './NavIcons.js';
import { StatusText } from './StatusText.js';

export type FetchState = 'loaded' | 'stale' | 'unavailable';

export const FETCH_STATUS_LABELS = {
  refresh: '読み直す',
  reading: '読み込んでいます…',
  // 経過に添える読み上げ（「3 分前に取得」）。
  fetched: (elapsed: string): string =>
    elapsed === 'たった今' ? 'たった今取得' : `${elapsed}に取得`,
} as const;

export function FetchAction({
  fetch,
  elapsed,
  reading,
  onRefresh,
  refreshLabel = FETCH_STATUS_LABELS.refresh,
  isDisabled = false,
}: {
  readonly fetch: FetchState;
  // 取得からの経過（「3 分前」）。分からなければ null。
  readonly elapsed: string | null;
  readonly reading: boolean;
  readonly onRefresh: () => void;
  readonly refreshLabel?: string;
  readonly isDisabled?: boolean;
}) {
  const label = reading ? FETCH_STATUS_LABELS.reading : refreshLabel;
  return (
    <div className="flex items-center gap-1.5" data-fetch={fetch}>
      {reading ? (
        <span className="text-xs text-muted" aria-hidden="true">
          {FETCH_STATUS_LABELS.reading}
        </span>
      ) : fetch === 'loaded' && elapsed !== null ? (
        <span className="text-xs tabular-nums text-muted">
          <span aria-hidden="true">{elapsed}</span>
          <span className="sr-only">
            {FETCH_STATUS_LABELS.fetched(elapsed)}
          </span>
        </span>
      ) : null}
      <Tooltip delay={400} closeDelay={0}>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          aria-label={label}
          isDisabled={reading || isDisabled}
          onPress={onRefresh}
        >
          {reading ? (
            <Spinner size="sm" color="current" aria-hidden="true" />
          ) : (
            <RefreshIcon />
          )}
        </Button>
        <Tooltip.Content placement="bottom">
          <span className="text-xs">{label}</span>
        </Tooltip.Content>
      </Tooltip>
    </div>
  );
}

// 古い・読めていないときだけの 1 行。取得できているときは何も描かない。
export function FetchWarning({
  fetch,
  stale,
  unavailable,
  elapsed = null,
}: {
  readonly fetch: FetchState;
  readonly stale: string;
  readonly unavailable: string;
  // 古いときに添える、前回の取得からの経過。
  readonly elapsed?: string | null;
}) {
  if (fetch === 'loaded') return null;
  return (
    <p className="text-sm" data-fetch-warning={fetch}>
      {fetch === 'stale' ? (
        <StatusText
          line={{
            tone: 'warning',
            mark: 'warning',
            text:
              elapsed === null
                ? stale
                : `${stale}（${FETCH_STATUS_LABELS.fetched(elapsed)}）`,
          }}
        />
      ) : (
        <StatusText
          line={{ tone: 'neutral', mark: 'circle', text: unavailable }}
        />
      )}
    </p>
  );
}
