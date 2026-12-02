// B11 の統合の世界（ADR 0217）。本物の Core（startCore: 発言と気づきの HTTPS の経路・WSS の購読・OAuth の接続の作成と
// ループバックの戻り先・同期の走査と周期の起動・予定の重複の取り込み・根拠の取り直し・気づきの OS 通知の判定・保存期限の
// 掃除・DB worker）を一時ディレクトリで起動し、模擬の Google（b11-support.mjs）へつなぐ。Core の起動し直し・端末の購読の
// 張り直し・時計を進めることを、ケース（b11-cases.mjs）から呼べる形にする。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { startCore } from '../../apps/core/dist/core.js';
import {
  insertDevice,
  pinnedRequest,
} from '../../apps/core/dist/api-test-support.js';
import { openStream } from '../../apps/core/dist/event-test-support.js';
import { TLS_CERTIFICATE_FILE } from '../../apps/core/dist/tls-identity.js';
import {
  CALENDAR_ID,
  CALENDAR_FUTURE_DAYS,
  CALENDAR_PAST_DAYS,
  SyntheticOAuthPort,
  clocks,
  coreOptions,
  createMockOAuthTokenStore,
  createMockTlsKeyStore,
  letters,
  marker,
  prepareDataDir,
  removeBase,
  startGoogle,
} from './b11-support.mjs';

export const SCREEN = { 'buddy-input-origin': 'screen' };

// 合成の目印。予定の題・本文・場所・参加者のアドレス・トークン・口座のアドレスは保存しない値、予定の ID・口座の ID は
// 平文で保存してよい値（由来の辺・根拠を取り直す先。ADR 0201）で、陽性の対照。
export function needlesFor() {
  return {
    summary: marker('summary'),
    description: marker('description'),
    location: marker('location'),
    self_mail: marker('selfmail'),
    other_mail: marker('othermail'),
    access_token: marker('access'),
    refresh_token: marker('refresh'),
    account_mail: marker('accountmail'),
    account_id: marker('account'),
    event_id: `b11synthevent${letters(10)}`,
  };
}

// 1 回のケースの世界。
export async function openWorld({ pollIntervalMs } = {}) {
  const m = needlesFor();
  const google = await startGoogle();
  const { base, dataDir } = await prepareDataDir();
  const clock = clocks();
  const logs = [];
  const tlsKeyStore = createMockTlsKeyStore();
  const tokenStore = createMockOAuthTokenStore();
  const oauthPort = new SyntheticOAuthPort({
    accountId: m.account_id,
    email: `${m.account_mail}@example.com`,
    accessToken: m.access_token,
    refreshToken: m.refresh_token,
  });
  // 端末の購読の後始末（openStream が登録する）。
  const cleanups = [];
  const fakeTest = { after: (run) => cleanups.push(run) };
  const w = {
    m,
    google,
    base,
    dataDir,
    clock,
    logs,
    oauthPort,
    handle: null,
    session: null,
    streams: [],
    // 予定の ID（由来の辺に平文で残る）。目印の event_id を前に付ける。
    eventId: (label) => `${m.event_id}${label.toLowerCase()}`,
    async start() {
      const logStart = logs.length;
      w.handle = await startCore(
        coreOptions({
          dataDir,
          google,
          clock,
          log: (message) => logs.push(String(message)),
          oauthPort,
          tokenStore,
          tlsKeyStore,
          ...(pollIntervalMs === undefined ? {} : { pollIntervalMs }),
        }),
      );
      w.logStart = logStart;
      const target = {
        host: w.handle.https.host,
        port: w.handle.https.port,
        certificatePem: await readFile(
          join(dataDir, TLS_CERTIFICATE_FILE),
          'utf8',
        ),
        fingerprint: w.handle.https.certificateFingerprint,
      };
      const device = await insertDevice(w.handle.store);
      const boot = await pinnedRequest(target, {
        method: 'GET',
        path: '/v1/bootstrap',
        headers: { authorization: `Bearer ${device.token}` },
      });
      assert.equal(boot.status, 200, boot.text);
      w.session = {
        target,
        device,
        scope: String(boot.json?.['command_scope_id']),
      };
      return w.handle;
    },
    async send(method, path, body = null, extra = {}) {
      const response = await pinnedRequest(w.session.target, {
        method,
        path,
        headers: {
          authorization: `Bearer ${w.session.device.token}`,
          ...(body === null ? {} : { 'content-type': 'application/json' }),
          ...extra,
        },
        ...(body === null
          ? {}
          : {
              body: JSON.stringify({
                request_id: randomUUID(),
                command_scope_id: w.session.scope,
                ...body,
              }),
            }),
      });
      return response;
    },
    get: (path) => w.send('GET', path),
    // 予定の取得の窓（過去 30 日・今後 90 日）で、選ぶカレンダーを決める。メールのラベルは選ばない。
    async setCalendars(calendarIds) {
      const listed = await w.get('/v1/connections');
      assert.equal(listed.status, 200, listed.text);
      const active = listed.json.connections.filter(
        (item) => item.status === 'active',
      );
      assert.equal(active.length, 1, listed.text);
      const connection = active[0];
      const response = await w.send(
        'PUT',
        `/v1/connections/${connection.connection_id}/targets`,
        {
          expected_permission_revision: connection.permission_revision,
          targets: {
            calendar_ids: calendarIds,
            mail_container_ids: [],
            attachment_kinds: [],
            mail_lookback_days: 30,
            calendar_past_days: CALENDAR_PAST_DAYS,
            calendar_future_days: CALENDAR_FUTURE_DAYS,
            attachment_max_bytes: 1000000,
          },
        },
        SCREEN,
      );
      assert.equal(response.status, 200, response.text);
      return connection.connection_id;
    },
    // 製品の OAuth の経路で接続する（認可の開始 → ループバックの戻り先 → 交換・口座の封筒・トークンの保管）。
    async authorize() {
      const started = await w.send(
        'POST',
        '/v1/connections/oauth/start',
        { provider: 'google', access: 'read' },
        SCREEN,
      );
      assert.equal(started.status, 200, started.text);
      const state = new URL(
        String(started.json?.['authorization_url']),
      ).searchParams.get('state');
      const status = await new Promise((resolve, reject) => {
        const query = new URLSearchParams({
          state,
          code: 'b11-synthetic-code',
        });
        const req = httpRequest(
          {
            host: '127.0.0.1',
            port: w.handle.oauth.callbackPort,
            path: `/oauth/callback?${query.toString()}`,
            method: 'GET',
          },
          (res) => {
            res.resume();
            res.on('end', () => resolve(res.statusCode));
          },
        );
        req.on('error', reject);
        req.end();
      });
      return status;
    },
    async disconnect(connectionId) {
      const listed = await w.get('/v1/connections');
      const connection = listed.json.connections.find(
        (item) => item.connection_id === connectionId,
      );
      return w.send(
        'POST',
        `/v1/connections/${connectionId}/disconnect`,
        { expected_permission_revision: connection.permission_revision },
        SCREEN,
      );
    },
    // 同期の周期の起動の直後の全量照合が終わり、公開の後の取り込みが済むまで待つ。取り込みの終わりは、作成・解決があれば
    // ログ（件数だけ）で分かる。waitCreated が真なら、そのログが出るまで待つ（出なければ試験の期限で落ちる）。
    async syncIdle({ waitIntake = false } = {}) {
      await w.handle.retention.idle();
      await w.handle.syncScheduler.idle();
      if (waitIntake)
        await w.waitLog((line) =>
          line.startsWith('予定の重複の気づきを取り込みました'),
        );
    },
    async waitLog(predicate) {
      for (;;) {
        if (logs.slice(w.logStart).some(predicate)) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    },
    // 取り込みが何もしない（作成・解決 0）ことを確かめるときの待ち。取り込みの終わりを示すものが無いので、同期の走査が
    // 終わった後、模擬の Google が取り込みの読み取りを受けた（または受けないと決まった）後に、短い時間を置く。
    async settle(ms = 400) {
      await w.syncIdle();
      await new Promise((resolve) => setTimeout(resolve, ms));
    },
    // 端末の購読（WSS）。今のスナップショットの位置から開く。
    async openStream() {
      const snapshot = await w.get('/v1/snapshot');
      assert.equal(snapshot.status, 200, snapshot.text);
      const stream = openStream(
        fakeTest,
        { target: w.session.target },
        w.session.device,
        String(snapshot.json?.['event_cursor']),
      );
      assert.deepEqual(await stream.opened, { ok: true });
      const relay = w.handle.notices;
      const before = w.streams.filter((s) => !s.gone).length;
      const entry = { stream, gone: false };
      w.streams.push(entry);
      for (let i = 0; i < 300 && relay.listenerCount !== before + 1; i += 1)
        await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(relay.listenerCount, before + 1);
      return stream;
    },
    async closeStreams() {
      for (const entry of w.streams)
        if (!entry.gone) {
          entry.gone = true;
          entry.stream.close();
          await entry.stream.closed;
        }
    },
    // 気づきの OS 通知を入にする（本人の画面操作。既定は切）。
    async alertsOn() {
      const current = await w.get('/v1/candidates/alert-settings');
      assert.equal(current.status, 200, current.text);
      const response = await w.send(
        'POST',
        '/v1/candidates/alert-settings',
        {
          expected_candidate_alert_settings_revision:
            current.json.candidate_alert_settings_revision,
          os_notification: 'on',
        },
        SCREEN,
      );
      assert.equal(response.status, 200, response.text);
    },
    async stop() {
      const handle = w.handle;
      if (handle === null) return;
      w.handle = null;
      await w.closeStreams();
      await handle.stop('test');
    },
    async restart() {
      await w.stop();
      await w.start();
    },
    async close() {
      await w.stop().catch(() => undefined);
      for (const run of cleanups.reverse()) {
        try {
          await run();
        } catch {
          // 後始末の失敗は試験の結果に混ぜない。
        }
      }
      await google.close();
      await removeBase(base);
    },
  };
  return w;
}

export { CALENDAR_ID };
