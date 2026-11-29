// 公開 Web 調査の本文の取り出し（B12-04、ADR 0208）の試験。合成の HTML・文字列だけを使い、期待値は手で書いた。
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WEB_PAGE_TITLE_MAX,
  decodeBody,
  decodeEntities,
  extractHtmlText,
  normalizeText,
  parseMediaType,
} from './web-page-text.js';

test('Content-Type は type/subtype と charset だけを小文字で読み、崩れた形は null', () => {
  assert.deepEqual(parseMediaType('Text/HTML; Charset="Shift_JIS"'), {
    essence: 'text/html',
    charset: 'shift_jis',
  });
  assert.deepEqual(parseMediaType('text/plain'), {
    essence: 'text/plain',
    charset: null,
  });
  assert.deepEqual(parseMediaType('text/html; charset=utf-8; charset=x'), {
    essence: 'text/html',
    charset: 'utf-8',
  });
  assert.equal(parseMediaType(undefined), null);
  assert.equal(parseMediaType(''), null);
  assert.equal(parseMediaType('html'), null);
  assert.equal(parseMediaType('text/ html'), null);
});

const html = { essence: 'text/html', charset: null } as const;
const plain = { essence: 'text/plain', charset: null } as const;

test('文字コードは BOM・charset・meta・UTF-8 の順で決め、読めなければ null', () => {
  // 「日本語」の Shift_JIS（93 FA 96 7B 8C EA）と UTF-8。
  const sjis = Uint8Array.from([0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]);
  assert.equal(
    decodeBody(sjis, { essence: 'text/plain', charset: 'shift_jis' }, false),
    '日本語',
  );
  // charset が無いと UTF-8 として読み、不正なバイト列なので読めない（置換文字で通さない）。
  assert.equal(decodeBody(sjis, plain, false), null);
  // HTML の meta の charset（先頭 1024 バイトの中）。
  const meta = Uint8Array.from([
    ...Buffer.from('<meta charset="Shift_JIS"><p>', 'latin1'),
    ...sjis,
  ]);
  assert.equal(
    decodeBody(meta, html, true),
    '<meta charset="Shift_JIS"><p>日本語',
  );
  // http-equiv の形。
  const equiv = Uint8Array.from([
    ...Buffer.from(
      '<meta http-equiv="Content-Type" content="text/html; charset=shift_jis">',
      'latin1',
    ),
    ...sjis,
  ]);
  assert.equal(
    decodeBody(equiv, html, true),
    '<meta http-equiv="Content-Type" content="text/html; charset=shift_jis">日本語',
  );
  // text/plain は meta を見ない。
  assert.equal(decodeBody(meta, plain, false), null);
  // BOM は charset より先。BOM そのものは本文に入れない。
  const bom = Uint8Array.from([
    0xef,
    0xbb,
    0xbf,
    ...Buffer.from('本文', 'utf8'),
  ]);
  assert.equal(
    decodeBody(bom, { essence: 'text/plain', charset: 'shift_jis' }, false),
    '本文',
  );
  // UTF-16LE の BOM。
  assert.equal(
    decodeBody(
      Uint8Array.from([0xff, 0xfe, 0x41, 0x00, 0x42, 0x00]),
      plain,
      false,
    ),
    'AB',
  );
  // 知らない文字コード・NUL を含むもの。
  assert.equal(
    decodeBody(
      Buffer.from('abc', 'utf8'),
      { essence: 'text/plain', charset: 'x-unknown-charset' },
      false,
    ),
    null,
  );
  assert.equal(
    decodeBody(Uint8Array.from([0x41, 0x00, 0x42]), plain, false),
    null,
  );
});

test('文字参照は表の名前と数値を戻し、知らない名前・不正な数値はそのまま／置換文字', () => {
  assert.equal(
    decodeEntities(
      'A&amp;B &lt;x&gt; &quot;&#39;&#x41;&#12354; &copy;&unknown; &amp',
    ),
    'A&B <x> "\'Aあ ©&unknown; &amp',
  );
  assert.equal(decodeEntities('&#0;&#xD800;&#x110000;'), '���');
});

test('空白の整え: 制御文字を除き、行の空白を詰め、空行を 1 つにまとめる', () => {
  assert.equal(
    normalizeText(
      '  一行目\u0007 \t 続き  \r\n\r\n\r\n\u3000二行目\u00a0\u00a0x\n\n',
    ),
    '一行目 続き\n\n二行目 x',
  );
  assert.equal(normalizeText(' \n\t\n'), '');
});

test('HTML: script・style・コメント・属性の値・head を本文に入れず、題を取り出す', () => {
  const page = extractHtmlText(
    [
      '<!doctype html><html><head><title> 合成の &amp; 題 </title>',
      '<meta name="description" content="入れない説明">',
      '<style>p { color: red }</style><script>var s = "</p>入れない";</script></head>',
      '<body><!-- 入れないコメント --><h1 class="入れない属性">見出し</h1>',
      '<p>一つ目の<b>段落</b>です。</p><p data-x="a>b">二つ目&nbsp;の段落</p>',
      '<script type="module">document.write("<p>入れない</p>")</script>',
      '<noscript>入れない</noscript><template><p>入れない</p></template>',
      '</body></html>',
    ].join(''),
  );
  assert.equal(page.title, '合成の & 題');
  assert.equal(page.text, '見出し\n一つ目の段落です。\n二つ目 の段落');
  assert.equal(page.passwordField, false);
});

test('HTML: main があれば main の中だけ、無くて article があれば article の中だけを読む', () => {
  const withMain = extractHtmlText(
    '<body><header>サイト名</header><nav>メニュー</nav><main><h2>記事</h2><p>本文A</p></main><footer>著作権</footer></body>',
  );
  assert.equal(withMain.text, '記事\n本文A');
  const withArticle = extractHtmlText(
    '<body><div>広告の枠</div><article><header><h1>記事の題</h1></header><p>本文B</p></article><article><p>本文C</p></article></body>',
  );
  assert.equal(withArticle.text, '記事の題\n本文B\n本文C');
  const bodyOnly = extractHtmlText(
    '<body><header>サイト名</header><nav><ul><li>メニュー</li></ul></nav><div>本文D</div><aside>脇</aside><form><label>検索</label><input name="q"></form><footer>フッター</footer></body>',
  );
  assert.equal(bodyOnly.text, 'サイト名\n本文D');
});

test('HTML: 隠した要素・同じ名前の入れ子・表・改行のタグ', () => {
  const page = extractHtmlText(
    [
      '<div>見える</div>',
      '<div hidden><div>隠す</div><div>隠す2</div></div>',
      '<p aria-hidden="true">隠す3</p>',
      '<span style="display: none">隠す4</span>',
      '<nav><nav>入れ子</nav>まだ nav</nav>',
      '<table><tr><td>セル1</td><td>セル2</td></tr><tr><th>見出し</th></tr></table>',
      '行1<br>行2<br/>行3',
      '<svg><title>図の題</title><text>図</text></svg>',
    ].join(''),
  );
  assert.equal(page.text, '見える\nセル1 セル2\n見出し\n行1\n行2\n行3');
  // svg の中の title は題にしない。
  assert.equal(page.title, null);
});

test('HTML: 形の崩れ（閉じない script・閉じないタグ・タグでない <・大文字）を安全側に読む', () => {
  assert.equal(
    extractHtmlText('<P>前</P><SCRIPT>alert(1)<p>入れない').text,
    '前',
  );
  assert.equal(extractHtmlText('<p>a < b かつ 1<2</p>').text, 'a < b かつ 1<2');
  assert.equal(extractHtmlText('<p>前<div class="x').text, '前');
  // 閉じない除外の要素は最後まで除外する。
  assert.equal(extractHtmlText('<p>前</p><nav><p>後').text, '前');
  // 空の本文。
  assert.equal(
    extractHtmlText(
      '<html><head><title>題だけ</title></head><body><script>x()</script></body></html>',
    ).text,
    '',
  );
});

test('HTML: パスワードの入力欄を見つける（form の中・大文字・引用符なしも）', () => {
  assert.equal(
    extractHtmlText(
      '<main><p>会員の方はログイン</p><form><input name="id"><INPUT TYPE=Password name="pw"></form></main>',
    ).passwordField,
    true,
  );
  assert.equal(extractHtmlText("<input type='password'>").passwordField, true);
  assert.equal(
    extractHtmlText('<input type="text" value="password"><p>password</p>')
      .passwordField,
    false,
  );
  // script の中の文字列はタグとして読まない。
  assert.equal(
    extractHtmlText(
      '<script>const s = "<input type=password>";</script><p>本文</p>',
    ).passwordField,
    false,
  );
});

test('題は空白を詰めて 200 コードポイントまで、空なら null', () => {
  const long = '題'.repeat(WEB_PAGE_TITLE_MAX + 5);
  const page = extractHtmlText(`<title>${long}</title><p>本文</p>`);
  assert.equal(page.title, '題'.repeat(WEB_PAGE_TITLE_MAX));
  // サロゲートペアは 1 文字に数える。
  const emoji = extractHtmlText(
    `<title>${'😀'.repeat(WEB_PAGE_TITLE_MAX + 1)}</title>`,
  );
  assert.equal([...(emoji.title ?? '')].length, WEB_PAGE_TITLE_MAX);
  assert.equal(extractHtmlText('<title> \n </title><p>x</p>').title, null);
  assert.equal(extractHtmlText('<title>一\n  二</title>').title, '一 二');
});
