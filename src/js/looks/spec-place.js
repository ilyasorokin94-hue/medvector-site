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
