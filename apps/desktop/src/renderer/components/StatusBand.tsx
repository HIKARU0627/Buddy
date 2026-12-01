// 状態帯（設計 01 いつも見える状態、ADR 0014・0024）を、上の中央の島（ADR 0181 の段階 2）にした。従来の窓の全画面
// （端末の画面・登録の画面）で共通。
//
// - 島（StatusIsland）: 画面の上の中央に貼り付ける（スクロールしても上に残る。島の上の隙間と左右は地の色で塗り、下を流れる
//   本文の端を見せない。段階 3）。小さい形は 1 行で、この端末の声と入力（ライブ領域）・本体との接続・普段と違う状態の札・
//   停止（1 回で効く。確認を挟まない。U396）。確認が必要な操作が増えたときと、操作の結果が届いたときだけ、下へ広がって
//   1 行を出す（何を出すかは純粋な関数 islandView が決める）。島から確認・承認はしない（OS の確認ダイアログの入口は今までどおり
//   「確認が必要な操作」の行）。
// - 普段と違う状態の札（ADR 0213 の決定 1）: 安全停止・予算の保留・記録しない会話・声の停止・他の端末に表示中・受け取って
//   いない状態を、島の小さい形に札で必ず出す。普段どおりの値は出さない（ADR 0014・0024 の 5 項目の行と U397 を改めた）。
//   札は polite のライブ領域に置き、現れたら読む。記録しない会話の札は PrivateModeMark（ADR 0189）。
// - 確かめた時刻・停止のショートカットはツールチップに出す（島を 1 行に収める。ADR 0213）。ショートカットを登録できなかった
//   ときだけ、停止のボタンの横に ⚠ を出す（UI-04）。
//
// 停止のボタンは、main が止まっていることを確かめた後（停止の範囲が none でない）は出さない。止まっている端末で押しても
// 何も変わらず（domain の stopLocally）、主状態の「■ 停止中」と取り違えるため（UI レビュー 2 回目 R1-M3）。
// 未受信・ロック中・ロック状態不明では、内容を出さずにその旨だけを出し、停止は押せるままにする（ADR 0014）。
import { useState } from 'react';
import type { DesktopConnectionView, DesktopStatusBar } from '@buddy/contracts';
import { Button, InfoIcon, Tooltip, WarningIcon } from '@heroui/react';
import { ISLAND_LABELS, islandView } from '../state/island-state.js';
import type {
  IslandExpanded,
  IslandSignals,
  IslandView,
} from '../state/island-state.js';
import type { UnusualMark } from '../state/status-lines.js';
import type { StopShortcutMark } from '../state/status-panel-state.js';
import { FluidBox, usePresence } from './Fluid.js';
import { PrivateModeMark } from './StorageMode.js';
import { StatusMark, StatusText } from './StatusText.js';

// 停止のボタンの見える名前と、読み上げの名前（見える名前を含める。WCAG 2.5.3）。
export const STOP_LABEL = '■ 停止';
export const STOP_NAME = '停止（この端末の声と入力を止める）';
type HoldSource = 'pointer' | 'focus';
export const IO_LINE_LABEL = ISLAND_LABELS.ioLabel;
// 「確認が必要な操作を見る」で移る先（WorkPanel の「確認が必要な操作」の見出し。画面の操作でフォーカスを受ける）。
export const ATTENTION_HEADING_ID = 'attention-heading';

// 停止のショートカット（UI-04）。登録できたか（main が確かめる）と、キーの表し方。
export interface StopShortcut {
  readonly mark: StopShortcutMark;
  readonly keys: string;
}

// 停止のツールチップの文言（ショートカットがあれば添える）。
export function stopTooltipText(shortcut: StopShortcut | null): string {
  const lead = 'この端末の声と入力をすぐに止めます。';
  if (shortcut === null || shortcut.mark === null) return lead;
  if (shortcut.mark === 'registered')
    return `${lead}ショートカット ${shortcut.keys}`;
  return `${lead}ショートカット ${shortcut.keys} は、ほかのアプリが使っているため使えません。`;
}

// aria-keyshortcuts の値（キーの名前は WAI-ARIA の表し方）。登録できたときだけ付ける。
function keyShortcutsOf(shortcut: StopShortcut | null): string | undefined {
  if (shortcut?.mark !== 'registered') return undefined;
  return shortcut.keys.startsWith('⌘')
    ? 'Meta+Alt+Shift+X'
    : 'Control+Alt+Shift+X';
}

export function StopButton({
  onStop,
  shortcut = null,
}: {
  readonly onStop: () => void;
  readonly shortcut?: StopShortcut | null;
}) {
  const keyShortcuts = keyShortcutsOf(shortcut);
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {shortcut?.mark === 'unavailable' ? (
        <span
          role="img"
          aria-label={`停止のショートカット ${shortcut.keys} は使えません`}
          data-stop-shortcut="unavailable"
          className="inline-flex"
        >
          <WarningIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-warning-soft-foreground"
          />
        </span>
      ) : null}
      <Tooltip delay={400} closeDelay={0}>
        <Button
          variant="danger-soft"
          size="sm"
          aria-label={STOP_NAME}
          {...(keyShortcuts === undefined
            ? {}
            : { 'aria-keyshortcuts': keyShortcuts })}
          data-stop-shortcut={shortcut?.mark ?? undefined}
          onPress={onStop}
        >
          {STOP_LABEL}
        </Button>
        <Tooltip.Content placement="bottom">
          <span className="text-xs">{stopTooltipText(shortcut)}</span>
        </Tooltip.Content>
      </Tooltip>
    </span>
  );
}

// 同じ画面の「確認が必要な操作」の見出しへ移る（フォーカスを移し、見える位置へ巻き取る）。
export function openAttention(): void {
  const heading = document.getElementById(ATTENTION_HEADING_ID);
  if (heading === null) return;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'center' });
}

// 畳む間の広がった行（ADR 0204）。流れから外して島の形を先に縮め、行は薄れながら形に切り取られる。
const LEAVING_ROW_CLASS =
  'pointer-events-none absolute inset-x-5 top-full opacity-0 transition-opacity duration-(--motion-move)';

function ExpandedLine({ expanded }: { readonly expanded: IslandExpanded }) {
  return (
    <p
      data-island-line={expanded.reason}
      className="max-w-prose text-sm leading-6"
    >
      <StatusText line={expanded.line} />
    </p>
  );
}

// 普段と違う状態の札の面と文字（ADR 0213）。面と文字の組はコントラストの試験で測る（scripts/contrast.test.mjs）。
const MARK_CLASS: Readonly<Record<string, string>> = {
  danger:
    'border-danger-soft-foreground bg-danger-soft text-danger-soft-foreground',
  warning:
    'border-warning-soft-foreground bg-warning-soft text-warning-soft-foreground',
  neutral: 'border-border bg-surface text-foreground',
  muted: 'border-border bg-surface text-muted',
  success: 'border-border bg-surface text-foreground',
};

// 札（記号＋短い文言）。ポインターを載せる・フォーカスを置くと、何が起きているかの 1 文をツールチップに出す。
export function UnusualChip({ mark }: { readonly mark: UnusualMark }) {
  if (mark.key === 'private')
    return (
      <Tooltip delay={250} closeDelay={0}>
        <Tooltip.Trigger
          tabIndex={0}
          data-unusual="private"
          className="inline-flex h-6 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <PrivateModeMark />
        </Tooltip.Trigger>
        <Tooltip.Content placement="bottom">
          <span className="text-xs">{mark.detail}</span>
        </Tooltip.Content>
      </Tooltip>
    );
  return (
    <Tooltip delay={250} closeDelay={0}>
      <Tooltip.Trigger
        tabIndex={0}
        role="img"
        aria-label={`${mark.line.text}。${mark.detail}`}
        data-unusual={mark.key}
        className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-focus ${MARK_CLASS[mark.line.tone] ?? ''}`}
      >
        <span aria-hidden="true" className="inline-flex items-center">
          <StatusMark line={mark.line} />
        </span>
        <span aria-hidden="true">{mark.line.text}</span>
      </Tooltip.Trigger>
      <Tooltip.Content placement="bottom">
        <span className="text-xs">{mark.detail}</span>
      </Tooltip.Content>
    </Tooltip>
  );
}

export function StatusIsland({
  view,
  onStop,
  stopShortcut = null,
  onHoldChange = () => undefined,
  onOpenAttention = openAttention,
}: {
  readonly view: IslandView;
  readonly onStop: () => void;
  // 停止のショートカット（ツールチップに出す。登録できなかったときだけ ⚠ を出す）。
  readonly stopShortcut?: StopShortcut | null;
  // ポインター・キーボードのフォーカスが島に入った（true）・出た（false）。広がった島を畳まないために使う。
  readonly onHoldChange?: (source: HoldSource, holding: boolean) => void;
  readonly onOpenAttention?: () => void;
}) {
  const expanded = view.kind === 'shown' ? view.expanded : null;
  const stop = <StopButton onStop={onStop} shortcut={stopShortcut} />;
  const Icon =
    view.kind === 'hidden' && view.icon === 'warning' ? WarningIcon : InfoIcon;
  // 畳むときは、薄れる間だけ前の行を残す（動きの時間が 0 なら残さない）。
  const { shown: row, leaving } = usePresence(expanded);
  return (
    <div className="@container flex w-full justify-center">
      <FluidBox
        as="section"
        aria-label={ISLAND_LABELS.region}
        data-island={expanded === null ? 'compact' : 'expanded'}
        onPointerEnter={() => onHoldChange('pointer', true)}
        onPointerLeave={() => onHoldChange('pointer', false)}
        onFocus={() => onHoldChange('focus', true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            onHoldChange('focus', false);
        }}
        className="app-no-drag max-w-full rounded-island border border-border bg-surface text-foreground shadow-float"
        innerClassName="relative flex max-w-[calc(100cqw-2px)] flex-col px-5 py-2"
      >
        <div
          data-island-row="compact"
          className="flex min-h-9 flex-wrap items-center justify-center gap-x-4 gap-y-1"
        >
          {view.kind === 'hidden' ? (
            <>
              <p
                role="status"
                className="flex items-center gap-2 text-sm leading-6"
              >
                {view.icon === 'none' ? null : (
                  <Icon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted"
                  />
                )}
                <span>{view.text}</span>
              </p>
              {stop}
            </>
          ) : (
            <>
              <p
                role="status"
                className="flex shrink-0 items-center gap-2 text-sm font-semibold whitespace-nowrap"
              >
                <span className="text-xs font-normal text-muted @max-lg:sr-only">
                  {ISLAND_LABELS.ioLabel}
                </span>
                <StatusText line={view.io} />
              </p>
              <HubLine view={view} />
              {/* 普段と違う状態の札。現れたら読む（polite）。普段どおりなら空（高さも幅も持たない）。 */}
              <div
                role="status"
                aria-label={ISLAND_LABELS.marks}
                data-island-marks={view.marks.length}
                className="flex items-center gap-1.5 empty:hidden"
              >
                {view.marks.map((mark) => (
                  <UnusualChip key={mark.key} mark={mark} />
                ))}
              </div>
              {view.stop ? stop : null}
            </>
          )}
        </div>
        {/* 広がる形。polite のライブ領域（status）は内容を出している間いつも置いておき、読ませる行だけを中に入れる（出した瞬間に読まれるように）。 */}
        <div
          inert={leaving}
          className={
            row === null
              ? ''
              : `mt-2 border-t border-separator pt-2 pb-1 motion-safe:animate-island-in ${
                  leaving ? LEAVING_ROW_CLASS : ''
                }`
          }
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* 行は縦に重ねる（空のライブ領域は高さを持たない）。ボタンは右に寄せる。 */}
            <div className="min-w-0 flex-1">
              {view.kind === 'shown' ? (
                <div role="status" data-island-live="status">
                  {row?.live === 'status' ? (
                    <ExpandedLine expanded={row} />
                  ) : null}
                </div>
              ) : null}
              {/* 失敗は alert。alert は差し込んだ時点で読まれるので、出すときだけ置く（失敗のない画面に alert を置かない）。 */}
              {row?.live === 'alert' ? (
                <div role="alert" data-island-live="alert">
                  <ExpandedLine expanded={row} />
                </div>
              ) : null}
              {row !== null && row.live === null ? (
                <ExpandedLine expanded={row} />
              ) : null}
            </div>
            {row?.openAttention === true ? (
              <Button variant="secondary" size="sm" onPress={onOpenAttention}>
                {ISLAND_LABELS.openAttention}
              </Button>
            ) : null}
          </div>
        </div>
      </FluidBox>
    </div>
  );
}

// 本体との接続の行。確かめた時刻・次に接続し直す時刻はツールチップと読み上げ（見えない文言）に出す。
function HubLine({
  view,
}: {
  readonly view: Extract<IslandView, { kind: 'shown' }>;
}) {
  const body = (
    <>
      <span className="text-xs text-muted @max-lg:sr-only">
        {ISLAND_LABELS.hubLabel}
      </span>
      <StatusText line={view.hub} className="tabular-nums" />
      {view.hubDetail === null ? null : (
        <span className="sr-only">{`（${view.hubDetail}）`}</span>
      )}
    </>
  );
  if (view.hubDetail === null)
    return (
      <p
        data-island-hub=""
        className="flex shrink-0 items-center gap-2 text-sm whitespace-nowrap"
      >
        {body}
      </p>
    );
  return (
    <Tooltip delay={400} closeDelay={0}>
      <Tooltip.Trigger
        data-island-hub=""
        className="flex shrink-0 items-center gap-2 text-sm whitespace-nowrap"
      >
        {body}
      </Tooltip.Trigger>
      <Tooltip.Content placement="bottom">
        <span className="text-xs tabular-nums">{view.hubDetail}</span>
      </Tooltip.Content>
    </Tooltip>
  );
}

export function StatusBand({
  status,
  connection,
  now,
  onStop,
  stopShortcut = null,
  island = null,
  onOpenAttention,
}: {
  // 島の「確認が必要な操作を見る」を押したとき（渡さなければ、確認の欄の見出しへ移る）。
  readonly onOpenAttention?: () => void;
  readonly status: DesktopStatusBar | null;
  readonly connection: DesktopConnectionView | null;
  readonly now: number;
  readonly onStop: () => void;
  // 全体の停止のショートカット（UI-04。停止のボタンのツールチップに出す）。
  readonly stopShortcut?: StopShortcut | null;
  // 島を広げるきっかけ（確認が必要な操作・操作の結果。登録の画面などでは null）。
  readonly island?: IslandSignals | null;
}) {
  // 島に触れている間（ポインターかフォーカスのどちらかがある間）の始まりの時刻。触れ始めた時刻だけを覚える（島の中で
  // フォーカスが移っても延ばさない）。
  const [hold, setHold] = useState<{
    readonly pointer: boolean;
    readonly focus: boolean;
    readonly since: number | null;
  }>({ pointer: false, focus: false, since: null });
  const holdingSince = hold.since;
  const view = islandView({
    status,
    connection,
    now,
    signals: island,
    holdingSince,
  });
  return (
    <StatusIsland
      view={view}
      onStop={onStop}
      stopShortcut={stopShortcut}
      {...(onOpenAttention === undefined ? {} : { onOpenAttention })}
      onHoldChange={(source, holding) => {
        setHold((previous) => {
          const next = { ...previous, [source]: holding };
          const touching = next.pointer || next.focus;
          return {
            ...next,
            since: touching ? (previous.since ?? Date.now()) : null,
          };
        });
      }}
    />
  );
}
