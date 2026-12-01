// iCUE のウィジェット（XENEON EDGE の iCUE の画面。ADR 0212）へ要約を渡す口の設定。
// - 既定は閉じている。本人がトレイの「iCUE のウィジェットとの接続を開く…」を押したときだけ開き、ウィジェット用のトークンを作って
//   OS の確認ダイアログで 1 回だけ見せる（iCUE のウィジェットの設定欄に貼る）。
// - 保存するのは「開いているか」とトークンの SHA-256 だけ（userData の edge-widget.json）。トークンそのものは保存しない・
//   ログに出さない。見せた後は main も持たない（作り直すと前のトークンは使えなくなる）。
// - 記録が読めない・形が違うときは閉じている扱いにする（開く側へ倒さない）。
// Electron に依存しない（node:test で試験する）。
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { writeJsonAtomically } from './edge-display.js';

export const EDGE_WIDGET_FILE = 'edge-widget.json';

// トークンの長さ（乱数のバイト数）。base64url で 43 文字。
export const WIDGET_TOKEN_BYTES = 32;

const HASH = /^[0-9a-f]{64}$/u;
const MAX_FILE_BYTES = 512;

export interface EdgeWidgetSettings {
  readonly version: 1;
  readonly enabled: boolean;
  // ウィジェット用のトークンの SHA-256（16 進の小文字 64 文字）。閉じているときは null。
  readonly token_sha256: string | null;
}

export const CLOSED_WIDGET_SETTINGS: EdgeWidgetSettings = {
  version: 1,
  enabled: false,
  token_sha256: null,
};

// 保存した記録の形。開いているのにトークンの記録がない・閉じているのにトークンの記録がある・余分な項目は null。
export function edgeWidgetSettingsFrom(
  raw: unknown,
): EdgeWidgetSettings | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return null;
  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.join(',') !== 'enabled,token_sha256,version') return null;
  const enabled = record['enabled'];
  const hash = record['token_sha256'];
  if (record['version'] !== 1 || typeof enabled !== 'boolean') return null;
  if (enabled) {
    if (typeof hash !== 'string' || !HASH.test(hash)) return null;
    return { version: 1, enabled: true, token_sha256: hash };
  }
  return hash === null ? CLOSED_WIDGET_SETTINGS : null;
}

export function loadEdgeWidgetSettings(path: string): {
  readonly kind: 'missing' | 'loaded' | 'invalid';
  readonly settings: EdgeWidgetSettings;
} {
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch (error) {
    const missing =
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: unknown }).code === 'ENOENT';
    return {
      kind: missing ? 'missing' : 'invalid',
      settings: CLOSED_WIDGET_SETTINGS,
    };
  }
  if (bytes.length > MAX_FILE_BYTES)
    return { kind: 'invalid', settings: CLOSED_WIDGET_SETTINGS };
  try {
    const parsed = edgeWidgetSettingsFrom(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
    );
    return parsed === null
      ? { kind: 'invalid', settings: CLOSED_WIDGET_SETTINGS }
      : { kind: 'loaded', settings: parsed };
  } catch {
    return { kind: 'invalid', settings: CLOSED_WIDGET_SETTINGS };
  }
}

export function saveEdgeWidgetSettings(
  path: string,
  settings: EdgeWidgetSettings,
): void {
  const picked = edgeWidgetSettingsFrom({
    version: settings.version,
    enabled: settings.enabled,
    token_sha256: settings.token_sha256,
  });
  if (picked === null) throw new Error('edge_widget_settings_invalid');
  writeJsonAtomically(path, picked);
}

// 閉じたら記録を消す（トークンの SHA-256 も残さない）。
export function removeEdgeWidgetSettings(path: string): void {
  rmSync(path, { force: true });
}

export function widgetTokenHash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

// 新しいトークンを作る。見せるためのトークンと、保存する SHA-256 を返す。random は試験で差し替える。
export function issueWidgetToken(
  random: (size: number) => Uint8Array = (size) => randomBytes(size),
): { readonly token: string; readonly sha256: string } {
  const bytes = random(WIDGET_TOKEN_BYTES);
  if (bytes.length !== WIDGET_TOKEN_BYTES)
    throw new Error('widget_token_random');
  const token = Buffer.from(bytes).toString('base64url');
  return { token, sha256: widgetTokenHash(token) };
}

// 見せられたトークンが保存した SHA-256 と合うか。比べるのは SHA-256 どうしで、時間の差が出ない比べ方にする。
// トークンの形（base64url の 43 文字）に合わないものは比べずに false。
export function widgetTokenMatches(
  presented: string,
  sha256: string | null,
): boolean {
  if (sha256 === null || !HASH.test(sha256)) return false;
  if (!/^[A-Za-z0-9_-]{43}$/u.test(presented)) return false;
  return timingSafeEqual(
    Buffer.from(widgetTokenHash(presented), 'hex'),
    Buffer.from(sha256, 'hex'),
  );
}

// トークンを見せる OS の確認ダイアログの文（main.ts が dialog.showMessageBox に渡す）。トークンは detail にだけ入れる。
export function widgetTokenDialogText(
  token: string,
  port: number,
): {
  readonly title: string;
  readonly message: string;
  readonly detail: string;
  readonly buttons: readonly [string, string];
} {
  return {
    title: 'iCUE のウィジェットのトークン',
    message:
      'iCUE のウィジェットの設定欄「Buddy のトークン」に、次のトークンを貼ってください。',
    detail: [
      token,
      '',
      `このトークンは今だけ表示します（Buddy は保存しません）。なくしたら、トレイの「iCUE のウィジェットのトークンを作り直す…」で作り直してください（前のトークンは使えなくなります）。ウィジェットは同じ PC の 127.0.0.1:${port} からだけ読み、渡すのは件数・金額の合計・状態だけです（題・本文・差出人は渡しません）。`,
    ].join('\n'),
    buttons: ['トークンをコピーして閉じる', '閉じる'],
  };
}
