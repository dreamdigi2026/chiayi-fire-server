'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function fmtTime(iso) {
  if (!iso) return '尚無成功同步';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).format(new Date(iso));
}

function render(data) {
  $('count').textContent = data.count;
  $('updated').textContent = fmtTime(data.fetchedAt);
  const warn = $('warn');
  if (!data.ok) {
    warn.hidden = false;
    warn.textContent = '⚠️ 官方清單同步失敗，顯示上次成功資料，可能不是最新狀態。';
  } else warn.hidden = true;
  const list = $('list');
  if (!data.cases.length) {
    list.innerHTML = '<p class="empty">✅ 目前無火警案件</p>';
    return;
  }
  list.innerHTML = data.cases.map(c => `
    <article class="card">
      <h2>${esc(c.type) || '火警案件'}</h2>
      <dl>
        <dt>受理時間</dt><dd>${esc(c.time)}</dd>
        <dt>案發地點</dt><dd>${esc(c.location)}</dd>
        <dt>派遣分隊</dt><dd>${esc(c.teams)}</dd>
        <dt>案件狀態</dt><dd class="status">${esc(c.status) || '—'}</dd>
      </dl>
    </article>`).join('');
}

async function load(path) {
  try {
    const res = await fetch(path, { cache: 'no-store' });
    render(await res.json());
  } catch (e) {
    const warn = $('warn');
    warn.hidden = false;
    warn.textContent = '⚠️ 連線失敗，稍後自動重試。';
  }
}

$('refresh').addEventListener('click', async () => {
  const btn = $('refresh');
  btn.disabled = true; btn.textContent = '更新中…';
  await load('/api/refresh');
  btn.disabled = false; btn.textContent = '立即更新';
});

load('/api/cases');
setInterval(() => load('/api/cases'), 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load('/api/refresh'); });
