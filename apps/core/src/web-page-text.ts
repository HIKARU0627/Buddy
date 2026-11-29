// 公開 Web 調査の取得した本文の読み取り（B12-04、ADR 0208、ADR 0077・0129）。
//
// 取得した応答の bytes から、根拠に使う本文（テキスト）とページの題を取り出す。Node の API は使わず
// （TextDecoder は標準）、依存も足さない。HTML は軽い字句解析で読み、DOM は作らない。
// - 文字コード: BOM → Content-Type の charset → （HTML だけ）先頭 1024 バイトの meta の charset → UTF-8 の順で決める。
//   不正なバイト列・知らない文字コード・NUL を含むものは読めない（unreadable_format）として推測で通さない（U767）。
// - 本文に入れないもの: script・style などの実行・装飾の要素、コメント、属性の値、hidden／aria-hidden の要素、
//   ナビゲーション・脇・フッター・フォーム（U768）。main があれば main の中だけ、無くて article があれば article の中だけを読む。
// - パスワードの入力欄があるページは、会員限定（login_required）の見分けの材料として呼び出し側へ知らせる（U769）。
// - 結果は文字列だけで、保存も記録もしない（本文を保存しない。ADR 0126）。

// 取り出したページの題の上限（WebSourceRecord.page_title の maxLength と同じ。コードポイントで数える）。
export const WEB_PAGE_TITLE_MAX = 200;

export interface MediaType {
  // 小文字の type/subtype（例: text/html）。
  readonly essence: string;
  // charset の引数（小文字、引用符を外したもの）。無ければ null。
  readonly charset: string | null;
}

// Content-Type の値を読む。形が崩れていれば null（呼び出し側は読めない形式として扱う）。
export function parseMediaType(value: string | undefined): MediaType | null {
  if (value === undefined) return null;
  const [head, ...params] = value.split(';');
  const essence = (head ?? '').trim().toLowerCase();
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/u.test(essence)) return null;
  let charset: string | null = null;
  for (const param of params) {
    const index = param.indexOf('=');
    if (index < 0) continue;
    const name = param.slice(0, index).trim().toLowerCase();
    if (name !== 'charset' || charset !== null) continue;
    const raw = param
      .slice(index + 1)
      .trim()
      .replace(/^"(.*)"$/u, '$1')
      .trim()
      .toLowerCase();
    if (raw.length > 0) charset = raw;
  }
  return { essence, charset };
}

// HTML の先頭 1024 バイトから meta の charset を探す（WHATWG の prescan の簡略版）。
function metaCharset(bytes: Uint8Array): string | null {
  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  for (const match of head.matchAll(/<meta\b([^>]*)>/giu)) {
    const attrs = parseAttributes(match[1] ?? '');
    const direct = attrs.get('charset');
    if (direct !== undefined && direct.trim().length > 0)
      return direct.trim().toLowerCase();
    const equiv = attrs.get('http-equiv');
    const content = attrs.get('content');
    if (
      equiv !== undefined &&
      equiv.trim().toLowerCase() === 'content-type' &&
      content !== undefined
    ) {
      const found = /charset\s*=\s*["']?([^"';\s]+)/iu.exec(content);
      if (found) return (found[1] ?? '').toLowerCase();
    }
  }
  return null;
}

function bomEncoding(
  bytes: Uint8Array,
): { label: string; skip: number } | null {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    return { label: 'utf-8', skip: 3 };
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return { label: 'utf-16be', skip: 2 };
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return { label: 'utf-16le', skip: 2 };
  return null;
}

// bytes を文字列にする。読めなければ null（知らない文字コード・不正なバイト列・NUL を含む）。
export function decodeBody(
  bytes: Uint8Array,
  media: MediaType,
  html: boolean,
): string | null {
  const bom = bomEncoding(bytes);
  const label =
    bom?.label ??
    media.charset ??
    (html ? metaCharset(bytes) : null) ??
    'utf-8';
  let text: string;
  try {
    // fatal: 不正なバイト列を置換文字で埋めて読めたことにしない（U767）。BOM は上で外す。
    text = new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(
      bytes.subarray(bom?.skip ?? 0),
    );
  } catch {
    return null;
  }
  // NUL を含むものは文書の本文ではない（ラベルを偽った二進のファイル）として読まない。
  if (text.includes('\u0000')) return null;
  return text;
}

// ---- 文字参照 -----------------------------------------------------------------------------------

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  middot: '·',
  bull: '•',
  yen: '¥',
  euro: '€',
  pound: '£',
  cent: '¢',
  times: '×',
  divide: '÷',
  deg: '°',
  para: '¶',
  sect: '§',
  shy: '',
  zwj: '',
  zwnj: '',
};

function codePointText(value: number): string {
  if (
    !Number.isInteger(value) ||
    value <= 0 ||
    value > 0x10ffff ||
    (value >= 0xd800 && value <= 0xdfff)
  )
    return '�';
  return String.fromCodePoint(value);
}

// 名前の文字参照（表にあるものだけ）と数値の文字参照を戻す。知らない名前はそのまま残す。
export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,8})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,31}));/gu,
    (whole, dec?: string, hex?: string, name?: string) => {
      if (dec !== undefined) return codePointText(Number.parseInt(dec, 10));
      if (hex !== undefined) return codePointText(Number.parseInt(hex, 16));
      const named = NAMED_ENTITIES[(name ?? '').toLowerCase()];
      return named ?? whole;
    },
  );
}

// ---- 空白の整え ---------------------------------------------------------------------------------

// 制御文字（改行・タブ以外）と BOM を除き、行ごとに空白を詰める。空行は 1 つにまとめる（blankLines が false なら
// 空行を残さない。HTML はブロックの区切りを改行にするので、空行を段落の区切りとして意味づけない）。
export function normalizeText(text: string, blankLines = true): string {
  const lines = text
    .replace(/\r\n?/gu, '\n')
    // C0（\t・\n を除く）・DEL・C1・BOM（ZWNBSP）を除く。
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\ufeff]/gu, '')
    .split('\n')
    .map((line) => line.replace(/[\t \u00a0\u3000]+/gu, ' ').trim());
  const out: string[] = [];
  for (const line of lines) {
    if (line.length === 0) {
      if (blankLines && out.length > 0 && out[out.length - 1] !== '')
        out.push('');
      continue;
    }
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

// 題をそろえる: 文字参照を戻し、空白を 1 つに詰め、200 コードポイントまでにする。空なら null。
export function normalizeTitle(raw: string): string | null {
  const flat = normalizeText(decodeEntities(raw)).replace(/\s+/gu, ' ').trim();
  if (flat.length === 0) return null;
  const clipped = [...flat].slice(0, WEB_PAGE_TITLE_MAX).join('').trim();
  return clipped.length === 0 ? null : clipped;
}

// ---- HTML の字句解析 ----------------------------------------------------------------------------

// 中身を HTML として読まない要素（終わりのタグまでを生の文字として飛ばす）。title は題として読む。
const RAW_TEXT = new Set([
  'script',
  'style',
  'textarea',
  'title',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
  'plaintext',
]);

// 中身を本文に入れない要素（U768）。同じ名前の入れ子を数え、閉じるまで飛ばす。
const SKIPPED = new Set([
  'head',
  'template',
  'svg',
  'math',
  'nav',
  'aside',
  'footer',
  'form',
  'select',
  'button',
  'object',
  'canvas',
  'audio',
  'video',
  'map',
  'dialog',
]);

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

// 区切りとして改行を置く要素。
const BLOCK = new Set([
  'address',
  'article',
  'blockquote',
  'br',
  'caption',
  'dd',
  'details',
  'div',
  'dl',
  'dt',
  'figcaption',
  'figure',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'thead',
  'tfoot',
  'tr',
  'ul',
]);
const CELL = new Set(['td', 'th']);

function parseAttributes(text: string): Map<string, string> {
  const attrs = new Map<string, string>();
  for (const match of text.matchAll(
    /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu,
  )) {
    const name = (match[1] ?? '').toLowerCase();
    if (attrs.has(name)) continue;
    attrs.set(name, decodeEntities(match[2] ?? match[3] ?? match[4] ?? ''));
  }
  return attrs;
}

// タグの終わり（引用符の中の > を飛ばす）。見つからなければ -1。
function tagEnd(html: string, from: number): number {
  let quote: string | null = null;
  for (let index = from; index < html.length; index += 1) {
    const char = html[index];
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '>') return index;
  }
  return -1;
}

// 生の文字の要素の終わりのタグ（</name の後が空白・/・> か終わり）の位置。無ければ html.length。
function rawTextEnd(html: string, from: number, name: string): number {
  const pattern = new RegExp(`</${name}(?=[\\s/>]|$)`, 'giu');
  pattern.lastIndex = from;
  const found = pattern.exec(html);
  return found ? found.index : html.length;
}

export interface HtmlText {
  readonly title: string | null;
  readonly text: string;
  // パスワードの入力欄（input type=password）があった。会員限定の見分けの材料（U769）。
  readonly passwordField: boolean;
}

interface Segment {
  readonly text: string;
  readonly inMain: boolean;
  readonly inArticle: boolean;
}

function hiddenElement(attrs: Map<string, string>): boolean {
  if (attrs.has('hidden')) return true;
  if ((attrs.get('aria-hidden') ?? '').trim().toLowerCase() === 'true')
    return true;
  const style = (attrs.get('style') ?? '').toLowerCase().replace(/\s+/gu, '');
  return style.includes('display:none') || style.includes('visibility:hidden');
}

// HTML から題と本文を取り出す。形の崩れた HTML は安全側（閉じない除外の要素は最後まで除外）に読む。
export function extractHtmlText(html: string): HtmlText {
  const segments: Segment[] = [];
  let title: string | null = null;
  let passwordField = false;
  let skipName: string | null = null;
  let skipDepth = 0;
  let mainDepth = 0;
  let articleDepth = 0;
  let foreignDepth = 0; // svg・math の中（題を拾わない）
  const emit = (text: string): void => {
    if (skipName !== null || text.length === 0) return;
    segments.push({
      text,
      inMain: mainDepth > 0,
      inArticle: articleDepth > 0,
    });
  };
  let index = 0;
  while (index < html.length) {
    const open = html.indexOf('<', index);
    if (open < 0) {
      emit(decodeEntities(html.slice(index)));
      break;
    }
    if (open > index) emit(decodeEntities(html.slice(index, open)));
    // コメント・宣言・処理命令。
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      index = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html[open + 1] === '!' || html[open + 1] === '?') {
      const end = html.indexOf('>', open + 2);
      index = end < 0 ? html.length : end + 1;
      continue;
    }
    const tag = /^<(\/?)([A-Za-z][A-Za-z0-9:-]*)/u.exec(
      html.slice(open, open + 80),
    );
    if (!tag) {
      // タグでない < は文字として扱う。
      emit('<');
      index = open + 1;
      continue;
    }
    const closing = tag[1] === '/';
    const name = (tag[2] ?? '').toLowerCase();
    const end = tagEnd(html, open + tag[0].length);
    if (end < 0) {
      // 閉じないタグで終わる。残りは本文にしない。
      break;
    }
    const inner = html.slice(open + tag[0].length, end);
    index = end + 1;
    if (closing) {
      if (skipName !== null) {
        if (name === skipName) {
          skipDepth -= 1;
          if (skipDepth === 0) skipName = null;
        }
        if (name === 'svg' || name === 'math')
          foreignDepth = Math.max(0, foreignDepth - 1);
        continue;
      }
      if (name === 'main') mainDepth = Math.max(0, mainDepth - 1);
      if (name === 'article') articleDepth = Math.max(0, articleDepth - 1);
      if (BLOCK.has(name)) emit('\n');
      else if (CELL.has(name)) emit(' ');
      continue;
    }
    const attrs = parseAttributes(inner);
    const selfClosing = /\/\s*$/u.test(inner);
    // パスワードの入力欄は、除外の要素（form など）の中でも見る。
    if (
      name === 'input' &&
      (attrs.get('type') ?? '').trim().toLowerCase() === 'password'
    )
      passwordField = true;
    if (RAW_TEXT.has(name)) {
      const stop = rawTextEnd(html, index, name);
      if (name === 'title' && title === null && foreignDepth === 0)
        title = normalizeTitle(html.slice(index, stop));
      const close = stop >= html.length ? -1 : tagEnd(html, stop + 2);
      index = close < 0 ? html.length : close + 1;
      continue;
    }
    if (VOID.has(name) || selfClosing) {
      if (skipName === null && BLOCK.has(name)) emit('\n');
      continue;
    }
    if (name === 'svg' || name === 'math') foreignDepth += 1;
    if (skipName !== null) {
      if (name === skipName) skipDepth += 1;
      continue;
    }
    if (SKIPPED.has(name) || hiddenElement(attrs)) {
      skipName = name;
      skipDepth = 1;
      continue;
    }
    if (name === 'main') mainDepth += 1;
    if (name === 'article') articleDepth += 1;
    if (BLOCK.has(name)) emit('\n');
    else if (CELL.has(name)) emit(' ');
  }
  const pick = segments.some((segment) => segment.inMain)
    ? segments.filter((segment) => segment.inMain)
    : segments.some((segment) => segment.inArticle)
      ? segments.filter((segment) => segment.inArticle)
      : segments;
  return {
    title,
    text: normalizeText(pick.map((segment) => segment.text).join(''), false),
    passwordField,
  };
}
