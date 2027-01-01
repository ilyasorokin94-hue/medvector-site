// Полный прогон тестов всего сайта. node _tools/test-suite.js <адрес сайта> <папка отчёта>
// Сайт поднимать через python3 _tools/serve.py <порт>: он сжимает текст так же, как хостинг и GitHub Pages.
// Браузеры: Chromium, Firefox, WebKit (движок Safari). Движок, которого нет на машине, попадает в отчёт как «ПРОПУСК».
// CHROME_PATH — путь к установленному Chrome; без него берётся Chromium из Playwright.
const pw = require('playwright');
const { devices } = pw;
const fs = require('fs');
const path = require('path');
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const [base, out] = process.argv.slice(2);
const root = base.replace(/\/$/, '');
fs.mkdirSync(out, { recursive: true });
const CHROME = process.env.CHROME_PATH || '';
// зуб на главной рисует WebGL: без видеокарты включаем программную отрисовку
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const chromeOpts = CHROME ? { executablePath: CHROME, args: GL } : { args: GL };

// страницы сайта: адрес, есть ли форма заявки, ожидаемые интерактивные блоки
const PAGES = [
  { url: '/', form: true },
  { url: '/yandex-direkt/', form: true, tabs: true },
  { url: '/lidy-dlya-stomatologii/', form: true },
  { url: '/kompleksnyj-marketing/', form: true },
  { url: '/sajt-dlya-stomatologii/', form: true },
  { url: '/seo-dlya-stomatologii/', form: true },
  { url: '/yandex-karty/', form: true },
  { url: '/blog/', form: true },
  { url: '/blog/reklama-stomatologii/', form: true },
  { url: '/blog/kak-privlech-pacientov-v-stomatologiyu/', form: true },
  { url: '/blog/zakon-o-reklame-medicinskih-uslug/', form: true },
  { url: '/blog/trebovaniya-k-sajtu-medorganizacii/', form: true },
  { url: '/medicinskij-marketing/', form: true },
  { url: '/otzyvy-i-reputaciya/', form: true },
  { url: '/prodoktorov/', form: true },
  { url: '/2gis/', form: true },
  { url: '/geo-prodvizhenie/', form: true },
  { url: '/blog/crm-dlya-stomatologii/', form: true },
  { url: '/blog/akcii-dlya-stomatologii/', form: true },
  { url: '/blog/voronka-i-pokazateli-kliniki/', form: true },
  { url: '/blog/kak-otvechat-na-otzyvy-pacientov/', form: true },
  { url: '/blog/kak-otkryt-stomatologiyu/', form: true },
  { url: '/blog/skripty-administratora-stomatologii/', form: true },
  { url: '/blog/utp-stomatologii/', form: true },
  { url: '/blog/yandex-biznes-dlya-kliniki/', form: true },
  { url: '/blog/brend-i-vyveska-stomatologii/', form: true },
  { url: '/blog/nazvanie-dlya-stomatologii/', form: true },
  { url: '/blog/prodazhi-v-stomatologii/', form: true },
  { url: '/blog/socseti-stomatologii/', form: true },
  { url: '/blog/ekonomika-stomatologii/', form: true },
  { url: '/kejsy/', form: true },
  { url: '/kontakty/', form: true },
  { url: '/politika/' },
  { url: '/soglasie/' },
  { url: '/spasibo/', service: true },
  { url: '/404.html', service: true },
];
const WIDTHS = [320, 375, 390, 768, 1024, 1280, 1440, 1920];

const results = [], skipped = [];
const log = (group, name, ok, detail = '') => { results.push({ group, name, ok, detail }); console.log(`${ok ? 'OK  ' : 'FAIL'} [${group}] ${name}${detail ? ' — ' + detail : ''}`); };
// без видеокарты кадр главной рисуется 1–3 секунды: паузы в миллисекундах мало, ждём кадров и результата
const kadry = (page, n = 2) => page.evaluate(n => new Promise(r => { const t = () => n-- > 0 ? requestAnimationFrame(t) : r(); t(); }), n);
const stal = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
// ждём результат, а не фиксированное время: на загруженном сервере ответ приходит позже
const dozhdis = (page, fn, ms = 8000) => page.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false);
const settle = async page => {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = page.viewportSize().height;
  for (let y = 0; y < h; y += vh / 2) { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(40); }
  // блок появляется на том кадре, где он попал на экран; на занятой машине прокрутка обгоняет кадры, поэтому к пропущенным возвращаемся и ждём кадр
  for (let i = 0; i < 300; i++) {
    const left = await page.evaluate(() => { const e = [...document.querySelectorAll('.reveal, .reveal-l, [data-rv], .rvh')].find(e => !e.classList.contains('is-in') && e.offsetParent && !e.__seen); if (!e) return false; e.__seen = 1; e.scrollIntoView({ block: 'center', behavior: 'instant' }); return true; });
    if (!left) break;
    await kadry(page, 3);
  }
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
};
const open = async (page, url) => {
  await page.goto(root + url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.documentElement.style.scrollBehavior = 'auto');
};
const plain = s => s.replace(/\s+/g, ' ').replace(/ /g, ' ').trim();

(async () => {
  const chromium = await pw.chromium.launch(chromeOpts);

  /* ---------- 0. Образцы лендингов: открываются, закрыты от поиска, помечены, не вылезают за экран ---------- */
  for (const o of require('../src/_data/obrazcy.js')) for (const w of [1440, 1020, 390]) {
    const ctx = await chromium.newContext({ viewport: { width: w, height: 844 } }), page = await ctx.newPage(), bad = [];
    page.on('pageerror', e => bad.push(e.message)); page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
    await page.goto(new URL('obrazcy/' + o.slug + '/', base).href, { waitUntil: 'load' }); await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ noindex: /noindex/.test(document.querySelector('meta[name="robots"]').content), mark: /клиника вымышленная/.test(document.querySelector('.mvo').textContent) && document.querySelector('.mvo').offsetHeight > 20, wide: document.documentElement.scrollWidth > innerWidth, h1: document.querySelectorAll('h1').length, warn: /противопоказания/i.test(document.body.textContent) }));
    log('Образцы', `${o.slug}, ${w} px: без ошибок, пометка, предупреждение, noindex, без вылета`, !bad.length && r.noindex && r.mark && r.warn && !r.wide && r.h1 === 1, bad.join('; '));
    await ctx.close();
  }

  /* ---------- 1. Каждая страница: ошибки, файлы, SEO, разметка ---------- */
  for (const p of PAGES) {
    const ctx = await chromium.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [], failed = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/404.html')) failed.push(`${r.status()} ${r.url()}`); });
    await open(page, p.url);
    await settle(page);
    const g = `Страница ${p.url}`;
    log(g, 'без ошибок JS', errors.length === 0, errors.slice(0, 3).join(' | '));
    log(g, 'все файлы загрузились', failed.length === 0, failed.slice(0, 3).join(' | '));
    const seo = await page.evaluate(() => ({
      h1: document.querySelectorAll('h1').length,
      title: document.title,
      desc: (document.querySelector('meta[name=description]') || {}).content || '',
      canonical: (document.querySelector('link[rel=canonical]') || {}).href || '',
      robots: (document.querySelector('meta[name=robots]') || {}).content || '',
      lang: document.documentElement.lang,
      jsonld: [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent),
      imgsNoAlt: [...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length,
      brokenImgs: [...document.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src),
      ids: [...document.querySelectorAll('[id]')].map(e => e.id),
      hashLinks: [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href')).filter(h => h.length > 1),
      links: [...document.querySelectorAll('a[href]')].map(a => a.href).filter(h => h.startsWith(location.origin)),
      faqVisible: [...document.querySelectorAll('.qa__item summary .qa__q, .qa__item summary:not(:has(.qa__q)), .faq__list dt, .fqi__q, .fqb__q')].map(e => e.textContent),
    }));
    log(g, 'ровно один H1', seo.h1 === 1, `H1: ${seo.h1}`);
    log(g, 'title 20–80 знаков', seo.title.length >= 20 && seo.title.length <= 80, `${seo.title.length}: ${seo.title}`);
    log(g, 'description 70–170 знаков', seo.desc.length >= 70 && seo.desc.length <= 170, `${seo.desc.length}`);
    log(g, 'язык ru', seo.lang === 'ru');
    log(g, 'закрыта от индексации до запуска', /noindex/.test(seo.robots));
    if (!p.service) log(g, 'canonical на medvector.pro', seo.canonical.startsWith('https://medvector.pro' + p.url), seo.canonical);
    log(g, 'у картинок есть alt', seo.imgsNoAlt === 0, `без alt: ${seo.imgsNoAlt}`);
    log(g, 'картинки не битые', seo.brokenImgs.length === 0, seo.brokenImgs.slice(0, 2).join(' | '));
    const dupIds = seo.ids.filter((id, i) => seo.ids.indexOf(id) !== i);
    log(g, 'id не повторяются', dupIds.length === 0, dupIds.join(', '));
    const missing = seo.hashLinks.filter(h => !seo.ids.includes(decodeURIComponent(h.slice(1))));
    if (p.url !== '/404.html') log(g, 'якорные ссылки ведут на блоки страницы', missing.length === 0, missing.join(', '));
    let ld = null;
    try { ld = seo.jsonld.map(t => JSON.parse(t)); } catch (e) { /* ниже FAIL */ }
    log(g, 'JSON-LD читается', !!ld, ld ? '' : 'ошибка разбора');
    if (ld) {
      const graph = ld.flatMap(x => x['@graph'] || [x]);
      const faq = graph.find(x => x['@type'] === 'FAQPage');
      if (faq) {
        const qs = faq.mainEntity.map(q => plain(q.name));
        const vis = seo.faqVisible.map(plain);
        log(g, 'вопросы в JSON-LD совпадают с видимыми', qs.length === vis.length && qs.every(q => vis.includes(q)), `${qs.length} в разметке, ${vis.length} на странице`);
      }
      if (p.url !== '/' && !p.service && !['/politika/', '/soglasie/'].includes(p.url)) log(g, 'есть хлебные крошки в JSON-LD', graph.some(x => x['@type'] === 'BreadcrumbList'));
    }
    // внутренние ссылки отвечают 200
    const uniq = [...new Set(seo.links.map(h => h.split('#')[0]))];
    const bad = [];
    for (const h of uniq) { const r = await page.request.get(h); if (r.status() !== 200) bad.push(`${r.status()} ${h}`); }
    log(g, 'внутренние ссылки открываются', bad.length === 0, bad.slice(0, 3).join(' | '));
    // доступность: ждём, пока доиграют появления блоков, иначе контраст считается по полупрозрачному тексту
    await page.waitForTimeout(3500);
    await page.addScriptTag({ content: axe });
    const ax = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(v => `${v.id} (${v.nodes.length})`));
    log(g, 'доступность WCAG 2.1 AA (axe)', ax.length === 0, ax.join(', '));
    await ctx.close();
  }

  /* ---------- 2. Ширины экрана: нет горизонтальной прокрутки, блоки видны ---------- */
  for (const p of PAGES) {
    const bad = [], hidden = [];
    for (const w of WIDTHS) {
      const ctx = await chromium.newContext({ viewport: { width: w, height: 860 } });
      const page = await ctx.newPage();
      await open(page, p.url); await settle(page);
      const r = await page.evaluate(() => ({ d: document.documentElement.scrollWidth, w: document.documentElement.clientWidth, hid: [...document.querySelectorAll('.reveal, .reveal-l, [data-rv], .rvh')].filter(e => !e.classList.contains('is-in') && e.offsetParent).length }));
      if (r.d > r.w + 1) bad.push(`${w}: ${r.d}`);
      if (r.hid) hidden.push(`${w}: ${r.hid}`);
      await ctx.close();
    }
    log('Экраны 320–1920', `${p.url}: нет горизонтальной прокрутки`, bad.length === 0, bad.join(', '));
    log('Экраны 320–1920', `${p.url}: все блоки появились после прокрутки`, hidden.length === 0, hidden.join(', '));
  }

  /* ---------- 3. Без JavaScript всё содержимое видно ---------- */
  {
    const ctx = await chromium.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: false });
    const page = await ctx.newPage();
    for (const p of PAGES) {
      await page.goto(root + p.url);
      const r = await page.evaluate(() => ({
        // значения других колонок в переключателе сравнения (вид «Переключатель») скрыты так же, как вкладки, и открываются кнопками без скрипта
        hidden: [...document.querySelectorAll('main h2, main h3, main p, main li')].filter(e => { const s = getComputedStyle(e); return (s.opacity === '0' || s.visibility === 'hidden') && !e.closest('.cs__vals'); }).length,
        panels: [...document.querySelectorAll('.tabs__panel, [data-pane]')].filter(e => getComputedStyle(e).display === 'none').length,
      }));
      log('Без JavaScript', `${p.url}: текст и вкладки видны`, r.hidden === 0 && r.panels === 0, `скрыто: ${r.hidden}, вкладок скрыто: ${r.panels}`);
    }
    await ctx.close();
  }

  /* ---------- 4. Интерактив ---------- */
  {
    const ctx = await chromium.newContext({ ...devices['Pixel 7'] });
    const page = await ctx.newPage();
    for (const u of ['/', '/yandex-direkt/']) {
      await open(page, u);
      await page.click('.burger');
      await page.waitForTimeout(400);
      const menuOpen = await page.evaluate(() => document.querySelector('#mnav').classList.contains('is-open') && !document.querySelector('#mnav').inert);
      log('Интерактив', `${u}: мобильное меню открывается`, menuOpen);
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      log('Интерактив', `${u}: меню закрывается по Escape`, await page.evaluate(() => !document.querySelector('#mnav').classList.contains('is-open') && document.querySelector('#mnav').inert));
    }
    await ctx.close();
  }
  {
    const ctx = await chromium.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    // вкладки
    await open(page, '/yandex-direkt/');
    log('Интерактив', 'на Директе сначала открыта «Имплантация»', await page.evaluate(() => !document.getElementById('implant').hidden && document.getElementById('all-on-4').hidden));
    await page.click('#tab-all-on-4');
    log('Интерактив', 'вкладка «All-on-4» открывается', await page.evaluate(() => !document.getElementById('all-on-4').hidden && document.getElementById('implant').hidden));
    await page.focus('#tab-all-on-4'); await page.keyboard.press('ArrowLeft');
    log('Интерактив', 'вкладки листаются стрелками', await page.evaluate(() => !document.getElementById('implant').hidden && document.activeElement.id === 'tab-implant'));
    await page.goto(root + '/yandex-direkt/#all-on-4', { waitUntil: 'networkidle' });
    log('Интерактив', 'ссылка #all-on-4 открывает нужную вкладку', await page.evaluate(() => !document.getElementById('all-on-4').hidden));
    // кнопка с data-pick выбирает услугу и направление в форме
    await open(page, '/yandex-direkt/');
    await page.click('#intro a[data-dir="running"]');
    await page.waitForTimeout(300);
    log('Интерактив', '«Разобрать текущую рекламу» выбирает «Реклама уже идёт» в форме', await page.evaluate(() => document.querySelector('#start select[name=direction]').value === 'running'));
    // форма: пустая не отправляется, заполненная показывает «Спасибо»
    await page.click('#start button[type=submit]');
    log('Интерактив', 'пустая форма подсвечивает поля', await page.evaluate(() => document.querySelectorAll('#start [aria-invalid="true"]').length >= 3));
    await page.fill('#start input[name=name]', 'Тест');
    await page.fill('#start input[name=contact]', '+7 900 000-00-00');
    await page.fill('#start input[name=city]', 'Казань');
    await page.check('#start input[name=consent]');
    await page.click('#start button[type=submit]');
    log('Интерактив', 'заполненная форма показывает «Спасибо»', await page.evaluate(() => { const f = document.querySelector('#start .form'); return (f && f.classList.contains('is-sent')) || !!document.querySelector('#start .is-sent, #start .fm__ok:not([hidden])'); }));
    // форма на «Сайт и Карты»: выбран сайт, направление спрятано
    await open(page, '/kompleksnyj-marketing/');
    log('Интерактив', 'на «Сайт и Карты» в форме выбран сайт', await page.evaluate(() => document.querySelector('#start input[value=site]').checked));
    // вопросы на странице услуги раскрываются
    await open(page, '/yandex-direkt/');
    await page.click('#faq .qa__item:nth-child(2) summary');
    log('Интерактив', 'вопрос на Директе раскрывается', await page.evaluate(() => document.querySelector('#faq .qa__item:nth-child(2)').open));
    // главная: первый экран, карта, указатель кейсов, круг вопросов, линия-вектор до кнопки формы, форма
    await open(page, '/');
    await page.waitForTimeout(800);
    log('Интерактив', 'на первом экране нет зуба, только надпись', await page.evaluate(() => !document.querySelector('#hero canvas') && !!document.querySelector('#hero [data-fit]')));
    log('Интерактив', 'надпись первого экрана растянута на всю ширину', await page.evaluate(() => { const e = document.querySelector('#hero [data-fit]'), s = e.firstElementChild.getBoundingClientRect(); return s.width > e.clientWidth * 0.9 || s.height > innerHeight * 0.2; }));
    await page.evaluate(() => document.querySelector('#geo .g2__map').scrollIntoView({ block: 'center' })); await page.waitForTimeout(3600);
    log('Интерактив', 'планета регионов: шар нарисован (или вместо него готовый снимок), 19 городов, Петербург и «Другой город» кнопками, до выбора не нажата ни одна, километров нет', await page.evaluate(() => { const m = document.querySelector('#geo [data-globe]'), b = [...m.querySelectorAll('.gp__city')], on = b.filter(x => x.getAttribute('aria-pressed') === 'true'), live = m.classList.contains('is-live'), cv = m.querySelector('.gp__cv'); return m.classList.contains('is-in') && (live || m.classList.contains('is-flat')) && b.length === 21 && m.querySelectorAll('.gp__city[data-lat]').length === 19 && on.length === 0 && !/\d\s*км/.test(document.querySelector('#geo').textContent) && (!live || (cv.width > 300 && !!m.querySelector('[data-gp-name]').textContent)); }));
    await page.locator('#geo .gp__city', { hasText: 'Иркутск' }).click(); await page.waitForTimeout(700);
    log('Интерактив', 'планета регионов: кнопка города переключает дугу, подпись и заголовок, город уходит в заявку, страница вбок не едет', await page.evaluate(() => { const m = document.querySelector('#geo [data-globe]'); return /в\s+Иркутске/.test(document.querySelector('[data-gv-where]').textContent) && document.querySelector('#start form [name=city]').value === 'Иркутск' && (!m.classList.contains('is-live') || (m.querySelector('[data-gp-name]').textContent === 'Иркутск' && m.querySelector('.gp__city[aria-pressed="true"]').textContent === 'Иркутск' && document.documentElement.scrollWidth <= innerWidth)); }));
    log('Интерактив', 'на странице нет тире и точек между словами', await page.evaluate(() => { const dash = e => ['::before', '::after'].some(w => { const b = getComputedStyle(e, w); return b.content === '""' && parseFloat(b.width) >= 4 && parseFloat(b.height) <= 4 && b.position !== 'absolute'; }) || (() => { const b = getComputedStyle(e, '::before'); return b.content === '""' && b.position === 'absolute' && parseFloat(b.width) < 40 && parseFloat(b.height) <= 3; })(); return !/[\u2014\u2013\u2022\u00b7]/.test(document.querySelector('main').innerText) && ![...document.querySelectorAll('main .label, main li, .ctag span, .c3__row')].some(dash); }));
    await page.evaluate(() => document.getElementById('cases').scrollIntoView()); await page.waitForTimeout(500);
    await page.click('#cases [data-tab="d"]'); await page.waitForTimeout(300);
    log('Интерактив', 'указатель кейсов переключается', await page.evaluate(() => !document.querySelector('#cases [data-pane="d"]').hidden && document.querySelector('#cases [data-pane="a"]').hidden && document.querySelector('#cases [data-tab="d"]').getAttribute('aria-selected') === 'true'));
    // цифры набегают по кадрам: ждём значения, а не паузу
    log('Интерактив', 'кейсы: подсветка стоит на выбранном городе, цифры набежали до своих значений', await stal(page, () => { const m = document.querySelector('#cases .c3__mark'), r = document.querySelector('#cases .c3__row.is-on'); if (!m || !r) return false; const a = m.getBoundingClientRect(), b = r.getBoundingClientRect(); return Math.abs(a.top - b.top) < 3 && Math.abs(a.height - b.height) < 3 && /в\s2,7\sраза/.test(document.querySelector('#cases [data-pane="d"] .c3__big').textContent) && document.querySelector('#cases [data-pane="d"] .ba__r--now b').textContent === '131'; }));
    await page.evaluate(() => { const p = document.querySelectorAll('#services .s1__p')[1]; scrollTo(0, p.getBoundingClientRect().top + scrollY - 300); });
    log('Интерактив', 'услуги: вторая панель наезжает на первую', await stal(page, () => { const [a, b] = document.querySelectorAll('#services .s1__p'), ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return rb.top < ra.bottom - 40 && +a.style.getPropertyValue('--q') > 0.1; }));
    await page.evaluate(() => document.querySelector('#sites .w5__wall').scrollIntoView({ block: 'center' }));
    log('Интерактив', 'сайты: ленты стоят под наклоном, снимки загружены', await dozhdis(page, () => { const w = document.querySelector('#sites .w5__wall'), i = [...w.querySelectorAll('.w5__col > div > a:first-child img')]; return document.getElementById('sites').classList.contains('v-go') && getComputedStyle(w).transform.startsWith('matrix3d') && i.length === 3 && i.every(x => x.complete && x.naturalWidth >= 500); }));
    // ленты едут: наводим мышь, они останавливаются, и нажимаем на то, что под курсором
    const stena = await page.evaluate(() => { const r = document.querySelector('#sites .w5__wall').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.move(...stena); await page.waitForTimeout(1700); await page.mouse.move(stena[0] + 4, stena[1]); await page.mouse.click(stena[0] + 4, stena[1]);
    log('Интерактив', 'сайты: образец открывается целиком в окне', await dozhdis(page, () => { const d = document.querySelector('#sites .ob'), f = d.querySelector('iframe'); return d.open && /obrazcy\/[a-z0-9-]+\//.test(f.src) && !!f.contentDocument.querySelector('h1'); }));
    await page.keyboard.press('Escape');
    log('Интерактив', 'сайты: окно образца закрывается, страница снова листается', await dozhdis(page, () => !document.querySelector('#sites .ob').open && !document.querySelector('#sites .ob iframe') && !document.documentElement.style.overflow));
    await page.evaluate(() => { const e = document.querySelector('#team .t5__sheet'); scrollTo(0, e.getBoundingClientRect().top + scrollY - innerHeight * .9); }); await page.waitForTimeout(400); await kadry(page, 3);
    const dim = await page.evaluate(() => document.querySelectorAll('#team .t5__w:not(.on)').length);
    await page.evaluate(() => { const e = document.querySelector('#team .t5__sheet'); scrollTo(0, e.getBoundingClientRect().top + scrollY - 90); });
    log('Интерактив', 'письмо: текст проявляется по мере прокрутки, в конце подпись', dim > 40 && await stal(page, () => { const w = [...document.querySelectorAll('#team .t5__w')], e = document.querySelector('#team .t5__sheet'); return w.length > 60 && w.every(x => x.classList.contains('on')) && e.classList.contains('is-signed') && e.textContent.includes('Мне важна репутация'); }), 'бледных слов до прокрутки: ' + dim);
    log('Интерактив', 'сайты: шесть образцов, на каждом пометка, две первые колонки показывают все шесть', await page.evaluate(() => { const a = [...document.querySelectorAll('#sites .ln5__i')], n = l => new Set(l.map(x => x.getAttribute('href'))).size; return n(a) === 6 && a.every(x => /^Образец/.test(x.textContent.trim())) && n(a.filter(x => !x.closest('.w5__col:nth-child(3)'))) === 6 && /клиники вымышленные/.test(document.querySelector('#sites .ln5__note').textContent); }));
    log('Интерактив', 'в кнопках и ссылках нет стрелок', await page.evaluate(() => ![...document.querySelectorAll('a, button')].some(e => /[→←]/.test(e.textContent))));
    // вопросы: все стоят списком, круг показывает стрелкой на открытый
    const faqN = await page.evaluate(() => document.querySelectorAll('#faq .qa__item').length);
    // ждём результата, а не паузу: на загруженной машине плавные движения идут дольше
    const faqDone = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 10000 }).then(() => true, () => false);
    const faqAim = k => faqDone(k => { if ([...document.querySelectorAll('#faq .qa__item')].some((d, i) => d.open !== (i === k))) return false; const r = e => e.getBoundingClientRect(), d = document.querySelector('#faq .dial'), c = r(d), s = r(document.querySelectorAll('#faq .qa__item summary')[k]), a = parseFloat(d.style.getPropertyValue('--na')) * Math.PI / 180, l = parseFloat(d.style.getPropertyValue('--nl')); return Math.abs(c.top + c.height / 2 + Math.sin(a) * l - s.top - s.height / 2) < 3 && Math.abs(c.left + c.width / 2 + Math.cos(a) * l - s.left + 16) < 3; }, k);
    await page.evaluate(() => { const b = document.querySelector('#faq .sec__body'); scrollTo(0, b.getBoundingClientRect().top + scrollY + 10); }); await page.waitForTimeout(700);
    log('Интерактив', 'вопросы: на широком экране видны сразу все', await page.evaluate(() => [...document.querySelectorAll('#faq .qa__item summary')].every(s => { const r = s.getBoundingClientRect(); return r.height >= 44 && r.top >= 0 && r.bottom <= innerHeight; })));
    await page.click('#faq .qa__item:nth-child(3) summary');
    log('Интерактив', 'вопросы: нажатый открыт один, стрелка круга показывает на него', await faqAim(2));
    await page.focus('#faq .qa__item:nth-child(4) summary'); await page.keyboard.press('Enter');
    log('Интерактив', 'вопросы: открываются с клавиатуры', await faqAim(3));
    // шар теперь меньше круга с ответами: порог считаем от его площади, а не числом точек
    log('Интерактив', 'шар из точек в середине круга нарисован', await stal(page, () => { const c = document.querySelector('.dial__orb'); if (!c || !c.width) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n > d.length / 4 * .04; }));
    await page.evaluate(n => { const b = document.querySelector('#faq .sec__body'), r = b.getBoundingClientRect(); scrollTo(0, r.top + scrollY + (r.height - innerHeight) * (n - 1.5) / n); }, faqN);
    log('Интерактив', 'вопросы: секция стоит на месте, прокрутка открывает следующий', await faqAim(faqN - 2) && await page.evaluate(() => Math.abs(document.querySelector('#faq .wrap').getBoundingClientRect().top) < 2));
    log('Интерактив', 'вопросы: «Задать свой вопрос» ведёт к форме', await page.evaluate(() => document.querySelector('#faq .fq__ask a').getAttribute('href') === '#start' && !!document.querySelector('#start form')));
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    log('Интерактив', 'линия-вектор доходит до кнопки формы', await stal(page, () => { const l = MV.line.state(); return l.total > 3000 && l.cur >= l.total - 1; }));
    log('Интерактив', 'заявка: надпись залита целиком к концу страницы', await stal(page, () => document.querySelector('#start .f2__big').style.getPropertyValue('--f') === '100.0' && document.getElementById('start').classList.contains('v-full')));
    const f = '#start form';
    await page.evaluate(() => document.getElementById('start').scrollIntoView()); await page.waitForTimeout(400);
    await page.fill(f + ' [name="phone"]', '+7 900 000-00-00');
    await page.click(f + ' button[type="submit"]'); await page.waitForTimeout(200);
    const blocked = await page.evaluate(s => document.querySelector(s + ' [data-form-ok]').hidden, f);
    await page.check(f + ' [name="agree"]');
    await page.click(f + ' button[type="submit"]'); await page.waitForTimeout(200);
    log('Интерактив', 'заявка: без согласия не уходит, с согласием показывает ответ', blocked && await page.evaluate(s => !document.querySelector(s + ' [data-form-ok]').hidden, f));
    await ctx.close();
  }
  {
    // телефон: круга нет, вопросы раскрываются
    const ctx = await chromium.newContext({ ...devices['Pixel 7'] });
    const page = await ctx.newPage();
    await open(page, '/');
    log('Интерактив', 'на телефоне вопросы идут списком', await page.evaluate(() => getComputedStyle(document.querySelector('#faq .dial')).display === 'none' && getComputedStyle(document.querySelector('#faq .qa')).display !== 'none'));
    await page.click('#faq .qa__item:nth-child(2) summary');
    log('Интерактив', 'вопрос на телефоне раскрывается', await page.evaluate(() => document.querySelector('#faq .qa__item:nth-child(2)').open));
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(1800);
    log('Интерактив', 'первый экран на телефоне: стоит вертикальный ролик с заставкой и играет', await page.evaluate(() => { const f = document.querySelector('[data-hero-film]'), v = f.querySelector('video'); return f.classList.contains('is-on') && /hero-m\.webp$/.test(v.poster) && /hero-m\.(webm|mp4)$/.test(v.currentSrc) && !v.paused && v.videoWidth < v.videoHeight && f.getBoundingClientRect().height < document.querySelector('.hv2').getBoundingClientRect().height; }));
    await ctx.close();
  }
  await chromium.close();

  /* ---------- 5. Другие движки: главная и Директ без ошибок и прокрутки ---------- */
  for (const [label, engine, opts] of [['Firefox · десктоп', 'firefox', { viewport: { width: 1440, height: 900 } }], ['Safari · iPhone 13 (WebKit)', 'webkit', devices['iPhone 13']]]) {
    let b;
    try { b = await pw[engine].launch(); } catch (e) { skipped.push(label); console.log(`ПРОПУСК [Браузеры] ${label}: движок не установлен`); continue; }
    for (const u of ['/', '/yandex-direkt/', '/kompleksnyj-marketing/']) {
      const ctx = await b.newContext(opts); const page = await ctx.newPage(); const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await open(page, u); await settle(page);
      const r = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      log('Браузеры', `${label} ${u}: без ошибок и прокрутки`, errors.length === 0 && r <= 1, errors.join(' | '));
      await ctx.close();
    }
    await b.close();
  }

  const fails = results.filter(r => !r.ok);
  const report = [`Прогон ${new Date().toISOString()}: ${results.length - fails.length}/${results.length} OK${skipped.length ? `, пропущено: ${skipped.join(', ')}` : ''}`, '', ...results.map(r => `${r.ok ? 'OK  ' : 'FAIL'} [${r.group}] ${r.name}${r.detail ? ' — ' + r.detail : ''}`)].join('\n');
  fs.writeFileSync(path.join(out, 'report.txt'), report);
  console.log(`\nИтого: ${results.length - fails.length}/${results.length} OK, FAIL: ${fails.length}${skipped.length ? `, ПРОПУСК: ${skipped.length}` : ''}`);
  process.exit(fails.length ? 1 : 0);
})();
