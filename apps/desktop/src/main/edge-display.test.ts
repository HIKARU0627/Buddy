// Edge 表示（ADR 0212）の画面の見つけ方・覚えた画面の保存・トレイの項目・窓の役割の表と作り方。期待値は手で書き、
// 実装から生成しない。Electron は起動しない（模擬の画面の一覧）。
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  DESKTOP_IPC_CHANNELS,
  DESKTOP_NOTIFICATION_CHANNELS,
} from '@buddy/domain';
import {
  EDGE_SHOW_MAIN_CHANNEL,
  edgeDisplaySettingsFrom,
  edgeLikeness,
  edgeTrayEntries,
  findEdgeDisplay,
  loadEdgeDisplayId,
  physicalSizeOf,
  saveEdgeDisplayId,
  type EdgeDisplayLike,
} from './edge-display.js';
import {
  channelAllowedForWindow,
  notificationAllowedForWindow,
  uiWindowSpec,
  windowSender,
} from './window-roles.js';

const display = (
  id: number,
  width: number,
  height: number,
  scaleFactor = 1,
  x = 0,
  y = 0,
): EdgeDisplayLike => ({ id, bounds: { x, y, width, height }, scaleFactor });

const MAIN = display(1, 2560, 1440);
const EDGE = display(2, 2560, 720, 1, 0, 1440);

test('the physical size multiplies the DIP bounds by the scale factor', () => {
  assert.deepEqual(physicalSizeOf(display(5, 1707, 480, 1.5)), {
    width: 2561,
    height: 720,
  });
  assert.deepEqual(physicalSizeOf(display(5, 2048, 576, 1.25)), {
    width: 2560,
    height: 720,
  });
  // 拡大率が読めなければ 1 とみなす。
  assert.deepEqual(physicalSizeOf(display(5, 100, 50, Number.NaN)), {
    width: 100,
    height: 50,
  });
});

test('a 2560 x 720 panel is exact in either orientation, at any scale', () => {
  assert.equal(edgeLikeness(EDGE), 'exact');
  assert.equal(edgeLikeness(display(3, 720, 2560)), 'exact');
  assert.equal(edgeLikeness(display(3, 2048, 576, 1.25)), 'exact');
  assert.equal(edgeLikeness(display(3, 1280, 360, 2)), 'exact');
  // 150% の DIP（1707 × 480）は丸めで 2561 × 720 になるが、同じ画面とみなす。
  assert.equal(edgeLikeness(display(3, 1707, 480, 1.5)), 'exact');
  assert.equal(edgeLikeness(display(3, 2566, 720)), 'aspect');
  // 3 倍以上の横長は aspect、それ未満は Edge ではない。
  assert.equal(edgeLikeness(display(3, 1920, 480)), 'aspect');
  assert.equal(edgeLikeness(display(3, 1920, 640)), 'aspect');
  assert.equal(edgeLikeness(display(3, 1920, 641)), null);
  assert.equal(edgeLikeness(MAIN), null);
  assert.equal(edgeLikeness(display(3, 0, 0)), null);
});

test('the edge display is found beside the main display and keeps its bounds', () => {
  const found = findEdgeDisplay([MAIN, EDGE], 1, null);
  assert.deepEqual(found, {
    id: 2,
    bounds: { x: 0, y: 1440, width: 2560, height: 720 },
    match: 'exact',
    orientation: 'landscape',
  });
  const portrait = findEdgeDisplay([MAIN, display(4, 720, 2560)], 1, null);
  assert.equal(portrait?.orientation, 'portrait');
  assert.equal(portrait?.id, 4);
});

test('an exact panel is preferred over another very wide display', () => {
  const wide = display(7, 3840, 1080);
  assert.equal(findEdgeDisplay([MAIN, wide, EDGE], 1, null)?.id, 2);
  assert.equal(findEdgeDisplay([MAIN, wide], 1, null)?.match, 'aspect');
});

test('a very wide primary display is never covered by the edge view', () => {
  // 主の画面が 32:9 の超横長のモニターでも、そこには開かない（作業の画面を覆わない）。
  const ultra = display(1, 5120, 1440);
  assert.equal(findEdgeDisplay([ultra], 1, null), null);
  assert.equal(findEdgeDisplay([ultra, display(2, 1920, 1080)], 1, null), null);
  // 2560 × 720 そのものなら主の画面でも Edge（Edge だけをつないだ PC）。
  assert.equal(findEdgeDisplay([EDGE], 2, null)?.id, 2);
});

test('the remembered display comes first while it is still wide, and is dropped otherwise', () => {
  const wide = display(7, 3840, 1080);
  assert.deepEqual(
    findEdgeDisplay([MAIN, EDGE, wide], 1, 7)?.match,
    'remembered',
  );
  assert.equal(findEdgeDisplay([MAIN, EDGE, wide], 1, 7)?.id, 7);
  // 覚えた画面が外された・横長でなくなった: 見つけ直す。
  assert.equal(findEdgeDisplay([MAIN, EDGE], 1, 7)?.match, 'exact');
  assert.equal(findEdgeDisplay([MAIN, EDGE], 1, 1)?.id, 2);
  assert.equal(findEdgeDisplay([MAIN], 1, 9), null);
  assert.equal(findEdgeDisplay([], 1, null), null);
});

test('the remembered display id is saved as two fields only and read back', () => {
  const dir = mkdtempSync(join(tmpdir(), 'buddy-edge-display-'));
  const path = join(dir, 'edge-display.json');
  assert.equal(loadEdgeDisplayId(path), null);
  saveEdgeDisplayId(path, 2779098405);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), {
    version: 1,
    display_id: 2779098405,
  });
  assert.equal(loadEdgeDisplayId(path), 2779098405);
  for (const bad of [
    '{"version":1,"display_id":-1}',
    '{"version":2,"display_id":3}',
    '{"version":1,"display_id":"3"}',
    '{"version":1,"display_id":3,"title":"x"}',
    '{"version":1}',
    '[1]',
    'not json',
    `{"version":1,"display_id":3,"pad":"${'x'.repeat(300)}"}`,
  ]) {
    writeFileSync(path, bad);
    assert.equal(loadEdgeDisplayId(path), null, bad);
  }
  assert.throws(() => saveEdgeDisplayId(path, 1.5), /edge_display_id_invalid/u);
  assert.equal(
    edgeDisplaySettingsFrom({ version: 1, display_id: 0 })?.display_id,
    0,
  );
});

test('the tray entries open or close the edge view and the widget port', () => {
  assert.deepEqual(
    edgeTrayEntries({ edgeFound: false, edgeOpen: false, widget: 'closed' }),
    [
      {
        action: null,
        label: 'Edge に表示（横長の画面が見つかりません）',
        enabled: false,
      },
      {
        action: 'widget_open',
        label: 'iCUE のウィジェットとの接続を開く…',
        enabled: true,
      },
    ],
  );
  assert.deepEqual(
    edgeTrayEntries({
      edgeFound: true,
      edgeOpen: false,
      widget: 'listening',
    }).map((entry) => entry.action),
    ['edge_open', 'widget_reissue', 'widget_close'],
  );
  assert.deepEqual(
    edgeTrayEntries({
      edgeFound: true,
      edgeOpen: true,
      widget: 'unavailable',
    }).map((entry) => [entry.action, entry.enabled]),
    [
      ['edge_close', true],
      [null, false],
      ['widget_reissue', true],
      ['widget_close', true],
    ],
  );
});

// Edge 表示の窓が使えるチャネル（手で書いた表）。承認・取消・再開・忘却・家計の変更などは使えない。
const EDGE_CHANNELS = [
  'desktop.get_state',
  'desktop.io_stop',
  'desktop.get_connection',
  'desktop.candidates_list',
  'desktop.candidate_state',
  'desktop.household_view',
  'desktop.storage_mode_change',
];

test('the edge window admits only its own channels and notifications', () => {
  for (const channel of DESKTOP_IPC_CHANNELS)
    assert.equal(
      channelAllowedForWindow('edge', channel),
      EDGE_CHANNELS.includes(channel),
      channel,
    );
  for (const refused of [
    'desktop.operation_approve',
    'desktop.io_resume',
    'desktop.forget_execute',
    'desktop.household_delete',
    'desktop.voice_continue',
    'desktop.client_quit',
    'desktop.candidate_evidence',
    'desktop.turn_submit',
  ])
    assert.equal(channelAllowedForWindow('edge', refused), false, refused);
  for (const channel of DESKTOP_NOTIFICATION_CHANNELS)
    assert.equal(
      notificationAllowedForWindow('edge', channel),
      channel === 'desktop.state_changed' ||
        channel === 'desktop.connection_changed',
      channel,
    );
  // 送信元の検査に役割の検査を足す（役割に合わないチャネルは信頼しない送信元）。
  const facts = {
    senderWebContentsId: 9,
    uiWebContentsId: 9,
    senderIsMainFrame: true,
    senderFrameUrl: 'buddy://app/index.html',
  };
  assert.equal(
    windowSender({
      channel: 'desktop.candidate_state',
      role: 'edge',
      facts,
      focused: true,
    }).trustedSender,
    true,
  );
  assert.equal(
    windowSender({
      channel: 'desktop.operation_approve',
      role: 'edge',
      facts,
      focused: true,
    }).trustedSender,
    false,
  );
});

test('the edge window covers the whole edge display without a frame', () => {
  const bounds = { x: 0, y: 1440, width: 2560, height: 720 };
  const spec = uiWindowSpec(
    'edge',
    'win32',
    { bounds, workArea: bounds },
    '/preload.cjs',
  );
  assert.equal(spec.role, 'edge');
  assert.equal(spec.options.x, 0);
  assert.equal(spec.options.y, 1440);
  assert.equal(spec.options.width, 2560);
  assert.equal(spec.options.height, 720);
  assert.equal(spec.options.frame, false);
  assert.equal(spec.options.resizable, false);
  assert.equal(spec.options.movable, false);
  assert.equal(spec.options.skipTaskbar, true);
  assert.equal(spec.options.alwaysOnTop, undefined);
  assert.equal(spec.options.webPreferences.sandbox, true);
  assert.equal(spec.options.webPreferences.contextIsolation, true);
  assert.equal(spec.options.webPreferences.nodeIntegration, false);
  assert.deepEqual(spec.options.webPreferences.additionalArguments, [
    '--buddy-window-role=edge',
  ]);
  // 自動では開かない・前面を奪わない・最前面にしない。
  assert.equal(spec.showOnStart, false);
  assert.equal(spec.focusOnShow, false);
  assert.equal(spec.alwaysOnTopLevel, null);
  assert.equal(spec.maximize, false);
});

test('the preload uses the same show-main signal as main', () => {
  const preload = readFileSync(
    new URL('../preload/preload.cjs', import.meta.url),
    'utf8',
  );
  assert.equal(EDGE_SHOW_MAIN_CHANNEL, 'buddy-edge:show-main');
  assert.match(preload, /'buddy-edge:show-main'/u);
});
