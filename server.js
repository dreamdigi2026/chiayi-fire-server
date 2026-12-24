'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const OFFICIAL_URL = 'https://cyfd.chiayi.gov.tw/Common/Getfdcaselist.ashx?mode=Page';
const SOURCE_URL = 'https://cyfd.chiayi.gov.tw/DisasterPrevent.aspx?n=12579&sms=0';
const REFRESH_MS = 30 * 1000;

let cache = { cases: [], fetchedAt: null, ok: false, error: '尚未同步' };
let fetching = null;

// LINE webhook 暫存：記錄傳訊息給官方帳號的好友 userId，供設定好友通報時讀取。
// 只存在記憶體，伺服器重啟／休眠喚醒後會清空；設定完成後可移除 /webhook/line 與 /api/line-users。
const lineUsers = []; // 最近在前，去重（同 userId 更新 type/時間），最多保留 50 筆

function recordLineUser(event) {
  const userId = event && event.source && event.source.userId;
  if (!userId) return false;
  const entry = {
    userId,
    type: event.type || '',
    sourceType: (event.source && event.source.type) || '',
    time: new Date().toISOString(),
    eventTimestamp: event.timestamp || null
  };
  const idx = lineUsers.findIndex((u) => u.userId === userId);
  if (idx !== -1) lineUsers.splice(idx, 1);
  lineUsers.unshift(entry);
  if (lineUsers.length > 50) lineUsers.length = 50;
  console.log(`LINE webhook 記錄 userId（type=${entry.type}），目前共 ${lineUsers.length} 筆`);
  return true;
}

function verifyLineSignature(rawBody, signature) {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret) {
    console.log('警告：未設定 LINE_CHANNEL_SECRET，webhook 未驗證簽章，先接受請求');
    return true;
  }
  if (!signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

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
  if (url.pathname === '/webhook/line' && req.method === 'POST') {
    let raw;
    try { raw = await readBody(req); } catch (e) { return json(400, { ok: false, error: 'bad body' }); }
    if (!verifyLineSignature(raw, req.headers['x-line-signature'])) {
      console.log('LINE webhook 簽章驗證失敗，拒絕請求');
      return json(401, { ok: false, error: 'invalid signature' });
    }
    let recorded = 0;
    try {
      const body = JSON.parse(raw.toString('utf8') || '{}');
      const events = Array.isArray(body.events) ? body.events : [];
      for (const event of events) if (recordLineUser(event)) recorded++;
    } catch (e) {
      console.log('LINE webhook JSON 解析失敗：' + e.message);
    }
    return json(200, { ok: true, recorded });
  }
  if (url.pathname === '/api/line-users' && req.method === 'GET') {
    // 暫時用途：讀取 webhook 記錄到的好友 userId，設定好友通報完成後可移除此端點。
    return json(200, { ok: true, count: lineUsers.length, users: lineUsers, serverTime: new Date().toISOString() });
  }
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
