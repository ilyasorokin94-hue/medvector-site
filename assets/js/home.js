/* МедВектор, главная. Один файл из трёх частей:
   1. Общее: шапка, меню, появление блоков, отклик кнопок, переход между страницами, шар в колесе вопросов, вкладки, форма.
   2. Линия-вектор: одна линия через всю страницу по меткам [data-vp].
   3. Секции: указатель кейсов, колесо вопросов.
   Плавная прокрутка: assets/js/vendor/lenis.min.js (подключается раньше). */

/* ===== Общее: шапка, меню, появление блоков, отклик, шар, вкладки, форма ===== */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var root = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var MV = window.MV = { reduce: reduce, fine: fine, clamp: clamp, hooks: [], frames: [] };
  // если скрипт пришёл поздно, страница уже показана как без скриптов (см. таймер в <head>): возвращаем обычный режим
  root.classList.remove('no-js'); root.classList.add('js');
  var vh = innerHeight;

  /* ---------- плавная прокрутка ---------- */
  var lenis = null;
  if (fine && !reduce && window.Lenis) {
    try { lenis = new Lenis({ autoRaf: true, lerp: 0.11, anchors: { offset: -16 }, stopInertiaOnNavigate: true }); MV.lenis = lenis; } catch (e) { lenis = null; }
  }

  /* ---------- шапка ---------- */
  var hdr = $('.hdr'), lastY = scrollY, turnY = scrollY, dir = 0, menuOpen = false, keepHeader = 0;
  document.addEventListener('click', function (e) { if (e.target.closest('a[href*="#"]')) keepHeader = performance.now() + 1200; });
  var onHeader = function () {
    var y = scrollY, d = y > lastY ? 1 : y < lastY ? -1 : dir;
    // сторона движения считается по пути с последнего разворота, а не по шагу одного кадра:
    // на экранах 120 Гц за кадр проходит пара пикселей, и медленного движения пальца шапка не замечала
    if (d !== dir) { dir = d; turnY = lastY; }
    var down = y - turnY > 8, up = turnY - y > 8;
    if (hdr) {
      hdr.classList.toggle('is-scrolled', y > 8);
      if (!menuOpen && y > 400 && down && performance.now() > keepHeader) hdr.classList.add('is-hidden');
      else if (up || y < 400) hdr.classList.remove('is-hidden');
    }
    lastY = y;
  };
  var burger = $('.burger'), mnav = $('#mnav');
  var setMenu = function (open) {
    menuOpen = open; root.classList.toggle('is-menu', open); mnav.classList.toggle('is-open', open); mnav.inert = !open;
    burger.setAttribute('aria-expanded', open); burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    if (lenis) { if (open) lenis.stop(); else lenis.start(); }
    if (open) hdr.classList.remove('is-hidden');
  };
  if (burger && mnav) {
    burger.addEventListener('click', function () { setMenu(!menuOpen); });
    // ссылка на другую страницу меню не закрывает: новая страница ложится прямо поверх него
    mnav.addEventListener('click', function (e) { var a = e.target.closest('a'); if (a && a.pathname === location.pathname) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menuOpen) { setMenu(false); burger.focus(); } });
    matchMedia('(min-width: 1021px)').addEventListener('change', function (e) { if (e.matches && menuOpen) setMenu(false); });
  }
  $$('[data-drop]').forEach(function (drop) {
    var btn = $('.drop__btn', drop), timer;
    var isOpen = function () { return drop.classList.contains('is-open'); };
    var set = function (open) { clearTimeout(timer); drop.classList.toggle('is-open', open); btn.setAttribute('aria-expanded', open); };
    btn.addEventListener('click', function (e) { set(fine && e.detail ? true : !isOpen()); });
    if (fine) { drop.addEventListener('pointerenter', function () { set(true); }); drop.addEventListener('pointerleave', function () { timer = setTimeout(function () { set(false); }, 180); }); }
    drop.addEventListener('focusout', function (e) { if (!drop.contains(e.relatedTarget)) set(false); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen()) { set(false); btn.focus(); } });
    document.addEventListener('click', function (e) { if (!drop.contains(e.target) || e.target.closest('a')) set(false); });
  });

  /* ---------- появление блоков ----------
     Блок начинает проступать, пока он ещё чуть ниже края экрана. Страницу быстро бросили пальцем или прыгнули по ссылке:
     блок проскочил бы весь экран раньше, чем проявится, поэтому встаёт на место сразу (is-now). Всё, что осталось выше экрана,
     тоже стоит на месте: при возврате вверх пустых мест нет. */
  var speed = 0, sY = scrollY, sT = 0;
  addEventListener('scroll', function () {
    var n = performance.now(), y = scrollY;
    // шаг не длиннее 100 мс: прыжок после паузы это тоже быстрая прокрутка
    speed = Math.abs(y - sY) / clamp(n - sT, 8, 100); sY = y; sT = n;
  }, { passive: true });
  var fast = function () { return performance.now() - sT < 120 && speed * 500 > vh; };
  var show = function (el, past) {
    if (past || fast()) { el.classList.add('is-now'); setTimeout(function () { el.classList.remove('is-now'); }, 120); }
    el.classList.add('is-in');
  };
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { show(e.target, e.boundingClientRect.bottom < 0); io.unobserve(e.target); } });
  }, { rootMargin: '200000px 0px 10% 0px' }) : null;
  /* живой образец (data-play) и лист отчёта начинаются позже блока: когда их уже видно, а не у самого края экрана */
  var playIO = io && new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-play', 'is-in'); playIO.unobserve(e.target); } });
  }, { rootMargin: '200000px 0px -18% 0px' });
  var late = '[data-play], [data-rv="sheet"]';
  var watch = function (scope, replay) {
    $$('[data-rv], .rvh, [data-play]', scope).forEach(function (el) {
      if (reduce || !io) { el.classList.add('is-in', 'is-play'); return; }
      if (replay) el.classList.remove('is-in', 'is-play');
      if (el.classList.contains('is-in')) return;
      /* первый экран показываем целиком сразу, не дожидаясь прокрутки */
      if (el.closest('#hero')) { requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('is-in'); }); }); return; }
      (el.matches(late) ? playIO : io).observe(el);
    });
  };
  // печать: образцы, до которых не долистали, выходят на бумагу готовыми, а не пустыми
  addEventListener('beforeprint', function () { $$('[data-rv], .rvh, [data-play]').forEach(function (el) { el.classList.add('is-in', 'is-play'); }); });

  /* ---------- шар из точек в центре круга вопросов, как в первом варианте сайта ----------
     Точки лежат на сфере по спирали Фибоначчи и медленно вращаются, часть точек синие. Рисуем только пока шар виден. */
  var makeOrb = function (cv) {
    var ctx = cv.getContext('2d'), N = +cv.dataset.orb || 360, pts = [], gold = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < N; i++) { var y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), a = gold * i; pts.push([Math.cos(a) * r, y, Math.sin(a) * r, Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 < 0.06]); }
    var ct = Math.cos(0.42), st = Math.sin(0.42), rot = 0.6, size = 0, seen = false, raf = 0, ink = '#000f40', vec = '#008cd8';
    var fit = function () {
      var w = cv.clientWidth, d = Math.min(window.devicePixelRatio || 1, 2);
      if (!w) return;
      size = Math.round(w * d); cv.width = size; cv.height = size;
      var cs = getComputedStyle(cv); ink = cs.color; vec = cs.getPropertyValue('--vec').trim() || vec;
    };
    var draw = function () {
      if (!size) return;
      ctx.clearRect(0, 0, size, size);
      var R = size * 0.44, c = size / 2, sr = Math.sin(rot), cr = Math.cos(rot), unit = Math.max(1, size / 90);
      // сначала дальние точки, потом ближние: синие не прячутся за тёмными
      var list = pts.map(function (p) {
        var x = p[0] * cr + p[2] * sr, z1 = p[2] * cr - p[0] * sr;
        return [x, p[1] * ct - z1 * st, p[1] * st + z1 * ct, p[3]];
      }).sort(function (a, b) { return a[2] - b[2]; });
      list.forEach(function (p) {
        var k = (p[2] + 1) / 2;
        ctx.globalAlpha = 0.1 + 0.9 * Math.pow(k, 1.6);
        ctx.fillStyle = p[3] && p[2] > -0.3 ? vec : ink;
        ctx.beginPath(); ctx.arc(c + p[0] * R, c + p[1] * R, unit * (p[3] ? 0.62 : 0.32) * (0.5 + 0.9 * k), 0, 6.283); ctx.fill();
      });
      ctx.globalAlpha = 1;
    };
    // поворот считаем по времени: на экране 120 Гц шар не крутится вдвое быстрее
    var was = 0;
    var loop = function (now) { rot += Math.min(now - was, 50) * 0.00021; was = now; draw(); raf = seen ? requestAnimationFrame(loop) : 0; };
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) {
      seen = es[0].isIntersecting;
      if (seen) { fit(); if (reduce) draw(); else if (!raf) raf = requestAnimationFrame(loop); }
    }).observe(cv);
    addEventListener('resize', function () { fit(); draw(); });
    fit(); draw();
  };
  $$('canvas[data-orb]').forEach(makeOrb);

  /* надпись во всю ширину блока: подбираем кегль под любой набор шрифтов */
  var fit = function () {
    $$('[data-fit]').forEach(function (el) {
      var s = el.firstElementChild; el.style.fontSize = '100px';
      var w = s.getBoundingClientRect().width, k = +(el.dataset.fit || 1) || 1;
      var fs = 100 * el.clientWidth / w * k, cap = +(el.dataset.fitMax || 0) * innerHeight / 100;
      if (w > 0) el.style.fontSize = (cap && fs > cap ? cap : fs).toFixed(2) + 'px';
    });
  };
  MV.fit = fit;

  /* ---------- отклик: главная кнопка чуть тянется за мышью, не дальше 6 px, чтобы по ней было легко попасть ---------- */
  if (fine && !reduce) {
    var mag = null;
    document.addEventListener('pointermove', function (e) {
      var b = e.target.closest && e.target.closest('[data-magnetic]');
      if (mag && mag !== b) { mag.style.transform = ''; mag = null; }
      if (!b) return;
      var r = b.getBoundingClientRect(); mag = b;
      b.style.transform = 'translate(' + clamp((e.clientX - r.left - r.width / 2) * .1, -6, 6).toFixed(1) + 'px,' + clamp((e.clientY - r.top - r.height / 2) * .15, -4, 4).toFixed(1) + 'px)';
    }, { passive: true });
  }
  // без этой строки iPhone не показывает нажатое состояние кнопок (:active)
  document.addEventListener('touchstart', function () {}, { passive: true });

  /* ---------- переход между страницами ----------
     Новая страница ложится поверх старой (стили: ::view-transition). Только по нажатию ссылки: «назад» и жест от края экрана
     браузер показывает сам, второе движение поверх не нужно. Браузер без такой возможности просто открывает страницу. */
  var clickAt = -1e9;
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href]');
    // новая вкладка и чужой сайт не в счёт: иначе «назад» сразу после них получал лишний переход
    if (a && a.origin === location.origin && a.pathname !== location.pathname && !a.target && !(e.ctrlKey || e.metaKey || e.shiftKey)) clickAt = performance.now();
  }, true);
  addEventListener('pageswap', function (e) { if (e.viewTransition && performance.now() - clickAt > 5000) e.viewTransition.skipTransition(); });
  addEventListener('pageshow', function (e) { clickAt = -1e9; if (e.persisted && menuOpen) setMenu(false); });

  /* ---------- прокрутка: прогресс секций ---------- */
  var onScroll = function () {
    onHeader();
    $$('[data-prog]').forEach(function (el) {
      // data-prog-min: ниже этой ширины прогресс не нужен (поворот листа письма есть только на широком экране), лишний пересчёт стилей не делаем
      if (el.dataset.progMin && innerWidth < +el.dataset.progMin) return;
      var r = el.getBoundingClientRect(), p;
      if (el.dataset.prog === 'pin') p = clamp(-r.top / Math.max(1, r.height - vh), 0, 1);
      else p = clamp((vh - r.top) / (vh + r.height), 0, 1);
      // пишем, только если значение изменилось: каждая запись пересчитывает стили блока
      var v = p.toFixed(3); if (el.__p !== v) { el.__p = v; el.style.setProperty('--p', v); }
    });
  };
  var ticking = false;
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; onScroll(); }); } }, { passive: true });
  /* на телефоне при прокрутке прячется и появляется адресная строка, высота окна меняется. Ширина та же:
     надписи и линию не пересчитываем, иначе каждое такое изменение дёргает раскладку всей страницы */
  var rt, lastW = innerWidth;
  addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () {
    var wide = innerWidth !== lastW; lastW = innerWidth; vh = innerHeight;
    if (wide || fine) fit();
    onScroll(); if (MV.line && (wide || fine)) MV.line.rebuild();
  }, 140); });
  /* цикл кадров: каждая функция кадра возвращает false, когда ей больше нечего двигать. Если так ответили все,
     цикл засыпает и не будит браузер каждые 16 мс; будят его прокрутка, размер окна, мышь и проверка четыре раза в секунду */
  var awake = false, nap = 0;
  var loop = function (now) {
    var busy = false;
    for (var i = 0; i < MV.frames.length; i++) if (MV.frames[i](now) !== false) busy = true;
    if (busy) requestAnimationFrame(loop); else { awake = false; nap = setTimeout(MV.wake, 250); }
  };
  MV.wake = function () { if (awake) return; awake = true; clearTimeout(nap); requestAnimationFrame(loop); };
  addEventListener('scroll', MV.wake, { passive: true });
  addEventListener('resize', MV.wake);
  if (fine) document.addEventListener('pointermove', MV.wake, { passive: true });

  /* ---------- вкладки и форма: общее поведение по атрибутам ---------- */
  document.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-tab]');
    if (tab) {
      var box = tab.closest('[data-tabs]'), id = tab.dataset.tab;
      $$('[data-tab]', box).forEach(function (t) { var on = t === tab; t.setAttribute('aria-selected', on); t.classList.toggle('is-on', on); });
      $$('[data-pane]', box).forEach(function (p) { var on = p.dataset.pane === id; p.hidden = !on; if (on) watch(p, true); });
      if (box.dataset.tabs) box.dataset.tabs = id;
      if (MV.line) MV.line.rebuild();
    }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-demo-form]'); if (!f) return;
    e.preventDefault();
    var ok = $('[data-form-ok]', f); if (ok) { ok.hidden = false; ok.focus && ok.focus(); }
  });

  /* ---------- поля заявки и клавиатура на телефоне ----------
     Клавиатура закрывает низ экрана, а сама от прокрутки не убирается: можно увести страницу к подвалу и остаться с цифрами без поля.
     Поэтому поле с подписью держим над клавиатурой, пока человек не листает сам, а когда он увёл поле с экрана, клавиатуру убираем.
     Набранное остаётся в поле. Тот же код стоит в src/js/00-core.js. */
  var vv = window.visualViewport;
  if (vv && !fine) {
    var fld = null, moved = false;
    var boxOf = function (el) { return el && el.matches && el.matches('input:not([type="checkbox"]):not([type="radio"])') ? el.closest('.f2__row, .fld') : null; };
    var seen = function () { var b = fld.getBoundingClientRect(); return { top: b.top - vv.offsetTop, bottom: b.bottom - vv.offsetTop, h: b.height }; };
    var hold = function () {
      if (!fld || moved || vv.scale > 1.05) return;
      var b = seen(), head = hdr && !hdr.classList.contains('is-hidden') ? hdr.offsetHeight : 0;
      // 56 px снизу: там Safari держит плашку с адресом сайта
      if (b.top >= head + 12 && b.bottom <= vv.height - 56) return;
      scrollBy({ top: b.top - head - Math.max(12, (vv.height - head - b.h) / 2 - 20), behavior: 'instant' });
    };
    document.addEventListener('focusin', function (e) { fld = boxOf(e.target); moved = false; if (fld) { setTimeout(hold, 350); setTimeout(hold, 700); } });
    document.addEventListener('focusout', function () { fld = null; });
    vv.addEventListener('resize', hold);
    document.addEventListener('touchmove', function () { moved = true; }, { passive: true });
    addEventListener('scroll', function () {
      if (!fld || !moved) return;
      var b = seen(); if (b.bottom < -24 || b.top > vv.height + 24) document.activeElement.blur();
    }, { passive: true });
  }

  /* ---------- видео под первым экраном ----------
     На компьютере при обычной связи ролик ставит маленький скрипт прямо в разметке первого экрана (.is-early), до первой отрисовки,
     слово «МедВектор» сразу стекло (.is-film). Если его не было, ролик ставится здесь после загрузки. Ушли с первого экрана: пауза.
     На телефоне (до 600 px) свой вертикальный ролик: заставка стоит сразу, сам ролик качается после загрузки страницы.
     На телефоне берём H.264 (.mp4): его iPhone играет везде, WebM там не всегда. Если система не дала запуститься сама
     (на iPhone так бывает в режиме энергосбережения), ролик запускается от первого касания страницы. */
  (function () {
    var box = $('[data-hero-film]'); if (!box) return;
    var v = $('video', box), conn = navigator.connection || {};
    var small = innerWidth < 601;
    if (reduce || conn.saveData || !v.canPlayType || !('IntersectionObserver' in window)) return;
    var me = document.currentScript || $('script[src*="home.js"]'), src = me && me.getAttribute('src');
    var base = src ? src.replace(/js\/[^/]*$/, 'video/') : 'assets/video/';
    var name = base + box.getAttribute('data-hero-film') + (small ? '-m' : ''), seen = true, loaded = false, shown = false;
    var early = box.classList.contains('is-early'), has = !!v.getAttribute('src'); if (early) shown = true; if (has) loaded = true;
    /* кадр-заставка (около 20 КБ) приходит вместе со страницей и ждёт под прозрачным слоем, сам ролик качается после загрузки */
    v.poster = name + '.webp';
    v.muted = v.defaultMuted = true; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    var play = function () { var p = v.play(); if (p && p.catch) p.catch(function () {}); };
    /* автозапуск запрещён: ждём первое касание или нажатие, оно разрешает запуск; когда ролик пошёл, больше не слушаем */
    var acts = ['touchend', 'pointerup', 'keydown'], nudge = function () { if (loaded && seen && v.paused) play(); };
    acts.forEach(function (t) { addEventListener(t, nudge, true); });
    v.addEventListener('playing', function () { acts.forEach(function (t) { removeEventListener(t, nudge, true); }); }, { once: true });
    var show = function () { if (shown) return; shown = true; box.classList.add('is-on'); box.parentNode.classList.add('is-film'); };
    var start = function () {
      loaded = true;
      var webm = !small && v.canPlayType('video/webm; codecs="vp9"');
      v.src = name + (webm ? '.webm' : '.mp4');
      /* WebM не открылся: тот же ролик в H.264 */
      if (webm) v.addEventListener('error', function () { v.src = name + '.mp4'; if (seen) play(); }, { once: true });
      v.addEventListener('playing', show, { once: true });
      setTimeout(show, 1200); /* связь медленная: проявляем кадр-заставку, ролик подхватит с него же */
      if (seen) play();
    };
    new IntersectionObserver(function (es) {
      seen = es[es.length - 1].isIntersecting;
      if (!loaded) return;
      if (seen) play(); else v.pause();
    }, { threshold: 0.15 }).observe(box);
    document.addEventListener('visibilitychange', function () { if (!loaded) return; if (document.hidden) v.pause(); else if (seen) play(); });
    var later = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 400); })(start, { timeout: 1500 }); };
    if (has) {
      var mp4 = function () { if (/\.webm/.test(v.src)) { v.src = name + '.mp4'; if (seen) play(); } };
      if (v.error) mp4(); else v.addEventListener('error', mp4, { once: true });
      return;
    }
    if (document.readyState === 'complete') later(); else addEventListener('load', later);
  })();

  /* ---------- «Как идёт работа»: живая переписка в телефоне ----------
     Начало разговора уже в ленте, поэтому пустого чата не видно. Когда телефон на экране, разговор идёт дальше:
     менеджер «печатает», клиент набирает ответ в поле и отправляет, лента подъезжает вверх, часы в телефоне идут вместе с ней.
     Широкий экран (от 760 px, телефон стоит рядом с отчётом): экран телефона выше, и весь разговор в нём помещается, поэтому лента
     прижата к низу, как в мессенджере, и поднимается на каждой реплике. Старт, когда телефон почти весь виден и прокрутка
     задержалась; темп по длине реплики; телефон ушёл с экрана, и разговор ждёт. На узком экране порядок прежний.
     Двигается только transform, раскладка страницы не меняется. Без JS и при «уменьшить движение» видна вся переписка сразу.
     Элементы с data-at="n" загораются вместе с сообщением n. */
  $$('#process .cx').forEach(function (ph) {
    var box = ph.closest('.pr__grid'), view = $('.cx__view', ph), feed = $('.cx__feed', ph), typing = $('.cx__typing', ph),
      status = $('.cx__status', ph), clock = $('.cx__clock', ph), field = $('.cx__field', ph), send = $('.cx__send', ph), hint = field.textContent,
      msgs = $$('.cx__m', feed), wide = matchMedia('(min-width: 760px)'), seen = false, wake = null;
    var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var fit = function (extra) {
      var on = $$('.on', feed), last = on[on.length - 1];
      var y = view.clientHeight - 12 - (extra || 0) - (last ? last.offsetTop + last.offsetHeight : 0);
      feed.style.transform = 'translateY(' + (wide.matches ? y : Math.min(0, y)) + 'px)';
    };
    var chars = function (m) { return $$('.cx__t, .cx__s', m).reduce(function (n, x) { return n + x.textContent.length; }, 0); };
    var onScreen = function () { return !wide.matches || seen ? Promise.resolve() : new Promise(function (r) { wake = r; }); };
    var show = function (m) {
      m.classList.add('on'); clock.textContent = $('time', m).textContent; fit();
      var i = msgs.indexOf(m);
      if (i >= 0) $$('[data-at]', box).forEach(function (x) { if (+x.dataset.at <= i) x.classList.add('on'); });
    };
    var one = function (m) {
      if (reduce) { show(m); m.classList.add('is-read'); return Promise.resolve(); }
      if (m.classList.contains('cx__m--me')) {
        var t = $('.cx__t', m).textContent, c = 0;
        field.classList.add('is-typing');
        var type = function () {
          if (c < t.length) { c++; field.textContent = t.slice(0, c); return wait(wide.matches ? 55 : 34).then(type); }
          return wait(320).then(function () { send.classList.add('is-on'); return wait(240); }).then(function () {
            field.textContent = hint; field.classList.remove('is-typing'); send.classList.remove('is-on'); show(m);
            return wait(700);
          }).then(function () { m.classList.add('is-read'); return wait(350); });
        };
        return type();
      }
      status.textContent = 'печатает'; status.classList.add('is-typing');
      fit(48); typing.classList.add('on');
      return wait(Math.min(1700, 500 + m.textContent.length * 11)).then(function () {
        typing.classList.remove('on'); status.textContent = 'в сети'; status.classList.remove('is-typing'); show(m);
        return wait(wide.matches ? Math.min(2600, 500 + chars(m) * 22) : 1100);
      });
    };
    var queue = Promise.resolve();
    var play = function (list) { list.forEach(function (m) { queue = queue.then(onScreen).then(function () { return one(m); }); }); return queue; };
    $('.cx__day', feed).classList.add('on');
    if (reduce || !('IntersectionObserver' in window)) { msgs.forEach(function (m) { show(m); m.classList.add('is-read'); }); return; }
    var first = wide.matches ? 1 : 2, io;
    msgs.slice(0, first).forEach(show);
    if (wide.matches) {
      var hold = 0, started = false, steps = [];
      for (var k = 0; k <= 20; k++) steps.push(k / 20);
      io = new IntersectionObserver(function (es) {
        var e = es[es.length - 1], part = e.intersectionRect.height / Math.min(e.boundingClientRect.height, innerHeight);
        seen = part >= (started ? 0.4 : 0.75);
        if (!seen) { clearTimeout(hold); hold = 0; return; }
        if (wake) { wake(); wake = null; }
        if (!started && !hold) hold = setTimeout(function () { started = true; play(msgs.slice(first)); }, 600);
      }, { threshold: steps });
    } else {
      io = new IntersectionObserver(function (es) {
        if (!es[es.length - 1].isIntersecting) return;
        io.disconnect(); wait(900).then(function () { play(msgs.slice(first)); });
      }, { threshold: fine ? 0.45 : 0.35 });
    }
    io.observe(ph);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fit(); });
    addEventListener('resize', function () { fit(); });

    /* телефон чуть поворачивается за мышью */
    var stage = ph.closest('[data-tilt]'), dev = stage && $('.pr__dev', stage);
    if (dev && fine) {
      var raf = 0, px = 0.5, py = 0.5;
      stage.addEventListener('pointermove', function (e) {
        var r = stage.getBoundingClientRect(); px = (e.clientX - r.left) / r.width; py = (e.clientY - r.top) / r.height;
        if (!raf) raf = requestAnimationFrame(function () { raf = 0; dev.style.setProperty('--ry', (-16 + (px - 0.5) * 14).toFixed(2) + 'deg'); dev.style.setProperty('--rx', (6 - (py - 0.5) * 8).toFixed(2) + 'deg'); });
      });
      stage.addEventListener('pointerleave', function () { dev.style.removeProperty('--ry'); dev.style.removeProperty('--rx'); });
    }
  });

  /* ---------- секции за экраном ставят свои бесконечные анимации на паузу ---------- */
  if ('IntersectionObserver' in window) {
    var offIO = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('is-off', !e.isIntersecting); }); }, { rootMargin: '100px 0px' });
    $$('main > section').forEach(function (s) { offIO.observe(s); });
  }

  /* ---------- запуск ---------- */
  fit(); watch(document, false); onScroll();
  MV.wake();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fit(); if (MV.line) MV.line.rebuild(); });
  addEventListener('load', function () { vh = innerHeight; onScroll(); if (MV.line) MV.line.rebuild(); });
})();

/* МедВектор: линия-вектор. Одна линия идёт через всю страницу по невидимым меткам [data-vp] в показанных визуалах,
   рисуется по мере прокрутки, впереди идёт стрелка. По готовой части пробегает импульс, только на компьютере:
   на телефоне и планшете линия двигается лишь вместе с пальцем, в покое страница ничего не перерисовывает.
   Метка: data-vp, data-vp-r (как прийти в точку: z, vh, hv, d, l), data-vp-f (доля поворота), data-vp-node (узел). */
(function () {
  'use strict';
  var MV = window.MV, main = document.querySelector('main');
  if (!MV || !main) return;
  var NS = 'http://www.w3.org/2000/svg';
  var el = function (n, a) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); return e; };
  var svg = el('svg', { 'class': 'vecline', 'aria-hidden': 'true', focusable: 'false' });
  main.insertBefore(svg, main.firstChild);
  var COLOR = { light: '#008cd8', fog: '#008cd8', dark: '#2aa8f2', azure: '#ffffff' };
  var BG = { light: '#ffffff', fog: '#f2f4f7', dark: '#000f40', azure: '#008cd8' };
  var total = 0, samples = [], drawn = [], pulses = [], dots = [], bands = [], head = null, cur = 0, target = 0, ready = false, calm = false, R = 30;
  // положение main и высота документа запоминаются при перестройке: кадр читает только scrollY и не заставляет браузер пересчитывать раскладку
  var mainTop = 0, docH = 0;

  // положение метки относительно main без учёта анимаций transform
  var pos = function (e) { var x = 0, y = 0, n = e; while (n && n !== main) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } return n === main ? { x: x + 0.5, y: y + 0.5 } : null; };

  var route = function (pts) {
    var v = [{ x: pts[0].x, y: pts[0].y }], i, a, p, dx, dy, f, s, m;
    for (i = 1; i < pts.length; i++) {
      a = v[v.length - 1]; p = pts[i]; dx = p.x - a.x; dy = p.y - a.y; f = p.f;
      if (p.r === 'l' || (Math.abs(dx) < 1 || Math.abs(dy) < 1)) { v.push({ x: p.x, y: p.y }); continue; }
      if (p.r === 'vh') { v.push({ x: a.x, y: p.y }, { x: p.x, y: p.y }); continue; }
      if (p.r === 'hv') { v.push({ x: p.x, y: a.y }, { x: p.x, y: p.y }); continue; }
      if (p.r === 'd') { // вертикаль, диагональ под 45 градусов, вертикаль
        s = dy > 0 ? 1 : -1;
        if (Math.abs(dy) >= Math.abs(dx)) { m = a.y + (dy - s * Math.abs(dx)) * f; v.push({ x: a.x, y: m }, { x: p.x, y: m + s * Math.abs(dx) }, { x: p.x, y: p.y }); }
        else { s = dx > 0 ? 1 : -1; m = a.x + (dx - s * Math.abs(dy)) * f; v.push({ x: m, y: a.y }, { x: m + s * Math.abs(dy), y: p.y }, { x: p.x, y: p.y }); }
        continue;
      }
      if (p.r === 'zh') { m = a.x + dx * f; v.push({ x: m, y: a.y }, { x: m, y: p.y }, { x: p.x, y: p.y }); continue; }
      m = a.y + dy * f; v.push({ x: a.x, y: m }, { x: p.x, y: m }, { x: p.x, y: p.y }); // z: вниз, вбок, вниз
    }
    // убрать повторы и точки на одной прямой
    var c = [v[0]];
    for (i = 1; i < v.length; i++) {
      var q = v[i], l = c[c.length - 1];
      if (Math.abs(q.x - l.x) < 0.5 && Math.abs(q.y - l.y) < 0.5) continue;
      if (c.length > 1) { var k = c[c.length - 2], cr = (l.x - k.x) * (q.y - l.y) - (l.y - k.y) * (q.x - l.x); if (Math.abs(cr) < 0.5 && ((l.x - k.x) * (q.x - l.x) + (l.y - k.y) * (q.y - l.y)) > 0) { c[c.length - 1] = q; continue; } }
      c.push(q);
    }
    var r1 = function (v) { return Math.round(v * 10) / 10; };
    var d = 'M' + r1(c[0].x) + ' ' + r1(c[0].y), poly = [[r1(c[0].x), r1(c[0].y)]];
    for (i = 1; i < c.length; i++) {
      var B = c[i], A = c[i - 1], C = c[i + 1];
      if (!C) { d += 'L' + r1(B.x) + ' ' + r1(B.y); poly.push([r1(B.x), r1(B.y)]); break; }
      var ab = Math.hypot(B.x - A.x, B.y - A.y), bc = Math.hypot(C.x - B.x, C.y - B.y), r = Math.min(R, ab / 2, bc / 2);
      var p1x = r1(B.x + (A.x - B.x) / ab * r), p1y = r1(B.y + (A.y - B.y) / ab * r), p2x = r1(B.x + (C.x - B.x) / bc * r), p2y = r1(B.y + (C.y - B.y) / bc * r), bx = r1(B.x), by = r1(B.y);
      d += 'L' + p1x + ' ' + p1y + 'Q' + bx + ' ' + by + ' ' + p2x + ' ' + p2y;
      poly.push([p1x, p1y]);
      // скругление: кривая разбита на 10 отрезков
      for (var t = 1; t <= 10; t++) { var u = t / 10, w = 1 - u; poly.push([w * w * p1x + 2 * w * u * bx + u * u * p2x, w * w * p1y + 2 * w * u * by + u * u * p2y]); }
    }
    return { d: d, poly: poly };
  };

  // таблица длин по ломаной: точка на заданной длине без обращений к SVG
  var PX = [], PY = [], PL = [];
  var table = function (poly) {
    PX = []; PY = []; PL = []; var L = 0;
    for (var i = 0; i < poly.length; i++) {
      if (i) L += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
      PX.push(poly[i][0]); PY.push(poly[i][1]); PL.push(L);
    }
    return L;
  };
  var pointAt = function (l) {
    var n = PL.length - 1; if (n < 1) return { x: PX[0] || 0, y: PY[0] || 0 };
    if (l <= 0) return { x: PX[0], y: PY[0] }; if (l >= PL[n]) return { x: PX[n], y: PY[n] };
    var lo = 0, hi = n;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (PL[mid] <= l) lo = mid; else hi = mid; }
    var k = (l - PL[lo]) / ((PL[hi] - PL[lo]) || 1);
    return { x: PX[lo] + (PX[hi] - PX[lo]) * k, y: PY[lo] + (PY[hi] - PY[lo]) * k };
  };

  var rebuild = function () {
    var marks = Array.prototype.slice.call(main.querySelectorAll('[data-vp]')).filter(function (m) { return !m.closest('[hidden]') && m.offsetParent !== null; });
    var pts = [];
    marks.forEach(function (m) {
      var p = pos(m); if (!p) return;
      pts.push({ x: p.x, y: p.y, r: m.dataset.vpR || 'z', f: m.dataset.vpF == null ? 0.5 : +m.dataset.vpF, node: m.hasAttribute('data-vp-node'), el: m });
    });
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    drawn = []; pulses = []; dots = []; bands = []; ready = false;
    if (pts.length < 2) return;
    R = innerWidth < 720 ? 18 : 30; calm = MV.reduce || innerWidth < 1021;
    var rr = route(pts), d = rr.d, W = main.offsetWidth, defs = el('defs', {});
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + main.offsetHeight);
    svg.setAttribute('width', W); svg.setAttribute('height', main.offsetHeight);
    svg.appendChild(defs);
    total = table(rr.poly);
    // выборка длины: для каждой длины наибольшая достигнутая высота
    samples = []; var step = 10, my = -1e9, L, pt;
    for (L = 0; L <= total; L += step) { pt = pointAt(L); if (pt.y > my) my = pt.y; samples.push(my); }
    var TL = total.toFixed(1);
    Array.prototype.forEach.call(main.querySelectorAll(':scope > section'), function (sec, i) {
      var kind = sec.dataset.line || 'light', col = COLOR[kind] || COLOR.light, top = sec.offsetTop, h = sec.offsetHeight, id = 'vlc' + i;
      var cp = el('clipPath', { id: id }); cp.appendChild(el('rect', { x: -40, y: top, width: W + 80, height: h })); defs.appendChild(cp);
      var g = el('g', { 'clip-path': 'url(#' + id + ')', stroke: col });
      g.appendChild(el('path', { d: d, 'class': 'vl-ghost' }));
      // pathLength: длина в штрихах равна длине по таблице, расчёт и рисунок совпадают
      var p = el('path', { d: d, 'class': 'vl-main', pathLength: TL }); g.appendChild(p); drawn.push(p);
      p.__da = '';
      if (!calm) { var pu = el('path', { d: d, 'class': 'vl-pulse', pathLength: TL, stroke: kind === 'dark' ? '#ffffff' : '#000f40' }); pu.__da = ''; g.appendChild(pu); pulses.push(pu); }
      svg.appendChild(g); bands.push({ top: top, bottom: top + h, col: col, bg: BG[kind] || BG.light });
    });
    var band = function (y) { for (var i = 0; i < bands.length; i++) if (y >= bands[i].top && y < bands[i].bottom) return bands[i]; return bands[0] || { col: COLOR.light, bg: BG.light }; };
    // узлы: найти длину пути, ближайшую к метке
    pts.forEach(function (p) {
      if (!p.node) return;
      var best = 0, bd = 1e9, l, q;
      for (l = 0; l <= total; l += 4) { q = pointAt(l); var dd = (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y); if (dd < bd) { bd = dd; best = l; } }
      var b = band(p.y), c = el('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: 5.5, 'class': 'vl-dot', stroke: b.col }); c.style.color = b.col; c.style.fill = b.bg;
      svg.appendChild(c); dots.push({ el: c, len: best, bg: b.bg, col: b.col, on: null });
    });
    head = el('path', { d: innerWidth < 720 ? 'M-7.5 -5.5L0 0L-7.5 5.5' : 'M-10 -7.5L0 0L-10 7.5', 'class': 'vl-head' }); head.__band = band; svg.appendChild(head);
    mainTop = main.getBoundingClientRect().top + scrollY; docH = document.documentElement.scrollHeight;
    cur = Math.min(cur, total); ready = true; frame(performance.now(), true);
  };

  var lenAt = function (y) { // длина пути, до которой линия не опускается ниже y
    var lo = 0, hi = samples.length - 1;
    if (!samples.length || samples[0] > y) return 0;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (samples[mid] <= y) lo = mid; else hi = mid - 1; }
    return Math.min(total, lo * 10 + 10);
  };
  var last = 0, moving = false, clampDt = function (d) { return d > 0 ? d : 0; };
  var frame = function (now, force) {
    if (!ready) return false;
    var top = mainTop - scrollY, y = innerHeight * 0.64 - top;
    target = lenAt(y);
    if (scrollY + innerHeight >= docH - 6) target = total;
    // шаг считаем по времени, а не по кадрам: на экране 120 Гц линия не бежит вдвое быстрее, а на слабом компьютере не отстаёт от прокрутки
    var dt = moving ? clampDt(now - last) : 16.7; last = now;
    if (MV.reduce) cur = target; else cur += (target - cur) * (1 - Math.pow(0.93, dt / 16.7));
    if (Math.abs(target - cur) < 0.4) cur = target;
    var da = cur.toFixed(1) + ' ' + (total + 20).toFixed(0), i, vt = -top - 200, vb = -top + innerHeight + 200, on;
    // импульс бежит по нарисованной части к стрелке
    // импульс пишется в стили, только пока он на экране: остальное время кадр ничего не перерисовывает
    var pp = calm ? -1 : (now * 0.17) % (cur + 900), inView = function (l) { return l > 60 && l < cur && Math.abs(pointAt(l - 30).y - (vt + vb) / 2) < (vb - vt) / 2 - 140; }, pv = inView(pp);
    var pd = pv ? '0 ' + (pp - 60).toFixed(1) + ' 60 ' + (total + 20).toFixed(0) : '0 ' + (total + 20).toFixed(0);
    for (i = 0; i < drawn.length; i++) {
      on = bands[i].bottom > vt && bands[i].top < vb;
      // полосы за экраном не перерисовываем: их догонит первый кадр, когда они появятся
      if (!on && !force) continue;
      if (drawn[i].__da !== da) { drawn[i].__da = da; drawn[i].style.strokeDasharray = da; }
      if (calm) continue;
      var pdi = on ? pd : '0 ' + (total + 20).toFixed(0);
      if (pulses[i].__da !== pdi) { pulses[i].__da = pdi; pulses[i].style.strokeDasharray = pdi; }
    }
    // линия дошла до последнего узла: стрелку поверх точки не рисуем
    if (cur > 14 && !(cur >= total - 1 && dots.length && dots[dots.length - 1].len > total - 16)) {
      var a = pointAt(cur), b = pointAt(cur - 4), ang = Math.atan2(a.y - b.y, a.x - b.x) * 180 / Math.PI;
      var tf = 'translate(' + a.x.toFixed(1) + ' ' + a.y.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')', hc = head.__band(a.y).col;
      if (head.__tf !== tf) { head.__tf = tf; head.setAttribute('transform', tf); }
      if (head.__c !== hc) { head.__c = hc; head.setAttribute('stroke', hc); }
      if (head.__o !== 1) { head.__o = 1; head.style.opacity = 1; }
    } else if (head.__o !== 0) { head.__o = 0; head.style.opacity = 0; }
    for (i = 0; i < dots.length; i++) { on = cur >= dots[i].len; if (dots[i].on !== on) { dots[i].on = on; dots[i].el.style.fill = on ? dots[i].col : dots[i].bg; } }
    // импульс за 0,4 секунды проходит около 140 px: проверяем и это место, чтобы проснуться до его появления
    return moving = cur !== target || pv || (!calm && inView(pp + 140));
  };
  var rt = 0;
  MV.line = { rebuild: function () { cancelAnimationFrame(rt); rt = requestAnimationFrame(function () { rebuild(); if (MV.wake) MV.wake(); }); }, state: function () { return { cur: cur, total: total }; } };
  MV.frames.push(frame);
  MV.line.rebuild();
  // высота содержимого поменялась (раскрыли вопрос, догрузилась картинка): метки сдвинулись, линию перестраиваем
  // пока вопрос плавно раскрывается, высота меняется каждый кадр: перестраиваем один раз, когда она остановилась
  if ('ResizeObserver' in window) { var mh = 0, mt = 0; new ResizeObserver(function () { var h = main.offsetHeight; if (h === mh) return; mh = h; clearTimeout(mt); mt = setTimeout(MV.line.rebuild, 90); }).observe(main); }
})();

/* ===== Секции: указатель кейсов, колесо вопросов ===== */
(function () {
  'use strict';
  var MV = window.MV; if (!MV) return;
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* вкладки, которые переключаются наведением (указатель кейсов) */
  if (MV.fine) {
    $$('[data-hover-tabs] [data-tab]').forEach(function (t) {
      t.addEventListener('pointerenter', function () { if (!t.classList.contains('is-on')) t.click(); });
    });
  }

  /* стрелки на клавиатуре переключают вкладки */
  document.addEventListener('keydown', function (e) {
    var k = e.key, d = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 0;
    var tab = d && e.target.closest && e.target.closest('[role="tablist"] [data-tab]'); if (!tab) return;
    var tabs = $$('[data-tab]', tab.closest('[role="tablist"]')), next = tabs[(tabs.indexOf(tab) + d + tabs.length) % tabs.length];
    e.preventDefault(); next.click(); next.focus({ preventScroll: true });
  });

  /* планета регионов: её скрипт и картинка суши подгружаются, только когда блок близко к экрану */
  var globe = document.querySelector('[data-globe]');
  if (globe) {
    var gsrc = (document.currentScript || document.querySelector('script[src*="home.js"]') || {}).src || '';
    var loadGlobe = function () { var sc = document.createElement('script'); sc.src = gsrc.replace(/home\.js.*$/, 'home-globe.js'); sc.async = true; sc.onerror = function () { globe.classList.add('is-flat'); }; document.head.appendChild(sc); };
    if (!gsrc) globe.classList.add('is-flat');
    else if (!('IntersectionObserver' in window)) loadGlobe();
    else { var gio = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { gio.disconnect(); loadGlobe(); } }, { rootMargin: '60% 0px' }); gio.observe(globe); }
  }

})();

/* ===== Подача секций: начало ===== */
/* Подача секций: кейсы «Счётчик», услуги «Стопка», сайты «Наклон», письмо «Чтение», вопросы «Прокрутка», заявка «Контур». Разметка секций прежняя, здесь только появление и движение. */
(function () {
  'use strict';
  var MV = window.MV; if (!MV) return;
  var one = function (s, r) { return (r || document).querySelector(s); };
  var qa = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = MV.reduce, clamp = MV.clamp;
  var wide = function () { return innerWidth >= 1101; };
  var el = function (tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; n.setAttribute('aria-hidden', 'true'); return n; };
  var scrollFns = [], tick = false;
  var runScroll = function () { tick = false; for (var i = 0; i < scrollFns.length; i++) scrollFns[i](); };
  var reqScroll = function () { if (!tick) { tick = true; requestAnimationFrame(runScroll); } };
  addEventListener('scroll', reqScroll, { passive: true });
  addEventListener('resize', reqScroll);
  var onScroll = function (fn) { scrollFns.push(fn); fn(); };
  var later = function (fn) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(fn, 40); }); }); };
  // один раз, когда блок показался на экране
  var seen = function (node, cb, th) {
    var io;
    if (reduce || !('IntersectionObserver' in window)) { cb(); return; }
    later(function () {
      io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); cb(); } }); }, { threshold: th || .3 });
      io.observe(node);
    });
  };
  var jumpTo = function (y) { if (MV.lenis) MV.lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y); };
  // секция стоит на месте, пока прокрутка проходит её шаги; метки линии выносим из приклеенного блока
  var pin = function (sec, steps, cb) {
    var body = one('.sec__body', sec), wrap = one('.wrap', sec), vps = qa('[data-vp]', wrap).filter(function (v) { return v.parentNode === wrap; }), cur = -1;
    if (vps[0]) { vps[0].classList.add('vp--out'); body.insertBefore(vps[0], wrap); }
    if (vps[1]) { vps[1].classList.add('vp--out'); body.appendChild(vps[1]); }
    onScroll(function () {
      if (!wide()) return;
      var r = body.getBoundingClientRect(), p = clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1);
      sec.style.setProperty('--pp', p.toFixed(3));
      var i = Math.min(steps - 1, Math.floor(p * steps));
      if (i !== cur) { cur = i; cb(i); }
    });
    return {
      go: function (i) { var r = body.getBoundingClientRect(); jumpTo(scrollY + r.top + (i + .5) / steps * (r.height - innerHeight)); }
    };
  };
  // число набегает с нуля, вид записи сохраняется: «2 400 ₽», «в 2,7 раза»
  var roll = function (node, dur) {
    var src = node.dataset.s3 || (node.dataset.s3 = node.textContent), m = src.match(/\d[\d\u00a0 ]*(?:,\d+)?/);
    cancelAnimationFrame(node.__raf);
    if (!m || reduce) { node.textContent = src; return; }
    var raw = m[0].replace(/[\u00a0 ]+$/, ''), dec = (raw.split(',')[1] || '').length, to = parseFloat(raw.replace(/[\u00a0 ]/g, '').replace(',', '.'));
    var sep = raw.indexOf('\u00a0') >= 0 ? '\u00a0' : ' ', pre = src.slice(0, m.index), post = src.slice(m.index + raw.length), t0 = performance.now();
    var fmt = function (v) { var s = v.toFixed(dec).split('.'); s[0] = s[0].replace(/\B(?=(\d{3})+$)/g, sep); return s.join(','); };
    var step = function (now) { var k = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - k, 4); node.textContent = pre + fmt(to * e) + post; if (k < 1) node.__raf = requestAnimationFrame(step); };
    step(t0);
  };
  // письмо режем на слова, чтобы показывать их по одному; слово с дефисом держим целиком
  var words = function (sec) {
    var ps = qa('.t5__sheet > p', sec);
    ps.forEach(function (p) { p.innerHTML = p.textContent.trim().split(/[ \n\t]+/).map(function (w) { return '<span class="t5__w' + (w.indexOf('-') > 0 ? ' nw' : '') + '">' + w + '</span>'; }).join(' '); });
    return qa('.t5__w', sec);
  };
  var selected = function (tabs) { for (var i = 0; i < tabs.length; i++) if (tabs[i].getAttribute('aria-selected') === 'true') return i; return 0; };

  /* кейсы: «Счётчик» */
  function cases1(sec) {
    var list = one('.c3__list', sec), grid = one('.c3__grid', sec), mark = el('i', 'c3__mark');
    list.insertBefore(mark, list.firstChild);
    var place = function () { var r = one('.c3__row.is-on', list); if (!r) return; list.style.setProperty('--my', r.offsetTop + 'px'); list.style.setProperty('--mh', r.offsetHeight + 'px'); };
    var count = function () { var p = one('.c3__pane:not([hidden])', sec); if (p) qa('.c3__big, .cnums .num, .ba__r b', p).forEach(function (n, i) { roll(n, 900 + i * 130); }); };
    // карточка выезжает только при смене города, не при открытии страницы
    var onClick = function () { sec.classList.add('v-sw'); setTimeout(function () { place(); count(); }, 0); };
    grid.addEventListener('click', onClick); addEventListener('resize', place); place();
    // высота строк меняется и без клика: догрузился шрифт, выбранная строка сдвинулась и перенеслась, кейс раскрылся под городом
    if ('ResizeObserver' in window) { var ro = new ResizeObserver(place); ro.observe(list); qa('.c3__row', list).forEach(function (r) { ro.observe(r); }); }
    seen(one('.c3__view', sec), count, .4);
  }

  /* услуги: «Стопка» */
  function services3(sec) {
    // строка «Можно по отдельности» на телефоне: при переходе клавишей Tab плитка встаёт на экран целиком
    var row = sec.querySelector('.solo__row');
    if (row) row.addEventListener('focusin', function (e) {
      var li = e.target.closest('li'); if (!li || row.scrollWidth <= row.clientWidth + 1 || !e.target.matches(':focus-visible')) return;
      requestAnimationFrame(function () { row.scrollTo({ left: li.offsetLeft - row.firstElementChild.offsetLeft, behavior: 'auto' }); });
    });
    var ps = qa('.s1__p', sec);
    onScroll(function () {
      if (!wide()) return;
      var a = ps[0].getBoundingClientRect(), b = ps[1].getBoundingClientRect(), q = clamp((a.bottom - b.top) / Math.max(1, a.height), 0, 1).toFixed(3);
      if (ps[0].__q !== q) { ps[0].__q = q; ps[0].style.setProperty('--q', q); }
    });
  }

  /* сайты: лента выезжает при появлении и едет, только пока секция рядом с экраном */
  function sites1(sec) {
    var show = one('.w5__show', sec);
    seen(show, function () { sec.classList.add('v-go'); }, wide() ? .2 : .05);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { sec.classList.toggle('is-near', e[e.length - 1].isIntersecting); }, { rootMargin: '10% 0px' }).observe(show);
    else sec.classList.add('is-near');
  }

  /* письмо: «Чтение» */
  function team3(sec) {
    var sheet = one('.t5__sheet', sec), w = words(sec), shown = 0;
    onScroll(function () {
      // пока лист ниже экрана, текст обычный; бледнеет он только когда лист входит в экран, и проявляется по ходу чтения
      var r = sheet.getBoundingClientRect(), vh = innerHeight, p = reduce || r.top > vh + 40 ? 1 : clamp((vh * .82 - r.top) / (vh * .62), 0, 1), n = Math.round(p * w.length);
      for (; shown < n; shown++) w[shown].classList.add('on');
      for (; shown > n; shown--) w[shown - 1].classList.remove('on');
      sheet.classList.toggle('is-signed', p > .97);
    });
  }

  /* вопросы: «Прокрутка». Список раскрывается сам; здесь стрелка круга идёт к открытому вопросу, на широком экране открыт один,
     а прокрутка открывает их по очереди */
  function faq1(sec) {
    var dial = one('.dial', sec); if (!dial) return;
    var list = one('.qa', sec), items = qa('.qa__item', list), cur = 0, ang = null, len = 0, raf = 0, till = 0, was = 0;
    var two = matchMedia('(min-width: 1021px)'), still = matchMedia('(min-width: 1101px) and (min-height: 700px) and (prefers-reduced-motion: no-preference)');
    // стрелка догоняет строку: пока ответ раскрывается, строки двигаются. Счёт по времени, а не по кадрам, поэтому на слабом устройстве она приходит так же быстро
    var aim = function (now) {
      raf = 0;
      if (!two.matches) return;
      var d = dial.getBoundingClientRect(), s = items[cur].firstElementChild.getBoundingClientRect();
      var x = s.left - 16 - (d.left + d.width / 2), y = s.top + s.height / 2 - (d.top + d.height / 2);
      var a = Math.atan2(y, x) * 180 / Math.PI, l = Math.sqrt(x * x + y * y), k = ang === null || reduce ? 1 : 1 - Math.exp(-Math.max(0, now - was) / 95);
      was = now;
      ang = k === 1 ? a : ang + (a - ang) * k; len = k === 1 ? l : len + (l - len) * k;
      dial.style.setProperty('--na', ang.toFixed(2) + 'deg'); dial.style.setProperty('--nl', len.toFixed(1) + 'px');
      if (now < till || Math.abs(a - ang) > .05 || Math.abs(l - len) > .3) raf = requestAnimationFrame(aim);
    };
    var turn = function () { till = performance.now() + 700; if (!raf) was = performance.now(), raf = requestAnimationFrame(aim); };
    var show = function (i) { cur = i; items.forEach(function (d, k) { if (d.open !== (k === i)) d.open = k === i; }); turn(); };
    var p = pin(sec, items.length, function (i) { if (still.matches) show(i); });
    list.addEventListener('click', function (e) {
      var s = e.target.closest('summary'), i = s ? items.indexOf(s.parentNode) : -1;
      if (i < 0 || !two.matches || items[i].open) return;
      e.preventDefault(); show(i);
      if (still.matches) p.go(i);
    });
    // пока ответ раскрывается, строки едут. На слабом компьютере это дольше отведённого стрелке времени, поэтому она следит за высотой самих строк
    var rows = new ResizeObserver(turn); items.forEach(function (d) { rows.observe(d); });
    addEventListener('resize', turn);
    turn();
  }

  /* заявка: «Контур» и образец разбора: правки на листе появляются, когда лист виден целиком */
  function start3(sec) {
    var h = one('.f2__big', sec), rz = one('.rz', sec), last = '';
    h.firstElementChild.setAttribute('data-t', h.textContent.trim());
    onScroll(function () {
      var r = h.getBoundingClientRect(), vh = innerHeight, max = document.documentElement.scrollHeight - vh;
      var end = Math.max(r.top + scrollY - max + vh * .12, vh * .42), f = reduce ? 1 : clamp((vh * .96 - r.top) / Math.max(1, vh * .96 - end), 0, 1), v = (f * 100).toFixed(1);
      if (v !== last) { last = v; h.style.setProperty('--f', v); }
      if (f >= 1) sec.classList.add('v-full'); else if (f < .6) sec.classList.remove('v-full');
      if (rz && (reduce || rz.getBoundingClientRect().top < vh * .62 || scrollY >= max - 6)) { rz.classList.add('is-ready'); rz = null; }
    });
  }

  [['cases', cases1], ['services', services3], ['sites', sites1], ['team', team3], ['faq', faq1], ['start', start3]].forEach(function (a) { var s = document.getElementById(a[0]); if (s) a[1](s); });
})();
/* ===== Подача секций: конец ===== */

/* ===== Телефон: начало ===== */
/* Поведение, нужное только телефону и планшету. Компьютер этот блок не меняет. */
(function () {
  'use strict';
  var MV = window.MV; if (!MV) return;
  var one = function (s, r) { return (r || document).querySelector(s); };
  var stacked = matchMedia('(max-width: 1100px)');

  /* кейсы: на узком экране карточка раскрывается прямо под выбранным городом, поэтому длинный список не уводит цифры вниз.
     Нажатая строка остаётся на месте, хотя прежний кейс над ней закрылся; если карточка не влезла, страница плавно подкручивается */
  var cases = document.getElementById('cases'), view = cases && one('.c3__view', cases);
  if (view) {
    var grid = one('.c3__grid', cases), was = 0;
    var list = one('.c3__list', cases);
    // программам чтения с экрана: на компьютере это вкладки, на телефоне кейс раскрывается внутри списка, там это кнопки «развёрнуто» и «свёрнуто»
    var roles = function () {
      var narrow = stacked.matches;
      list.setAttribute('role', narrow ? 'group' : 'tablist');
      list.querySelectorAll('[data-tab]').forEach(function (r) {
        var on = r.classList.contains('is-on');
        if (narrow) { r.removeAttribute('role'); r.removeAttribute('aria-selected'); r.setAttribute('aria-expanded', on); }
        else { r.removeAttribute('aria-expanded'); r.setAttribute('role', 'tab'); r.setAttribute('aria-selected', on); }
      });
    };
    var dock = function () {
      roles();
      var row = one('.c3__row.is-on', cases), to = stacked.matches && row;
      if (to ? row.nextElementSibling === view : view.parentNode === grid) return;
      if (to) row.after(view); else grid.appendChild(view);
      if (MV.line) MV.line.rebuild();
    };
    // на компьютере у нижних строк список кончается и конец секции уводит липкую карточку вверх:
    // добавляем под списком ровно столько места, чтобы карточка осталась под шапкой целиком
    var fit = function () {
      var old = parseFloat(list.style.paddingBottom) || 0, need = 0;
      if (!stacked.matches) {
        var end = list.getBoundingClientRect().bottom - old;
        if (end > 0) need = Math.max(0, Math.ceil((parseFloat(getComputedStyle(view).top) || 0) + view.offsetHeight - end));
      }
      if (Math.abs(need - old) < 2) return;
      list.style.paddingBottom = need ? need + 'px' : '';
      if (MV.line) MV.line.rebuild();
    };
    list.addEventListener('pointermove', fit); addEventListener('resize', fit);
    dock(); stacked.addEventListener('change', function () { dock(); fit(); });
    document.addEventListener('click', function (e) { var r = e.target.closest('#cases .c3__row'); if (r) was = r.getBoundingClientRect().top; }, true);
    // общий обработчик вкладок стоит на document раньше этого: кейс к этому моменту уже переключён
    document.addEventListener('click', function (e) {
      var row = e.target.closest('#cases .c3__row'); if (!row) return;
      dock(); fit(); if (!stacked.matches) return;
      scrollBy({ top: row.getBoundingClientRect().top - was, behavior: 'instant' });
      var v = view.getBoundingClientRect(), by = Math.min(v.bottom - innerHeight + 16, row.getBoundingClientRect().top - 56);
      if (by > 4) scrollBy({ top: by, behavior: MV.reduce ? 'auto' : 'smooth' });
    });
  }

  /* услуги «Стопка» на узком экране: высота нижней панели для её остановки у края экрана (--ph)
     и доля, на которую её закрыла верхняя (--q). Считается, только пока секция на экране */
  var svc = document.getElementById('services'), ps = svc ? svc.querySelectorAll('.s1__p') : [];
  if (ps.length > 1 && 'IntersectionObserver' in window) {
    var pa = ps[0], pb = ps[1], near = false, q = '';
    // высота нужна и на компьютере: на низком экране панель встаёт нижним краем к краю экрана
    var size = function () { pa.style.setProperty('--ph', pa.offsetHeight + 'px'); pb.style.setProperty('--ph', pb.offsetHeight + 'px'); };
    size(); addEventListener('resize', size);
    if ('ResizeObserver' in window) { var ro = new ResizeObserver(size); ro.observe(pa); ro.observe(pb); }
    new IntersectionObserver(function (es) { near = es[es.length - 1].isIntersecting; if (near && MV.wake) MV.wake(); }, { rootMargin: '200px 0px' }).observe(svc);
    MV.frames.push(function () {
      if (!near || !stacked.matches) return false;
      var a = pa.getBoundingClientRect(), b = pb.getBoundingClientRect(), v = Math.max(1, Math.min(a.height, innerHeight - 80));
      var nq = Math.min(1, Math.max(0, (a.bottom - b.top) / v)).toFixed(3);
      if (nq !== q) { q = nq; pa.style.setProperty('--q', q); }
      return false;
    });
  }
})();
/* ===== Телефон: конец ===== */
