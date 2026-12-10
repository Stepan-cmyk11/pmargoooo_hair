/* Онлайн-запись: слоты, блокировка занятого времени, отправка брони */
(function () {
  'use strict';

  var C = window.SITE_CONFIG;
  var S = window.RITA_STORE;

  var selected = { date: null, time: null };
  var refreshing = false;

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function maxDateStr() {
    var d = new Date();
    d.setDate(d.getDate() + 60);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function formatDateHuman(iso) {
    try {
      return new Date(iso + 'T00:00:00').toLocaleDateString('ru-RU', {
        weekday: 'long', day: 'numeric', month: 'long'
      });
    } catch (e) { return iso; }
  }

  /* ---------- Слоты ---------- */
  function buildSlots(takenMap) {
    var grid = document.getElementById('slotGrid');
    var status = document.getElementById('slotStatus');
    grid.innerHTML = '';
    status.className = 'form-status';
    status.textContent = '';

    var now = new Date();
    var today = todayStr();
    var count = 0;

    for (var h = C.workStart; h <= C.workEnd; h++) {
      var t = pad(h) + ':00';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot';
      btn.textContent = t;
      btn.setAttribute('data-time', t);

      var isTaken = !!takenMap[t];
      var isPast = (selected.date === today) && (h <= now.getHours());

      if (isTaken || isPast) {
        btn.disabled = true;
        if (isTaken) btn.title = 'Это время уже занято';
        else btn.title = 'Время уже прошло';
      } else {
        count++;
        if (selected.time === t) btn.classList.add('selected');
        btn.addEventListener('click', function () {
          selected.time = this.getAttribute('data-time');
          grid.querySelectorAll('.slot').forEach(function (b) { b.classList.remove('selected'); });
          this.classList.add('selected');
          updateChosen();
        });
      }
      grid.appendChild(btn);
    }

    if (!count) {
      status.textContent = selected.date === today
        ? 'На сегодня свободных слотов уже нет — выберите другой день.'
        : 'На этот день всё занято. Выберите другую дату.';
      status.classList.add('err');
    }
  }

  function refreshSlots(force) {
    if (!selected.date) return;
    if (refreshing) return;
    refreshing = true;
    S.takenSlots(selected.date)
      .then(buildSlots)
      .catch(function () {
        var status = document.getElementById('slotStatus');
        status.textContent = 'Не удалось загрузить занятые слоты. Проверьте интернет.';
        status.classList.add('err');
      })
      .finally(function () { refreshing = false; });
  }

  /* ---------- Форма ---------- */
  function fillServices() {
    var sel = document.getElementById('serviceSelect');
    C.services.forEach(function (s) {
      var o = document.createElement('option');
      o.value = s;
      o.textContent = s;
      sel.appendChild(o);
    });
  }

  function updateChosen() {
    var info = document.getElementById('chosenSlotInfo');
    if (selected.date && selected.time) {
      info.textContent = formatDateHuman(selected.date) + ', в ' + selected.time;
    } else {
      info.textContent = '— сначала выберите дату и время слева —';
      info.style.fontWeight = '600';
    }
  }

  function setStatus(elId, msg, kind) {
    var el = document.getElementById(elId);
    el.className = 'form-status' + (kind ? ' ' + kind : '');
    el.textContent = msg;
  }

  function validatePhone(p) {
    var digits = p.replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 15;
  }

  function submitBooking(e) {
    e.preventDefault();
    var name = document.getElementById('clientName').value.trim();
    var phone = document.getElementById('clientPhone').value.trim();
    var service = document.getElementById('serviceSelect').value;
    var comment = document.getElementById('commentInput').value.trim();

    if (!selected.date || !selected.time) {
      setStatus('bookStatus', 'Пожалуйста, выберите дату и свободное время слева.', 'err');
      return;
    }
    if (!name) { setStatus('bookStatus', 'Укажите ваше имя.', 'err'); return; }
    if (!validatePhone(phone)) { setStatus('bookStatus', 'Укажите корректный номер телефона.', 'err'); return; }
    if (!service) { setStatus('bookStatus', 'Выберите услугу.', 'err'); return; }

    var btn = document.getElementById('bookBtn');
    btn.disabled = true;
    setStatus('bookStatus', 'Бронирую время…');

    S.addBooking({
      date: selected.date,
      time: selected.time,
      name: name,
      phone: phone,
      service: service,
      comment: comment
    })
      .then(function (b) {
        var msg = '✂️ НОВАЯ ЗАПИСЬ на сайте!\n' +
          '📅 ' + formatDateHuman(b.date) + ', ' + b.time + '\n' +
          '💇 Услуга: ' + b.service + '\n' +
          '👤 ' + b.name + '\n' +
          '📞 ' + b.phone +
          (b.comment ? '\n💬 ' + b.comment : '');
        return S.notify(msg).then(function () { return b; });
      })
      .then(function (b) {
        var ok = document.getElementById('bookStatus');
        ok.className = 'form-status ok';
        ok.innerHTML = '';
        var p = document.createElement('div');
        p.textContent = 'Вы записаны: ' + formatDateHuman(b.date) + ' в ' + b.time + '. Маргарита получила уведомление и свяжется с вами.';
        ok.appendChild(p);
        var codeLine = document.createElement('div');
        codeLine.style.marginTop = '8px';
        codeLine.innerHTML = 'Код отмены записи: <b style="font-size:20px;letter-spacing:3px;color:var(--accent-dark)">' + b.cancelCode + '</b>';
        ok.appendChild(codeLine);
        var codeHint = document.createElement('div');
        codeHint.style.fontSize = '13px';
        codeHint.style.color = 'var(--muted)';
        codeHint.textContent = 'Сохраните его — по коду вы сможете посмотреть или отменить запись в разделе «Мои записи».';
        ok.appendChild(codeHint);
        var myLink = document.createElement('a');
        myLink.className = 'btn btn-sm btn-dark';
        myLink.style.marginTop = '10px';
        myLink.href = 'my-bookings.html';
        myLink.textContent = 'Мои записи';
        ok.appendChild(myLink);
        try { localStorage.setItem('rita_my_code', b.cancelCode); } catch (e) { /* ignore */ }
        document.getElementById('bookingForm').reset();
        selected.time = null;
        refreshSlots(true);
        updateChosen();
      })
      .catch(function (err) {
        if (err && err.code === 'SLOT_TAKEN') {
          setStatus('bookStatus', 'Увы, это время только что заняли. Выберите другой слот.', 'err');
          refreshSlots(true);
        } else {
          setStatus('bookStatus', 'Ошибка отправки. Проверьте интернет и попробуйте ещё раз.', 'err');
        }
      })
      .finally(function () { btn.disabled = false; });
  }

  /* ---------- Инициализация ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    var dateInput = document.getElementById('dateInput');
    dateInput.min = todayStr();
    dateInput.max = maxDateStr();
    dateInput.value = todayStr();
    selected.date = todayStr();

    dateInput.addEventListener('change', function () {
      selected.date = this.value;
      selected.time = null;
      updateChosen();
      refreshSlots(true);
    });

    fillServices();
    updateChosen();
    refreshSlots(true);

    /* автообновление занятых слотов каждые 90 секунд */
    setInterval(function () { refreshSlots(false); }, 90000);

    document.getElementById('bookingForm').addEventListener('submit', submitBooking);
  });
})();
