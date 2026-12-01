// iCUE のウィジェット（XENEON EDGE。ADR 0212）。依存なしの素の JS（iCUE の Chromium で動く。モジュールにしない）。
// - 同じ PC の Buddy のデスクトップアプリが 127.0.0.1:47815 で開く読み取り専用の口から、要約（件数・金額の合計・状態）
//   だけを 15 秒ごとに読む。トークンは iCUE の設定欄（window.buddyToken）から読み、Authorization の見出しで送る。
// - 押せるのは「Buddy を開く」だけ（Buddy の窓を出す）。承認・実行・気づきの操作はしない。
// - 枠の大きさ（小 840 × 344、中 1680 × 344、大 840 × 696、特大 2536 × 696、縦置き）で配置を組み替える。
// - 受け取った文字は textContent でだけ描く（HTML として解釈しない）。
// - XENEON EDGE では iCUE の onICUEInitialized が来ないことがあるので、待たずに始める。
(function (root) {
  'use strict';

  var PORT = 47815;
  var BASE = 'http://127.0.0.1:' + PORT;
  var POLL_MS = 15000;
  var SCHEMA = 'buddy.edge-widget-summary.v1';

  var KIND_LABELS = {
    schedule_overlap: '予定の重複',
    mail_deadline: 'メールの期限',
    mail_reply: '返信の依頼',
    research_done: '調査の完了',
  };
  var VOICE_LABELS = {
    waiting_wake_word: '呼びかけ待ち',
    conversation_live: '会話中',
    reading_aloud: '読み上げ中',
    device_stopped: 'この端末では停止中',
    global_stopped: '全体停止中',
    budget_voice_stopped: '予算の上限で停止中',
    private_voice_off: '記録しない会話のため OFF',
    listening_text_reply: '聞き取り中（文字で返す）',
  };

  // --- 配置 ---

  // strip: 横に 4 枚（中 1680 × 344・特大 2536 × 696 など、縦横比 3 以上）。
  // pair: 横に 2 枚（小 840 × 344 など、縦横比 2 以上 3 未満）。
  // grid: 2 × 2（大 840 × 696 など、四角に近い）。column: 縦に積む（縦置き）。
  // 短い辺が 400 未満なら compact（文字と余白を詰める）。
  function layoutFor(width, height) {
    var w = width > 0 ? width : 1;
    var h = height > 0 ? height : 1;
    var ratio = w / h;
    var kind =
      ratio >= 3
        ? 'strip'
        : ratio >= 2
          ? 'pair'
          : ratio <= 0.6
            ? 'column'
            : 'grid';
    // 特大の枠（短い辺 600 以上・長い辺 1600 以上）なら large（全体を 1.6 倍に描き、離れても読めるようにする）。
    return {
      kind: kind,
      compact: Math.min(w, h) < 400,
      large: Math.min(w, h) >= 600 && Math.max(w, h) >= 1600,
    };
  }

  // --- 表示の値 ---

  function yen(amount) {
    var sign = amount < 0 ? '-' : '';
    return (
      sign +
      String(Math.abs(Math.trunc(amount))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    );
  }

  function clockOf(date) {
    var days = ['日', '月', '火', '水', '木', '金', '土'];
    return {
      time:
        String(date.getHours()).padStart(2, '0') +
        ':' +
        String(date.getMinutes()).padStart(2, '0'),
      date:
        date.getMonth() +
        1 +
        '月' +
        date.getDate() +
        '日（' +
        days[date.getDay()] +
        '）',
    };
  }

  // 要約（または読めなかった理由）から、描く値を作る。fault は null か
  // 'no_token' | 'token' | 'unreachable' | 'rate_limited' | 'closed' | 'invalid'。
  function viewOf(summary, fault) {
    if (fault === 'no_token')
      return {
        kind: 'notice',
        tone: 'warning',
        text: 'iCUE のこのウィジェットの設定欄「Buddy のトークン」に、Buddy のトレイの「iCUE のウィジェットとの接続を開く…」で表示したトークンを貼ってください。',
      };
    if (fault === 'token')
      return {
        kind: 'notice',
        tone: 'warning',
        text: 'トークンが違います。Buddy のトレイの「トークンを作り直す」で作り直し、設定欄に貼り直してください。',
      };
    if (fault === 'unreachable' || fault === 'closed')
      return {
        kind: 'notice',
        tone: 'warning',
        text: 'Buddy に届きません。この PC で Buddy が起動していて、トレイでウィジェットとの接続を開いているか確かめてください。',
      };
    if (fault === 'rate_limited')
      return {
        kind: 'notice',
        tone: 'warning',
        text: '読む回数が多すぎるため、少し待ってから読み直します。',
      };
    if (fault === 'invalid' || summary === null || summary.schema !== SCHEMA)
      return {
        kind: 'notice',
        tone: 'warning',
        text: 'Buddy から読めた内容の形が違います。Buddy とウィジェットの版を確かめてください。',
      };
    if (summary.state === 'locked')
      return {
        kind: 'notice',
        tone: 'muted',
        text: 'Buddy の PC がロック中のため、中身を隠しています。',
      };
    if (summary.state === 'stopped')
      return {
        kind: 'notice',
        tone: 'neutral',
        text: 'この端末の声と入力を止めているため、中身を出していません。再開は Buddy の窓で行います。',
        open: true,
      };
    if (summary.state === 'unpaired')
      return {
        kind: 'notice',
        tone: 'warning',
        text: 'この PC の Buddy はまだ本体に登録されていません。Buddy の窓で登録してください。',
        open: true,
      };
    if (summary.state === 'offline')
      return {
        kind: 'notice',
        tone: 'warning',
        text: '本体に接続していないため、読めません。',
        open: true,
      };
    if (summary.state !== 'ready') return viewOf(null, 'invalid');
    var c = summary.candidates;
    var h = summary.household;
    return {
      kind: 'ready',
      candidates:
        c.fetch === 'unavailable'
          ? { unread: true }
          : {
              unread: false,
              stale: c.fetch === 'stale',
              newCount: c.new_count,
              openCount: c.open_count,
              next:
                c.next === null
                  ? null
                  : (KIND_LABELS[c.next.kind] || '気づき') + '・' + c.next.due,
            },
      household:
        h.fetch === 'unavailable'
          ? { unread: true }
          : {
              unread: false,
              stale: h.fetch === 'stale',
              month:
                h.month === null ? null : Number(h.month.slice(5, 7)) + '月',
              expense: h.expense_yen,
              budget: h.budget,
            },
      privateMode: summary.private_mode,
      voice:
        summary.voice === null
          ? '使っていません'
          : VOICE_LABELS[summary.voice] || '状態を確かめられません',
      attention: summary.attention,
    };
  }

  // --- 描く（textContent だけ） ---

  function el(doc, tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function tile(doc, name, title) {
    var section = el(doc, 'section', 'tile tile--' + name);
    section.setAttribute('data-tile', name);
    if (title) section.appendChild(el(doc, 'h2', 'tile__title', title));
    return section;
  }

  function big(doc, value, unit) {
    var p = el(doc, 'p', 'big');
    p.appendChild(el(doc, 'span', 'big__value', value));
    p.appendChild(el(doc, 'span', 'big__unit', unit));
    return p;
  }

  function line(doc, mark, text, tone) {
    var p = el(doc, 'p', 'line line--' + (tone || 'neutral'));
    p.appendChild(el(doc, 'span', 'line__mark', mark)).setAttribute(
      'aria-hidden',
      'true',
    );
    p.appendChild(el(doc, 'span', 'line__text', text));
    return p;
  }

  function openButton(doc, onOpen) {
    var button = el(doc, 'button', 'button', 'Buddy を開く');
    button.type = 'button';
    button.setAttribute('data-action', 'open');
    button.addEventListener('click', onOpen);
    return button;
  }

  function clockTile(doc, now) {
    var section = tile(doc, 'clock', null);
    var clock = clockOf(now);
    section.appendChild(el(doc, 'p', 'clock__time', clock.time));
    section.appendChild(el(doc, 'p', 'clock__date', clock.date));
    return section;
  }

  function render(rootNode, model, layout, now, onOpen) {
    var doc = rootNode.ownerDocument;
    rootNode.setAttribute('data-layout', layout.kind);
    rootNode.setAttribute('data-compact', layout.compact ? 'true' : 'false');
    rootNode.setAttribute('data-large', layout.large ? 'true' : 'false');
    rootNode.setAttribute('data-state', model.kind);
    while (rootNode.firstChild) rootNode.removeChild(rootNode.firstChild);
    rootNode.appendChild(clockTile(doc, now));
    if (model.kind === 'notice') {
      var notice = tile(doc, 'notice', null);
      notice.appendChild(
        line(doc, model.tone === 'muted' ? '○' : '⚠', model.text, model.tone),
      );
      if (model.open) notice.appendChild(openButton(doc, onOpen));
      rootNode.appendChild(notice);
      return;
    }
    // 気づき
    var cand = tile(doc, 'candidates', '気づき');
    if (model.candidates.unread)
      cand.appendChild(line(doc, '○', 'まだ読めていません', 'warning'));
    else {
      cand.appendChild(big(doc, String(model.candidates.newCount), '件の新着'));
      cand.appendChild(
        el(
          doc,
          'p',
          'sub',
          'まだ扱っていない ' + model.candidates.openCount + '\u00a0件',
        ),
      );
      if (model.candidates.next !== null)
        cand.appendChild(
          el(doc, 'p', 'next', '次の期限 ' + model.candidates.next),
        );
      if (model.candidates.stale)
        cand.appendChild(line(doc, '⚠', '前回の内容', 'warning'));
    }
    rootNode.appendChild(cand);
    // 家計簿
    var hh = model.household;
    var house = tile(
      doc,
      'household',
      !hh.unread && hh.month ? hh.month + 'の支出' : '今月の支出',
    );
    if (hh.unread || hh.expense === null)
      house.appendChild(line(doc, '○', 'まだ読めていません', 'warning'));
    else {
      house.appendChild(big(doc, yen(hh.expense), '円'));
      if (hh.budget === null)
        house.appendChild(el(doc, 'p', 'sub', '予算の残りは読めていません'));
      else {
        var over = hh.budget.remaining_yen < 0;
        var label = el(doc, 'p', 'budget' + (over ? ' budget--over' : ''));
        label.appendChild(
          el(doc, 'span', 'budget__label', over ? '予算の超過' : '予算の残り'),
        );
        label.appendChild(
          el(
            doc,
            'span',
            'budget__value',
            yen(Math.abs(hh.budget.remaining_yen)) + '\u00a0円',
          ),
        );
        house.appendChild(label);
        var track = el(doc, 'div', 'meter' + (over ? ' meter--over' : ''));
        track.setAttribute('role', 'meter');
        track.setAttribute('aria-label', '予算に対して使った割合');
        var ratio =
          hh.budget.budget_yen <= 0
            ? 1
            : Math.min(
                1,
                Math.max(0, hh.budget.spent_yen / hh.budget.budget_yen),
              );
        track.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        var fill = el(doc, 'div', 'meter__fill');
        fill.style.width = Math.round(ratio * 100) + '%';
        track.appendChild(fill);
        house.appendChild(track);
      }
      if (hh.stale) house.appendChild(line(doc, '⚠', '前回の内容', 'warning'));
    }
    rootNode.appendChild(house);
    // 状態
    var state = tile(doc, 'state', 'Buddy');
    state.appendChild(
      line(
        doc,
        model.privateMode ? '■' : '●',
        model.privateMode === null
          ? '保存モード: 受け取っていません'
          : model.privateMode
            ? '記録しない会話中'
            : '記録しています',
        model.privateMode ? 'accent' : 'neutral',
      ),
    );
    state.appendChild(line(doc, '○', '音声: ' + model.voice, 'neutral'));
    if (model.attention > 0)
      state.appendChild(
        line(
          doc,
          '⚠',
          '確認が必要な操作 ' + model.attention + '\u00a0件',
          'warning',
        ),
      );
    state.appendChild(openButton(doc, onOpen));
    rootNode.appendChild(state);
  }

  var api = {
    PORT: PORT,
    POLL_MS: POLL_MS,
    layoutFor: layoutFor,
    viewOf: viewOf,
    render: render,
  };
  root.BuddyEdgeWidget = api;

  // --- 動かす（文書があって、試験でないときだけ） ---

  var doc = root.document;
  if (!doc || root.BUDDY_WIDGET_TEST) return;

  var last = { summary: null, fault: 'unreachable' };
  var timer = null;

  function token() {
    var value = root.buddyToken;
    return typeof value === 'string' ? value.trim() : '';
  }

  function draw() {
    var node = doc.getElementById('root');
    if (!node) return;
    render(
      node,
      viewOf(last.summary, last.fault),
      layoutFor(root.innerWidth, root.innerHeight),
      new Date(),
      openBuddy,
    );
  }

  function schedule(ms) {
    if (timer !== null) root.clearTimeout(timer);
    timer = root.setTimeout(poll, ms);
  }

  function request(method, path) {
    return root.fetch(BASE + path, {
      method: method,
      headers: { authorization: 'Bearer ' + token() },
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  }

  function poll() {
    if (token() === '') {
      last = { summary: null, fault: 'no_token' };
      draw();
      schedule(POLL_MS);
      return;
    }
    request('GET', '/v1/summary')
      .then(function (response) {
        if (response.status === 401) return { fault: 'token' };
        if (response.status === 429) return { fault: 'rate_limited' };
        if (response.status === 503) return { fault: 'closed' };
        if (!response.ok) return { fault: 'invalid' };
        return response.json().then(function (body) {
          return { summary: body };
        });
      })
      .catch(function () {
        return { fault: 'unreachable' };
      })
      .then(function (result) {
        last = {
          summary: result.summary === undefined ? null : result.summary,
          fault: result.fault === undefined ? null : result.fault,
        };
        draw();
        schedule(last.fault === 'rate_limited' ? 60000 : POLL_MS);
      });
  }

  function openBuddy() {
    if (token() === '') return;
    request('POST', '/v1/show-window').catch(function () {
      return null;
    });
  }

  root.icueEvents = {
    onICUEInitialized: poll,
    onDataUpdated: poll,
  };
  root.addEventListener('resize', draw);
  // 時計を合わせる（分が変わるのを待たずに 15 秒ごと）。
  root.setInterval(draw, 15000);
  draw();
  poll();
})(window);
