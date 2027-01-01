/* Только просмотр вариантов секции «Как идёт работа»: переключатель и вопросы варианта «Спросите сами» */
/* ждём DOMContentLoaded: к этому моменту home.js уже собрал переписку */
addEventListener('DOMContentLoaded', function () {
  'use strict';
  var MV = window.MV || {}, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var sec = document.getElementById('process'), btns = $$('[data-pvb]');
  var chatOf = function (box) { return (MV.chats || []).filter(function (c) { return box.contains(c.el); })[0]; };

  /* ---------- вопросы ---------- */
  $$('.pr--c', sec).forEach(function (box) {
    var chat = chatOf(box), min = 15, feed = box.querySelector('.cx__feed');
    if (!chat) return;
    var ask = function (b) {
      if (b.getAttribute('aria-disabled') === 'true') return;
      b.setAttribute('aria-disabled', 'true');
      var pair = $$('[data-q="' + b.dataset.ask + '"]', feed);
      pair.forEach(function (m, i) { m.querySelector('time').textContent = '10:' + (min + i); feed.appendChild(m); m.classList.add('is-asked'); });
      min += 2; chat.play(pair);
    };
    $$('[data-ask]', box).forEach(function (b) { b.addEventListener('click', function () { ask(b); }); });
    /* первый вопрос задаётся сам: видно, как это работает */
    var go = function () { ask(box.querySelector('[data-ask="1"]')); };
    if (!('IntersectionObserver' in window)) { go(); return; }
    var io = new IntersectionObserver(function (es) { if (es[es.length - 1].isIntersecting) { io.disconnect(); setTimeout(go, MV.reduce ? 0 : 1100); } }, { threshold: .35 });
    io.observe(chat.el);
  });

  /* ---------- переключатель ---------- */
  var set = function (v, jump) {
    if (!btns.some(function (b) { return b.dataset.pvb === v; })) v = 'b';
    $$('[data-pv]', sec).forEach(function (x) { x.hidden = x.dataset.pv !== v; });
    btns.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.pvb === v); });
    (MV.chats || []).forEach(function (c) { c.fit(); });
    if (MV.line) MV.line.rebuild();
    if (jump) scrollTo({ top: sec.getBoundingClientRect().top + scrollY - 40, behavior: 'instant' });
  };
  btns.forEach(function (b) { b.addEventListener('click', function () { set(b.dataset.pvb, true); try { history.replaceState(null, '', '?v=' + b.dataset.pvb + '#process'); } catch (e) {} }); });
  var v = new URLSearchParams(location.search).get('v');
  if (v) set(v, false);
  if (location.hash === '#process') addEventListener('load', function () { setTimeout(function () { set(v || 'b', true); }, 60); });
});
