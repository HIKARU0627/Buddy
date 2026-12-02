// 状態帯（設計 01 いつも見える状態、ADR 0014・0024・0213・0215）。従来の窓の全画面（端末の画面・登録の画面）で共通。
//
// ADR 0215（本人の決定 2026-12-02）で、従来の窓の上の中央の島（ADR 0181 の段階 2）をやめ、内容の列に揃えた平らな帯に
// 戻した（カプセルの形・中央への浮かせ・影・広がる／畳む動きを使わない）。キャンバス表示の島（screens/canvas/
// CanvasIsland.tsx）は変えていない。何を出すかの判断は、キャンバス表示の島と共用の islandView（state/island-state.ts）と、
// 従来の窓だけの判断を足す bandView（state/status-band-state.ts）が持ち、この部品は描くだけ。
//
// - 1 行目（いつも）: この端末の声と入力（ライブ領域）・本体との接続（つながらないときは「再接続」）・普段と違う状態の札
//   （ADR 0213 の決定 1。polite のライブ領域）・停止（1 回で効く。確認を挟まない。U396）。
// - 2 行目（知らせがあるときだけ）: 確認が必要な操作が増えた・操作の結果・保存モードの区切り（U394・U395）。帯から確認・
//   承認はしない（OS の確認ダイアログの入口は今までどおり「確認待ち」の行）。
// - 確かめた時刻・停止のショートカットはツールチップに出す（ADR 0213）。ショートカットを登録できなかったときだけ、停止の
//   ボタンの横に ⚠ を出す（UI-04）。
//
// 停止のボタンは、main が止まっていることを確かめた後（停止の範囲が none でない）は出さない。止まっている端末で押しても
// 何も変わらず（domain の stopLocally）、主状態の「■ 停止中」と取り違えるため（UI レビュー 2 回目 R1-M3）。
// 未受信・ロック中・ロック状態不明では、内容を出さずにその旨だけを出し、停止は押せるままにする（ADR 0014）。
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { DesktopConnectionView, DesktopStatusBar } from '@buddy/contracts';
import { Button, InfoIcon, Tooltip, WarningIcon } from '@heroui/react';
import { ISLAND_LABELS } from '../state/island-state.js';
import type { IslandExpanded, IslandSignals } from '../state/island-state.js';
import {
  BAND_LABELS,
  bandView,
  isConnecting,
  nextConnectingSince,
} from '../state/status-band-state.js';
import type { BandView } from '../state/status-band-state.js';
import type { UnusualMark } from '../state/status-lines.js';
import type { StopShortcutMark } from '../state/status-panel-state.js';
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

function NewsLine({ expanded }: { readonly expanded: IslandExpanded }) {
  return (
    <p data-band-line={expanded.reason} className="text-sm leading-6">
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

// 小さな名前（「声と入力」「本体」）。帯の幅が 32rem 未満では見えなくする（読み上げには残す）。
function SmallName({ children }: { readonly children: string }) {
  return (
    <span className="text-xs font-normal text-muted @max-lg:sr-only">
      {children}
    </span>
  );
}

// 状態に添える 1 文（ツールチップ。読み上げは見えない文言で同じ物を読む）。1 文がなければそのまま描く。
function WithDetail({
  detail,
  children,
  className,
  ...data
}: {
  readonly detail: string | null;
  readonly children: ReactNode;
  readonly className: string;
  readonly [key: `data-${string}`]: string;
}) {
  if (detail === null)
    return (
      <span className={className} {...data}>
        {children}
      </span>
    );
  return (
    <Tooltip delay={400} closeDelay={0}>
      <Tooltip.Trigger
        tabIndex={0}
        className={`${className} rounded-part outline-none focus-visible:ring-2 focus-visible:ring-focus`}
        {...data}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Content placement="bottom">
        <span className="text-xs tabular-nums">{detail}</span>
      </Tooltip.Content>
    </Tooltip>
  );
}

// 状態帯（ADR 0215）。内容の列に揃えた平らな帯で、カードの面（--surface）と区切りの線で描く。島の形（カプセル・中央へ
// 浮かせる・影・広がる／畳む動き）は使わない。
// - 1 行目（いつも）: 「声と入力」（ライブ領域）・「本体」・普段と違う状態の札（ライブ領域）・停止（右端。1 回で効く）。
// - 2 行目（知らせがあるときだけ）: 確認が必要な操作の数・操作の結果・保存モードの区切り（islandView の優先の順と時間）。
//   polite の領域は内容を出している間いつも置き（空なら高さを持たない）、失敗は出すときだけ alert を差し込む（U394）。
export function StatusBandView({
  view,
  onStop,
  stopShortcut = null,
  onHoldChange = () => undefined,
  onOpenAttention = openAttention,
  onReconnect = null,
  reconnectMessage = null,
}: {
  readonly view: BandView;
  // 「再接続」が断られたときの文言（なければ null）。
  readonly reconnectMessage?: string | null;
  readonly onStop: () => void;
  readonly stopShortcut?: StopShortcut | null;
  // ポインター・キーボードのフォーカスが帯に入った（true）・出た（false）。知らせの行を時間で消さないために使う（U395）。
  readonly onHoldChange?: (source: HoldSource, holding: boolean) => void;
  readonly onOpenAttention?: () => void;
  // 「再接続」を押したとき（なければボタンを出さない）。
  readonly onReconnect?: (() => void) | null;
}) {
  const row = view.kind === 'shown' ? view.expanded : null;
  const stop = <StopButton onStop={onStop} shortcut={stopShortcut} />;
  const Icon =
    view.kind === 'hidden' && view.icon === 'warning' ? WarningIcon : InfoIcon;
  return (
    <section
      aria-label={BAND_LABELS.region}
      data-status-band={row === null ? 'quiet' : 'news'}
      onPointerEnter={() => onHoldChange('pointer', true)}
      onPointerLeave={() => onHoldChange('pointer', false)}
      onFocus={() => onHoldChange('focus', true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          onHoldChange('focus', false);
      }}
      className="@container app-no-drag w-full rounded-box border border-separator bg-surface text-foreground"
    >
      <div
        data-band-row="state"
        className="flex min-h-11 flex-wrap items-center gap-x-5 gap-y-1 px-4 py-1.5"
      >
        {view.kind === 'hidden' ? (
          <>
            <p
              role="status"
              className="flex min-w-0 flex-1 items-center gap-2 text-sm leading-6"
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
              <SmallName>{ISLAND_LABELS.ioLabel}</SmallName>
              <WithDetail
                detail={view.ioDetail}
                className="inline-flex items-center"
                data-band-io={view.io.text}
              >
                <StatusText line={view.io} />
                {view.ioDetail === null ? null : (
                  <span className="sr-only">{`（${view.ioDetail}）`}</span>
                )}
              </WithDetail>
            </p>
            <p className="flex shrink-0 items-center gap-2 text-sm whitespace-nowrap">
              <SmallName>{ISLAND_LABELS.hubLabel}</SmallName>
              <WithDetail
                detail={view.hubDetail}
                className="inline-flex items-center"
                data-band-hub={view.hub.text}
              >
                <StatusText line={view.hub} className="tabular-nums" />
                {view.hubDetail === null ? null : (
                  <span className="sr-only">{`（${view.hubDetail}）`}</span>
                )}
              </WithDetail>
              {view.reconnect && onReconnect !== null ? (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={BAND_LABELS.reconnectName}
                  onPress={onReconnect}
                >
                  {BAND_LABELS.reconnect}
                </Button>
              ) : null}
            </p>
            {/* 普段と違う状態の札。現れたら読む（polite）。普段どおりなら空（高さも幅も持たない）。 */}
            <div
              role="status"
              aria-label={ISLAND_LABELS.marks}
              data-band-marks={view.marks.length}
              className="flex flex-wrap items-center gap-1.5 empty:hidden"
            >
              {view.marks.map((mark) => (
                <UnusualChip key={mark.key} mark={mark} />
              ))}
            </div>
            {view.stop ? <span className="ml-auto">{stop}</span> : null}
          </>
        )}
      </div>
      {reconnectMessage === null ? null : (
        <p
          role="alert"
          className="border-t border-separator px-4 py-2 text-sm text-warning-soft-foreground"
        >
          {reconnectMessage}
        </p>
      )}
      {view.kind === 'shown' ? (
        <div
          data-band-row="news"
          className={
            row === null
              ? ''
              : 'flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-separator px-4 py-2'
          }
        >
          <div className="min-w-0 flex-1">
            <div role="status" data-band-live="status">
              {row?.live === 'status' ? <NewsLine expanded={row} /> : null}
            </div>
            {/* 失敗は alert。alert は差し込んだ時点で読まれるので、出すときだけ置く（失敗のない画面に alert を置かない）。 */}
            {row?.live === 'alert' ? (
              <div role="alert" data-band-live="alert">
                <NewsLine expanded={row} />
              </div>
            ) : null}
            {row !== null && row.live === null ? (
              <NewsLine expanded={row} />
            ) : null}
          </div>
          {row?.openAttention === true ? (
            <Button variant="secondary" size="sm" onPress={onOpenAttention}>
              {ISLAND_LABELS.openAttention}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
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
  onReconnect = null,
  reconnectMessage = null,
}: {
  // 「再接続」が断られたときの文言（なければ null）。
  readonly reconnectMessage?: string | null;
  // 「確認が必要な操作を見る」を押したとき（渡さなければ、確認の欄の見出しへ移る）。
  readonly onOpenAttention?: () => void;
  readonly status: DesktopStatusBar | null;
  readonly connection: DesktopConnectionView | null;
  readonly now: number;
  readonly onStop: () => void;
  // 全体の停止のショートカット（UI-04。停止のボタンのツールチップに出す）。
  readonly stopShortcut?: StopShortcut | null;
  // 知らせの行を出すきっかけ（確認が必要な操作・操作の結果。登録の画面などでは null）。
  readonly island?: IslandSignals | null;
  // 「再接続」を押したとき（登録済みの端末だけ。なければボタンを出さない）。
  readonly onReconnect?: (() => void) | null;
}) {
  // 帯に触れている間（ポインターかフォーカスのどちらかがある間）の始まりの時刻。触れ始めた時刻だけを覚える。
  const [hold, setHold] = useState<{
    readonly pointer: boolean;
    readonly focus: boolean;
    readonly since: number | null;
  }>({ pointer: false, focus: false, since: null });
  // 「接続しています」になった時刻（続いている間は最初の時刻のまま）。
  const connecting = isConnecting(connection);
  const [connectingSince, setConnectingSince] = useState<number | null>(null);
  useEffect(() => {
    setConnectingSince((previous) =>
      nextConnectingSince(previous, connecting, Date.now()),
    );
  }, [connecting]);
  const view = bandView({
    status,
    connection,
    now,
    signals: island,
    holdingSince: hold.since,
    connectingSince,
  });
  return (
    <StatusBandView
      view={view}
      onStop={onStop}
      stopShortcut={stopShortcut}
      onReconnect={onReconnect}
      reconnectMessage={reconnectMessage}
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
