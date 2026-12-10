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
  function notify(text) {
    var jobs = [];

    /* 1. Telegram-бот (если вставлен токен) */
    if (C.telegramBotToken) {
      jobs.push(fetch('https://api.telegram.org/bot' + C.telegramBotToken + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: C.telegramChatId, text: text })
      }).catch(function () { return null; }));
    }

    /* 2. Запасной канал ntfy (приложение ntfy, топик из конфига) */
    jobs.push(fetch('https://ntfy.sh/' + C.ntfyTopic, {
      method: 'POST',
      headers: {
        'Title': 'Новая запись на сайте',
        'Priority': 'high',
        'Tags': 'scissors'
      },
      body: text
    }).catch(function () { return null; }));

    return Promise.all(jobs);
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
