// =============================================================
//  「市のお知らせ」取り込みスクリプト
//   ・酒田市プレスリリース（毎週月曜／祝日は火曜 発表）
//   ・酒田市広報 最新号（毎月1日 発行）
//  を酒田市公式ホームページから読み取り、data/city.json に保存します。
//  使い方: node scripts/cityinfo.mjs [press] [kouhou]   （省略時は両方）
// =============================================================

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchText, decode, text } from './update.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'city.json');
const PRESS_URL = 'https://www.city.sakata.lg.jp/shisei/kouho/jyohohasshin/pressrelease.html';
const KOUHOU_URL = 'https://www.city.sakata.lg.jp/shisei/kouho/kouhosakata/kohosaishin.html';

const abs = (href, base) => new URL(decode(href), base).href;
/** 本文部分（更新日〜PDFの案内の手前）だけを取り出す */
function mainPart(html) {
  const s = html.search(/<div class="update/);
  let e = html.search(/<p class="dladobereader"|<!-- scs_jyogai_start -->/);
  if (e < 0) e = html.length;
  return html.slice(s < 0 ? 0 : s, e);
}
function pageUpdated(html) {
  const m = /更新日[：:]\s*(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(html);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
}
/** 「令和8年11月30日」→ 2026-11-30 */
function wareki(s) {
  const m = /令和(元|\d+)年(\d{1,2})月(\d{1,2})日/.exec(s);
  if (!m) return null;
  const y = 2018 + (m[1] === '元' ? 1 : Number(m[1]));
  return `${y}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

// ---------- プレスリリース ----------
async function getPress() {
  const html = await fetchText(PRESS_URL);
  const body = mainPart(html);
  const items = [];
  for (const m of body.matchAll(/<a[^>]+href="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = text(m[2]);
    const date = wareki(label);
    if (!date) continue;
    // 「（PDF：3,447KB）」は大きさとして分ける
    const size = (/（PDF：([^）]+)）\s*$/.exec(label) || [])[1] || '';
    const title = label.replace(/\s*（PDF：[^）]+）\s*$/, '');
    items.push({ date, title, size, url: abs(m[1], PRESS_URL) });
  }
  if (!items.length) throw new Error('プレスリリースが見つかりません（ページの構成が変わった可能性）');
  items.sort((a, b) => b.date.localeCompare(a.date));
  return { updated: pageUpdated(html), url: PRESS_URL, items: items.slice(0, 12) };
}

// ---------- 広報 最新号 ----------
async function getKouhou() {
  const html = await fetchText(KOUHOU_URL);
  const body = mainPart(html);
  // 号ごとの見出し（h2）「令和8年12月号」から次の h2 まで
  const h2s = [...body.matchAll(/<h2>([\s\S]*?)<\/h2>/gi)];
  const k = h2s.findIndex((m) => /令和.*号/.test(text(m[1])));
  if (k < 0) throw new Error('最新号の見出しが見つかりません（ページの構成が変わった可能性）');
  const issue = text(h2s[k][1]);
  const part = body.slice(h2s[k].index, h2s[k + 1] ? h2s[k + 1].index : body.length);

  const img = /<img[^>]+src="([^"]+)"[^>]*alt="([^"]*表紙[^"]*)"/i.exec(part);
  const pdfOf = (s) => {
    const m = /<a[^>]+href="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/i.exec(s);
    return m ? { title: text(m[2]), url: abs(m[1], KOUHOU_URL) } : null;
  };
  const h3s = [...part.matchAll(/<h3>([\s\S]*?)<\/h3>/gi)];
  const full = pdfOf(part.slice(0, h3s.length ? h3s[0].index : part.length));
  const sections = h3s.map((m, i) => {
    const seg = part.slice(m.index, h3s[i + 1] ? h3s[i + 1].index : part.length);
    const items = [...seg.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((li) => {
      const a = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(li[1]);
      const t = text(li[1]).replace(/（外部サイト）$/, '');
      return a ? { t, url: abs(a[1], KOUHOU_URL) } : { t };
    }).filter((x) => x.t);
    return { h: text(m[1]), pdf: pdfOf(seg), items };
  });
  return {
    updated: pageUpdated(html), url: KOUHOU_URL, issue,
    cover: img ? { url: abs(img[1], KOUHOU_URL), alt: decode(img[2]) } : null,
    full, sections,
  };
}

// ---------- メイン ----------
async function main() {
  const args = process.argv.slice(2);
  const want = (k) => !args.length || args.includes(k);
  let prev = {};
  try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
  const now = new Date().toISOString();
  const out = { updatedAt: now, sources: { ...(prev.sources || {}) }, press: prev.press || null, kouhou: prev.kouhou || null };

  const jobs = [['press', 'プレスリリース', getPress], ['kouhou', '広報 最新号', getKouhou]];
  let fail = 0;
  for (const [key, label, fn] of jobs) {
    if (!want(key)) continue;
    process.stdout.write(`取得中: ${label} ... `);
    try {
      out[key] = await fn();
      out.sources[key] = { ok: true, at: now };
      console.log(key === 'press' ? `${out[key].items.length}件` : out[key].issue);
    } catch (e) {
      out.sources[key] = { ok: false, at: prev.sources?.[key]?.at || null, error: e.message };
      console.log(`失敗（前回データを維持）: ${e.message}`);
      fail++;
    }
  }
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`保存しました: ${OUT}`);
  if (fail) process.exitCode = 1;
}
main();
