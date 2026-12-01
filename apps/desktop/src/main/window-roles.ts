// 窓の役割の基盤（UI-02、ADR 0032・0014・0015・0181）。キャンバス・状態の層・入力バー・島（ADR 0181 の段階 4 で足した
// 上の中央の窓）の組み立てと、従来の 1 つの窓。
// main は、送信元の webContents と窓の役割の対応（UiWindowRegistry）を持ち、送信元の検査（isTrustedSender）に
// 役割の検査（DESKTOP_ROLE_CHANNELS）を足して受付を絞る。通知も役割ごとの表（DESKTOP_ROLE_NOTIFICATIONS）に
// 合う窓にだけ送る。役割の正本は main の対応表で、preload に渡す引数（--buddy-window-role）は画面の切り替えと
// preload の多重の防御のためだけに使う（画面・preload の申告で受付を広げない）。
// Electron に依存しない（node:test で試験する）。
import {
  DESKTOP_IPC_CHANNELS,
  DESKTOP_NOTIFICATION_CHANNELS,
  DESKTOP_ROLE_NOTIFICATIONS,
  desktopChannelAllowedForRole,
  type DesktopIpcSender,
  type DesktopWindowRole,
} from '@buddy/domain';
import { statusPanelBounds } from './status-panel.js';
import { isTrustedSender, type SenderFacts } from './window-policy.js';

// 従来の窓（legacy）は、今の 1 つの窓（B03・B04 の画面）。今と同じく全チャネル・全通知を使う。
// ただし UI-02 で足したキャンバスを前に出すチャネル、UI-04 で足した状態の層のパネルのチャネル、UI-06 で足したキャンバスの
// ユーザーの操作のチャネルは使わない（従来の窓の組み立てにはキャンバスも状態の層もない）。
// Edge 表示（edge。ADR 0212）は、XENEON EDGE などの横長の画面に本人が開くダッシュボードの窓。役割の表は契約（domain の
// DESKTOP_WINDOW_ROLES）に足さず、デスクトップの中の表（EDGE_ROLE_CHANNELS）で絞る（U831）。
export type UiWindowRole = DesktopWindowRole | 'legacy' | 'edge';

// Edge 表示が使えるチャネル（ADR 0212）。状態・接続・気づき・家計簿を読むことと、気づきの「開く・再通知・今回は扱わない」、
// 保存モード（記録しないモード）の切り替え、この端末の停止だけ。承認・取消・照合・再開・登録・失効・終了・忘却・家計の
// 記録の変更・連携・音声の「続ける」と同意は渡さない（確認の入口は従来の窓と状態の層のパネルのまま。U832）。
export const EDGE_ROLE_CHANNELS: readonly string[] = [
  'desktop.get_state',
  'desktop.io_stop',
  'desktop.get_connection',
  'desktop.candidates_list',
  'desktop.candidate_state',
  'desktop.household_view',
  'desktop.storage_mode_change',
];

// Edge 表示が受ける通知。状態欄と接続の状態だけ（電源とロックの記録・キャンバスの記述・音声の状態は受けない）。
export const EDGE_ROLE_NOTIFICATIONS: readonly string[] = [
  'desktop.state_changed',
  'desktop.connection_changed',
];

const LEGACY_EXCLUDED_CHANNELS: readonly string[] = [
  'desktop.canvas_summon',
  'desktop.status_panel',
  'desktop.canvas_user_op',
  'desktop.canvas_content',
  // 予算の確認（B07-05）は状態の層だけ。従来の窓には予算の画面がない。
  'desktop.budget_overage_decide',
  'desktop.budget_overrun_review',
  'desktop.budget_manual_settle',
  // 音声の状態・「続ける」・同意の取り消し（B05-06）は状態の層だけ。従来の窓には音声の画面がない（音声レンダラーも作らない）。
  'desktop.get_voice',
  'desktop.voice_continue',
  'desktop.voice_consent_revoke',
  'desktop.voice_control',
];

// 窓の組み立て方。既定は従来の 1 つの窓。canvas はキャンバス・状態の層・入力バー・島の窓（試作）。
export type UiWindowMode = 'legacy' | 'canvas';

// 開発用のフラグ（コマンドラインの --buddy-ui=canvas、または環境変数 BUDDY_DESKTOP_UI=canvas）。
// 開発の起動（app.isPackaged が false）のときだけ受ける。配布版では両方を無視して従来の窓にする。
export const UI_MODE_FLAG = '--buddy-ui=';
export const UI_MODE_ENV = 'BUDDY_DESKTOP_UI';
// preload へ窓の役割を渡す引数（webPreferences.additionalArguments）。
export const WINDOW_ROLE_ARG = '--buddy-window-role=';

type NotificationChannel = (typeof DESKTOP_NOTIFICATION_CHANNELS)[number];

// 窓の組み立て方を決める。配布版（packaged）は必ず従来の窓。開発の起動ではフラグが環境変数より優先。
// 知らない値は従来の窓（既定を変えない）。
export function uiWindowMode(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  launch: { readonly packaged: boolean },
): UiWindowMode {
  if (launch.packaged) return 'legacy';
  const flagged = argv
    .filter((arg) => arg.startsWith(UI_MODE_FLAG))
    .map((arg) => arg.slice(UI_MODE_FLAG.length))
    .at(-1);
  const value = flagged ?? env[UI_MODE_ENV];
  return value === 'canvas' ? 'canvas' : 'legacy';
}

// 作る窓の順番。キャンバスを先に作り、状態の層・入力バー・島をその前に重ねる。
export function rolesForMode(mode: UiWindowMode): readonly UiWindowRole[] {
  return mode === 'canvas'
    ? ['canvas', 'status', 'input', 'island']
    : ['legacy'];
}

// 送信元の窓の役割がそのチャネルを使えるか。役割が分からない（対応表にない・閉じた）窓は何も使えない。
export function channelAllowedForWindow(
  role: UiWindowRole | null,
  channel: string,
): boolean {
  if (role === null) return false;
  if (role === 'edge') return EDGE_ROLE_CHANNELS.includes(channel);
  if (role === 'legacy')
    return (
      (DESKTOP_IPC_CHANNELS as readonly string[]).includes(channel) &&
      !LEGACY_EXCLUDED_CHANNELS.includes(channel)
    );
  return desktopChannelAllowedForRole(role, channel);
}

// キャンバスの窓が状態を取った後に、キャンバスの記述を送り直すか。キャンバスの窓は購読を始めてから状態を取るので、
// その取得を「通知を受け取る準備ができた」合図にする（UI-03。読み込みの通知を購読の前に取り逃した画面を救う）。
export function canvasResendAfter(
  role: UiWindowRole | null,
  channel: string,
): boolean {
  return role === 'canvas' && channel === 'desktop.get_state';
}

// その窓へ通知を送ってよいか。
export function notificationAllowedForWindow(
  role: UiWindowRole,
  channel: string,
): boolean {
  // 従来の窓はキャンバスの記述（UI-03）と作業領域の外の幅（UI-06）を受けない（キャンバスの窓だけ）。
  // 音声の状態（B05-06）も受けない（状態の層だけ）。
  if (role === 'edge') return EDGE_ROLE_NOTIFICATIONS.includes(channel);
  if (role === 'legacy')
    return (
      (DESKTOP_NOTIFICATION_CHANNELS as readonly string[]).includes(channel) &&
      channel !== 'desktop.canvas_changed' &&
      channel !== 'desktop.canvas_work_area' &&
      channel !== 'desktop.voice_changed'
    );
  return (DESKTOP_ROLE_NOTIFICATIONS[role] as readonly string[]).includes(
    channel,
  );
}

// IPC の送信元のフレーム（Electron の WebFrameMain の一部）。破棄されたフレームは null（Electron の仕様）。
export interface SenderFrameLike {
  readonly parent: unknown;
  readonly processId: number;
  readonly routingId: number;
  readonly url: string;
}

// main が作った窓（対応表で引いた窓。破棄済みなら null）の webContents の ID と主フレーム。
export interface UiContentsLike {
  readonly webContentsId: number;
  readonly mainFrame: {
    readonly processId: number;
    readonly routingId: number;
  };
}

// 送信元の事実を組み立てる。送信元のフレームが、対応表で引いた窓の主フレーム（親がなく、processId と routingId が
// 今の主フレームと同じ）のときだけ senderIsMainFrame。子フレーム・古いフレーム・破棄されたフレーム・破棄された窓は false。
export function senderFactsOf(
  senderWebContentsId: number,
  frame: SenderFrameLike | null,
  ui: UiContentsLike | null,
): SenderFacts {
  return {
    senderWebContentsId,
    uiWebContentsId: ui === null ? null : ui.webContentsId,
    senderIsMainFrame:
      frame !== null &&
      ui !== null &&
      frame.parent === null &&
      frame.processId === ui.mainFrame.processId &&
      frame.routingId === ui.mainFrame.routingId,
    senderFrameUrl: frame === null ? null : frame.url,
  };
}

// 受付（admitDesktopRequest）に渡す送信元の事実。送信元の検査に役割の検査を足し、どちらかに合わなければ
// 信頼しない送信元（untrusted_sender）として拒否させる（拒否の理由は増やさない。ADR 0032 の 0014 の改め）。
export function windowSender(input: {
  readonly channel: string;
  readonly role: UiWindowRole | null;
  readonly facts: SenderFacts;
  readonly focused: boolean;
}): DesktopIpcSender {
  return {
    trustedSender:
      isTrustedSender(input.facts) &&
      channelAllowedForWindow(input.role, input.channel),
    windowFocused: input.focused,
  };
}

export interface UiWindowEntry<W> {
  readonly webContentsId: number;
  readonly role: UiWindowRole;
  readonly window: W;
  // 画面の読み込みが終わっている（通知を送ってよい）。
  readonly ready: boolean;
}

// main が作った窓の webContents と役割の対応。窓を閉じたら外す（閉じた窓の ID からの要求は役割が分からず拒否）。
export class UiWindowRegistry<W> {
  readonly #entries = new Map<number, UiWindowEntry<W>>();

  register(webContentsId: number, role: UiWindowRole, window: W): void {
    if (this.#entries.has(webContentsId))
      throw new Error('window_already_registered');
    for (const entry of this.#entries.values())
      if (entry.role === role) throw new Error('window_role_taken');
    this.#entries.set(webContentsId, {
      webContentsId,
      role,
      window,
      ready: false,
    });
  }

  unregister(webContentsId: number): void {
    this.#entries.delete(webContentsId);
  }

  setReady(webContentsId: number, ready: boolean): void {
    const entry = this.#entries.get(webContentsId);
    if (entry !== undefined)
      this.#entries.set(webContentsId, { ...entry, ready });
  }

  lookup(webContentsId: number): UiWindowEntry<W> | null {
    return this.#entries.get(webContentsId) ?? null;
  }

  byRole(role: UiWindowRole): UiWindowEntry<W> | null {
    for (const entry of this.#entries.values())
      if (entry.role === role) return entry;
    return null;
  }

  entries(): readonly UiWindowEntry<W>[] {
    return [...this.#entries.values()];
  }

  // 通知を送る先。読み込みが終わり、役割の表に通知がある窓だけ。
  notificationTargets(
    channel: NotificationChannel | string,
  ): readonly UiWindowEntry<W>[] {
    return this.entries().filter(
      (entry) =>
        entry.ready && notificationAllowedForWindow(entry.role, channel),
    );
  }
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface DisplayGeometry {
  // 画面全体と、メニューバー・Dock・タスクバーを除いた作業領域。
  readonly bounds: Rect;
  readonly workArea: Rect;
}

// どの窓も同じ webPreferences（sandbox・contextIsolation・同じ preload）。違いは役割の引数と、島の窓だけが中身の大きさを
// main へ知らせる設定（enablePreferredSizeMode。main は 2 つの決まった大きさのどちらにするかだけに使う）。
export interface UiWebPreferences {
  readonly preload: string;
  readonly sandbox: true;
  readonly contextIsolation: true;
  readonly nodeIntegration: false;
  readonly nodeIntegrationInWorker: false;
  readonly nodeIntegrationInSubFrames: false;
  readonly webSecurity: true;
  readonly allowRunningInsecureContent: false;
  readonly experimentalFeatures: false;
  readonly webviewTag: false;
  readonly spellcheck: false;
  readonly additionalArguments: readonly string[];
  readonly enablePreferredSizeMode?: true;
}

// BrowserWindow に渡す値（Electron の BrowserWindowConstructorOptions の一部と同じ形）。
export interface UiWindowOptions {
  readonly x?: number;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
  readonly minWidth?: number;
  readonly minHeight?: number;
  readonly show: false;
  readonly title: string;
  readonly autoHideMenuBar?: boolean;
  readonly type?: 'desktop' | 'panel';
  readonly focusable?: boolean;
  readonly frame?: boolean;
  readonly resizable?: boolean;
  readonly movable?: boolean;
  readonly minimizable?: boolean;
  readonly maximizable?: boolean;
  readonly fullscreenable?: boolean;
  readonly skipTaskbar?: boolean;
  readonly alwaysOnTop?: boolean;
  readonly hasShadow?: boolean;
  // タイトルバーを隠し、画面の上端を窓を動かせる帯にする（従来の窓。ADR 0204）。窓の操作のボタンは OS が描く。
  readonly titleBarStyle?: 'hidden' | 'hiddenInset';
  // 窓の操作のボタンを画面の上に重ねる（Windows は最小化などのボタン、macOS は信号機）。画面は、タイトルバーの領域の
  // 環境変数（titlebar-area-*）でボタンと重ならない余白を空ける。
  readonly titleBarOverlay?:
    | boolean
    | {
        readonly color: string;
        readonly symbolColor: string;
        readonly height: number;
      };
  readonly roundedCorners?: boolean;
  readonly thickFrame?: boolean;
  readonly enableLargerThanScreen?: boolean;
  // 角の外を透かす窓（島と入力バー。ADR 0181 の U399 の暫定 (a)）。背景は完全に透明（#00000000）。
  readonly transparent?: boolean;
  readonly backgroundColor?: string;
  readonly webPreferences: UiWebPreferences;
}

export interface UiWindowSpec {
  readonly role: UiWindowRole;
  readonly options: UiWindowOptions;
  // 画面共有・スクリーンショットから中身を守る（setContentProtection）。
  readonly contentProtection: boolean;
  // すべてのデスクトップ（Spaces）に出す（setVisibleOnAllWorkspaces）。null なら呼ばない。
  readonly allWorkspaces: { readonly visibleOnFullScreen: boolean } | null;
  // 常に最前面にする段（setAlwaysOnTop）。null なら呼ばない。
  readonly alwaysOnTopLevel: 'floating' | null;
  // 作った後に最大化する（Windows のキャンバス）。
  readonly maximize: boolean;
  // 表示のときに前面に出してキー入力を受ける（入力バーと従来の窓）。それ以外は前面を奪わずに出す。
  readonly focusOnShow: boolean;
  // 作った後・窓を表示し直すとき（トレイ・キャンバスを呼ぶ）に表示する。状態の層の窓はパネルを出すときだけ表示する
  // （ADR 0181 の段階 4。端のつまみをやめた）。
  readonly showOnStart: boolean;
}

// 状態の層の窓の大きさは status-panel.ts の statusPanelBounds（右の端の上から下まで、幅 440）。端のつまみ
// （UI-04 の 56 × 232）は ADR 0181 の段階 4 でやめ、パネルは上の中央の島から出す（U392 の暫定 (a)）。

// 上の中央の島の窓（ADR 0181 の段階 4）。窓は透明で、窓の中の上の中央に島を描く（角の外は透ける。U399 の暫定 (a)）。
// 幅は、島の中身の最も長い形（ロック中の隠した旨・パネルを出すボタン・停止）が 1 行に入る幅で、入力バーと同じ 560。
// 高さは小さい形（1 行の 48）と、確認が必要な操作・操作の結果で広げた形（区切り線の下に 1 行を足した 104）の 2 つだけ。
// ここの大きさは「見える島の形」が入る領域の大きさ。窓はその周りに影の余白（FLOAT_SHADOW）を足して作る（ADR 0204）。
export const ISLAND_SIZE = { width: 560, height: 48 } as const;
export const ISLAND_EXPANDED_SIZE = { width: 560, height: 104 } as const;
// 作業領域の上端と島の間。窓は作業領域の上端に付け、この幅は窓の中の上の余白として画面が空ける（ADR 0204）。
export const ISLAND_MARGIN = 8;
// 浮いた面（島・入力バー）の影を描く余白（ADR 0204）。窓は透明で、影は窓の中に描くので、見える形の周りに余白が要る。
// side: 左右、below: 島の下、above: 入力バーの上。入力バーの下・島の上は、作業領域の端との間（MARGIN）を余白に使う。
// 余白は、キャンバスの配置のエンジンが島・入力バーの周りに空ける幅（16）と同じにする。窓（透明な余白を含む）が
// カードの置き場所に重ならず、余白がカードへのポインターを奪わない。影（shadow-float）はこの幅に収まる濃さにしてある。
export const FLOAT_SHADOW = { side: 16, below: 16, above: 16 } as const;

// 島の窓の位置と大きさ。上の端を固定し、広げるときは下へ伸ばす。作業領域に収まらない大きさは作業領域に合わせる。
// 窓は「上の余白（ISLAND_MARGIN）＋見える島＋影の余白」。見える島の位置は、余白を足す前と変わらない。
export function islandBounds(area: Rect, expanded: boolean): Rect {
  const size = expanded ? ISLAND_EXPANDED_SIZE : ISLAND_SIZE;
  const width = Math.min(size.width + FLOAT_SHADOW.side * 2, area.width);
  const height = Math.min(
    ISLAND_MARGIN + size.height + FLOAT_SHADOW.below,
    Math.max(0, area.height),
  );
  return {
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y,
    width,
    height,
  };
}

// 島の窓の中身の高さ（webContents の preferred-size-changed。画面が決めた島の形）から、広げた大きさにするかを決める。
// 画面は 2 つの決まった大きさのどちらかを選ばせるだけで、窓の位置・幅・高さの値は main が決める。中身の高さは
// 「上の余白＋見える島＋影の余白」。島が伸び始めると小さい形の高さを超えるので窓を先に広げ、縮み終わると窓を戻す
// （窓は透明なので、窓の大きさの切り替えは見えない。見える伸び縮みは画面がばねで描く。ADR 0204）。
export function islandExpandedFor(contentHeight: number): boolean {
  return (
    Number.isFinite(contentHeight) &&
    contentHeight > ISLAND_MARGIN + ISLAND_SIZE.height + FLOAT_SHADOW.below
  );
}

export const INPUT_BAR_SIZE = { width: 560, height: 56 } as const;
// 入力するときの大きさ（UI-08）。下の端を固定して上へ伸ばす。
export const INPUT_BAR_EXPANDED_SIZE = { width: 560, height: 176 } as const;
// 入力バーと作業領域の下端の間。窓は作業領域の下端に付け、この幅は窓の中の下の余白として画面が空ける（ADR 0204）。
export const INPUT_BAR_MARGIN = 16;
// 入力バーを縮めるとき、窓を小さくするまで待つ時間（ADR 0204）。画面が見える形を先に縮め（--motion-island の 520ms）、
// 縮み終わってから窓を小さくする。広げるときは窓を先に広げる（待たない）。
export const INPUT_BAR_COLLAPSE_DELAY_MS = 560;

// 入力バーの窓の位置と大きさ（UI-08）。下端を固定し、広げるときは上へ伸ばす。作業領域に収まらない高さは作業領域に合わせる。
// 窓は「影の余白＋見える入力バー＋下の余白（INPUT_BAR_MARGIN）」。見える入力バーの位置は、余白を足す前と変わらない。
export function inputBarBounds(
  area: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
  expanded: boolean,
): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} {
  const size = expanded ? INPUT_BAR_EXPANDED_SIZE : INPUT_BAR_SIZE;
  const width = Math.min(size.width + FLOAT_SHADOW.side * 2, area.width);
  const height = Math.min(
    FLOAT_SHADOW.above + size.height + INPUT_BAR_MARGIN,
    Math.max(0, area.height),
  );
  return {
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + area.height - height,
    width,
    height,
  };
}

function webPreferences(preload: string, role: UiWindowRole): UiWebPreferences {
  return {
    preload,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
    webviewTag: false,
    spellcheck: false,
    additionalArguments: [`${WINDOW_ROLE_ARG}${role}`],
  };
}

// 小さな窓（状態の層・入力バー・島）に共通の値。枠なし・大きさと位置は固定・タスクバーに出さない・常に最前面。
// macOS はパネル型（NSPanel。全画面のアプリの上にも出せる）。
function smallWindowBase(platform: string) {
  return {
    ...(platform === 'darwin' ? { type: 'panel' as const } : {}),
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
  };
}

// 角の外を透かす窓（島と入力バー。U399 の暫定 (a)）。OS の影は付けない（影は四角い窓の形に付くため）。
// Windows の透明な窓は、大きさの変更・最前面・フォーカスで崩れるおそれがある（試作。実機の確認は未実施。ADR 0181）。
const TRANSPARENT_WINDOW = {
  transparent: true,
  backgroundColor: '#00000000',
  hasShadow: false,
} as const;

// 従来の窓の、画面の上端の帯の高さ（AppShell の上端の帯・サイドバーの上と同じ 48）。
export const TITLE_BAR_HEIGHT = 48;

// 従来の窓のタイトルバーの指定（ADR 0204）。macOS は信号機を内側へ寄せ、Windows は最小化などのボタンだけを画面の上に
// 重ねる（地は透明、記号の色は配色に合わせる）。その他の OS（開発の Linux）は OS の枠のまま（何も指定しない）。
export function legacyTitleBar(
  platform: string,
  dark: boolean,
): Pick<UiWindowOptions, 'titleBarStyle' | 'titleBarOverlay'> {
  if (platform === 'darwin')
    return { titleBarStyle: 'hiddenInset', titleBarOverlay: true };
  if (platform === 'win32')
    return {
      titleBarStyle: 'hidden',
      titleBarOverlay: titleBarOverlayFor(dark),
    };
  return {};
}

// Windows の窓の操作のボタンの色（配色が変わったら main が setTitleBarOverlay で当て直す）。
export function titleBarOverlayFor(dark: boolean): {
  readonly color: string;
  readonly symbolColor: string;
  readonly height: number;
} {
  return {
    color: '#00000000',
    symbolColor: dark ? '#f5f5f5' : '#18181b',
    height: TITLE_BAR_HEIGHT,
  };
}

// Edge 表示の窓の地の色（読み込む前の一瞬に白・黒が光らないよう、配色に合わせる。HeroUI の地の色に近い値）。
export function edgeBackgroundFor(dark: boolean): string {
  return dark ? '#0a0a0b' : '#f4f4f5';
}

// 役割ごとの窓の作り方。platform は process.platform、display は主の画面（Edge 表示は Edge の画面）。
export function uiWindowSpec(
  role: UiWindowRole,
  platform: string,
  display: DisplayGeometry,
  preload: string,
): UiWindowSpec {
  const prefs = webPreferences(preload, role);
  switch (role) {
    case 'legacy':
      // 1 つの窓。タイトルバーを隠して画面と一体にする（macOS・Windows。ADR 0204）。その他の OS は OS の枠のまま。
      return {
        role,
        options: {
          width: 1040,
          height: 720,
          minWidth: 480,
          minHeight: 360,
          show: false,
          title: 'Buddy',
          autoHideMenuBar: true,
          ...legacyTitleBar(platform, false),
          webPreferences: prefs,
        },
        contentProtection: false,
        allWorkspaces: null,
        alwaysOnTopLevel: null,
        maximize: false,
        focusOnShow: true,
        showOnStart: true,
      };
    case 'canvas': {
      const common = {
        show: false as const,
        title: 'Buddy',
        frame: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        hasShadow: false,
        // どの OS でも、後ろにある間はキー入力を受けない。呼んだときだけ受けるようにする（canvas-presence.ts）。
        focusable: false,
        webPreferences: prefs,
      };
      if (platform === 'darwin')
        // デスクトップの層（アイコンの層の近く）に置き、画面全体（メニューバーの下を含む）を覆う。
        return {
          role,
          options: {
            ...common,
            type: 'desktop',
            ...display.bounds,
            roundedCorners: false,
            enableLargerThanScreen: true,
          },
          contentProtection: true,
          allWorkspaces: { visibleOnFullScreen: false },
          alwaysOnTopLevel: null,
          maximize: false,
          focusOnShow: false,
          showOnStart: true,
        };
      // Windows（とその他）は、枠なしで作業領域に最大化し、タスクバーに出さない。
      return {
        role,
        options: {
          ...common,
          ...display.workArea,
          resizable: true,
          maximizable: true,
          thickFrame: false,
        },
        contentProtection: true,
        allWorkspaces: null,
        alwaysOnTopLevel: null,
        maximize: true,
        focusOnShow: false,
        showOnStart: true,
      };
    }
    case 'status':
      // 作業領域の右の端の上から下までのパネル。作った後は隠しておき、パネルを出すとき（島のボタン・全体の
      // ショートカット）だけ表示する（status-panel.ts）。
      return {
        role,
        options: {
          ...smallWindowBase(platform),
          show: false,
          title: 'Buddy',
          ...statusPanelBounds(display.workArea),
          webPreferences: prefs,
        },
        contentProtection: true,
        allWorkspaces: { visibleOnFullScreen: true },
        alwaysOnTopLevel: 'floating',
        maximize: false,
        focusOnShow: false,
        showOnStart: false,
      };
    case 'input': {
      // 作業領域の下の中ほどに置く帯。最初は小さく、入力するときに広げる。
      const bounds = inputBarBounds(display.workArea, false);
      return {
        role,
        options: {
          ...smallWindowBase(platform),
          ...TRANSPARENT_WINDOW,
          show: false,
          title: 'Buddy',
          ...bounds,
          webPreferences: prefs,
        },
        contentProtection: false,
        allWorkspaces: { visibleOnFullScreen: true },
        alwaysOnTopLevel: 'floating',
        maximize: false,
        focusOnShow: true,
        showOnStart: true,
      };
    }
    case 'edge':
      // Edge の画面いっぱいの、枠のない窓（ADR 0212）。作業領域ではなく画面全体を覆う（Edge にタスクバーを出さない設定が
      // 多い。出していれば上に重なる）。OS の全画面（macOS の別の Space）にはしない。最前面にはしない（ほかの窓を Edge へ
      // 動かせる）。タスクバーには出さない（トレイから開く・閉じる）。画面共有から守らない（本人の机の上の表示で、本文は
      // 出さない）。
      return {
        role,
        options: {
          ...display.bounds,
          show: false,
          title: 'Buddy Edge',
          frame: false,
          resizable: false,
          movable: false,
          minimizable: false,
          maximizable: false,
          fullscreenable: false,
          skipTaskbar: true,
          hasShadow: false,
          autoHideMenuBar: true,
          ...(platform === 'darwin'
            ? { roundedCorners: false, enableLargerThanScreen: true }
            : { thickFrame: false }),
          backgroundColor: edgeBackgroundFor(false),
          webPreferences: prefs,
        },
        contentProtection: false,
        allWorkspaces: null,
        alwaysOnTopLevel: null,
        maximize: false,
        focusOnShow: false,
        showOnStart: false,
      };
    case 'island':
      // 作業領域の上の中央に置く島。前面を奪わず、キー入力も受けない（focusable: false。押すとキーの前面の窓
      // （パネル・入力バー）を前面から外さない）。キーボードからは全体のショートカット（停止・パネル）で同じ操作ができる。
      // 中身の高さが変わったら、main が 2 つの決まった大きさのどちらかにする（islandExpandedFor）。
      return {
        role,
        options: {
          ...smallWindowBase(platform),
          ...TRANSPARENT_WINDOW,
          focusable: false,
          show: false,
          title: 'Buddy',
          ...islandBounds(display.workArea, false),
          webPreferences: { ...prefs, enablePreferredSizeMode: true },
        },
        contentProtection: true,
        allWorkspaces: { visibleOnFullScreen: true },
        alwaysOnTopLevel: 'floating',
        maximize: false,
        focusOnShow: false,
        showOnStart: true,
      };
  }
}
