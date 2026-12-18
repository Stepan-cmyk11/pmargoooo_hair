/* Работа с облачным хранилищем записей и отзывов */
(function () {
  'use strict';

  var C = window.SITE_CONFIG;
  var API = C.apiUrl;

  function parseData(text) {
    var d;
    try { d = JSON.parse(text); } catch (e) { d = null; }
    if (!d || typeof d !== 'object' || Array.isArray(d)) d = {};
    if (!Array.isArray(d.bookings)) d.bookings = [];
    if (!Array.isArray(d.reviews)) d.reviews = [];
    return d;
  }

  function saveData(d) {
    var payload = {
      bookings: d.bookings,
      reviews: d.reviews,
      version: (d.version || 0) + 1
    };
    return fetch(API, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
    });
  }

  /* Читает данные {bookings, reviews} — с кэшем в sessionStorage на 15 секунд,
     чтобы все посетители видели актуальные брони, но не бомбили API */
  function loadData(force) {
    if (!force) {
      try {
        var cached = JSON.parse(sessionStorage.getItem('rita_data') || 'null');
        if (cached && Date.now() - cached.t < 15000 && cached.d) return Promise.resolve(cached.d);
      } catch (e) { /* ignore */ }
    }
    return fetch(API, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      var d = parseData(text);
      try { sessionStorage.setItem('rita_data', JSON.stringify({ t: Date.now(), d: d })); } catch (e) { /* ignore */ }
      return d;
    });
  }

  /* Атомарное обновление: читаем свежие данные, добавляем запись, пишем обратно */
  function mutate(mutator) {
    return loadData(true).then(function (d) {
      var result = mutator(d);
      return saveData(d).then(function () {
        try { sessionStorage.removeItem('rita_data'); } catch (e) { /* ignore */ }
        return result;
      });
    });
  }

  /* ---------- Брони ---------- */
  function takenSlots(dateStr) {
    return loadData().then(function (d) {
      var set = {};
      d.bookings.forEach(function (b) {
        if (b.date === dateStr && b.status !== 'cancelled') set[b.time] = b;
      });
      return set;
    });
  }

  function slotFree(dateStr, timeStr) {
    return takenSlots(dateStr).then(function (set) { return !set[timeStr]; });
  }

  function addBooking(b) {
    b.id = 'b' + Date.now() + Math.floor(Math.random() * 1000);
    b.created = new Date().toISOString();
    b.status = 'confirmed';
    /* Код отмены из 6 символов — клиент вводит его, чтобы снять бронь */
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    b.cancelCode = '';
    for (var i = 0; i < 6; i++) b.cancelCode += abc[Math.floor(Math.random() * abc.length)];
    return mutate(function (d) {
      /* повторная проверка: слот мог заняться, пока заполняли форму */
      var clash = d.bookings.some(function (x) {
        return x.date === b.date && x.time === b.time && x.status !== 'cancelled';
      });
      if (clash) {
        var err = new Error('SLOT_TAKEN');
        err.code = 'SLOT_TAKEN';
        throw err;
      }
      d.bookings.push(b);
      return b;
    });
  }

  function cancelBooking(id) {
    return mutate(function (d) {
      d.bookings.forEach(function (x) { if (x.id === id) x.status = 'cancelled'; });
    });
  }

  /* Отмена клиентом по коду: слот освобождается мгновенно для всех */
  function cancelByCode(code) {
    var norm = String(code || '').trim().toUpperCase();
    if (!norm) {
      var err0 = new Error('CODE_NOT_FOUND');
      err0.code = 'CODE_NOT_FOUND';
      throw err0;
    }
    return loadData(true).then(function (d) {
      var b = null;
      for (var i = 0; i < d.bookings.length; i++) {
        var x = d.bookings[i];
        if (x.cancelCode && x.cancelCode.toUpperCase() === norm && x.status !== 'cancelled') { b = x; break; }
      }
      if (!b) {
        var err = new Error('CODE_NOT_FOUND');
        err.code = 'CODE_NOT_FOUND';
        throw err;
      }
      return mutate(function (dd) {
        var target = null;
        for (var j = 0; j < dd.bookings.length; j++) {
          if (dd.bookings[j].id === b.id && dd.bookings[j].status !== 'cancelled') { target = dd.bookings[j]; break; }
        }
        if (!target) {
          var err2 = new Error('ALREADY_CANCELLED');
          err2.code = 'ALREADY_CANCELLED';
          throw err2;
        }
        target.status = 'cancelled';
        return target;
      }).then(function (target) {
        var msg = '❌ ОТМЕНА ЗАПИСИ\n' +
          '📅 Была запись: ' + fmtDateRu(target.date) + ', ' + target.time + '\n' +
          '💇 Услуга: ' + (target.service || '—') + '\n' +
          '👤 ' + (target.name || '') + '\n' +
          '📞 ' + (target.phone || '') + '\n' +
          '⏰ Время снова свободно для записи.';
        return notify(msg).then(function () { return target; });
      });
    });
  }

  function fmtDateRu(iso) {
    try {
      return new Date(iso + 'T00:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return iso; }
  }

  /* ---------- Отзывы ---------- */
  function addReview(r) {
    r.id = 'r' + Date.now();
    r.created = new Date().toISOString();
    r.status = 'approved';
    return mutate(function (d) {
      d.reviews.push(r);
      return r;
    });
  }

  /* ---------- Уведомления Маргарите ---------- */
  var NOTIFY_QUEUE_KEY = 'rita_notify_queue';
  var NOTIFY_MAX_QUEUE = 30;
  var SEND_ATTEMPTS = 3;
  var TG_HOSTS = (C.telegramApiHosts && C.telegramApiHosts.length) ? C.telegramApiHosts : ['api.telegram.org'];

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function post(url, opts, timeoutMs) {
    if (typeof AbortController === 'undefined') return fetch(url, opts);
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, timeoutMs || 15000);
    opts.signal = ctl.signal;
    return fetch(url, opts).then(
      function (res) { clearTimeout(timer); return res; },
      function (err) { clearTimeout(timer); throw err; }
    );
  }

  function logWarn(msg) {
    try { console.warn('[notify] ' + msg); } catch (e) { }
  }

  function attemptSend(run, onFail) {
    function step(attempt, hostIdx) {
      return run(hostIdx).catch(function (err) {
        if (attempt >= SEND_ATTEMPTS) {
          logWarn(err && err.message ? err.message : String(err));
          return onFail ? onFail() : false;
        }
        return delay(600 * attempt + 400).then(function () {
          return step(attempt + 1, hostIdx + 1);
        });
      });
    }
    return step(1, 0);
  }

  function telegramRun(text) {
    var round = 0;
    return function () {
      var host = TG_HOSTS[round % TG_HOSTS.length];
      round++;
      return post('https://' + host + '/bot' + C.telegramBotToken + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: C.telegramChatId, text: text })
      }, 15000).then(function (res) {
        if (!res.ok) throw new Error('telegram HTTP ' + res.status + ' via ' + host);
        return res.json();
      }).then(function (data) {
        if (!data || data.ok !== true) throw new Error('telegram api error via ' + host);
        return true;
      });
    };
  }

  function ntfyRun(text) {
    return function () {
      return post('https://ntfy.sh/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: C.ntfyTopic,
          title: 'Новая запись на сайте',
          message: text,
          priority: 'high',
          tags: ['scissors']
        })
      }, 12000).then(function (res) {
        if (!res.ok) throw new Error('ntfy HTTP ' + res.status);
        return true;
      });
    };
  }

  function sendTelegram(text) {
    if (!C.telegramBotToken || !C.telegramChatId) return Promise.resolve(false);
    return attemptSend(telegramRun(text), function () {
      queueNotify(text);
      return false;
    });
  }

  function sendNtfy(text) {
    if (!C.ntfyTopic) return Promise.resolve(false);
    return attemptSend(ntfyRun(text), null);
  }

  function tgSendRaw(text) {
    if (!C.telegramBotToken || !C.telegramChatId) return Promise.resolve(false);
    return attemptSend(telegramRun(text), function () { return false; });
  }

  function queueNotify(text) {
    try {
      var q = JSON.parse(localStorage.getItem(NOTIFY_QUEUE_KEY) || '[]');
      if (!Array.isArray(q)) q = [];
      q.push({ id: 'q' + Date.now() + Math.floor(Math.random() * 100000), text: text, ts: Date.now() });
      while (q.length > NOTIFY_MAX_QUEUE) q.shift();
      localStorage.setItem(NOTIFY_QUEUE_KEY, JSON.stringify(q));
    } catch (e) { }
  }

  function queueRemove(id) {
    try {
      var q = JSON.parse(localStorage.getItem(NOTIFY_QUEUE_KEY) || '[]');
      var kept = [];
      for (var i = 0; i < q.length; i++) if (q[i].id !== id) kept.push(q[i]);
      localStorage.setItem(NOTIFY_QUEUE_KEY, JSON.stringify(kept));
    } catch (e) { }
  }

  function flushQueue() {
    var q;
    try { q = JSON.parse(localStorage.getItem(NOTIFY_QUEUE_KEY) || '[]'); } catch (e) { q = []; }
    if (!Array.isArray(q) || !q.length) return Promise.resolve(false);
    var item = q[0];
    return tgSendRaw(item.text).then(function (ok) {
      if (!ok) return false;
      queueRemove(item.id);
      return flushQueue();
    });
  }

  function notify(text) {
    return Promise.all([sendTelegram(text), sendNtfy(text)]);
  }

  if (C.telegramBotToken) {
    setTimeout(function () { flushQueue(); }, 3000);
  }

  window.RITA_STORE = {
    loadData: loadData,
    takenSlots: takenSlots,
    slotFree: slotFree,
    addBooking: addBooking,
    cancelBooking: cancelBooking,
    cancelByCode: cancelByCode,
    addReview: addReview,
    notify: notify
  };
})();
