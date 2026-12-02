// 従来の窓の状態帯の表示を決める純粋な関数の試験（ADR 0215）。期待値の文言・記号・時間は手で書く（実装の定数から作らない）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DesktopConnectionView, DesktopStatusBar } from '@buddy/contracts';
import {
  bandView,
  connectingStalled,
  hubReachable,
  isConnecting,
  nextConnectingSince,
} from './status-band-state.js';

type Shown = Extract<DesktopStatusBar, { visibility: 'shown' }>;
type ShownConnection = Extract<DesktopConnectionView, { visibility: 'shown' }>;

const NOW = 5_000_000;

const shown = (
  stop_scope: Shown['stop_scope'] = 'none',
  extra: Partial<Shown> = {},
): Shown => ({
  visibility: 'shown',
  lock_state: 'unlocked',
  stop_scope,
  input_permitted: stop_scope === 'none',
  io_epoch: '7',
  voice_state: null,
  hub_connection: 'not_connected',
  hub_last_confirmed_at: null,
  display_target: null,
  storage_mode: null,
  budget_held: null,
  safety_stopped: null,
  ...extra,
});

const link = (
  value: ShownConnection['link'],
  extra: Partial<ShownConnection> = {},
): ShownConnection => ({
  visibility: 'shown',
  registration: 'registered',
  link: value,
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
  ...extra,
});

const draw = (
  status: DesktopStatusBar | null,
  connection: DesktopConnectionView | null,
  connectingSince: number | null = null,
  now = NOW,
) =>
  bandView({
    status,
    connection,
    now,
    signals: null,
    holdingSince: null,
    connectingSince,
  });

test('the io line says "accepting" only while the hub is reachable', () => {
  const live = draw(
    shown('none', { hub_connection: 'connected' }),
    link('connected'),
  );
  assert.equal(live.kind, 'shown');
  if (live.kind !== 'shown') return;
  assert.deepEqual(live.io, { tone: 'success', mark: 'dot', text: '受付中' });
  assert.equal(live.ioDetail, null);
  assert.equal(live.reconnect, false);

  for (const connection of [
    link('connecting'),
    link('waiting_retry'),
    link('not_connected'),
    link('connected', { registration: 'unregistered' }),
    null,
  ]) {
    const view = draw(shown('none'), connection);
    assert.equal(view.kind, 'shown');
    if (view.kind !== 'shown') return;
    // 緑の「受付中」と言わない。中の空いた丸・中立の色・短い語と、1 文の詳しい意味。
    assert.deepEqual(view.io, {
      tone: 'neutral',
      mark: 'circle',
      text: '本体待ち',
    });
    assert.equal(
      view.ioDetail,
      'この端末の声と入力は止まっていません。本体に接続するまで、話しかけても届きません。',
    );
  }
});

test('a stopped device keeps its stop line even when the hub is not reachable', () => {
  const view = draw(shown('local'), link('waiting_retry'));
  assert.equal(view.kind, 'shown');
  if (view.kind !== 'shown') return;
  assert.deepEqual(view.io, {
    tone: 'neutral',
    mark: 'square',
    text: '停止中',
  });
  assert.equal(view.ioDetail, null);
  assert.equal(view.stop, false);
});

test('connecting turns into "cannot connect" with reconnect after 30 seconds, not before', () => {
  const before = draw(shown(), link('connecting'), NOW - 29_999);
  assert.equal(before.kind, 'shown');
  if (before.kind !== 'shown') return;
  assert.deepEqual(before.hub, {
    tone: 'neutral',
    mark: 'spinner',
    text: '接続しています',
  });
  assert.equal(before.reconnect, false);
  const after = draw(shown(), link('connecting'), NOW - 30_000);
  assert.equal(after.kind, 'shown');
  if (after.kind !== 'shown') return;
  assert.deepEqual(after.hub, {
    tone: 'warning',
    mark: 'warning',
    text: '接続できません',
  });
  assert.equal(after.hubDetail, null);
  assert.equal(after.reconnect, true);
  // 停止のボタンは今までどおり（止まっていない）。
  assert.equal(after.stop, true);
});

test('reconnect is offered while waiting to retry, and never for unregistered, re-registration or a wrong version', () => {
  const waiting = draw(
    shown(),
    link('waiting_retry', { retry_at: '2026-12-02T00:00:10.000Z' }),
  );
  assert.equal(waiting.kind === 'shown' && waiting.reconnect, true);
  for (const connection of [
    link('reregistration_required', {
      registration: 'reregistration_required',
    }),
    link('upgrade_required'),
    link('not_connected', { registration: 'unregistered' }),
    link('connected'),
  ]) {
    const view = draw(shown(), connection, NOW - 120_000);
    assert.equal(view.kind === 'shown' && view.reconnect, false);
  }
});

test('hidden states stay hidden and keep stop', () => {
  assert.deepEqual(draw(null, null), {
    kind: 'hidden',
    text: '状態を確かめています。',
    icon: 'none',
  });
  const locked = draw({ visibility: 'hidden', lock_state: 'locked' }, null);
  assert.equal(locked.kind, 'hidden');
});

test('the connecting time starts once and ends when connecting ends', () => {
  assert.equal(nextConnectingSince(null, true, 100), 100);
  assert.equal(nextConnectingSince(100, true, 200), 100);
  assert.equal(nextConnectingSince(100, false, 300), null);
  assert.equal(connectingStalled(null, 1_000_000), false);
  assert.equal(connectingStalled(0, 29_999), false);
  assert.equal(connectingStalled(0, 30_000), true);
  assert.equal(isConnecting(link('connecting')), true);
  assert.equal(
    isConnecting(link('connecting', { registration: 'unregistered' })),
    false,
  );
  assert.equal(isConnecting(null), false);
  assert.equal(
    hubReachable(shown('none', { hub_connection: 'connected' }), null),
    true,
  );
  assert.equal(
    hubReachable(
      shown('none', { hub_connection: 'connected' }),
      link('connecting'),
    ),
    false,
  );
});
