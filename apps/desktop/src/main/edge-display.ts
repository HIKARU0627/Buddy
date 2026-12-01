// XENEON EDGE（14.5 型・2560 × 720 の横長のタッチ画面）に出す「Edge 表示」の窓（ADR 0212）。
// - Edge を 2 枚目の画面として使う人向けに、その画面いっぱいに枠のない窓を開き、タッチで操作するダッシュボードを描く。
// - 画面の見つけ方: 前に本人が開いた画面（覚えた画面の ID）→ 物理の画素が 2560 × 720（縦置きは 720 × 2560）の画面
//   → 長い辺が短い辺の 3 倍以上の、主の画面ではない画面、の順。どれもなければ開かない（主の画面に開かない）。
// - 自動では開かない（U830 の暫定）。本人がトレイの「Edge に表示」を押したときだけ開き、そのときの画面の ID を覚える
//   （userData の edge-display.json。画面の ID のほかは書かない）。
// - 窓の役割は edge。使えるチャネルは window-roles.ts の EDGE_ROLE_CHANNELS（読み取りと、気づきの状態の変更・保存モードの
//   切り替え・この端末の停止だけ。承認・取消・再開・忘却・家計の記録の変更は渡さない）。
// Electron に依存しない（node:test で試験する）。
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import type { Rect } from './window-roles.js';

export const EDGE_DISPLAY_FILE = 'edge-display.json';

// XENEON EDGE の画面の物理の画素（横置き）。縦置きは縦横を入れ替えた 720 × 2560。
export const EDGE_PANEL = { long: 2560, short: 720 } as const;
// 「Edge に似た横長の画面」とみなす縦横比（長い辺 ÷ 短い辺）の下限。
export const EDGE_MIN_ASPECT = 3;

// OS の画面（Electron の Display の一部と同じ形）。bounds は DIP（OS の拡大率で割った値）。
export interface EdgeDisplayLike {
  readonly id: number;
  readonly bounds: Rect;
  readonly scaleFactor: number;
}

export type EdgeDisplayMatch = 'remembered' | 'exact' | 'aspect';
export type EdgeOrientation = 'landscape' | 'portrait';

export interface EdgeDisplayChoice {
  readonly id: number;
  readonly bounds: Rect;
  readonly match: EdgeDisplayMatch;
  readonly orientation: EdgeOrientation;
}

// 画面の物理の画素（DIP × 拡大率を丸めた値）。拡大率が読めなければ 1 とみなす。
export function physicalSizeOf(display: EdgeDisplayLike): {
  readonly width: number;
  readonly height: number;
} {
  const scale =
    Number.isFinite(display.scaleFactor) && display.scaleFactor > 0
      ? display.scaleFactor
      : 1;
  return {
    width: Math.round(display.bounds.width * scale),
    height: Math.round(display.bounds.height * scale),
  };
}

export function orientationOf(display: EdgeDisplayLike): EdgeOrientation {
  return display.bounds.height > display.bounds.width
    ? 'portrait'
    : 'landscape';
}

// その画面が Edge か（exact: 2560 × 720 そのもの、aspect: 3 倍以上の横長・縦長）。どちらでもなければ null。
export function edgeLikeness(
  display: EdgeDisplayLike,
): 'exact' | 'aspect' | null {
  const { width, height } = physicalSizeOf(display);
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  if (short <= 0) return null;
  // DIP の丸め（2560 ÷ 1.5 = 1706.67 → 1707）で 1〜2 画素ずれるので、2 画素までの差は同じとみなす。
  if (
    Math.abs(long - EDGE_PANEL.long) <= 2 &&
    Math.abs(short - EDGE_PANEL.short) <= 2
  )
    return 'exact';
  return long / short >= EDGE_MIN_ASPECT ? 'aspect' : null;
}

// Edge 表示を開く画面を選ぶ。覚えた画面が今もあって横長なら、それを使う（本人が選んだ画面）。次に 2560 × 720 の画面
// （主の画面でもよい）。最後に、主の画面ではない 3 倍以上の横長の画面（主の画面が超横長のモニターのときに、
// 作業の画面を覆わない）。同じ段に複数あれば、一覧の順の最初。
export function findEdgeDisplay(
  displays: readonly EdgeDisplayLike[],
  primaryId: number,
  rememberedId: number | null,
): EdgeDisplayChoice | null {
  const choice = (
    display: EdgeDisplayLike,
    match: EdgeDisplayMatch,
  ): EdgeDisplayChoice => ({
    id: display.id,
    bounds: { ...display.bounds },
    match,
    orientation: orientationOf(display),
  });
  if (rememberedId !== null) {
    const remembered = displays.find((display) => display.id === rememberedId);
    if (remembered !== undefined && edgeLikeness(remembered) !== null)
      return choice(remembered, 'remembered');
  }
  const exact = displays.find((display) => edgeLikeness(display) === 'exact');
  if (exact !== undefined) return choice(exact, 'exact');
  const wide = displays.find(
    (display) => display.id !== primaryId && edgeLikeness(display) === 'aspect',
  );
  return wide === undefined ? null : choice(wide, 'aspect');
}

// --- 覚えた画面（edge-display.json） ---

// 書く形は {"version":1,"display_id":<整数>} だけ。
export interface EdgeDisplaySettings {
  readonly version: 1;
  readonly display_id: number;
}

const MAX_FILE_BYTES = 256;

export function edgeDisplaySettingsFrom(
  raw: unknown,
): EdgeDisplaySettings | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return null;
  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length !== 2 || keys[0] !== 'display_id' || keys[1] !== 'version')
    return null;
  const id = record['display_id'];
  if (record['version'] !== 1 || typeof id !== 'number') return null;
  if (!Number.isSafeInteger(id) || id < 0) return null;
  return { version: 1, display_id: id };
}

// 覚えた画面の ID。記録がない・読めない・形が違うときは null（覚えていない）。
export function loadEdgeDisplayId(path: string): number | null {
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    return null;
  }
  if (bytes.length > MAX_FILE_BYTES) return null;
  try {
    const parsed = edgeDisplaySettingsFrom(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
    );
    return parsed === null ? null : parsed.display_id;
  } catch {
    return null;
  }
}

// 本人が Edge 表示を開いた画面を覚える。一時ファイル → fsync → rename（canvas-display.ts と同じ）。
export function saveEdgeDisplayId(path: string, displayId: number): void {
  const settings = edgeDisplaySettingsFrom({
    version: 1,
    display_id: displayId,
  });
  if (settings === null) throw new Error('edge_display_id_invalid');
  writeJsonAtomically(path, settings);
}

// 小さな設定の JSON を原子的に書く（Edge 表示・ウィジェットの設定で共用）。
export function writeJsonAtomically(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    const fd = openSync(temporary, 'wx', 0o600);
    try {
      writeFileSync(fd, `${JSON.stringify(value)}\n`, 'utf8');
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

// --- トレイの項目 ---

export type EdgeTrayAction =
  | 'edge_open'
  | 'edge_close'
  | 'widget_open'
  | 'widget_reissue'
  | 'widget_close';

export interface EdgeTrayEntry {
  readonly action: EdgeTrayAction | null;
  readonly label: string;
  readonly enabled: boolean;
}

// トレイに足す項目（ADR 0212）。Edge 表示を開く・閉じると、iCUE のウィジェットとの接続を開く・トークンを作り直す・閉じる。
// 横長の画面が見つからないときは、押せない項目で理由を出す（主の画面には開かない）。ウィジェットとの接続が使えない（待ち受け
// られなかった）ときも、押せない項目で出す。
export function edgeTrayEntries(input: {
  readonly edgeFound: boolean;
  readonly edgeOpen: boolean;
  readonly widget: 'closed' | 'listening' | 'unavailable';
}): readonly EdgeTrayEntry[] {
  const edge: EdgeTrayEntry = input.edgeOpen
    ? { action: 'edge_close', label: 'Edge の表示を閉じる', enabled: true }
    : input.edgeFound
      ? { action: 'edge_open', label: 'Edge に表示', enabled: true }
      : {
          action: null,
          label: 'Edge に表示（横長の画面が見つかりません）',
          enabled: false,
        };
  const widget: readonly EdgeTrayEntry[] =
    input.widget === 'closed'
      ? [
          {
            action: 'widget_open',
            label: 'iCUE のウィジェットとの接続を開く…',
            enabled: true,
          },
        ]
      : [
          ...(input.widget === 'unavailable'
            ? [
                {
                  action: null,
                  label: '⚠ iCUE のウィジェットとの接続を開けませんでした',
                  enabled: false,
                },
              ]
            : []),
          {
            action: 'widget_reissue',
            label: 'iCUE のウィジェットのトークンを作り直す…',
            enabled: true,
          },
          {
            action: 'widget_close',
            label: 'iCUE のウィジェットとの接続を閉じる',
            enabled: true,
          },
        ];
  return [edge, ...widget];
}

// Edge 表示から Buddy の窓を出す合図（ADR 0212、U833）。契約の IPC ではない、デスクトップの中の合図（本文を持たない）。
// preload.cts の EDGE_SHOW_MAIN_CHANNEL と同じ値（一致は edge-display.test で確かめる）。
export const EDGE_SHOW_MAIN_CHANNEL = 'buddy-edge:show-main';

// iCUE のウィジェットが読むときに、気づきの一覧を読み直す間隔の下限（U839）。
export const EDGE_WIDGET_REFRESH_INTERVAL_MS = 5 * 60_000;
