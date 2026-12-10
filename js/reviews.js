/* Отзывы: список из хранилища + форма отправки */
(function () {
  'use strict';

  var S = window.RITA_STORE;
  var stars = 5;

  function starsLine(v) {
    return '★★★★★'.slice(0, v) + '☆☆☆☆☆'.slice(0, 5 - v);
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return ''; }
  }

  function renderReviews() {
    S.loadData().then(function (d) {
      var box = document.getElementById('reviewsList');
      if (!box) return;
      var list = d.reviews.filter(function (r) { return r.status !== 'hidden'; });
      if (!list.length) {
        box.innerHTML = '<div class="card">Отзывов пока нет — станьте первой, кто поделится впечатлением!</div>';
        return;
      }
      box.innerHTML = '';
      list.slice().reverse().forEach(function (r) {
        var card = document.createElement('div');
        card.className = 'review-card';
        var head = document.createElement('div');
        head.className = 'review-head';
        var name = document.createElement('span');
        name.className = 'review-name';
        name.textContent = r.name || 'Гостья';
        var meta = document.createElement('span');
        meta.className = 'review-date';
        meta.textContent = formatDate(r.created);
        head.appendChild(name);
        head.appendChild(meta);
        card.appendChild(head);
        var st = document.createElement('div');
        st.className = 'review-stars';
        st.textContent = starsLine(r.stars || 5);
        card.appendChild(st);
        var txt = document.createElement('p');
        txt.className = 'review-text';
        txt.textContent = r.text || '';
        card.appendChild(txt);
        box.appendChild(card);
      });
    }).catch(function () {
      var box = document.getElementById('reviewsList');
      if (box) box.innerHTML = '<div class="card">Не удалось загрузить отзывы. Попробуйте обновить страницу.</div>';
    });
  }

  function initStars() {
    var box = document.getElementById('starsInput');
    if (!box) return;
    function paint() {
      box.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('filled', Number(b.getAttribute('data-v')) <= stars);
      });
    }
    box.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        stars = Number(b.getAttribute('data-v'));
        paint();
      });
    });
    paint();
  }

  function initForm() {
    var btn = document.getElementById('revSubmit');
    var status = document.getElementById('revStatus');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var name = document.getElementById('revName').value.trim();
      var text = document.getElementById('revText').value.trim();
      status.className = 'form-status';
      if (!name || !text) {
        status.textContent = 'Пожалуйста, укажите имя и текст отзыва.';
        status.classList.add('err');
        return;
      }
      btn.disabled = true;
      status.textContent = 'Отправляю…';
      S.addReview({ name: name, text: text, stars: stars })
        .then(function () { return S.notify('Новый отзыв на сайте\nОт: ' + name + '\nОценка: ' + stars + '/5\n' + text); })
        .then(function () {
          status.textContent = 'Спасибо! Отзыв опубликован.';
          status.classList.add('ok');
          document.getElementById('revName').value = '';
          document.getElementById('revText').value = '';
          stars = 5;
          initStars();
          renderReviews();
        })
        .catch(function () {
          status.textContent = 'Не получилось отправить. Проверьте интернет и попробуйте снова.';
          status.classList.add('err');
        })
        .finally(function () { btn.disabled = false; });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    renderReviews();
    initStars();
    initForm();
  });
})();
