/* МедВектор, внутренние страницы. Поведение как на главной (assets/js/home.js): плавная прокрутка, шапка, меню,
   появление блоков, отклик кнопок, переход между страницами. Плюс то, что есть только здесь: вкладки, шаги и переключатели
   в секциях, форма заявки с выбором услуги, нижняя полоса с кнопкой на телефоне и панель выбора вариантов в сборке выбора.
   Плавная прокрутка: assets/js/vendor/lenis.min.js (подключается раньше).
   Файл assets/js/pages.js собирается при сборке из src/js: основа, поведение использованных вариантов секций (src/js/looks) и запуск. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var root = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var MV = window.MV = { reduce: reduce, fine: fine, clamp: clamp, on: {} };
  // если скрипт пришёл поздно, страница уже показана как без скриптов (см. таймер в <head>): возвращаем обычный режим
  root.classList.remove('no-js'); root.classList.add('js');
  var vh = innerHeight;

  /* ---------- плавная прокрутка (только мышь, как на главной) ---------- */
  var lenis = null;
  if (fine && !reduce && window.Lenis) {
    try { lenis = new Lenis({ autoRaf: true, lerp: 0.11, anchors: { offset: -16 }, stopInertiaOnNavigate: true }); MV.lenis = lenis; } catch (e) { lenis = null; }
  }

  /* ---------- шапка: прячется при прокрутке вниз, над тёмным первым экраном прозрачная ---------- */
  var hdr = $('.hdr'), mcta = $('.mcta'), lastY = scrollY, turnY = scrollY, dir = 0, menuOpen = false, keepHeader = 0;
  document.addEventListener('click', function (e) { if (e.target.closest('a[href*="#"]')) keepHeader = performance.now() + 1200; });
  var overHero = function () {
    var first = $('main > section, main > .vset');
    if (first && first.classList.contains('vset')) first = $('.vset__v:not([hidden]) > section', first);
    if (hdr) hdr.classList.toggle('hdr--over', !!(first && first.hasAttribute('data-over')));
  };
  overHero();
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
    // нижняя полоса с кнопкой: вниз читают без неё, вверх она приходит вместе с шапкой; у формы не нужна
    if (mcta) {
      if (down || y < vh * 0.7) mcta.classList.remove('is-on');
      else if (up) { var st = $('#start'); mcta.classList.toggle('is-on', !(st && st.getBoundingClientRect().top < vh * 0.9)); }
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
    if (fine) { drop.addEventListener('pointerenter', function () { set(true); }); drop.addEventListener('pointerleave', function () { timer = setTimeout(function () { set(false); }, 220); }); }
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
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      var row = e.target.parentElement, side = row && /auto|scroll/.test(getComputedStyle(row).overflowX), past = e.boundingClientRect.bottom < 0;
      // карточки в ленте, которая листается вбок (телефон): появляются всей лентой, иначе те, что за краем экрана, так и остались бы скрытыми
      (side ? $$(':scope > [data-rv]', row) : [e.target]).forEach(function (el) { show(el, past); io.unobserve(el); });
    });
  }, { rootMargin: '200000px 0px 10% 0px' }) : null;
  /* живой образец с data-play (полосы, шкала, отметки) начинается позже блока: когда его уже видно, а не у самого края экрана */
  var playIO = io && new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-play'); playIO.unobserve(e.target); } });
  }, { rootMargin: '200000px 0px -18% 0px' });
  var watch = function (scope, replay) {
    $$('[data-rv]', scope).forEach(function (el) {
      // первый экран стоит на месте сразу, без проявления (правило в стилях)
      if (reduce || !io || el.closest('#intro, [data-sec="hero"]')) { el.classList.add('is-in'); return; }
      if (replay) el.classList.remove('is-in');
      if (!el.classList.contains('is-in')) io.observe(el);
    });
    $$('[data-play]', scope).forEach(function (el) {
      if (reduce || !io) { el.classList.add('is-play'); return; }
      if (replay) el.classList.remove('is-play');
      if (!el.classList.contains('is-play')) playIO.observe(el);
    });
  };
  // печать: образцы, до которых не долистали, выходят на бумагу готовыми, а не пустыми
  addEventListener('beforeprint', function () { $$('[data-play]').forEach(function (el) { el.classList.add('is-play'); }); });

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

  /* ---------- прокрутка: прогресс секций (--p от 0 до 1) ---------- */
  var progs = [];
  var findProgs = function () { progs = $$('[data-prog]').filter(function (el) { return !el.closest('[hidden]'); }); };
  var onScroll = function () {
    onHeader();
    for (var i = 0; i < progs.length; i++) {
      var el = progs[i], r = el.getBoundingClientRect(), p;
      if (r.bottom < -vh || r.top > vh * 2) continue;
      if (el.dataset.prog === 'pin') p = clamp(-r.top / Math.max(1, r.height - vh), 0, 1);
      else p = clamp((vh - r.top) / (vh + r.height), 0, 1);
      // пишем, только если значение изменилось: каждая запись пересчитывает стили блока
      var v = p.toFixed(3), hook = MV.on[el.dataset.progHook];
      if (el.__p !== v) { el.__p = v; if (hook) hook(el, p); else el.style.setProperty('--p', v); }
    }
  };
  // линия ведёт по шагам: заполняется до строки чтения (62% высоты экрана), пройденные шаги отмечаются
  MV.on.line = function (list) {
    if (reduce) return;
    var at = vh * .62, r = list.getBoundingClientRect(), its = list.children, on = [], i;
    for (i = 0; i < its.length; i++) on.push(its[i].getBoundingClientRect().top + 10 < at);
    list.style.setProperty('--q', clamp((at - r.top) / Math.max(1, r.height), 0, 1).toFixed(3));
    for (i = 0; i < its.length; i++) its[i].classList.toggle('is-on', on[i]);
  };
  var ticking = false;
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; onScroll(); }); } }, { passive: true });
  var rt;
  addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { vh = innerHeight; onScroll(); }, 140); });

  /* ---------- вкладки: кнопки role="tab" управляют панелями по aria-controls, стрелки переключают ---------- */
  var tabs = function (scope) {
    $$('[data-tabs]', scope).forEach(function (box) {
      if (box.__tabs) return; box.__tabs = 1;
      var btns = $$('[role="tab"]', box), panels = btns.map(function (b) { return document.getElementById(b.getAttribute('aria-controls')) || $('#' + b.getAttribute('aria-controls'), box); });
      var show = function (i, focus) {
        btns.forEach(function (b, k) {
          var on = k === i;
          b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; b.classList.toggle('is-on', on);
          if (panels[k]) { panels[k].hidden = !on; if (on) watch(panels[k], true); }
        });
        box.style.setProperty('--tab', i);
        if (focus) btns[i].focus();
      };
      btns.forEach(function (b, i) {
        // панель выезжает только при переключении: при загрузке первая вкладка стоит на месте
        b.addEventListener('click', function () { box.classList.add('is-used'); show(i); });
        b.addEventListener('keydown', function (e) {
          var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (step) { e.preventDefault(); box.classList.add('is-used'); show((i + step + btns.length) % btns.length, true); }
        });
      });
      var byHash = function () { var i = panels.findIndex(function (p) { return p && '#' + p.id === location.hash; }); if (i >= 0) show(i); return i >= 0; };
      addEventListener('hashchange', byHash);
      if (!byHash()) show(0);
    });
  };

  /* ---------- форма заявки: выбор услуги, проверка полей, макет отправки ---------- */
  var forms = function (scope) {
    $$('form[data-form]', scope).forEach(function (form) {
      if (form.__f) return; form.__f = 1;
      var dir = $('.fm__dir', form);
      var sync = function () { var v = (form.querySelector('input[name="service"]:checked') || {}).value; if (dir) dir.hidden = v !== 'direct' && !dir.hasAttribute('data-any'); };
      $$('input[name="service"]', form).forEach(function (r) { r.addEventListener('change', sync); });
      sync();
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var ok = true;
        $$('input[required]', form).forEach(function (inp) {
          var bad = inp.type === 'checkbox' ? !inp.checked : !inp.value.trim();
          inp.classList.toggle('is-bad', bad); inp.setAttribute('aria-invalid', bad);
          if (bad && ok) { ok = false; inp.focus(); }
        });
        if (ok) { var m = $('.fm__ok', form); if (m) { m.hidden = false; m.focus(); } }
      });
      $$('input', form).forEach(function (inp) { inp.addEventListener('input', function () { inp.classList.remove('is-bad'); inp.removeAttribute('aria-invalid'); }); });
    });
  };
  // кнопки «Запустить тест» и «Обсудить сайт» заранее выбирают услугу в форме
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-pick]');
    if (!a) return;
    // на странице своей услуги (отзывы, 2ГИС и другие) кнопка оставляет выбранной её, а не общий ответ
    var own = $$('#start input[data-own="' + a.dataset.pick + '"]');
    (own.length ? own : $$('#start input[name="service"][value="' + a.dataset.pick + '"]')).forEach(function (r) { r.checked = true; r.dispatchEvent(new Event('change')); });
    if (a.dataset.dir) $$('#start select[name="direction"]').forEach(function (d) { d.value = a.dataset.dir; });
  });

  /* ---------- поведение отдельных вариантов секций: каждый вариант регистрирует MV.looks[имя](секция) ---------- */
  MV.looks = MV.looks || {};
  var mountLooks = function (scope) {
    $$('[data-look]', scope).forEach(function (el) { var f = MV.looks[el.dataset.look]; if (f && !el.__look) { el.__look = 1; f(el, MV); } });
  };
  var mount = function (scope) { watch(scope); tabs(scope); forms(scope); mountLooks(scope); findProgs(); onScroll(); };
  MV.mount = mount;

  /* ---------- секция за экраном: бесконечные анимации стоят ---------- */
  if ('IntersectionObserver' in window) {
    var offIO = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('is-off', !e.isIntersecting); }); }, { rootMargin: '200px 0px' });
    $$('main section').forEach(function (s) { offIO.observe(s); });
  }

  /* ---------- содержание статьи: подсвечен раздел, который сейчас читают; длинное на телефоне раскрывает кнопка ---------- */
  var tocSpy = function () {
    var links = $$('.art-p__toc a[href^="#"]'), more = $('[data-toc-more]');
    if (more) more.addEventListener('click', function () { $('[data-toc]').classList.add('is-all'); links[5].focus({ preventScroll: true }); });
    if (!links.length || !('IntersectionObserver' in window)) return;
    var byId = {};
    links.forEach(function (a) { byId[decodeURIComponent(a.hash.slice(1))] = a; });
    var hs = Object.keys(byId).map(function (id) { return document.getElementById(id); }).filter(Boolean);
    if (!hs.length) return;
    var io = new IntersectionObserver(function () {
      // текущий раздел: последний заголовок, который уже поднялся выше середины экрана
      var cur = hs[0];
      hs.forEach(function (h) { if (h.getBoundingClientRect().top < innerHeight * .5) cur = h; });
      links.forEach(function (a) { a.classList.toggle('is-here', a === byId[cur.id]); });
    // запас сверху большой: заголовок считается пройденным, пока он выше середины экрана,
    // поэтому отметка верна и после прыжка по ссылке или клавише Home
    }, { rootMargin: '200000px 0px -50% 0px' });
    hs.forEach(function (h) { io.observe(h); });
  };

  /* ---------- сборка выбора: у секции три варианта подачи, переключатель над ней, выбор копируется кодом ---------- */
  var pickUI = function () {
    var sets = $$('[data-vset]');
    // сборка MV_PICK=all показывает все варианты подряд для скриншотов: переключатель не нужен
    if (!sets.length || document.body.classList.contains('is-pick-all')) return;
    // выбор хранится по адресу страницы на боевом сайте (из canonical), поэтому одна кнопка собирает выбор со всех страниц
    var canon = document.querySelector('link[rel=canonical]');
    var key = 'mv-pick:' + (canon ? new URL(canon.href).pathname : location.pathname);
    var saved = {}; try { saved = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { saved = {}; }
    var bar = document.createElement('div'); bar.className = 'pick-bar';
    bar.innerHTML = '<p class="pick-bar__t">Выбор вариантов: <b data-code></b> <span data-all></span></p><button type="button" class="pick-bar__btn" data-copy>Скопировать выбор</button><button type="button" class="pick-bar__btn pick-bar__btn--ghost" data-reset>Сбросить</button>';
    document.body.appendChild(bar);
    var code = function () { return sets.map(function (s) { return s.__v || 1; }).join('-'); };
    // все страницы, где выбран не первый вариант: «/yandex-direkt/: intro 2, faq 3»
    var all = function () {
      var lines = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i); if (k.indexOf('mv-pick:/') !== 0) continue;
          var o = JSON.parse(localStorage.getItem(k) || '{}');
          var p = Object.keys(o).filter(function (id) { return o[id] > 1; }).map(function (id) { return id + ' ' + o[id]; });
          if (p.length) lines.push(k.slice(8) + ': ' + p.join(', '));
        }
      } catch (e) {}
      return lines.sort();
    };
    var paint = function () { $('[data-code]', bar).textContent = code(); var n = all().length; $('[data-all]', bar).textContent = n ? '(страниц с выбором: ' + n + ')' : ''; };
    sets.forEach(function (set, n) {
      var vs = $$(':scope > .vset__v', set), sh = $('h2, h1', vs[0]);
      var name = sh ? sh.textContent.trim().replace(/\s+/g, ' ') : set.dataset.vtype;
      var ui = document.createElement('div'); ui.className = 'vset__bar';
      ui.innerHTML = '<span class="vset__num">' + (n + 1) + '</span><span class="vset__name">' + name.slice(0, 64) + '</span><span class="vset__btns" role="group" aria-label="Варианты секции"></span>';
      var box = $('.vset__btns', ui);
      var show = function (i, scroll) {
        set.__v = i + 1;
        vs.forEach(function (v, k) { v.hidden = k !== i; });
        $$('button', box).forEach(function (b, k) { b.setAttribute('aria-pressed', k === i); });
        saved[set.id || n] = i + 1; try { localStorage.setItem(key, JSON.stringify(saved)); } catch (e) {}
        mount(vs[i]); if (n === 0) overHero(); paint();
        if (scroll) { var y = set.getBoundingClientRect().top + scrollY - (hdr ? hdr.offsetHeight : 0) - 8; if (lenis) lenis.scrollTo(y, { immediate: true }); else scrollTo(0, y); }
      };
      vs.forEach(function (v, i) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'vset__b';
        b.innerHTML = '<b>' + (i + 1) + '</b><small>' + (v.dataset.name || '') + '</small>';
        b.addEventListener('click', function () { show(i, false); });
        box.appendChild(b);
      });
      set.insertBefore(ui, set.firstChild);
      show(clamp((saved[set.id || n] || 1) - 1, 0, vs.length - 1), false);
    });
    $('[data-copy]', bar).addEventListener('click', function (e) {
      var lines = all(), txt = 'Выбор вариантов МедВектор\n' + (lines.length ? lines.join('\n') : 'везде первые варианты');
      var done = function () { e.target.textContent = 'Скопировано'; setTimeout(function () { e.target.textContent = 'Скопировать выбор'; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, function () { prompt('Скопируйте выбор', txt); }); else prompt('Скопируйте выбор', txt);
    });
    $('[data-reset]', bar).addEventListener('click', function () { try { localStorage.removeItem(key); } catch (e) {} location.reload(); });
  };

  /* ---------- ленты и таблицы, которые листаются вбок: с клавиатуры на них останавливаемся, только пока есть куда листать ---------- */
  if (window.ResizeObserver) {
    var sideRO = new ResizeObserver(function (es) {
      es.forEach(function (e) { var el = e.target; if (el.scrollWidth > el.clientWidth + 1) el.tabIndex = 0; else el.removeAttribute('tabindex'); });
    });
    $$('.cc[tabindex], .lost[tabindex], .rep__scroll[tabindex], .tbl[tabindex]').forEach(function (el) { sideRO.observe(el); });
  }

  /* ---------- вопросы, где все ответы раскрыты («Оглавление» и «Тёмная лента») ----------
     На телефоне это три-четыре экрана текста перед формой, поэтому там ответ открывается по нажатию, первый открыт.
     На компьютере разметка остаётся как есть; без скриптов и в печати раскрыто всё. */
  var foldFaq = function () {
    var items = $$('.fqi__i, .fqb__i'), narrow = matchMedia('(max-width: 760px)');
    if (!items.length) return;
    var set = function () {
      items.forEach(function (el) {
        var d = $('details', el), q = $('h3', el), a = $('p', el);
        if (narrow.matches === !!d) return;
        if (d) { el.append(q, a); d.remove(); }
        else {
          var s = document.createElement('summary'), ic = document.createElement('span');
          d = document.createElement('details'); d.className = 'fqf';
          d.open = el === el.parentNode.firstElementChild || (!!el.id && '#' + el.id === location.hash);
          ic.className = 'qa__ic'; ic.setAttribute('aria-hidden', 'true');
          s.append(q, ic); d.append(s, a); el.append(d);
        }
        el.classList.toggle('is-fold', narrow.matches);
      });
    };
    set(); narrow.addEventListener('change', set);
  };

  /* ---------- карточки стопкой на телефоне: список с data-stack ---------- */
  var stacks = function () {
    var lists = $$('[data-stack]'), narrow = matchMedia('(max-width: 760px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
    if (!lists.length) return;
    var gapTop = 12, step = 10, w = 0, h = 0;
    var fit = function () {
      w = root.clientWidth; h = innerHeight;
      var hh = hdr ? hdr.offsetHeight : 0;
      var low = mcta && mcta.offsetHeight ? mcta.offsetHeight + (parseFloat(getComputedStyle(mcta).bottom) || 0) + 12 : 16;
      lists.forEach(function (list) {
        var items = [].slice.call(list.children), n = items.length;
        list.classList.remove('is-stack');
        if (!narrow.matches || calm.matches || n < 3 || n > 6) return;
        var x = items[0].offsetLeft, tall = 0;
        if (items.some(function (el) { tall = Math.max(tall, el.offsetHeight); return el.offsetLeft !== x; })) return;
        if (!tall || hh + gapTop + (n - 1) * step + tall > h - low) return;
        items.forEach(function (el, i) { el.style.setProperty('--k', i); });
        list.classList.add('is-stack');
      });
    };
    fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    addEventListener('load', fit);
    // адресная строка телефона меняет высоту на ходу: из-за неё стопку не пересчитываем
    addEventListener('resize', function () { if (root.clientWidth !== w || Math.abs(innerHeight - h) > 120) fit(); });
    [narrow, calm].forEach(function (m) { m.addEventListener('change', fit); });
    // переход с клавиатуры: прокручиваем туда, где карточка с этой ссылкой лежит сверху и открыта
    document.addEventListener('focusin', function (e) {
      var list = e.target.closest('.is-stack'); if (!list || !e.target.matches(':focus-visible')) return;
      requestAnimationFrame(function () {
        var items = [].slice.call(list.children), i = items.findIndex(function (el) { return el.contains(e.target); });
        var y = list.getBoundingClientRect().top + scrollY + i * (items[0].offsetHeight + (parseFloat(getComputedStyle(list).rowGap) || 0));
        scrollTo({ top: y - (hdr ? hdr.offsetHeight : 0) - gapTop - i * step, behavior: 'instant' });
      });
    });
  };

  /* ---------- поля заявки и клавиатура на телефоне ----------
     Клавиатура закрывает низ экрана, а сама от прокрутки не убирается: можно увести страницу к подвалу и остаться с цифрами без поля.
     Поэтому поле с подписью держим над клавиатурой, пока человек не листает сам, а когда он увёл поле с экрана, клавиатуру убираем.
     Набранное остаётся в поле. Тот же код стоит в assets/js/home.js. */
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

  /* ---------- запуск ---------- */
  var boot = function () {
    pickUI();
    tocSpy();
    foldFaq();
    mount(document);
    stacks();
    onHeader();
  };
  MV.boot = boot;
})();

/* что собираем «Путь»: пункты по очереди подсвечивают свой участок пути, один круг. Навёл или нажал: показ сразу останавливается на выбранном */
MV.looks['build-path'] = function (el) {
  var panes = [].slice.call(el.querySelectorAll('.bp__pane')), items = [].slice.call(el.querySelectorAll('.bp__i'));
  var cur = 0, auto = !MV.reduce, seen = false, timer = 0, wide = matchMedia('(min-width: 861px)');
  var set = function (i) {
    cur = i;
    panes.forEach(function (p) { p.classList.toggle('is-lit', +p.dataset.i === i); });
    items.forEach(function (p) { p.classList.toggle('is-on', +p.dataset.i === i); });
  };
  var plan = function () {
    clearTimeout(timer); timer = 0;
    if (auto && seen && wide.matches) timer = setTimeout(function () { set((cur + 1) % items.length); auto = cur > 0; plan(); }, 6000);
  };
  var pick = function (i) { auto = false; set(i); plan(); };
  items.concat(panes).forEach(function (n) {
    n.addEventListener('click', function () { pick(+n.dataset.i); });
    if (MV.fine) n.addEventListener('mouseenter', function () { pick(+n.dataset.i); });
  });
  if (!window.IntersectionObserver) return;
  new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; plan(); }, { threshold: .25 }).observe(el);
};

/* первый экран «Предмет»: запросы в строке поиска сменяют друг друга, как их набирает пациент. Один проход меньше пяти секунд, дальше стоит последний. Пока экран не виден, показ ждёт */
MV.looks['hero-obj'] = function (el) {
  var words; try { words = JSON.parse(el.getAttribute('data-words')); } catch (e) { return; }
  if (MV.reduce || !words || words.length < 2 || !window.IntersectionObserver) return;
  var i = 0, n = words[0].length, dir = -1, on = false, timer = 0;
  /* ширина по самому длинному запросу: подпись не сжимается, пока слово стирается */
  var hold = function () {
    var w = Math.max.apply(0, words.map(function (t) { el.textContent = t; return el.offsetWidth; }));
    el.textContent = words[0];
    el.style.minWidth = w / parseFloat(getComputedStyle(el).fontSize) + 'em';
    el.classList.add('is-typing');
  };
  var io = new IntersectionObserver(function (es) {
    on = es[es.length - 1].isIntersecting;
    if (on && !timer) timer = setTimeout(tick, 1600);
  });
  function tick() {
    timer = 0; if (!on) return;
    if (!el.style.minWidth) hold();
    var w = words[i], wait;
    n += dir; el.textContent = w.slice(0, n) || '\u200b';
    if (dir < 0 && n <= 0) { i++; dir = 1; wait = 300; }
    else if (dir > 0 && n >= w.length) {
      if (i === words.length - 1) { io.disconnect(); setTimeout(function () { el.classList.remove('is-typing'); }, 600); return; }
      dir = -1; wait = 1100;
    }
    else wait = dir > 0 ? 65 : 28;
    timer = setTimeout(tick, wait);
  }
  io.observe(el);
};

// раздел кейсов: фильтр по каналу и сроку
MV.looks['kejs-list'] = function (el) {
  var btns = [].slice.call(el.querySelectorAll('.kfl button'));
  var items = [].slice.call(el.querySelectorAll('.kl__i'));
  el.querySelector('.kfl').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    btns.forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
    items.forEach(function (i) {
      i.hidden = i.dataset.t.split(' ').indexOf(b.dataset.f) < 0;
      if (!i.hidden) i.classList.add('is-in');
    });
  });
};

/* потери «Указатель»: на широком экране строит слева список проблем, справа показывает разбор выбранной */
MV.looks['loss-index'] = function (el) {
  var panes = [].slice.call(el.querySelectorAll('.loix__p'));
  if (panes.length < 2 || !window.matchMedia) return;
  var mq = matchMedia('(min-width: 961px)'), nav = null, btns = [], uid = 'loix' + Math.random().toString(36).slice(2, 7);
  function set(i, focus) {
    btns.forEach(function (b, k) { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); b.tabIndex = k === i ? 0 : -1; });
    panes.forEach(function (p, k) { p.classList.toggle('is-cur', k === i); });
    if (focus) btns[i].focus();
  }
  function on() {
    nav = document.createElement('div'); nav.className = 'loix__nav'; nav.setAttribute('role', 'tablist');
    btns = panes.map(function (p, i) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'loix__b'; b.id = uid + 't' + i; p.id = uid + 'p' + i;
      b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', p.id); p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', b.id);
      b.innerHTML = p.querySelector('.loix__h').innerHTML;
      b.addEventListener('click', function () { set(i); });
      b.addEventListener('mouseenter', function () { set(i); });
      b.addEventListener('keydown', function (e) {
        var k = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); set((i + k + panes.length) % panes.length, true); }
      });
      nav.appendChild(b); return b;
    });
    el.insertBefore(nav, el.firstChild); el.classList.add('is-on'); set(0);
  }
  function off() {
    if (!nav) return; nav.remove(); nav = null; btns = []; el.classList.remove('is-on');
    panes.forEach(function (p) { p.classList.remove('is-cur'); p.removeAttribute('role'); p.removeAttribute('aria-labelledby'); });
  }
  function sync() { if (mq.matches) { if (!nav) on(); } else off(); }
  sync();
  if (mq.addEventListener) mq.addEventListener('change', sync);
};

/* пункты по очереди подсвечивают свою часть образца, один круг: [data-i] пункт, [data-p] часть. Внутри [data-roll] образец ещё и прокручивается к ней. Навёл или нажал: показ сразу останавливается */
MV.looks['spec-place'] = function (el) {
  var all = function (q) { return [].slice.call(el.querySelectorAll(q)); };
  var parts = all('[data-p]'), items = all('[data-i]'), roll = el.querySelector('[data-roll]');
  var cur = 0, auto = !MV.reduce, seen = false, timer = 0;
  var set = function (i) {
    cur = i; el.dataset.on = i;
    parts.forEach(function (p) { p.classList.toggle('is-lit', +p.dataset.p === i); });
    items.forEach(function (p) { p.classList.toggle('is-on', +p.dataset.i === i); });
    if (!roll) return;
    var p = roll.querySelector('[data-p="' + i + '"]'), h = roll.parentNode.clientHeight;
    if (p) roll.style.transform = 'translateY(' + -Math.round(Math.max(0, Math.min(p.offsetTop - Math.max(0, (h - p.offsetHeight) / 2), roll.scrollHeight - h))) + 'px)';
  };
  var plan = function () {
    clearTimeout(timer); timer = 0;
    if (auto && seen) timer = setTimeout(function () { set((cur + 1) % items.length); auto = cur > 0; plan(); }, 4200);
  };
  var pick = function (i) { auto = false; set(i); plan(); };
  items.concat(parts).forEach(function (n) {
    var i = +(n.dataset.i || n.dataset.p);
    n.addEventListener('click', function () { pick(i); });
    if (MV.fine && n.dataset.i) n.addEventListener('mouseenter', function () { pick(i); });
  });
  set(0);
  if (!window.IntersectionObserver) return;
  new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; plan(); }, { threshold: .2 }).observe(el);
};

/* запуск: после основы и вариантов секций */
(function () { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.MV.boot); else window.MV.boot(); })();
