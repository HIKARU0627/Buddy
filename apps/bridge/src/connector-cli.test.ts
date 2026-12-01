// コネクターの設定（既定で閉じる）・CLI・同意の画面の試験。期待値は手で書く。
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { main } from './cli.js';
import { emptyConfig, loadConfig, normalizePublicBaseUrl } from './config.js';
import { escapeHtml, renderAuthorizePage } from './consent-page.js';
import { acceptableRedirectUri, redirectUriMatches } from './oauth.js';

test('the connector is closed by default and the public base must be a bare https origin', () => {
  assert.equal(emptyConfig().connector.publicBaseUrl, null);
  assert.deepEqual(emptyConfig().connector.listen, {
    host: '127.0.0.1',
    port: 47_445,
  });
  assert.equal(
    normalizePublicBaseUrl('https://bridge.example.com/'),
    'https://bridge.example.com',
  );
  assert.equal(
    normalizePublicBaseUrl('https://bridge.example.com:8443'),
    'https://bridge.example.com:8443',
  );
  for (const bad of [
    'http://bridge.example.com',
    'https://bridge.example.com/mcp',
    'https://bridge.example.com/?a=1',
    'https://someone@example.com',
    'bridge.example.com',
    '',
  ])
    assert.equal(normalizePublicBaseUrl(bad), null, bad);
});

test('redirect URIs: https or loopback http, loopback ports ignored only for loopback', () => {
  assert.equal(
    acceptableRedirectUri('https://claude.ai/api/mcp/auth_callback'),
    true,
  );
  assert.equal(acceptableRedirectUri('http://127.0.0.1:9/callback'), true);
  assert.equal(acceptableRedirectUri('http://[::1]:9/callback'), true);
  assert.equal(acceptableRedirectUri('http://192.168.1.2/callback'), false);
  assert.equal(acceptableRedirectUri('ftp://example.com/'), false);
  assert.equal(
    redirectUriMatches(
      ['https://example.com:443/cb'],
      'https://example.com:444/cb',
    ),
    false,
  );
  assert.equal(
    redirectUriMatches(
      ['http://127.0.0.1:1/callback'],
      'http://127.0.0.1:2/callback',
    ),
    true,
  );
  assert.equal(
    redirectUriMatches(
      ['http://127.0.0.1:1/callback'],
      'http://localhost:2/callback',
    ),
    false,
  );
});

test('the consent page escapes the claimed client name and warns about unknown hosts', () => {
  const page = renderAuthorizePage(
    {
      kind: 'consent',
      requestId: 'req"1',
      clientName: '<img src=x onerror=alert(1)>',
      redirectHost: 'callback.example.net',
      redirectKind: 'other',
      writeRequested: false,
      resource: 'https://bridge.example.com/mcp',
      error: null,
    },
    'https://callback.example.net',
    'fixednonce',
  );
  assert.doesNotMatch(page.html, /<img/u);
  assert.match(page.html, /&lt;img src=x onerror=alert\(1\)&gt;/u);
  assert.match(page.html, /value="req&quot;1"/u);
  assert.match(page.html, /初めて見る戻り先/u);
  assert.doesNotMatch(page.html, /allow_write/u);
  assert.match(page.html, /<style nonce="fixednonce">/u);
  assert.equal(
    page.headers['content-security-policy'],
    "default-src 'none'; style-src 'nonce-fixednonce'; form-action 'self' https://callback.example.net; frame-ancestors 'none'; base-uri 'none'",
  );
  assert.equal(escapeHtml(`a&b<'"`), 'a&amp;b&lt;&#39;&quot;');
});

async function runCli(
  configPath: string,
  args: readonly string[],
): Promise<{ code: number; out: string[] }> {
  const out: string[] = [];
  const log = console.log;
  const error = console.error;
  const previous = process.env['BUDDY_BRIDGE_CONFIG'];
  console.log = (...values: unknown[]) => out.push(values.join(' '));
  console.error = (...values: unknown[]) => out.push(values.join(' '));
  process.env['BUDDY_BRIDGE_CONFIG'] = configPath;
  try {
    return { code: await main(args), out };
  } finally {
    console.log = log;
    console.error = error;
    if (previous === undefined) delete process.env['BUDDY_BRIDGE_CONFIG'];
    else process.env['BUDDY_BRIDGE_CONFIG'] = previous;
  }
}

test('CLI: connector url, code, list and revoke', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'buddy-connector-cli-'));
  const configPath = join(dir, 'config.json');

  const closed = await runCli(configPath, ['connector', 'code']);
  assert.equal(closed.code, 1);

  assert.equal(
    (
      await runCli(configPath, [
        'connector',
        'url',
        'http://bridge.example.com',
      ])
    ).code,
    1,
  );
  const set = await runCli(configPath, [
    'connector',
    'url',
    'https://bridge.example.com/',
  ]);
  assert.equal(set.code, 0);
  assert.equal(
    (await loadConfig(configPath))?.connector.publicBaseUrl,
    'https://bridge.example.com',
  );

  const issued = await runCli(configPath, ['connector', 'code']);
  assert.equal(issued.code, 0);
  const code = issued.out.find((line) =>
    /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/u.test(line),
  );
  assert.ok(code !== undefined);
  const statePath = join(dir, 'connector-state.json');
  const raw = await readFile(statePath, 'utf8');
  assert.equal(raw.includes(code), false);
  assert.equal(raw.includes(code.replace(/-/gu, '')), false);
  if (process.platform !== 'win32')
    assert.equal((await stat(statePath)).mode & 0o777, 0o600);

  const list = await runCli(configPath, ['connector', 'list']);
  assert.equal(list.code, 0);
  assert.ok(list.out.includes('許可はありません。'));

  assert.equal(
    (await runCli(configPath, ['connector', 'revoke', 'unknown'])).code,
    1,
  );
  assert.equal(
    (await runCli(configPath, ['connector', 'revoke', '--all'])).code,
    0,
  );

  const off = await runCli(configPath, ['connector', 'off']);
  assert.equal(off.code, 0);
  assert.equal((await loadConfig(configPath))?.connector.publicBaseUrl, null);
});
