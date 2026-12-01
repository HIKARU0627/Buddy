// 会話の欄の「話を区切る」（UI-05 の段階 2-ii、ADR 0205）の描画の試験。ADR 0213 の 2 段目で、「送る」の横のボタンから
// 入力欄の下の「…」のメニュー（会話のほかの操作）の項目に移した。サーバー描画（react-dom/server）で HTML にして、メニューを
// 開くボタン・押している間の形・出さないときを確かめる。メニューを開いて選ぶ操作（押せない理由の補足を含む）は
// WorkPanel.dom.test.tsx、押したときの要求は state/segment-state.test.ts で確かめる。
// 期待値の文言は手で書く。実際のクリック・キーボードの操作は Electron の画面で確かめる（未実施）。
import assert from 'node:assert/strict';
import { test as nodeTest } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppProviders } from '../../app/AppProviders.js';
import { INITIAL_WORK_STATE } from '../../state/work-state.js';
import type { WorkActions, WorkViewState } from '../../state/work-state.js';
import { WorkPanel } from './WorkPanel.js';

const test = (name: string, fn: () => void) =>
  nodeTest(name, { timeout: 10_000 }, fn);

const NO_ACTIONS: WorkActions = {
  submit: () => undefined,
  setDraft: () => undefined,
  preview: () => undefined,
  closePreview: () => undefined,
  approve: () => undefined,
  cancel: () => undefined,
  reconcile: () => undefined,
  retry: () => undefined,
  check: () => undefined,
  dismissHouseholdCandidate: () => undefined,
  startSegment: () => undefined,
  markBoundary: () => undefined,
};

const render = (
  segment: 'available' | 'private' | null,
  state: WorkViewState = INITIAL_WORK_STATE,
) =>
  renderToStaticMarkup(
    <AppProviders>
      <WorkPanel
        state={state}
        actions={NO_ACTIONS}
        operations={[]}
        link="connected"
        stopped={false}
        segment={segment}
      />
    </AppProviders>,
  );

const buttonTags = (html: string): string[] =>
  [...html.matchAll(/<button[^>]*>.*?<\/button>/gu)].map((match) => match[0]);

const menuButton = (html: string) =>
  buttonTags(html).find((tag) => tag.includes('aria-label="会話のほかの操作"'));

test('ADR 0205・0213: the split sits in the more menu under the field, beside the one primary send button', () => {
  const html = render('available');
  const button = menuButton(html);
  assert(button !== undefined);
  // 記号だけのボタンで、メニューを持つ。押せる。
  assert.match(button, /aria-haspopup="true"/u);
  assert.doesNotMatch(button, /disabled/u);
  assert.doesNotMatch(button, /button--primary/u);
  // 「送る」の横に並んでいた「話を区切る」のボタンはもうない（メニューを開くまで項目は描かない）。
  assert.doesNotMatch(html, />話を区切る</u);
  // primary は「送る」の 1 つだけ。メニューは「送る」より前（左）。
  assert.equal([...html.matchAll(/button--primary/gu)].length, 1);
  assert(html.indexOf('会話のほかの操作') < html.indexOf('>送る</button>'));
  // 押せない理由は、記録しない会話の間にメニューの項目の補足に出す（いつも出す段落ではない）。
  assert.doesNotMatch(html, /記録しない会話の間は区切りません。/u);
});

test('ADR 0205: during a private conversation the menu is still there; the item says why it cannot be pressed (see the DOM test)', () => {
  const html = render('private');
  const button = menuButton(html);
  assert(button !== undefined);
  assert.doesNotMatch(button, /disabled/u);
  assert.doesNotMatch(html, /segment-private-note/u);
});

test('ADR 0205: while the split is waiting the menu cannot be opened and the wait is said; without the prop it is not shown', () => {
  const waiting = render('available', {
    ...INITIAL_WORK_STATE,
    segmenting: true,
  });
  const button = menuButton(waiting);
  assert(button !== undefined);
  assert.match(button, /disabled/u);
  assert.match(waiting, /<span role="status"[^>]*>区切っています…<\/span>/u);
  // 送るも押せない（区切りと発言を重ねない）。
  assert.match(waiting, /<button[^>]*disabled[^>]*>送る<\/button>/u);
  assert.equal(menuButton(render(null)), undefined);
});
