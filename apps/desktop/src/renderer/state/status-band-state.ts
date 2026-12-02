// 従来の窓の状態帯（ADR 0215）に何を出すかを決める。React と DOM に依存しない純粋な関数で、node:test で試験する。
//
// 何を出すか（入出力・本体との接続・普段と違う状態の札・停止・確認が必要な操作の数・結果・区切りの知らせと、その時間）の
// 判断は islandView（island-state.ts。キャンバス表示の島と共用）が持つ。ここは従来の窓の状態帯だけに足す 2 点を決める。
//
// 1. 本体に届かない間の「声と入力」（ADR 0014・0132・0154）。「声と入力」は、この端末の入出力が止まっていないか
//    （stop_scope。ADR 0014 の desktop.io_stop・io_resume）を示す。止まっていなくても、本体に接続していなければ発言は
//    本体に届かない。そこで、止まっていない端末が本体に接続していない間は「● 受付中」（success）と出さず、
//    「○ 本体待ち」（中立の色・中の空いた丸・短い語）にし、詳しい意味はツールチップと読み上げの名前で出す。
//    止まっているときは今までどおり停止の行（■ 停止中など）を出す。
// 2. 「接続しています」が続くときの終わり方。接続の途中（bootstrap → snapshot → 購読の開始）は、main の要求ごとに
//    HUB_REQUEST_TIMEOUT_MS（10 秒。apps/desktop/src/main/hub-transport.ts）で見限られ、接続し直し待ちに移る。
//    その 3 回分（30 秒）を過ぎても「接続しています」のままなら、どこかで止まっているとみなして「⚠ 接続できません」に
//    変え、「再接続」（本人の操作。読むだけの接続をやり直す）を出す。接続し直し待ちの間も「再接続」で待ちを飛ばせる。
//    再接続は中枢への読み取り（bootstrap・snapshot・購読）だけをやり直し、結果の分からない変更を送り直さない。
import type { DesktopConnectionView, DesktopStatusBar } from '@buddy/contracts';
import { islandView } from './island-state.js';
import type { IslandSignals, IslandView } from './island-state.js';
import type { StatusLine } from '../tones.js';

type Shown = Extract<DesktopStatusBar, { visibility: 'shown' }>;
type ShownConnection = Extract<DesktopConnectionView, { visibility: 'shown' }>;

// 「接続しています」をこの時間より長く出し続けない（上の 2。値の理由は ADR 0215）。
export const CONNECTING_STALL_MS = 30_000;

export const BAND_LABELS = {
  region: '状態',
  awaitingHub: '本体待ち',
  awaitingHubDetail:
    'この端末の声と入力は止まっていません。本体に接続するまで、話しかけても届きません。',
  stalled: '接続できません',
  reconnect: '再接続',
  reconnectName: '本体に接続し直す',
} as const;

function shownConnection(
  connection: DesktopConnectionView | null,
): ShownConnection | null {
  return connection?.visibility === 'shown' ? connection : null;
}

// 本体に接続していて、発言が本体に届くか。接続の状態（登録・接続）があればそれで、なければ状態欄の値で決める。
export function hubReachable(
  status: Shown,
  connection: DesktopConnectionView | null,
): boolean {
  const shown = shownConnection(connection);
  if (shown !== null)
    return shown.registration === 'registered' && shown.link === 'connected';
  return status.hub_connection === 'connected';
}

// 登録済みの端末が本体へ接続している途中か（「接続しています」を出している間）。
export function isConnecting(
  connection: DesktopConnectionView | null,
): boolean {
  const shown = shownConnection(connection);
  return (
    shown !== null &&
    shown.registration === 'registered' &&
    shown.link === 'connecting'
  );
}

// 「接続しています」になった時刻を覚える。続いている間は最初の時刻のまま、終わったら null。
export function nextConnectingSince(
  previous: number | null,
  connecting: boolean,
  now: number,
): number | null {
  if (!connecting) return null;
  return previous ?? now;
}

export function connectingStalled(since: number | null, now: number): boolean {
  return since !== null && now - since >= CONNECTING_STALL_MS;
}

type ShownIsland = Extract<IslandView, { kind: 'shown' }>;

export type BandView =
  | Extract<IslandView, { kind: 'hidden' }>
  | (ShownIsland & {
      // 「声と入力」に添える 1 文（ツールチップと読み上げ）。なければ null。
      readonly ioDetail: string | null;
      // 「再接続」を出すか（接続し直し待ちか、接続の途中が長く続いたとき）。
      readonly reconnect: boolean;
    });

const AWAITING_HUB: StatusLine = {
  tone: 'neutral',
  mark: 'circle',
  text: BAND_LABELS.awaitingHub,
};
const STALLED: StatusLine = {
  tone: 'warning',
  mark: 'warning',
  text: BAND_LABELS.stalled,
};

export function bandView(input: {
  readonly status: DesktopStatusBar | null;
  readonly connection: DesktopConnectionView | null;
  readonly now: number;
  readonly signals: IslandSignals | null;
  readonly holdingSince: number | null;
  // 「接続しています」になった時刻（nextConnectingSince）。
  readonly connectingSince: number | null;
}): BandView {
  const view = islandView(input);
  if (view.kind === 'hidden' || input.status?.visibility !== 'shown')
    return view as Extract<IslandView, { kind: 'hidden' }>;
  const status = input.status;
  const reachable = hubReachable(status, input.connection);
  const awaiting = status.stop_scope === 'none' && !reachable;
  const shown = shownConnection(input.connection);
  const stalled =
    isConnecting(input.connection) &&
    connectingStalled(input.connectingSince, input.now);
  const waiting =
    shown !== null &&
    shown.registration === 'registered' &&
    shown.link === 'waiting_retry';
  return {
    ...view,
    io: awaiting ? AWAITING_HUB : view.io,
    ioDetail: awaiting ? BAND_LABELS.awaitingHubDetail : null,
    hub: stalled ? STALLED : view.hub,
    hubDetail: stalled ? null : view.hubDetail,
    reconnect: stalled || waiting,
  };
}
