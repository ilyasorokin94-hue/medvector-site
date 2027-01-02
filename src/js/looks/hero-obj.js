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
