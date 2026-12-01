// 状態帯・停止の帯の行の試験（ADR 0024 の対応表・ADR 0025）。期待値の文言・色・記号は手で書く。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DesktopConnectionView } from '@buddy/contracts';
import { hubScreenMode, nextHubSeen } from './connection-state.js';
import type { ShownStatus } from './desktop-state.js';
import {
  hubDetail,
  hubLine,
  ioLine,
  stopReasonText,
  unusualMarks,
} from './status-lines.js';

const NOW = new Date(2026, 9, 21, 10, 0, 0).getTime();
const at = (h: number, m: number, s: number) =>
  new Date(2026, 9, 21, h, m, s).toISOString();

const status = (extra: Partial<ShownStatus> = {}): ShownStatus => ({
  visibility: 'shown',
  lock_state: 'unlocked',
  stop_scope: 'none',
  input_permitted: true,
  io_epoch: '1',
  voice_state: null,
  hub_connection: 'not_connected',
  hub_last_confirmed_at: null,
  display_target: null,
  storage_mode: null,
  budget_held: null,
  safety_stopped: null,
  ...extra,
});

type Shown = Extract<DesktopConnectionView, { visibility: 'shown' }>;
const connection = (extra: Partial<Shown> = {}): Shown => ({
  visibility: 'shown',
  registration: 'registered',
  link: 'connected',
  link_reason: null,
  last_confirmed_at: null,
  retry_at: null,
  pairing: null,
  hub_screen: false,
  hub_target: null,
  home_network: null,
  operations: [],
  budget_items: [],
  private_confirmations: [],
  ...extra,
});

test('the io line: accepting is success, own stop is neutral, guest and global need attention', () => {
  assert.deepEqual(ioLine(status()), {
    tone: 'success',
    mark: 'dot',
    text: '受付中',
  });
  assert.deepEqual(ioLine(status({ stop_scope: 'local' })), {
    tone: 'neutral',
    mark: 'square',
    text: '停止中',
  });
  assert.deepEqual(ioLine(status({ stop_scope: 'guest' })), {
    tone: 'warning',
    mark: 'square',
    text: '停止中（来客モード）',
  });
  assert.deepEqual(ioLine(status({ stop_scope: 'global' })), {
    tone: 'warning',
    mark: 'square',
    text: '全体停止中',
  });
});

test('the hub line follows the registration first, then the link, without times (ADR 0213)', () => {
  const s = status();
  assert.deepEqual(hubLine(s, connection({ registration: 'unregistered' })), {
    tone: 'neutral',
    mark: 'none',
    text: '未登録',
  });
  assert.deepEqual(
    hubLine(s, connection({ registration: 'reregistration_required' })),
    { tone: 'warning', mark: 'warning', text: '再登録が必要です' },
  );
  assert.deepEqual(
    hubLine(s, connection({ registration: 'secure_storage_unavailable' })),
    { tone: 'danger', mark: 'warning', text: '登録できません' },
  );
  // 確かめた時刻は島の文言に入れない（ツールチップの hubDetail）。
  assert.deepEqual(
    hubLine(s, connection({ last_confirmed_at: at(9, 59, 30) })),
    { tone: 'success', mark: 'dot', text: '接続中' },
  );
  assert.deepEqual(hubLine(s, connection({ link: 'connecting' })), {
    tone: 'neutral',
    mark: 'spinner',
    text: '接続しています',
  });
  assert.deepEqual(
    hubLine(s, connection({ link: 'waiting_retry', retry_at: at(10, 0, 8) })),
    { tone: 'warning', mark: 'circle', text: '接続し直しを待っています' },
  );
  assert.deepEqual(hubLine(s, connection({ link: 'upgrade_required' })), {
    tone: 'danger',
    mark: 'warning',
    text: '本体の版が違うため使えません',
  });
  assert.deepEqual(hubLine(s, connection({ link: 'not_connected' })), {
    tone: 'neutral',
    mark: 'none',
    text: '未接続',
  });
});

test('the hub detail carries the confirmed time or the next retry for the tooltip', () => {
  const s = status();
  assert.equal(
    hubDetail(s, connection({ last_confirmed_at: at(9, 59, 30) }), NOW),
    '09:59:30 に確認',
  );
  assert.equal(hubDetail(s, connection(), NOW), null);
  assert.equal(
    hubDetail(
      s,
      connection({ link: 'waiting_retry', retry_at: at(10, 0, 8) }),
      NOW,
    ),
    '次は 10:00:08（8 秒後）',
  );
  assert.equal(
    hubDetail(
      s,
      connection({
        registration: 'reregistration_required',
        last_confirmed_at: at(9, 0, 0),
      }),
      NOW,
    ),
    null,
  );
  assert.equal(
    hubDetail(
      status({
        hub_connection: 'connected',
        hub_last_confirmed_at: at(9, 0, 0),
      }),
      null,
      NOW,
    ),
    '09:00:00 に確認',
  );
});

test('without the connection view, the hub line uses the status bar values', () => {
  assert.deepEqual(hubLine(status(), null), {
    tone: 'neutral',
    mark: 'none',
    text: '未接続',
  });
  assert.deepEqual(
    hubLine(status({ hub_connection: 'unreachable' }), {
      visibility: 'hidden',
      lock_state: 'locked',
    }),
    { tone: 'warning', mark: 'circle', text: '接続できません' },
  );
  assert.deepEqual(
    hubLine(
      status({
        hub_connection: 'connected',
        hub_last_confirmed_at: at(9, 0, 0),
      }),
      null,
    ),
    { tone: 'success', mark: 'dot', text: '接続中' },
  );
});

// 普段どおりの値（ADR 0213 の決定 1）。本体に接続していて、すべてを受け取っている。
const usual = (extra: Partial<ShownStatus> = {}): ShownStatus =>
  status({
    hub_connection: 'connected',
    hub_last_confirmed_at: at(9, 59, 0),
    display_target: 'this_device',
    voice_state: 'waiting_wake_word',
    storage_mode: 'normal',
    budget_held: false,
    safety_stopped: false,
    ...extra,
  });

test('usual values make no marks: the five-item row is gone (ADR 0213, U397 revised)', () => {
  assert.deepEqual(unusualMarks(usual()), []);
  assert.deepEqual(unusualMarks(usual({ storage_mode: 'extended' })), []);
  // 音声・表示先を使わない組み立て（従来の窓）では null。札にしない。
  assert.deepEqual(
    unusualMarks(usual({ voice_state: null, display_target: null })),
    [],
  );
  // 本体に接続していないときは、島の接続の行が示す（札を重ねない）。
  assert.deepEqual(
    unusualMarks(
      status({ storage_mode: null, budget_held: null, safety_stopped: null }),
    ),
    [],
  );
});

test('every unusual state is a mark, heaviest first', () => {
  const marks = unusualMarks(
    usual({
      safety_stopped: true,
      budget_held: true,
      storage_mode: 'private',
      voice_state: 'budget_voice_stopped',
      display_target: 'other_device',
    }),
  );
  assert.deepEqual(
    marks.map((mark) => [mark.key, mark.line.text, mark.line.tone]),
    [
      ['safety', '安全停止中', 'danger'],
      ['budget', '予算で保留中', 'warning'],
      ['private', '記録しない', 'neutral'],
      ['voice', '声: 予算の上限で停止中', 'warning'],
      ['display', '他の端末に表示中', 'neutral'],
    ],
  );
  // 札は記号も持つ（色だけに頼らない）。安全停止は ⚠。
  assert.equal(marks[0]?.line.mark, 'warning');
  assert.equal(
    marks[0]?.detail,
    '自動実行を止めています。気づきのページで理由を確かめ、再開できます。',
  );
});

test('values not received while connected are never shown as usual', () => {
  const marks = unusualMarks(
    usual({ storage_mode: null, safety_stopped: null }),
  );
  assert.deepEqual(
    marks.map((mark) => [mark.key, mark.line.text, mark.detail]),
    [
      [
        'unknown',
        '状態を確かめています',
        '保存モード・安全停止を本体からまだ受け取っていません。',
      ],
    ],
  );
});

test('voice stops already told by the io line or the private mark are not repeated', () => {
  assert.deepEqual(
    unusualMarks(usual({ stop_scope: 'local', voice_state: 'device_stopped' })),
    [],
  );
  assert.deepEqual(
    unusualMarks(
      usual({ storage_mode: 'private', voice_state: 'private_voice_off' }),
    ).map((mark) => mark.key),
    ['private'],
  );
});

test('the stop reason names the cause and time, or that the hub must lift it', () => {
  const local = status({ stop_scope: 'local' });
  assert.equal(stopReasonText(local, null, NOW), null);
  assert.equal(
    stopReasonText(local, { kind: 'button', at: at(9, 58, 0) }, NOW),
    '09:58:00 に停止ボタンで止めました。',
  );
  assert.equal(
    stopReasonText(
      local,
      { kind: 'power', event: 'suspend', at: at(9, 0, 1) },
      NOW,
    ),
    '09:00:01 にスリープで止まりました。',
  );
  assert.equal(
    stopReasonText(status({ stop_scope: 'guest' }), null, NOW),
    '来客モードのため止まっています。解除は本体で行います。',
  );
  assert.equal(
    stopReasonText(
      status({ stop_scope: 'global' }),
      { kind: 'button', at: at(9, 0, 0) },
      NOW,
    ),
    '全体停止のため止まっています。解除は本体で行います。',
  );
});

test('the hub screen frame stays while waiting for the hub, only for a registered device that was confirmed before', () => {
  const live = connection({ hub_screen: true });
  const waiting = connection({ link: 'waiting_retry', hub_screen: false });
  assert.equal(nextHubSeen(false, live), true);
  assert.equal(hubScreenMode(true, live), 'live');
  // 接続が切れても、前に確かめていれば枠を残す（操作は止める）。
  assert.equal(nextHubSeen(true, waiting), true);
  assert.equal(hubScreenMode(true, waiting), 'paused');
  // 一度も確かめていない端末には出さない。
  assert.equal(hubScreenMode(false, waiting), 'off');
  // ロック中など接続の状態が隠れているときは前のまま。
  assert.equal(nextHubSeen(true, null), true);
  // 登録が外れたら（再登録が必要など）捨てる。
  assert.equal(
    nextHubSeen(true, connection({ registration: 'reregistration_required' })),
    false,
  );
});
