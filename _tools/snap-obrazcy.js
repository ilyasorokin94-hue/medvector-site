// Снимки образцов лендингов для секции «Сайты и лендинги» на главной.
//   npx eleventy && node _tools/snap-obrazcy.js      после любой правки в src/obrazcy
// CHROME_PATH — путь к Chrome, как в test-suite.js. Результат: assets/img/obrazcy/snimki/*.webp и src/_data/obrazcyMesta.json
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'assets/img/obrazcy/snimki');
const LIST = require(path.join(ROOT, 'src/_data/obrazcy.js')).map(o => o.slug);
const TYPE = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
// pc: весь лендинг для окна; kadr: верх страницы для плитки; tel: телефон
const VIEW = {
  pc: { w: 1440, h: 900, shots: [{ name: 'pc', height: 3100, width: 1080, q: 74 }, { name: 'kadr', height: 1900, width: 520, q: 72 }] },
  tel: { w: 390, h: 800, shots: [{ name: 'tel', height: 2500, width: 546, q: 72 }] },
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const mesta = {};
  try {
    for (const slug of LIST) {
      mesta[slug] = {};
      for (const [key, v] of Object.entries(VIEW)) {
        const page = await browser.newPage({ viewport: { width: v.w, height: v.h } });
        await page.goto(`http://127.0.0.1:${srv.address().port}/obrazcy/${slug}/`, { waitUntil: 'networkidle' });
        await page.addStyleTag({ content: '.mvo { display: none !important; }' });
        await page.evaluate(async () => { const im = [...document.images]; im.forEach(i => { i.loading = 'eager'; }); await Promise.all(im.map(i => i.decode().catch(() => {}))); await document.fonts.ready; });
        const full = await page.evaluate(() => document.documentElement.scrollHeight);
        // прямоугольники для «Разбора»: по самому тексту и кнопкам, а не по широкой строке, в которой они лежат
        const r = await page.evaluate(() => Object.fromEntries(['offer', 'proof', 'go'].map(k => {
          const el = document.querySelector(`[data-r="${k}"]`), solid = e => !/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(e).backgroundColor) || e.matches('a, button, input, img');
          const box = []; const walk = e => { if (!e.offsetWidth && !e.getClientRects().length) return; if (solid(e)) { box.push(e.getBoundingClientRect()); return; } for (const n of e.childNodes) { if (n.nodeType === 1) walk(n); else if (n.nodeType === 3 && n.textContent.trim()) { const g = document.createRange(); g.selectNodeContents(n); box.push(g.getBoundingClientRect()); } } };
          walk(el); const c = box.filter(b => b.width > 2 && b.height > 2), l = Math.min(...c.map(b => b.left)), t = Math.min(...c.map(b => b.top));
          return [k, [l, t, Math.max(...c.map(b => b.right)) - l, Math.max(...c.map(b => b.bottom)) - t].map(Math.round)];
        })));
        const cdp = await page.context().newCDPSession(page);
        for (const s of v.shots) {
          const height = Math.min(s.height, full);
          const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: s.q, captureBeyondViewport: true, clip: { x: 0, y: 0, width: v.w, height, scale: s.width / v.w } });
          const file = path.join(OUT, `${slug}-${s.name}.webp`); fs.writeFileSync(file, Buffer.from(data, 'base64'));
          mesta[slug][s.name] = [s.width, Math.round(height * s.width / v.w)];
          console.log(`${slug}-${s.name}`, mesta[slug][s.name].join('×'), Math.round(fs.statSync(file).size / 1024) + ' КБ');
        }
        mesta[slug][key + 'Mesta'] = { w: v.w, ...r };
        await page.close();
      }
    }
  } finally { await browser.close(); srv.close(); }
  fs.writeFileSync(path.join(ROOT, 'src/_data/obrazcyMesta.json'), JSON.stringify(mesta, null, 1) + '\n');
})();
