(function () {
  'use strict';

  var REFRESH_SECONDS = 15;

  var countNum = document.getElementById('countNum');
  var statusHeadline = document.getElementById('statusHeadline');
  var statusDetail = document.getElementById('statusDetail');
  var updatedAt = document.getElementById('updatedAt');
  var countdownWrap = document.getElementById('countdownWrap');
  var countdownEl = document.getElementById('countdown');
  var refreshBtn = document.getElementById('refreshBtn');
  var errorBanner = document.getElementById('errorBanner');
  var errorText = document.getElementById('errorText');
  var staleBanner = document.getElementById('staleBanner');
  var listArea = document.getElementById('listArea');

  var hasData = false;
  var inFlight = false;
  var secondsLeft = REFRESH_SECONDS;
  var lastSuccessAt = 0;

  function formatTaipei(date) {
    try {
      return new Intl.DateTimeFormat('zh-TW', {
        timeZone: 'Asia/Taipei',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false
      }).format(date);
    } catch (e) {
      return date.toLocaleString('zh-TW');
    }
  }

  function pillClass(status) {
    if (/結案|完成|返隊|解除|撲滅/.test(status)) return 'pill done';
    if (/處理|搶救|灌救|控制|殘火/.test(status)) return 'pill working';
    if (/派遣|出動|前往|到場|受理/.test(status)) return 'pill active';
    return 'pill';
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderCases(cases) {
    listArea.innerHTML = '';
    if (!cases.length) {
      var empty = el('div', 'empty');
      empty.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 14.6-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7z"/></svg>';
      empty.appendChild(el('p', 'big', '目前無火警案件'));
      empty.appendChild(el('p', null, '官方清單目前沒有列出進行中的火警案件，頁面會持續每 15 秒自動更新。'));
      listArea.appendChild(empty);
      return;
    }
    var list = el('div', 'case-list');
    cases.forEach(function (item) {
      var card = el('article', 'case');
      var top = el('div', 'case-top');
      var left = el('div');
      left.appendChild(el('h3', 'case-type', item.type || '火警案件'));
      left.appendChild(el('p', 'case-place', item.place || '地點未列出'));
      top.appendChild(left);
      top.appendChild(el('span', pillClass(item.status), item.status || '狀態未列出'));
      card.appendChild(top);

      var grid = el('dl', 'case-grid');
      [['受理時間', item.time, 'mono'], ['派遣分隊', item.team, ''], ['案件狀態', item.status, '']]
        .forEach(function (pair) {
          var wrap = el('div');
          wrap.appendChild(el('dt', null, pair[0]));
          wrap.appendChild(el('dd', pair[2], pair[1] || '—'));
          grid.appendChild(wrap);
        });
      card.appendChild(grid);
      list.appendChild(card);
    });
    listArea.appendChild(list);
  }

  function renderData(data) {
    var cases = (data.cases || []).map(function (c) {
      return { time: c.time, type: c.type, place: c.location, team: c.teams, status: c.status };
    });
    hasData = true;
    if (data.ok) lastSuccessAt = Date.now();
    errorBanner.hidden = true;
    staleBanner.hidden = !!data.ok;
    countNum.textContent = String(cases.length);
    countNum.className = 'count-num' + (cases.length === 0 ? ' zero' : '');
    if (cases.length === 0) {
      statusHeadline.textContent = '目前無火警案件';
      statusDetail.textContent = '嘉義市政府消防局即時災情清單目前沒有列出火警案件。';
    } else {
      statusHeadline.textContent = '目前有 ' + cases.length + ' 件火警案件';
      statusDetail.textContent = '以下為官方清單列出的案件，請勿前往現場圍觀，緊急狀況請撥打 119。';
    }
    if (!data.ok) {
      statusDetail.textContent = '最新一次更新失敗，以下為上次成功取得的資料，請以官方頁面為準。';
    }
    updatedAt.textContent = data.fetchedAt ? formatTaipei(new Date(data.fetchedAt)) : '尚未取得';
    renderCases(cases);
  }

  function renderFailure() {
    if (hasData) {
      staleBanner.hidden = false;
      errorBanner.hidden = true;
      statusDetail.textContent = '最新一次更新失敗，以下為上次成功取得的資料，請以官方頁面為準。';
    } else {
      countNum.textContent = '–';
      countNum.className = 'count-num unknown';
      statusHeadline.textContent = '無法取得官方資料';
      statusDetail.textContent = '連接官方即時災情清單失敗，這不代表目前沒有火警案件。';
      errorText.textContent = '這不代表目前沒有火警案件';
      errorBanner.hidden = false;
      staleBanner.hidden = true;
      listArea.innerHTML = '';
      var box = el('div', 'empty');
      box.appendChild(el('p', 'big', '暫時無法顯示案件清單'));
      box.appendChild(el('p', null, '請點上方連結查看消防局官方頁面，或按「立即更新」再試一次。'));
      listArea.appendChild(box);
    }
  }

  function load(path) {
    if (inFlight) return;
    inFlight = true;
    refreshBtn.disabled = true;
    refreshBtn.classList.add('loading');
    fetch(path, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('http-' + res.status);
      return res.json();
    }).then(function (data) {
      if (!data.ok && !data.fetchedAt) renderFailure();
      else renderData(data);
    }).catch(function () {
      renderFailure();
    }).then(function () {
      inFlight = false;
      refreshBtn.disabled = false;
      refreshBtn.classList.remove('loading');
      secondsLeft = REFRESH_SECONDS;
      countdownWrap.hidden = false;
      countdownEl.textContent = String(secondsLeft);
    });
  }

  refreshBtn.addEventListener('click', function () { load('/api/refresh'); });

  setInterval(function () {
    if (document.hidden) return;
    secondsLeft -= 1;
    if (secondsLeft <= 0) {
      load('/api/cases');
    } else {
      countdownEl.textContent = String(secondsLeft);
    }
  }, 1000);

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - lastSuccessAt > REFRESH_SECONDS * 1000) {
      load('/api/refresh');
    }
  });
  window.addEventListener('focus', function () {
    if (Date.now() - lastSuccessAt > REFRESH_SECONDS * 1000) load('/api/refresh');
  });
  window.addEventListener('pageshow', function () {
    if (Date.now() - lastSuccessAt > REFRESH_SECONDS * 1000) load('/api/refresh');
  });

  load('/api/cases');
})();
