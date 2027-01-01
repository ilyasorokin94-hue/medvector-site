// Снимки образцов лендингов для секции «Сайты и лендинги» на главной.
//   npx eleventy && node _tools/snap-obrazcy.js      после любой правки в src/obrazcy
// CHROME_PATH — путь к Chrome, как в test-suite.js. Результат: assets/img/obrazcy/snimki/*.webp и src/_data/obrazcyMesta.json
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'assets/img/obrazcy/snimki');
const LIST = require(path.join(ROOT, 'src/_data/obrazcy.js')).map(o => o.slug);
const TYPE = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
// pc: весь лендинг для окна; kadr: верх страницы для плитки; tel: телефон целиком; plitka: первый экран телефона для «Лент»
const VIEW = {
  pc: { w: 1440, h: 900, shots: [{ name: 'pc', height: 3100, width: 1080, q: 74 }, { name: 'kadr', height: 1900, width: 520, q: 72 }] },
  tel: { w: 390, h: 800, shots: [{ name: 'tel', height: 2500, width: 546, q: 72 }, { name: 'plitka', height: 800, width: 500, q: 70 }] },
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
        // прямоугольники для «Разбора»: по самому тексту и кнопкам, с полем до 14 точек, которое не заходит на соседние строки и за край страницы.
        // kadr — где обрезать снимок телефона в карточке, чтобы край не прошёл посреди строки или кнопки
        const r = await page.evaluate(W => {
          const clear = e => /^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(e).backgroundColor), solid = e => e.matches('a, button, input, img, svg') || !clear(e);
          // высота строки у Range больше межстрочного интервала: лишнее сверху и снизу срезаем
          const lines = n => { const g = document.createRange(); g.selectNodeContents(n); const cs = getComputedStyle(n.parentElement), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2; return [...g.getClientRects()].filter(b => b.width > 2 && b.height > 2).map(b => { const cut = Math.max(0, (b.height - Math.max(lh, parseFloat(cs.fontSize) * 1.02)) / 2); return { l: b.left, r: b.right, t: b.top + cut, b: b.bottom - cut, n }; }); };
          const all = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (tw.nextNode()) { const n = tw.currentNode, p = n.parentElement; if (n.textContent.trim() && !p.closest('.mvo, .sr, script, style') && p.checkVisibility()) all.push(...lines(n)); }
          document.querySelectorAll('a, button, input, .logo svg').forEach(e => { if (!e.closest('.mvo') && e.checkVisibility() && (e.matches('svg, input') || !clear(e))) { const b = e.getBoundingClientRect(); if (b.width > 2) all.push({ l: b.left, r: b.right, t: b.top, b: b.bottom, n: e }); } });
          const out = {};
          for (const k of ['offer', 'proof', 'go']) {
            const el = document.querySelector(`[data-r="${k}"]`), c = []; const walk = e => { if (!e.getClientRects().length) return; if (solid(e)) { const b = e.getBoundingClientRect(); c.push({ l: b.left, r: b.right, t: b.top, b: b.bottom }); return; } for (const n of e.childNodes) { if (n.nodeType === 1) walk(n); else if (n.nodeType === 3 && n.textContent.trim()) c.push(...lines(n)); } }; walk(el);
            const m = { l: Math.min(...c.map(x => x.l)), t: Math.min(...c.map(x => x.t)), r: Math.max(...c.map(x => x.r)), b: Math.max(...c.map(x => x.b)) };
            const near = all.filter(x => !el.contains(x.n)), P = 14, G = 3, o = { ...m };
            const pad = gaps => Math.max(0, Math.min(P, ...gaps.map(x => x - G)));
            const inX = x => x.r > m.l - P && x.l < m.r + P, inY = x => x.b > m.t && x.t < m.b;
            o.t -= pad(near.filter(x => inX(x) && x.b <= m.t + 4).map(x => m.t - x.b)); o.b += pad(near.filter(x => inX(x) && x.t >= m.b - 4).map(x => x.t - m.b));
            o.l -= pad(near.filter(x => inY(x) && x.r <= m.l + 4).map(x => m.l - x.r)); o.r += pad(near.filter(x => inY(x) && x.l >= m.r - 4).map(x => x.l - m.r));
            o.l = Math.max(5, o.l); o.r = Math.min(W - 5, o.r); o.t = Math.max(5, o.t);
            out[k] = [o.l, o.t, o.r - o.l, o.b - o.t].map(Math.round);
          }
          // действие должно попасть в кадр, если оно начинается до 800-й точки
          const ok = y => !all.some(x => x.t < y + 6 && x.b > y - 6), go = document.querySelector('[data-r="go"]').getBoundingClientRect().bottom + 6, low = out.go[1] < 800 ? go : 0; let best = 790;
          for (let d = 0; d < 130; d++) { if (ok(790 - d) && 790 - d >= low) { best = 790 - d; break; } if (ok(790 + d) && 790 + d >= low) { best = 790 + d; break; } }
          out.kadr = best;
          return out;
        }, v.w);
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
