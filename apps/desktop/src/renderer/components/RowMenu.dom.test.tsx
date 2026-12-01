// 行と見出しの「…」のメニュー（ADR 0213 の 2 段目）を happy-dom に React で実際に描いて確かめる。
// 確かめること: 開くボタンは記号だけで、読み上げの名前に対象を含み、メニューを持つ（aria-haspopup）こと、キーボード
// （Enter）とポインターで開けること、項目は名前で読まれ、選ぶとその項目の ID で 1 回だけ呼ぶこと、押せない項目は
// 呼ばず理由を補足に出すこと、取り消せない操作の項目は danger の形であること、項目がなければ何も描かないこと。
// 期待値は手で書いた。本物のブラウザ・Electron の窓ではない。
import { happy } from '../test-support/happy-dom.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import { AppProviders } from '../app/AppProviders.js';
import { RowMenu } from './RowMenu.js';
import { choose, menuItems, openMenu } from '../test-support/menu.js';

after(async () => {
  await happy.happyDOM.close();
});

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const draw = (node: ReactNode) =>
    act(() => root.render(<AppProviders>{node}</AppProviders>));
  const cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  return { host, draw, cleanup };
}

test('the more menu opens from a named icon button and calls once with the chosen item', async () => {
  const view = mount();
  const chosen: string[] = [];
  try {
    await view.draw(
      <RowMenu
        label="ほかの操作（合成の行）"
        items={[
          { id: 'edit', label: '中身を直す' },
          {
            id: 'segment',
            label: '話を区切る',
            disabled: true,
            description: '今は押せない理由',
          },
          { id: 'delete', label: '削除する', danger: true },
        ]}
        onAction={(id) => chosen.push(id)}
      />,
    );
    const trigger = view.host.querySelector<HTMLButtonElement>(
      'button[data-row-menu]',
    );
    assert.ok(trigger);
    assert.equal(trigger.getAttribute('aria-label'), 'ほかの操作（合成の行）');
    assert.equal(trigger.getAttribute('aria-haspopup'), 'true');
    // 見える文字はなく、記号（SVG）だけ。
    assert.equal(trigger.textContent, '');
    assert.ok(trigger.querySelector('svg[aria-hidden="true"]'));
    assert.equal(menuItems().length, 0);
    await openMenu(trigger);
    const items = menuItems();
    assert.deepEqual(
      items.map((item) => item.getAttribute('data-menu-item')),
      ['edit', 'segment', 'delete'],
    );
    assert.equal(
      document.querySelector('[role="menu"]')?.getAttribute('aria-label'),
      'ほかの操作（合成の行）',
    );
    // 押せない項目は aria-disabled で、理由を補足に出す。
    assert.equal(items[1]?.getAttribute('aria-disabled'), 'true');
    assert.match(items[1]?.textContent ?? '', /今は押せない理由/u);
    // 取り消せない操作は danger の形。
    assert.match(items[2]?.className ?? '', /danger/u);
    const deleteItem = items[2];
    assert.ok(deleteItem);
    await choose(deleteItem);
    assert.deepEqual(chosen, ['delete']);
    // 選ぶと閉じる。
    assert.equal(menuItems().length, 0);
    // 押せない項目は選んでも呼ばない。
    await openMenu(trigger);
    const disabled = menuItems()[1];
    assert.ok(disabled);
    await choose(disabled);
    assert.deepEqual(chosen, ['delete']);
  } finally {
    view.cleanup();
  }
});

test('the more menu draws nothing without items', async () => {
  const view = mount();
  try {
    await view.draw(
      <RowMenu label="ほかの操作" items={[]} onAction={() => undefined} />,
    );
    assert.equal(view.host.innerHTML, '');
  } finally {
    view.cleanup();
  }
});
