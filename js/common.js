/* Общий каркас: шапка, подвал, модал мессенджеров, лайтбокс */
(function () {
  'use strict';

  var C = window.SITE_CONFIG;

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (ch) { node.appendChild(ch); });
    return node;
  }

  function telegramHref() {
    return 'https://t.me/' + String(C.telegram).replace('@', '');
  }

  function maxHref() {
    /* MAX не имеет публичных ссылок-переходов: пользователь откроет приложение/скопирует номер */
    return 'https://max.ru/';
  }

  /* ---------- Шрифты (Playfair Display + Manrope) ---------- */
  function injectFonts() {
    if (document.getElementById('ritaFonts')) return;
    var link = document.createElement('link');
    link.id = 'ritaFonts';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Manrope:wght@400;500;600;700;800&display=swap';
    document.head.appendChild(link);
  }

  /* ---------- Плавное появление секций ---------- */
  function initReveal() {
    var items = document.querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window) || !items.length) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('reveal-in');
          io.unobserve(en.target);
        }
      });
    }, { threshold: .08 });
    items.forEach(function (x) {
      x.classList.add('reveal-init');
      io.observe(x);
    });
  }

  /* ---------- Header ---------- */
  function buildHeader(active) {
    var links = [
      { id: 'home', href: 'index.html', label: 'Главная' },
      { id: 'booking', href: 'booking.html', label: 'Запись' },
      { id: 'reviews', href: 'index.html#reviews', label: 'Отзывы' },
      { id: 'place', href: 'index.html#place', label: 'О месте' },
      { id: 'contacts', href: 'index.html#contacts', label: 'Контакты' }
    ];

    var header = el('header', { class: 'site-header' });
    var inner = el('div', { class: 'header-inner' });

    var brand = el('a', { class: 'brand', href: 'index.html' });
    brand.appendChild(el('img', { class: 'brand-avatar', src: 'assets/avatar.jpg', alt: C.stylistName }));
    brand.appendChild(el('span', { html: C.stylistName }));
    inner.appendChild(brand);

    var nav = el('nav', { class: 'main-nav', id: 'mainNav' });
    links.forEach(function (l) {
      var a = el('a', { href: l.href, text: l.label });
      if (l.id === active) a.classList.add('active');
      nav.appendChild(a);
    });
    var myLink = el('a', {
      href: 'my-bookings.html',
      class: 'btn btn-sm btn-dark nav-cta' + (active === 'my' ? ' active-page' : ''),
      text: 'Мои записи'
    });
    nav.appendChild(myLink);
    inner.appendChild(nav);

    var toggle = el('button', { class: 'nav-toggle', id: 'navToggle', 'aria-label': 'Меню', text: '☰' });
    toggle.addEventListener('click', function () { nav.classList.toggle('open'); });
    inner.appendChild(toggle);

    header.appendChild(inner);
    document.body.insertBefore(header, document.body.firstChild);
  }

  /* ---------- Messenger modal ---------- */
  function buildMessengerModal() {
    var backdrop = el('div', { class: 'modal-backdrop', id: 'msModal' });
    var modal = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });

    modal.appendChild(el('button', { class: 'modal-close', 'aria-label': 'Закрыть', text: '×' }));
    modal.appendChild(el('h3', { text: 'Связаться с Маргаритой' }));
    modal.appendChild(el('p', { class: 'modal-sub', text: 'Выберите мессенджер — личные вопросы обсуждаются в Telegram или MAX' }));

    var list = el('div', { class: 'messengers' });

    var tg = el('a', { class: 'messenger-btn ms-tg', href: telegramHref(), target: '_blank', rel: 'noopener' });
    tg.appendChild(el('span', { class: 'ms-icon', text: '✈' }));
    var tgText = el('span');
    tgText.appendChild(document.createTextNode('Telegram'));
    tgText.appendChild(el('small', { text: '@' + C.telegram }));
    tg.appendChild(tgText);
    list.appendChild(tg);

    var mx = el('a', { class: 'messenger-btn ms-max', href: maxHref(), target: '_blank', rel: 'noopener' });
    mx.appendChild(el('span', { class: 'ms-icon', text: '💬' }));
    var mxText = el('span');
    mxText.appendChild(document.createTextNode('MAX'));
    mxText.appendChild(el('small', { text: C.phone }));
    mx.appendChild(mxText);
    list.appendChild(mx);

    var ph = el('a', { class: 'messenger-btn ms-phone', href: C.phoneHref });
    ph.appendChild(el('span', { class: 'ms-icon', text: '📞' }));
    var phText = el('span');
    phText.appendChild(document.createTextNode('Позвонить'));
    phText.appendChild(el('small', { text: C.phone }));
    ph.appendChild(phText);
    list.appendChild(ph);

    modal.appendChild(list);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    modal.querySelector('.modal-close').addEventListener('click', function () { backdrop.classList.remove('open'); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.classList.remove('open'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') backdrop.classList.remove('open'); });

    return {
      open: function () { backdrop.classList.add('open'); }
    };
  }

  /* ---------- Contact buttons ---------- */
  function bindContactButtons() {
    document.querySelectorAll('[data-ms-modal]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var api = window.__msModal || (window.__msModal = buildMessengerModal());
        api.open();
      });
    });
    document.querySelectorAll('[data-telegram-link]').forEach(function (a) {
      a.setAttribute('href', telegramHref());
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    });
    document.querySelectorAll('[data-instagram-link]').forEach(function (a) {
      a.setAttribute('href', C.instagramUrl);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    });
    document.querySelectorAll('[data-phone-link]').forEach(function (a) {
      a.setAttribute('href', C.phoneHref);
    });
  }

  /* ---------- Footer ---------- */
  function buildFooter() {
    var footer = el('footer', { class: 'site-footer' });
    var inner = el('div', { class: 'footer-inner' });

    var left = el('div');
    left.appendChild(el('div', { html: '© ' + new Date().getFullYear() + ' ' + C.stylistFullName }));
    left.appendChild(el('div', { text: C.address + ' · ежедневно ' + C.workStart + ':00–' + C.workEnd + ':00' }));
    inner.appendChild(left);

    var right = el('div', { class: 'btn-row' });
    var tg = el('a', { 'data-telegram-link': '', class: 'btn-sm btn-outline btn', href: '#' }, [document.createTextNode('Telegram')]);
    var ig = el('a', { 'data-instagram-link': '', class: 'btn-sm btn-outline btn', href: '#' }, [document.createTextNode('Instagram')]);
    var bk = el('a', { class: 'btn-sm btn', href: 'booking.html' }, [document.createTextNode('Записаться')]);
    right.appendChild(tg); right.appendChild(ig); right.appendChild(bk);
    inner.appendChild(right);

    footer.appendChild(inner);
    document.body.appendChild(footer);
    bindContactButtons();
  }

  /* ---------- Lightbox (страница «Работы») ---------- */
  function initLightbox() {
    var box = el('div', { class: 'lightbox', id: 'lightbox' });
    var img = el('img', { alt: '' });
    box.appendChild(img);
    var prev = el('button', { class: 'lightbox-nav lightbox-prev', 'aria-label': 'Назад', text: '‹' });
    var next = el('button', { class: 'lightbox-nav lightbox-next', 'aria-label': 'Вперёд', text: '›' });
    var close = el('button', { class: 'lightbox-close', 'aria-label': 'Закрыть', text: '×' });
    box.appendChild(prev); box.appendChild(next); box.appendChild(close);
    document.body.appendChild(box);

    var items = [];
    var idx = 0;

    function show(i) {
      idx = (i + items.length) % items.length;
      img.src = items[idx].src;
      img.alt = items[idx].alt;
      box.classList.add('open');
    }

    document.querySelectorAll('.gallery-item').forEach(function (btn, i) {
      var image = btn.querySelector('img');
      items.push({ src: image.getAttribute('data-full') || image.src, alt: image.alt });
      btn.addEventListener('click', function () { show(i); });
    });

    prev.addEventListener('click', function () { show(idx - 1); });
    next.addEventListener('click', function () { show(idx + 1); });
    close.addEventListener('click', function () { box.classList.remove('open'); });
    box.addEventListener('click', function (e) { if (e.target === box) box.classList.remove('open'); });
    document.addEventListener('keydown', function (e) {
      if (!box.classList.contains('open')) return;
      if (e.key === 'Escape') box.classList.remove('open');
      if (e.key === 'ArrowLeft') show(idx - 1);
      if (e.key === 'ArrowRight') show(idx + 1);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    injectFonts();
    var active = document.body.getAttribute('data-page') || '';
    buildHeader(active);
    buildFooter();
    bindContactButtons();
    if (document.querySelector('.gallery-item')) initLightbox();
    initReveal();
  });

  window.SITE_COMMON = { el: el, telegramHref: telegramHref };
})();
