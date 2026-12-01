// 画面の操作の試験だけが使う、「…」のメニュー（HeroUI の Dropdown）を開いて選ぶ手順（ADR 0213 の 2 段目）。happy-dom の
// 文書の上で、キーボード（Enter）で開け閉めする。製品の画面からは読み込まない。試験は先に test-support/happy-dom.js を
// 読み込むこと。
import { act } from 'react';

// メニューは文書の body の下（ポータル）に出る。
export const menuItems = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
];

export async function openMenu(trigger: HTMLElement): Promise<void> {
  await act(async () => {
    trigger.focus();
    trigger.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    trigger.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

export async function choose(item: HTMLElement): Promise<void> {
  await act(async () => {
    item.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    item.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

// 開いているメニューを Esc で閉じる（選ばずに閉じる）。
export async function closeMenu(): Promise<void> {
  const menu = document.querySelector<HTMLElement>('[role="menu"]');
  if (menu === null) return;
  const target = (document.activeElement as HTMLElement | null) ?? menu;
  await act(async () => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    target.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
