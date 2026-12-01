// Edge 表示（XENEON EDGE などの横長のタッチ画面のダッシュボード。ADR 0212）。
// 何を出すかは純粋な関数（state/edge-state.ts）が決め、ここは描くだけ。言葉は ADR 0204 の面・縁取り・ばねにそろえる:
// 地（窓の地）の上に、地より 1 段明るい面（島の丸み）を並べ、面は影を持たない。数字は大きく、見出しは小さく、
// 押せる物は高さ 56px（詰める形は 48px）以上の錠剤のボタンにし、間を 12px 以上空ける。ホバーに頼らない。
// - 横長（2560 × 720 など）: 時計と状態 → 気づき → 家計簿 → 操作 を横に並べる。
// - 縦長（720 × 2560）: 同じ順に縦に積む。四角に近い窓: 2 列。
// - ロック中・確認中・未登録: 時計と状態の 1 枚だけ（中身を出さない）。
import { Button, Meter, Spinner } from '@heroui/react';
import type { ReactNode } from 'react';
import type { StorageMode } from '@buddy/contracts';
import { StatusText } from '../../components/StatusText.js';
import { InlineNotice } from '../../components/InlineNotice.js';
import { PrivacyIcon } from '../../components/StatusIcons.js';
import { STORAGE_MODE_CONTROL_LABELS } from '../../labels.js';
import type { StorageModeControlView } from '../../state/storage-mode-state.js';
import type { StatusLine } from '../../tones.js';
import type {
  EdgeBoard,
  EdgeCandidateRow,
  EdgeCandidateTile,
  EdgeHouseholdTile,
  EdgeLayout,
} from '../../state/edge-state.js';
import { yenDigits } from '../../state/edge-state.js';

export interface EdgeActions {
  readonly open: (ref: string) => void;
  readonly snooze: (ref: string) => void;
  readonly dismiss: (ref: string) => void;
  readonly reloadCandidates: () => void;
  readonly reloadHousehold: () => void;
  readonly changeStorageMode: (mode: StorageMode) => void;
  readonly stop: () => void;
  // Buddy の窓を出す（古い preload では無い）。
  readonly showMain: (() => void) | null;
  readonly close: () => void;
}

export interface EdgeScreenProps {
  readonly layout: EdgeLayout;
  readonly board: EdgeBoard;
  readonly clock: { readonly time: string; readonly date: string };
  readonly candidates: EdgeCandidateTile;
  readonly household: EdgeHouseholdTile;
  readonly storage: StorageModeControlView;
  readonly storageMessage: string | null;
  readonly voice: StatusLine;
  readonly actions: EdgeActions;
}

// --- 部品 ---

// 押せる物の高さ（詰める形は 48px、ゆったりは 56px）。完全な丸は高さの決まった物だけ（ADR 0181）。
const TOUCH =
  'h-14 min-w-14 shrink-0 rounded-full px-6 text-base font-semibold';
const TOUCH_COMPACT =
  'h-12 min-w-12 shrink-0 rounded-full px-5 text-base font-semibold';

function touchClass(layout: EdgeLayout): string {
  return layout.density === 'compact' ? TOUCH_COMPACT : TOUCH;
}

function Icon({
  className = 'size-6',
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

const BulbIcon = () => (
  <Icon>
    <path d="M12 3a6.5 6.5 0 0 0-3.7 11.85c.6.42.95 1.08.95 1.8V17h5.5v-.35c0-.72.35-1.38.95-1.8A6.5 6.5 0 0 0 12 3z" />
    <path d="M9.75 20.5h4.5" />
  </Icon>
);
const LedgerIcon = () => (
  <Icon>
    <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
    <path d="M8 8.5h8M8 12h8M8 15.5h5" />
  </Icon>
);
const LockIcon = () => (
  <Icon className="size-10">
    <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </Icon>
);
const WindowIcon = () => (
  <Icon className="size-5">
    <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
    <path d="M3.5 9h17" />
  </Icon>
);
const CloseIcon = () => (
  <Icon className="size-5">
    <path d="M7 7l10 10M17 7 7 17" />
  </Icon>
);
const StopIcon = () => (
  <Icon className="size-5">
    <rect x="7" y="7" width="10" height="10" rx="2" />
  </Icon>
);

// 面（地より 1 段明るい、角は島の丸み。影は持たない）。
function Tile({
  id,
  title,
  icon,
  aside,
  className = '',
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly icon?: ReactNode;
  readonly aside?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      data-edge-tile={id}
      className={`flex min-h-0 min-w-0 flex-col gap-4 overflow-hidden rounded-island border border-separator bg-surface p-6 motion-safe:animate-page-in ${className}`}
    >
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2
          id={id}
          className="flex items-center gap-2 text-lg font-semibold text-muted"
        >
          {icon}
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

// 中身を読めないときの 1 行（記号＋文言）と、読み直すボタン。
function Unread({
  line,
  onRetry,
  layout,
}: {
  readonly line: StatusLine;
  readonly onRetry: (() => void) | null;
  readonly layout: EdgeLayout;
}) {
  return (
    <div
      data-edge-unread=""
      className="flex flex-1 flex-col items-start justify-center gap-4"
    >
      <StatusText line={line} className="text-xl leading-8" />
      {onRetry === null ? null : (
        <Button
          variant="outline"
          className={touchClass(layout)}
          onPress={onRetry}
        >
          読み直す
        </Button>
      )}
    </div>
  );
}

const OFFLINE_LINE: StatusLine = {
  tone: 'warning',
  mark: 'circle',
  text: '本体に接続していないため、読めません',
};
const LOADING_LINE: StatusLine = {
  tone: 'neutral',
  mark: 'spinner',
  text: '読み込んでいます…',
};
const STALE_LINE: StatusLine = {
  tone: 'warning',
  mark: 'warning',
  text: '前回の内容',
};

// 数字を大きく、単位を小さく。
function BigNumber({
  value,
  unit,
  layout,
  tone = 'text-foreground',
}: {
  readonly value: string;
  readonly unit: string;
  readonly layout: EdgeLayout;
  readonly tone?: string;
}) {
  const size =
    layout.density === 'compact'
      ? 'text-5xl leading-[1.05]'
      : 'text-7xl leading-[1.05]';
  return (
    <p className={`flex items-baseline gap-1.5 ${tone}`}>
      <span className={`font-semibold tracking-tight tabular-nums ${size}`}>
        {value}
      </span>
      <span className="text-xl font-semibold text-muted">{unit}</span>
    </p>
  );
}

// --- 時計と状態 ---

function ClockTile({
  props,
  className,
}: {
  readonly props: EdgeScreenProps;
  readonly className: string;
}) {
  const { board, clock, layout, actions } = props;
  const time =
    layout.density === 'compact'
      ? 'text-7xl leading-none'
      : 'text-8xl leading-none';
  return (
    <section
      aria-label="時刻と状態"
      data-edge-tile="clock"
      className={`flex min-h-0 min-w-0 flex-col justify-between gap-5 rounded-island border border-separator bg-surface p-6 motion-safe:animate-page-in ${className}`}
    >
      <div className="flex flex-col gap-2">
        <p
          data-edge-clock=""
          className={`font-semibold tracking-tight tabular-nums ${time}`}
        >
          {clock.time}
        </p>
        <p className="text-xl text-muted">{clock.date}</p>
      </div>
      <div className="flex flex-col gap-2 text-lg">
        {board.kind === 'ready' ? (
          <>
            <StatusLineRow label="本体" line={board.hub} />
            <StatusLineRow label="声と入力" line={board.io} />
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        {actions.showMain === null ? null : (
          <Button
            variant="secondary"
            className={touchClass(layout)}
            onPress={actions.showMain}
          >
            <WindowIcon />
            Buddy の窓を開く
          </Button>
        )}
        <Button
          variant="ghost"
          aria-label="Edge の表示を閉じる"
          className={touchClass(layout)}
          onPress={actions.close}
        >
          <CloseIcon />
          閉じる
        </Button>
      </div>
    </section>
  );
}

function StatusLineRow({
  label,
  line,
}: {
  readonly label: string;
  readonly line: StatusLine;
}) {
  return (
    <p className="flex flex-col gap-0.5">
      <span className="text-base text-muted">{label}</span>
      <StatusText line={line} className="min-w-0 text-xl" />
    </p>
  );
}

// --- 気づき ---

function CandidateRow({
  row,
  layout,
  actions,
}: {
  readonly row: EdgeCandidateRow;
  readonly layout: EdgeLayout;
  readonly actions: EdgeActions;
}) {
  const disabled = row.busy || row.held;
  const compact = layout.density === 'compact';
  // 縦長の窓では、題を 1 行に使い、ボタンを下の段に並べる（題を切らない）。
  const stacked = layout.orientation === 'portrait';
  return (
    <li
      data-edge-candidate={row.ref}
      className={`flex min-w-0 gap-4 rounded-box bg-surface-secondary motion-safe:animate-enter ${stacked ? 'flex-col items-stretch' : 'items-center'} ${compact ? 'px-4 py-2' : 'px-5 py-3'}`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex min-w-0 items-center gap-2 text-base text-muted">
          {row.isNew ? (
            <span
              data-edge-new=""
              className="inline-flex h-6 shrink-0 items-center rounded-full bg-accent-soft px-2.5 text-sm font-semibold text-accent-soft-foreground"
            >
              新着
            </span>
          ) : null}
          {row.due === null ? null : (
            <span
              className={`shrink-0 font-semibold tabular-nums ${row.today ? 'text-warning-soft-foreground' : 'text-foreground'}`}
            >
              {row.due}
            </span>
          )}
          <span className="truncate">{row.kind}</span>
        </p>
        <p
          className={`truncate font-semibold ${compact ? 'text-lg' : 'text-xl leading-8'}`}
        >
          {row.title}
        </p>
      </div>
      <div
        className={`flex shrink-0 items-center gap-3 ${stacked ? '*:flex-1' : ''}`}
      >
        {row.busy ? (
          <Spinner size="md" color="current" aria-label="送っています" />
        ) : null}
        {row.canOpen ? (
          <Button
            variant="secondary"
            isDisabled={disabled}
            aria-label={`開く: ${row.title}`}
            className={touchClass(layout)}
            onPress={() => actions.open(row.ref)}
          >
            開く
          </Button>
        ) : null}
        {row.canSnooze ? (
          <Button
            variant="outline"
            isDisabled={disabled}
            aria-label={`明日（同じ時刻）にもう一度知らせる: ${row.title}`}
            className={touchClass(layout)}
            onPress={() => actions.snooze(row.ref)}
          >
            明日
          </Button>
        ) : null}
        {row.canDismiss ? (
          <Button
            variant="ghost"
            isDisabled={disabled}
            aria-label={`今回は扱わない: ${row.title}`}
            className={touchClass(layout)}
            onPress={() => actions.dismiss(row.ref)}
          >
            扱わない
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function CandidatesTile({
  props,
  className,
}: {
  readonly props: EdgeScreenProps;
  readonly className: string;
}) {
  const { candidates: tile, layout, actions } = props;
  return (
    <Tile
      id="edge-candidates"
      title="気づき"
      icon={<BulbIcon />}
      className={className}
      aside={
        tile.kind === 'ready' && tile.stale ? (
          <StatusText line={STALE_LINE} className="text-base" />
        ) : null
      }
    >
      {tile.kind === 'offline' ? (
        <Unread line={OFFLINE_LINE} onRetry={null} layout={layout} />
      ) : tile.kind === 'loading' ? (
        <Unread line={LOADING_LINE} onRetry={null} layout={layout} />
      ) : tile.kind === 'unavailable' ? (
        <Unread
          line={{
            tone: 'warning',
            mark: 'warning',
            text: tile.notice ?? '気づきをまだ読めていません',
          }}
          onRetry={actions.reloadCandidates}
          layout={layout}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="flex items-end gap-6">
            <BigNumber
              value={String(tile.newCount)}
              unit="件の新着"
              layout={layout}
            />
            <p className="pb-2 text-lg text-muted">
              {`まだ扱っていない ${tile.openCount}\u00a0件`}
            </p>
          </div>
          {tile.rows.length === 0 ? (
            <p data-edge-empty="" className="text-xl text-muted">
              今は気づきはありません。
            </p>
          ) : (
            <ul
              aria-label="期限の近い気づき"
              className="flex min-h-0 flex-col gap-3"
            >
              {tile.rows.map((row) => (
                <CandidateRow
                  key={row.ref}
                  row={row}
                  layout={layout}
                  actions={actions}
                />
              ))}
            </ul>
          )}
          {tile.more > 0 ? (
            <p className="text-base text-muted">
              {`ほかに ${tile.more}\u00a0件（Buddy の窓の「気づき」で見られます）`}
            </p>
          ) : null}
          {tile.notice === null ? null : (
            <InlineNotice tone={tile.notice.tone} text={tile.notice.text} />
          )}
        </div>
      )}
    </Tile>
  );
}

// --- 家計簿 ---

function HouseholdTile({
  props,
  className,
}: {
  readonly props: EdgeScreenProps;
  readonly className: string;
}) {
  const { household: tile, layout, actions } = props;
  return (
    <Tile
      id="edge-household"
      title={tile.kind === 'ready' ? `${tile.monthLabel}の家計簿` : '家計簿'}
      icon={<LedgerIcon />}
      className={className}
      aside={
        tile.kind === 'ready' && tile.stale ? (
          <StatusText line={STALE_LINE} className="text-base" />
        ) : null
      }
    >
      {tile.kind === 'offline' ? (
        <Unread line={OFFLINE_LINE} onRetry={null} layout={layout} />
      ) : tile.kind === 'loading' ? (
        <Unread line={LOADING_LINE} onRetry={null} layout={layout} />
      ) : tile.kind === 'unavailable' ? (
        <Unread
          line={{
            tone: 'warning',
            mark: 'warning',
            text: tile.notice ?? '家計簿をまだ読めていません',
          }}
          onRetry={actions.reloadHousehold}
          layout={layout}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-5">
          <div className="flex flex-col gap-1">
            <p className="text-base text-muted">今月の支出</p>
            {tile.expense === null ? (
              <p className="text-xl text-muted">まだ読めていません</p>
            ) : (
              <BigNumber
                value={yenDigits(tile.expense)}
                unit="円"
                layout={layout}
              />
            )}
            {tile.income === null || tile.entryCount === null ? null : (
              <p className="text-base text-muted tabular-nums">
                {`収入 ${yenDigits(tile.income)}\u00a0円・記録 ${tile.entryCount}\u00a0件`}
              </p>
            )}
          </div>
          <Budget tile={tile} layout={layout} />
        </div>
      )}
    </Tile>
  );
}

function Budget({
  tile,
  layout,
}: {
  readonly tile: Extract<EdgeHouseholdTile, { kind: 'ready' }>;
  readonly layout: EdgeLayout;
}) {
  const budget = tile.budget;
  if (budget.kind === 'none')
    return <p className="text-lg text-muted">予算はまだ決めていません</p>;
  if (budget.kind === 'unknown')
    return <p className="text-lg text-muted">予算の残りはまだ読めていません</p>;
  const over = budget.remaining < 0;
  const color = over ? 'danger' : budget.ratio >= 0.85 ? 'warning' : 'accent';
  const text = layout.density === 'compact' ? 'text-3xl' : 'text-4xl';
  return (
    <div
      data-edge-budget={over ? 'over' : 'within'}
      className="flex flex-col gap-3"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-base text-muted">
          {over ? '予算の超過' : '予算の残り'}
        </span>
        <span
          className={`font-semibold tabular-nums ${text} ${over ? 'text-danger-soft-foreground' : 'text-foreground'}`}
        >
          {yenDigits(Math.abs(budget.remaining))}
          <span className="ms-1 text-lg text-muted">円</span>
        </span>
      </div>
      <Meter
        aria-label="予算に対して使った割合"
        value={Math.round(budget.ratio * 100)}
        minValue={0}
        maxValue={100}
        color={color}
        size="lg"
      >
        <Meter.Track className="h-3">
          <Meter.Fill />
        </Meter.Track>
      </Meter>
      <p className="flex justify-between gap-3 text-base text-muted tabular-nums">
        <span>{`使った ${yenDigits(budget.spent)}\u00a0円`}</span>
        <span>{`予算 ${yenDigits(budget.budget)}\u00a0円`}</span>
      </p>
      {budget.over > 0 ? (
        <StatusText
          line={{
            tone: 'danger',
            mark: 'warning',
            text: `${budget.over}\u00a0つの分類で予算を超えています`,
          }}
          className="text-base"
        />
      ) : null}
    </div>
  );
}

// --- 操作（保存モード・音声・停止） ---

function ControlsTile({
  props,
  className,
}: {
  readonly props: EdgeScreenProps;
  readonly className: string;
}) {
  const { storage, storageMessage, voice, layout, actions, board } = props;
  const stopped = board.kind === 'ready' && board.stopped;
  return (
    <Tile id="edge-controls" title="この端末" className={className}>
      <div className="flex min-h-0 flex-1 flex-col justify-between gap-5">
        <div
          role="group"
          aria-labelledby="edge-storage-title"
          className="flex flex-col gap-2"
        >
          <p id="edge-storage-title" className="text-base text-muted">
            {STORAGE_MODE_CONTROL_LABELS.title}
          </p>
          {storage.kind === 'hidden' ? (
            <StatusText
              line={{
                ...OFFLINE_LINE,
                text: '本体に接続していないため、切り替えられません',
              }}
              className="text-lg"
            />
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {storage.options.map((option) => (
                <Button
                  key={option.mode}
                  variant={option.selected ? 'secondary' : 'outline'}
                  aria-pressed={option.selected}
                  data-storage-mode={option.mode}
                  className={`w-full justify-start ${touchClass(layout)}`}
                  onPress={() => {
                    if (!option.selected)
                      actions.changeStorageMode(option.mode);
                  }}
                >
                  {option.mode === 'private' ? (
                    <PrivacyIcon mark="private_mode" className="size-5" />
                  ) : (
                    <span aria-hidden="true" className="size-5 text-center">
                      {option.selected ? '●' : '○'}
                    </span>
                  )}
                  {option.label}
                </Button>
              ))}
            </div>
          )}
          {storageMessage === null ? null : (
            <InlineNotice tone="warning" text={storageMessage} />
          )}
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-base text-muted">音声</p>
          <StatusText line={voice} className="text-lg" />
        </div>
        {stopped ? (
          <StatusText
            line={{
              tone: 'neutral',
              mark: 'square',
              text: '止めています。再開は Buddy の窓で行います',
            }}
            className="text-lg"
          />
        ) : (
          <Button
            variant="danger-soft"
            className={`w-full ${touchClass(layout)}`}
            onPress={actions.stop}
          >
            <StopIcon />
            この端末の声と入力を止める
          </Button>
        )}
      </div>
    </Tile>
  );
}

// --- 全体 ---

// 中身を出さない間（確認中・ロック中・未登録）の 1 枚。
function HeldFace({ props }: { readonly props: EdgeScreenProps }) {
  const { board, layout, clock, actions } = props;
  const line: StatusLine =
    board.kind === 'starting'
      ? { tone: 'neutral', mark: 'spinner', text: '状態を確認しています' }
      : board.kind === 'locked'
        ? {
            tone: 'muted',
            mark: 'circle',
            text: board.unknown
              ? 'ロック状態を確認しています。確かめられるまで中身を隠しています'
              : 'ロック中のため、中身を隠しています',
          }
        : {
            tone: 'warning',
            mark: 'warning',
            text: 'この端末はまだ本体に登録されていません。Buddy の窓で登録してください',
          };
  const vertical = layout.orientation === 'portrait';
  return (
    <section
      aria-label="時刻と状態"
      data-edge-held={board.kind}
      className={`flex flex-1 items-center justify-center gap-10 rounded-island border border-separator bg-surface p-10 motion-safe:animate-page-in ${vertical ? 'flex-col' : ''}`}
    >
      <div className={`flex flex-col gap-2 ${vertical ? 'items-center' : ''}`}>
        <p
          data-edge-clock=""
          className="text-8xl leading-none font-semibold tracking-tight tabular-nums"
        >
          {clock.time}
        </p>
        <p className="text-xl text-muted">{clock.date}</p>
      </div>
      <div
        className={`flex max-w-xl flex-col gap-5 ${vertical ? 'items-center text-center' : ''}`}
      >
        {board.kind === 'locked' ? (
          <span className="text-muted">
            <LockIcon />
          </span>
        ) : null}
        <StatusText line={line} className="text-2xl leading-9" />
        <div className="flex flex-wrap gap-3">
          {board.kind === 'unpaired' && actions.showMain !== null ? (
            <Button
              variant="secondary"
              className={touchClass(layout)}
              onPress={actions.showMain}
            >
              <WindowIcon />
              Buddy の窓を開く
            </Button>
          ) : null}
          <Button
            variant="ghost"
            aria-label="Edge の表示を閉じる"
            className={touchClass(layout)}
            onPress={actions.close}
          >
            <CloseIcon />
            閉じる
          </Button>
        </div>
      </div>
    </section>
  );
}

// 配置ごとの格子（横長は 4 列、縦長は 4 段、四角に近い窓は 2 × 2）。
const GRID: Readonly<Record<EdgeLayout['orientation'], string>> = {
  landscape:
    'grid-cols-[minmax(0,0.85fr)_minmax(0,2.1fr)_minmax(0,1fr)_minmax(0,0.85fr)] grid-rows-1',
  portrait: 'grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto_auto]',
  square: 'grid-cols-2 grid-rows-2',
};

export function EdgeScreen(props: EdgeScreenProps) {
  const { layout, board } = props;
  const gap = layout.density === 'compact' ? 'gap-3 p-3' : 'gap-4 p-6';
  return (
    <main
      data-edge-layout={layout.orientation}
      data-edge-density={layout.density}
      className={`flex h-screen w-screen overflow-hidden bg-background text-foreground ${gap}`}
    >
      {board.kind === 'ready' ? (
        <div
          className={`grid min-h-0 min-w-0 flex-1 ${GRID[layout.orientation]} ${layout.density === 'compact' ? 'gap-3' : 'gap-4'}`}
        >
          <ClockTile props={props} className="" />
          <CandidatesTile props={props} className="" />
          <HouseholdTile props={props} className="" />
          <ControlsTile props={props} className="" />
        </div>
      ) : (
        <HeldFace props={props} />
      )}
    </main>
  );
}
