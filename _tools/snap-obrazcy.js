// Снимки образцов лендингов для ленты в секции «Сайты и лендинги» на главной.
//   node _tools/snap-obrazcy.js            все образцы
//   node _tools/snap-obrazcy.js i1-chek    только названные
// Вёрстка: _tools/obrazcy/<имя>.html, на сайт не попадает. Список и размеры: src/_data/obrazcy.js. Результат: assets/img/obrazcy/<имя>.webp
// CHROME_PATH — путь к Chrome, как в test-suite.js.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SRC = path.join(__dirname, 'obrazcy'), OUT = path.join(ROOT, 'assets/img/obrazcy');
const ONLY = process.argv.slice(2), Q = .74;
const TYPE = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = http.createServer((q, r) => {
    const f = path.join(SRC, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(SRC) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  let all = 0;
  try {
    for (const col of require(path.join(ROOT, 'src/_data/obrazcy.js'))) for (const { slug } of col.list) {
      if (ONLY.length && !ONLY.includes(slug)) continue;
      const page = await browser.newPage({ viewport: { width: 760, height: 1400 }, deviceScaleFactor: col.tel ? 3 : 2 });
      await page.goto(`http://127.0.0.1:${srv.address().port}/${slug}.html`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const png = (await page.locator('.pg').screenshot()).toString('base64');
      const webp = await page.evaluate(async ([src, w, h, q]) => {
        const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode();
        const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, w, h);
        return c.toDataURL('image/webp', q).split(',')[1];
      }, [png, col.w, col.h, Q]);
      const buf = Buffer.from(webp, 'base64'); all += buf.length;
      fs.writeFileSync(path.join(OUT, slug + '.webp'), buf); console.log(slug, Math.round(buf.length / 1024) + ' КБ');
      await page.close();
    }
  } finally { await browser.close(); srv.close(); }
  console.log('всего', Math.round(all / 1024) + ' КБ');
})().catch(e => { console.error(e); process.exit(1); });
