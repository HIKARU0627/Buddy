// 端末の画面の試験（ADR 0015・0024）。HeroUI の部品をサーバー描画（react-dom/server）で HTML にして、
// 表示する内容・読み上げのラベル・ボタンの要素を確かめる。押したときの要求は、フックを使わない部品を関数として呼び、
// 要素の木の onPress を呼んで確かめる（DOM を使わない。クリック・キーボードでの実際の操作は Electron の画面で確かめる）。
// 期待値の文言は手で書く。時刻は端末の地域時間で組み立てる（clockOf と同じ計算はしない）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  DesktopConnectionView,
  DesktopIpcNotification,
  DesktopIpcRequest,
  DesktopStatusBar,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import { AppFooter } from '../../components/AppFooter.js';
import { StopButton } from '../../components/StatusBand.js';
import {
  INITIAL_VIEW_STATE,
  deviceActions,
} from '../../state/desktop-state.js';
import type {
  DesktopViewState,
  DeviceActions,
  ShownStatus,
} from '../../state/desktop-state.js';
import type { IslandSignals } from '../../state/island-state.js';
import { DeviceScreen } from './DeviceScreen.js';
import { StopBanner } from './StopBanner.js';

const STOP = '■ 停止';
const RESUME = 'この端末で再開する';
const HIDE = 'ウィンドウを閉じる';
const QUIT = 'Buddy を終了';

// 地域時間の 2026-10-21 10:02:03 と、その 1 分後を「今」にする。
const AT = new Date(2026, 9, 21, 10, 2, 3).toISOString();
const NOW = new Date(2026, 9, 21, 10, 3, 3).getTime();

const shown = (
  stop_scope: 'none' | 'local' | 'guest' | 'global',
  extra: Partial<ShownStatus> = {},
): ShownStatus => ({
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

const lockEvent: Extract<
  DesktopIpcNotification,
  { channel: 'desktop.power_event' }
> = {
  channel: 'desktop.power_event',
  event: 'lock_screen',
  source: 'os_event',
  observed_at: AT,
};

const noop: DeviceActions = {
  stop: () => undefined,
  resume: null,
  hideWindow: () => undefined,
  quit: () => undefined,
  changeStorageMode: () => undefined,
  reconnect: () => undefined,
};

function render(state: DesktopViewState, actions?: DeviceActions): string {
  return renderToStaticMarkup(
    <AppProviders>
      <DeviceScreen
        state={state}
        now={NOW}
        actions={actions ?? deviceActions(state.status, () => undefined)}
      />
    </AppProviders>,
  );
}

const view = (
  status: DesktopStatusBar | null,
  extra: Partial<DesktopViewState> = {},
): DesktopViewState => ({ ...INITIAL_VIEW_STATE, status, ...extra });

// HTML の button 要素の文字（React Aria の Button は <button type="button"> を出す）。
// 設定のページの目次（まとまりへ移るボタン。ADR 0213）は数えない（目次は別の試験で確かめる）。
function buttonLabels(html: string): string[] {
  return [
    ...html
      .replace(/<nav aria-label="設定のまとまり".*?<\/nav>/su, '')
      .matchAll(/<button\b([^>]*)>(.*?)<\/button>/gu),
  ]
    .filter((match) => !/aria-expanded/u.test(match[1] ?? ''))
    .map((match) => {
      assert.match(match[1] ?? '', /\btype="button"/u);
      assert.doesNotMatch(match[1] ?? '', /tabindex="-1"/u);
      assert.doesNotMatch(match[1] ?? '', /\bdisabled\b/u);
      return (match[2] ?? '').replace(/<[^>]+>/gu, '');
    });
}

// 要素の木から onPress を持つ部品を探す（呼んだ部品はフックを使わない）。
function pressables(node: ReactNode): Map<string, () => void> {
  const found = new Map<string, () => void>();
  const walk = (current: ReactNode): void => {
    if (Array.isArray(current)) {
      for (const child of current as ReactNode[]) walk(child);
      return;
    }
    if (!isValidElement(current)) return;
    const props = current.props as {
      onPress?: unknown;
      children?: ReactNode;
    };
    if (
      typeof props.onPress === 'function' &&
      typeof props.children === 'string'
    )
      found.set(props.children, props.onPress as () => void);
    walk(props.children);
  };
  walk(node);
  return found;
}

test('before the first status the screen says it is checking and hides content', () => {
  const html = render(view(null));
  assert.match(html, /role="status"[^>]*>(<[^>]+>)*状態を確かめています。/u);
  assert.deepEqual(buttonLabels(html), [STOP, HIDE, QUIT]);
  assert.doesNotMatch(html, /電源とロックの記録|<main\b/u);
});

test('while locked or unknown the status, content and log are not drawn', () => {
  const locked = render(
    view(
      { visibility: 'hidden', lock_state: 'locked' },
      { powerLog: [lockEvent] },
    ),
  );
  assert.match(locked, /画面がロックされているため、内容を隠しています。/u);
  assert.doesNotMatch(locked, /<dt|電源とロックの記録|画面のロック|<main\b/u);
  assert.deepEqual(buttonLabels(locked), [STOP, HIDE, QUIT]);

  const unknown = render(view({ visibility: 'hidden', lock_state: 'unknown' }));
  assert.match(
    unknown,
    /ロック状態を確かめられないため、内容を隠しています。/u,
  );
  assert.doesNotMatch(unknown, /電源とロックの記録/u);
});

test('when accepting, the band shows the state without the five-item row (ADR 0213)', () => {
  const html = render(view(shown('none')));
  assert.match(html, /role="status"[^>]*><span[^>]*>声と入力<\/span>/u);
  // 本体に接続していない間は「受付中」と言わず、中の空いた丸と「本体待ち」にする（ADR 0215）。
  assert.match(html, /data-band-io="本体待ち"/u);
  assert.match(html, /○<\/span><span>本体待ち<\/span>/u);
  assert.doesNotMatch(html, /受付中/u);
  assert.match(html, /本体に接続するまで、話しかけても届きません。/u);
  assert.match(html, /本体<\/span>/u);
  assert.match(html, /未接続/u);
  // 本体に接続していれば「● 受付中」。
  const live = render(
    view(
      shown('none', {
        hub_connection: 'connected',
        storage_mode: 'normal',
        budget_held: false,
        safety_stopped: false,
      }),
    ),
  );
  assert.match(live, /data-band-io="受付中"/u);
  assert.match(live, /●<\/span><span>受付中<\/span>/u);
  // 5 項目の行（表示先・音声・保存モード・予算保留・安全停止）はいつも出さない。
  assert.doesNotMatch(html, /<dt|表示先|予算保留|（— は本体から未受信）/u);
  assert.doesNotMatch(html, /data-unusual=/u);
  assert.doesNotMatch(html, /この端末の声と入力を止めています/u);
  assert.doesNotMatch(html, /世代|B0\d/u);
  assert.deepEqual(buttonLabels(html), [STOP, QUIT, HIDE]);
});

test('unusual states are always marked on the band, usual ones are not (ADR 0213)', () => {
  const html = render(
    view(
      shown('none', {
        hub_connection: 'connected',
        storage_mode: 'private',
        budget_held: false,
        safety_stopped: true,
      }),
    ),
  );
  assert.match(html, /data-unusual="safety"/u);
  assert.match(
    html,
    /aria-label="安全停止中。自動実行を止めています。気づきのページで理由を確かめ、再開できます。"/u,
  );
  assert.match(html, /data-unusual="private"/u);
  assert.match(html, /aria-label="記録しないモード中"/u);
  assert.doesNotMatch(html, /data-unusual="budget"/u);
  // 札はライブ領域（polite）の中に置く（現れたら読む）。
  assert.match(
    html,
    /role="status" aria-label="普段と違う状態" data-band-marks="2"/u,
  );
  const usual = render(
    view(
      shown('none', {
        hub_connection: 'connected',
        display_target: 'this_device',
        voice_state: 'waiting_wake_word',
        storage_mode: 'normal',
        budget_held: false,
        safety_stopped: false,
      }),
    ),
  );
  assert.doesNotMatch(usual, /data-unusual=/u);
  assert.match(usual, /data-band-marks="0"/u);
  // 受け取っていない値を「普段どおり」と言わない。
  const missing = render(
    view(
      shown('none', { hub_connection: 'connected', storage_mode: 'normal' }),
    ),
  );
  assert.match(
    missing,
    /aria-label="状態を確かめています。予算の保留・安全停止を本体からまだ受け取っていません。"/u,
  );
  // 停止のボタンは札があっても 1 回で押せるまま（確認を挟まない）。
  assert.deepEqual(buttonLabels(html), [STOP, QUIT, HIDE]);
});

test('when this device is stopped, the banner gives the cause, time and resume', () => {
  const html = render(
    view(shown('local'), {
      powerLog: [lockEvent],
      stopCause: { kind: 'power', event: 'lock_screen', at: AT },
    }),
  );
  assert.match(html, /この端末の声と入力を止めています/u);
  assert.match(html, /10:02:03 に画面のロックで止まりました。/u);
  assert.match(html, /ウィンドウが前面にあるときだけ再開できます。/u);
  // main が止まっていることを確かめた後は、状態帯の停止のボタンを出さない（再開は帯の中）。
  assert.deepEqual(buttonLabels(html), [RESUME, QUIT, HIDE]);
  assert.match(html, /電源とロックの記録（1\u00a0件）/u);
  const button = render(
    view(shown('local'), { stopCause: { kind: 'button', at: AT } }),
  );
  assert.match(button, /10:02:03 に停止ボタンで止めました。/u);
});

test('guest and global stops are shown as needing the hub, without resume', () => {
  for (const [scope, label, reason] of [
    ['guest', '停止中（来客モード）', '来客モードのため止まっています。'],
    ['global', '全体停止中', '全体停止のため止まっています。'],
  ] as const) {
    const html = render(view(shown(scope)));
    assert.match(html, new RegExp(label, 'u'));
    assert.match(html, new RegExp(`${reason}解除は本体で行います。`, 'u'));
    assert.deepEqual(buttonLabels(html), [QUIT, HIDE]);
    // 要対応の帯には ⚠ の記号を付ける。
    assert.match(html, /alert--warning.*alert__indicator/su);
  }
});

test('a resume rejection is announced right under the resume button', () => {
  const html = render(
    view(shown('local'), {
      message: { channel: 'desktop.io_resume', text: '再開の拒否の文言' },
    }),
  );
  assert.match(
    html,
    new RegExp(
      `${RESUME}.*ウィンドウが前面にあるときだけ再開できます。.*role="alert"[^>]*>再開の拒否の文言`,
      'u',
    ),
  );
  // 他の操作の拒否は、再開のボタンの下には出さない。
  const other = render(
    view(shown('local'), {
      message: { channel: 'desktop.window_hide', text: '閉じるの拒否' },
    }),
  );
  assert.doesNotMatch(other, /role="alert"[^>]*>(<[^>]+>)*再開/u);
  assert.match(other, /role="alert"[^>]*>閉じるの拒否/u);
  assert.doesNotMatch(render(view(shown('local'))), /role="alert"/u);
});

test('the one-time registration notice is shown only after registering', () => {
  assert.match(
    render(view(shown('none'), { justRegistered: true })),
    /この端末を本体に登録しました。/u,
  );
  assert.doesNotMatch(
    render(view(shown('none'))),
    /この端末を本体に登録しました。/u,
  );
  // 停止の帯と同時には出さない（Alert は 1 画面に 1 つ）。
  assert.doesNotMatch(
    render(view(shown('local'), { justRegistered: true })),
    /この端末を本体に登録しました。/u,
  );
});

const connection = (
  extra: Partial<Extract<DesktopConnectionView, { visibility: 'shown' }>>,
): DesktopConnectionView => ({
  visibility: 'shown',
  registration: 'registered',
  link: 'connected',
  link_reason: null,
  last_confirmed_at: AT,
  retry_at: null,
  pairing: null,
  hub_screen: false,
  hub_target: { host: '100.64.0.10', port: 47823 },
  home_network: null,
  operations: [],
  budget_items: [],
  private_confirmations: [],
  ...extra,
});

test('the hub line and connection section do not repeat the same state', () => {
  const html = render(view(shown('none'), { connection: connection({}) }));
  // 状態帯は「接続中」だけ。確かめた時刻はツールチップと読み上げ（見えない文言）に出す（ADR 0213）。
  assert.match(html, /接続中/u);
  assert.match(html, /<span class="sr-only">（10:02:03 に確認）<\/span>/u);
  assert.doesNotMatch(html, /接続中（10:02:03 確認）/u);
  // 設定のページの「端末と接続」に、この端末と本体の接続の欄と、最後に確かめた時刻を出す。
  assert.match(html, /<h3[^>]*>この端末と本体の接続<\/h3>/u);
  assert.match(
    html,
    /<dt[^>]*>最後に確かめた時刻<\/dt><dd[^>]*><span[^>]*>10:02:03<\/span>/u,
  );
  // 操作の一覧は会話の画面の処理状況に出す（B04-05）。接続の欄では繰り返さない。
  assert.doesNotMatch(html, /本体で進んでいる操作/u);
  assert.doesNotMatch(html, /理由/u);
  // 接続し直し待ちは時刻と何秒後かを出し、状態の言い換えの理由は出さない。
  const retry = new Date(2026, 9, 21, 10, 3, 33).toISOString();
  const waiting = render(
    view(shown('none'), {
      connection: connection({
        link: 'waiting_retry',
        link_reason: 'unreachable',
        retry_at: retry,
      }),
    }),
  );
  assert.match(waiting, /接続し直しを待っています/u);
  assert.match(
    waiting,
    /<span class="sr-only">（次は 10:03:33（30\u00a0秒後））<\/span>/u,
  );
  assert.doesNotMatch(waiting, /<dt[^>]*>理由<\/dt>/u);
});

test('sections, headings and landmarks keep their labels for screen readers', () => {
  const html = render(
    view(shown('local'), { connection: connection({}), powerLog: [lockEvent] }),
  );
  assert.match(html, /<h1[^>]*>Buddy<\/h1>/u);
  assert.match(html, /<main\b/u);
  assert.match(html, /<footer\b/u);
  assert.match(html, /<section aria-labelledby="power-log-heading"/u);
  assert.match(html, /id="power-log-heading"/u);
  assert.match(html, /<section[^>]*aria-labelledby="connection-heading"/u);
});

test('pressing stop sends desktop.io_stop', () => {
  const sent: DesktopIpcRequest[] = [];
  const actions = deviceActions(shown('none'), (built) => sent.push(built));
  const buttons = pressables(StopButton({ onStop: actions.stop }));
  assert.deepEqual([...buttons.keys()], [STOP]);
  // 停止は 1 回で効く（確認を挟まない。U396）。
  buttons.get(STOP)?.();
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.channel, 'desktop.io_stop');
  assert.equal(sent[0]?.payload, null);
});

test('pressing resume sends desktop.io_resume with the shown io_epoch', () => {
  const sent: DesktopIpcRequest[] = [];
  const status = shown('local');
  const actions = deviceActions(status, (built) => sent.push(built));
  const buttons = pressables(
    StopBanner({ status, reason: null, resume: actions.resume, message: null }),
  );
  assert.deepEqual([...buttons.keys()], [RESUME]);
  buttons.get(RESUME)?.();
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.channel, 'desktop.io_resume');
  assert.deepEqual(sent[0]?.payload, { expected_io_epoch: '7' });
});

test('pressing hide and quit sends their channels and nothing else', () => {
  const sent: DesktopIpcRequest[] = [];
  const actions = deviceActions(shown('local'), (built) => sent.push(built));
  const html = renderToStaticMarkup(
    <AppProviders>
      <AppFooter onHide={actions.hideWindow} onQuit={actions.quit} />
    </AppProviders>,
  );
  assert.deepEqual(buttonLabels(html), [HIDE, QUIT]);
  // 注記はいつも出さず、読み上げの説明（aria-describedby）とツールチップに出す（ADR 0213）。
  assert.match(
    html,
    /aria-describedby="([^"]+)"[^>]*>.*ウィンドウを閉じる.*<span id="\1" class="sr-only">閉じてもトレイ（macOS はメニューバー）に残ります。<\/span>/su,
  );
  assert.match(html, /終了しても本体（Buddy の中心のマシン）は止まりません。/u);
  // 押したときの要求（フックを使う部品は呼ばず、要素の木の label と onPress を読む）。
  const footer = AppFooter({
    onHide: actions.hideWindow,
    onQuit: actions.quit,
  }) as { props: { children: ReactNode } };
  const found = new Map<string, () => void>();
  for (const child of [footer.props.children].flat() as ReactNode[]) {
    if (!isValidElement(child)) continue;
    const props = child.props as { label?: unknown; onPress?: unknown };
    if (typeof props.label === 'string' && typeof props.onPress === 'function')
      found.set(props.label, props.onPress as () => void);
  }
  assert.deepEqual([...found.keys()], [HIDE, QUIT]);
  found.get(HIDE)?.();
  found.get(QUIT)?.();
  assert.deepEqual(
    sent.map((built) => built.channel),
    ['desktop.window_hide', 'desktop.client_quit'],
  );
});

test('the screen draws with given actions without calling them', () => {
  let called = false;
  const spy: DeviceActions = {
    ...noop,
    stop: () => {
      called = true;
    },
  };
  render(view(shown('local')), spy);
  assert.equal(called, false);
});

// --- 状態帯の知らせの行（ADR 0181 の段階 2 の判断を、ADR 0215 で平らな帯に描く） ---

const OPEN_ATTENTION = '確認が必要な操作を見る';

function renderIsland(state: DesktopViewState, island: IslandSignals): string {
  return renderToStaticMarkup(
    <AppProviders>
      <DeviceScreen
        state={state}
        now={NOW}
        actions={deviceActions(state.status, () => undefined)}
        island={island}
      />
    </AppProviders>,
  );
}

const island = (extra: Partial<IslandSignals>): IslandSignals => ({
  attentionCount: 0,
  attentionRaisedAt: null,
  attentionRaisedCount: 0,
  result: null,
  ...extra,
});

test('the io line is read from the band only, and the band has no news line without news', () => {
  const html = render(view(shown('none')));
  assert.match(html, /<section aria-label="状態" data-status-band="quiet"/u);
  // 入出力の 1 行のライブ領域は帯の中の 1 つだけ（同じ文を 2 か所で読ませない）。
  assert.equal(html.match(/声と入力<\/span>/gu)?.length, 1);
  assert.match(
    html,
    /<section aria-label="状態"[^>]*>(?:(?!<\/section>).)*role="status"[^>]*><span[^>]*>声と入力<\/span>/su,
  );
  // 知らせの行のライブ領域は空で置いてある。alert は出していない。
  assert.match(html, /<div role="status" data-band-live="status"><\/div>/u);
  assert.doesNotMatch(html, /role="alert"/u);
});

test('a new attention count shows a polite news line and a way to the list', () => {
  const html = renderIsland(
    view(shown('none')),
    island({
      attentionCount: 2,
      attentionRaisedAt: NOW,
      attentionRaisedCount: 2,
    }),
  );
  assert.match(html, /data-status-band="news"/u);
  assert.match(
    html,
    /<div role="status" data-band-live="status"><p data-band-line="attention"[^>]*>(?:<[^>]+>|○)*確認が必要な操作が2\u00a0件あります。/u,
  );
  // 帯には一覧へ移るボタンだけを置き、承認・取消のボタンは置かない（確認は一覧の行から OS の確認ダイアログで行う）。
  assert.deepEqual(buttonLabels(html), [STOP, OPEN_ATTENTION, QUIT, HIDE]);
});

test('a failed result is an alert on the band; a result read beside its row is not read again', () => {
  const failure = renderIsland(
    view(shown('none')),
    island({
      result: {
        line: {
          tone: 'danger',
          mark: 'warning',
          text: '用事の登録: 結果を確認できませんでした',
        },
        failure: true,
        at: NOW,
        announcedNearby: false,
      },
    }),
  );
  assert.match(
    failure,
    /<div role="alert" data-band-live="alert"><p data-band-line="result"[^>]*>.*用事の登録: 結果を確認できませんでした/u,
  );
  const nearby = renderIsland(
    view(shown('none')),
    island({
      result: {
        line: {
          tone: 'success',
          mark: 'dot',
          text: '用事の登録: 承認を送りました。',
        },
        failure: false,
        at: NOW,
        announcedNearby: true,
      },
    }),
  );
  assert.match(nearby, /data-status-band="news"/u);
  assert.match(nearby, /<div role="status" data-band-live="status"><\/div>/u);
  assert.match(
    nearby,
    /<p data-band-line="result"[^>]*>.*用事の登録: 承認を送りました。/u,
  );
  assert.doesNotMatch(nearby, /role="alert"/u);
});

test('while locked the band shows no news, and stop stays', () => {
  const html = renderIsland(
    view({ visibility: 'hidden', lock_state: 'locked' }),
    island({
      attentionCount: 1,
      attentionRaisedAt: NOW,
      attentionRaisedCount: 1,
      result: {
        line: {
          tone: 'danger',
          mark: 'warning',
          text: '用事の登録: 結果を確認できませんでした',
        },
        failure: true,
        at: NOW,
        announcedNearby: false,
      },
    }),
  );
  assert.match(html, /data-status-band="quiet"/u);
  assert.doesNotMatch(html, /確認が必要な操作が|用事の登録|role="alert"/u);
  assert.deepEqual(buttonLabels(html), [STOP, HIDE, QUIT]);
});

test('when stopped the band has no stop button and the banner keeps resume', () => {
  const html = renderIsland(view(shown('local')), island({}));
  assert.match(html, /data-status-band="quiet"/u);
  assert.match(html, /停止中/u);
  assert.deepEqual(buttonLabels(html), [RESUME, QUIT, HIDE]);
});

// ADR 0204: 機能をページに分け、左のサイドバーで切り替える。期待値は手で書いた。
test('the device screen lists the given pages and then its own device page, each mounted once', () => {
  const state = view(shown('none'), {
    connection: {
      visibility: 'shown',
      registration: 'registered',
      link: 'connected',
      link_reason: null,
      last_confirmed_at: AT,
      retry_at: null,
      pairing: null,
      home_network: null,
      operations: [],
      budget_items: [],
      private_confirmations: [],
      hub_screen: false,
      hub_target: null,
    },
  });
  const html = renderToStaticMarkup(
    <AppProviders>
      <DeviceScreen
        state={state}
        now={NOW}
        actions={deviceActions(state.status, () => undefined)}
        pages={[
          {
            id: 'talk',
            label: '会話',
            icon: null,
            content: <p data-page-body="talk">会話の中身</p>,
          },
        ]}
      />
    </AppProviders>,
  );
  // サイドバーの順: 渡したページ → 区切りの線の下の設定（ADR 0213）。
  assert.equal(html.match(/role="tab"/gu)?.length, 2);
  const tabs = [...html.matchAll(/<span title="([^"]*)"/gu)];
  assert.deepEqual(
    tabs.map((match) => match[1]),
    ['会話', '設定'],
  );
  // 設定のページは、渡したまとまり（ここでは無し）に「端末と接続」「診断」を足す。
  assert.match(
    html,
    /data-settings-group="device".*data-settings-group="diagnostics"/su,
  );
  // ページの中身は 1 つずつ（選んでいないページも描く）。中枢との接続と電源の記録は設定のページに入る。
  assert.equal(html.match(/data-page-body="talk"/gu)?.length, 1);
  assert.equal(html.match(/id="connection-heading"/gu)?.length, 1);
  assert.equal(html.match(/id="power-log-heading"/gu)?.length, 1);
  const panels = [
    ...html.matchAll(/<div[^>]*data-slot="tabs-panel"[^>]*>/gu),
  ].map((match) => match[0]);
  assert.equal(panels.length, 2);
  assert.doesNotMatch(panels[0] ?? '', / inert=""/u);
  assert.match(panels[1] ?? '', / inert=""/u);
  assert(
    html.indexOf('id="connection-heading"') > html.indexOf(panels[1] ?? ''),
  );
  // 状態帯・閉じる・終了は、どのページでも 1 つずつ。設定のページの目次のボタンは、まとまりの名前。
  // 終了は設定のページの最後のまとまり「アプリ」にあり、サイドバーの下は「ウィンドウを閉じる」だけ（ADR 0216）。
  assert.equal(html.match(/aria-label="状態"/gu)?.length, 1);
  assert.deepEqual(buttonLabels(html), [STOP, QUIT, HIDE]);
  assert.match(
    html,
    /<section aria-labelledby="settings-app-heading" data-settings-group="app"[^>]*>.*<h2[^>]*>アプリ<\/h2>.*Buddy を終了.*<\/section>/su,
  );
  const footer = html.slice(html.lastIndexOf('<footer'));
  assert.match(footer, /ウィンドウを閉じる/u);
  assert.doesNotMatch(footer, /Buddy を終了/u);
  assert.match(
    html,
    /<nav aria-label="設定のまとまり"[^>]*>.*>診断<\/button>.*>アプリ<\/button>.*<\/nav>/su,
  );
  assert.match(
    html,
    /<nav aria-label="設定のまとまり"[^>]*>.*>端末と接続<\/button>.*>診断<\/button>.*<\/nav>/su,
  );
});

test('while locked or unknown there are no pages and no tabs, even when pages are given', () => {
  for (const lock_state of ['locked', 'unknown'] as const) {
    const state = view({ visibility: 'hidden', lock_state });
    const html = renderToStaticMarkup(
      <AppProviders>
        <DeviceScreen
          state={state}
          now={NOW}
          actions={deviceActions(state.status, () => undefined)}
          pages={[
            {
              id: 'talk',
              label: '会話',
              icon: null,
              content: <p>会話の中身</p>,
            },
          ]}
        />
      </AppProviders>,
    );
    assert.doesNotMatch(html, /role="tab"|role="tabpanel"|会話の中身/u);
    assert.doesNotMatch(html, /端末と接続|設定|電源とロックの記録/u);
    assert.deepEqual(buttonLabels(html), [STOP, HIDE, QUIT]);
  }
});
