// 会話の欄の「話を区切る」（UI-05 の段階 2-ii、ADR 0205）の描画の試験。サーバー描画（react-dom/server）で HTML にして、
// ボタン・読み上げの名前・押せない理由を確かめる。押したときの要求は state/segment-state.test.ts で確かめる。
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

const segmentButton = (html: string) =>
  buttonTags(html).find((tag) => tag.includes('話を区切る'));

test('ADR 0205: the conversation offers a secondary "split the talk" button next to the one primary send button', () => {
  const html = render('available');
  const button = segmentButton(html);
  assert(button !== undefined);
  assert.match(
    button,
    /aria-label="話を区切る（ここから新しい区切りにする）"/u,
  );
  assert.doesNotMatch(button, /button--primary/u);
  assert.doesNotMatch(button, /disabled/u);
  // primary は「送る」の 1 つだけ。
  assert.equal([...html.matchAll(/button--primary/gu)].length, 1);
  assert.doesNotMatch(html, /記録しない会話の間は区切りません。/u);
});

test('ADR 0205: during a private conversation the button cannot be pressed and says why', () => {
  const html = render('private');
  const button = segmentButton(html);
  assert(button !== undefined);
  assert.match(button, /disabled/u);
  assert.match(button, /aria-describedby="segment-private-note"/u);
  assert.match(
    html,
    /<p id="segment-private-note"[^>]*>記録しない会話の間は区切りません。記録しない会話を終えると、新しい区切りになります。<\/p>/u,
  );
});

test('ADR 0205: while the split is waiting the button says so and cannot be pressed again; without the prop it is not shown', () => {
  const waiting = render('available', {
    ...INITIAL_WORK_STATE,
    segmenting: true,
  });
  const button = segmentButton(waiting);
  // 押している間は文言が「区切っています…」に変わる（読み上げの名前は同じ）。
  assert(button !== undefined);
  assert.match(button, /区切っています…/u);
  assert.match(button, /disabled/u);
  assert.equal(segmentButton(render(null)), undefined);
});
