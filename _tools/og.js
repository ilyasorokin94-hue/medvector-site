// Картинка для превью ссылки и значки сайта.
// Поднять сайт: python3 _tools/serve.py 8099, затем: node _tools/og.js [адрес] [папка для пробы]
//   og.html                 → og-cover.jpg (1200×630)
//   assets/img/favicon.svg  → apple-touch-icon.png (180×180, без скругления: его добавит телефон) и favicon.ico в корне сайта (32×32)
// Браузер: CHROME_PATH или тот, что поставил playwright.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const base = (process.argv[2] || 'http://127.0.0.1:8099').replace(/\/$/, '');
const img = path.resolve(process.argv[3] || path.join(__dirname, '../assets/img'));
const icoDir = process.argv[3] ? img : path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(__dirname, '../assets/img/favicon.svg'), 'utf8');

// .ico с одним PNG внутри
const ico = (png, side) => {
  const h = Buffer.alloc(22);
  h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h[6] = side; h[7] = side; h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12);
  h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
};

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const t = setTimeout(() => process.exit(2), 90000);
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await page.goto(base + '/_tools/og.html', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(img, 'og-cover.jpg'), type: 'jpeg', quality: 86 });

    const draw = async (markup, side, transparent) => {
      await page.setViewportSize({ width: side, height: side });
      await page.setContent(`<style>*{margin:0}svg{display:block;width:${side}px;height:${side}px}</style>${markup}`);
      return page.screenshot({ omitBackground: transparent });
    };
    // у телефона фон во весь квадрат, стрелка чуть меньше, чтобы не задеть скругление
    const touch = svg.replace(/rx="\d+"/, 'rx="0"').replace(/scale\([\d.]+\)/, 'scale(.058)');
    fs.writeFileSync(path.join(img, 'apple-touch-icon.png'), await draw(touch, 180, false));
    fs.writeFileSync(path.join(icoDir, 'favicon.ico'), ico(await draw(svg, 32, true), 32));
    console.log('готово: og-cover.jpg и apple-touch-icon.png в', img + ', favicon.ico в', icoDir);
  } finally { clearTimeout(t); await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
