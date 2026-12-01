// ナビゲーションとフッターの記号（ADR 0204）。16px・線の太さ 1.5・色は文字の色（currentColor）。飾りなので読み上げない
// （名前は隣の文言か、ボタンの aria-label が持つ）。
import type { ReactNode } from 'react';

function Icon({ children }: { readonly children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4 shrink-0"
    >
      {children}
    </svg>
  );
}

// 会話（吹き出し）。
export function TalkIcon() {
  return (
    <Icon>
      <path d="M2.5 4.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2H7.2L4.5 13.5V11a2 2 0 0 1-2-2z" />
    </Icon>
  );
}

// 気づき（電球）。
export function InsightIcon() {
  return (
    <Icon>
      <path d="M8 1.75a4.25 4.25 0 0 0-2.4 7.76c.4.3.65.75.65 1.24h3.5c0-.49.25-.94.65-1.24A4.25 4.25 0 0 0 8 1.75z" />
      <path d="M6.5 13.25h3" />
    </Icon>
  );
}

// 自動実行（稲妻）。
export function AutoIcon() {
  return (
    <Icon>
      <path d="M8.75 1.75 3.5 9h4l-.75 5.25L12.5 7h-4z" />
    </Icon>
  );
}

// 家計簿（帳面）。
export function LedgerIcon() {
  return (
    <Icon>
      <rect x="3" y="1.75" width="10" height="12.5" rx="1.75" />
      <path d="M5.75 5h4.5M5.75 8h4.5M5.75 11h2.5" />
    </Icon>
  );
}

// 記憶（しおり）。
export function MemoryIcon() {
  return (
    <Icon>
      <path d="M4 2.25h8a.75.75 0 0 1 .75.75v10.75L8 10.75l-4.75 3V3A.75.75 0 0 1 4 2.25z" />
    </Icon>
  );
}

// 端末と接続（画面）。
export function DeviceIcon() {
  return (
    <Icon>
      <rect x="1.75" y="2.5" width="12.5" height="8.5" rx="1.5" />
      <path d="M5.75 13.75h4.5M8 11v2.75" />
    </Icon>
  );
}

// ウィンドウを閉じる（下向きにしまう）。
export function HideIcon() {
  return (
    <Icon>
      <rect x="1.75" y="2.5" width="12.5" height="11" rx="1.75" />
      <path d="M5.5 10.5h5" />
    </Icon>
  );
}

// Buddy を終了（電源）。
export function QuitIcon() {
  return (
    <Icon>
      <path d="M8 1.75v5.5" />
      <path d="M4.6 4.1a5.25 5.25 0 1 0 6.8 0" />
    </Icon>
  );
}

// 設定（つまみの並ぶ線。ADR 0213）。
export function SettingsIcon() {
  return (
    <Icon>
      <path d="M2.5 4.5h5.25M11.25 4.5h2.25M2.5 11.5h2.25M8.25 11.5h5.25" />
      <circle cx="9.5" cy="4.5" r="1.75" />
      <circle cx="6.5" cy="11.5" r="1.75" />
    </Icon>
  );
}

// 読み直す（回る矢印）。取得の状態の「読み直す」のアイコンボタン（ADR 0213）。
export function RefreshIcon() {
  return (
    <Icon>
      <path d="M13.25 8A5.25 5.25 0 1 1 11.7 4.3" />
      <path d="M13.25 2.25v3h-3" />
    </Icon>
  );
}

// 先へ進む（右向きの山）。「設定で変える」などの移る操作（ADR 0213）。
export function ForwardIcon() {
  return (
    <Icon>
      <path d="M6 3.5 10.5 8 6 12.5" />
    </Icon>
  );
}

// 前へ戻る（左向きの山）。家計簿の月の切り替え（ADR 0213 の 2 段目）。
export function BackIcon() {
  return (
    <Icon>
      <path d="M10 3.5 5.5 8 10 12.5" />
    </Icon>
  );
}

// ほかの操作（横に並ぶ 3 つの点）。行と見出しの「…」のメニューを開くアイコンボタン（ADR 0213 の 2 段目）。
export function MoreIcon() {
  return (
    <Icon>
      <circle cx="3.5" cy="8" r="0.9" fill="currentColor" />
      <circle cx="8" cy="8" r="0.9" fill="currentColor" />
      <circle cx="12.5" cy="8" r="0.9" fill="currentColor" />
    </Icon>
  );
}

// 足す（十字）。家計簿の「記録を足す」（ADR 0213 の 2 段目）。
export function AddIcon() {
  return (
    <Icon>
      <path d="M8 3v10M3 8h10" />
    </Icon>
  );
}

// 開け閉めの向き（下向きの山）。小さな開閉のボタンに添える。開いているときは上向きにする（ADR 0213 の 2 段目）。
export function ChevronDownIcon({ open = false }: { readonly open?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`size-3.5 shrink-0 ${open ? 'rotate-180' : ''}`}
    >
      <path d="M4 6.25 8 10.25 12 6.25" />
    </svg>
  );
}
