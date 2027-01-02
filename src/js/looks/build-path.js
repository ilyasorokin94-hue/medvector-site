/* что собираем «Путь»: пункты по очереди подсвечивают свой участок пути. Навёл или нажал: показ останавливается на выбранном */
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
    var go = auto && seen && wide.matches;
    el.classList.toggle('is-auto', go);
    if (go) timer = setTimeout(function () { set((cur + 1) % items.length); plan(); }, 6000);
  };
  var pick = function (i) { auto = false; set(i); plan(); };
  items.concat(panes).forEach(function (n) {
    n.addEventListener('click', function () { pick(+n.dataset.i); });
    if (MV.fine) n.addEventListener('mouseenter', function () { pick(+n.dataset.i); });
  });
  if (!window.IntersectionObserver) return;
  new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; plan(); }, { threshold: .25 }).observe(el);
};
