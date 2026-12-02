// B11 の統合のケース（気づき、Issue #23・#271・#283、ADR 0217）。本物の Core（b11-world.mjs）に模擬の Google をつなぎ、
// 予定の重複の候補の生成 → 一覧 → 根拠の取り直し（有効・削除・取得範囲外・取り直せない）→ 再同期・再接続で二重に作らない →
// スヌーズの後の再通知を 1 回 → 再起動の後も二度出さない → 記録しない会話の間は作らない → 忘却での物理削除 → 保持の定期の
// 掃除（ADR 0216）を通す。
//
// 観測は、候補の行（SQL で直接読む: どの予定の組か・状態・初回取り込み・題の封筒・根拠を取り直す先の数）・配信の記録・端末の
// 購読（WSS）が受けた気づきの知らせの数・経路の応答・模擬の Google の受信の記録・合成の目印（予定の題・本文・場所・参加者・
// トークン・口座のアドレス・予定の ID・口座の ID）が DB・WAL・ログ・一覧の応答のどこにあったか。期待値は b11-expectations.json
// の手書きの値だけで、実装の関数から作らない（ADR 0073・0116・0117・0119・0120・0130・0194・0196・0201・0207・0216 の規則
// から手で導いた）。
import assert from 'node:assert/strict';
import { deleteForgetNode } from '../../packages/storage/dist/index.js';
import {
  DAY,
  HOUR,
  MINUTE,
  countOf,
  filesUnder,
  residueLabels,
  syntheticEvent,
  withDb,
} from './b11-support.mjs';
import { SCREEN, openWorld } from './b11-world.mjs';

// 予定の置き場所（基準の時刻 T0 からのずれ）。A と B、D と E が 30 分重なる。C は重ならない。
const SLOTS = {
  A: [0, HOUR],
  B: [30 * MINUTE, 2 * HOUR],
  C: [DAY, DAY + HOUR],
  D: [2 * DAY, 2 * DAY + HOUR],
  E: [2 * DAY + 30 * MINUTE, 2 * DAY + 2 * HOUR],
};

// --- 世界の準備 ---

// 基準の時刻（実時刻の 2 日後の正時）。予定はすべて今後 90 日の窓の中で、まだ始まっていない。
function baseTime(w) {
  w.T0 ??= Math.floor(Date.now() / HOUR) * HOUR + 2 * DAY;
  return w.T0;
}

function putEvents(w, labels) {
  const T0 = baseTime(w);
  for (const label of labels) {
    const [start, end] = SLOTS[label];
    const id = w.eventId(label);
    w.google.state.events.set(
      id,
      syntheticEvent({ id, start: T0 + start, end: T0 + end, m: w.m, label }),
    );
  }
}

const removeEvent = (w, label) =>
  w.google.state.events.delete(w.eventId(label));

// 接続して、カレンダー（primary）を選ぶ。OAuth の初期の取得対象はカレンダーを選ばない（ADR 0144）ので、本人の選択の経路で選ぶ。
async function connect(w) {
  await w.start();
  const callback = await w.authorize();
  assert.equal(callback, 200);
  return w.setCalendars(['primary']);
}

// 最初の同期（取得集合の世代 1）を C だけで済ませ、A と B を足した 2 回目の同期で予定の重複の候補を作る（初回取り込みでない
// ので OS 通知の判定に乗る）。OS 通知は入にし、取り込みの前に端末の購読を開く。
async function newOverlap(w, { alerts = true } = {}) {
  const connectionId = await connect(w);
  if (alerts) await w.alertsOn();
  putEvents(w, ['C']);
  await w.restart();
  await w.syncIdle();
  await w.google.waitCount('list_intake', 1);
  await w.settle(200);
  putEvents(w, ['A', 'B']);
  const stream = await resyncWithStream(w, { created: true });
  return { connectionId, stream };
}

// Core を起動し直して同期をやり直す（起動の直後の全量照合）。取り込みの読み取りは端末の購読を開くまで保留する。
// created: 取り込みが作成・解決をする（件数のログが出る）ときは、そのログまで待つ。しないときは短く待つ。
async function resyncWithStream(w, { created }) {
  const release = w.google.holdIntake();
  const intakes = w.google.count('list_intake');
  await w.restart();
  const stream = await w.openStream();
  release();
  await w.syncIdle({ waitIntake: created });
  await w.google.waitCount('list_intake', intakes + 1);
  if (!created) await w.settle(400);
  return stream;
}

// --- 観測 ---

// 予定の ID から組のラベル（A・B…）へ。
function labelOf(w, eventId) {
  return eventId.startsWith(w.m.event_id)
    ? eventId.slice(w.m.event_id.length).toUpperCase()
    : `?${eventId}`;
}

// 候補の行（作った順）。pair は由来の予定の組、title は題の封筒があるか、locations は根拠を取り直す先の数。
function candidatesOf(w) {
  return withDb(w.dataDir, (db) =>
    db
      .prepare(
        "SELECT c.candidate_id, c.kind, c.state, c.initial_import, c.title_blob_id IS NOT NULL AS title, c.notification_key, (SELECT count(*) FROM candidate_origin_locations l WHERE l.candidate_id = c.candidate_id) AS locations, (SELECT group_concat(d.source_id, ',') FROM derivations d WHERE d.artifact_kind = 'notification_candidate' AND d.artifact_id = c.candidate_id) AS sources FROM notification_candidates c ORDER BY c.created_at, c.candidate_id",
      )
      .all()
      .map((row) => ({
        id: row.candidate_id,
        key: row.notification_key,
        pair: (row.sources ?? '')
          .split(',')
          .filter((s) => s !== '')
          .map((s) => labelOf(w, s))
          .sort()
          .join(''),
        kind: row.kind,
        state: row.state,
        initial_import: row.initial_import === 1,
        title: row.title === 1,
        locations: row.locations,
      })),
  );
}

const rowsOf = (w) =>
  candidatesOf(w).map((row) => [
    row.pair,
    row.kind,
    row.state,
    row.initial_import,
    row.title,
    row.locations,
  ]);

// 配信の記録（[組, 再通知か, 状態]。記録の順）。
function deliveriesOf(w) {
  const pairs = new Map(candidatesOf(w).map((row) => [row.key, row.pair]));
  return withDb(w.dataDir, (db) =>
    db
      .prepare(
        "SELECT notification_key, reminder_id <> '' AS reminder, status FROM deliveries ORDER BY intent_at, delivery_id",
      )
      .all()
      .map((row) => [
        pairs.get(row.notification_key) ?? '?',
        row.reminder === 1,
        row.status,
      ]),
  );
}

// 端末の購読が受けた気づきの知らせの数（alert_count）の並び。
const noticesOf = (stream) =>
  stream.messages
    .filter(
      (message) =>
        message.type === 'notice' &&
        message.notice?.['schema'] === 'buddy.candidate-notice.v1',
    )
    .map((message) => message.notice['alert_count']);

// 模擬の Google の受信の数（種類ごと）と、トークンが合わない要求の数。
function requestsOf(w, { sync = true } = {}) {
  const count = (kind) => w.google.count(kind);
  return {
    ...(sync ? { list_sync: count('list_sync') } : {}),
    list_intake: count('list_intake'),
    event_get: count('event_get'),
    gmail: count('gmail'),
    other: count('other') + count('list_other'),
  };
}

const credentialMismatches = (w) =>
  w.google.receipts.filter(
    (receipt) =>
      receipt.authorization !== `Bearer ${w.m.access_token}` ||
      receipt.host !== 'www.googleapis.com',
  ).length;

// 目印を探す。stored はデータディレクトリ（DB・WAL・状態ファイル。呼ぶたびに足し合わせる）、logs は Core のログ、
// responses は試験が受けた一覧の応答。
function residueOf(w, previous = [], responses = []) {
  const stored = new Set([
    ...previous,
    ...residueLabels(filesUnder(w.dataDir, 'data'), w.m),
  ]);
  return {
    stored: [...stored].sort(),
    logs: residueLabels({ logs: { text: w.logs.join('\n') } }, w.m),
    responses: residueLabels(
      Object.fromEntries(responses.map((text, i) => [`r${i}`, { text }])),
      w.m,
    ),
  };
}

// 状態の変更（本人の画面操作）。
const changeState = (w, id, event, expected, snoozeUntil = null) =>
  w.send(
    'POST',
    `/v1/candidates/${id}/state`,
    { event, expected_state: expected, snooze_until: snoozeUntil },
    SCREEN,
  );

// 根拠の取り直し（「根拠を見る」）。応答の引用を予定のラベルに直す。
async function evidenceOf(w, id) {
  const response = await w.send('POST', `/v1/candidates/${id}/evidence`, {});
  const sources = response.json?.['sources'];
  return {
    status: response.status,
    code: response.status === 200 ? null : (response.json?.['code'] ?? null),
    quotes: Array.isArray(sources)
      ? sources.map((source) => {
          const label = labelOf(w, String(source.source_id));
          return source.quote ===
            `合成の予定${label} ${w.m.summary}${label.toLowerCase()}`
            ? label
            : `?${label}`;
        })
      : null,
    unread: response.json?.['unread'] ?? null,
    excerpt: response.json?.['excerpt'] ?? null,
    text: response.text,
  };
}

// 応答の本文（引用を含む）を除いた観測（期待値に引用の文字列を入れない）。
const withoutText = (evidence) => {
  const rest = { ...evidence };
  delete rest.text;
  return rest;
};

// 定期の掃除（ADR 0216）を 1 回進める: 時計を進めて定期の確認を呼び、掃除と追いの処理（時間による遷移）の終わりを待つ。
async function periodicSweep(w, advanceMs) {
  w.clock.advance(advanceMs);
  w.handle.retention.tick();
  await w.handle.retention.idle();
  await w.handle.retention.drain();
}

async function finish(w, checked, extra = {}) {
  const dbVersion = String(w.handle.store.schemaVersion);
  let residue = residueOf(w, [], extra.responses ?? []);
  await w.stop();
  residue = residueOf(w, residue.stored, extra.responses ?? []);
  return {
    checked: {
      ...checked,
      requests: requestsOf(w, { sync: extra.sync ?? true }),
      credential_mismatches: credentialMismatches(w),
      residue,
    },
    db_version: dbVersion,
  };
}

// --- ケース ---

// 1. 最初の同期で見つけた重複は初回取り込み: 候補を 1 件作り、一覧にだけ載せて OS 通知を出さない（ADR 0117・0194）。一覧は
//    表示順・状態の数・本人のタイムゾーンを返し、題は時刻だけの定型で予定の題を含まない。一覧の後ろの根拠の再確認（ADR
//    0201）は提供元を 1 回ずつ読み、状態を変えない。
async function initialImport() {
  const w = await openWorld();
  try {
    await connect(w);
    await w.alertsOn();
    putEvents(w, ['A', 'B']);
    const stream = await resyncWithStream(w, { created: true });
    const listed = await w.get('/v1/candidates');
    // 一覧の後ろで根拠の再確認が回る（初めての一覧の要求）。2 つの予定を読み終えるまで待つ。
    await w.google.waitCount('event_get', 2);
    await w.settle(300);
    const items = listed.json?.['candidates'] ?? [];
    const checked = {
      list: {
        status: listed.status,
        kinds: items.map((item) => [
          item.kind,
          item.state,
          item.initial_import,
        ]),
        counts: listed.json?.['counts'] ?? null,
        zone: listed.json?.['zone'] ?? null,
        title_is_time_only: items.every((item) =>
          /^予定の重複：\d{1,2}\/\d{1,2} \d{2}:\d{2}–\d{2}:\d{2}$/u.test(
            item.title,
          ),
        ),
      },
      candidates: rowsOf(w),
      deliveries: deliveriesOf(w),
      notices: noticesOf(stream),
    };
    return finish(w, checked, { responses: [listed.text] });
  } finally {
    await w.close();
  }
}

// 2. 2 回目の同期で見つけた重複: 候補を 1 件作り、OS 通知の知らせ（数 1）を開いている購読へ 1 回送り、配信を記録する
//    （ADR 0196）。
async function newOverlapAlerted() {
  const w = await openWorld();
  try {
    const { stream } = await newOverlap(w);
    await stream.waitFor(
      (messages) => messages.length > 0 && noticesOf(stream).length >= 1,
      'alert',
    );
    await w.settle(200);
    return finish(w, {
      candidates: rowsOf(w),
      deliveries: deliveriesOf(w),
      notices: noticesOf(stream),
    });
  } finally {
    await w.close();
  }
}

// 3. 再同期（Core の起動し直しの全量照合）で同じ重複を二重に作らず、知らせも出し直さない。目印として別の重複（D と E）を
//    足した回は、その 1 件だけを作って知らせる。変化の無い再同期は何も作らない。
async function resyncNoDuplicate() {
  const w = await openWorld();
  try {
    const { stream: first } = await newOverlap(w);
    await first.waitFor(() => noticesOf(first).length >= 1, 'first alert');
    putEvents(w, ['D', 'E']);
    const second = await resyncWithStream(w, { created: true });
    await second.waitFor(() => noticesOf(second).length >= 1, 'second alert');
    await w.settle(200);
    const afterSentinel = {
      candidates: rowsOf(w),
      notices: noticesOf(second),
    };
    const third = await resyncWithStream(w, { created: false });
    const checked = {
      first_notices: noticesOf(first),
      after_sentinel: afterSentinel,
      unchanged_resync: {
        candidates: rowsOf(w),
        notices: noticesOf(third),
      },
      deliveries: deliveriesOf(w),
    };
    return finish(w, checked);
  } finally {
    await w.close();
  }
}

// 4. 再接続で二重に作らない: (a) 端末の購読を張り直しても知らせは出し直さない、(b) 同じ口座の再認可（接続はそのまま）の後の
//    同期も作らない、(c) 切断して作り直した接続（新しい接続 ID・取得集合）の同期も同じ識別子の候補を作らない。前の接続を
//    控えた候補は、根拠を取り直すと取得範囲外（切断）で resolved になる（ADR 0201）。
async function reconnectNoDuplicate() {
  const w = await openWorld();
  try {
    const { connectionId, stream } = await newOverlap(w);
    await stream.waitFor(() => noticesOf(stream).length >= 1, 'alert');
    await w.closeStreams();
    const reopened = await w.openStream();
    await w.settle(300);
    const resubscribed = noticesOf(reopened);
    // (b) 同じ口座の再認可。
    const reauthorized = await w.authorize();
    const sameConnection = (
      await w.get('/v1/connections')
    ).json.connections.map((item) => [
      item.connection_id === connectionId,
      item.status,
    ]);
    const afterReauth = await resyncWithStream(w, { created: false });
    const reauth = {
      callback: reauthorized,
      connections: sameConnection,
      candidates: rowsOf(w),
      notices: noticesOf(afterReauth),
    };
    // (c) 切断して作り直す。
    const disconnected = await w.disconnect(connectionId);
    const recreated = await w.authorize();
    const newConnection = await w.setCalendars(['primary']);
    const afterRecreate = await resyncWithStream(w, { created: false });
    const recreate = {
      disconnect: disconnected.status,
      callback: recreated,
      new_connection_id: newConnection !== connectionId,
      candidates: rowsOf(w),
      notices: noticesOf(afterRecreate),
    };
    const [old] = candidatesOf(w);
    const evidence = withoutText(await evidenceOf(w, old.id));
    return finish(w, {
      resubscribed,
      reauth,
      recreate,
      old_candidate_evidence: evidence,
      candidates: rowsOf(w),
      deliveries: deliveriesOf(w),
    });
  } finally {
    await w.close();
  }
}

// 5. 根拠を見る（有効）: 控えたカレンダーと予定を 1 件ずつ読み直し、2 つの予定の題を引用として応答に載せる。状態は変えず、
//    引用（予定の題）は DB・ログに残さない（ADR 0201）。
async function evidenceValid() {
  const w = await openWorld();
  try {
    await newOverlap(w, { alerts: false });
    const [candidate] = candidatesOf(w);
    const evidence = await evidenceOf(w, candidate.id);
    return finish(w, {
      evidence: withoutText(evidence),
      // 応答には予定の題（引用）と予定の ID が載る（陽性の対照。保存には残らないことを residue で見る）。
      evidence_response_markers: residueLabels(
        { response: { text: evidence.text } },
        w.m,
      ),
      candidates: rowsOf(w),
    });
  } finally {
    await w.close();
  }
}

// 6. 根拠を見る（提供元で削除）: 予定が 404 なら削除として resolved（409）。その後の再同期で、予定が戻っても同じ識別子の
//    候補を作り直さない（ADR 0194: 状態によらず作らない）。
async function evidenceDeleted() {
  const w = await openWorld();
  try {
    await newOverlap(w, { alerts: false });
    const [candidate] = candidatesOf(w);
    w.google.state.getStatus.set(w.eventId('B'), 404);
    removeEvent(w, 'B');
    const evidence = withoutText(await evidenceOf(w, candidate.id));
    const afterEvidence = rowsOf(w);
    // B が戻った（提供元で戻した）同期。重複は前と同じ識別子で、作り直さない。
    w.google.state.getStatus.delete(w.eventId('B'));
    putEvents(w, ['B']);
    await resyncWithStream(w, { created: false });
    return finish(w, {
      evidence,
      after_evidence: afterEvidence,
      after_restored_resync: rowsOf(w),
    });
  } finally {
    await w.close();
  }
}

// 7. 根拠を見る（取得範囲外）: 本人がカレンダーの選択を外したら、提供元を読まずに resolved（409）。
async function evidenceOutOfScope() {
  const w = await openWorld();
  try {
    await newOverlap(w, { alerts: false });
    const [candidate] = candidatesOf(w);
    await w.setCalendars([]);
    const evidence = withoutText(await evidenceOf(w, candidate.id));
    return finish(w, { evidence, candidates: rowsOf(w) });
  } finally {
    await w.close();
  }
}

// 8. 根拠を取り直せない: 提供元の拒否（403）と記録しない会話の間は、状態を変えず 503（未確認・保留）。記録しない会話の間は
//    提供元を読まない（ADR 0201 の U680）。
async function evidenceUnconfirmed() {
  const w = await openWorld();
  try {
    await newOverlap(w, { alerts: false });
    const [candidate] = candidatesOf(w);
    w.google.state.getStatus.set(w.eventId('B'), 403);
    const refused = withoutText(await evidenceOf(w, candidate.id));
    const readsAfterRefused = w.google.count('event_get');
    w.google.state.getStatus.delete(w.eventId('B'));
    const entered = await w.send(
      'POST',
      '/v1/stream/storage-mode',
      { storage_mode: 'private' },
      SCREEN,
    );
    const during = withoutText(await evidenceOf(w, candidate.id));
    const readsDuring = w.google.count('event_get') - readsAfterRefused;
    const left = await w.send(
      'POST',
      '/v1/stream/storage-mode',
      { storage_mode: 'normal' },
      SCREEN,
    );
    const after = withoutText(await evidenceOf(w, candidate.id));
    return finish(w, {
      provider_refused: refused,
      reads_after_refused: readsAfterRefused,
      private: {
        enter: entered.status,
        evidence: during,
        provider_reads: readsDuring,
        leave: left.status,
      },
      after_private: { status: after.status, quotes: after.quotes },
      candidates: rowsOf(w),
    });
  } finally {
    await w.close();
  }
}

// 9. スヌーズの後の再通知: 本人が 10 分後にスヌーズし、期限を過ぎた定期の掃除の後（一覧を開かない）に new へ戻り、根拠を
//    取り直せたので再通知を 1 回だけ出す（ADR 0207）。次の定期の掃除・Core の起動し直しの後も二度出さない。
async function snoozeReminderOnce() {
  const w = await openWorld();
  try {
    const { stream } = await newOverlap(w);
    await stream.waitFor(() => noticesOf(stream).length >= 1, 'alert');
    const [candidate] = candidatesOf(w);
    const until = new Date(
      w.clock.core().getTime() + 10 * MINUTE,
    ).toISOString();
    const snoozed = await changeState(w, candidate.id, 'snooze', 'new', until);
    await stream.waitFor(() => noticesOf(stream).length >= 2, 'snooze count');
    const readsBefore = w.google.count('event_get');
    await periodicSweep(w, 11 * MINUTE);
    await stream.waitFor(() => noticesOf(stream).length >= 3, 'reminder');
    const first = {
      state: candidatesOf(w)[0].state,
      notices: noticesOf(stream),
      provider_reads: w.google.count('event_get') - readsBefore,
    };
    await periodicSweep(w, 6 * MINUTE);
    await w.settle(300);
    const again = { notices: noticesOf(stream) };
    await w.restart();
    const afterRestart = await w.openStream();
    await periodicSweep(w, 6 * MINUTE);
    await w.settle(300);
    return finish(w, {
      snooze: snoozed.status,
      after_snooze_end: first,
      next_sweep: again,
      after_restart: { notices: noticesOf(afterRestart) },
      candidates: rowsOf(w),
      deliveries: deliveriesOf(w),
    });
  } finally {
    await w.close();
  }
}

// 10. 記録しない会話の間は作らない: 記録しない会話の間に重複が現れても、取り込みは予定を読まず候補を作らない。出た後の同期で
//     1 回だけ作る（ADR 0194 の U540）。この世界だけ同期の周期を短くし、起動し直さずに同期を回す。
async function privateConversation() {
  const w = await openWorld({ pollIntervalMs: 250 });
  try {
    await connect(w);
    putEvents(w, ['C']);
    await w.restart();
    await w.syncIdle();
    await w.google.waitCount('list_intake', 1);
    await w.settle(200);
    const entered = await w.send(
      'POST',
      '/v1/stream/storage-mode',
      { storage_mode: 'private' },
      SCREEN,
    );
    const intakesBefore = w.google.count('list_intake');
    putEvents(w, ['A', 'B']);
    // 重複を足した後の同期が 2 回以上回るまで待つ（差分のある公開と、その後の公開）。
    const syncs = w.google.count('list_sync');
    await w.google.waitCount('list_sync', syncs + 3);
    await w.settle(300);
    const during = {
      enter: entered.status,
      candidates: rowsOf(w),
      intake_reads: w.google.count('list_intake') - intakesBefore,
    };
    const left = await w.send(
      'POST',
      '/v1/stream/storage-mode',
      { storage_mode: 'normal' },
      SCREEN,
    );
    await w.waitLog((line) =>
      line.startsWith('予定の重複の気づきを取り込みました（作成 1 件'),
    );
    await w.google.waitCount('list_sync', w.google.count('list_sync') + 3);
    await w.settle(300);
    return finish(
      w,
      {
        during,
        after: {
          leave: left.status,
          candidates: rowsOf(w),
          intake_reads: w.google.count('list_intake') - intakesBefore,
        },
      },
      { sync: false },
    );
  } finally {
    await w.close();
  }
}

// 11. 忘却での物理削除: 忘却の適用（forget.apply）と期限の削除が候補の節点に使う種類ごとの物理削除（保存層の
//     deleteForgetNode）で、候補の行・題の封筒・根拠を取り直す先・配信の記録が消える（由来の辺は forget.apply が同じ
//     transaction の別の命令で消すもので、この関数は消さない）。製品の忘却の入口は記憶だけで、予定の元情報は本文を保存しない
//     ので予定から記憶を作れず、予定の重複の候補は忘却の閉包に入らない（U948）。そのため、Core を止めて DB の写しに直接
//     この関数を呼ぶ。起動し直した後の根拠の経路は 422。予定が提供元に残っていれば、次の同期の取り込みは同じ重複の候補を
//     作り直す（U548 の未決。忘れた元情報の再取り込みを止める照合が無い）。
async function forgetPhysicalDelete() {
  const w = await openWorld();
  try {
    const { stream } = await newOverlap(w);
    await stream.waitFor(() => noticesOf(stream).length >= 1, 'alert');
    const [candidate] = candidatesOf(w);
    const titleBlob = countOf(
      w.dataDir,
      'SELECT count(*) FROM sealed_blobs WHERE blob_id = (SELECT title_blob_id FROM notification_candidates WHERE candidate_id = ?)',
      candidate.id,
    );
    await w.stop();
    const removed = withDb(w.dataDir, (db) =>
      deleteForgetNode(db, {
        kind: 'notification_candidate',
        id: candidate.id,
      }),
    );
    const count = (sql, value) => countOf(w.dataDir, sql, value);
    const left = {
      candidates: count(
        'SELECT count(*) FROM notification_candidates WHERE candidate_id = ?',
        candidate.id,
      ),
      locations: count(
        'SELECT count(*) FROM candidate_origin_locations WHERE candidate_id = ?',
        candidate.id,
      ),
      derivations: count(
        "SELECT count(*) FROM derivations WHERE artifact_kind = 'notification_candidate' AND artifact_id = ?",
        candidate.id,
      ),
      deliveries: count(
        'SELECT count(*) FROM deliveries WHERE notification_key = ?',
        candidate.key,
      ),
      sealed_blobs: count(
        "SELECT count(*) FROM sealed_blobs WHERE owner_table = 'notification_candidates' AND owner_id = ?",
        candidate.id,
      ),
    };
    const release = w.google.holdIntake();
    const intakes = w.google.count('list_intake');
    await w.start();
    const evidence = withoutText(await evidenceOf(w, candidate.id));
    release();
    await w.syncIdle({ waitIntake: true });
    await w.google.waitCount('list_intake', intakes + 1);
    return finish(w, {
      title_blob_before: titleBlob,
      removed,
      left,
      evidence_after_forget: evidence,
      after_resync: {
        candidates: rowsOf(w),
        same_key: candidatesOf(w).map((row) => row.key === candidate.key),
      },
    });
  } finally {
    await w.close();
  }
}

// 12. 保持の定期の掃除（ADR 0216）: 一覧を開かずに、(a) 期限を過ぎた活動中の候補は定期の掃除の後に resolved、(b) 閉じた
//     候補の題は閉じてから 7 日で消え行は残り、97 日で行・由来・取り直す先・配信の記録が消える。定期の掃除は提供元を読まない。
async function retentionPeriodic() {
  const w = await openWorld();
  try {
    const { stream } = await newOverlap(w);
    await stream.waitFor(() => noticesOf(stream).length >= 1, 'alert');
    putEvents(w, ['D', 'E']);
    const second = await resyncWithStream(w, { created: true });
    await second.waitFor(() => noticesOf(second).length >= 1, 'second alert');
    await w.closeStreams();
    const [ab] = candidatesOf(w);
    const dismissed = await changeState(w, ab.id, 'dismiss', 'new');
    const readsBefore = requestsOf(w);
    // A・B を閉じてから 7 日と 1 分。D・E の期限（T0 + 2 日）も過ぎる。
    await periodicSweep(w, 7 * DAY + MINUTE);
    const week = rowsOf(w);
    // A・B を閉じてから 97 日と 1 分（D・E は閉じてから 90 日）。
    await periodicSweep(w, 90 * DAY);
    const quarter = {
      candidates: rowsOf(w),
      ab_rows: {
        locations: countOf(
          w.dataDir,
          'SELECT count(*) FROM candidate_origin_locations WHERE candidate_id = ?',
          ab.id,
        ),
        derivations: countOf(
          w.dataDir,
          "SELECT count(*) FROM derivations WHERE artifact_kind = 'notification_candidate' AND artifact_id = ?",
          ab.id,
        ),
        deliveries: countOf(
          w.dataDir,
          'SELECT count(*) FROM deliveries WHERE notification_key = ?',
          ab.key,
        ),
      },
    };
    const readsAfter = requestsOf(w);
    return finish(w, {
      dismiss: dismissed.status,
      after_7_days: week,
      after_97_days: quarter,
      provider_reads_during_sweeps:
        readsAfter.event_get -
        readsBefore.event_get +
        readsAfter.list_intake -
        readsBefore.list_intake +
        readsAfter.list_sync -
        readsBefore.list_sync,
    });
  } finally {
    await w.close();
  }
}

const CASES = {
  'B11-initial-import-listed': initialImport,
  'B11-new-overlap-alerted-once': newOverlapAlerted,
  'B11-resync-no-duplicate': resyncNoDuplicate,
  'B11-reconnect-no-duplicate': reconnectNoDuplicate,
  'B11-evidence-valid': evidenceValid,
  'B11-evidence-deleted': evidenceDeleted,
  'B11-evidence-out-of-scope': evidenceOutOfScope,
  'B11-evidence-unconfirmed': evidenceUnconfirmed,
  'B11-snooze-reminder-once': snoozeReminderOnce,
  'B11-private-conversation': privateConversation,
  'B11-forget-physical-delete': forgetPhysicalDelete,
  'B11-retention-periodic': retentionPeriodic,
};

export const caseIds = () => Object.keys(CASES);

// 1 回分を実行する（期待値との突き合わせは runCase）。
export async function observeCase(id) {
  const run = CASES[id];
  assert(run !== undefined, `未登録のケース: ${id}`);
  return run();
}

// 1 回分を実行し、手書きの期待値と突き合わせる。観測（checked）と、証拠の記録に使う数を返す。
export async function runCase(spec) {
  const result = await observeCase(spec.id);
  assert.deepEqual(result.checked, spec.expected, spec.id);
  const requests = result.checked.requests;
  return {
    checked: result.checked,
    db_version: result.db_version,
    provider_requests: Object.values(requests).reduce((a, b) => a + b, 0),
    final_state: finalStateOf(result.checked),
  };
}

// 証拠の final_state（最後に観測した候補の状態の並び。候補が無ければ none）。
function finalStateOf(checked) {
  const rows =
    checked.candidates ??
    checked.after_resync?.candidates ??
    checked.after_97_days?.candidates ??
    checked.after?.candidates ??
    checked.unchanged_resync?.candidates ??
    [];
  return rows.length === 0 ? 'none' : rows.map((row) => row[2]).join(',');
}
