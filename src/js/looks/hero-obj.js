/* первый экран «Предмет»: слова в строке поиска печатаются и сменяют друг друга. Пока экран не виден, стоит на месте */
MV.looks['hero-obj'] = function (el) {
  var words; try { words = JSON.parse(el.getAttribute('data-words')); } catch (e) { return; }
  if (MV.reduce || !words || words.length < 2 || !window.IntersectionObserver) return;
  var i = 0, n = words[0].length, dir = -1, on = false, timer = 0;
  var tick = function () {
    timer = 0; if (!on) return;
    var w = words[i], wait;
    n += dir; el.textContent = w.slice(0, n) || '\u200b';
    if (dir < 0 && n <= 0) { i = (i + 1) % words.length; dir = 1; wait = 350; }
    else if (dir > 0 && n >= w.length) { dir = -1; wait = 2600; }
    else wait = dir > 0 ? 75 : 28;
    timer = setTimeout(tick, wait);
  };
  new IntersectionObserver(function (es) {
    on = es[es.length - 1].isIntersecting;
    if (on && !timer) timer = setTimeout(tick, 2600);
  }).observe(el);
};
