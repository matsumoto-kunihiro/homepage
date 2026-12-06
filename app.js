/* =============================================================
   松本くにひろ 公式ページ  動作プログラム
   ============================================================= */
(() => {
  'use strict';
  const C = window.SITE_CONFIG || {};
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  // ---------- 日付（日本時間） ----------
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
  function jstToday() {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return p; // "2026-11-17"
  }
  const TODAY = jstToday();
  const parseYMD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const addDays = (s, n) => { const d = parseYMD(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const diffDays = (a, b) => Math.round((parseYMD(a) - parseYMD(b)) / 86400000);
  const wd = (s) => parseYMD(s).getUTCDay();
  const md = (s) => { const d = parseYMD(s); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
  const mdw = (s) => `${md(s)}(${WEEK[wd(s)]})`;

  // =============================================================
  //  基本情報（名前・写真・プロフィール）
  // =============================================================
  function applyConfig() {
    if (C.name) { $('#siteName').textContent = C.name; $('#aboutName').textContent = C.name; $('#copyName').textContent = C.name; }
    if (C.title) { $('#siteTitle').textContent = C.title; $('#aboutTitle').textContent = C.title; }
    $('#siteCatch').textContent = C.catchphrase || '';
    $('#siteTags').textContent = (C.keywords || []).length ? `「${C.keywords.join('　')}」\nをPRしていきます！` : '';
    $('#aboutKana').textContent = C.nameKana || '';
    $('#aboutText').textContent = C.profileText || '';
    const img = $('#heroImg');
    img.style.backgroundImage = `url("${C.heroImage || 'images/hero.svg'}")`;
    if (C.heroPosition) img.style.backgroundPosition = C.heroPosition;
    // スマホで文字を置く左側の背景色（写真の背景に合わせる）
    if (C.heroBackground) $('.hero').style.setProperty('--hero-bg', C.heroBackground);

    $('#aboutDl').innerHTML = (C.profile || []).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');

    // 現在・座右の銘・略歴（この順に表示）
    const line = (l) => Array.isArray(l)
      ? `<li><span>${esc(l[0])}</span><em>${esc(l[1])}</em></li>`
      : `<li><span>${esc(l)}</span></li>`;
    const more = [];
    if ((C.current || []).length) {
      more.push(`<section class="pf pf--now"><h3 class="pf__h">現在</h3><ul class="pf__list">${C.current.map(line).join('')}</ul></section>`);
    }
    if (C.motto && C.motto.text) {
      more.push(`<section class="pf motto"><h3 class="motto__h">座右の銘</h3><p class="motto__text">「${esc(C.motto.text)}」</p>${C.motto.sub ? `<p class="motto__sub">${esc(C.motto.sub)}</p>` : ''}</section>`);
    }
    if ((C.hobby || []).length) {
      more.push(`<dl class="hobby"><dt>趣味：</dt>${C.hobby.map((h) => `<dd>${esc(h)}</dd>`).join('')}</dl>`);
    }
    if ((C.career || []).length) {
      more.push(`<section class="pf"><h3 class="pf__h">略歴</h3>${C.career.map((g) =>
        `<div class="pf__group"><p class="pf__head">${esc(g.head)}</p>${(g.lines || []).length ? `<ul class="pf__list">${g.lines.map(line).join('')}</ul>` : ''}</div>`).join('')}</section>`);
    }
    $('#aboutMore').innerHTML = more.join('');

    const ct = C.contact || {};
    const rows = [];
    if (C.facebookPageUrl) rows.push(`<a href="${esc(C.facebookPageUrl)}"><span>Facebook</span>活動報告を見る</a>`);
    if (ct.instagram) rows.push(`<a href="${esc(ct.instagram)}"><span>Instagram</span>写真で見る活動</a>`);
    if (ct.tel) rows.push(`<a href="tel:${esc(ct.tel.replace(/[^\d+]/g, ''))}"><span>電話</span>${esc(ct.tel)}</a>`);
    if (ct.email) rows.push(`<a href="mailto:${esc(ct.email)}"><span>メール</span>${esc(ct.email)}</a>`);
    if (ct.office) rows.push(`<p><span>事務所</span>${esc(ct.office)}</p>`);
    $('#contactBox').innerHTML = rows.length ? `<div class="contact">${rows.join('')}</div>` : '';
  }

  // =============================================================
  //  タブ ＆ 左右スワイプ
  // =============================================================
  const panels = $('#panels');
  const tabs = $$('.tab');
  let current = -1;

  function setActive(i, { scroll = true, smooth = true } = {}) {
    i = Math.max(0, Math.min(tabs.length - 1, i));
    if (scroll) panels.scrollTo({ left: i * panels.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    if (i === current) return;
    current = i;
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; });
    const bar = $('#tabBar');
    if (!smooth) { bar.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = ''; })); }
    bar.style.transform = `translateX(${i * 100}%)`;
    store.set('tab', String(i));
    if (i === 0) ensureFacebook();
  }

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => setActive(i));
    t.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const n = (current + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        setActive(n); tabs[n].focus();
      }
    });
  });

  let scrollTimer;
  panels.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const i = Math.round(panels.scrollLeft / panels.clientWidth);
      setActive(i, { scroll: false });
    }, 60);
  }, { passive: true });

  window.addEventListener('resize', () => {
    panels.scrollTo({ left: current * panels.clientWidth, behavior: 'auto' });
  });

  // =============================================================
  //  ① 活動報告：Facebookページの埋め込み
  // =============================================================
  const FB_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21z"/></svg>';
  let fbWidth = 0;

  function ensureFacebook(force = false) {
    const box = $('#fbBox');
    const url = (C.facebookPageUrl || '').trim();
    if (!url) {
      if (box.dataset.state === 'setup') return;
      box.dataset.state = 'setup';
      box.innerHTML = `
        <div class="fb__setup">
          <h3>Facebookの活動報告がここに表示されます</h3>
          <p>設定ファイル <code>config.js</code> の <code>facebookPageUrl</code> に、議員用Facebookページの URL を入れてください。</p>
          <p>投稿すると、このページにも自動で最新の投稿が表示されます。</p>
        </div>`;
      return;
    }
    const frameBox = $('.fb__frame', box);
    const w = Math.max(180, Math.min(500, Math.floor(box.clientWidth)));
    if (!force && frameBox && Math.abs(w - fbWidth) < 20) return;
    if (!box.clientWidth) return; // 非表示中は後で
    fbWidth = w;
    if (!frameBox) {
      box.innerHTML = `
        <div class="fb__bar">
          <span>最新の活動をFacebookから<br><small>表示されない時はボタンからどうぞ</small></span>
          <a class="fb__btn" href="${esc(url)}">${FB_ICON}Facebookで見る</a>
        </div>
        <div class="fb__frame"></div>`;
    }
    const fr = $('.fb__frame', box);
    const h = Math.max(300, Math.floor(fr.clientHeight || box.clientHeight - 50));
    const src = 'https://www.facebook.com/plugins/page.php?' + new URLSearchParams({
      href: url, tabs: 'timeline', width: String(w), height: String(h),
      small_header: 'true', adapt_container_width: 'true', hide_cover: 'true',
      show_facepile: 'false', locale: 'ja_JP',
    });
    fr.innerHTML = `<iframe title="Facebookの投稿" src="${esc(src)}" width="${w}" height="${h}" scrolling="no" allowfullscreen loading="lazy"
      allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"></iframe>`;
  }
  let fbResize;
  window.addEventListener('resize', () => { clearTimeout(fbResize); fbResize = setTimeout(() => current === 0 && ensureFacebook(), 400); });

  // =============================================================
  //  データ読み込み（自動取り込み結果 data/data.json）
  // =============================================================
  let DATA = null;
  async function loadData() {
    try {
      const res = await fetch('data/data.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      DATA = await res.json();
    } catch (e) {
      console.error(e);
      DATA = { machiiroEvents: [], myplEvents: [], sources: {}, failed: true };
    }
    renderEvents();
    if (DATA.updatedAt) {
      const d = new Date(DATA.updatedAt);
      const f = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
      $('#updated').textContent = `情報の最終更新：${f}`;
    }
  }
  const staleNote = (key) => {
    const s = DATA.sources?.[key];
    if (DATA.failed) return '<p class="warn">情報を読み込めませんでした。時間をおいて再度お試しください。</p>';
    if (s && !s.ok) return '<p class="warn">最新情報の取り込みに失敗したため、前回取得した内容を表示しています。</p>';
    return '';
  };

  // =============================================================
  //  ② 市のお知らせ（data/city.json：プレスリリース＝毎週月曜、広報最新号＝毎月1日）
  // =============================================================
  let CITY = null;
  let citySrc = store.get('citySrc') === 'kouhou' ? 'kouhou' : 'press';
  async function loadCity() {
    try {
      const res = await fetch('data/city.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      CITY = await res.json();
    } catch (e) {
      console.error(e);
      CITY = { failed: true, sources: {} };
    }
    renderCity();
  }
  const jpDate = (s) => s ? s.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1年$2月$3日') : '';
  const pdfLink = (p, cls = '') => p ? `<a class="pdflink${cls}" href="${esc(p.url)}"><span>PDF</span>${esc(p.title)}</a>` : '';

  function renderCity() {
    $$('#citySeg .seg__btn').forEach((b) => b.classList.toggle('is-on', b.dataset.src === citySrc));
    const box = $('#cityList');
    if (!CITY) return;
    const src = CITY.sources?.[citySrc] || {};
    let html = '';
    if (CITY.failed) html += '<p class="warn">情報を読み込めませんでした。時間をおいて再度お試しください。</p>';
    else if (src.ok === false) html += '<p class="warn">最新情報の取り込みに失敗したため、前回取得した内容を表示しています。</p>';

    if (citySrc === 'press') {
      const P = CITY.press;
      const items = P?.items || [];
      html += '<p class="agri__lead">定例プレスリリース<small>原則週1回、毎週月曜日に発表（月曜が休日・祝日の場合は翌日）</small></p>';
      html += items.length ? `<ul class="list">${items.map((x, i) => {
        const isNew = i === 0 && diffDays(TODAY, x.date) <= 7;
        const m = /^(.*?プレスリリース)（(.*)）(.*)$/.exec(x.title);
        const head = m ? m[1] : x.title;
        const topic = m ? m[2] + (m[3] ? ' ' + m[3] : '') : '';
        return `<li><a class="item" href="${esc(x.url)}">
          <span class="item__meta">${isNew ? '<span class="tag tag--new">最新</span>' : ''}<time datetime="${x.date}">${mdw(x.date)} 発表</time><span class="tag">PDF${x.size ? ' ' + esc(x.size) : ''}</span></span>
          <span class="item__title">${esc(topic || head)}</span>
          ${topic ? `<span class="agri__tel">${esc(head)}</span>` : ''}</a></li>`;
      }).join('')}</ul>` : '<p class="empty">プレスリリースはありません</p>';
      html += `<p class="src">出典：<a href="${esc(P?.url || 'https://www.city.sakata.lg.jp/shisei/kouho/jyohohasshin/pressrelease.html')}">酒田市プレスリリース（酒田市公式ウェブサイト）</a>${P?.updated ? `　${jpDate(P.updated)}更新` : ''}<br>毎週、発表日（月曜・祝日は火曜）の夕方に確認して更新します。</p>`;
    } else {
      const K = CITY.kouhou;
      if (K) {
        html += `<div class="koho">
          ${K.cover ? `<a class="koho__cover" href="${esc(K.full?.url || K.url)}"><img src="${esc(K.cover.url)}" alt="${esc(K.cover.alt)}" loading="lazy"></a>` : ''}
          <div class="koho__head">
            <p class="koho__name">酒田市広報<br>わたしの街さかた</p>
            <p class="koho__issue">${esc(K.issue)}</p>
            ${pdfLink(K.full, ' pdflink--main')}
          </div>
        </div>`;
        html += (K.sections || []).map((s) => `<h3 class="ev-group">${esc(s.h)}</h3>
          ${s.items.length ? `<ul class="koho__list">${s.items.map((it) => `<li>${it.url ? `<a href="${esc(it.url)}">${esc(it.t)}</a>` : esc(it.t)}</li>`).join('')}</ul>` : ''}
          ${pdfLink(s.pdf)}`).join('');
      } else html += '<p class="empty">広報の情報はありません</p>';
      html += `<p class="src">出典：<a href="${esc(K?.url || 'https://www.city.sakata.lg.jp/shisei/kouho/kouhosakata/kohosaishin.html')}">酒田市広報最新号（酒田市公式ウェブサイト）</a>${K?.updated ? `　${jpDate(K.updated)}更新` : ''}<br>毎月、発行日（1日）ごろに確認して更新します。</p>`;
    }
    box.innerHTML = html;
  }
  $('#citySeg').addEventListener('click', (e) => {
    const b = e.target.closest('.seg__btn'); if (!b) return;
    citySrc = b.dataset.src; store.set('citySrc', citySrc); renderCity();
    $('#panel-news').scrollTo({ top: 0 });
  });

  // =============================================================
  //  ③ 酒田のイベント
  // =============================================================
  let evSrc = store.get('evSrc') === 'machiiro' ? 'machiiro' : 'mypl';

  function dateBadge(ev) {
    const start = ev.periodStart && ev.periodStart < ev.start ? ev.periodStart : ev.start;
    const end = ev.periodEnd || ev.end;
    if (start < TODAY || (start === TODAY && end > TODAY && start !== end)) {
      return `<span class="ev__date is-now"><span class="m">開催中</span><span class="d">〜${md(end)}</span></span>`;
    }
    const w = wd(ev.start);
    const cls = w === 6 ? ' is-sat' : w === 0 ? ' is-sun' : '';
    const d = parseYMD(ev.start);
    return `<span class="ev__date${cls}"><span class="m">${d.getUTCMonth() + 1}月</span><span class="d">${d.getUTCDate()}</span><span class="w">${WEEK[w]}</span></span>`;
  }

  function renderEvents() {
    $$('#panel-event .seg__btn').forEach((b) => b.classList.toggle('is-on', b.dataset.src === evSrc));
    const box = $('#eventList');
    if (evSrc === 'machiiro') {
      const items = (DATA.machiiroEvents || []).filter((x) => !(x.deadline && x.deadline < TODAY));
      box.innerHTML = staleNote('machiiroEvents') + (items.length ? `<ul class="list">${items.map((x) => {
        const isNew = diffDays(TODAY, x.date) <= 3;
        return `<li><a class="item" href="${esc(x.url)}">
          <span class="item__meta">${isNew ? '<span class="tag tag--new">NEW</span>' : ''}<time datetime="${x.date}">${mdw(x.date)} 掲載</time></span>
          <span class="item__title">${esc(x.title)}</span></a></li>`;
      }).join('')}</ul>` : '<p class="empty">情報はありません</p>') +
        '<p class="src">出典：<a href="https://machiiro.town/lp/yamagata_sakata">マチイロ「私の街さかた」</a>（酒田市の発信情報）</p>';
      return;
    }

    // まいぷれ：今日・開催中／今週末／これから にまとめる
    const items = (DATA.myplEvents || []).filter((x) => (x.periodEnd || x.end) >= TODAY);
    const dow = wd(TODAY);
    const sat = addDays(TODAY, (6 - dow + 7) % 7);
    const sun = dow === 0 ? TODAY : addDays(sat, 1);
    const groups = [['今日・開催中', []], ['今週末', []], ['これから', []]];
    for (const ev of items) {
      if (ev.start <= TODAY) groups[0][1].push(ev);
      else if (ev.start >= sat && ev.start <= sun) groups[1][1].push(ev);
      else groups[2][1].push(ev);
    }
    const card = (ev) => {
      const sub = [ev.place && `📍${ev.place}`, ev.shop && !ev.place && `🏪${ev.shop}`, ev.price && `💴${ev.price}`].filter(Boolean).join('　');
      return `<li><a class="item ev" href="${esc(ev.url)}">
        ${dateBadge(ev)}
        <span class="ev__body">
          <span class="item__meta"><span class="tag${ev.shop ? ' tag--shop' : ''}">${esc(ev.category || 'イベント')}</span></span>
          <span class="item__title">${esc(ev.title)}</span>
          ${sub ? `<span class="ev__sub">${esc(sub)}</span>` : ''}
        </span></a></li>`;
    };
    box.innerHTML = staleNote('myplEvents') + (items.length ? groups.filter(([, l]) => l.length).map(([h, l]) =>
      `<h3 class="ev-group">${h}${h === '今週末' ? `<small>${mdw(sat)}〜${mdw(sun)}</small>` : ''}</h3><ul class="list">${l.map(card).join('')}</ul>`).join('')
      : '<p class="empty">予定されているイベントはありません</p>') +
      '<p class="src">出典：<a href="https://sakata.mypl.net/event/">まいぷれ［酒田］イベントカレンダー</a></p>';
  }
  $('#panel-event .seg').addEventListener('click', (e) => {
    const b = e.target.closest('.seg__btn'); if (!b) return;
    evSrc = b.dataset.src; store.set('evSrc', evSrc); renderEvents();
    $('#panel-event').scrollTo({ top: 0 });
  });

  // =============================================================
  //  ④ 農業支援情報（data/agri.json：毎月1日・15日に各機関の公式ページから取り込み）
  // =============================================================
  const AGRI_SRC = {
    city: { name: '酒田市', label: '酒田市 農業者向けの制度（農政課ほか）' },
    pref: { name: '山形県', label: '山形県 農業の支援（経営・園芸・6次産業化・基盤整備）' },
    maff: { name: '農林水産省', label: '農林水産省 補助事業の公募（農業分野）' },
    lid: { name: '土地改良区', label: '土地改良区・市の土地改良関係' },
  };
  const AGRI_NOTE = {
    maff: '国の補助事業の公募のうち、締切前のものを表示しています（主に団体・事業者向け）。',
    lid: '酒田市内でホームページを公開している土地改良区（大町溝土地改良区）と、酒田市の土地改良関係のページを掲載しています。',
  };
  let AGRI = null;
  let agriSrc = AGRI_SRC[store.get('agriSrc')] ? store.get('agriSrc') : 'city';

  async function loadAgri() {
    try {
      const res = await fetch('data/agri.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      AGRI = await res.json();
    } catch (e) {
      console.error(e);
      AGRI = { failed: true, sources: {} };
    }
    renderAgri();
  }

  function renderAgri() {
    $$('#agriSeg .seg__btn').forEach((b) => b.classList.toggle('is-on', b.dataset.src === agriSrc));
    const box = $('#agriList');
    if (!AGRI) return;
    const src = AGRI.sources?.[agriSrc] || {};
    let warn = '';
    if (AGRI.failed) warn = '<p class="warn">情報を読み込めませんでした。時間をおいて再度お試しください。</p>';
    else if (src.ok === false) warn = '<p class="warn">最新情報の取り込みに失敗したため、前回取得した内容を表示しています。</p>';

    // 締切が過ぎたものは出さない
    const items = (AGRI[agriSrc] || []).filter((x) => !(x.deadline && x.deadline < TODAY));
    const groups = new Map();
    for (const x of items) {
      const g = x.group || 'その他';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(x);
    }
    const card = (x) => {
      const left = x.deadline ? diffDays(x.deadline, TODAY) : null;
      const dl = x.deadline
        ? `<span class="tag tag--dl${left <= 14 ? ' is-soon' : ''}">締切 ${mdw(x.deadline)}${left <= 14 ? `（あと${left}日）` : ''}</span>` : '';
      const up = x.updated ? `<time datetime="${x.updated}">${x.updated.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1年$2月$3日')} 更新</time>` : '';
      return `<li><a class="item agri" href="${esc(x.url)}">
        ${dl || up ? `<span class="item__meta">${dl}${up}</span>` : ''}
        <span class="item__title">${esc(x.title)}</span>
        ${x.summary ? `<span class="agri__sum">${esc(x.summary)}</span>` : ''}
        ${x.contact ? `<span class="agri__tel">問い合わせ：${esc(x.contact)}</span>` : ''}
      </a></li>`;
    };
    const s = AGRI_SRC[agriSrc];
    const at = src.at ? new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' }).format(new Date(src.at)) : '';
    box.innerHTML = warn +
      `<p class="agri__lead">${esc(s.label)}${AGRI_NOTE[agriSrc] ? `<small>${esc(AGRI_NOTE[agriSrc])}</small>` : ''}</p>` +
      (items.length ? [...groups].map(([g, l]) =>
        `<h3 class="ev-group">${esc(g)}</h3><ul class="list">${l.map(card).join('')}</ul>`).join('')
        : '<p class="empty">現在、掲載できる情報はありません</p>') +
      `<p class="src">出典：${src.url ? `<a href="${esc(src.url)}">${esc(s.name)}の公式ページ</a>` : esc(s.name)}ほか（各項目のリンク先が原文です）<br>毎月1日・15日に更新${at ? `（前回 ${at}）` : ''}。詳しくは必ずリンク先の原文・問い合わせ先でご確認ください。</p>`;
  }
  $('#agriSeg').addEventListener('click', (e) => {
    const b = e.target.closest('.seg__btn'); if (!b) return;
    agriSrc = b.dataset.src; store.set('agriSrc', agriSrc); renderAgri();
    $('#panel-agri').scrollTo({ top: 0 });
  });

  // =============================================================
  //  起動
  // =============================================================
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  applyConfig();
  const saved = Number(store.get('tab'));
  const first = Number.isInteger(saved) && saved >= 0 && saved < 4 ? saved : 0;
  requestAnimationFrame(() => setActive(first, { smooth: false }));

  // ---- リンク先から「戻る」で帰ってきたとき、見ていた位置に戻す ----
  //  （リンクは同じ画面で開くので、戻る矢印でこのページに戻れます）
  const POS_KEY = 'returnPos';
  const savePos = () => {
    try {
      const p = $$('.panel')[current];
      sessionStorage.setItem(POS_KEY, JSON.stringify({ y: window.scrollY, tab: current, ps: p ? p.scrollTop : 0 }));
    } catch {}
  };
  window.addEventListener('pagehide', savePos);
  document.addEventListener('click', (e) => { if (e.target.closest('a[href]')) savePos(); }, true);
  let backPos = null;
  try {
    const nav = performance.getEntriesByType?.('navigation')?.[0];
    if (nav && nav.type === 'back_forward') backPos = JSON.parse(sessionStorage.getItem(POS_KEY) || 'null');
  } catch {}
  const restorePos = () => {
    if (!backPos) return;
    const { y, tab, ps } = backPos;
    setActive(tab, { smooth: false });
    const p = $$('.panel')[tab];
    if (p) p.scrollTop = ps;
    window.scrollTo(0, y);
  };

  Promise.allSettled([loadData(), loadCity(), loadAgri()]).then(() => requestAnimationFrame(restorePos));
  // ブラウザがページをそのまま保存していた場合（すぐ戻ったとき）は位置もそのまま
  window.addEventListener('pageshow', (e) => { if (e.persisted) backPos = null; });
})();
