// iCUE のウィジェットとの接続（ADR 0212）の試験。127.0.0.1 だけで待ち受けること、閉じているときは接続を受けないこと、
// Host・Origin・トークン・頻度の制限・方法・本文の検査、トークンの保存の形。期待値は手で書く。トークンは試験の中で
// 作る（固定の値を書かない）。Electron は起動しない。
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  CLOSED_WIDGET_SETTINGS,
  edgeWidgetSettingsFrom,
  issueWidgetToken,
  loadEdgeWidgetSettings,
  removeEdgeWidgetSettings,
  saveEdgeWidgetSettings,
  widgetTokenDialogText,
  widgetTokenHash,
  widgetTokenMatches,
} from './edge-widget-settings.js';
import {
  WIDGET_HOST,
  WIDGET_LIMITS,
  WIDGET_PORT,
  WidgetGate,
  WidgetServer,
  widgetHostAllowed,
  widgetOriginAllowed,
  type WidgetRequestFacts,
} from './edge-widget-server.js';

const PORT = 47815;

function gateWith(options: { hash?: string | null } = {}) {
  const issued = issueWidgetToken();
  let now = 1_000_000;
  const shown: number[] = [];
  const logs: string[] = [];
  const gate = new WidgetGate({
    port: PORT,
    tokenHash: () =>
      options.hash === undefined ? issued.sha256 : options.hash,
    summary: () => ({
      schema: 'buddy.edge-widget-summary.v1',
      state: 'locked',
    }),
    showWindow: () => shown.push(now),
    now: () => now,
    log: (code) => logs.push(code),
  });
  const facts = (
    over: Partial<WidgetRequestFacts> = {},
  ): WidgetRequestFacts => ({
    method: 'GET',
    url: '/v1/summary',
    remoteAddress: '127.0.0.1',
    host: `127.0.0.1:${PORT}`,
    origin: undefined,
    authorization: `Bearer ${issued.token}`,
    contentLength: undefined,
    transferEncoding: undefined,
    requestMethod: undefined,
    requestPrivateNetwork: undefined,
    ...over,
  });
  return {
    gate,
    facts,
    token: issued.token,
    shown,
    logs,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

test('the widget port number matches the manifest permission', () => {
  assert.equal(WIDGET_PORT, 47815);
  assert.equal(WIDGET_HOST, '127.0.0.1');
});

test('a correct token reads the summary as JSON that the page cannot cache', () => {
  const { gate, facts } = gateWith();
  const reply = gate.handle(facts());
  assert.equal(reply.status, 200);
  assert.deepEqual(JSON.parse(reply.body), {
    schema: 'buddy.edge-widget-summary.v1',
    state: 'locked',
  });
  assert.equal(
    reply.headers['content-type'],
    'application/json; charset=utf-8',
  );
  assert.equal(reply.headers['cache-control'], 'no-store');
  assert.equal(reply.headers['x-content-type-options'], 'nosniff');
  // Origin がなければ CORS の見出しを付けない。
  assert.equal(reply.headers['access-control-allow-origin'], undefined);
});

test('requests from outside the PC or with another Host are refused without CORS headers', () => {
  const { gate, facts } = gateWith();
  for (const remoteAddress of [
    '192.168.1.20',
    '10.0.0.5',
    undefined,
    '::ffff:192.168.1.20',
  ])
    assert.equal(
      gate.handle(facts({ remoteAddress })).status,
      403,
      String(remoteAddress),
    );
  assert.equal(gate.handle(facts({ remoteAddress: '::1' })).status, 200);
  assert.equal(
    gate.handle(facts({ remoteAddress: '::ffff:127.0.0.1' })).status,
    200,
  );
  for (const host of [
    undefined,
    'evil.example',
    `evil.example:${PORT}`,
    `127.0.0.1:${PORT + 1}`,
    '127.0.0.1',
    `0.0.0.0:${PORT}`,
  ]) {
    const reply = gate.handle(facts({ host }));
    assert.equal(reply.status, 403, String(host));
    assert.equal(reply.headers['access-control-allow-origin'], undefined);
  }
  assert.equal(gate.handle(facts({ host: `localhost:${PORT}` })).status, 200);
  assert.equal(widgetHostAllowed(`LOCALHOST:${PORT}`, PORT), false);
});

test('web pages cannot read the summary, but the widget origins can', () => {
  const { gate, facts } = gateWith();
  for (const origin of [
    'https://evil.example',
    'http://evil.example:47815',
    'http://192.168.1.2:8080',
    'chrome-extension://abcdef',
    'not a url',
  ]) {
    const reply = gate.handle(facts({ origin }));
    assert.equal(reply.status, 403, origin);
    assert.equal(reply.headers['access-control-allow-origin'], undefined);
  }
  for (const origin of [
    'null',
    'file://',
    'qrc://',
    'http://127.0.0.1:9000',
    'http://localhost:3000',
  ]) {
    const reply = gate.handle(facts({ origin }));
    assert.equal(reply.status, 200, origin);
    assert.equal(reply.headers['access-control-allow-origin'], origin);
    assert.equal(reply.headers['vary'], 'Origin');
  }
  assert.equal(widgetOriginAllowed(undefined), true);
  assert.equal(widgetOriginAllowed('https://localhost.evil.example'), false);
});

test('a wrong or missing token is refused, and repeated failures lock the port out', () => {
  const { gate, facts, token, advance, logs } = gateWith();
  const wrong = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
  for (const authorization of [
    undefined,
    '',
    token,
    `Basic ${token}`,
    `Bearer ${wrong}`,
    `Bearer  ${token}`,
  ].slice(0, WIDGET_LIMITS.failuresPerMinute)) {
    const reply = gate.handle(facts({ authorization, origin: 'null' }));
    assert.equal(reply.status, 401, String(authorization));
    // ウィジェットは理由を読めるように CORS の見出しを付ける。要約は返さない。
    assert.equal(reply.headers['access-control-allow-origin'], 'null');
    assert.doesNotMatch(reply.body, /state/u);
  }
  // 6 回目の失敗で締め出す。正しいトークンも 5 分は断る。
  assert.equal(gate.handle(facts({ authorization: 'Bearer x' })).status, 401);
  assert.ok(logs.includes('edge_widget_locked_out'));
  assert.equal(gate.handle(facts()).status, 429);
  advance(WIDGET_LIMITS.lockoutMs - 1);
  assert.equal(gate.handle(facts()).status, 429);
  advance(1);
  assert.equal(gate.handle(facts()).status, 200);
});

test('a closed port answers nothing useful even with a token', () => {
  const { gate, facts } = gateWith({ hash: null });
  assert.equal(gate.handle(facts()).status, 503);
});

test('correct requests are limited per minute', () => {
  const { gate, facts, advance } = gateWith();
  for (let i = 0; i < WIDGET_LIMITS.requestsPerMinute; i += 1)
    assert.equal(gate.handle(facts()).status, 200, String(i));
  assert.equal(gate.handle(facts()).status, 429);
  advance(60_000);
  assert.equal(gate.handle(facts()).status, 200);
});

test('only the two paths and their methods exist, and no body is accepted', () => {
  const { gate, facts, shown, advance } = gateWith();
  assert.equal(gate.handle(facts({ url: '/' })).status, 404);
  assert.equal(gate.handle(facts({ url: '/v1/candidates' })).status, 404);
  assert.equal(gate.handle(facts({ url: '/v1/approve' })).status, 404);
  assert.equal(gate.handle(facts({ method: 'POST' })).status, 405);
  assert.equal(gate.handle(facts({ method: 'DELETE' })).status, 405);
  assert.equal(gate.handle(facts({ url: '/v1/show-window' })).status, 405);
  assert.equal(
    gate.handle(
      facts({ method: 'POST', url: '/v1/show-window', contentLength: '12' }),
    ).status,
    413,
  );
  assert.equal(
    gate.handle(
      facts({
        method: 'POST',
        url: '/v1/show-window',
        transferEncoding: 'chunked',
      }),
    ).status,
    413,
  );
  assert.deepEqual(shown, []);
  // 窓を出す合図は 2 秒に 1 回まで（続けて押しても 1 回）。
  const show = facts({
    method: 'POST',
    url: '/v1/show-window',
    contentLength: '0',
  });
  assert.equal(gate.handle(show).status, 204);
  assert.equal(gate.handle(show).status, 204);
  assert.equal(shown.length, 1);
  advance(WIDGET_LIMITS.showWindowIntervalMs);
  assert.equal(gate.handle(show).status, 204);
  assert.equal(shown.length, 2);
  // 窓を出す合図もトークンが要る。
  assert.equal(gate.handle({ ...show, authorization: undefined }).status, 401);
});

test('the preflight allows only the matching method and the authorization header', () => {
  const { gate, facts } = gateWith();
  const ok = gate.handle(
    facts({
      method: 'OPTIONS',
      origin: 'null',
      authorization: undefined,
      requestMethod: 'GET',
      requestPrivateNetwork: 'true',
    }),
  );
  assert.equal(ok.status, 204);
  assert.equal(ok.headers['access-control-allow-origin'], 'null');
  assert.equal(ok.headers['access-control-allow-methods'], 'GET');
  assert.equal(ok.headers['access-control-allow-headers'], 'authorization');
  assert.equal(ok.headers['access-control-allow-private-network'], 'true');
  assert.equal(
    gate.handle(
      facts({ method: 'OPTIONS', origin: 'null', requestMethod: 'POST' }),
    ).status,
    405,
  );
  assert.equal(
    gate.handle(
      facts({
        method: 'OPTIONS',
        origin: 'https://evil.example',
        requestMethod: 'GET',
      }),
    ).status,
    403,
  );
});

// 本物の http の口（127.0.0.1 の空いた番号）。
function send(
  port: number,
  options: { method?: string; path?: string; headers?: Record<string, string> },
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: options.method ?? 'GET',
        path: options.path ?? '/v1/summary',
        headers: options.headers ?? {},
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

test('the real server listens on 127.0.0.1 only and stops accepting when closed', async () => {
  const { gate, token } = gateWith();
  // 試験では空いた番号（0）で開き、Host の検査は gate の番号（47815）に合わせて見出しを書く。
  const server = new WidgetServer(gate);
  assert.equal(server.listening, false);
  assert.equal(await server.open(0), 'listening');
  const port = server.port();
  assert.ok(port !== null && port > 0);
  const ok = await send(port, {
    headers: { host: `127.0.0.1:${PORT}`, authorization: `Bearer ${token}` },
  });
  assert.equal(ok.status, 200);
  assert.equal(JSON.parse(ok.body).state, 'locked');
  const wrongHost = await send(port, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(wrongHost.status, 403);
  // 同じ番号をもう一度は開けない（ほかのアプリが使っているときと同じ）。
  const other = new WidgetServer(gate);
  assert.equal(await other.open(port), 'in_use');
  await server.close();
  assert.equal(server.listening, false);
  await assert.rejects(send(port, {}), /ECONNREFUSED/u);
});

test('the token is 43 url-safe characters and only its SHA-256 is kept', () => {
  const issued = issueWidgetToken();
  assert.match(issued.token, /^[A-Za-z0-9_-]{43}$/u);
  assert.match(issued.sha256, /^[0-9a-f]{64}$/u);
  assert.equal(issued.sha256, widgetTokenHash(issued.token));
  assert.notEqual(issueWidgetToken().token, issued.token);
  assert.equal(widgetTokenMatches(issued.token, issued.sha256), true);
  assert.equal(widgetTokenMatches(issued.token, null), false);
  assert.equal(widgetTokenMatches(issued.token, 'f'.repeat(64)), false);
  assert.equal(widgetTokenMatches(`${issued.token}x`, issued.sha256), false);
  assert.equal(widgetTokenMatches('short', widgetTokenHash('short')), false);
  // 決まった乱数からは決まったトークン（作り方の確かめ）。
  const fixed = issueWidgetToken((size) => new Uint8Array(size).fill(255));
  assert.equal(fixed.token, '_'.repeat(42) + '8');
  assert.throws(
    () => issueWidgetToken(() => new Uint8Array(4)),
    /widget_token_random/u,
  );
  // ダイアログの文はトークンを detail だけに入れる。
  const text = widgetTokenDialogText(issued.token, PORT);
  assert.ok(text.detail.startsWith(issued.token));
  assert.ok(!text.message.includes(issued.token));
  assert.ok(text.detail.includes('127.0.0.1:47815'));
});

test('the widget settings file keeps the open flag and the hash, nothing else', () => {
  const dir = mkdtempSync(join(tmpdir(), 'buddy-edge-widget-'));
  const path = join(dir, 'edge-widget.json');
  assert.deepEqual(loadEdgeWidgetSettings(path), {
    kind: 'missing',
    settings: CLOSED_WIDGET_SETTINGS,
  });
  const issued = issueWidgetToken();
  saveEdgeWidgetSettings(path, {
    version: 1,
    enabled: true,
    token_sha256: issued.sha256,
  });
  const saved = readFileSync(path, 'utf8');
  assert.ok(!saved.includes(issued.token));
  assert.deepEqual(JSON.parse(saved), {
    version: 1,
    enabled: true,
    token_sha256: issued.sha256,
  });
  assert.equal(loadEdgeWidgetSettings(path).settings.enabled, true);
  for (const bad of [
    `{"version":1,"enabled":true,"token_sha256":null}`,
    `{"version":1,"enabled":false,"token_sha256":"${issued.sha256}"}`,
    `{"version":1,"enabled":true,"token_sha256":"${issued.sha256}","token":"x"}`,
    `{"version":1,"enabled":"yes","token_sha256":null}`,
    `{"version":1,"enabled":true,"token_sha256":"${issued.sha256.toUpperCase()}"}`,
    'garbage',
  ]) {
    writeFileSync(path, bad);
    const loaded = loadEdgeWidgetSettings(path);
    assert.equal(loaded.kind, 'invalid', bad);
    // 読めない記録は閉じている扱い（開く側へ倒さない）。
    assert.deepEqual(loaded.settings, CLOSED_WIDGET_SETTINGS);
  }
  assert.throws(
    () =>
      saveEdgeWidgetSettings(path, {
        version: 1,
        enabled: true,
        token_sha256: null,
      }),
    /edge_widget_settings_invalid/u,
  );
  removeEdgeWidgetSettings(path);
  assert.equal(loadEdgeWidgetSettings(path).kind, 'missing');
  assert.deepEqual(
    edgeWidgetSettingsFrom({ version: 1, enabled: false, token_sha256: null }),
    CLOSED_WIDGET_SETTINGS,
  );
});
