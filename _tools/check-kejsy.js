// Проверка кейсов: node _tools/check-kejsy.js [папка сборки]
// 1. Числа в src/_data/kejsy.json сходятся: кампании дают в сумме итог по месяцам, каждая ступень пути не больше предыдущей.
// 2. Все метки {…} в текстах посчитались.
// 3. Готовые страницы: у образца стоит пометка на первом экране, в полосе и в каждом блоке с цифрами, страница закрыта от поиска и её нет в sitemap.xml.
// 4. Настоящий кейс (status: real) не проходит без периода, источника, согласия клиники и снимков.
const fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', '_data', 'kejsy.json'), 'utf8'));
const { calc, fmt } = require('./kejsy-calc.js');
const errors = [], lines = [];
const bad = (k, m) => errors.push(`${k.slug}: ${m}`);
const flat = s => s.replace(/&nbsp;| /g, ' ');

const C = calc(data);
if (C.miss.length) errors.push('метки без значения: ' + [...new Set(C.miss)].join(', '));
if (new Set(data.list.map(k => k.slug)).size !== data.list.length) errors.push('адреса кейсов повторяются');

data.list.forEach((k, i) => {
  const o = C.list[i];
  if (k.channel === 'direct') {
    const t = o.total;
    for (const f of ['spend', 'leads', 'booked', 'started']) {
      const s = o.campaigns.reduce((a, c) => a + c[f], 0);
      if (s !== t[f]) bad(k, `${f}: по кампаниям ${s}, по месяцам ${t[f]}`);
    }
    for (const r of [...o.months, t]) if (!(r.clicks >= r.leads && r.leads >= r.booked && r.booked >= r.visits && r.visits >= r.started)) bad(k, `ступени пути: ${r.label || 'итог'}`);
    for (const r of o.campaigns) if (!(r.leads >= r.booked && r.booked >= r.started)) bad(k, `ступени кампании «${r.name}»`);
    if (t.spend % t.leads) bad(k, `цена заявки не делится ровно: ${t.spend} / ${t.leads}`);
    const monthsN = k.months.filter(m => /^\d+$/.test(m[0])).length;
    if (monthsN !== Math.floor(k.term[0])) bad(k, `срок ${k.term[1]}, а месяцев в таблице ${monthsN}`);
    lines.push(`${k.slug}: ${fmt(t.spend)} ₽ / ${fmt(t.leads)} заявок = ${fmt(t.cpl)} ₽; записи ${fmt(t.booked)} по ${fmt(t.cpb)} ₽; пришли ${fmt(t.visits)}; лечение ${fmt(t.started)} по ${fmt(t.cps)} ₽${t.sum ? `; договоры ${fmt(t.sum)} ₽, доля рекламы ${t.drr.toFixed(1)}%` : ''}`);
  } else {
    const n = k.points.length;
    for (const [f, a] of Object.entries(k.series)) if (a.length !== n) bad(k, `${f}: значений ${a.length}, замеров ${n}`);
    for (const g of k.places) for (const [q, p] of g[2]) if (p.length !== n) bad(k, `«${q}»: замеров ${p.length} вместо ${n}`);
    k.points.forEach((p, j) => { const s = k.series; if (s.calls[j] + s.routes[j] + s.site[j] > s.views[j]) bad(k, `действий больше, чем показов: ${p}`); });
    lines.push(`${k.slug}: звонки ${o.first.calls} и ${o.last.calls}, в тройке ${o.w.top3} и ${o.e.top3} из ${o.e.all}, в десятке ${o.w.top10} и ${o.e.top10}`);
  }
  if (k.status === 'real') {
    for (const f of ['period', 'source', 'consent']) if (!k[f]) bad(k, `настоящий кейс без поля ${f}`);
    if (!(k.shots || []).some(s => s[2])) bad(k, 'настоящий кейс без снимков кабинета');
  }
  // готовая страница
  const f = path.join(root, 'kejsy', k.slug, 'index.html');
  if (!fs.existsSync(f)) return bad(k, 'страница не собрана');
  const html = flat(fs.readFileSync(f, 'utf8'));
  const marks = html.split(data.label).length - 1, blocks = (html.match(/data-nums/g) || []).length;
  if (/\{[a-z0-9.]+( ₽|%)?(:[^}]*)?\}/i.test(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ''))) bad(k, 'в странице осталась незаполненная метка');
  if (k.status !== 'real') {
    if (!/class="obr"/.test(html)) bad(k, 'нет полосы «Образец»');
    const open = [...html.matchAll(/data-nums[\s\S]*?(?=data-nums|<section|$)/g)].filter(m => !m[0].startsWith('data-nums="real"') && !m[0].includes(data.label)).length;
    if (open) bad(k, `блоков с цифрами без пометки: ${open}`);
    if (!/<meta name="robots" content="noindex/.test(html)) bad(k, 'образец открыт для поиска');
    const sm = path.join(root, 'sitemap.xml');
    if (fs.existsSync(sm) && fs.readFileSync(sm, 'utf8').includes(`/kejsy/${k.slug}/`)) bad(k, 'образец попал в sitemap.xml');
    lines[lines.length - 1] += `; пометок ${marks}, блоков с цифрами ${blocks}`;
  } else if (html.split('id="more"')[0].includes(data.label)) bad(k, 'на настоящем кейсе осталась пометка образца');
});

console.log(lines.join('\n'));
console.log(`\nКейсов: ${data.list.length}. Ошибок: ${errors.length}.`);
if (errors.length) console.log(errors.join('\n'));
process.exit(errors.length ? 1 : 0);
