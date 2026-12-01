// Electron の main の薄いアダプター（設計 02・10 §1、ADR 0014・0015・0025）。
// ここは BrowserWindow・Tray・ipcMain・powerMonitor・protocol・safeStorage・app のライフサイクルの接続だけを持ち、
// 判断は Electron に依存しない純粋なモジュール（device-controller・core-link・window-policy・lock-query・
// device-io-store・credential-store など）に任せる。
// 中枢との接続（B03-05）: 端末トークンは main だけが持ち、safeStorage で暗号化して保存する。Renderer・IPC・ログに出さない。
import {
  BrowserWindow,
  Menu,
  clipboard,
  Notification,
  Tray,
  app,
  dialog,
  globalShortcut,
  ipcMain,
  nativeTheme,
  nativeImage,
  powerMonitor,
  protocol,
  safeStorage,
  screen,
  session,
  shell,
  type IpcMainInvokeEvent,
} from 'electron';
import { lstat, open, readFile, rm, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import {
  createHomeFingerprintCollector,
  createNodeCommandRunner,
} from '@buddy/platform/home-fingerprint';
import { fileURLToPath } from 'node:url';
import {
  DESKTOP_IPC_CHANNELS,
  RECEIPT_SOURCE_MAX_BYTES,
  type DesktopPowerEvent,
} from '@buddy/domain';
import { adminConfirmText } from '../admin-confirm.js';
import {
  CANDIDATE_ALERT_TITLE,
  candidateAlertAllowed,
  candidateAlertBody,
  candidateTrayTitle,
  candidateTrayTooltip,
} from '../candidate-alert.js';
import { ConnectionPublisher } from '../connection-publisher.js';
import { writeHouseholdExportFile } from '../household-export-file.js';
import { readReceiptImageFile } from '../receipt-image-file.js';
import type {
  HouseholdExportSaver,
  ReceiptImageCodec,
} from '../household-bridge.js';
import { createDesktopContract, loadContractSchema } from '../contract.js';
import type { DesktopCanvasDisplaySettings } from '@buddy/contracts';
import {
  ADMIN_CHANNELS,
  AUTO_ACTION_CHANNELS,
  HOUSEHOLD_CHANNELS,
  MEMORY_CHANNELS,
  CANDIDATE_CHANNELS,
  CANVAS_CHANNELS,
  CONNECTION_CHANNELS,
  CONNECTIONS_CHANNELS,
  OPERATION_CHANNELS,
  STORAGE_MODE_CHANNELS,
  DISPLAY_HANDOFF_CHANNELS,
  SEGMENT_CHANNELS,
  DesktopCoreLink,
  type AdminConfirmRequest,
} from '../core-link.js';
import {
  CanvasPresence,
  CanvasSummoner,
  isDismissKey,
  MAC_DESKTOP_RELATIVE_LEVEL,
  type CanvasDismissReason,
  type CanvasSummonSource,
} from '../canvas-presence.js';
import {
  CANVAS_DISPLAY_FILE,
  DEFAULT_CANVAS_DISPLAY_SETTINGS,
  canvasWorkAreaNotification,
  loadCanvasDisplaySettings,
  resolveCanvasDisplay,
} from '../canvas-display.js';
import { CREDENTIAL_FILE } from '../credential-store.js';
import { FORGET_LEDGER_REPLICA_FILE } from '../forget-ledger-replica-store.js';
import {
  STOP_SHORTCUT_ARG,
  registerGlobalShortcuts,
  shortcutsForMode,
  stopShortcutState,
  trayMenuEntries,
  type GlobalShortcutId,
  type StopShortcutState,
} from '../global-shortcuts.js';
import {
  CONFIRM_NOT_SHOWN,
  StatusPanel,
  confirmDialogParent,
  runPanelConfirm,
  statusPanelBounds,
} from '../status-panel.js';
import type { SecretProtector } from '../credential-store.js';
import { DesktopDeviceController } from '../device-controller.js';
import { networkSignatureOf } from '../home-reporter.js';
import { devicePlatformOf, systemClock } from '../system-clock.js';
import {
  DEVICE_IO_STATE_FILE,
  loadDeviceIoRecord,
  saveDeviceIoRecord,
} from '../device-io-store.js';
import {
  LOCK_QUERY_IDLE_THRESHOLD_SECONDS,
  lockQueryEvent,
} from '../lock-query.js';
import {
  APP_ENTRY_URL,
  APP_SCHEME,
  CONTENT_SECURITY_POLICY,
  ClientLifecycle,
  isTrustedSender,
  TRAY_MENU,
  externalOpenTarget,
  navigationAllowed,
  resolveAppAsset,
  trayTooltip,
  type TrayAction,
} from '../window-policy.js';
import {
  EDGE_DISPLAY_FILE,
  EDGE_SHOW_MAIN_CHANNEL,
  EDGE_WIDGET_REFRESH_INTERVAL_MS,
  edgeTrayEntries,
  findEdgeDisplay,
  loadEdgeDisplayId,
  saveEdgeDisplayId,
  type EdgeTrayAction,
} from '../edge-display.js';
import {
  EDGE_WIDGET_FILE,
  issueWidgetToken,
  loadEdgeWidgetSettings,
  removeEdgeWidgetSettings,
  saveEdgeWidgetSettings,
  widgetTokenDialogText,
  type EdgeWidgetSettings,
} from '../edge-widget-settings.js';
import {
  WIDGET_PORT,
  WidgetGate,
  WidgetServer,
} from '../edge-widget-server.js';
import { edgeWidgetSummary } from '../edge-widget-summary.js';
import {
  UiWindowRegistry,
  canvasResendAfter,
  edgeBackgroundFor,
  rolesForMode,
  senderFactsOf,
  INPUT_BAR_COLLAPSE_DELAY_MS,
  titleBarOverlayFor,
  inputBarBounds,
  islandBounds,
  islandExpandedFor,
  uiWindowMode,
  uiWindowSpec,
  windowSender,
  type DisplayGeometry,
  type UiWindowRole,
} from '../window-roles.js';
import {
  VOICE_ACK_CHANNEL,
  VOICE_COMMAND_CHANNEL,
  VOICE_CONTENT_SECURITY_POLICY,
  VOICE_ENTRY_URL,
  VOICE_PARTITION,
  VOICE_SCHEME,
  VoiceAckLimiter,
  isVoiceSender,
  resolveVoiceAsset,
  voiceAckSizeOk,
  voiceFaultSpec,
  voiceMode,
  voiceNavigationAllowed,
  voicePermissionAllowed,
  voiceRequestAllowed,
  voiceWindowOptions,
} from '../voice-window.js';
import {
  VOICE_CHANNELS,
  VoiceController,
  notifyVoiceDeviceChanged,
  type VoiceRendererPort,
} from '../voice-controller.js';
import {
  VOICE_CONSENT_FILE,
  VoiceConsentStore,
  loadVoiceConsentFile,
  removeVoiceConsentFile,
  saveVoiceConsentFile,
  voiceConsentText,
} from '../voice-consent.js';
import {
  VOICE_REPLY_MODE_FILE,
  VoiceReplyModeStore,
  loadVoiceReplyModeFile,
  saveVoiceReplyModeFile,
} from '../voice-reply-mode.js';
import {
  mockVoiceCorePort,
  unavailableVoiceCorePort,
} from '../voice-core-port.js';

const here = fileURLToPath(new URL('.', import.meta.url));
// dist/main/electron から見たビルド済みの preload と画面。
const PRELOAD_PATH = join(here, '..', '..', 'preload', 'preload.cjs');
const RENDERER_DIR = join(here, '..', '..', 'renderer');
// 音声レンダラー（B05-06）の preload と画面（UI レンダラーとは別のディレクトリ）。
const VOICE_PRELOAD_PATH = join(
  here,
  '..',
  '..',
  'preload',
  'voice-preload.cjs',
);
const VOICE_DIR = join(here, '..', '..', 'voice');

// トレイのアイコン（16px と 32px の PNG。リポジトリにバイナリを置かないため埋め込む）。
const TRAY_ICON_1X =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAT0lEQVR4nGPQz7/HgAf/h2KcavBpwoXxGkBIM4Yh5GhGMYRczXBD8BlAjPdwGkAoVlAMIMZ2nK6gigEUe4EmgUhyNFKckKiSlKmSmUjOzgDIAA+LwvufTQAAAABJRU5ErkJggg==';
const TRAY_ICON_2X =
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAlklEQVR4nO3UyQ2AMAxEUXdEaXRMK3COTJYZxk6QcvAR/wciseO8bOYwD92dCQH0ojQmMj6EiAwPQbLiVURm/BWxHCA67hAz4gWCBSh+XgqgvLgKwNc3Z78EBBiNQzs3YAN+BQg9htMvIkTdgsA72IcV4wCZCKsBMhC2PCAS4VqKs0zHewAVpLlffbNBcQSAYKB9DEA6DxdGPimEe0K2AAAAAElFTkSuQmCC';

// 音声（B05-06、ADR 0050）。開発の起動で 3 つの窓の組み立てのときに、--buddy-voice=mock（または BUDDY_DESKTOP_VOICE=mock）で
// 模擬の音声レンダラーと端末の中の模擬の中枢を使う。既定・配布版は音声レンダラーを作らず、音声のスキーム・セッションも作らない。
const voiceEnabled =
  uiWindowMode(process.argv, process.env, { packaged: app.isPackaged }) ===
    'canvas' &&
  voiceMode(process.argv, process.env, { packaged: app.isPackaged }) === 'mock';
const voiceFault = voiceFaultSpec(process.argv, process.env, {
  packaged: app.isPackaged,
});

// 画面は登録した特権スキームから読み込む（file:// を使わない）。ready の前に登録する必要がある。
// 音声レンダラーのスキーム（B05-06）は、音声を使う組み立てのときだけ、音声レンダラーの専用のセッションにだけ登録する。
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true } },
  ...(voiceEnabled
    ? [{ scheme: VOICE_SCHEME, privileges: { standard: true, secure: true } }]
    : []),
]);
// すべてのレンダラーを sandbox にする。
app.enableSandbox();

const lifecycle = new ClientLifecycle();
// 窓の組み立て方（UI-02）。既定は従来の 1 つの窓。開発用のフラグ --buddy-ui=canvas（または BUDDY_DESKTOP_UI=canvas）で
// キャンバス・状態の層・入力バーの 3 つの窓（試作）にする。
// 開発の起動（app.isPackaged が false）のときだけフラグと環境変数を受け、配布版は必ず従来の窓。
const uiMode = uiWindowMode(process.argv, process.env, {
  packaged: app.isPackaged,
});
// キャンバスを前に出しているか（UI-02、本人の判断 2026-10-22）。正本は main。
const presence = new CanvasPresence();
// 呼ぶ・戻すの手順（canvas-presence.ts）。窓の操作は BrowserWindow へ渡す。
const summoner = new CanvasSummoner({
  platform: process.platform,
  presence,
  canvas: () => {
    const canvas = liveWindow('canvas');
    if (canvas === null) return null;
    return {
      setFocusable: (value) => canvas.setFocusable(value),
      setSkipTaskbar: (value) => canvas.setSkipTaskbar(value),
      setLevel: (level) => {
        if (level === 'normal') canvas.setAlwaysOnTop(false);
        else canvas.setAlwaysOnTop(true, 'normal', MAC_DESKTOP_RELATIVE_LEVEL);
      },
      show: () => canvas.show(),
      focus: () => canvas.focus(),
      blur: () => canvas.blur(),
    };
  },
  // 表示し直すのは入力バーと島（状態の層の窓はパネルを出すときだけ表示する。ADR 0181 の段階 4）。
  companions: () =>
    (['input', 'island'] as const).flatMap((role) => {
      const window = liveWindow(role);
      return window === null
        ? []
        : [
            {
              isVisible: () => window.isVisible(),
              showInactive: () => window.showInactive(),
            },
          ];
    }),
  lockState: () => controller?.state.lockState ?? 'unknown',
  // log は後で宣言するので、呼ぶときに引く。
  log: (code) => log(code),
});
// 状態の層のパネル（UI-04）。出しているかの正本は main。画面は窓の幅に合わせて描く。
const statusPanel = new StatusPanel({
  window: () => {
    const window = liveWindow('status');
    if (window === null) return null;
    return {
      setBounds: (bounds) => window.setBounds(bounds),
      isVisible: () => window.isVisible(),
      show: () => window.show(),
      hide: () => window.hide(),
      focus: () => window.focus(),
    };
  },
  workArea: () => uiDisplay().workArea,
  // パネルをしまうときは、パネルを親にした確認を閉じて送らない。
  closeConfirm: () => link?.closeConfirm(),
  // 全体のショートカットで出すとき、ほかのアプリが前面でも Buddy を前面にする（macOS）。
  activateApp: () => {
    if (process.platform === 'darwin') app.focus({ steal: true });
  },
  log: (code) => log(code),
});
// 全体の停止のショートカットを登録できたか（窓とトレイに印を出す。登録は start で窓を作る前に行う）。
let stopShortcut: StopShortcutState = 'registered';
// main が作った窓の webContents と役割の対応。送信元の検査と通知の宛先はこれだけで決める。
const windows = new UiWindowRegistry<BrowserWindow>();
// 入力バーを広げているか（UI-08）。main が正本で、focus で広げ、blur・非表示で縮める。
let inputBarExpanded = false;
// 島の窓を広げているか（ADR 0181 の段階 4）。画面が描いた島の高さ（preferred-size-changed）から main が決める。
let islandExpanded = false;
let tray: Tray | null = null;
let controller: DesktopDeviceController | null = null;
let link: DesktopCoreLink | null = null;
let contractRef: ReturnType<typeof createDesktopContract> | null = null;
let voice: VoiceController | null = null;
// 今の音声レンダラーの窓と、その作り直しの番号（古い番号の窓からの ACK・出来事は使わない）。
let voiceWindow: {
  readonly generation: number;
  readonly window: BrowserWindow;
} | null = null;

// ログは理由のコードだけ（トークン・宛先・指紋の値・自宅の指紋を出さない）。例外の本文も出さない。
const log = (code: string) => console.error(`[buddy-desktop] ${code}`);

function liveWindow(role: UiWindowRole): BrowserWindow | null {
  const window = windows.byRole(role)?.window ?? null;
  return window !== null && !window.isDestroyed() ? window : null;
}

// 本人の画面操作（承認・失効・自宅の登録の確認）を受け持つ窓。従来の窓、または状態の層。
function screenWindow(): BrowserWindow | null {
  return liveWindow(uiMode === 'canvas' ? 'status' : 'legacy');
}

// 通知は、読み込みが終わり、役割の表（DESKTOP_ROLE_NOTIFICATIONS）に通知がある窓にだけ送る。
// 画面の読み込みが終わるまでの通知は送らず、読み込み後に記録をまとめて送る。
function sendToRenderer(channel: string, payload: unknown): void {
  for (const entry of windows.notificationTargets(channel)) {
    const contents = entry.window.isDestroyed()
      ? null
      : entry.window.webContents;
    if (contents && !contents.isDestroyed()) contents.send(channel, payload);
  }
}

function showWindow(): void {
  // 準備（スキーム・IPC の登録）が終わる前の activate・second-instance では作らない。
  if (!controller) return;
  // 画面が自分で window.close() した場合もクライアントはトレイに残り、ここで作り直す。
  for (const role of rolesForMode(uiMode)) {
    const window = liveWindow(role) ?? createWindow(role);
    if (window.isMinimized()) window.restore();
    const spec = uiWindowSpec(
      role,
      process.platform,
      uiDisplay(),
      PRELOAD_PATH,
    );
    // 状態の層の窓はパネルを出すときだけ表示する（ADR 0181 の段階 4）。
    if (!spec.showOnStart) continue;
    if (spec.focusOnShow) {
      window.show();
      window.focus();
    } else window.showInactive();
  }
}

function hideWindows(): void {
  dismissCanvas('hidden');
  for (const entry of windows.entries())
    if (!entry.window.isDestroyed()) entry.window.hide();
}

function requestQuit(): void {
  lifecycle.requestQuit();
  app.quit();
}

// OS へロック状態を問い合わせ、取得できたときだけ反映する（ADR 0015 の決定 1）。
function queryLockState(): void {
  if (!controller) return;
  try {
    const idle = powerMonitor.getSystemIdleState(
      LOCK_QUERY_IDLE_THRESHOLD_SECONDS,
    );
    controller.applyLockQuery(lockQueryEvent(process.platform, idle));
  } catch {
    // 取得できなければ unknown のまま（解除済みと扱わない）。
    log('lock_query_failed');
  }
}

// 送信元の事実。送信元の webContents が main の作った窓（対応表にある窓）のときだけ、その窓の主フレームと比べる
// （判定は window-roles.ts の senderFactsOf。破棄した窓・破棄したフレームは一致しない）。
function senderFacts(event: IpcMainInvokeEvent, ui: BrowserWindow | null) {
  const live =
    ui !== null && !ui.isDestroyed() && !ui.webContents.isDestroyed()
      ? ui
      : null;
  return senderFactsOf(
    event.sender.id,
    event.senderFrame,
    live === null
      ? null
      : {
          webContentsId: live.webContents.id,
          mainFrame: live.webContents.mainFrame,
        },
  );
}

// キャンバスを前に出す（全体のショートカット・入力バー）。ロック中・不明は出さない。
function summonCanvas(source: CanvasSummonSource): void {
  summoner.summon(source);
}

function dismissCanvas(reason: CanvasDismissReason): void {
  summoner.dismiss(reason);
}

function isWindowFocused(window: BrowserWindow | null): boolean {
  return (
    window !== null &&
    !window.isDestroyed() &&
    window.isVisible() &&
    !window.isMinimized() &&
    window.isFocused()
  );
}

// 本人の画面操作を受け持つ窓が表示中かつ前面にあるか（自宅の登録の送る直前の確かめ直し）。
function windowFocused(): boolean {
  return isWindowFocused(screenWindow());
}

// キャンバスを置く画面の設定（複数のモニターの設定。UI-06）。既定は主の画面。start で userData から読む。
let displaySettings: DesktopCanvasDisplaySettings =
  DEFAULT_CANVAS_DISPLAY_SETTINGS;

// キャンバス・状態の層・入力バーを置く画面（canvas-display.ts の resolveCanvasDisplay。選んだ画面がなければ主の画面）。
function uiDisplay() {
  const primary = screen.getPrimaryDisplay();
  const resolved = resolveCanvasDisplay(
    displaySettings,
    screen.getAllDisplays().map((display) => ({
      id: display.id,
      bounds: display.bounds,
      workArea: display.workArea,
    })),
    primary.id,
  );
  return (
    resolved?.geometry ?? {
      bounds: primary.bounds,
      workArea: primary.workArea,
    }
  );
}

// 入力バーの大きさを切り替える（UI-08）。下端は固定したまま、入力するときだけ上へ広げる。
// 広げるときは窓をすぐ広げ、縮めるときは画面が見える形を縮め終わるまで待ってから窓を小さくする（ADR 0204。窓は透明で、
// 見える伸び縮みは画面がばねで描く）。窓が隠れたとき（immediate）は待たない。待つ間に広げ直したら、縮めるのをやめる。
let inputBarCollapseTimer: ReturnType<typeof setTimeout> | null = null;
function setInputBarExpanded(expanded: boolean, immediate = false): void {
  if (uiMode !== 'canvas') return;
  if (inputBarCollapseTimer !== null) {
    clearTimeout(inputBarCollapseTimer);
    inputBarCollapseTimer = null;
  }
  const apply = () => {
    inputBarCollapseTimer = null;
    if (inputBarExpanded === expanded) return;
    inputBarExpanded = expanded;
    const window = liveWindow('input');
    if (window === null || window.isDestroyed()) return;
    window.setBounds(inputBarBounds(uiDisplay().workArea, expanded));
  };
  if (expanded || immediate) apply();
  else inputBarCollapseTimer = setTimeout(apply, INPUT_BAR_COLLAPSE_DELAY_MS);
}

// 島の窓の大きさを切り替える（ADR 0181 の段階 4）。上の端は固定したまま、広げるときは下へ伸ばす。窓の動きは付けない
// （窓は透明で、見える島の伸び縮みは画面が描く。動きを減らす設定では画面も動かさない）。
function setIslandExpanded(expanded: boolean): void {
  if (uiMode !== 'canvas' || islandExpanded === expanded) return;
  islandExpanded = expanded;
  liveWindow('island')?.setBounds(islandBounds(uiDisplay().workArea, expanded));
}

// 画面の追加・取り外し・大きさの変更（UI-06）。置く画面を選び直し、キャンバス・状態の層・入力バー・島をその画面へ置き直す。
function placeRoleWindows(): void {
  if (uiMode !== 'canvas') return;
  const display = uiDisplay();
  for (const role of ['canvas', 'input'] as const) {
    const window = liveWindow(role);
    if (window === null) continue;
    if (role === 'input') {
      window.setBounds(inputBarBounds(display.workArea, inputBarExpanded));
      continue;
    }
    const { x, y, width, height } = uiWindowSpec(
      role,
      process.platform,
      display,
      PRELOAD_PATH,
    ).options;
    if (x !== undefined && y !== undefined)
      window.setBounds({ x, y, width, height });
    if (role === 'canvas' && process.platform !== 'darwin') window.maximize();
  }
  liveWindow('status')?.setBounds(statusPanelBounds(display.workArea));
  liveWindow('island')?.setBounds(
    islandBounds(display.workArea, islandExpanded),
  );
  pushCanvasWorkArea();
}

// キャンバスの窓へ、作業領域の外の幅を送る（UI-06）。画面は配置のエンジンの空ける場所を計算し直す。窓の大きさが
// 変わらず作業領域だけが変わったとき（Dock の大きさ・表示）も、画面の作業領域の変化（display-metrics-changed）で送る。
function pushCanvasWorkArea(): void {
  if (uiMode !== 'canvas' || !contractRef) return;
  const canvas = liveWindow('canvas');
  if (canvas === null) return;
  const notification = canvasWorkAreaNotification(
    canvas.getBounds(),
    uiDisplay().workArea,
  );
  if (contractRef.notificationErrors(notification).length > 0) {
    log('canvas_work_area_invalid');
    return;
  }
  sendToRenderer(notification.channel, notification);
}

// 役割の窓を作る。3 つの窓と従来の窓は、同じ sandbox・contextIsolation・CSP（特権スキームの応答の見出し）・preload を使い、
// 役割の引数（--buddy-window-role）だけが違う。役割の正本は main の対応表（windows）。
function createWindow(
  role: UiWindowRole,
  display: DisplayGeometry = uiDisplay(),
): BrowserWindow {
  const spec = uiWindowSpec(role, process.platform, display, PRELOAD_PATH);
  const window = new BrowserWindow({
    ...spec.options,
    // Edge 表示は、読み込む前の地の色を配色に合わせる（ADR 0212）。
    ...(role === 'edge'
      ? { backgroundColor: edgeBackgroundFor(nativeTheme.shouldUseDarkColors) }
      : {}),
    webPreferences: {
      ...spec.options.webPreferences,
      // 停止のショートカットを登録できたか（画面の印だけに使う。受付には使わない）。
      additionalArguments: [
        ...spec.options.webPreferences.additionalArguments,
        `${STOP_SHORTCUT_ARG}${stopShortcut}`,
      ],
    },
  });
  const contentsId = window.webContents.id;
  windows.register(contentsId, role, window);
  // 従来の窓の、Windows の窓の操作のボタンの色を配色に合わせる（ADR 0204）。配色が変わったら当て直す。
  if (role === 'legacy' && process.platform === 'win32') {
    const applyOverlay = () => {
      if (!window.isDestroyed())
        window.setTitleBarOverlay(
          titleBarOverlayFor(nativeTheme.shouldUseDarkColors),
        );
    };
    applyOverlay();
    nativeTheme.on('updated', applyOverlay);
    window.once('closed', () => nativeTheme.off('updated', applyOverlay));
  }
  // 画面共有・スクリーンショットから守る（キャンバスと状態の層）。
  if (spec.contentProtection) window.setContentProtection(true);
  if (spec.allWorkspaces !== null)
    window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: spec.allWorkspaces.visibleOnFullScreen,
    });
  if (spec.alwaysOnTopLevel !== null)
    window.setAlwaysOnTop(true, spec.alwaysOnTopLevel);
  window.once('ready-to-show', () => {
    if (spec.maximize) window.maximize();
    // 状態の層の窓は隠したまま作る（パネルを出すときだけ表示する。ADR 0181 の段階 4）。
    if (!spec.showOnStart) return;
    if (spec.focusOnShow) window.show();
    else window.showInactive();
  });
  // ウィンドウを閉じてもトレイに残る。終了の操作の後だけ閉じる（02）。
  // Edge 表示は閉じたら本当に閉じる（画面の「閉じる」・トレイの「Edge の表示を閉じる」。ADR 0212）。
  window.on('close', (event) => {
    if (role !== 'edge' && lifecycle.onWindowCloseRequested() === 'hide') {
      event.preventDefault();
      window.hide();
    }
  });
  // 隠れた・最小化された（前面でなくなった）ら、表示している本人の確認（承認・失効・自宅の登録）を閉じて送らない。
  window.on('hide', () => link?.closeConfirm());
  window.on('minimize', () => link?.closeConfirm());
  // 閉じた窓は対応表から外す（閉じた後の要求は役割が分からず拒否される）。
  window.on('closed', () => {
    windows.unregister(contentsId);
    if (role === 'canvas') presence.reset();
    if (role === 'status') statusPanel.reset();
    if (role === 'island') islandExpanded = false;
    if (role === 'edge') refreshTrayMenu();
  });
  if (role === 'status') {
    // 状態の層のパネルは、外へのクリック・ほかのアプリへの移動（前面でなくなる）・窓を隠す操作でしまう（UI-04）。
    // 確認のダイアログ（パネルを親にしたシート・モーダル）へフォーカスが移った blur ではしまわない（status-panel.ts）。
    window.on('blur', () => statusPanel.hide('blur'));
    window.on('hide', () => statusPanel.hide('hidden'));
  }
  if (role === 'island') {
    // 画面が島を広げた・畳んだ（中身の高さが変わった）: 2 つの決まった大きさのどちらかにする（ADR 0181 の段階 4）。
    // 画面は高さの値を選ばせるだけで、位置と大きさは main が決める。
    window.webContents.on('preferred-size-changed', (_event, size) =>
      setIslandExpanded(islandExpandedFor(size.height)),
    );
  }
  if (role === 'input') {
    // 入力するときだけ広げる（UI-08）。下端は固定したまま上へ伸ばし、離れると縮める。
    window.on('focus', () => setInputBarExpanded(true));
    window.on('blur', () => setInputBarExpanded(false));
    window.on('hide', () => setInputBarExpanded(false, true));
  }
  if (role === 'canvas') {
    // 前に出したキャンバスは、Esc・ほかのアプリへの移動（前面でなくなる）で後ろへ戻る。
    window.on('blur', () => dismissCanvas('blur'));
    // 窓の大きさが変わった（Windows の最大化など）: 作業領域の外の幅を送り直す（UI-06）。
    window.on('resize', pushCanvasWorkArea);
    // 窓そのものが隠れた（hide・最小化）: 本文（物の中身）と参照を捨てる。取っている途中の答えも渡さない（UI-07）。後ろにあるが
    // 表示している間（デスクトップの層・ほかの窓の後ろ）は捨てない。表示し直したら、今の記述を取り直して送る。
    window.on('hide', () => link?.canvasHidden());
    window.on('minimize', () => link?.canvasHidden());
    window.on('show', () => link?.canvasShown());
    window.on('restore', () => link?.canvasShown());
    window.webContents.on('before-input-event', (event, input) => {
      if (presence.layer === 'front' && isDismissKey(input)) {
        event.preventDefault();
        dismissCanvas('escape');
      }
    });
  }
  // 画面が前面に来たとき、ロック状態が解除済みでなければ OS へ問い合わせ直す。
  window.on('focus', () => {
    if (controller && controller.state.lockState !== 'unlocked')
      queryLockState();
  });
  window.webContents.on('did-start-loading', () => {
    windows.setReady(contentsId, false);
  });
  window.webContents.on('did-finish-load', () => {
    windows.setReady(contentsId, true);
    if (!controller) return;
    // 読み込み前の電源・ロックの記録と現在の状態欄を、読み込んだ窓にだけ送る（記録の通知で、停止・再開の命令ではない）。
    const sendHere = (channel: string, payload: unknown) => {
      if (
        windows
          .notificationTargets(channel)
          .some((entry) => entry.webContentsId === contentsId) &&
        !window.isDestroyed()
      )
        window.webContents.send(channel, payload);
    };
    for (const record of controller.powerLog) sendHere(record.channel, record);
    sendHere('desktop.state_changed', {
      channel: 'desktop.state_changed',
      status: controller.statusBar,
    });
    // 読み込み直したキャンバスの窓へ、今の記述か、描かない理由（表示のリースを失った。ADR 0188）を送る（役割の表に通知が
    // ある窓だけ）。
    const canvas = link?.canvasNotification() ?? null;
    if (canvas !== null) sendHere('desktop.canvas_changed', canvas);
    // 読み込み直した画面は前回の接続の状態を持っていないので、同じ内容でも送る。
    connectionPublisher.reset();
    pushConnection();
  });
  void window.loadURL(APP_ENTRY_URL);
  return window;
}

function updateTray(): void {
  if (!tray || !controller) return;
  // 気づきの new の件数（ADR 0073・0196）。OS 通知の設定が入で、ロック解除済みで、一覧を読めているときだけ（それ以外は null）。
  const count = link?.candidateTray() ?? null;
  tray.setToolTip(
    candidateTrayTooltip(trayTooltip(controller.statusBar), count),
  );
  if (process.platform === 'darwin') tray.setTitle(candidateTrayTitle(count));
}

// 新しい気づきの OS 通知（ADR 0073・0196）。中枢が出すと決めた数で、ロック解除済みで、アプリのどの窓も前面でないときだけ、
// 音なしの定型文を出す（題・差出人・本文を含めない）。押したら窓を出す。OS が通知を使えなければ出さない。
// 出した通知を持っておく（持たないと回収されて、押しても click が届かないことがある）。閉じた・押した・出せなかったら外す。
// Windows は AppUserModelID（app.setAppUserModelId）を設定していない。組み立て・配布の形が決まっていないので、Windows で
// 通知が出るか・押したときの動きは実機で確かめる（ADR 0196 の実機の確かめの項目）。
const candidateAlertsShown = new Set<Notification>();

function showCandidateAlert(count: number): void {
  if (!controller || !Notification.isSupported()) return;
  if (
    !candidateAlertAllowed({
      count,
      lockState: controller.state.lockState,
      appFocused: BrowserWindow.getFocusedWindow() !== null,
    })
  )
    return;
  const notification = new Notification({
    title: CANDIDATE_ALERT_TITLE,
    body: candidateAlertBody(count),
    silent: true,
  });
  const release = () => {
    candidateAlertsShown.delete(notification);
  };
  candidateAlertsShown.add(notification);
  notification.on('click', () => {
    release();
    showWindow();
  });
  notification.on('close', release);
  notification.on('failed', release);
  notification.show();
}

function createTray(): Tray {
  const icon = nativeImage.createFromBuffer(
    Buffer.from(TRAY_ICON_1X, 'base64'),
  );
  icon.addRepresentation({
    scaleFactor: 2,
    buffer: Buffer.from(TRAY_ICON_2X, 'base64'),
  });
  const created = new Tray(icon);
  // Windows ではアイコンのクリックでウィンドウを出す（macOS はメニューを開く）。
  if (process.platform === 'win32') created.on('click', showWindow);
  return created;
}

// トレイのメニューを作り直す（Edge の画面の有無・Edge 表示の開閉・ウィジェットとの接続の開閉で変わる。ADR 0212）。
function refreshTrayMenu(): void {
  if (!tray) return;
  const run: Record<TrayAction, () => void> = {
    show_window: showWindow,
    // 全体の停止のショートカット（UI-04）と同じ処理。
    io_stop: () => controller?.stopFromMain(),
    client_quit: requestQuit,
  };
  const runEdge: Record<EdgeTrayAction, () => void> = {
    edge_open: openEdge,
    edge_close: closeEdge,
    widget_open: () => void openWidget('open'),
    widget_reissue: () => void openWidget('reissue'),
    widget_close: () => void closeWidget(),
  };
  // 停止の項目には、登録できた停止のショートカットを出す（登録できなければ ⚠ の印。global-shortcuts.ts）。
  const base = trayMenuEntries(TRAY_MENU, stopShortcut).map((item) => ({
    label: item.label,
    click: run[item.action],
    ...(item.accelerator === null
      ? {}
      : { accelerator: item.accelerator, registerAccelerator: false }),
  }));
  const edge = edgeTrayEntries({
    edgeFound: edgeDisplayChoice() !== null,
    edgeOpen: liveWindow('edge') !== null,
    widget: widgetState,
  }).map((item) => {
    const action = item.action;
    return {
      label: item.label,
      enabled: item.enabled,
      ...(action === null ? {} : { click: runEdge[action] }),
    };
  });
  // 終了の項目は最後に置いたまま、その前に Edge の項目を区切って入れる。
  const quit = base.at(-1);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...base.slice(0, -1),
      { type: 'separator' as const },
      ...edge,
      { type: 'separator' as const },
      ...(quit === undefined ? [] : [quit]),
    ]),
  );
}

// ---- Edge 表示（XENEON EDGE。ADR 0212） ---------------------------------------------------------------------

// 本人が前に Edge 表示を開いた画面（start で userData から読む）。
let edgeDisplayId: number | null = null;

function edgeDisplayChoice() {
  return findEdgeDisplay(
    screen.getAllDisplays().map((display) => ({
      id: display.id,
      bounds: display.bounds,
      scaleFactor: display.scaleFactor,
    })),
    screen.getPrimaryDisplay().id,
    edgeDisplayId,
  );
}

// 本人の操作（トレイの「Edge に表示」）で、Edge の画面いっぱいに Edge 表示を開く。開いた画面を覚える（次からはその画面を
// 先に選ぶ）。自動では開かない（U830）。
function openEdge(): void {
  if (!controller) return;
  const choice = edgeDisplayChoice();
  if (choice === null) {
    refreshTrayMenu();
    return;
  }
  const geometry = { bounds: choice.bounds, workArea: choice.bounds };
  const existing = liveWindow('edge');
  if (existing !== null) {
    existing.setBounds(choice.bounds);
    existing.showInactive();
  } else {
    const created = createWindow('edge', geometry);
    created.once('ready-to-show', () => created.showInactive());
  }
  if (edgeDisplayId !== choice.id) {
    edgeDisplayId = choice.id;
    try {
      saveEdgeDisplayId(
        join(app.getPath('userData'), EDGE_DISPLAY_FILE),
        choice.id,
      );
    } catch {
      log('edge_display_save_failed');
    }
  }
  refreshTrayMenu();
}

function closeEdge(): void {
  liveWindow('edge')?.close();
  refreshTrayMenu();
}

// 画面の追加・取り外し・大きさの変更: 開いている Edge 表示を Edge の画面に合わせ直す。Edge の画面がなくなったら閉じる
// （主の画面へ移さない）。
function placeEdgeWindow(): void {
  const window = liveWindow('edge');
  if (window !== null) {
    const choice = edgeDisplayChoice();
    if (choice === null) window.close();
    else window.setBounds(choice.bounds);
  }
  refreshTrayMenu();
}

// Buddy の窓を出す（Edge 表示の「Buddy の窓を開く」・ウィジェットの「Buddy を開く」）。3 つの窓の組み立てでは状態の層の
// パネルを出す。
function showMainFromEdge(): void {
  if (uiMode === 'canvas') {
    statusPanel.request(true);
    void link?.refreshBudget();
  } else showWindow();
}

// Edge 表示の窓の主フレームからの合図だけを受ける（契約の IPC ではない。ADR 0212、U833）。
function registerEdgeIpc(): void {
  ipcMain.on(EDGE_SHOW_MAIN_CHANNEL, (event) => {
    const edge = liveWindow('edge');
    const entry = windows.lookup(event.sender.id);
    const live =
      edge === null || edge.webContents.isDestroyed()
        ? null
        : {
            webContentsId: edge.webContents.id,
            mainFrame: edge.webContents.mainFrame,
          };
    if (
      entry?.role !== 'edge' ||
      !isTrustedSender(senderFactsOf(event.sender.id, event.senderFrame, live))
    ) {
      log('edge_show_main_untrusted_sender');
      return;
    }
    showMainFromEdge();
  });
}

// ---- iCUE のウィジェットとの接続（ADR 0212） ---------------------------------------------------------------------

let widgetSettings: EdgeWidgetSettings = {
  version: 1,
  enabled: false,
  token_sha256: null,
};
let widgetState: 'closed' | 'listening' | 'unavailable' = 'closed';
let widgetRefreshedAt = -Infinity;
const widgetGate = new WidgetGate({
  port: WIDGET_PORT,
  tokenHash: () =>
    widgetSettings.enabled ? widgetSettings.token_sha256 : null,
  summary: () => {
    if (!controller || !link)
      return edgeWidgetSummary({
        status: { visibility: 'hidden', lock_state: 'unknown' },
        connection: { visibility: 'hidden', lock_state: 'unknown' },
        candidates: null,
        household: null,
        now: new Date(),
      });
    // 気づきの一覧は、前に読んでから 5 分を過ぎていたら後ろで読み直す（今回の答えは今ある値で返す。U839）。
    const now = performance.now();
    if (now - widgetRefreshedAt >= EDGE_WIDGET_REFRESH_INTERVAL_MS) {
      widgetRefreshedAt = now;
      link.refreshEdgeCandidates();
    }
    const sources = link.edgeWidgetSources();
    return edgeWidgetSummary({
      status: controller.statusBar,
      connection: link.view(controller.state.lockState),
      candidates: sources?.candidates ?? null,
      household: sources?.household ?? null,
      now: new Date(),
    });
  },
  showWindow: () => {
    // ロック中・不明は窓を出さない（Buddy の窓も解除を確かめてから出す）。
    if (controller?.state.lockState === 'unlocked') showMainFromEdge();
  },
  now: () => performance.now(),
  log: (code) => log(code),
});
const widgetServer = new WidgetServer(widgetGate, (code) => log(code));

async function listenWidget(): Promise<void> {
  const opened = await widgetServer.open(WIDGET_PORT);
  widgetState = opened === 'listening' ? 'listening' : 'unavailable';
  refreshTrayMenu();
}

// 口を開く・トークンを作り直す（本人のトレイの操作だけ）。新しいトークンを作り、SHA-256 だけを保存して、トークンを OS の
// ダイアログで 1 回だけ見せる。作り直すと前のトークンは使えなくなる。
async function openWidget(kind: 'open' | 'reissue'): Promise<void> {
  if (kind === 'reissue') {
    const confirm = await dialog.showMessageBox({
      type: 'warning',
      title: 'iCUE のウィジェットのトークンを作り直す',
      message: 'トークンを作り直しますか？',
      detail:
        '作り直すと、今のトークンを貼ったウィジェットは読めなくなります。新しいトークンを iCUE のウィジェットの設定欄に貼り直してください。',
      buttons: ['やめる', '作り直す'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (confirm.response !== 1) return;
  }
  const issued = issueWidgetToken();
  const next: EdgeWidgetSettings = {
    version: 1,
    enabled: true,
    token_sha256: issued.sha256,
  };
  try {
    saveEdgeWidgetSettings(
      join(app.getPath('userData'), EDGE_WIDGET_FILE),
      next,
    );
  } catch {
    // 保存できなければ開かない（次の起動で口の開閉とトークンが食い違わないように）。
    log('edge_widget_settings_save_failed');
    await dialog.showMessageBox({
      type: 'error',
      title: 'iCUE のウィジェットとの接続',
      message: '設定を保存できなかったため、接続を開きませんでした。',
      // 次にすること（ADR 0024 の約束 7）。押した項目の名前で言う。
      detail: `もう一度、トレイの「${kind === 'open' ? 'iCUE のウィジェットとの接続を開く…' : 'iCUE のウィジェットのトークンを作り直す…'}」を押してください。続くときは、Buddy を終了して開き直してから押してください。`,
      buttons: ['閉じる'],
      noLink: true,
    });
    return;
  }
  widgetSettings = next;
  if (!widgetServer.listening) await listenWidget();
  if (widgetState === 'unavailable') {
    await dialog.showMessageBox({
      type: 'error',
      title: 'iCUE のウィジェットとの接続',
      message: `この PC の番号 ${WIDGET_PORT} を使えなかったため、接続を開けませんでした。`,
      detail:
        'ほかのアプリがこの番号を使っている可能性があります。そのアプリを閉じてから、トレイの「iCUE のウィジェットのトークンを作り直す…」を押してください。',
      buttons: ['閉じる'],
      noLink: true,
    });
    return;
  }
  const text = widgetTokenDialogText(issued.token, WIDGET_PORT);
  const shown = await dialog.showMessageBox({
    type: 'info',
    title: text.title,
    message: text.message,
    detail: text.detail,
    buttons: [...text.buttons],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (shown.response === 0) clipboard.writeText(issued.token);
}

async function closeWidget(): Promise<void> {
  widgetSettings = { version: 1, enabled: false, token_sha256: null };
  try {
    removeEdgeWidgetSettings(join(app.getPath('userData'), EDGE_WIDGET_FILE));
  } catch {
    log('edge_widget_settings_remove_failed');
  }
  await widgetServer.close();
  widgetState = 'closed';
  refreshTrayMenu();
}

// 中枢との接続の状態を状態欄と画面へ送る（ロック中は内容を隠した値）。状態欄の更新が状態欄の通知を出し、
// その処理からもう一度呼ばれても二重に送らない。前回と同じ内容は送らない（connection-publisher.ts）。
const connectionPublisher = new ConnectionPublisher({
  refreshHub: () => {
    if (controller && link) controller.setHub(link.hubStatus());
  },
  build: () => {
    if (!controller || !link || !contractRef) return null;
    const notification = {
      channel: 'desktop.connection_changed' as const,
      connection: link.view(controller.state.lockState),
    };
    const errors = contractRef.notificationErrors(notification);
    if (errors.length > 0) {
      log(`connection_notification_invalid:${errors.join(',')}`);
      return null;
    }
    return notification;
  },
  send: (notification) => sendToRenderer(notification.channel, notification),
});

function pushConnection(): void {
  connectionPublisher.publish();
}

function registerIpc(): void {
  for (const channel of DESKTOP_IPC_CHANNELS) {
    ipcMain.handle(channel, (event, raw: unknown) => {
      if (!controller || !link) throw new Error('desktop_not_ready');
      // 送信元の窓を対応表で引き、送信元の検査に役割の検査（DESKTOP_ROLE_CHANNELS）を足す。
      // 対応表にない・閉じた窓・役割に合わないチャネルは untrusted_sender で拒否される。
      const entry = windows.lookup(event.sender.id);
      const ui = entry?.window ?? null;
      const sender = windowSender({
        channel,
        role: entry?.role ?? null,
        facts: senderFacts(event, ui),
        focused: isWindowFocused(ui),
      });
      if (CONNECTION_CHANNELS.includes(channel))
        return link
          .handleIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 音声の状態・最小の「続ける」・同意の取り消し（B05-06）。同意の確認は main の OS の確認ダイアログで 1 回だけ。
      if (VOICE_CHANNELS.includes(channel) && voice)
        return voice.handleIpc(channel, raw, sender);
      // 中枢の画面の端末の申請の承認・端末の管理（B03-06）。中枢へ要求を送るので非同期。
      if (ADMIN_CHANNELS.includes(channel))
        return link
          .handleAdminIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 発言・承認・取消・照合（B04-05、ADR 0031）。承認は main の OS の確認ダイアログで 1 回だけ。
      if (OPERATION_CHANNELS.includes(channel))
        return link
          .handleOperationIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 気づきの一覧と状態の変更（B11-05、ADR 0132）。候補 ID・期待する状態は main が持ち、画面は参照だけ。
      if (CANDIDATE_CHANNELS.includes(channel))
        return link
          .handleCandidateIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 自動実行の一覧・取り消し・安全停止の解除（B13-05、ADR 0154）。操作 ID・版は main が持ち、画面は参照だけ。
      if (AUTO_ACTION_CHANNELS.includes(channel))
        return link
          .handleAutoActionIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 忘却の画面の一覧・計画・実行（UI-10、ADR 0183）。記憶 ID・計画 ID は main が持ち、画面は参照だけ。実行は main の
      // OS の確認ダイアログで 1 回だけ確かめる。
      if (MEMORY_CHANNELS.includes(channel))
        return link
          .handleMemoryIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 流れの表示先の移動「このPCに出す」（UI-05 の段階 5、ADR 0193）。本人の画面操作だけ。中枢へは画面操作として送る。
      if (DISPLAY_HANDOFF_CHANNELS.includes(channel))
        return link
          .handleDisplayHandoffIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 区切りの指示「話を区切る」（UI-05 の段階 2-ii、ADR 0205）。本人の画面操作だけ。中枢へは画面操作として送る。
      if (SEGMENT_CHANNELS.includes(channel))
        return link
          .handleSegmentIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 保存モードの切り替え（UI-05 の段階 6、ADR 0189）。本人の画面操作だけ。中枢へは画面操作として送る。
      if (STORAGE_MODE_CHANNELS.includes(channel))
        return link
          .handleStorageModeIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 家計簿の月ごとの合計・1 か月の記録・分類の変更・削除（ADR 0162）。記録の ID・内容版は main が持ち、画面は参照だけ。
      if (HOUSEHOLD_CHANNELS.includes(channel))
        return link
          .handleHouseholdIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // 連携の接続の一覧と取得範囲の変更（B08-02 P3・B09-05、ADR 0142）。接続 ID・許可版は main が持ち、画面は参照だけ。
      // 中枢の画面の端末でだけ受け付ける（core-link が確かめる）。
      if (CONNECTIONS_CHANNELS.includes(channel))
        return link
          .handleConnectionsIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      // キャンバスの物のユーザーの操作（UI-06）。キャンバスの窓だけ・前に出ている間だけ（core-link が確かめる）。
      if (CANVAS_CHANNELS.includes(channel))
        return link
          .handleCanvasIpc(channel, raw, sender, controller.state)
          .then((outcome) => outcome.response);
      const outcome = controller.handleIpc(channel, raw, sender);
      // キャンバスの窓は購読を始めてから状態を取る。その取得を、通知を受け取る準備ができた合図にして、今の記述を送り直す
      // （読み込み直しの通知を購読の前に取り逃しても、空のままにしない）。
      if (canvasResendAfter(entry?.role ?? null, channel))
        setImmediate(() => {
          link?.canvasSubscribed();
          pushCanvasWorkArea();
        });
      // 応答を返してからウィンドウを隠す・終了する。入出力の状態と中枢は変えない。
      if (outcome.effect === 'hide_window') setImmediate(hideWindows);
      // 状態の層のパネルを出す・しまう（島の「状態のパネルを出す」・パネルの「しまう」と Esc。UI-04・ADR 0181）。
      // 応答を返してから窓を表示する・隠す。
      if (outcome.effect === 'status_panel_open')
        setImmediate(() => {
          statusPanel.request(true);
          // パネルを開いたら、予算の確認の項目と予算保留を読み直す（B07-05）。
          void link?.refreshBudget();
        });
      if (outcome.effect === 'status_panel_close')
        setImmediate(() => statusPanel.request(false));
      // キャンバスを前に出す（入力バー。状態の層の役割の表にも残る）。応答を返してから出す。
      if (outcome.effect === 'summon_canvas') {
        const source: CanvasSummonSource =
          entry?.role === 'input' ? 'input' : 'status';
        setImmediate(() => summonCanvas(source));
      }
      if (outcome.effect === 'quit') setImmediate(requestQuit);
      return outcome.response;
    });
  }
}

function registerPowerMonitor(): void {
  const forward = (event: DesktopPowerEvent) => () => {
    controller?.recordOsEvent(event);
    // スリープからの復帰では解除済みに戻さず、OS へ問い合わせて確かめる（07 §2・§5）。
    // ネットワークも変わり得るので、自宅の指紋を報告し直して接続し直す。
    if (event === 'resume') {
      queryLockState();
      link?.networkMayHaveChanged('resume');
    }
  };
  powerMonitor.on('lock-screen', forward('lock_screen'));
  powerMonitor.on('unlock-screen', forward('unlock_screen'));
  powerMonitor.on('suspend', forward('suspend'));
  powerMonitor.on('resume', forward('resume'));
  powerMonitor.on('shutdown', forward('shutdown'));
}

function hardenWebContents(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault());
    const voiceContents = isVoiceContents(contents);
    const allowed = (url: string) =>
      voiceContents ? voiceNavigationAllowed(url) : navigationAllowed(url);
    contents.on('will-navigate', (event) => {
      if (!allowed(event.url)) event.preventDefault();
    });
    contents.on('will-redirect', (event) => {
      if (!allowed(event.url)) event.preventDefault();
    });
    // 新しいウィンドウはすべて拒否し、https のリンクだけを通常のブラウザーへ渡す。
    contents.setWindowOpenHandler(({ url }) => {
      // 音声レンダラーは外部のページも開かない（B05-06）。
      const target = voiceContents ? null : externalOpenTarget(url);
      if (target !== null)
        void shell
          .openExternal(target)
          .catch(() => log('open_external_failed'));
      return { action: 'deny' };
    });
  });
  // UI レンダラーはマイク・カメラ・通知などの権限を持たない（音声は B05 の音声レンダラー）。
  session.defaultSession.setPermissionRequestHandler((_c, _p, callback) =>
    callback(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
}

function registerAppProtocol(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const asset = resolveAppAsset(RENDERER_DIR, request.url);
    if (asset === null) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(asset.path), {
        status: 200,
        headers: {
          'content-type': asset.contentType,
          'content-security-policy': CONTENT_SECURITY_POLICY,
          'x-content-type-options': 'nosniff',
          'cache-control': 'no-store',
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

// safeStorage の呼び出しはここだけ（credential-store は注入された SecretProtector を使う）。
// Electron 45 で同期の safeStorage は非推奨（46 で削除）なので、後継の非同期 API だけを使う（ADR 0025 の追記）。
function secretProtector(): SecretProtector {
  return {
    platform: process.platform,
    isEncryptionAvailableAsync: () => safeStorage.isAsyncEncryptionAvailable(),
    selectedBackend: () =>
      process.platform === 'linux'
        ? safeStorage.getSelectedStorageBackend()
        : null,
    asyncKeyTag: async () => {
      if (process.platform !== 'linux') return null;
      // 秘密ではない固定の文字列で、実際に選ばれた鍵の種類（暗号文の先頭の tag）を確かめる。
      // v10 は固定鍵の Posix fallback なので protectionCheck が拒否する。
      const probe = await safeStorage.encryptStringAsync(
        'buddy-safe-storage-probe-v1',
      );
      return probe.subarray(0, 3).toString('ascii');
    },
    encryptStringAsync: (plain) => safeStorage.encryptStringAsync(plain),
    decryptStringAsync: async (cipher) => {
      const decrypted = await safeStorage.decryptStringAsync(cipher);
      return {
        text: decrypted.result,
        shouldReEncrypt: decrypted.shouldReEncrypt,
      };
    },
  };
}

function createLink(
  contract: ReturnType<typeof createDesktopContract>,
): DesktopCoreLink {
  const collector = createHomeFingerprintCollector({
    platform: process.platform,
    runner: createNodeCommandRunner(),
    networkInterfaces: () => networkInterfaces(),
  });
  return new DesktopCoreLink({
    contract,
    credentialPath: join(app.getPath('userData'), CREDENTIAL_FILE),
    protector: secretProtector(),
    clock: systemClock(),
    platform: devicePlatformOf(process.platform),
    // 指紋の値は main の中だけで使う（中枢への報告・登録の本文）。画面へは伏せた表示だけを渡す（B03-08）。
    collectHome: async () => {
      const observation = await collector.collect();
      return {
        gateway_mac: observation.gateway_mac,
        subnet: observation.subnet,
        ssid: observation.ssid,
        unavailable: observation.unavailable,
      };
    },
    networkSignature: () => networkSignatureOf(networkInterfaces()),
    // 自宅の登録の送る直前に、前面かを確かめ直す（受付の判定と同じ条件）。
    windowFocused,
    // 送る直前に、最新の停止状態と io_epoch を確かめる（確認の最中に停止したら送らない。B04-05）。
    ioState: () =>
      controller?.state ?? {
        lockState: 'unknown',
        stopScope: 'local',
        ioEpoch: '0',
      },
    // 「このPCに出す」が、隠れているキャンバスの窓を canvas_summon と同じ処理で前に出す（UI-05 の段階 5、ADR 0193）。
    summonCanvas: () => summonCanvas('status'),
    onChange: pushConnection,
    log,
    confirmAdmin: confirmAdminWithDialog,
    pickHouseholdExport: pickHouseholdExportWithDialog,
    saveHouseholdExport: saveHouseholdExportWithDialog,
    pickReceiptImage: pickReceiptImageWithDialog,
    receiptImageCodec: RECEIPT_IMAGE_CODEC,
    confirmReceiptSetting: confirmReceiptSettingWithDialog,
    // キャンバスのモード（開発用のフラグ）では、入力バーの発言を流れへ送り、キャンバスの記述をキャンバスの窓だけへ渡す
    // （役割の表 DESKTOP_ROLE_NOTIFICATIONS。状態の層・入力バーへは送らない）。
    canvasMode: uiMode === 'canvas',
    // 文字の発言の結果が会話の操作（照合表に当たった発言）のとき、画面のボタンと同じ処理を音声の制御で行う（B05-05）。
    onSessionControl: (action) => voice?.applyTurnControl(action),
    // キャンバスが前に出ているか（ユーザーの操作は前に出ている間だけ。UI-06）。
    canvasFront: () => presence.layer === 'front',
    onCanvas: (notification) =>
      sendToRenderer(notification.channel, notification),
    // 忘却台帳の複製（B06-07b-3、ADR 0182）。device-io-state.json と同じ userData 配下に置く。
    forgetLedgerReplicaPath: join(
      app.getPath('userData'),
      FORGET_LEDGER_REPLICA_FILE,
    ),
    // 気づきの OS 通知とトレイの new の件数（ADR 0196）。
    candidateAlerts: {
      show: showCandidateAlert,
      changed: updateTray,
    },
  });
}

// 家計簿の書き出しの取り込みで選ぶファイル（ADR 0164）。確認ダイアログと同じ窓を親にした OS のファイル選択で本人に
// 選ばせ、CSV を 1 つだけ読む。大きすぎるファイル（16 MB 超）は読まずに空を返す（画面には読めなかったと出る）。
// 親の窓がない・やめたときは null（何も取り込まない）。
const HOUSEHOLD_EXPORT_MAX_BYTES = 16 * 1024 * 1024;

async function pickHouseholdExportWithDialog(): Promise<Uint8Array | null> {
  const parent = confirmDialogParent(uiMode, statusPanel.open);
  const window = parent === null ? null : liveWindow(parent);
  if (window === null) return null;
  const picked = await dialog.showOpenDialog(window, {
    title: '取り込む家計簿の書き出し（CSV）を選ぶ',
    properties: ['openFile'],
    filters: [{ name: 'CSV', extensions: ['csv'] }],
  });
  const path = picked.filePaths[0];
  if (picked.canceled || path === undefined) return null;
  const info = await stat(path);
  if (!info.isFile() || info.size > HOUSEHOLD_EXPORT_MAX_BYTES)
    return new Uint8Array();
  return new Uint8Array(await readFile(path));
}

// レシートの写真（ADR 0177）。確認ダイアログと同じ窓を親にした OS のファイル選択で本人に 1 枚選ばせ、選んだファイルだけを
// メモリーへ読む（一時ファイルは作らない）。開いたファイルを fstat で確かめ、上限（20 MiB）+1 バイトまでだけ読む
// （receipt-image-file.ts）。上限を超えるファイルは 'too_large'、読めなければ 'unreadable'。親の窓がない・やめたときは
// null（何も送らない）。形式・縦横の検査と縮めは household-bridge.ts が行う。
async function pickReceiptImageWithDialog(): Promise<
  Uint8Array | null | 'too_large' | 'unreadable'
> {
  const parent = confirmDialogParent(uiMode, statusPanel.open);
  const window = parent === null ? null : liveWindow(parent);
  if (window === null) return null;
  const picked = await dialog.showOpenDialog(window, {
    title: '読み取るレシートの写真を 1\u00a0枚選ぶ',
    properties: ['openFile'],
    filters: [
      { name: '写真（JPEG・PNG）', extensions: ['jpg', 'jpeg', 'png'] },
    ],
  });
  const path = picked.filePaths[0];
  if (picked.canceled || path === undefined) return null;
  return readReceiptImageFile(path, RECEIPT_SOURCE_MAX_BYTES);
}

// レシートの写真を開いて縮める口（ADR 0177）。nativeImage で開き、長い辺を縮めて JPEG にし直す（撮影の位置などの付帯情報は
// 持ち越さない。送る前に household-bridge.ts が付帯情報の区切りの有無を確かめ直す）。開けなければ null。nativeImage が
// 持つ画素のメモリーは Chromium の側にあり、0 で埋められない（参照を手放して捨てる。ADR 0177 の追補）。
const RECEIPT_IMAGE_CODEC: ReceiptImageCodec = {
  open(bytes) {
    const image = nativeImage.createFromBuffer(
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    );
    if (image.isEmpty()) return null;
    const { width, height } = image.getSize();
    return {
      width,
      height,
      jpeg(longSide, quality) {
        const scale = Math.min(1, longSide / Math.max(width, height));
        const resized =
          scale < 1
            ? image.resize({
                width: Math.max(1, Math.round(width * scale)),
                height: Math.max(1, Math.round(height * scale)),
                quality: 'good',
              })
            : image;
        const encoded = resized.toJPEG(quality);
        return new Uint8Array(
          encoded.buffer,
          encoded.byteOffset,
          encoded.byteLength,
        );
      },
    };
  },
};

// レシートの写真を外部へ送る設定を入にする前の本人の確認（ADR 0177）。「やめる」を既定・取り消しにし、「送る設定にする」を
// 選んだときだけ true。親の窓がなければ確認できないので false（入にしない）。
async function confirmReceiptSettingWithDialog(): Promise<boolean> {
  const parent = confirmDialogParent(uiMode, statusPanel.open);
  const window = parent === null ? null : liveWindow(parent);
  if (window === null) return false;
  const result = await dialog.showMessageBox(window, {
    type: 'warning',
    title: 'レシートの写真を外部へ送る設定',
    message:
      'レシートの写真を、外部のモデルの画像の読み取りへ送る設定にしますか？',
    detail:
      '入にすると、家計簿の欄で「レシートの写真から読む」を押して選んだ写真 1\u00a0枚を、その都度、外部のモデルの提供元へ送ります。写真には店名・金額・品目などが写ります。読み取りには予算を使います。写真と読み取りの結果は Buddy に保存せず、読み取った値は記録にせず入力欄に入れるだけです。いつでも切にできます。',
    buttons: ['やめる', '送る設定にする'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return result.response === 1;
}

// 家計の記録の CSV の書き出し先（ADR 0172）。OS の保存先の選択で本人に選ばせ、選んだ場所へだけ書く（一時ファイルは作らない）。
// 親の窓がない・やめたときは 'cancelled'。書けなかったときは保存先がどうなったかを分けて返す。保存先が決まった後、書く直前にロック・切断していないかを確かめ直す。
async function saveHouseholdExportWithDialog(
  file: Parameters<HouseholdExportSaver>[0],
): ReturnType<HouseholdExportSaver> {
  const parent = confirmDialogParent(uiMode, statusPanel.open);
  const window = parent === null ? null : liveWindow(parent);
  if (window === null) return 'cancelled';
  const picked = await dialog.showSaveDialog(window, {
    title: '家計簿の記録を書き出す場所を選ぶ',
    defaultPath: file.name,
    filters: [{ name: 'CSV', extensions: ['csv'] }],
  });
  if (picked.canceled || picked.filePath === '') return 'cancelled';
  if (!file.stillValid()) return 'cancelled';
  return writeHouseholdExportFile(picked.filePath, file.text, {
    lstat: (path) => lstat(path),
    open: (path, flags, mode) => open(path, flags, mode),
    rm: (path, options) => rm(path, options),
  });
}

// 承認・拒否・失効の前の本人の確認（本人の判断 2026-10-22、ADR 0026）。親付きのモーダルな OS の確認ダイアログで、
// 「やめる」を既定・取り消しにする。ロック・切断で signal が閉じられたら閉じる。ウィンドウがなければ確認できないので送らない。
// 3 つの窓の組み立て（UI-04 で決めた。ADR 0032）では、パネルが出ている間だけ、状態の層の窓（パネル）を親にする
// （macOS はパネルに付くシート、Windows はパネルが持ち主のモーダル）。パネルが出ていなければ確認を出さず、送らない。
// 確認を出している間は、確認へフォーカスが移ってもパネルをしまわない。パネルをしまう・窓を隠す・ロック・停止で閉じる。
async function confirmAdminWithDialog(
  request: AdminConfirmRequest,
  signal: AbortSignal,
): Promise<boolean | typeof CONFIRM_NOT_SHOWN> {
  const parent = confirmDialogParent(uiMode, statusPanel.open);
  const window = parent === null ? null : liveWindow(parent);
  // 確認を出せない（親の窓・パネルがない）。「やめる」ではないので、画面操作からやり直させる。
  if (window === null) return CONFIRM_NOT_SHOWN;
  if (signal.aborted) return false;
  const text = adminConfirmText(request);
  const options: Electron.MessageBoxOptions = {
    type:
      request.action === 'approve' ||
      (request.action === 'register_home' && !request.replacing)
        ? 'question'
        : 'warning',
    title: text.title,
    message: text.message,
    detail: text.detail,
    buttons: [...text.buttons],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    signal,
  };
  if (uiMode === 'legacy') {
    const result = await dialog.showMessageBox(window, options);
    return !signal.aborted && result.response === 1;
  }
  // パネルを親にした確認の手順は status-panel.ts の runPanelConfirm（試験で守る）。main はダイアログを渡すだけ。
  return runPanelConfirm(statusPanel, signal, {
    showDialog: () => dialog.showMessageBox(window, options),
    windowFocused: () => isWindowFocused(liveWindow('status')),
    defer: (task) => setTimeout(task, 150),
  });
}

// ---- 音声レンダラー（B05-06、ADR 0050） -------------------------------------------------------------------

let voiceSessionPrepared = false;

// 音声レンダラーのセッションの webContents か（音声を使わない組み立てでは、音声のセッションを作らない）。
function isVoiceContents(contents: Electron.WebContents): boolean {
  return voiceEnabled && contents.session === voiceSession();
}

// 音声レンダラーの専用のセッション（保存しない）。音声レンダラーの画面のファイルだけを返し、ほかの要求・権限をすべて拒否する。
function voiceSession(): Electron.Session {
  const voiceSes = session.fromPartition(VOICE_PARTITION);
  if (voiceSessionPrepared) return voiceSes;
  voiceSessionPrepared = true;
  voiceSes.protocol.handle(VOICE_SCHEME, async (request) => {
    const asset = resolveVoiceAsset(VOICE_DIR, request.url);
    if (asset === null) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(asset.path), {
        status: 200,
        headers: {
          'content-type': asset.contentType,
          'content-security-policy': VOICE_CONTENT_SECURITY_POLICY,
          'x-content-type-options': 'nosniff',
          'cache-control': 'no-store',
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
  // 音声レンダラーの入口とビルド済みのファイルのほかは、どの通信も拒否する（http・https・ws・wss・file・data など）。
  voiceSes.webRequest.onBeforeRequest((details, callback) => {
    const allowed = voiceRequestAllowed(details.url);
    if (!allowed) log('voice_request_blocked');
    callback({ cancel: !allowed });
  });
  voiceSes.setPermissionRequestHandler((_contents, permission, callback) =>
    callback(voicePermissionAllowed(permission)),
  );
  voiceSes.setPermissionCheckHandler((_contents, permission) =>
    voicePermissionAllowed(permission),
  );
  voiceSes.setDevicePermissionHandler(() => false);
  voiceSes.on('will-download', (event) => event.preventDefault());
  return voiceSes;
}

function liveVoiceWindow(generation: number): BrowserWindow | null {
  const current = voiceWindow;
  if (current === null || current.generation !== generation) return null;
  return current.window.isDestroyed() ? null : current.window;
}

const voiceRenderer: VoiceRendererPort = {
  create(generation) {
    voiceSession();
    const window = new BrowserWindow(
      voiceWindowOptions(VOICE_PRELOAD_PATH, {
        packaged: app.isPackaged,
        fault: voiceFault,
      }) as unknown as Electron.BrowserWindowConstructorOptions,
    );
    voiceWindow = { generation, window };
    const contents = window.webContents;
    // クライアントの終了の途中で窓が閉じるのは異常ではない（端末の停止にしない）。
    const gone = (cause: string) => {
      if (!lifecycle.quitting) voice?.rendererGone(generation, cause);
    };
    contents.on('did-finish-load', () => voice?.rendererReady(generation));
    contents.on(
      'did-fail-load',
      (_event, _code, _description, _url, isMainFrame) => {
        if (isMainFrame) gone('load_failed');
      },
    );
    contents.on('render-process-gone', () => gone('process_gone'));
    // 無応答（ハング）は判別できないので、止める側へ倒す（強制終了とこの端末の停止）。
    contents.on('unresponsive', () => gone('unresponsive'));
    window.on('closed', () => {
      if (voiceWindow?.generation === generation) voiceWindow = null;
      gone('closed');
    });
    void window.loadURL(VOICE_ENTRY_URL);
  },
  send(generation, request) {
    const window = liveVoiceWindow(generation);
    if (window === null || window.webContents.isDestroyed()) return false;
    window.webContents.send(VOICE_COMMAND_CHANNEL, request);
    return true;
  },
  kill(generation) {
    const window = liveVoiceWindow(generation);
    if (voiceWindow?.generation === generation) voiceWindow = null;
    if (window === null) return;
    try {
      if (!window.webContents.isDestroyed())
        window.webContents.forcefullyCrashRenderer();
    } catch {
      log('voice_renderer_crash_failed');
    }
    window.destroy();
  },
};

// 音声レンダラーからの ACK。送信元が今の音声レンダラーの主フレームのときだけ渡す。
function registerVoiceIpc(): void {
  if (!voiceEnabled) return;
  const limiter = new VoiceAckLimiter();
  let dropping = false;
  ipcMain.on(VOICE_ACK_CHANNEL, (event, raw: unknown) => {
    // 大きすぎる・多すぎる ACK は受け取らない（停止の ACK なら期限で強制終了する側へ倒れる）。
    if (!voiceAckSizeOk(raw) || !limiter.accept(performance.now())) {
      if (!dropping) log('voice_ack_dropped_limit');
      dropping = true;
      return;
    }
    dropping = false;
    const current = voiceWindow;
    const window =
      current !== null && !current.window.isDestroyed() ? current.window : null;
    const contents =
      window !== null && !window.webContents.isDestroyed()
        ? window.webContents
        : null;
    const frame = event.senderFrame;
    const trusted = isVoiceSender({
      senderWebContentsId: event.sender.id,
      voiceWebContentsId: contents?.id ?? null,
      senderIsMainFrame:
        frame !== null &&
        contents !== null &&
        frame.parent === null &&
        frame.processId === contents.mainFrame.processId &&
        frame.routingId === contents.mainFrame.routingId,
      senderFrameUrl: frame?.url ?? null,
    });
    if (!trusted || current === null) {
      log('voice_ack_untrusted_sender');
      return;
    }
    voice?.receiveAck(current.generation, raw);
  });
}

// 外部への送信の同意の OS の確認ダイアログ（本人の判断 2026-10-23）。パネルが出ている間だけ、パネルを親にして 1 回だけ出す。
// ロック・停止・同意の取り消しで「続ける」を捨てたら、出ている確認も閉じる（signal）。
let voiceConsentAbort: AbortController | null = null;

async function confirmVoiceConsent(): Promise<boolean | 'not_shown'> {
  const parent = confirmDialogParent(uiMode, statusPanel.open);
  const window = parent === null ? null : liveWindow(parent);
  if (window === null) return 'not_shown';
  voiceConsentAbort?.abort();
  const abort = new AbortController();
  voiceConsentAbort = abort;
  const text = voiceConsentText();
  const options: Electron.MessageBoxOptions = {
    type: 'question',
    title: text.title,
    message: text.message,
    detail: text.detail,
    buttons: [...text.buttons],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    signal: abort.signal,
  };
  try {
    const result = await runPanelConfirm(statusPanel, abort.signal, {
      showDialog: () => dialog.showMessageBox(window, options),
      windowFocused: () => isWindowFocused(liveWindow('status')),
      defer: (task) => setTimeout(task, 150),
    });
    return result === CONFIRM_NOT_SHOWN ? 'not_shown' : result;
  } finally {
    if (voiceConsentAbort === abort) voiceConsentAbort = null;
  }
}

function createVoice(
  contract: ReturnType<typeof createDesktopContract>,
): VoiceController {
  const clock = systemClock();
  const consentPath = join(app.getPath('userData'), VOICE_CONSENT_FILE);
  const replyModePath = join(app.getPath('userData'), VOICE_REPLY_MODE_FILE);
  return new VoiceController({
    enabled: voiceEnabled,
    contract,
    renderer: voiceRenderer,
    core: voiceEnabled
      ? mockVoiceCorePort({
          newId: clock.newRequestId,
          delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          renewDelayMs: 20,
          openDelayMs: 200,
          log,
        })
      : unavailableVoiceCorePort(),
    clock: {
      mono: () => Math.floor(performance.now()),
      wall: () => Date.now(),
      setTimer: clock.setTimer,
      newId: clock.newRequestId,
    },
    consent: new VoiceConsentStore({
      load: () => loadVoiceConsentFile(consentPath),
      save: (record) => saveVoiceConsentFile(consentPath, record),
      remove: () => removeVoiceConsentFile(consentPath),
      now: () => new Date().toISOString(),
      log,
    }),
    // 端末ごとの返し方（声で返す・文字で返す。B05-05）。
    replyMode: new VoiceReplyModeStore({
      load: () => loadVoiceReplyModeFile(replyModePath),
      save: (mode) => saveVoiceReplyModeFile(replyModePath, mode),
      log,
    }),
    confirmConsent: confirmVoiceConsent,
    cancelConsent: () => {
      voiceConsentAbort?.abort();
      voiceConsentAbort = null;
    },
    stopDevice: () => controller?.stopFromMain(),
    onChange: () => {
      if (!voice || !controller) return;
      controller.setVoice({
        enabled: voiceEnabled,
        state: voice.statusVoice(),
      });
      const notification = {
        channel: 'desktop.voice_changed' as const,
        voice: voice.view(),
      };
      if (contract.notificationErrors(notification).length > 0) {
        log('voice_notification_invalid');
        return;
      }
      sendToRenderer(notification.channel, notification);
    },
    log,
  });
}

async function start(): Promise<void> {
  const contract = createDesktopContract(loadContractSchema());
  contractRef = contract;
  const storePath = join(app.getPath('userData'), DEVICE_IO_STATE_FILE);
  const loaded = loadDeviceIoRecord(storePath, new Date());
  const persist = (record: typeof loaded.record) =>
    saveDeviceIoRecord(storePath, record);
  if (loaded.kind === 'corrupt') {
    // 壊れた保存は停止中・大きい世代として扱い、その値ですぐに保存し直す（ADR 0015 の決定 2）。
    log('device_io_state_corrupt');
    try {
      persist(loaded.record);
    } catch {
      log('device_io_state_save_failed');
    }
  }
  controller = new DesktopDeviceController({
    contract,
    initial: loaded.record,
    now: () => new Date(),
    persist,
    onPersistError: () => log('device_io_state_save_failed'),
    onNotification: (notification) => {
      if (notification.channel !== 'desktop.state_changed') {
        sendToRenderer(notification.channel, notification);
        return;
      }
      // 止まった・ロックした・再開した: 最初に音声レンダラーへ suspend_io を送る・用意する（B05-06。PR #160 のレビュー P2-3:
      // ほかの処理の例外で停止が遅れない・届かないことがないよう、ほかより先に呼ぶ）。音声の制御が例外を投げても、記録だけ
      // して続ける（トレイの更新・ロックしたときにキャンバスを戻す処理を飛ばさない。Issue #162）。
      if (controller) notifyVoiceDeviceChanged(voice, controller.state, log);
      // 音声の状態で状態欄が更新されることがあるので、届いた通知ではなく今の状態欄を送る（古い状態欄を後から送らない）。
      sendToRenderer('desktop.state_changed', {
        channel: 'desktop.state_changed',
        status: controller?.statusBar ?? notification.status,
      });
      updateTray();
      // ロック状態は要求の Buddy-Lock-State と接続の表示の範囲に使う。
      if (link && controller) {
        // 停止した（トレイ・画面・電源の事象のどれでも）: 表示している承認・取消・再試行の確認を閉じて送らない。
        if (controller.state.stopScope !== 'none') link.closeConfirm();
        link.setLockState(controller.state.lockState);
        // 停止・io_epoch の変化では、キャンバスの記述と参照を捨てる（再開したら取り直す）。
        link.ioStateChanged();
        // ロック中・不明になったら、前に出したキャンバスを後ろへ戻す（中身を出したままにしない）。
        summoner.lockChanged(controller.state.lockState);
        pushConnection();
      }
    },
  });
  // キャンバスを置く画面の設定（UI-06）。端末に保存するのはこれだけ。形が違えば既定（主の画面）にする。
  const display = loadCanvasDisplaySettings(
    join(app.getPath('userData'), CANVAS_DISPLAY_FILE),
    (value) => contract.valid('DesktopCanvasDisplaySettings', value),
  );
  if (display.kind === 'invalid') log('canvas_display_settings_invalid');
  displaySettings = display.settings;
  screen.on('display-added', placeRoleWindows);
  screen.on('display-removed', placeRoleWindows);
  screen.on('display-metrics-changed', placeRoleWindows);
  // Edge 表示（ADR 0212）。覚えた画面を読み、画面が変わったら合わせ直す（自動では開かない）。
  edgeDisplayId = loadEdgeDisplayId(
    join(app.getPath('userData'), EDGE_DISPLAY_FILE),
  );
  screen.on('display-added', placeEdgeWindow);
  screen.on('display-removed', placeEdgeWindow);
  screen.on('display-metrics-changed', placeEdgeWindow);
  link = createLink(contract);
  voice = createVoice(contract);
  hardenWebContents();
  registerAppProtocol();
  registerIpc();
  registerEdgeIpc();
  registerVoiceIpc();
  registerPowerMonitor();
  // 起動直後のロック状態は unknown。OS へ問い合わせて確かめる。
  queryLockState();
  // 保存した認証情報の復号は非同期（後継の safeStorage）。読み終えてから窓とトレイを作る順は変えない。
  await link.start(controller.state.lockState);
  // 全体のショートカット（global-shortcuts.ts）。全体の停止（トレイの停止と同じ処理）はどの組み立てでも、状態の層の
  // パネル・キャンバスを呼ぶは 3 つの窓の組み立てのときだけ。ほかのアプリが使っていれば登録できず、ショートカットなしで
  // 続ける（トレイ・島・パネル・入力バーから同じ操作ができる）。停止を登録できなければ、トレイと画面に印を出すので、
  // 窓とトレイを作る前に登録する。
  const run: Record<GlobalShortcutId, () => void> = {
    stop: () => controller?.stopFromMain(),
    status_panel: () => {
      // パネルを出すときは、予算の確認の項目と予算保留も読み直す（B07-05）。
      if (statusPanel.toggle() === 'expand') void link?.refreshBudget();
    },
    canvas: () => summonCanvas('shortcut'),
  };
  stopShortcut = stopShortcutState(
    registerGlobalShortcuts(
      shortcutsForMode(uiMode),
      (accelerator, callback) => globalShortcut.register(accelerator, callback),
      run,
      log,
    ),
  );
  tray = createTray();
  refreshTrayMenu();
  updateTray();
  for (const role of rolesForMode(uiMode)) createWindow(role);
  // iCUE のウィジェットとの接続（ADR 0212）。本人が開いていたときだけ待ち受ける（既定は閉じている）。
  const widget = loadEdgeWidgetSettings(
    join(app.getPath('userData'), EDGE_WIDGET_FILE),
  );
  if (widget.kind === 'invalid') log('edge_widget_settings_invalid');
  widgetSettings = widget.settings;
  if (widgetSettings.enabled) await listenWidget();
  // 音声の状態の初めの値（ロック状態を確かめる前は隠した値）。
  voice.deviceChanged(controller.state);
}

if (!app.requestSingleInstanceLock()) {
  // 同じ userData の保存を二つのクライアントで書かない。
  app.quit();
} else {
  app.on('second-instance', showWindow);
  // OS の終了要求・メニューの終了もクライアントの終了として扱う（中枢は止めない）。
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('before-quit', () => {
    lifecycle.requestQuit();
    void widgetServer.close();
    link?.stop();
  });
  app.on('window-all-closed', () => {
    if (lifecycle.onAllWindowsClosed() === 'quit') app.quit();
  });
  app.on('activate', showWindow);
  app
    .whenReady()
    .then(start)
    .catch(() => {
      log('start_failed');
      app.exit(1);
    });
}
