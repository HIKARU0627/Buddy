// 会話のページの試験（B04-05、ADR 0024・0031・0213 の 2 段目）。サーバー描画（react-dom/server）で HTML にして、
// 表示する内容・読み上げのラベル・ボタンを確かめる。押したときの要求は work-state.test.ts（actions）で、「…」のメニューと
// 保存モードのメニューを開いて選ぶ操作は WorkPanel.dom.test.tsx で確かめる。
// 期待値の文言は手で書く。クリック・キーボードでの実際の操作は Electron の画面で確かめる（未実施）。
import assert from 'node:assert/strict';
import { test as nodeTest } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  DesktopOperationEntry,
  DesktopOperationPreview,
} from '@buddy/contracts';
import { AppProviders } from '../../app/AppProviders.js';
import { INITIAL_WORK_STATE } from '../../state/work-state.js';
import { storageModeControlView } from '../../state/storage-mode-state.js';
import type { WorkActions, WorkViewState } from '../../state/work-state.js';
import { WorkPanel } from './WorkPanel.js';
import type { HouseholdCandidateLink } from './WorkPanel.js';

const test = (name: string, fn: () => void) =>
  nodeTest(name, { timeout: 10_000 }, fn);

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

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

const entry = (
  overrides: Partial<DesktopOperationEntry> = {},
): DesktopOperationEntry => ({
  ref: id(1),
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

const preview: DesktopOperationPreview = {
  preview_ref: id(0x20),
  operation_kind: 'mail.labels.change',
  service: 'mock',
  target: 'mail-001',
  fields: [{ field: 'labels_add', values: ['follow-up'] }],
  account_label: 'user@example.com',
  target_detail: {
    subject: '来週の打ち合わせ',
    sender: 'sato@example.com',
    received_at: '2026-10-04T18:30:00+09:00',
  },
  approvable: true,
};

const render = (
  operations: readonly DesktopOperationEntry[],
  options: {
    readonly state?: WorkViewState;
    readonly link?: 'connected' | 'other';
    readonly stopped?: boolean;
    readonly household?: HouseholdCandidateLink | null;
  } = {},
) =>
  renderToStaticMarkup(
    <AppProviders>
      <WorkPanel
        state={options.state ?? INITIAL_WORK_STATE}
        actions={NO_ACTIONS}
        operations={operations}
        link={options.link ?? 'connected'}
        stopped={options.stopped ?? false}
        household={options.household ?? null}
      />
    </AppProviders>,
  );

// 見える文字（記号だけのボタンは [読み上げの名前]）。
const buttons = (html: string): string[] =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/gu)].map((match) => {
    const text = (match[2] ?? '').replace(/<[^>]+>/gu, '').trim();
    if (text !== '') return text;
    return `[${/aria-label="([^"]*)"/u.exec(match[1] ?? '')?.[1] ?? ''}]`;
  });

const roles = (html: string, role: string) =>
  [...html.matchAll(new RegExp(`role="${role}"[^>]*>(.*?)</p>`, 'gu'))].length;

test('the conversation has a labelled field, one primary send button and its headings', () => {
  const html = render([]);
  assert.match(html, /<h2[^>]*>会話<\/h2>/u);
  // 確認が必要な操作がなければ、確認待ちの欄も履歴も出さない（会話が主役。ADR 0213 の 2 段目）。
  assert.doesNotMatch(html, /確認待ち|操作の履歴/u);
  // 会話がないときは記号と短い題だけ（理由の文は書かない。ADR 0215）。
  assert.match(
    html,
    /<p data-empty="conversation"[^>]*><span aria-hidden="true"[^>]*><svg.*?<\/svg><\/span><span>まだ会話はありません<\/span><\/p>/u,
  );
  assert.match(html, /data-composer-state="ready"/u);
  // 入力欄の名前は読み上げにだけ出し、入力の例と送り方はプレースホルダーに入れる（欄の下の説明は出さない）。
  assert.match(html, /<label[^>]*sr-only[^>]*>話しかける<\/label>/u);
  assert.match(
    html,
    /<textarea[^>]*placeholder="例: 今日の予定を見せて（⌘ か Ctrl ＋ Enter でも送れます）"/u,
  );
  assert.match(html, /aria-keyshortcuts="Control\+Enter Meta\+Enter"/u);
  assert.doesNotMatch(html, /Ctrl か ⌘ を押しながら/u);
  assert.deepEqual(buttons(html), ['送る']);
  assert.equal([...html.matchAll(/button--primary/gu)].length, 1);
});

test('the conversation shows the history, a clarification label and no IDs', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    messages: [
      { id: 1, role: 'user', text: '用事を登録して', clarification: false },
      {
        id: 2,
        role: 'buddy',
        text: '用事の題名を教えてください。',
        clarification: true,
      },
    ],
  };
  const html = render([], { state });
  assert.match(html, /aria-label="会話の履歴"/u);
  assert.match(html, /あなた/u);
  assert.match(html, /Buddy（聞き返し）/u);
  assert.match(html, /用事の題名を教えてください。/u);
  assert.doesNotMatch(html, /00000000-0000-4000/u);
});

test('a household candidate from the last turn offers to open the household form; nothing is recorded yet', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    householdCandidate: {
      kind: 'draft',
      draft: {
        direction: 'expense',
        amount_yen: 1280,
        occurred_on: '2030-11-25',
        merchant: 'コンビニ',
        memo: null,
        payment: null,
      },
    },
  };
  const link = { canOpen: true, open: () => undefined };
  const html = render([], { state, household: link });
  assert.match(html, /aria-label="家計簿の記録の候補"/u);
  assert.match(
    html,
    /支出 1,280\u00a0円・コンビニ・11\u00a0月\u00a025\u00a0日/u,
  );
  assert.match(html, /まだ記録していません。/u);
  assert.deepEqual(buttons(html), ['閉じる', '家計簿の入力欄で開く', '送る']);
  // 送るボタンだけが primary（候補のボタンは secondary）。
  assert.equal([...html.matchAll(/button--primary/gu)].length, 1);
  // 家計簿を読めていない・別の記録を足している間は開けない。
  const blocked = render([], {
    state,
    household: { canOpen: false, open: () => undefined },
  });
  assert.match(blocked, /今は開けません/u);
  assert.match(
    blocked,
    /<button[^>]*disabled=""[^>]*>家計簿の入力欄で開く<\/button>/u,
  );
  // 家計簿の口がなければ出さない。
  assert.doesNotMatch(render([], { state }), /家計簿の記録の候補/u);
});

test('an income candidate is written as income and says it is recorded as income once added', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    householdCandidate: {
      kind: 'draft',
      draft: {
        direction: 'income',
        amount_yen: 250000,
        occurred_on: '2030-11-25',
        merchant: null,
        memo: '給料',
        payment: null,
      },
    },
  };
  const html = render([], {
    state,
    household: { canOpen: true, open: () => undefined },
  });
  assert.match(html, /収入 250,000\u00a0円・給料・11\u00a0月\u00a025\u00a0日/u);
  assert.match(
    html,
    /まだ記録していません。家計簿の入力欄で中身を確かめてから「足す」を押すと、収入として記録します。/u,
  );
  assert.doesNotMatch(html, /支出 250,000/u);
  assert.deepEqual(buttons(html), ['閉じる', '家計簿の入力欄で開く', '送る']);
});

test('an utterance with both spending and income says the direction is unclear and offers only closing', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    householdCandidate: { kind: 'unreadable', reason: 'direction_unclear' },
  };
  const html = render([], {
    state,
    household: { canOpen: true, open: () => undefined },
  });
  assert.match(
    html,
    /支出か収入かを決められないため、家計簿の記録の候補にしていません。/u,
  );
  assert.doesNotMatch(html, /direction_unclear/u);
  assert.deepEqual(buttons(html), ['閉じる', '送る']);
});

test('an unreadable household utterance says why and offers only closing', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    householdCandidate: { kind: 'unreadable', reason: 'foreign_currency' },
  };
  const html = render([], {
    state,
    household: { canOpen: true, open: () => undefined },
  });
  assert.match(html, /円以外の通貨の金額は家計簿の記録の候補にしていません。/u);
  assert.doesNotMatch(html, /foreign_currency/u);
  assert.deepEqual(buttons(html), ['閉じる', '送る']);
});

test('a waiting operation shows its state with a symbol, the confirm button and a more menu, and no resend', () => {
  const html = render([entry()]);
  assert.match(html, /<h2[^>]*>確認待ち（1\u00a0件）<\/h2>/u);
  assert.match(html, /用事の登録/u);
  assert.match(html, /<span[^>]*>○<\/span><span>承認待ち<\/span>/u);
  // 行の主な操作は「内容を確認」1 つ。取り消すは「…」のメニュー（DOM の試験で開いて確かめる）。
  assert.deepEqual(buttons(html), [
    '送る',
    '内容を確認',
    '[ほかの操作（用事の登録）]',
  ]);
  // 見えるボタンは短く、読み上げの名前に対象（操作の内容）を含める。
  assert.match(html, /aria-label="内容を確認（用事の登録）"/u);
  assert.match(html, /aria-label="ほかの操作（用事の登録）"/u);
  // 「内容を確認」がそのまま次の操作なので、承認を促す補足の文は出さない。
  assert.doesNotMatch(html, /内容を確かめてから承認してください。/u);
  assert.doesNotMatch(html, /再送|再試行|もう一度送る/u);
  assert.doesNotMatch(html, /content_hash|operation_id|state_revision/u);
});

test('an unknown result says it could not be confirmed, offers reconcile and never a resend', () => {
  const html = render([
    entry({ state: 'unknown_held', allowed_actions: ['reconcile'] }),
  ]);
  assert.match(html, /結果を確認できませんでした/u);
  // 送り直さないことは要点の文に残し、ボタンが何をするかは「詳しく」の中。
  assert.match(
    html,
    /<p class="text-sm leading-6 text-muted">実行されたかどうか分かりません。自動では送り直しません。<\/p>/u,
  );
  assert.match(html, /「結果を確かめる」を押すと、実行先の状態を確認します。/u);
  assert.deepEqual(buttons(html), ['送る', '結果を確かめる', '詳しく']);
  assert.doesNotMatch(html, /再送|再試行|送り直す/u);
  // 結果不明は確認待ちに出す（処理中ではない。操作の履歴は出さない）。
  assert.match(html, /確認待ち（1\u00a0件）/u);
  assert.doesNotMatch(html, /操作の履歴/u);
  // 状態の文言に理由のコード・API の名前が出ない。
  assert.doesNotMatch(html, /unknown_held|reconcil|dispatch/u);
});

test('a lost command shows a sentence and offers no button until the operation moves', () => {
  const html = render([entry({ delivery_unknown: true })]);
  assert.match(html, /依頼が届いたか確かめられていません/u);
  assert.match(
    html,
    />依頼が本体に届いたか分かりません。自動では送り直しません。<\/p>/u,
  );
  assert.match(html, /「状態を確かめる」を押すと、本体の今の状態を読み取って/u);
  // 読み取りだけで確かめるボタンだけ（命令の再送・取消・再試行は出さない。「…」のメニューもない）。
  assert.deepEqual(buttons(html), ['送る', '状態を確かめる', '詳しく']);
});

test('running and finished operations are folded into the history with their counts; finished ones are limited', () => {
  const html = render([
    entry({ ref: id(2), state: 'preparing', allowed_actions: ['cancel'] }),
    entry({ ref: id(3), state: 'reconciling', allowed_actions: ['reconcile'] }),
    ...[4, 5, 6, 7, 8, 9, 10].map((n) =>
      entry({
        ref: id(n),
        state: n === 4 ? 'succeeded' : 'cancelled',
        allowed_actions: [],
      }),
    ),
  ]);
  // 畳んだ履歴の見出しに件数（処理中 2 件・終わった 7 件。出していない分も数える）。開くまで中身は隠れている。
  const trigger =
    /<button[^>]*aria-expanded="false"[^>]*><span id="operation-history-heading"[^>]*>操作の履歴<\/span>(.*?)<\/button>/u.exec(
      html,
    );
  assert.ok(trigger);
  assert.match(trigger[1] ?? '', /処理中 2\u00a0件・終わった 7\u00a0件/u);
  assert.match(
    html,
    /role="group"[^>]*hidden=""[^>]*>.*<h4[^>]*>処理中<\/h4>/u,
  );
  assert.doesNotMatch(html, /確認待ち/u);
  assert.match(html, /実行を準備しています/u);
  assert.match(html, /結果を確認しています/u);
  assert.match(html, /<h4[^>]*>終わった操作<\/h4>/u);
  assert.match(html, /完了しました/u);
  assert.match(
    html,
    /ほか2\u00a0件の終わった操作は、ここには出していません。/u,
  );
});

test('the confirmation shows kind, account, target, before and after, and impact, with one primary approve button', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    preview: { ref: id(1), seq: 1, preview, approving: false },
  };
  const html = render([entry({ operation_kind: 'mail.labels.change' })], {
    state,
  });
  assert.match(html, /<h3[^>]*>変更の確認<\/h3>/u);
  // 確認は押した行の中に開く（一覧の上の離れた欄に出さない）。
  const row = /<li data-operation-row=""[^>]*>(.*?)<\/li><\/ul>/u.exec(html);
  assert.ok(row);
  assert.match(
    row[1] ?? '',
    /メールのラベルの変更.*data-preview=.*変更の確認/u,
  );
  assert.match(
    html,
    /<dt[^>]*>操作の種類<\/dt><dd[^>]*>メールのラベルの変更<\/dd>/u,
  );
  // アカウントの表示名と、対象のメールの件名・差出人・受信日時（内部の ID では見分けられない）。
  assert.match(
    html,
    /<dt[^>]*>アカウント<\/dt><dd[^>]*>user@example.com（模擬のメール）<\/dd>/u,
  );
  assert.match(html, /<dt[^>]*>対象のメール<\/dt>/u);
  assert.match(html, /来週の打ち合わせ/u);
  assert.match(html, /sato@example.com/u);
  assert.match(html, /2026-10-04T18:30:00\+09:00/u);
  assert.doesNotMatch(html, /mail-001/u);
  assert.match(html, /<caption[^>]*>変更の前後<\/caption>/u);
  assert.match(html, /<th[^>]*scope="row"[^>]*>付けるラベル<\/th>/u);
  assert.match(html, /付いていません/u);
  assert.match(html, /follow-up/u);
  assert.match(html, /<h4[^>]*>影響<\/h4>/u);
  assert.match(html, /メールは送りません。/u);
  assert.match(html, /取り消せるのは、実行の前だけです。/u);
  // 1 画面に primary は 1 つ: 確認を開いている間は「承認する」だけが primary で、「送る」は secondary。
  assert.equal([...html.matchAll(/button--primary/gu)].length, 1);
  assert.deepEqual(buttons(html), [
    '送る',
    '[ほかの操作（メールのラベルの変更）]',
    '閉じる',
    '承認する',
  ]);
  assert.match(html, /<button[^>]*button--primary[^>]*>承認する<\/button>/u);
  // 承認の注記は承認のボタンの説明（aria-describedby）に入れる（いつも見える段落にはしない）。
  const approve = /<button([^>]*)>承認する<\/button>/u.exec(html);
  const described = /aria-describedby="([^"]+)"/u.exec(approve?.[1] ?? '')?.[1];
  assert.ok(described);
  assert.match(
    html,
    new RegExp(
      `<p id="${described}" class="sr-only">「承認する」を押すと、確認のダイアログが開きます。そこで「承認する」を選ぶと、本体へ送ります。</p>`,
      'u',
    ),
  );
  // 確認の中身に、ID・hash・版は出ない。
  assert.doesNotMatch(
    html,
    /00000000-0000-4000-8000-000000000020|content_hash|preview_id/u,
  );
});

test('while main shows its own confirmation the approve button is disabled and says what to do', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    preview: { ref: id(1), seq: 1, preview, approving: true },
  };
  const html = render([entry({ operation_kind: 'mail.labels.change' })], {
    state,
  });
  assert.match(html, /確認のダイアログで、承認するか選んでください…/u);
  assert.match(html, /<button[^>]*disabled[^>]*>承認する<\/button>/u);
  assert.equal(roles(html, 'status') >= 1, true);
  assert.doesNotMatch(html, />閉じる</u);
});

test('a notice is shown under its row with a role, and a failure of sending is shown under the field', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    notices: { [id(1)]: { tone: 'warning', text: '取り消せませんでした。' } },
    turnNotice: {
      tone: 'warning',
      text: '発言を入力してください。',
      field: true,
    },
  };
  const html = render([entry()], { state });
  assert.match(html, /role="alert"[^>]*>.*取り消せませんでした。/u);
  assert.match(html, /発言を入力してください。/u);
  assert.match(html, /aria-invalid="true"/u);
  // 通信の失敗は入力の誤りではない: 欄は赤くせず、欄とは別の通知にする。
  const lost: WorkViewState = {
    ...INITIAL_WORK_STATE,
    draft: '今日の予定を見せて',
    turnNotice: {
      tone: 'warning',
      text: '発言が本体に届いたか確かめられませんでした。',
    },
  };
  const lostHtml = render([], { state: lost });
  assert.doesNotMatch(lostHtml, /aria-invalid="true"/u);
  assert.match(
    lostHtml,
    /role="alert"[^>]*>.*発言が本体に届いたか確かめられませんでした。/u,
  );
});

test('while the input is stopped the field stays but is disabled with a short word; cancel stays', () => {
  const html = render([entry()], { stopped: true });
  // 理由の文は出さない（停止の帯と状態帯が示す。ADR 0215）。
  assert.doesNotMatch(html, /発言と承認はできません/u);
  assert.match(html, /data-composer-state="stopped"/u);
  assert.match(html, /<textarea[^>]*placeholder="停止中"/u);
  assert.match(html, /<textarea[^>]*disabled=""/u);
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/u);
  // 承認の準備（内容を確認）は出さず、取り消すは「…」のメニューに残る（止まっていても取り消せる）。
  assert.doesNotMatch(html, /内容を確認/u);
  assert.deepEqual(buttons(html), ['送る', '[ほかの操作（用事の登録）]']);
});

test('while not connected the field stays disabled with a short word and no operation is shown', () => {
  const html = render([], { link: 'other' });
  assert.doesNotMatch(html, /発言と承認はできません/u);
  assert.match(html, /data-composer-state="disconnected"/u);
  assert.match(html, /<textarea[^>]*placeholder="本体待ち"/u);
  assert.match(html, /<textarea[^>]*disabled=""/u);
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/u);
  assert.doesNotMatch(html, /確認待ち/u);
  assert.deepEqual(buttons(html), ['送る']);
});

test('a notice of the operation whose confirmation is open is shown once, in the confirmation', () => {
  const text = '確認で「やめる」を選んだため、承認していません。';
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    preview: { ref: id(1), seq: 1, preview, approving: false },
    notices: { [id(1)]: { tone: 'warning', text } },
  };
  const html = render([entry({ operation_kind: 'mail.labels.change' })], {
    state,
  });
  assert.equal(html.split(text).length - 1, 1);
});

test('a not-executed operation offers retry; an unknown one never does', () => {
  const html = render([
    entry({ ref: id(2), state: 'not_executed', allowed_actions: ['retry'] }),
    entry({
      ref: id(3),
      state: 'unknown_held',
      allowed_actions: ['reconcile'],
    }),
  ]);
  const shown = buttons(html);
  // 結果不明の行は「結果を確かめる」だけ。実行されなかった行（履歴の中）は「再試行」。
  assert.deepEqual(shown.slice(0, 3), ['送る', '結果を確かめる', '詳しく']);
  assert.equal(shown.filter((name) => name === '再試行').length, 1);
  assert.equal(shown.at(-1), '再試行');
  assert.match(html, /変更は行われていません。「再試行」を押すと/u);
  const stopped = render(
    [entry({ ref: id(2), state: 'not_executed', allowed_actions: ['retry'] })],
    { stopped: true },
  );
  assert.doesNotMatch(stopped, />再試行</u);
});

test('a row is titled by its content and every button names its target for a screen reader', () => {
  const html = render([
    entry({ headline: '牛乳を買う', detail: '期限 2030-10-06' }),
    entry({
      ref: id(2),
      headline: '来週の打ち合わせ',
      detail: '付ける: follow-up',
      operation_kind: 'mail.labels.change',
      state: 'unknown_held',
      allowed_actions: ['reconcile'],
    }),
  ]);
  assert.match(html, />牛乳を買う<\/span>/u);
  assert.match(html, />用事の登録・期限 2030-10-06<\/span>/u);
  assert.match(html, />来週の打ち合わせ<\/span>/u);
  assert.match(html, /aria-label="内容を確認（牛乳を買う）"/u);
  assert.match(html, /aria-label="ほかの操作（牛乳を買う）"/u);
  assert.match(html, /aria-label="結果を確かめる（来週の打ち合わせ）"/u);
  // 見える文字の名前は短いまま。
  assert.deepEqual(buttons(html), [
    '送る',
    '内容を確認',
    '[ほかの操作（牛乳を買う）]',
    '結果を確かめる',
    '詳しく',
  ]);
});

test('guidance for an unknown result and for a lost command is body-sized text, not a small supplement', () => {
  const html = render([
    entry({ state: 'unknown_held', allowed_actions: ['reconcile'] }),
  ]);
  assert.match(
    html,
    /<div class="flex max-w-prose flex-col gap-0.5"><p class="text-sm leading-6 text-muted">実行されたかどうか分かりません。/u,
  );
  assert.match(html, /実行先の状態を確認します。変更は加えません。/u);
  assert.doesNotMatch(html, /text-xs[^>]*>実行されたかどうか/u);
});

test('the confirmation of a new draft keeps the body in its own full-width block and has no empty before column', () => {
  const draft: DesktopOperationPreview = {
    preview_ref: id(0x21),
    operation_kind: 'mail.draft.create',
    service: 'gmail',
    target: 'mail-004',
    fields: [
      { field: 'draft_to', values: ['sato@example.com'] },
      { field: 'draft_subject', values: ['Re: 来週の打ち合わせ'] },
      {
        field: 'draft_body',
        values: ['佐藤さん\n\nご連絡ありがとうございます。'],
      },
    ],
    account_label: 'user@example.com',
    target_detail: {
      subject: '来週の打ち合わせ',
      sender: 'sato@example.com',
      received_at: '2026-10-04T18:30:00+09:00',
    },
    approvable: true,
  };
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    preview: { ref: id(1), seq: 1, preview: draft, approving: false },
  };
  const html = render([entry({ operation_kind: 'mail.draft.create' })], {
    state,
  });
  // 保存先と返信元をはっきり出す。
  assert.match(
    html,
    /<dt[^>]*>下書きの保存先<\/dt><dd[^>]*>user@example.com（Gmail）<\/dd>/u,
  );
  assert.match(html, /<dt[^>]*>返信元のメール<\/dt>/u);
  assert.match(html, /<h4[^>]*>新しく作成する内容<\/h4>/u);
  // 新規作成は「変更前」の列を出さない。本文は表の外の全幅の欄に、通常の太さで出す。
  assert.doesNotMatch(html, />変更前</u);
  assert.match(
    html,
    /<h5[^>]*>本文<\/h5><p class="max-w-prose whitespace-pre-wrap[^"]*">佐藤さん/u,
  );
  assert.doesNotMatch(html, /font-semibold[^>]*>佐藤さん/u);
});

test('a confirmation that cannot identify the account or the mail offers no approve button', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    preview: {
      ref: id(1),
      seq: 1,
      preview: {
        ...preview,
        account_label: null,
        target_detail: null,
        approvable: false,
      },
      approving: false,
    },
  };
  const html = render([entry({ operation_kind: 'mail.labels.change' })], {
    state,
  });
  assert.match(html, /口座か対象のメールを確認できないため、承認できません。/u);
  assert.doesNotMatch(html, />承認する</u);
  // 承認の操作がないので、primary は「送る」に戻る（1 画面に primary は 1 つ）。
  assert.equal([...html.matchAll(/button--primary/gu)].length, 1);
  assert.match(html, /<button[^>]*button--primary[^>]*>送る<\/button>/u);
  assert.deepEqual(buttons(html), [
    '送る',
    '[ほかの操作（メールのラベルの変更）]',
    '閉じる',
  ]);
});

test('headings that receive focus are focusable but not in the tab order, and the latest answer is announced', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    messages: [
      { id: 1, role: 'user', text: '用事を登録して', clarification: false },
      {
        id: 2,
        role: 'buddy',
        text: '用事の題名を教えてください。',
        clarification: true,
      },
    ],
    preview: { ref: id(1), seq: 1, preview, approving: false },
  };
  const html = render([entry({ operation_kind: 'mail.labels.change' })], {
    state,
  });
  assert.match(html, /<h3 id="preview-heading" tabindex="-1"/u);
  assert.match(html, /<h2 id="attention-heading" tabindex="-1"/u);
  // 最新の追加分だけを読み上げる（履歴の全文ではない）。
  assert.match(
    html,
    /<p role="status" aria-live="polite" class="sr-only">用事の題名を教えてください。<\/p>/u,
  );
  assert.equal(html.split('role="status" aria-live="polite"').length - 1, 1);
});

test('the schedule answer says what was counted and what this screen cannot show', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    messages: [
      { id: 1, role: 'user', text: '今日の予定を見せて', clarification: false },
      {
        id: 2,
        role: 'buddy',
        text: '取得した予定は3\u00a0件です。この画面では、予定の件名と時刻はまだ表示できません。',
        clarification: false,
      },
    ],
  };
  const html = render([], { state });
  assert.match(
    html,
    /取得した予定は3\u00a0件です。この画面では、予定の件名と時刻はまだ表示できません。/u,
  );
  assert.doesNotMatch(html, /ここには出していません/u);
});

// UI-05 の段階 6（ADR 0189）: 保存モードが変わった区切りの行は、発言と別の形（区切り線と記号と文言）で履歴に入り、
// 「最新の回答」の読み上げに数えない。保存モードは入力欄の下の 1 行の小さなメニュー（ADR 0213 の決定 4）で、入力欄の上の
// 3 択は出さない。primary は「送る」の 1 つのまま。
const storageView = (mode: 'normal' | 'private') =>
  storageModeControlView({
    visibility: 'shown',
    lock_state: 'unlocked',
    stop_scope: 'none',
    input_permitted: true,
    io_epoch: '1',
    voice_state: null,
    hub_connection: 'connected',
    hub_last_confirmed_at: null,
    display_target: null,
    storage_mode: mode,
    budget_held: false,
    safety_stopped: false,
  });

test('storage boundaries appear as separator rows, not as replies, and the mode menu sits beside the send button', () => {
  const state: WorkViewState = {
    ...INITIAL_WORK_STATE,
    messages: [
      { id: 1, role: 'user', text: '今日の予定は？', clarification: false },
      {
        id: 2,
        role: 'buddy',
        text: '予定は 2\u00a0件です。',
        clarification: false,
      },
      {
        id: 3,
        role: 'boundary',
        text: 'ここから記録しない会話です。',
        clarification: false,
        mark: 'square',
      },
    ],
    nextId: 4,
  };
  const html = renderToStaticMarkup(
    <AppProviders>
      <WorkPanel
        state={state}
        actions={NO_ACTIONS}
        operations={[]}
        link="connected"
        stopped={false}
        segment="available"
        storage={{
          view: storageView('normal'),
          message: null,
          onChange: () => undefined,
        }}
      />
    </AppProviders>,
  );
  const boundary = /<li[^>]*data-boundary="square"[^>]*>(.*?)<\/li>/u.exec(
    html,
  );
  assert.ok(boundary);
  assert.match(boundary[1] ?? '', /■/u);
  assert.match(boundary[1] ?? '', /ここから記録しない会話です。/u);
  // 区切りの行には「あなた」「Buddy」の名札を付けない。
  assert.doesNotMatch(boundary[1] ?? '', /あなた|Buddy/u);
  // 最新の回答の読み上げは Buddy の発言のまま（区切りの行を読ませない）。
  assert.match(
    html,
    /<p role="status" aria-live="polite" class="sr-only">予定は 2\u00a0件です。<\/p>/u,
  );
  // 入力欄の上の 3 択はもう出さない。保存モードのメニューは入力欄の後ろ、「送る」の前の 1 行にある。
  assert.doesNotMatch(html, /data-storage-mode-control/u);
  const menu = html.indexOf('data-storage-mode-menu="normal"');
  assert(menu > html.indexOf('<textarea'));
  assert(menu < html.indexOf('>送る</button>'));
  assert.match(html, /aria-label="保存モード: 通常（7\u00a0日）（変える）"/u);
  assert.deepEqual(buttons(html), [
    '通常（7\u00a0日）',
    '[会話のほかの操作]',
    '送る',
  ]);
  assert.equal([...html.matchAll(/button--primary/gu)].length, 1);
  // 通常の間は記録しないの札も枠もない。
  assert.match(html, /data-composer="normal"/u);
  assert.doesNotMatch(html, /data-private-input-mark/u);
  assert.doesNotMatch(html, /ring-accent-soft-foreground/u);
});

test('while private the input shows the private mark above it and a coloured frame, and the menu does not repeat the mark', () => {
  const html = renderToStaticMarkup(
    <AppProviders>
      <WorkPanel
        state={INITIAL_WORK_STATE}
        actions={NO_ACTIONS}
        operations={[]}
        link="connected"
        stopped={false}
        segment="private"
        storage={{
          view: storageView('private'),
          message: '保存モードを切り替えられませんでした。',
          onChange: () => undefined,
        }}
      />
    </AppProviders>,
  );
  assert.match(html, /data-composer="private"/u);
  // 札（記号と文言。読み上げの名前「記録しないモード中」）は入力欄より前、枠は入力欄そのものに付く。
  const mark = html.indexOf('data-private-input-mark="on"');
  assert(mark > 0 && mark < html.indexOf('<textarea'));
  assert.match(html, /aria-label="記録しないモード中"/u);
  assert.match(
    html,
    /<textarea[^>]*class="[^"]*border-accent-soft-foreground ring-1 ring-accent-soft-foreground/u,
  );
  // 会話の欄の中の記録しないの札は 1 つだけ（メニューのボタンは「保存モード」とだけ出し、今の値は読み上げの名前に入れる）。
  assert.equal(html.split('data-private-mark="on"').length - 1, 1);
  assert.match(html, /aria-label="保存モード: 記録しない（変える）"/u);
  assert.equal(buttons(html)[0], '保存モード');
  // 切り替えの拒否の文言は、入力欄の下の 1 行のすぐ下に alert で出す。
  assert.match(
    html,
    /role="alert"[^>]*>.*保存モードを切り替えられませんでした。/u,
  );
});

test('the attention section counts the private confirmations it holds and shows them before the operations', () => {
  const draw = (
    operations: readonly DesktopOperationEntry[],
    count: number,
    shown: boolean,
  ) =>
    renderToStaticMarkup(
      <AppProviders>
        <WorkPanel
          state={INITIAL_WORK_STATE}
          actions={NO_ACTIONS}
          operations={operations}
          link="connected"
          stopped={false}
          privateAttention={{
            count,
            shown,
            node: <div data-testid="private-slot">記録しない会話の確認</div>,
          }}
        />
      </AppProviders>,
    );
  const html = draw([entry()], 2, true);
  assert.match(html, /<h2[^>]*>確認待ち（3\u00a0件）<\/h2>/u);
  const slot = html.indexOf('data-testid="private-slot"');
  assert(slot > html.indexOf('確認待ち（3'));
  assert(slot < html.indexOf('aria-label="確認待ち"'));
  // 操作がなくても、記録しない会話の確認（か最後の結果）があれば欄を出す。出す物がなければ出さない。
  const only = draw([], 0, true);
  assert.match(only, /<h2[^>]*>確認待ち<\/h2>/u);
  assert.match(only, /data-testid="private-slot"/u);
  assert.doesNotMatch(draw([], 0, false), /確認待ち|private-slot/u);
});
