// UI の簡素化の 1 段目（ADR 0213）の部品の試験。サーバー描画（react-dom/server）で、設定のページの目次とまとまり、
// 気づきのページの切り替えと安全停止の帯、取得の状態の行、今の設定の札、保存モードのメニュー（2 段目で使う部品）を
// 確かめる。期待値の文言は手で書く（部品と同じ処理で作らない）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  DesktopAutoActionView,
  DesktopCandidateView,
  DesktopStatusBar,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import { FetchAction, FetchWarning } from '../../components/FetchStatus.js';
import { SettingChips } from '../../components/SettingChips.js';
import { stopTooltipText } from '../../components/StatusBand.js';
import {
  PRIVATE_INPUT_FRAME_CLASS,
  PrivateInputMark,
  StorageModeMenu,
} from '../../components/StorageMode.js';
import { INITIAL_AUTO_ACTION_STATE } from '../../state/auto-action-state.js';
import type { AutoActionActions } from '../../state/auto-action-state.js';
import { INITIAL_CANDIDATE_STATE } from '../../state/candidate-state.js';
import type { CandidateActions } from '../../state/candidate-state.js';
import { storageModeControlView } from '../../state/storage-mode-state.js';
import { InsightsPage } from '../candidates/InsightsPage.js';
import { SettingsPanel } from './SettingsPanel.js';

const NOW = Date.parse('2030-10-09T03:00:00.000Z');
const noop = () => undefined;
const render = (node: ReactNode) =>
  renderToStaticMarkup(<AppProviders>{node}</AppProviders>);
const text = (html: string) => html.replace(/<[^>]+>/gu, ' ');

test('the settings page has an index and the groups in a fixed order with their headings', () => {
  const html = render(
    <SettingsPanel
      groups={[
        { id: 'records', lead: '一文の説明', content: <p>記録の中身</p> },
        { id: 'notify', content: <p>通知の中身</p> },
        { id: 'household', content: <p>家計簿の中身</p> },
        { id: 'device', content: <p>接続の中身</p> },
        { id: 'diagnostics', content: <p>診断の中身</p> },
      ]}
    />,
  );
  const index = [
    ...(
      /<nav aria-label="設定のまとまり"[^>]*>(.*?)<\/nav>/su.exec(html)?.[1] ??
      ''
    ).matchAll(/<button[^>]*>([^<]*)<\/button>/gu),
  ].map((match) => match[1]);
  assert.deepEqual(index, [
    '記録と記憶',
    '通知',
    '家計簿',
    '端末と接続',
    '診断',
  ]);
  const headings = [
    ...html.matchAll(/<h2 id="settings-([a-z]+)-heading"[^>]*>([^<]*)<\/h2>/gu),
  ].map((match) => [match[1], match[2]]);
  assert.deepEqual(headings, [
    ['records', '記録と記憶'],
    ['notify', '通知'],
    ['household', '家計簿'],
    ['device', '端末と接続'],
    ['diagnostics', '診断'],
  ]);
  assert.match(html, /一文の説明/u);
});

const candidateActions: CandidateActions = {
  refresh: noop,
  reload: noop,
  open: noop,
  dismiss: noop,
  startSnooze: noop,
  cancelSnooze: noop,
  setSnoozeInput: noop,
  snooze: noop,
  setAlert: noop,
  undoAutoAction: noop,
  showEvidence: noop,
  hideEvidence: noop,
};
const autoActions: AutoActionActions = {
  refresh: noop,
  reload: noop,
  undo: noop,
  startResume: noop,
  cancelResume: noop,
  resume: noop,
};
const candidateView: DesktopCandidateView = {
  fetch: 'loaded',
  fetched_at: '2030-10-09T02:57:00Z',
  zone: 'Asia/Tokyo',
  counts: { new: 1, seen: 0, acted: 0, dismissed: 0, snoozed: 0, resolved: 0 },
  entries: [],
  truncated: false,
  list_seq: 2,
  alert: null,
  auto_action_fetch: 'loaded',
};
const autoView = (stopped: boolean): DesktopAutoActionView => ({
  fetch: 'loaded',
  fetched_at: '2030-10-09T02:55:00Z',
  safety: stopped
    ? {
        ref: '00000000-0000-4000-8000-000000000050',
        state: 'stopped',
        stop_reason: 'same_target_repeated',
        stopped_at: '2030-10-09T01:00:00Z',
      }
    : {
        ref: '00000000-0000-4000-8000-000000000050',
        state: 'running',
        stop_reason: null,
        stopped_at: null,
      },
  entries: [],
  list_seq: 2,
});

const insights = (stopped: boolean) =>
  render(
    <InsightsPage
      candidates={{
        state: { ...INITIAL_CANDIDATE_STATE, view: candidateView, seq: 2 },
        actions: candidateActions,
      }}
      autoActions={{
        state: {
          ...INITIAL_AUTO_ACTION_STATE,
          view: autoView(stopped),
          seq: 2,
        },
        actions: autoActions,
      }}
      now={NOW}
    />,
  );

test('the insights page switches between insights and what Buddy did, both kept drawn (ADR 0213 decision 3)', () => {
  const html = insights(false);
  const tabs = [...html.matchAll(/role="tab"[^>]*>(.*?)<\/div>/gsu)].map(
    (match) => text(match[1] ?? '').trim(),
  );
  assert.equal(tabs.length, 2);
  assert.match(tabs[0] ?? '', /^気づき（新着 1\u00a0件）/u);
  assert.match(tabs[1] ?? '', /^Buddy がしたこと/u);
  // 両方の欄を描き、選んでいない方は隠す。
  assert.match(html, /届いている気づき/u);
  assert.match(html, /自動で行った操作/u);
  // 止まっていないときは、ページの頭に帯を出さず、動いていることは Buddy がしたことの欄の中に書く。
  assert.doesNotMatch(html, /data-safety="stopped"/u);
  assert.match(html, /自動実行中/u);
});

test('a safety stop is a band at the very top of the insights page, whichever view is chosen', () => {
  const html = insights(true);
  const band = html.indexOf('data-safety="stopped"');
  const list = html.indexOf('role="tablist"');
  assert(band >= 0, 'the band is shown');
  assert(band < list, 'the band comes before the switcher');
  // 帯は 1 つだけ（Buddy がしたことの欄の中には重ねない）。
  assert.equal(html.match(/data-safety="stopped"/gu)?.length, 1);
  assert.match(text(html), /自動実行を止めています（安全停止）/u);
  assert.match(html, />自動実行を再開する</u);
});

test('the fetch line shows only the time and a refresh icon when loaded, and a warning otherwise (never "nothing")', () => {
  const loaded = render(
    <>
      <FetchAction
        fetch="loaded"
        elapsed={'3\u00a0分前'}
        reading={false}
        onRefresh={noop}
      />
      <FetchWarning fetch="loaded" stale="古い" unavailable="まだ" />
    </>,
  );
  assert.match(loaded, /3\u00a0分前/u);
  assert.match(loaded, /<button[^>]*aria-label="読み直す"/u);
  assert.doesNotMatch(loaded, /data-fetch-warning/u);
  const unavailable = render(
    <FetchWarning
      fetch="unavailable"
      stale="古い"
      unavailable="まだ取得できていません"
    />,
  );
  assert.match(unavailable, /data-fetch-warning="unavailable"/u);
  assert.match(text(unavailable), /まだ取得できていません/u);
  assert.doesNotMatch(text(unavailable), /ありません/u);
  const stale = render(
    <FetchWarning
      fetch="stale"
      stale="最新の取得に失敗しました"
      unavailable="まだ"
      elapsed={'2\u00a0時間前'}
    />,
  );
  assert.match(text(stale), /最新の取得に失敗しました（2\u00a0時間前に取得）/u);
  const reading = render(
    <FetchAction
      fetch="loaded"
      elapsed={'3\u00a0分前'}
      reading
      onRefresh={noop}
    />,
  );
  assert.match(
    reading,
    /<button[^>]*disabled=""[^>]*aria-label="読み直す（読み込んでいます…）"/u,
  );
});

test('setting chips show the current values and the way to the settings, and nothing when no value was read', () => {
  const html = render(
    <SettingChips
      label="気づきの設定"
      items={[{ key: 'alert', label: 'OS の通知', value: '切' }]}
      onOpenSettings={noop}
    />,
  );
  assert.match(html, /role="group" aria-label="気づきの設定"/u);
  assert.match(text(html), /OS の通知 +切/u);
  assert.match(html, />設定で変える<svg/u);
  assert.equal(
    render(<SettingChips label="x" items={[]} onOpenSettings={noop} />),
    '',
  );
});

test('the stop tooltip names the shortcut, or says it cannot be used', () => {
  assert.equal(stopTooltipText(null), 'この端末の声と入力をすぐに止めます。');
  assert.equal(
    stopTooltipText({ mark: 'registered', keys: 'Ctrl+Alt+Shift+X' }),
    'この端末の声と入力をすぐに止めます。ショートカット Ctrl+Alt+Shift+X',
  );
  assert.equal(
    stopTooltipText({ mark: 'unavailable', keys: '⌘⌥⇧X' }),
    'この端末の声と入力をすぐに止めます。ショートカット ⌘⌥⇧X は、ほかのアプリが使っているため使えません。',
  );
});

const statusWith = (
  storage_mode: 'normal' | 'private' | null,
): DesktopStatusBar => ({
  visibility: 'shown',
  lock_state: 'unlocked',
  stop_scope: 'none',
  input_permitted: true,
  io_epoch: '1',
  voice_state: null,
  hub_connection: 'connected',
  hub_last_confirmed_at: null,
  display_target: null,
  storage_mode,
  budget_held: false,
  safety_stopped: false,
});

test('the storage mode menu names the current mode; while private it says only "保存モード" so the mark is not repeated (stage 2)', () => {
  const normal = render(
    <StorageModeMenu
      view={storageModeControlView(statusWith('normal'))}
      onChange={noop}
    />,
  );
  assert.match(normal, /aria-label="保存モード: 通常（7\u00a0日）（変える）"/u);
  assert.match(normal, /data-storage-mode-menu="normal"/u);
  assert.doesNotMatch(normal, /bg-accent-soft/u);
  const privateMode = render(
    <StorageModeMenu
      view={storageModeControlView(statusWith('private'))}
      onChange={noop}
    />,
  );
  assert.match(privateMode, /data-storage-mode-menu="private"/u);
  assert.match(privateMode, /aria-label="保存モード: 記録しない（変える）"/u);
  // 記録しないの印は島の札と入力欄の札の 2 つ（ADR 0213 の 2 段目）。メニューのボタンは札の形にせず、文字は「保存モード」。
  assert.doesNotMatch(privateMode, /bg-accent-soft|data-private-mark/u);
  assert.match(privateMode, /<span aria-hidden="true">保存モード<\/span>/u);
  assert.match(normal, /<span aria-hidden="true">通常（7\u00a0日）<\/span>/u);
  // 読めていない（ロック中など）間は出さない。
  assert.equal(
    render(
      <StorageModeMenu
        view={storageModeControlView({
          visibility: 'hidden',
          lock_state: 'locked',
        })}
        onChange={noop}
      />,
    ),
    '',
  );
  // 入力欄の札は島の札と同じ記号と文言。枠の色は札と組で使う（色だけに頼らない）。
  assert.match(
    render(<PrivateInputMark />),
    /aria-label="記録しないモード中"/u,
  );
  assert.match(PRIVATE_INPUT_FRAME_CLASS, /border-accent-soft-foreground/u);
});
