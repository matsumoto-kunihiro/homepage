// =============================================================
//  農業支援情報の取り込み（毎月 1日・15日）
//  酒田市・山形県・農林水産省・土地改良区 の公式サイト（一次資料）から
//  農業者向けの支援制度・募集情報を集めて data/agri.json に保存します。
//  手動実行: node scripts/agri.mjs
// =============================================================

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchText, decode, text, iso, todayISO, addDaysISO, findDeadline, sleep } from './update.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'agri.json');
const TODAY = todayISO();

// ---------- 共通 ----------

/** 和暦・西暦の「〇年〇月〇日」を YYYY-MM-DD に */
function jpDate(s = '') {
  const m = s.match(/(?:(令和|R)\s*(\d{1,2}|元)|(\d{4}))\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (!m) return null;
  const y = m[1] ? 2018 + (m[2] === '元' ? 1 : Number(m[2])) : Number(m[3]);
  return iso(y, Number(m[4]), Number(m[5]));
}

/** ページの本文テキスト（start の後ろ〜end の前） */
function bodyText(html, start, end) {
  let t = text(html.replace(/<(script|style|nav|header|footer)[\s\S]*?<\/\1>/gi, ''));
  const s = t.search(start);
  if (s >= 0) t = t.slice(s);
  const e = t.search(end);
  if (e > 0) t = t.slice(0, e);
  return t;
}

/** 本文から「概要」として最初の説明文を取り出す（80字前後） */
function summaryOf(body, title) {
  const norm = (s) => s.replace(/[\s（）()「」]/g, '');
  const lines = body.split('\n').map((l) => l.trim())
    .filter((l) => l && l.length >= 12 && !/^(更新日|ここから本文|印刷|ページ番号)/.test(l)
      && !/公式ウェブサイト|：山形県|\| 山形県|JavaScript/.test(l)
      && !norm(title).includes(norm(l)) && !norm(l).startsWith(norm(title)));
  const s = lines[0] || '';
  return s.length > 90 ? s.slice(0, 88) + '…' : s;
}

/** 一覧ページの本文中のリンク（タイトルとURL）を取り出す */
function linksIn(html, base, from, to) {
  let h = html;
  const s = from ? h.search(from) : 0;
  if (s >= 0) h = h.slice(s);
  const e = to ? h.search(to) : -1;
  if (e > 0) h = h.slice(0, e);
  const out = [];
  for (const m of h.matchAll(/<a [^>]*href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const title = text(m[2]);
    if (!title || title.length < 6) continue;
    const url = new URL(decode(m[1]), base).href;
    if (!out.some((x) => x.url === url)) out.push({ title, url });
  }
  return out;
}

/** 前回の結果（URLごと）を再利用して、詳細ページへのアクセスを減らす */
let PREV = {};
const prevItem = (key, url) => (PREV[key] || []).find((x) => x.url === url);

/** 詳細ページを開いて 概要・更新日・期限 を付ける */
async function detail(key, it, { start, end, strict = true } = {}) {
  const p = prevItem(key, it.url);
  if (p && p.title === it.title && p.checkedAt && p.checkedAt >= addDaysISO(TODAY, -45)) {
    Object.assign(it, { summary: p.summary, updated: p.updated, deadline: p.deadline, checkedAt: p.checkedAt });
    return it;
  }
  try {
    const html = await fetchText(it.url, { retries: 1 });
    const body = bodyText(html, start, end).normalize('NFKC');
    it.updated = jpDate((text(html).match(/(?:更新日|最終更新日)[:：]?\s*([^\n]{6,20})/) || [])[1] || '') || it.updated || null;
    if (!it.summary) it.summary = summaryOf(body.replace(/^.*?更新日[^\n]*\n/s, ''), it.title);
    const base = it.updated || TODAY;
    // 申込の締切（「締切」「申込期間」「募集期間」など）が書いてあれば、それを期限にする。
    // 事業の完了期限など、申込と関係ない日付で“まだ募集中”に見えないように。
    const app = [];
    for (const m of `${it.title}\n${body.slice(0, 5000)}`.matchAll(/(?:締め?切り?|〆切|(?:申込|申請|応募|提出|要望)(?:の)?(?:期限|期間|締切)|(?:募集|受付|公募)期間)[^\n]{0,60}|[^\n]{0,40}(?:締め?切|〆切|必着)/g)) {
      const d = findDeadline(m[0], base, false);
      if (d) app.push(d);
    }
    const dl = app.length ? app.sort().at(-1)
      : [findDeadline(it.title, base), findDeadline(body.slice(0, 5000), base, strict)].filter(Boolean).sort().at(-1);
    it.deadline = dl || null;
    it.checkedAt = TODAY;
  } catch (e) {
    console.warn('  詳細取得失敗:', it.title, e.message);
  }
  await sleep(1000);
  return it;
}

const notExpired = (x) => !(x.deadline && x.deadline < TODAY);

// ---------- ① 酒田市 ----------

const CITY = 'https://www.city.sakata.lg.jp';
const CITY_BODY = { start: /更新日[:：]?\s*\d{4}年|キーワードでさがす/, end: /PDF形式のファイルを開くには|\nお問い合わせ\n|この情報はお役に立ちましたか|このページの先頭へ|開庁時間/ };

async function getCity() {
  const items = [];
  // (a) 「酒田市の農業関連支援制度」に載っている制度
  const seidoUrl = `${CITY}/sangyo/nogyo/news/seido_nosei.html`;
  const full = await fetchText(seidoUrl);
  const seidoUpdated = jpDate((text(full).match(/更新日[:：]?\s*([^\n]{6,20})/) || [])[1] || '');
  // 目次の後ろ〜PDF案内の前が制度の一覧
  let html = full.slice(Math.max(0, full.indexOf('linkjump')));
  const e = html.search(/dladobereader|scs_jyogai_start/);
  if (e > 0) html = html.slice(0, e);
  let group = '';
  const blockRe = /<h2[^>]*>([\s\S]*?)<\/h2>|<h3[^>]*>([\s\S]*?)<\/h3>\s*<\/div><\/div>\s*<p>([\s\S]*?)<\/p>(?:\s*<div class="h4bg"><div><h4[^>]*>\s*相談窓口\s*<\/h4>\s*<\/div><\/div>\s*<p>([\s\S]*?)<\/p>)?/g;
  for (const m of html.matchAll(blockRe)) {
    if (m[1]) { group = text(m[1]); continue; }
    const title = text(m[2]);
    if (!title) continue;
    items.push({ title, url: seidoUrl, group, summary: text(m[3]), contact: m[4] ? `酒田市農政課 ${text(m[4])}` : '', updated: seidoUpdated });
  }
  if (!items.length) throw new Error('酒田市: 支援制度の一覧が見つかりません（ページ構成が変わった可能性）');

  // (b) 農業のお知らせ・農業トップの支援関係ページ
  const news = linksIn(await fetchText(`${CITY}/sangyo/nogyo/news/index.html`), CITY, /<h1|id="CONT"|このページの本文/, /このページの先頭へ/);
  const top = linksIn(await fetchText(`${CITY}/sangyo/nogyo/index.html`), CITY, /新着情報一覧|新規就農・認定農業者/, /このページの先頭へ/)
    .filter((x) => /支援|補助|助成|交付金|募集|要望調査|直接支払/.test(x.title));
  const seen = new Set(items.map((x) => x.title));
  for (const l of [...top, ...news]) {
    // 土地改良の制度は「土地改良区」の方に載せる
    if (!l.url.startsWith(`${CITY}/sangyo/nogyo/`) || l.url.includes('/tochikairyo/') || l.url === seidoUrl || seen.has(l.title)) continue;
    if (!/支援|補助|助成|交付金|募集|要望|直接支払|研修|制度|相談|就農|担い手/.test(l.title)) continue;
    if (/受付は終了|終了しました/.test(l.title)) continue;
    seen.add(l.title);
    items.push(await detail('city', { title: l.title, url: l.url, group: 'お知らせ' }, CITY_BODY));
  }
  return items.filter(notExpired);
}

// ---------- ② 山形県 ----------

const PREF = 'https://www.pref.yamagata.jp';
const PREF_BODY = { start: /ここから本文です。/, end: /\nお問い合わせ\n|このページに関するお問い合わせ|関連リンク|右ナビ/ };
const PREF_LISTS = [
  ['経営支援', `${PREF}/sangyo/nourinsuisangyou/nogyo/shien/index.html`],
  ['園芸振興', `${PREF}/sangyo/nourinsuisangyou/nogyo/engei/index.html`],
  ['6次産業', `${PREF}/sangyo/nourinsuisangyou/nogyo/6jisangyou/index.html`],
  ['生産基盤整備', `${PREF}/sangyo/nourinsuisangyou/nogyo/seibi/index.html`],
];

async function getPref() {
  const items = [];
  for (const [group, url] of PREF_LISTS) {
    let links = [];
    try {
      const html = await fetchText(url);
      const body = html.match(/<div id="tmp_contents">([\s\S]*?)<\/div>\s*<\/div>/);
      links = body ? linksIn(body[1], PREF) : [];
    } catch (e) {
      console.warn('  県の一覧取得失敗:', group, e.message);
    }
    for (const l of links) {
      if (!l.url.startsWith(PREF) || items.some((x) => x.url === l.url)) continue;
      // 支援・募集に関係するものだけ（計画の公表・統計などは除く）
      if (!/支援|補助|助成|交付金|募集|公募|事業|対策|研修|セミナー|相談|資金|逆引き/.test(l.title)) continue;
      if (/評価|公表|結果|実績/.test(l.title)) continue;
      items.push(await detail('pref', { title: l.title, url: l.url, group }, PREF_BODY));
    }
    await sleep(1000);
  }
  if (!items.length) throw new Error('山形県: 支援情報が見つかりません（ページ構成が変わった可能性）');
  return items.filter(notExpired);
}

// ---------- ③ 農林水産省（補助事業参加者の公募） ----------

const MAFF_URL = 'https://www.maff.go.jp/j/supply/hozyo/index.html';

async function getMaff() {
  const html = await fetchText(MAFF_URL);
  const s = html.search(/<a name="no"><\/a>\s*農業/);
  if (s < 0) throw new Error('農林水産省: 公募一覧（農業）が見つかりません（ページ構成が変わった可能性）');
  const sec = html.slice(s, html.indexOf('<h2', s + 10) > 0 ? html.indexOf('<h2', s + 10) : undefined);
  const items = [];
  for (const row of sec.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const tds = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    if (tds.length < 3) continue;
    const a = tds[2].match(/<a [^>]*href="([^"#][^"]*)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const posted = jpDate(text(tds[0]));
    const deadlineText = text(tds[1]);
    items.push({
      title: text(a[2]),
      url: new URL(decode(a[1]), MAFF_URL).href,
      updated: posted,
      deadline: jpDate(deadlineText),
      deadlineText: jpDate(deadlineText) ? '' : deadlineText,
      group: '国の補助事業（公募）',
    });
  }
  if (!items.length) throw new Error('農林水産省: 公募が0件でした');
  // 締切が過ぎたものは除き、締切の近い順に
  return items.filter((x) => x.deadline ? x.deadline >= TODAY : x.updated >= addDaysISO(TODAY, -60))
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
}

// ---------- ④ 土地改良区 ----------

const OMACHI = 'http://www.o-machikou.jp';

async function fetchEucJp(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SakataInfoBot/1.0)' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  // 古いサイトなので文字コードがページごとに違う → 文字化けの少ない方を採用
  const cands = ['utf-8', 'shift_jis', 'euc-jp'].map((cs) => new TextDecoder(cs).decode(buf));
  const bad = (s) => (s.match(/�/g) || []).length;
  return cands.sort((a, b) => bad(a) - bad(b))[0];
}

async function getLid() {
  const items = [];
  const org = '大町溝土地改良区（水土里ネット大町溝）';
  const contact = '大町溝土地改良区 電話 0234-52-2350';
  // 広報誌の最新号
  try {
    const html = await fetchEucJp(`${OMACHI}/kouhou/kouhou.html`);
    // リンク文字が空のこともあるので、リンクの後ろの「令和〇年〇月〇日発行 第〇号」まで含めて読む
    const m = html.match(/<a [^>]*href="([^"]*kouhou_\d+\.pdf)"[^>]*>/i);
    if (m) {
      let after = html.slice(m.index, m.index + 400);
      const cut = after.search(/<hr/i);
      if (cut > 0) after = after.slice(0, cut);
      const t = text(after).replace(/\s+/g, ' ').trim();
      items.push({ title: `広報 大町溝 ${t.replace(/^.*?(第\d+号).*$/, '$1')}`, url: new URL(m[1], `${OMACHI}/kouhou/`).href, summary: `${t}（PDF）`, updated: jpDate(t), group: org, contact });
    }
  } catch (e) { console.warn('  大町溝 広報取得失敗:', e.message); }
  // 用水の状況
  try {
    const t = text(await fetchEucJp(`${OMACHI}/suii/syuryou.html`)).split('\n').filter((l) => l.length > 4 && !/サンプル/.test(l)).join(' ');
    if (t) items.push({ title: '用水状況（随時更新）', url: `${OMACHI}/suii/syuryou.html`, summary: t.slice(0, 90), group: org, contact });
  } catch (e) { console.warn('  大町溝 用水状況取得失敗:', e.message); }
  // 届け出・申請様式
  try {
    const html = await fetchEucJp(`${OMACHI}/sinsei/index.htm`);
    const names = [...html.matchAll(/<a [^>]*href="[^"]+\.pdf"[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => text(m[1])).filter((s) => s.length > 2);
    items.push({ title: '届け出・申請様式', url: `${OMACHI}/sinsei/index.htm`, summary: names.length ? `${names.slice(0, 4).join('・')} など` : '各種届け出の様式', group: org, contact });
  } catch (e) { console.warn('  大町溝 様式取得失敗:', e.message); }
  // 酒田市の土地改良に関する支援制度（多面的機能支払・中山間地域等直接支払など）
  try {
    const links = linksIn(await fetchText(`${CITY}/sangyo/nogyo/tochikairyo/index.html`), CITY, /<h1|土地改良<\/h1>|このページの本文/, /このページの先頭へ/)
      .filter((l) => l.url.startsWith(`${CITY}/sangyo/nogyo/tochikairyo/`) && /支払|支援|補助|交付|ため池/.test(l.title));
    for (const l of links) items.push(await detail('lid', { title: l.title, url: l.url, group: '酒田市（土地改良）', contact: '酒田市農林水産部 農村整備課' }, CITY_BODY));
  } catch (e) { console.warn('  市の土地改良ページ取得失敗:', e.message); }
  if (!items.length) throw new Error('土地改良区: 情報が見つかりません');
  return items.filter(notExpired);
}

// ---------- メイン ----------

async function main() {
  try { PREV = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
  const out = { updatedAt: new Date().toISOString(), sources: {} };
  const jobs = [
    ['city', '酒田市', getCity, `${CITY}/sangyo/nogyo/news/seido_nosei.html`],
    ['pref', '山形県', getPref, `${PREF}/sangyo/nourinsuisangyou/nogyo/shien/index.html`],
    ['maff', '農林水産省', getMaff, MAFF_URL],
    ['lid', '土地改良区', getLid, `${OMACHI}/`],
  ];
  let ok = 0;
  for (const [key, label, fn, src] of jobs) {
    process.stdout.write(`取得中: ${label} ... `);
    try {
      out[key] = await fn();
      out.sources[key] = { ok: true, at: out.updatedAt, count: out[key].length, url: src };
      ok++;
      console.log(`${out[key].length}件`);
    } catch (e) {
      out[key] = PREV[key] || [];
      out.sources[key] = { ok: false, at: PREV.sources?.[key]?.at || null, error: e.message, url: src };
      console.log(`失敗（前回データを維持）: ${e.message}`);
    }
  }
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`保存しました: ${OUT}`);
  if (ok === 0) process.exitCode = 1;
}

main();
