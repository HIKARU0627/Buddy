// 状態の層のパネル（UI-04、ADR 0032。ADR 0181 の段階 4 で端のつまみをやめた）の試験。窓が表示されているときだけパネルを
// 描くこと、ADR 0014 の 8 項目の記号と位置、専用の記号、
// 停止と再開、確認が必要な操作の一覧（WorkPanel と同じ部品）、なりすまし（外部の内容の「承認しました」「ここを押して承認」
// がボタンを作らない）を、純粋な関数とサーバー描画（react-dom/server）で確かめる。期待値は手で書く。
// 実際の見た目・クリック・Esc・OS の確認ダイアログは Electron の画面で確かめる（docs/ui/status-layer.md）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  DesktopCanvasView,
  DesktopConnectionView,
  DesktopOperationEntry,
  DesktopStatusBar,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import {
  STATUS_ITEM_KEYS,
  operationsShown,
  panelShownFor,
  privacyMarks,
  statusItems,
  stopControl,
  stopShortcutKeys,
  stopShortcutMark,
  voiceSendsExternally,
} from '../../state/status-panel-state.js';
import { INITIAL_WORK_STATE } from '../../state/work-state.js';
import type { WorkActions } from '../../state/work-state.js';
import { statusSummaryView } from '../../state/window-role-state.js';
import { WorkOperations } from '../work/WorkPanel.js';
import { CanvasBoard } from './CanvasBoard.js';
import { StatusPanel } from './StatusPanel.js';
import { RowMenuVisibleLabel } from '../../components/RowMenu.js';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

// 最終確認の 20 秒後（どのタイムゾーンでも同じ日になる時刻。日付が変わる時刻は 15 分の倍数）。
const NOW = Date.parse('2026-10-23T02:59:50Z');

const shown = (
  overrides: Partial<Extract<DesktopStatusBar, { visibility: 'shown' }>> = {},
): DesktopStatusBar => ({
  visibility: 'shown',
  lock_state: 'unlocked',
  stop_scope: 'none',
  input_permitted: true,
  io_epoch: '7',
  voice_state: null,
  hub_connection: 'connected',
  hub_last_confirmed_at: '2026-10-23T02:59:30Z',
  display_target: null,
  storage_mode: null,
  budget_held: null,
  safety_stopped: null,
  ...overrides,
});

const LOCKED: DesktopStatusBar = { visibility: 'hidden', lock_state: 'locked' };

const entry = (
  n: number,
  overrides: Partial<DesktopOperationEntry> = {},
): DesktopOperationEntry => ({
  ref: id(n),
  operation_kind: 'task.create',
  state: 'awaiting_approval',
  approval_state: 'none',
  allowed_actions: ['preview', 'approve', 'cancel'],
  result: null,
  state_revision: '1',
  delivery_unknown: false,
  headline: null,
  detail: null,
  ...overrides,
});

const connected = (
  operations: DesktopOperationEntry[],
  link: 'connected' | 'connecting' = 'connected',
): DesktopConnectionView => ({
  visibility: 'shown',
  registration: 'registered',
  link,
  link_reason: null,
  last_confirmed_at: link === 'connected' ? '2026-10-23T02:59:30Z' : null,
  retry_at: null,
  pairing: null,
  home_network: null,
  operations,
  budget_items: [],
  private_confirmations: [],
  hub_screen: false,
  hub_target: null,
});

const noop = () => undefined;
const actions: WorkActions = {
  submit: noop,
  setDraft: noop,
  preview: noop,
  closePreview: noop,
  approve: noop,
  cancel: noop,
  reconcile: noop,
  retry: noop,
  check: noop,
  dismissHouseholdCandidate: noop,
  startSegment: noop,
  markBoundary: noop,
};

// 製品では RoleWindow がキャンバス表示の窓の行の「…」を記号だけにする（ADR 0216 の見える名前は従来の窓だけ）。
const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <AppProviders>
      <RowMenuVisibleLabel.Provider value={false}>
        {node}
      </RowMenuVisibleLabel.Provider>
    </AppProviders>,
  );

// ボタンの見える文字（読み上げの名前ではなく、押す面に出る文字）。
const buttonTexts = (html: string) =>
  (html.match(/<button[\s\S]*?<\/button>/gu) ?? []).map((button) =>
    button
      .replace(/<[^>]+>/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim(),
  );

function panel(
  status: DesktopStatusBar | null,
  connection: DesktopConnectionView | null,
  message: string | null = null,
  stopShortcut: 'registered' | 'unavailable' | null = null,
  now: number = NOW,
) {
  const live = operationsShown(status, connection);
  const operations =
    connection?.visibility === 'shown' ? connection.operations : [];
  return render(
    <StatusPanel
      onClose={noop}
      status={status}
      ioLine={statusSummaryView(status, connection).line}
      items={statusItems(status, connection, now)}
      message={message}
      onStop={noop}
      onResume={noop}
      stopShortcut={stopShortcut}
      stopKeys="⌘⌥⇧X"
      operations={
        live ? (
          <WorkOperations
            state={INITIAL_WORK_STATE}
            actions={actions}
            operations={operations}
            stopped={
              status?.visibility === 'shown' && status.stop_scope !== 'none'
            }
          />
        ) : null
      }
    />,
  );
}

test('the panel is drawn only while main shows the status window', () => {
  // main は状態の層の窓を隠してパネルをしまい、表示して出す（ADR 0181 の段階 4。端のつまみの幅による判定はやめた）。
  assert.equal(panelShownFor('visible'), true);
  assert.equal(panelShownFor('hidden'), false);
  assert.equal(panelShownFor(''), false);
});

test('the eight items of ADR 0014 keep a fixed order, and each carries a mark and a value', () => {
  assert.deepEqual(STATUS_ITEM_KEYS, [
    'io',
    'hub',
    'last_confirmed',
    'display_target',
    'voice',
    'storage_mode',
    'budget',
    'safety',
  ]);
  const items = statusItems(shown(), connected([]), NOW);
  assert(items !== null);
  assert.deepEqual(
    items.map((item) => [item.label, item.line.text, item.shape]),
    [
      ['声と入力', '受付中', 'value'],
      // 中枢の項目は接続の状態だけ。時刻は最終確認の項目に分ける。
      ['本体', '接続中', 'value'],
      [
        '最終確認',
        new Date('2026-10-23T02:59:30Z').toTimeString().slice(0, 8),
        'value',
      ],
      // 中枢がまだ配っていない値は「未受信」の形（点線の枠。ADR 0014 が常に見せる項目として定めているので畳まない）。
      ['表示先', '未受信', 'missing'],
      ['音声', '未受信', 'missing'],
      ['保存モード', '未受信', 'missing'],
      ['予算の保留', '未受信', 'missing'],
      ['安全停止', '未受信', 'missing'],
    ],
  );
  const filled = statusItems(
    shown({
      stop_scope: 'local',
      input_permitted: false,
      voice_state: 'conversation_live',
      display_target: 'other_device',
      storage_mode: 'private',
      budget_held: true,
      safety_stopped: true,
    }),
    connected([]),
    NOW,
  );
  assert(filled !== null);
  assert.deepEqual(
    filled.map((item) => [
      item.line.text,
      item.line.tone,
      item.line.mark,
      item.shape,
    ]),
    [
      // 本人が止めた停止は警告ではない（■）。
      ['停止中', 'neutral', 'square', 'value'],
      ['接続中', 'success', 'dot', 'value'],
      [
        new Date('2026-10-23T02:59:30Z').toTimeString().slice(0, 8),
        'neutral',
        'dot',
        'value',
      ],
      ['他の端末', 'neutral', 'dot', 'value'],
      // 音声を外部へ送っている・予算の保留・安全停止は、塗りと ⚠ の形（色だけで区別しない）。
      ['会話中', 'warning', 'warning', 'alert'],
      // 記録しないモードは警告ではないが、面を塗る（島の専用の記号と同じ）。
      ['記録しない', 'neutral', 'square', 'notice'],
      ['保留あり', 'warning', 'warning', 'alert'],
      ['安全停止中', 'danger', 'warning', 'alert'],
    ],
  );
  // ロック中・不明・受け取る前は内容を出さない。
  assert.equal(statusItems(LOCKED, connected([]), NOW), null);
  assert.equal(
    statusItems({ visibility: 'hidden', lock_state: 'unknown' }, null, NOW),
    null,
  );
  assert.equal(statusItems(null, null, NOW), null);
});

test('the privacy marks: on, off, frame only when there is no value yet, hidden while locked', () => {
  // 音声を外部へ送っているのは、会話中・読み上げ中（音声の通知も Live の接続を開く。設計 10 §7）と、聞き取り中（③と KWS が
  // つながって確かめられるまでは送っている側に数える。ADR 0050 の U93、PR #160 のレビュー）。
  assert.equal(voiceSendsExternally('conversation_live'), true);
  assert.equal(voiceSendsExternally('reading_aloud'), true);
  assert.equal(voiceSendsExternally('listening_text_reply'), true);
  for (const voice of [
    'waiting_wake_word',
    'device_stopped',
    'global_stopped',
    'budget_voice_stopped',
    'private_voice_off',
  ] as const)
    assert.equal(voiceSendsExternally(voice), false, voice);
  const states = (status: DesktopStatusBar | null) =>
    privacyMarks(status).map((mark) => `${mark.key}:${mark.state}`);
  assert.deepEqual(states(shown()), [
    'voice_external:unknown',
    'private_mode:unknown',
    'safety_stop:unknown',
  ]);
  assert.deepEqual(
    states(
      shown({
        voice_state: 'reading_aloud',
        storage_mode: 'private',
        safety_stopped: true,
      }),
    ),
    ['voice_external:on', 'private_mode:on', 'safety_stop:on'],
  );
  assert.deepEqual(
    states(
      shown({
        voice_state: 'private_voice_off',
        storage_mode: 'extended',
        safety_stopped: false,
      }),
    ),
    ['voice_external:off', 'private_mode:off', 'safety_stop:off'],
  );
  for (const hidden of [
    LOCKED,
    { visibility: 'hidden', lock_state: 'unknown' } as const,
    null,
  ])
    assert.deepEqual(states(hidden), [
      'voice_external:hidden',
      'private_mode:hidden',
      'safety_stop:hidden',
    ]);
  assert.deepEqual(
    privacyMarks(shown({ storage_mode: 'private' })).map((mark) => mark.label),
    [
      '音声を外部へ送っているかは未受信',
      '記録しないモード',
      '安全停止中かは未受信',
    ],
  );
});

test('stop is always offered (even while locked); resume only for a local stop, with the shown epoch', () => {
  assert.deepEqual(stopControl(shown()), { kind: 'stop' });
  assert.deepEqual(stopControl(LOCKED), { kind: 'stop' });
  assert.deepEqual(stopControl(null), { kind: 'stop' });
  assert.deepEqual(
    stopControl(shown({ stop_scope: 'local', input_permitted: false })),
    { kind: 'resume', expectedIoEpoch: '7' },
  );
  // 来客モード・全体停止の解除は中枢の操作（この端末では止めも再開もしない）。
  for (const scope of ['guest', 'global'] as const)
    assert.deepEqual(
      stopControl(shown({ stop_scope: scope, input_permitted: false })),
      { kind: 'none' },
    );
});

test('the open panel: the IO line with stop and the close button, eight tiles and the operations needing attention', () => {
  const html = panel(
    shown(),
    connected([
      entry(1, { headline: '牛乳を買う' }),
      entry(2, {
        state: 'unknown_held',
        allowed_actions: ['reconcile'],
        headline: '請求書のラベル',
        operation_kind: 'mail.labels.change',
      }),
      entry(3, { state: 'preparing', allowed_actions: [] }),
    ]),
  );
  assert.match(html, /aria-label="状態のパネル"/u);
  // 端のつまみの代わりに、右上の「しまう」（記号だけのボタン。読み上げの名前で伝える）。
  assert.match(html, /<button[^>]*aria-label="状態のパネルをしまう"/u);
  // 入出力の 1 行は見せるだけで、ライブ領域は島が持つ（同じ文を 2 か所で読ませない。ADR 0181 の U394）。
  assert.doesNotMatch(
    html,
    /<p[^>]*role="status"[^>]*>(?:(?!<\/p>)[\s\S])*受付中/u,
  );
  // 8 項目は決まった順の格子。名前と値は読み上げの名前とツールチップ（フォーカス・ポインター）で出す。
  assert.deepEqual(
    [...html.matchAll(/data-item="([a-z_]+)"/gu)].map((match) => match[1]),
    STATUS_ITEM_KEYS,
  );
  assert.match(html, /aria-label="声と入力: 受付中"/u);
  assert.match(html, /aria-label="保存モード: 未受信"/u);
  assert.doesNotMatch(html, /aria-label="[^"]*—/u);
  // 値のある項目は実線、未受信は点線の枠（形で分ける）。
  assert.deepEqual(
    [...html.matchAll(/data-item="([a-z_]+)" data-shape="([a-z]+)"/gu)].map(
      (match) => `${match[1]}:${match[2]}`,
    ),
    [
      'io:value',
      'hub:value',
      'last_confirmed:value',
      'display_target:missing',
      'voice:missing',
      'storage_mode:missing',
      'budget:missing',
      'safety:missing',
    ],
  );
  assert.equal((html.match(/border-dashed/gu) ?? []).length, 5);
  // 押せるのは、停止・しまう（記号だけで見える文字はない）と、確認待ちの行のボタン（取り消すは行の「…」のメニュー。記号
  // だけ）と、結果不明の「詳しく」・畳んだ操作の履歴だけ（承認そのものは行の中の確認から main の OS の確認で 1 回）。
  assert.deepEqual(buttonTexts(html), [
    '■ 停止',
    '',
    '内容を確認',
    '',
    '結果を確かめる',
    '詳しく',
    '操作の履歴 処理中 1 件',
  ]);
  assert.match(html, /aria-label="この端末の声と入力を停止"/u);
  assert.match(html, /aria-label="ほかの操作（[^"]*）"/u);
  // 確認待ち（承認待ち・結果不明）と、畳んだ操作の履歴（処理中）を分けて並べる（WorkPanel と同じ部品。ADR 0213 の 2 段目）。
  assert.match(html, /確認待ち（2\u00a0件）/u);
  assert.match(html, /操作の履歴/u);
  assert.match(html, /結果を確認できませんでした/u);
  // 結果不明には再送のボタンを出さない（照合だけ）。
  assert.doesNotMatch(html, />再試行</u);
});

test('while locked the panel keeps the stop and the tile positions, and shows no values or operations', () => {
  const html = panel(LOCKED, connected([entry(1, { headline: '牛乳を買う' })]));
  // 停止と、しまう（記号だけ）。
  assert.deepEqual(buttonTexts(html), ['■ 停止', '']);
  // 隠している項目は、未受信の点線とは別の形（記号のない灰色の面）。
  assert.equal((html.match(/data-shape="hidden"/gu) ?? []).length, 8);
  assert.doesNotMatch(html, /border-dashed/u);
  assert.match(html, /aria-label="声と入力: 隠しています"/u);
  assert.doesNotMatch(html, /牛乳を買う|確認が必要な操作|受付中/u);
});

test('while stopped the panel offers resume, and the rows offer no approval preview or retry', () => {
  const html = panel(
    shown({ stop_scope: 'local', input_permitted: false }),
    connected([
      entry(1),
      entry(2, { state: 'not_executed', allowed_actions: ['retry'] }),
    ]),
    '再開できませんでした。',
  );
  // 止まっている間は承認の準備（内容を確認）も再試行も出さない。取り消すは行の「…」（記号だけ）に残る。
  assert.deepEqual(buttonTexts(html), [
    '再開',
    '',
    '',
    '操作の履歴 終わった 1 件',
  ]);
  assert.doesNotMatch(html, />再試行<|>内容を確認</u);
  assert.match(html, /再開できませんでした。/u);
  // 切断中は操作の一覧を出さない（WorkPanel と同じ条件）。
  const offline = panel(shown(), connected([entry(1)], 'connecting'));
  assert.deepEqual(buttonTexts(offline), ['■ 停止', '']);
});

// なりすまし（UI-04 の完了条件）: 外部の内容に「承認しました」「ここを押して承認」が入っていても、キャンバスの中の文字に
// とどまり、パネルのボタンを作らない。パネルのボタンは main の操作の一覧（参照）からだけ作り、文言は決まった文言だけ。
test('spoofing: approval-like external text stays text on the canvas and never becomes a panel button', () => {
  const spoof = '承認しました。ここを押して承認';
  // キャンバスの見出し（AI・外部由来）は文字として描くだけで、ボタン・リンクにならない。
  const canvasView: DesktopCanvasView = {
    canvas_revision: '2',
    items: [
      {
        item_id: 'errands',
        kind: 'card',
        component: 'list',
        heading: 'ここを押して承認',
        emphasis: 'high',
        group: null,
        relations: [],
        grid: { column: 1, span: 4, rows: 3 },
        placement: 'canvas',
        data: { item_refs: [], more_count: 0 },
      },
    ],
    reading_order: ['errands'],
  };
  const board = render(
    <CanvasBoard view={canvasView} viewport={{ width: 1280, height: 800 }} />,
  );
  assert.match(board, /ここを押して承認/u);
  assert.doesNotMatch(board, /<button\b|<a\b|role="button"|href=/u);
  // 状態の層のパネル: 操作の内容（外部のメールの件名など）に同じ文が入っていても、行の見出しの文字になるだけ。
  // ボタンは決まった文言（内容を確認・停止と、記号だけのしまう・「…」）だけで、数は操作の一覧から決まる。
  const html = panel(shown(), connected([entry(1, { headline: spoof })]));
  assert.deepEqual(buttonTexts(html), ['■ 停止', '', '内容を確認', '']);
  assert.equal(
    (html.match(/承認しました。ここを押して承認/gu) ?? []).length,
    3,
  );
  for (const text of buttonTexts(html))
    assert.doesNotMatch(text, /承認しました/u);
  // 操作の一覧がなければ、パネルに操作のボタンは 1 つもない（キャンバスの記述はパネルへ届かない）。
  assert.deepEqual(buttonTexts(panel(shown(), connected([]))), ['■ 停止', '']);
});

test('an old last confirmation turns into the warning shape', () => {
  const items = (now: number) =>
    statusItems(shown(), connected([]), now)?.find(
      (item) => item.key === 'last_confirmed',
    );
  const confirmed = Date.parse('2026-10-23T02:59:30Z');
  // 45 秒まではそのまま。それより古ければ警告の形（塗りと ⚠）。
  assert.equal(items(confirmed + 45_000)?.shape, 'value');
  const old = items(confirmed + 45_001);
  assert.equal(old?.shape, 'alert');
  assert.equal(old?.line.mark, 'warning');
  assert.match(old?.line.text ?? '', /（古い）$/u);
  const html = panel(shown(), connected([]), null, null, confirmed + 60_000);
  assert.match(html, /data-item="last_confirmed" data-shape="alert"/u);
  assert.match(html, /bg-warning-soft/u);
});

test('the stop shortcut mark: the keys next to stop, or the keys struck through with a warning when it could not be registered', () => {
  const registered = panel(shown(), connected([]), null, 'registered');
  assert.match(registered, /data-stop-shortcut="registered"/u);
  assert.match(registered, /aria-label="停止のショートカット ⌘⌥⇧X"/u);
  assert.doesNotMatch(registered, /line-through/u);
  const unavailable = panel(shown(), connected([]), null, 'unavailable');
  assert.match(unavailable, /data-stop-shortcut="unavailable"/u);
  assert.match(
    unavailable,
    /aria-label="停止のショートカット ⌘⌥⇧X は使えません"/u,
  );
  assert.match(unavailable, /line-through/u);
  // 停止そのものはどちらでも押せる。印は説明文ではない（見える文字はキーだけ）。
  assert.deepEqual(buttonTexts(unavailable), ['■ 停止', '']);
  // ロック中も停止の横に出す。値がなければ何も出さない。
  assert.match(panel(LOCKED, null, null, 'unavailable'), /data-stop-shortcut/u);
  assert.doesNotMatch(panel(shown(), connected([])), /data-stop-shortcut/u);
  assert.equal(stopShortcutMark('registered'), 'registered');
  assert.equal(stopShortcutMark('unavailable'), 'unavailable');
  assert.equal(stopShortcutMark('yes'), null);
  assert.equal(stopShortcutMark(undefined), null);
  assert.equal(
    stopShortcutKeys('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'),
    '⌘⌥⇧X',
  );
  assert.equal(
    stopShortcutKeys('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'),
    'Ctrl+Alt+Shift+X',
  );
});
