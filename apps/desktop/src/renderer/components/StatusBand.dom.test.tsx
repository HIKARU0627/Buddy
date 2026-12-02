// 従来の窓の状態帯（ADR 0215。島をやめた平らな帯）を happy-dom に React で実際に描き、知らせの行が時間で消えること、帯に
// フォーカスがある間は消さないこと、「確認が必要な操作を見る」が同じ画面の見出しへフォーカスを移すこと（確認・承認の要求は
// 送らない）、「接続しています」が続くと「接続できません」と「再接続」に変わることを確かめる。
// 期待値は手で書いた。本物のブラウザ・物理の入力ではない（見た目はスクリーンショットで確かめる）。
import { happy } from '../test-support/happy-dom.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { DesktopConnectionView, DesktopStatusBar } from '@buddy/contracts';
import { AppProviders } from '../app/AppProviders.js';
import type { IslandSignals } from '../state/island-state.js';
import { StatusBand } from './StatusBand.js';

after(async () => {
  await happy.happyDOM.close();
});

const T = 2_000_000;

const status: DesktopStatusBar = {
  visibility: 'shown',
  lock_state: 'unlocked',
  stop_scope: 'none',
  input_permitted: true,
  io_epoch: '3',
  voice_state: null,
  hub_connection: 'not_connected',
  hub_last_confirmed_at: null,
  display_target: null,
  storage_mode: null,
  budget_held: null,
  safety_stopped: null,
};

const attention: IslandSignals = {
  attentionCount: 1,
  attentionRaisedAt: T,
  attentionRaisedCount: 1,
  result: null,
};

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let stops = 0;
  const draw = (now: number, signals: IslandSignals) =>
    act(() =>
      root.render(
        <AppProviders>
          <StatusBand
            status={status}
            connection={null}
            now={now}
            onStop={() => {
              stops += 1;
            }}
            island={signals}
          />
          <h2 id="attention-heading" tabIndex={-1}>
            確認が必要な操作
          </h2>
        </AppProviders>,
      ),
    );
  const section = () => host.querySelector('section[aria-label="状態"]');
  const cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  return { host, draw, section, cleanup, stops: () => stops };
}

const buttonNamed = (host: Element, name: string): HTMLButtonElement => {
  const found = [...host.querySelectorAll('button')].find(
    (button) => button.textContent === name,
  );
  assert.ok(found, name);
  return found as HTMLButtonElement;
};

test('the news line goes after its time and stays while focus is inside the band', async () => {
  const realNow = Date.now;
  const view = mount();
  try {
    await view.draw(T + 1_000, attention);
    assert.equal(view.section()?.getAttribute('data-status-band'), 'news');
    // 8 秒が過ぎると知らせの行を消す。
    await view.draw(T + 8_000, attention);
    assert.equal(view.section()?.getAttribute('data-status-band'), 'quiet');
    // 3 秒後に帯の中のボタンへフォーカスを置くと、時間が過ぎても消さない。
    await view.draw(T + 1_000, attention);
    Date.now = () => T + 3_000;
    await act(async () =>
      buttonNamed(view.host, '確認が必要な操作を見る').focus(),
    );
    await view.draw(T + 20_000, attention);
    assert.equal(view.section()?.getAttribute('data-status-band'), 'news');
    // フォーカスが帯の外へ出ると消す。
    await act(async () =>
      buttonNamed(view.host, '確認が必要な操作を見る').blur(),
    );
    await view.draw(T + 20_001, attention);
    assert.equal(view.section()?.getAttribute('data-status-band'), 'quiet');
  } finally {
    Date.now = realNow;
    view.cleanup();
  }
});

test('the way to the list moves focus to the heading on the same screen and stops nothing', async () => {
  const view = mount();
  try {
    await view.draw(T + 1_000, attention);
    await act(async () =>
      buttonNamed(view.host, '確認が必要な操作を見る').click(),
    );
    assert.equal(document.activeElement?.id, 'attention-heading');
    assert.equal(view.stops(), 0);
    // 停止は 1 回で効く（確認を挟まない）。
    await act(async () => buttonNamed(view.host, '■ 停止').click());
    assert.equal(view.stops(), 1);
  } finally {
    view.cleanup();
  }
});

const connecting: DesktopConnectionView = {
  visibility: 'shown',
  registration: 'registered',
  link: 'connecting',
  link_reason: null,
  last_confirmed_at: null,
  retry_at: null,
  pairing: null,
  home_network: null,
  operations: [],
  budget_items: [],
  private_confirmations: [],
  hub_screen: false,
  hub_target: null,
};

test('a long connecting turns into "cannot connect" with a reconnect button; accepting is not shown green', async () => {
  const realNow = Date.now;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let reconnects = 0;
  const draw = (now: number) =>
    act(() =>
      root.render(
        <AppProviders>
          <StatusBand
            status={status}
            connection={connecting}
            now={now}
            onStop={() => undefined}
            onReconnect={() => {
              reconnects += 1;
            }}
          />
        </AppProviders>,
      ),
    );
  try {
    Date.now = () => T;
    await draw(T);
    const hub = () =>
      host.querySelector('[data-band-hub]')?.getAttribute('data-band-hub');
    const io = () =>
      host.querySelector('[data-band-io]')?.getAttribute('data-band-io');
    assert.equal(hub(), '接続しています');
    // 本体に接続していない間、「声と入力」は「受付中」と言わない。
    assert.equal(io(), '本体待ち');
    assert.equal(host.textContent?.includes('受付中'), false);
    assert.equal(
      [...host.querySelectorAll('button')].some(
        (button) => button.textContent === '再接続',
      ),
      false,
    );
    // 29 秒ではまだ「接続しています」。30 秒で「接続できません」と「再接続」。
    await draw(T + 29_000);
    assert.equal(hub(), '接続しています');
    await draw(T + 30_000);
    assert.equal(hub(), '接続できません');
    await act(async () => buttonNamed(host, '再接続').click());
    assert.equal(reconnects, 1);
  } finally {
    Date.now = realNow;
    act(() => root.unmount());
    host.remove();
  }
});
