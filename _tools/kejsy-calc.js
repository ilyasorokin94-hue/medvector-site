// Расчёт кейсов: из исходных чисел src/_data/kejsy.json получаются цены, итоги, доли и готовые тексты.
// Формулы живут только здесь. Страницы, раздел «Кейсы» и блок на главной берут уже посчитанное.
const NB = ' ';
const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, NB);
const dec = (n, k = 1) => { const s = n.toFixed(k).replace('.', ','); return s.endsWith(',0') ? s.slice(0, -2) : s; };
const word = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);

// цены и доли одной строки: месяца, кампании или всего срока
const rate = r => {
  const o = { ...r };
  const div = (a, b) => (a && b ? a / b : null);
  o.cpl = div(r.spend, r.leads); o.cpb = div(r.spend, r.booked); o.cpv = div(r.spend, r.visits); o.cps = div(r.spend, r.started);
  o.cpc = div(r.spend, r.clicks); o.cr = r.clicks ? r.leads / r.clicks * 100 : null;
  o.bookRate = r.leads ? r.booked / r.leads * 100 : null;
  o.visitRate = r.booked ? r.visits / r.booked * 100 : null;
  o.startRate = r.visits ? r.started / r.visits * 100 : null;
  o.avg = div(r.sum, r.started); o.drr = r.sum ? r.spend / r.sum * 100 : null;
  return o;
};

// {leads}, {cpl ₽}, {bookRate%}, {m3.cpl ₽}, {started:пациент|пациента|пациентов}
const fill = (v, vars, miss) => {
  if (Array.isArray(v)) return v.map(x => fill(x, vars, miss));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, vars, miss)]));
  if (typeof v !== 'string') return v;
  return v.replace(/\{([a-z0-9]+(?:\.[a-z0-9]+)?)( ₽|%)?(?::([^}]+))?\}/gi, (m, key, unit, words) => {
    const [a, b] = key.split('.');
    const n = b ? (vars[a] || {})[b] : vars[a];
    if (n == null || Number.isNaN(n)) { miss.push(m); return m; }
    const text = a === 'x' || a === 'g' ? dec(n) : fmt(n);
    if (words) return text + NB + word(Math.round(n), ...words.split('|'));
    return text + (unit === ' ₽' ? NB + '₽' : unit || '');
  });
};

const ratio = (to, from) => { const o = {}; if (to && from) for (const k of Object.keys(to)) if (typeof to[k] === 'number' && from[k]) o[k] = to[k] / from[k]; return o; };

const METRICS = {
  spend: ['Расход', '₽'], leads: ['Заявки', ''], cpl: ['Цена заявки', '₽'], booked: ['Записи', ''], cpb: ['Цена записи', '₽'],
  visits: ['Пришли на приём', ''], bookRate: ['Записались из оставивших заявку', '%'],
  calls: ['Звонки', ''], routes: ['Маршруты', ''], site: ['Переходы на сайт', ''],
};
const show = (n, unit) => fmt(n) + (unit === '₽' ? NB + '₽' : unit);

// столбики: высота считается от большего значения ряда
const bars = (points, get, text = fmt) => {
  const vals = points.map(get), max = Math.max(...vals);
  return points.map((p, i) => ({ m: p.m, l: p.label || mLabel(p.m), v: vals[i], t: text(vals[i]), h: +(vals[i] / max * 100).toFixed(1), last: i === points.length - 1, edge: i === 0 || i === points.length - 1 || vals[i] === max }));
};

const mLabel = m => (/^\d+$/.test(m) ? m + '-й месяц' : m);

function direct(k, miss) {
  const months = k.months.map(([m, spend, clicks, leads, booked, visits, started, s]) => ({ ...rate({ spend, clicks, leads, booked, visits, started, sum: s || 0 }), m, label: mLabel(m) }));
  const total = rate(Object.fromEntries(['spend', 'clicks', 'leads', 'booked', 'visits', 'started', 'sum'].map(f => [f, sum(months, f)])));
  const campaigns = (k.campaigns || []).map(([name, about, spend, leads, booked, started]) => ({ ...rate({ spend, leads, booked, started }), name, about }));
  const was = k.was ? rate({ spend: k.was[0], leads: k.was[1], booked: k.was[2] }) : null;
  const first = months[0], last = months[months.length - 1];
  const vars = { ...total, was, first, last, x: ratio(last, was), g: ratio(last, first) };
  months.forEach((m, i) => { vars['m' + (i + 1)] = m; });
  campaigns.forEach((c, i) => { vars['c' + (i + 1)] = c; });
  const c = k.compare, side = id => (id === 'was' ? was : vars[id]);
  const compare = { la: c.la, lb: c.lb, rows: c.rows.map(f => {
    const a = side(c.a)[f], b = side(c.b)[f], max = Math.max(a, b), [name, unit] = METRICS[f];
    return { name, a: show(a, unit), b: show(b, unit), wa: Math.round(a / max * 100), wb: Math.round(b / max * 100) };
  }) };
  const L = Object.assign({ started: 'Начали лечение', startedOne: 'Цена начатого лечения' }, k.labels);
  const of = (n, t) => +(n / t * 100).toFixed(1);
  const path = [
    { name: 'Оставили заявку', n: fmt(total.leads), w: 100, share: '', cost: fmt(total.cpl) + NB + '₽' },
    { name: 'Записались', n: fmt(total.booked), w: of(total.booked, total.leads), share: fmt(total.bookRate) + '% заявок', cost: fmt(total.cpb) + NB + '₽' },
    { name: 'Пришли на приём', n: fmt(total.visits), w: of(total.visits, total.leads), share: fmt(total.visitRate) + '% записей', cost: fmt(total.cpv) + NB + '₽' },
    { name: L.started, n: fmt(total.started), w: of(total.started, total.leads), share: fmt(total.startRate) + '% пришедших', cost: fmt(total.cps) + NB + '₽' },
  ];
  const facts = [[fmt(total.spend) + NB + '₽', 'рекламный бюджет'], [fmt(total.leads), word(total.leads, 'заявка', 'заявки', 'заявок')], [fmt(total.cpl) + NB + '₽', 'цена заявки'], [fmt(total.booked), word(total.booked, 'запись', 'записи', 'записей')]];
  const thousand = n => fmt(n / 1000);
  const charts = [
    { title: 'Расход, тыс. ₽', bars: bars(months, m => m.spend, thousand) },
    { title: 'Заявки', bars: bars(months, m => m.leads) },
    { title: 'Цена заявки, ₽', bars: bars(months, m => m.cpl) },
    { title: 'Записи', bars: bars(months, m => m.booked) },
  ];
  const counted = (k.counted || []);
  const out = fill(k, vars, miss);
  return Object.assign(out, { total, months, campaigns: campaigns.map((c2, i) => Object.assign(c2, { name: out.campaigns[i][0], about: out.campaigns[i][1] })), compare, path, facts, charts, L, counted, hasSum: total.sum > 0, mini: charts[1].bars });
}

function maps(k, miss) {
  const S = k.series, n = k.points.length - 1;
  const keys = Object.keys(S);
  const at = i => Object.fromEntries(keys.map(f => [f, S[f][i]]));
  const all = k.places.flatMap(g => g[2]);
  const top = (i, lim) => all.filter(q => q[1][i] <= lim).length;
  const w = { top3: top(0, 3), top10: top(0, 10), all: all.length }, e = { top3: top(n, 3), top10: top(n, 10), all: all.length };
  const first = at(0), last = at(n);
  const total = Object.fromEntries(keys.map(f => [f, S[f].slice(1).reduce((a, b) => a + b, 0)]));
  const vars = { ...total, was: first, first, last, x: ratio(last, first), w, e };
  const pts = k.points.map((m, i) => ({ m: i ? m : '0', label: i ? mLabel(m) : 'До начала работы', ...at(i) }));
  const compare = { la: 'До работы, за месяц', lb: '6-й месяц', rows: ['calls', 'routes', 'site'].map(f => {
    const a = first[f], b = last[f], max = Math.max(a, b);
    return { name: METRICS[f][0], a: fmt(a), b: fmt(b), wa: Math.round(a / max * 100), wb: Math.round(b / max * 100) };
  }) };
  const shade = p => (p <= 3 ? 'a' : p <= 10 ? 'b' : p <= 20 ? 'c' : 'd');
  const places = k.places.map(([name, about, rows]) => ({ name, about, rows: rows.map(([q, p]) => ({ q, from: p[0], to: p[n], cells: p.map((v, i) => ({ v, s: shade(v), at: i ? k.points[i] + '-й месяц' : 'старт' })) })) }));
  const say = { calls: word(last.calls, 'звонок', 'звонка', 'звонков') + ' в месяц', routes: word(last.routes, 'маршрут', 'маршрута', 'маршрутов') + ' в месяц' };
  const facts = [[fmt(last.calls), say.calls + ', было ' + fmt(first.calls)], [fmt(last.routes), say.routes + ', было ' + fmt(first.routes)], [fmt(last.site), word(last.site, 'переход', 'перехода', 'переходов') + ' на сайт в месяц, было ' + fmt(first.site)], [e.top3 + ' из ' + e.all, 'запросов в первой тройке, в начале ' + (w.top3 || 'ни одного')]];
  const charts = [
    { title: 'Показы карточки', bars: bars(pts, p => p.views) },
    { title: 'Звонки', bars: bars(pts, p => p.calls) },
    { title: 'Построили маршрут', bars: bars(pts, p => p.routes) },
    { title: 'Переходы на сайт', bars: bars(pts, p => p.site) },
  ];
  const table = pts.map((p, i) => ({ label: i ? p.m + '-й месяц' : 'Старт', ...p }));
  return Object.assign(fill(k, vars, miss), { total, first, last, w, e, say, compare, places, facts, charts, table, mini: charts[1].bars });
}

function calc(data) {
  const miss = [];
  const list = data.list.map(k => {
    const o = k.channel === 'maps' ? maps(k, miss) : direct(k, miss);
    const extra = k.countedExtra ? [k.countedExtra] : [];
    o.sample = k.status !== 'real';
    o.url = '/kejsy/' + k.slug + '/';
    o.channelName = k.channel === 'maps' ? 'Яндекс Карты' : 'Яндекс Директ';
    o.counted = k.counted || data.counted.flatMap(r => (extra.length && r[0] === 'Начал лечение' ? extra : [r]));
    o.shots = k.shots || data.shots;
    o.span = k.term[0] <= 3 ? 'short' : k.term[0] <= 6 ? 'half' : 'year';
    return o;
  });
  // «Другие кейсы»: три следующих по списку, у каждого кейса свои
  // число в заголовке не отрывается от слова
  list.forEach(o => { o.title = o.title.replace(/(\d) (?=раза|пациент|нов|заяв)/g, '$1' + NB); });
  list.forEach(o => { o.termShort = Number.isInteger(o.term[0]) ? o.term[1] : String(o.term[0]).replace('.', ',') + NB + 'месяца'; });
  list.forEach((o, i) => { o.others = [1, 2, 3].map(d => (i + d) % list.length); });
  const group = f => list.filter(f).length;
  const filters = [['all', 'Все', list.length], ['direct', 'Яндекс Директ', group(k => k.channel === 'direct')], ['maps', 'Яндекс Карты', group(k => k.channel === 'maps')], ['short', 'До 3 месяцев', group(k => k.span === 'short')], ['half', '4–6 месяцев', group(k => k.span === 'half')], ['year', 'Год', group(k => k.span === 'year')]].filter(f => f[2]);
  return { label: data.label, labelMore: data.labelMore, list, filters, anySample: list.some(k => k.sample), home: list.filter(k => k.home).sort((a, b) => a.home - b.home), miss };
}

module.exports = { calc, fmt, dec, word };
