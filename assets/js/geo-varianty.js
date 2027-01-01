/* Показ вариантов секции «Планета» (preview/planeta). После выбора нужный блок переносится в конец home-globe.js или home.js, файл удаляется.
   Шар сообщает о смене города событием gp:city: { name, where: «в Самаре», how: auto | look | pick } */
(function () {
  'use strict';
  var sec = document.getElementById('geo'), fig = sec && sec.querySelector('[data-globe]'); if (!fig) return;
  var one = function (s, r) { return (r || sec).querySelector(s); }, all = function (s, r) { return Array.prototype.slice.call((r || sec).querySelectorAll(s)); };
  var say = one('[data-gv-say]');

  /* ---------- вариант 1 «Ваш город» ---------- */
  if (one('.gv1')) (function () {
    var where = one('[data-gv-where]'), team = one('[data-gv-team]'), yours = one('[data-gv-yours]'), cta = one('[data-gv-go]');
    var btns = all('.gp__city'), homeB = one('[data-gv-home]'), otherB = one('[data-gv-other]');
    var form = document.querySelector('#start form'), note = document.querySelector('#start .f2__note'), noteText = note && note.textContent, field = null, chosen = null;
    var choose = function (b) {
      if (b === chosen) return; chosen = b;
      var city = b === otherB ? '' : b.textContent.trim(), at = b === otherB ? 'в любом городе' : b === homeB ? 'в Петербурге' : b.getAttribute('data-v');
      btns.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      where.textContent = at.replace(/^в /, 'в\u00a0') + ','; where.classList.remove('is-new'); void where.offsetWidth; where.classList.add('is-new');
      team.textContent = b === homeB ? 'команда тоже' : 'команда в\u00a0Петербурге';
      cta.textContent = 'Разобрать клинику' + (city ? ' ' + at.replace(/^в /, 'в\u00a0') : '');
      say.textContent = city ? 'Ваша клиника ' + at + ', ' + team.textContent : 'Ваша клиника в любом городе, команда в Петербурге';
      /* город уходит в заявку: человеку не придётся называть его ещё раз */
      if (!form) return;
      if (!field) { field = document.createElement('input'); field.type = 'hidden'; field.name = 'city'; form.appendChild(field); }
      field.value = city;
      if (note) note.textContent = city ? 'Ваш город: ' + city + '. Оставьте телефон, перезвоним, спросим про клинику и\u00a0договоримся о\u00a0бесплатном разборе.' : noteText;
    };
    btns.forEach(function (b) { b.addEventListener('click', function () { choose(b); }); });
    homeB.addEventListener('click', function () { if (fig.__gp) fig.__gp.go(-1, 'pick'); });
    otherB.addEventListener('click', function () { if (fig.__gp) fig.__gp.go(-1, 'pick', true); });
    fig.addEventListener('gp:city', function (e) {
      var d = e.detail;
      if (d.how === 'pick' && d.i >= 0) btns.forEach(function (b) { if (b.textContent.trim() === d.name) choose(b); });
      [homeB, otherB].forEach(function (b) { b.setAttribute('aria-pressed', b === chosen ? 'true' : 'false'); });
      yours.hidden = !(chosen && d.name === chosen.textContent.trim());
    });
    /* лента тянется мышью; пока мышь на сцене, города сами не листаются */
    var lane = one('.gv1__lane'), x0 = 0, s0 = 0, down = false;
    lane.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' || e.button) return; down = true; x0 = e.clientX; s0 = lane.scrollLeft; });
    addEventListener('pointermove', function (e) { if (!down) return; var d = e.clientX - x0; if (Math.abs(d) > 5) lane.classList.add('is-drag'); if (lane.classList.contains('is-drag')) lane.scrollLeft = s0 - d; });
    addEventListener('pointerup', function () { down = false; setTimeout(function () { lane.classList.remove('is-drag'); }, 0); });
    lane.addEventListener('dragstart', function (e) { e.preventDefault(); });
    /* название показываем только целиком, край ленты обозначают стрелки. Клавиатуре и чтению с экрана они не нужны: города и так идут подряд */
    var arr = all('[data-gv-arr]'), busy = 0, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var edges = function () {
      busy = 0; var b = lane.getBoundingClientRect();
      all('.gv1__lane .gp__city').map(function (c) { var q = c.getBoundingClientRect(); return [c, q.left + 8 < b.left || q.right - 8 > b.right]; }).forEach(function (x) { x[0].classList.toggle('is-cut', x[1]); });
      var max = lane.scrollWidth - lane.clientWidth; arr.forEach(function (a) { a.classList.toggle('is-off', a.dataset.gvArr < 0 ? lane.scrollLeft < 6 : lane.scrollLeft > max - 6); });
    };
    var ask = function () { if (!busy) busy = requestAnimationFrame(edges); };
    lane.addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); if (document.fonts && document.fonts.ready) document.fonts.ready.then(ask); ask();
    arr.forEach(function (a) { a.addEventListener('click', function () { 
      /* вправо первым встаёт следующий непоказанный город, влево последним встаёт предыдущий */
      var b = lane.getBoundingClientRect(), fwd = a.dataset.gvArr > 0, out = all('.gv1__lane .gp__city').map(function (c) { return c.getBoundingClientRect(); }).filter(function (q) { return fwd ? q.right - 8 > b.right : q.left + 8 < b.left; }), q = fwd ? out[0] : out[out.length - 1];
      if (q) lane.scrollBy({ left: fwd ? q.left - b.left : q.right - b.right, behavior: still ? 'auto' : 'smooth' });
    }); });
  })();
  else fig.addEventListener('gp:city', function (e) { if (e.detail.how === 'pick') say.textContent = e.detail.name; });

  /* ---------- вариант 2 «Работа по дугам» ---------- */
  if (one('.gv2')) (function () {
    var fly = all('[data-gv-fly]'), got = all('[data-gv-got]'), step = all('[data-gv-step]'), START = 700, GAP = 1150, TRIP = 1400, was = -1;
    var light = function (n) { if (n === was) return; was = n; got.forEach(function (x, k) { x.classList.toggle('is-on', k < n); }); step.forEach(function (x, k) { x.classList.toggle('is-on', k < n); }); };
    var start = function () {
      var gp = fig.__gp;
      gp.onframe = function (since, act) {
        if (gp.reduce || act < 0) { light(4); return; }
        var n = 0;
        fly.forEach(function (x, k) {
          var t = (since - START - k * GAP) / TRIP; if (t >= 1) n = k + 1;
          if (t <= 0 || t >= 1) { x.style.opacity = 0; return; }
          var p = gp.along(act, t * t * (3 - 2 * t)), s = Math.min(1, t / 0.16, (1 - t) / 0.12);
          x.style.opacity = p.z > 0 ? Math.min(1, s * 1.4) : 0;
          x.style.transform = 'translate3d(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px,0) scale(' + (0.35 + 0.65 * s).toFixed(3) + ')';
        });
        light(n);
      };
    };
    if (fig.__gp) start(); else fig.addEventListener('gp:ready', start);
  })();

  /* ---------- вариант 3 «Что остаётся у вас» ---------- */
  if (one('.gv3')) (function () {
    var at = one('[data-gv-in]');
    fig.addEventListener('gp:city', function (e) { at.textContent = e.detail.where.replace(/^в /, 'в\u00a0') || 'в клинике'; });
  })();
})();
