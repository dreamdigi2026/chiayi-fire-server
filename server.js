'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const OFFICIAL_URL = 'https://cyfd.chiayi.gov.tw/Common/Getfdcaselist.ashx?mode=Page';
const SOURCE_URL = 'https://cyfd.chiayi.gov.tw/DisasterPrevent.aspx?n=12579&sms=0';
const REFRESH_MS = 30 * 1000;

let cache = { cases: [], fetchedAt: null, ok: false, error: '尚未同步' };
let fetching = null;

function stripTags(html) {
  return html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ').trim();
}

function parseCases(html) {
  if (!html.includes('受理時間') || !html.includes('派遣分隊') || !html.includes('案件狀態')) {
    throw new Error('官方清單格式異常');
  }
  const cases = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const cells = [];
    const cellRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let c;
    while ((c = cellRe.exec(m[1])) !== null) cells.push(stripTags(c[1]));
    if (cells.length >= 5) {
      cases.push({ time: cells[0], type: cells[1], location: cells[2], teams: cells[3], status: cells[4] });
    }
  }
  return cases;
}

async function fetchOfficial() {
  if (fetching) return fetching;
  fetching = (async () => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(OFFICIAL_URL, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (chiayi-fire-server)', 'Cache-Control': 'no-cache' }
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error('官方網站回應 ' + res.status);
      const html = await res.text();
      const cases = parseCases(html);
      cache = { cases, fetchedAt: new Date().toISOString(), ok: true, error: null };
      console.log(`同步成功：${cases.length} 件，${cache.fetchedAt}`);
    } catch (err) {
      cache = { cases: cache.cases, fetchedAt: cache.fetchedAt, ok: false, error: String(err.message || err) };
      console.log('同步失敗，保留上次資料：' + cache.error);
    }
    return cache;
  })();
  try { return await fetching; } finally { fetching = null; }
}

function payload() {
  return {
    cases: cache.cases, count: cache.cases.length,
    fetchedAt: cache.fetchedAt, ok: cache.ok, error: cache.error,
    source: SOURCE_URL, serverTime: new Date().toISOString()
  };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const json = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  if (url.pathname === '/healthz') return json(200, { ok: true });
  if (url.pathname === '/api/cases') return json(200, payload());
  if (url.pathname === '/api/refresh') { await fetchOfficial(); return json(200, payload()); }
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!['index.html', 'style.css', 'app.js'].includes(file)) { res.writeHead(404); return res.end('Not Found'); }
  fs.readFile(path.join(__dirname, 'public', file), (err, data) => {
    if (err) { res.writeHead(500); return res.end('Error'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

server.listen(PORT, async () => {
  console.log('嘉義市即時火災通報伺服器版啟動：http://localhost:' + PORT);
  await fetchOfficial();
  setInterval(fetchOfficial, REFRESH_MS);
});
