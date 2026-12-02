// Текстура планеты для блока «Из Петербурга в 20 регионов» на главной.
//   node _tools/gen-globe.mjs <папка с node_modules: world-atlas@2, topojson-client@3, d3-geo@3, playwright> <places.geojson> [куда]
// Источники в открытом доступе: контуры суши world-atlas (Natural Earth), города Natural Earth populated places.
// Картинка серая, 4096×2048, северное полушарие в равнопромежуточной проекции:
//   верхняя половина: суша (Россия светлее остальной суши), нижняя: огни городов.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const [, , mods, placesFile, out = 'assets/img/globe-map.png'] = process.argv;
const require = createRequire(path.resolve(mods, 'node_modules') + '/');
const topo = require('topojson-client');
const d3 = require('d3-geo');
const { chromium } = require('playwright');

const W = 4096, H = 1024;
const proj = d3.geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H]); // экватор по нижнему краю половины
const gp = d3.geoPath(proj);
const land = topo.feature(JSON.parse(fs.readFileSync(require.resolve('world-atlas/land-50m.json'))), 'land');
const cs = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-50m.json')));
const ru = topo.feature(cs, cs.objects.countries).features.find(f => f.id === '643');

// огни: вокруг каждого города россыпь точек, тем шире и плотнее, чем больше жителей
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());
const dots = [];
for (const f of JSON.parse(fs.readFileSync(placesFile)).features) {
  const [lon, lat] = f.geometry.coordinates, pop = Math.max(f.properties.pop_max || 0, 3000);
  if (lat < -1) continue;
  const n = Math.min(260, Math.round(Math.pow(pop / 4000, 0.62))) + 1, sig = 0.035 + Math.min(0.5, Math.sqrt(pop) / 7000), k = 1 / Math.max(0.2, Math.cos(lat * Math.PI / 180));
  for (let i = 0; i < n; i++) {
    const far = rnd() < 0.3 ? 2.4 : 1, la = lat + gauss() * sig * far, lo = lon + gauss() * sig * far * k;
    const [x, y] = proj([lo, la]);
    dots.push([+x.toFixed(1), +y.toFixed(1), +(0.4 + rnd() * 0.6).toFixed(2), i === 0 ? 1 : +(0.25 + rnd() * 0.6).toFixed(2)]);
  }
}
const html = `<!doctype html><body style="margin:0;background:#000"><canvas id="c" width="${W}" height="${H * 2}" style="display:block"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,${W},${H * 2});
x.fillStyle='#808080';x.fill(new Path2D(${JSON.stringify(gp(land))}));
x.fillStyle='#fff';x.fill(new Path2D(${JSON.stringify(gp(ru))}));
x.fillStyle='#000';x.fillRect(0,${H},${W},${H});
x.save();x.beginPath();x.rect(0,${H},${W},${H});x.clip();x.translate(0,${H});x.globalCompositeOperation='lighter';
for(const d of ${JSON.stringify(dots)}){x.fillStyle='rgba(255,255,255,'+d[3]+')';x.beginPath();x.arc(d[0],d[1],d[2],0,7);x.fill();
if(d[3]===1){const g=x.createRadialGradient(d[0],d[1],0,d[0],d[1],5);g.addColorStop(0,'rgba(255,255,255,.3)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.beginPath();x.arc(d[0],d[1],5,0,7);x.fill();}}
x.restore();</script>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H * 2 } });
await p.setContent(html);
await p.locator('#c').screenshot({ path: out });
await b.close();
console.log('готово', out, 'точек', dots.length);
