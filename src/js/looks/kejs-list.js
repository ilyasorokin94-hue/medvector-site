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
