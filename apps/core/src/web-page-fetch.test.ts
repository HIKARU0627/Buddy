// 公開 Web 調査のページの取得の実アダプター（B12-04、ADR 0208）の試験。
// 名前を引く処理と接続先を差し替え、127.0.0.1 の模擬の HTTPS サーバー（模擬の TLS の鍵）だけに接続する。外部の
// サイトへは接続しない。ホスト名は予約名（example.com・example.org・example.net）、アドレスは試験用の合成の値で、
// 製品では検査を通ったアドレスにだけつなぐ（ここでは connectTo で模擬のサーバーへ向ける）。
// 期限は手で進める時計で表し、実時間を待たない。期待値は手で書いた。
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { createServer as createNetServer } from 'node:net';
import test from 'node:test';
import { WEB_FETCH_MAX_BYTES, webPageAttemptErrors } from '@buddy/domain';
import { createMockTlsKeyStore } from '@buddy/platform';
import type { WebFetchRequest } from '@buddy/contracts';
import { onCleanup, sharedApiContract, tempDir } from './api-test-support.js';
import type {
  ResearchFetchOutcome,
  ResearchFetchPort,
} from './research-executor.js';
import { loadOrCreateTlsIdentity } from './tls-identity.js';
import {
  WEB_FETCH_USER_AGENT,
  blockedAddress,
  createResearchFetchPort,
  createWebPageFetcher,
  webFetchRequestFor,
  webFetchTargetReason,
} from './web-page-fetch.js';
import type {
  ResolvedAddress,
  WebPageFetchReport,
  WebPageFetcherOptions,
} from './web-page-fetch.js';

const contract = sharedApiContract();
const QUERY_ID = '00000000-0000-4000-8000-00000000b124';
const SOURCE_ID = '00000000-0000-4000-8000-00000000b125';
const CLOCK = new Date('2026-11-29T01:02:03.000Z');
// 検査を通る合成のアドレス（文書用・プライベートの範囲の外。接続は connectTo で模擬のサーバーへ向ける）。
const PUBLIC_V4 = '100.128.0.10';
const PUBLIC_V4_B = '100.128.0.11';
const PUBLIC_V6 = '2400:db8::10';
// パスワード入りの URL の形は公開の検査（資格情報付きの URL）に当たるので、合成の値を実行時に組み立てる。
const withPassword = (host: string): string =>
  ['https://synthetic-user:synthetic-pass', `${host}/`].join('@');

interface Seen {
  readonly host: string;
  readonly path: string;
  readonly headers: IncomingMessage['headers'];
}

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

interface Rig {
  readonly seen: Seen[];
  readonly lookups: string[];
  readonly connects: string[];
  readonly serverNames: string[];
  readonly clock: { now: number };
  // 期限を切らせる（手で進める時計）。
  expire(): void;
  // 試験の次の要求が届くまで待つ。
  nextRequest(): Promise<void>;
  fetch(
    url: string,
    over?: Partial<WebFetchRequest>,
  ): Promise<WebPageFetchReport>;
  readonly options: WebPageFetcherOptions;
}

let identityCache: Promise<{ key: string; cert: string }> | null = null;

async function identity(t: test.TestContext) {
  if (identityCache === null) {
    const dataDir = await tempDir(t, 'buddy-web-fetch-');
    identityCache = loadOrCreateTlsIdentity({
      dataDir,
      tlsKeyStore: createMockTlsKeyStore(),
      now: CLOCK,
    }).then((loaded) => ({
      key: loaded.privateKey.toPkcs8Pem(),
      cert: loaded.certificatePem,
    }));
  }
  return identityCache;
}

// 模擬の HTTPS サーバーと、名前を引く処理・接続先・時計を差し替えた取得器。
// routes の鍵は「Host の値 + パス」。dns の鍵はホスト名（無い名前は引けない）。
async function rig(
  t: test.TestContext,
  routes: Record<string, Handler>,
  dns: Record<string, readonly string[]> = {
    'page.example.com': [PUBLIC_V4],
    'other.example.org': [PUBLIC_V4_B],
  },
  over: Partial<WebPageFetcherOptions> = {},
): Promise<Rig> {
  const { key, cert } = await identity(t);
  const seen: Seen[] = [];
  const waiters: (() => void)[] = [];
  const server = createServer({ key, cert }, (request, response) => {
    const host = request.headers.host ?? '';
    const path = request.url ?? '';
    seen.push({ host, path, headers: request.headers });
    for (const wake of waiters.splice(0)) wake();
    const handler = routes[`${host}${path}`];
    if (handler === undefined) {
      response.writeHead(404, { 'content-type': 'text/plain' });
      response.end('not found');
      return;
    }
    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onCleanup(t, async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const port = (server.address() as AddressInfo).port;
  const lookups: string[] = [];
  const connects: string[] = [];
  const serverNames: string[] = [];
  const clock = { now: 1000 };
  const timers: { live: boolean; fire: () => void }[] = [];
  const options: WebPageFetcherOptions = {
    lookup: (hostname) => {
      lookups.push(hostname);
      const found = dns[hostname];
      if (found === undefined)
        return Promise.reject(new Error('ENOTFOUND synthetic'));
      return Promise.resolve(
        found.map((address): ResolvedAddress => ({
          address,
          family: address.includes(':') ? 6 : 4,
        })),
      );
    },
    now: () => CLOCK,
    clock: () => clock.now,
    startTimer: (ms, fire) => {
      assert.equal(ms, 15_000);
      const entry = { live: true, fire };
      timers.push(entry);
      return () => {
        entry.live = false;
      };
    },
    connectTo: (target) => {
      connects.push(target.address);
      assert.equal(target.port, 443);
      return { host: '127.0.0.1', port };
    },
    tls: {
      ca: cert,
      // 模擬の証明書には名前が入っていないので照合しない。照合に使う名前（URL のホスト名）だけを記録する。
      checkServerIdentity: (hostname) => {
        serverNames.push(hostname);
        return undefined;
      },
    },
    ...over,
  };
  const fetcher = createWebPageFetcher(options);
  return {
    seen,
    lookups,
    connects,
    serverNames,
    clock,
    options,
    expire() {
      for (const entry of timers) if (entry.live) entry.fire();
    },
    nextRequest() {
      return new Promise((resolve) => waiters.push(resolve));
    },
    fetch(url, extra = {}) {
      return fetcher.fetchPage({ ...webFetchRequestFor(url), ...extra });
    },
  };
}

const html =
  (body: string, headers: Record<string, string> = {}, status = 200): Handler =>
  (_request, response) => {
    response.writeHead(status, {
      'content-type': 'text/html; charset=utf-8',
      ...headers,
    });
    response.end(body);
  };

const redirect =
  (
    location: string,
    status = 302,
    headers: Record<string, string> = {},
  ): Handler =>
  (_request, response) => {
    response.writeHead(status, { location, ...headers });
    response.end('moved');
  };

// 報告を ADR 0129 の試行の記録の形にして、domain の検査に通す（上限の値どおりの記録であること）。
function assertDomainConsistent(report: WebPageFetchReport): void {
  const errors = webPageAttemptErrors({
    page_index: 1,
    query_id: QUERY_ID,
    outcome: report.outcome,
    source_id: report.outcome === 'read' ? SOURCE_ID : null,
    http_status: report.http_status,
    redirects: report.redirects,
    bytes: report.bytes,
    elapsed_ms: report.elapsed_ms,
  });
  assert.deepEqual(errors, [], `${report.outcome}: ${errors.join(',')}`);
  if (report.result !== null)
    assert.ok(
      contract.valid('WebFetchResult', report.result),
      'WebFetchResult',
    );
}

function expectReport(
  report: WebPageFetchReport,
  expected: Partial<WebPageFetchReport>,
): void {
  const picked = Object.fromEntries(
    Object.keys(expected).map((key) => [
      key,
      report[key as keyof WebPageFetchReport],
    ]),
  );
  assert.deepEqual(picked, expected);
  assertDomainConsistent(report);
}

// ---- 宛先の検査（接続しない） -------------------------------------------------------------------

test('名前を引いた後のアドレスの検査: ローカル・プライベート・特別な用途を断り、全体向けだけを通す', () => {
  const blocked = [
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '192.0.2.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '192.88.99.1',
    '::',
    '::1',
    'fe80::1',
    'fd12:3456::1',
    'fc00::1',
    'fec0::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:10.0.0.1',
    // IPv4 写像の公開のアドレスも、AAAA の答えとしては異常なので断る（2000::/3 の外）。
    '::ffff:100.128.0.10',
    '::127.0.0.1',
    '64:ff9b::a00:1',
    '64:ff9b:1::1',
    '2002:7f00:1::1',
    '2001::1',
    '2001:0:4136:e378::1',
    '2001:2::1',
    '2001:db8::1',
    '3fff::1',
    '100::1',
    'fe80::1%eth0',
    'not-an-address',
    '',
  ];
  for (const address of blocked)
    assert.equal(blockedAddress(address), true, address);
  for (const address of [
    PUBLIC_V4,
    PUBLIC_V4_B,
    PUBLIC_V6,
    '2a00:1:2::3',
    '2001:200::1',
  ])
    assert.equal(blockedAddress(address), false, address);
});

test('接続の前の URL の検査: http:・認証情報・既定外のポート・プライベート・点の無い名前を断る', () => {
  const cases: [string, string | null][] = [
    ['https://page.example.com/a?b=1', null],
    ['https://page.example.com:443/a', null],
    ['https://page.example.com./a', null],
    [`https://[${PUBLIC_V6}]/`, null],
    [`https://${PUBLIC_V4}/`, null],
    ['http://page.example.com/', 'not_https'],
    ['ftp://page.example.com/', 'not_https'],
    [withPassword('page.example.com'), 'credentials'],
    ['https://user@example.com/', 'credentials'],
    ['https://page.example.com:8443/', 'port'],
    ['https://page.example.com:80/', 'port'],
    ['https://127.0.0.1/', 'private_target'],
    ['https://localhost/', 'private_target'],
    ['https://a.localhost/', 'private_target'],
    ['https://[::1]/', 'private_target'],
    ['https://[::ffff:127.0.0.1]/', 'private_target'],
    ['https://[fe80::1]/', 'private_target'],
    ['https://[fd00::1]/', 'private_target'],
    ['https://0x7f.1/', 'private_target'],
    ['https://2130706433/', 'private_target'],
    ['https://127.1/', 'private_target'],
    ['https://169.254.169.254/latest', 'private_target'],
    ['https://10.0.0.1/', 'private_target'],
    ['https://[64:ff9b::a00:1]/', 'private_target'],
    ['https://printer.local/', 'private_target'],
    ['https://intranet/', 'single_label'],
    ['https://intranet./', 'single_label'],
  ];
  for (const [raw, expected] of cases)
    assert.equal(webFetchTargetReason(new URL(raw), raw), expected, raw);
  // 受け取った文字列の検査は、解釈の前の形でも当てる（URL の解釈とずれる authority を断る）。
  assert.equal(
    webFetchTargetReason(
      new URL('https://page.example.com\\@127.0.0.1/'),
      'https://page.example.com\\@127.0.0.1/',
    ),
    'private_target',
  );
});

test('接続の前に断る URL は、名前を引かず接続もしない（blocked_target・0 バイト）', async (t) => {
  const r = await rig(t, {});
  const cases: [string, string][] = [
    ['http://page.example.com/', 'not_https'],
    [withPassword('page.example.com'), 'credentials'],
    ['https://page.example.com:8443/', 'port'],
    ['https://127.0.0.1/', 'private_target'],
    ['https://[::1]/', 'private_target'],
    ['https://[::ffff:127.0.0.1]/', 'private_target'],
    ['https://0x7f.1/', 'private_target'],
    ['https://localhost/', 'private_target'],
    ['https://intranet/', 'single_label'],
    ['not a url', 'invalid_url'],
    [' https://page.example.com/', 'invalid_url'],
  ];
  for (const [url, reason] of cases) {
    const report = await r.fetch(url);
    expectReport(report, {
      outcome: 'blocked_target',
      block_reason: reason as WebPageFetchReport['block_reason'],
      http_status: null,
      redirects: 0,
      bytes: 0,
      result: null,
    });
  }
  assert.deepEqual(r.lookups, []);
  assert.deepEqual(r.connects, []);
  assert.equal(r.seen.length, 0);
});

test('名前を引いた答えに 1 つでもローカル・プライベートがあれば断り、接続しない', async (t) => {
  const answers: Record<string, readonly string[]> = {
    'v4-loopback.example.com': ['127.0.0.1'],
    'v4-private.example.com': ['10.1.2.3'],
    'metadata.example.com': ['169.254.169.254'],
    'cgnat.example.com': ['100.64.0.1'],
    'v6-loopback.example.com': ['::1'],
    'v6-link.example.com': ['fe80::1'],
    'v6-ula.example.com': ['fd12::1'],
    'v6-mapped.example.com': ['::ffff:127.0.0.1'],
    'v6-mapped-private.example.com': ['::ffff:10.0.0.1'],
    'v6-compat.example.com': ['::127.0.0.1'],
    'nat64.example.com': ['64:ff9b::7f00:1'],
    'sixtofour.example.com': ['2002:7f00:1::1'],
    'teredo.example.com': ['2001::1'],
    'mixed.example.com': [PUBLIC_V4, '10.0.0.1'],
    'mixed-v6.example.com': [PUBLIC_V6, 'fe80::1'],
  };
  const r = await rig(t, {}, answers);
  for (const host of Object.keys(answers)) {
    const report = await r.fetch(`https://${host}/`);
    expectReport(report, {
      outcome: 'blocked_target',
      block_reason: 'resolved_private',
      http_status: null,
      bytes: 0,
    });
  }
  assert.deepEqual(r.lookups, Object.keys(answers));
  assert.deepEqual(r.connects, []);
  assert.equal(r.seen.length, 0);
});

// ---- 読めたページ -------------------------------------------------------------------------------

test('HTML のページを読む: 本文と題・調べたアドレスへ直接つなぐ・Cookie と認証を送らない', async (t) => {
  const r = await rig(t, {
    'page.example.com/article?id=1': (_request, response) => {
      r.clock.now += 1234;
      response.writeHead(200, {
        'content-type': 'text/html; charset=UTF-8',
        'set-cookie': 'session=synthetic; Secure',
      });
      response.end(
        '<html><head><title>合成のページ</title><script>track()</script></head><body><nav>メニュー</nav><main><h1>見出し</h1><p>合成の本文です。</p></main></body></html>',
      );
    },
  });
  const report = await r.fetch('https://page.example.com/article?id=1#part');
  expectReport(report, {
    outcome: 'read',
    http_status: 200,
    redirects: 0,
    elapsed_ms: 1234,
    page_title: '合成のページ',
    block_reason: null,
  });
  assert.equal(report.bytes, report.result?.bytes);
  assert.deepEqual(report.result, {
    schema: 'buddy.web-fetch-result.v1',
    requested_url: 'https://page.example.com/article?id=1#part',
    final_url: 'https://page.example.com/article?id=1',
    status: 200,
    content_type: 'text/html',
    fetched_at: '2026-11-29T01:02:03.000Z',
    bytes: report.bytes,
    redirects: 0,
    readable: true,
    text: '見出し\n合成の本文です。',
  });
  assert.deepEqual(r.lookups, ['page.example.com']);
  assert.deepEqual(r.connects, [PUBLIC_V4]);
  // TLS の名前の検証は URL のホスト名で行う（つないだ先の IP ではない）。
  assert.deepEqual(r.serverNames, ['page.example.com']);
  const headers = r.seen[0]?.headers ?? {};
  assert.equal(r.seen[0]?.path, '/article?id=1');
  assert.equal(headers.host, 'page.example.com');
  assert.equal(headers.cookie, undefined);
  assert.equal(headers.authorization, undefined);
  assert.equal(headers.referer, undefined);
  assert.equal(headers['accept-encoding'], 'identity');
  assert.equal(headers.accept, 'text/html, text/plain;q=0.9');
  assert.equal(headers['user-agent'], WEB_FETCH_USER_AGENT);
  assert.equal(headers.connection, 'close');
});

test('text/plain と Shift_JIS の charset・meta の charset を読む', async (t) => {
  // 「日本語」の Shift_JIS。
  const sjis = Buffer.from([0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]);
  const r = await rig(t, {
    'page.example.com/plain': (_request, response) => {
      response.writeHead(200, {
        'content-type': 'text/plain; charset=Shift_JIS',
      });
      response.end(Buffer.concat([Buffer.from('  first\r\n\r\n\r\n'), sjis]));
    },
    'page.example.com/meta': (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(
        Buffer.concat([
          Buffer.from('<meta charset="shift_jis"><title>'),
          sjis,
          Buffer.from('</title><p>'),
          sjis,
          Buffer.from('</p>'),
        ]),
      );
    },
  });
  const plain = await r.fetch('https://page.example.com/plain');
  expectReport(plain, { outcome: 'read', http_status: 200, page_title: null });
  assert.equal(plain.result?.text, 'first\n\n日本語');
  assert.equal(plain.result?.content_type, 'text/plain');
  const meta = await r.fetch('https://page.example.com/meta');
  expectReport(meta, { outcome: 'read', page_title: '日本語' });
  assert.equal(meta.result?.text, '日本語');
});

test('IPv6 のリテラルの公開の宛先は名前を引かずにそのアドレスへつなぐ', async (t) => {
  const r = await rig(t, {
    [`[${PUBLIC_V6}]/`]: html('<p>v6 の本文</p>'),
  });
  const report = await r.fetch(`https://[${PUBLIC_V6}]/`);
  expectReport(report, { outcome: 'read', http_status: 200 });
  assert.deepEqual(r.lookups, []);
  assert.deepEqual(r.connects, [PUBLIC_V6]);
});

test('名前を引くのは 1 回だけで、検査したアドレスへつなぐ（引き直しで変わった答えを使わない）', async (t) => {
  let calls = 0;
  const r = await rig(
    t,
    { 'rebind.example.com/': html('<p>本文</p>') },
    {},
    {
      // 1 回目は公開、2 回目以降はループバックを返す（DNS の再バインド）。
      lookup: (hostname) => {
        calls += 1;
        assert.equal(hostname, 'rebind.example.com');
        return Promise.resolve([
          calls === 1
            ? { address: PUBLIC_V4, family: 4 }
            : { address: '127.0.0.1', family: 4 },
        ]);
      },
    },
  );
  const report = await r.fetch('https://rebind.example.com/');
  expectReport(report, { outcome: 'read' });
  assert.equal(calls, 1);
  assert.deepEqual(r.connects, [PUBLIC_V4]);
});

// ---- 読めない・空・会員限定・HTTP のエラー --------------------------------------------------------

test('HTML・テキスト以外・Content-Type なし・圧縮・不正な文字は unreadable_format', async (t) => {
  const r = await rig(t, {
    'page.example.com/pdf': (_request, response) => {
      response.writeHead(200, { 'content-type': 'application/pdf' });
      response.end('%PDF-1.7 synthetic');
    },
    'page.example.com/xhtml': (_request, response) => {
      response.writeHead(200, { 'content-type': 'application/xhtml+xml' });
      response.end('<html><body><p>x</p></body></html>');
    },
    'page.example.com/none': (_request, response) => {
      response.removeHeader('content-type');
      response.writeHead(200);
      response.end('<p>型なし</p>');
    },
    'page.example.com/gzip': (_request, response) => {
      response.writeHead(200, {
        'content-type': 'text/html',
        'content-encoding': 'gzip',
      });
      response.end(Buffer.from([0x1f, 0x8b, 0x08, 0x00]));
    },
    'page.example.com/bad-utf8': (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(Buffer.from([0x3c, 0x70, 0x3e, 0xff, 0xfe, 0x41]));
    },
    'page.example.com/nul': (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end(Buffer.from([0x41, 0x00, 0x42]));
    },
    'page.example.com/charset': (_request, response) => {
      response.writeHead(200, {
        'content-type': 'text/plain; charset=x-synthetic',
      });
      response.end('abc');
    },
  });
  const pdf = await r.fetch('https://page.example.com/pdf');
  expectReport(pdf, {
    outcome: 'unreadable_format',
    http_status: 200,
    bytes: 0,
  });
  assert.equal(pdf.result?.readable, false);
  assert.equal(pdf.result?.text, null);
  assert.equal(pdf.result?.content_type, 'application/pdf');
  expectReport(await r.fetch('https://page.example.com/xhtml'), {
    outcome: 'unreadable_format',
    bytes: 0,
  });
  expectReport(await r.fetch('https://page.example.com/none'), {
    outcome: 'unreadable_format',
    bytes: 0,
    result: null,
  });
  expectReport(await r.fetch('https://page.example.com/gzip'), {
    outcome: 'unreadable_format',
    bytes: 0,
  });
  expectReport(await r.fetch('https://page.example.com/bad-utf8'), {
    outcome: 'unreadable_format',
    bytes: 6,
  });
  expectReport(await r.fetch('https://page.example.com/nul'), {
    outcome: 'unreadable_format',
    bytes: 3,
  });
  expectReport(await r.fetch('https://page.example.com/charset'), {
    outcome: 'unreadable_format',
    bytes: 3,
  });
  // text/plain だけを求めた要求では、HTML を読まない。
  const r2 = await rig(t, { 'page.example.com/': html('<p>本文</p>') });
  expectReport(
    await r2.fetch('https://page.example.com/', {
      content_types: ['text/plain'],
    }),
    { outcome: 'unreadable_format', bytes: 0 },
  );
  assert.equal(r2.seen[0]?.headers.accept, 'text/plain');
});

test('本文が空（実行要素だけ・空白だけ・204）は empty_text', async (t) => {
  const r = await rig(t, {
    'page.example.com/script': html(
      '<html><head><title>題</title></head><body><script>render()</script><nav>メニュー</nav></body></html>',
    ),
    'page.example.com/blank': (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end(' \r\n\t\n');
    },
    'page.example.com/nocontent': (_request, response) => {
      response.writeHead(204);
      response.end();
    },
  });
  const script = await r.fetch('https://page.example.com/script');
  expectReport(script, {
    outcome: 'empty_text',
    http_status: 200,
    page_title: null,
  });
  assert.equal(script.result?.readable, false);
  expectReport(await r.fetch('https://page.example.com/blank'), {
    outcome: 'empty_text',
    bytes: 5,
  });
  expectReport(await r.fetch('https://page.example.com/nocontent'), {
    outcome: 'empty_text',
    http_status: 204,
    bytes: 0,
    result: null,
  });
});

test('会員限定: 401・407・認証を求める見出し・パスワードの入力欄は login_required', async (t) => {
  const r = await rig(t, {
    'page.example.com/401': html('<p>要ログイン</p>', {}, 401),
    'page.example.com/407': html('', {}, 407),
    'page.example.com/403-auth': html(
      '',
      { 'www-authenticate': 'Bearer' },
      403,
    ),
    'page.example.com/form': html(
      '<main><p>この記事は会員限定です。</p><form><input name="id"><input type="password" name="pw"></form></main>',
    ),
  });
  expectReport(await r.fetch('https://page.example.com/401'), {
    outcome: 'login_required',
    http_status: 401,
    bytes: 0,
    result: null,
  });
  expectReport(await r.fetch('https://page.example.com/407'), {
    outcome: 'login_required',
    http_status: 407,
  });
  expectReport(await r.fetch('https://page.example.com/403-auth'), {
    outcome: 'login_required',
    http_status: 403,
  });
  const form = await r.fetch('https://page.example.com/form');
  expectReport(form, {
    outcome: 'login_required',
    http_status: 200,
    page_title: null,
  });
  assert.equal(form.result?.readable, false);
  assert.equal(form.result?.text, null);
});

test('HTTP のエラー（403・404・500）は http_error で、本文を読まない', async (t) => {
  const r = await rig(t, {
    'page.example.com/403': html('<p>forbidden</p>', {}, 403),
    'page.example.com/500': html('<p>error</p>', {}, 500),
  });
  for (const [path, status] of [
    ['/403', 403],
    ['/missing', 404],
    ['/500', 500],
  ] as const)
    expectReport(await r.fetch(`https://page.example.com${path}`), {
      outcome: 'http_error',
      http_status: status,
      bytes: 0,
      result: null,
    });
});

// ---- 上限 ---------------------------------------------------------------------------------------

test('大きさ: ちょうど 2MB は読み、超えたら 2MB で打ち切って too_large', async (t) => {
  const r = await rig(t, {
    'page.example.com/exact': (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('a'.repeat(WEB_FETCH_MAX_BYTES));
    },
    'page.example.com/over': (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('a'.repeat(WEB_FETCH_MAX_BYTES + 1));
    },
  });
  const exact = await r.fetch('https://page.example.com/exact');
  expectReport(exact, { outcome: 'read', bytes: 2_000_000 });
  assert.equal(exact.result?.text?.length, 2_000_000);
  expectReport(await r.fetch('https://page.example.com/over'), {
    outcome: 'too_large',
    http_status: 200,
    bytes: 2_000_000,
    result: null,
    page_title: null,
  });
});

test('時間切れ: 応答の前・本文の途中のどちらでも 15 秒の上限で timeout（時計は手で進める）', async (t) => {
  const r = await rig(t, {
    'page.example.com/hang': () => undefined,
    'page.example.com/slow-body': (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.write('0123456789');
    },
  });
  const pending = r.fetch('https://page.example.com/hang');
  await r.nextRequest();
  r.expire();
  expectReport(await pending, {
    outcome: 'timeout',
    http_status: null,
    elapsed_ms: 15_000,
    bytes: 0,
    result: null,
  });
  const slow = r.fetch('https://page.example.com/slow-body');
  await r.nextRequest();
  // 本文の最初の 10 バイトが届くまで少し待ってから期限を切らせる（期限そのものは手で進める）。
  await new Promise((resolve) => setTimeout(resolve, 200));
  r.expire();
  expectReport(await slow, {
    outcome: 'timeout',
    http_status: 200,
    elapsed_ms: 15_000,
    bytes: 10,
  });
  // 名前を引く間の時間切れ。
  const r2 = await rig(
    t,
    {},
    {},
    {
      lookup: () => new Promise(() => undefined),
    },
  );
  const resolving = r2.fetch('https://page.example.com/');
  r2.expire();
  expectReport(await resolving, {
    outcome: 'timeout',
    http_status: null,
    bytes: 0,
  });
  assert.deepEqual(r2.connects, []);
});

test('リダイレクト: 3 回までは追い、4 回目は redirect_limit（3 回）', async (t) => {
  const r = await rig(t, {
    'page.example.com/r1': redirect('/r2', 301),
    'page.example.com/r2': redirect('https://other.example.org/r3', 307),
    'other.example.org/r3': redirect('/r4', 308),
    'other.example.org/r4': html('<p>着いた</p>'),
    'page.example.com/l1': redirect('/l2'),
    'page.example.com/l2': redirect('/l3'),
    'page.example.com/l3': redirect('/l4'),
    'page.example.com/l4': redirect('/l5'),
    'page.example.com/l5': html('<p>届かない</p>'),
  });
  const ok = await r.fetch('https://page.example.com/r1');
  expectReport(ok, { outcome: 'read', redirects: 3, http_status: 200 });
  assert.equal(ok.result?.final_url, 'https://other.example.org/r4');
  assert.equal(ok.result?.redirects, 3);
  // リダイレクトのたびに名前を引き直して検査する。
  assert.deepEqual(r.lookups, [
    'page.example.com',
    'page.example.com',
    'other.example.org',
    'other.example.org',
  ]);
  assert.deepEqual(r.connects, [
    PUBLIC_V4,
    PUBLIC_V4,
    PUBLIC_V4_B,
    PUBLIC_V4_B,
  ]);
  assert.deepEqual(r.serverNames, [
    'page.example.com',
    'page.example.com',
    'other.example.org',
    'other.example.org',
  ]);
  r.seen.length = 0;
  expectReport(await r.fetch('https://page.example.com/l1'), {
    outcome: 'redirect_limit',
    redirects: 3,
    http_status: null,
    bytes: 0,
  });
  assert.deepEqual(
    r.seen.map((entry) => entry.path),
    ['/l1', '/l2', '/l3', '/l4'],
  );
});

test('リダイレクトの循環は redirect_loop（自分へ・2 つの間）', async (t) => {
  const r = await rig(t, {
    'page.example.com/self': redirect('https://page.example.com/self#x'),
    'page.example.com/a': redirect('https://other.example.org/b'),
    'other.example.org/b': redirect('https://page.example.com/a'),
  });
  expectReport(await r.fetch('https://page.example.com/self'), {
    outcome: 'redirect_loop',
    redirects: 1,
  });
  expectReport(await r.fetch('https://page.example.com/a'), {
    outcome: 'redirect_loop',
    redirects: 2,
  });
});

test('リダイレクト先も検査する: プライベートに解ける名前・http:・既定外のポート・リテラルの IP', async (t) => {
  const r = await rig(
    t,
    {
      'page.example.com/to-private': redirect('https://inside.example.com/'),
      'page.example.com/to-http': redirect('http://page.example.com/plain'),
      'page.example.com/to-port': redirect('https://page.example.com:8443/'),
      'page.example.com/to-ip': redirect('https://169.254.169.254/latest'),
      'page.example.com/to-creds': redirect(withPassword('other.example.org')),
      'page.example.com/to-ftp': redirect('ftp://other.example.org/'),
    },
    {
      'page.example.com': [PUBLIC_V4],
      'inside.example.com': ['192.168.0.10'],
    },
  );
  const cases: [string, string][] = [
    ['/to-private', 'resolved_private'],
    ['/to-http', 'not_https'],
    ['/to-port', 'port'],
    ['/to-ip', 'private_target'],
    ['/to-creds', 'credentials'],
    ['/to-ftp', 'not_https'],
  ];
  for (const [path, reason] of cases)
    expectReport(await r.fetch(`https://page.example.com${path}`), {
      outcome: 'blocked_target',
      block_reason: reason as WebPageFetchReport['block_reason'],
      redirects: 1,
      bytes: 0,
      http_status: null,
    });
  // 断った先へは 1 度も接続していない（つないだのは最初のページだけ）。
  assert.deepEqual(r.connects, Array(cases.length).fill(PUBLIC_V4));
  assert.ok(r.seen.every((entry) => entry.host === 'page.example.com'));
});

test('リダイレクトで受け取った Cookie を次の要求に付けない。Location の無い 3xx・追わない 3xx は network_error', async (t) => {
  const r = await rig(t, {
    'page.example.com/set': redirect('/next', 302, {
      'set-cookie': 'session=synthetic; Secure; Path=/',
    }),
    'page.example.com/next': html('<p>次</p>'),
    'page.example.com/no-location': (_request, response) => {
      response.writeHead(302);
      response.end();
    },
    'page.example.com/not-modified': (_request, response) => {
      response.writeHead(304);
      response.end();
    },
    'page.example.com/bad-location': redirect('https://[::1'),
  });
  expectReport(await r.fetch('https://page.example.com/set'), {
    outcome: 'read',
    redirects: 1,
  });
  assert.equal(r.seen[1]?.path, '/next');
  assert.equal(r.seen[1]?.headers.cookie, undefined);
  for (const path of ['/no-location', '/not-modified', '/bad-location'])
    expectReport(await r.fetch(`https://page.example.com${path}`), {
      outcome: 'network_error',
      http_status: null,
      bytes: 0,
      result: null,
    });
});

// ---- 接続の失敗 ---------------------------------------------------------------------------------

test('名前が引けない・答えが空・接続できない・証明書を信頼できない・途中で切れたは network_error', async (t) => {
  const r = await rig(
    t,
    {
      'page.example.com/cut': (_request, response) => {
        response.writeHead(200, {
          'content-type': 'text/plain',
          'content-length': '100',
        });
        response.write('途中まで');
        setTimeout(() => response.socket?.destroy(), 20);
      },
    },
    { 'page.example.com': [PUBLIC_V4], 'empty.example.com': [] },
  );
  for (const url of [
    'https://unknown.example.net/',
    'https://empty.example.com/',
    'https://page.example.com/cut',
  ])
    expectReport(await r.fetch(url), {
      outcome: 'network_error',
      http_status: null,
      bytes: 0,
      result: null,
    });
  // 閉じたポートへの接続。
  const closed = createNetServer();
  await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const closedPort = (closed.address() as AddressInfo).port;
  await new Promise((resolve) => closed.close(resolve));
  const refused = createWebPageFetcher({
    ...r.options,
    connectTo: () => ({ host: '127.0.0.1', port: closedPort }),
  });
  expectReport(
    await refused.fetchPage(webFetchRequestFor('https://page.example.com/')),
    { outcome: 'network_error', http_status: null },
  );
  // 模擬の証明書を信頼しない（製品の既定の CA）と、TLS で失敗して本文を読まない。
  const untrusted = createWebPageFetcher({
    lookup: r.options.lookup as NonNullable<WebPageFetcherOptions['lookup']>,
    connectTo: r.options.connectTo as NonNullable<
      WebPageFetcherOptions['connectTo']
    >,
  });
  const before = r.seen.length;
  expectReport(
    await untrusted.fetchPage(
      webFetchRequestFor('https://page.example.com/cut'),
    ),
    { outcome: 'network_error', http_status: null },
  );
  assert.equal(r.seen.length, before);
});

test('上限の外の要求・Cookie を送る要求は作れない（例外）', async (t) => {
  const r = await rig(t, {});
  const base = webFetchRequestFor('https://page.example.com/');
  assert.ok(contract.valid('WebFetchRequest', base));
  const bad: Partial<Record<keyof WebFetchRequest, unknown>>[] = [
    { max_bytes: WEB_FETCH_MAX_BYTES + 1 },
    { max_bytes: 0 },
    { timeout_ms: 15_001 },
    { max_redirects: 4 },
    { max_redirects: -1 },
    { content_types: [] },
    { content_types: ['application/pdf'] },
    { content_types: ['text/html', 'text/html'] },
    { send_cookies: true },
    { schema: 'buddy.web-fetch.v2' },
  ];
  for (const change of bad)
    await assert.rejects(
      r.fetch('https://page.example.com/', change as Partial<WebFetchRequest>),
      /web_fetch_request_invalid/u,
      JSON.stringify(change),
    );
  assert.deepEqual(r.lookups, []);
});

// ---- 実行器の取得の口 ---------------------------------------------------------------------------

test('取得の口: read は出典の ID・題・本文・取得時刻を持ち、それ以外は持たない。例外を投げない', async (t) => {
  const r = await rig(t, {
    'page.example.com/ok': html('<title>題</title><p>口の本文</p>'),
    'page.example.com/gone': html('', {}, 410),
  });
  const port: ResearchFetchPort = createResearchFetchPort({
    fetcher: createWebPageFetcher(r.options),
    newId: () => SOURCE_ID,
  });
  const fetchHit = (ref: string): Promise<ResearchFetchOutcome> =>
    port.fetch({ query_id: QUERY_ID, hit: { ref } });
  const read = await fetchHit('https://page.example.com/ok');
  assert.deepEqual(
    { ...read, bytes: 0 },
    {
      outcome: 'read',
      source_id: SOURCE_ID,
      http_status: 200,
      redirects: 0,
      bytes: 0,
      elapsed_ms: 0,
      page_title: '題',
      text: '口の本文',
      fetched_at: '2026-11-29T01:02:03.000Z',
    },
  );
  assert.ok(read.bytes > 0);
  assert.deepEqual(await fetchHit('https://page.example.com/gone'), {
    outcome: 'http_error',
    source_id: null,
    http_status: 410,
    redirects: 0,
    bytes: 0,
    elapsed_ms: 0,
    page_title: null,
    text: null,
    fetched_at: null,
  });
  assert.deepEqual(await fetchHit('http://page.example.com/ok'), {
    outcome: 'blocked_target',
    source_id: null,
    http_status: null,
    redirects: 0,
    bytes: 0,
    elapsed_ms: 0,
    page_title: null,
    text: null,
    fetched_at: null,
  });
  // 取得器が例外を投げても、口は network_error を返す。
  const throwing = createResearchFetchPort({
    fetcher: { fetchPage: () => Promise.reject(new Error('synthetic')) },
  });
  const failed = await throwing.fetch({
    query_id: QUERY_ID,
    hit: { ref: 'https://page.example.com/ok' },
  });
  assert.equal(failed.outcome, 'network_error');
  assert.equal(failed.http_status, null);
  // read の報告に本文が無ければ、根拠にせず network_error に写す。
  const hollow = createResearchFetchPort({
    fetcher: {
      fetchPage: () =>
        Promise.resolve({
          outcome: 'read',
          http_status: 200,
          redirects: 0,
          bytes: 10,
          elapsed_ms: 5,
          block_reason: null,
          page_title: '題',
          result: null,
        }),
    },
  });
  const mapped = await hollow.fetch({ query_id: QUERY_ID, hit: { ref: 'x' } });
  assert.equal(mapped.outcome, 'network_error');
  assert.equal(mapped.source_id, null);
  assert.equal(mapped.http_status, null);
  assert.equal(mapped.text, null);
});
