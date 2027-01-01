/* МедВектор, главная: планета в блоке «Ваш город».
   Шар, дуги и точки городов рисует видеокарта (WebGL без библиотек), подписи и кнопки обычные элементы.
   Подгружается из home.js, когда блок близко к экрану. Карты огней, рельефа и неба: assets/img/globe-*.webp (собирает _tools/gen-globe.mjs, там же источники).
   Пока блок за экраном или вкладка скрыта, кадры не рисуются. */
(function () {
  'use strict';
  var fig = document.querySelector('[data-globe]');
  if (!fig || fig.__globe) return; fig.__globe = true;
  var stage = fig.querySelector('.gp__stage'), cv = fig.querySelector('.gp__cv');
  var hub = fig.querySelector('.gp__hub'), tag = fig.querySelector('.gp__tag'), tagName = fig.querySelector('[data-gp-name]'), from = fig.querySelector('.gp__from');
  /* город это любой элемент с координатами: кнопка под шаром или строка скрытого списка. Настройки варианта лежат в data-атрибутах figure */
  var list = fig.querySelector('.gp__list'), marks = Array.prototype.slice.call(fig.querySelectorAll('[data-lat]'));
  var opt = function (n, d) { var v = fig.getAttribute('data-' + n); return v === null || v === '' ? d : +v; };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var flat = function () { fig.classList.remove('is-live'); fig.classList.add('is-flat'); };

  var gl = null, two = true, CTX = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
  try { gl = cv.getContext('webgl2', CTX); if (!gl) { two = false; gl = cv.getContext('webgl', CTX); } } catch (e) { gl = null; }
  if (!gl || !marks.length) { flat(); return; }

  var RAD = Math.PI / 180;
  var vec = function (lat, lon) { var c = Math.cos(lat * RAD); return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)]; };
  var home = { lat: +fig.getAttribute('data-lat'), lon: +fig.getAttribute('data-lon') }; home.v = vec(home.lat, home.lon);
  var cities = marks.map(function (b) { var lat = +b.getAttribute('data-lat'), lon = +b.getAttribute('data-lon'); return { el: b, lat: lat, lon: lon, v: vec(lat, lon), name: b.textContent.trim(), where: b.getAttribute('data-v') || '' }; });
  var N = cities.length;
  /* по очереди города идут с запада на восток, чтобы шар не дёргался туда и обратно */
  var tour = cities.map(function (c, i) { return i; }).sort(function (a, b) { return cities[a].lon - cities[b].lon; });

  /* ---------- шейдеры ---------- */
  var ROT = 'uniform vec3 uR0, uR1, uR2; vec3 rot(vec3 v) { return vec3(dot(uR0, v), dot(uR1, v), dot(uR2, v)); }';
  var VS_QUAD = 'attribute vec2 aP; void main() { gl_Position = vec4(aP, 0., 1.); }';
  /* Земля ночью. uM: поворот из вида в карту (карта лежит в равновеликой проекции с центром над Россией, у полюса ничего не тянется) */
  var FS_BALL = 'precision highp float; uniform vec3 uM0, uM1, uM2, uSun, uHome, uCity, uTr; uniform vec2 uC, uRes, uArc; uniform vec4 uEx, uLabA, uLabB;' +
    'uniform float uRad, uOn, uWake, uTime, uHit, uRing, uPulse, uDawn, uRich, uPx; uniform sampler2D uL, uG, uA, uS;' +
    'float sq(float x) { return x * x; } ' +
    'float lab(vec4 b) { vec2 q = (gl_FragCoord.xy - b.xy) / b.zw; return exp(-dot(q * q, q * q)); }' +
    'float rnd(vec2 v) { vec3 q = fract(vec3(v.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }' +
    'float star(vec2 v, float cell, float rare, float size) { vec2 i = floor(v / cell); float k = rnd(i + 5.1); if (k < rare) return 0.;' +
    '  vec2 c = vec2(rnd(i), rnd(i + 17.7)) * .7 + .15, q = v - (i + c) * cell; if (dot(q, q) > size * size * 7.) return 0.; float b = rnd(i + 31.3); return (.18 + .82 * b * b * b) * exp(-dot(q, q) / (size * size * (.45 + .75 * b))) * (.86 + .14 * sin(uTime * (.5 + b) + k * 40.)); }' +
    'void main() {' +
    '  vec2 p = (gl_FragCoord.xy - uC) / uRad; float d = length(p), h = max(d - 1., 0.); vec3 col; vec2 dir = p / max(d, 1e-4), s2 = normalize(uSun.xy);' +
    /* сколько рассвета в этом месте кромки */
    '  float sd = .5 + .5 * dot(dir, s2), lim = .19 + uDawn * (.50 * pow(sd, 9.) + .58 * pow(sd, 90.));' +
    '  float clear = 1. - .84 * max(lab(uLabA), lab(uLabB));' +
    '  vec3 rim = vec3(0.); if (d > 1. - 3. / uRad) rim = (vec3(.80, .94, 1.) * exp(-h * 210.) * 1.3 + vec3(.07, .46, 1.) * exp(-h * 52.) * .95 + vec3(.015, .14, .50) * exp(-h * 15.) * .62) * lim + vec3(.01, .08, .30) * exp(-h * 30.) * .35;' +
    '  if (d < 1.) {' +
    '    vec3 n = vec3(p, sqrt(1. - d * d)), m = vec3(dot(uM0, n), dot(uM1, n), dot(uM2, n));' +
    '    vec2 q = m.xy * sqrt(2. / (1.02 + m.z)), uv = vec2(q.x - uEx.x, uEx.y - q.y) * uEx.zw;' +
    '    float ins = smoothstep(0., .05, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)));' +
    '    float g = mix(.2, texture2D(uG, uv).r, ins), l = texture2D(uL, uv).r * ins; vec3 sky = texture2D(uA, uv + n.xy * .010 + vec2(uTime * .00016, 0.)).rgb * ins;' +
    '    float halo = texture2D(uA, uv).r * ins; halo *= halo;' +
    '    float land = smoothstep(.29, .37, g), tone = clamp((g - .34) / .66, 0., 1.), moon = clamp(dot(n, vec3(-.42, .36, .83)), 0., 1.);' +
    '    float s = dot(n, uSun), day = smoothstep(.34, .92, s) * uDawn * .74;' +
    /* вода: глубина дна и холодный отблеск луны; суша: рельеф */
    '    float m2 = moon * moon; vec3 sea = mix(vec3(.002, .010, .040), vec3(.010, .060, .190), smoothstep(.08, .30, g)) + vec3(.03, .12, .30) * m2 * m2 * m2 * m2 * m2 * m2 * m2 * .55;' +
    '    vec3 soil = mix(vec3(.009, .042, .150), vec3(.095, .310, .740), tone * (.55 + 1.25 * tone));' +
    '    soil *= mix(2.15, 1.55, uRich); col = mix(sea, soil, land) * mix(.66 + .62 * moon, .50 + .80 * moon, uRich);' +
    '    col += vec3(.030, .130, .300) * exp(-sq((g - .335) / .022)) * ins * mix(.95, .68, uRich) * (.5 + .5 * moon);' +
    '    col += mix(vec3(.02, .13, .36), vec3(.26, .56, .95) * (.25 + 1.5 * tone), land) * day;' +
    /* облака тонкие: ночью едва видны, у рассвета белеют */
    '    float c = sky.g * sky.g * 1.25 + sky.g * .12; if (uRich > .5) { float cs = texture2D(uA, uv + vec2(.006, .008)).g; col *= 1. - .5 * cs * cs; }' +
    '    col = mix(col, vec3(.16, .30, .62) * (.25 + .55 * moon) + vec3(.62, .84, 1.) * day * 1.15, clamp(c * (.55 + .4 * day), 0., .9));' +
    /* огни просыпаются волной от Петербурга */
    '    float dh = distance(m, uHome), dc = distance(m, uCity), wake = 1., front = 0.; if (uWake < 1.6) { wake = smoothstep(uWake, uWake - .22, dh); front = exp(-sq((dh - uWake) / .05)); }' +
    '    float near = dc < .12 ? exp(-dc * dc / .0016) * uHit : 0.;' +
    '    float dim = (1. - .8 * day) * (1. - .72 * sky.g) * wake * clear;' +
    '    col *= mix(1., clear, .55);' +
    '    vec3 li = (vec3(.50, .78, 1.) * l * 1.5 + vec3(1.) * l * l * 1.1) * (1. + 1.6 * near + .6 * front) + vec3(.020, .200, .560) * halo * (1.15 + 1.4 * near + 1.2 * front);' +
    /* на маленьком шаре телефона огни сжимаются и тускнеют, поэтому там они ярче */
    '    col += li * dim * mix(2.1, 1.3, uRich);' +
    /* след дуги на земле, вспышка города и расходящееся кольцо, импульс из Петербурга */
    '    float tr = abs(dot(m, uTr)); if (tr < .025) { float gt = exp(-sq(tr / .0075)) * smoothstep(uArc.x, uArc.x + .004, dot(m, uHome)) * smoothstep(uArc.x, uArc.x + .004, dot(m, uCity)) * step(dh, uArc.y);' +
    '    col += vec3(.02, .22, .55) * gt * .8 * (exp(-dh * 9.) + exp(-dc * 9.)); }' +
    '    if (dc < .14) { float rr = uRing * .105, ring = exp(-sq((dc - rr) / (.0018 + .004 * uRing))) * (1. - uRing) * (1. - uRing) * step(.001, uRing);' +
    '    col += (vec3(.05, .42, .95) * exp(-dc * dc / .0011) * .75 + vec3(.45, .80, 1.) * ring * 1.1) * uHit; }' +
    '    if (dh < .12) { float pr = uPulse * .075; col += vec3(.05, .36, .85) * exp(-dh * dh / .0012) * .55 + vec3(.35, .72, 1.) * exp(-sq((dh - pr) / .0022)) * (1. - uPulse) * (1. - uPulse) * .55; }' +
    '    col *= mix(.0, 1., uOn);' +
    /* воздух: к кромке земля тонет в голубой дымке */
    '    float f = 1. - n.z; vec3 air = mix(vec3(.010, .085, .310), vec3(.22, .62, 1.), clamp(lim * 1.1, 0., 1.));' +
    '    col = mix(col, air * (.35 + 1.1 * lim), smoothstep(.50, 1., f) * .78); float f2 = f * f, f4 = f2 * f2, f8 = f4 * f4; col += air * f4 * f2 * f * (.35 + 1.5 * lim) + vec3(.75, .92, 1.) * f8 * f8 * f8 * f2 * lim * 1.3;' +
    '    col = mix(col, rim, smoothstep(1. - 2.2 / uRad, 1., d));' +
    '  } else {' +
    /* космос: размытая дымка Млечного Пути из картинки, звёзды считает сам шейдер, поэтому они резкие на любом экране */
    '    vec2 px = gl_FragCoord.xy / uPx; vec3 haze = texture2D(uS, vec2(px.x / 1360., (uRes.y / uPx - px.y) / 480.)).rgb;' +
    '    float dust = clamp(haze.b * 1.7, 0., 1.), st = star(px, 15., .80 - .35 * dust, .55) * .75 + star(px + 7.3, 37., .50 - .2 * dust, .85) * 1.2 + star(px + 91., 170., .40, 1.4) * 2.4;' +
    '    col = vec3(.0015, .006, .024) + (haze * .72 + vec3(.78, .88, 1.) * st) * (1. - exp(-h * 26.)) * (1. - .9 * clamp(lim - .17, 0., 1.)) * uOn + rim;' +
    '  }' +
    /* солнце за кромкой: мягкое зарево без бликов */
    '  vec2 sp = p - s2 * .998; float sg = dot(sp, sp); if (sg < .16) col += uDawn * (vec3(.10, .42, .95) * exp(-sg / .020) * .34 + vec3(.75, .91, 1.) * exp(-sg / .0011) * .55);' +
    '  col = 1. - exp(-col * 1.45);' +
    /* мелкое зерно вместо полос на тёмных переходах */
    '  float gr = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); col += (gr - .5) / 200.;' +
    '  gl_FragColor = vec4(col, 1.);' +
    '}';
  /* камера стоит: кладём на экран готовый кадр, заново считаем только живые места */
  var FS_COPY = 'precision highp float; uniform vec2 uRes; uniform sampler2D uT; void main() { gl_FragColor = vec4(texture2D(uT, gl_FragCoord.xy / uRes).rgb, 1.); }';
  /* дуги: остальные тонкие и тихие, выбранная втрое шире и с бегущим светом */
  var VS_ARC = 'precision highp float; attribute vec3 aP, aA, aB, aK;' + ROT +
    'uniform vec2 uC, uRes; uniform float uRad, uHalf, uAct, uEvery; varying vec3 vW; varying vec4 vK;' +
    'void main() {' +
    '  vec3 w = rot(aP); float on = max(uEvery * .6, 1. - step(.5, abs(aK.z - uAct)));' +
    '  vec2 dir = rot(aB).xy - rot(aA).xy; float l = length(dir); dir = l > 1e-6 ? dir / l : vec2(1., 0.);' +
    '  float half_ = uHalf * mix(.60 + .24 * fract(aK.z * .618), 2.3, on);' +
    '  vec2 px = uC + w.xy * uRad + vec2(-dir.y, dir.x) * aK.x * half_;' +
    '  vW = w; vK = vec4(aK.x, aK.y, aK.z, on);' +
    '  gl_Position = vec4(px / uRes * 2. - 1., 0., 1.);' +
    '}';
  var FS_ARC = 'precision highp float; varying vec3 vW; varying vec4 vK; uniform float uProg, uTime, uAll, uRun, uEvery, uShow, uSgn, uAct; uniform vec4 uLabA, uLabB;' +
    'float sq(float x) { return x * x; } float lab(vec4 b) { vec2 q = (gl_FragCoord.xy - b.xy) / b.zw; return exp(-dot(q * q, q * q)); }' +
    'void main() {' +
    '  float behind = dot(vW.xy, vW.xy); if (vW.z < 0. && behind < 1.) discard;' +
    '  float x = vK.x, e = 1. - x * x, t = vK.y, on = vK.w;' +
    /* тихая дуга: тонкая нить, ярче у Петербурга, раз в несколько секунд по ней проходит слабый свет */
    '  float h0 = fract(uTime * .11 + vK.z * .377), spark = exp(-sq((t - h0) / .07)) * uAll;' +
    '  float thin = exp(-x * x * 9.); vec3 dim = vec3(.16, .52, .98) * thin * (.25 + .32 * exp(-t * 3.2) + .36 * t * t + .45 * spark) * smoothstep(t - .08, t, uShow * 1.1 - .05) * (1. - .15 * step(-.5, uAct) * (1. - uEvery) * uProg);' +
    /* выбранная: белая жила, голубое сияние, за импульсом тянется хвост */
    '  float drawn = 1. - smoothstep(uProg - .015, uProg + .01, t), core = exp(-x * x * 95.), glow = exp(-x * x * 7.) * e;' +
    '  float back = (uRun - t) * uSgn, head = uSgn > 0. ? uRun : 1. - uRun, tail = (back > 0. ? exp(-back * 7.) : exp(-sq(back / .012))) * step(.999, uProg) * uAll * (1. - uEvery) * smoothstep(0., .06, head) * smoothstep(1.14, 1., head);' +
    '  float tip = exp(-sq((t - uProg) / .035)) * (1. - step(.999, uProg));' +
    '  float k = drawn * .95 + tail * 1.5 + tip * 2.2;' +
    '  vec3 lit = vec3(.80, .93, 1.) * core * k + vec3(.03, .34, .92) * glow * (drawn * .66 + tail * .75 + tip * 1.2);' +
    '  vec3 c = mix(dim, lit, on) * smoothstep(0., .025, t) * smoothstep(1., .985, t) * smoothstep(-.12, .10, vW.z + max(0., behind - 1.) * 3.);' +
    '  gl_FragColor = vec4(c * (1. - .8 * max(lab(uLabA), lab(uLabB))), 1.);' +
    '}';
  var VS_PT = 'precision highp float; attribute vec3 aP; attribute float aI;' + ROT +
    'uniform vec2 uC, uRes; uniform float uRad, uSize, uAct, uTime, uFlash; varying float vOn; varying float vHide; varying float vHit;' +
    'void main() { vec3 w = rot(aP); vOn = 1. - step(.5, abs(aI - uAct)); vHide = step(w.z, 0.);' +
    '  vHit = uFlash * exp(-fract(uTime * .11 + aI * .377) * 14.);' +
    '  gl_Position = vec4((uC + w.xy * uRad) / uRes * 2. - 1., 0., 1.); gl_PointSize = uSize * (1. + 1.6 * vHit); }';
  var FS_PT = 'precision highp float; varying float vOn; varying float vHide; varying float vHit; uniform float uShow; uniform vec4 uLabA, uLabB;' +
    'float lab(vec4 b) { vec2 q = (gl_FragCoord.xy - b.xy) / b.zw; q *= q; return exp(-dot(q, q)); }' +
    'void main() { if (vHide > .5) discard; float d = length(gl_PointCoord - .5) * 2.;' +
    '  float dot_ = exp(-d * d * (26. + 40. * vHit)), haze = exp(-d * d * 5.) * (1. - d);' +
    '  gl_FragColor = vec4((vec3(.85, .95, 1.) * dot_ * .95 + vec3(.05, .38, .92) * haze * (.95 + 1.6 * vHit)) * (1. - vOn) * uShow * (1. - .85 * max(lab(uLabA), lab(uLabB))), 1.); }';

  var compile = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  var program = function (vs, fs, names) {
    var p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}; names.forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return { p: p, u: u };
  };
  var ball, arc, pts, copy, quadBuf, arcBuf, ptBuf, arcCount = 0;
  var SEG = 56, STRIDE = 12;
  try {
    ball = program(VS_QUAD, FS_BALL, ['uM0', 'uM1', 'uM2', 'uSun', 'uHome', 'uCity', 'uTr', 'uC', 'uRes', 'uArc', 'uEx', 'uLabA', 'uLabB', 'uRad', 'uOn', 'uWake', 'uTime', 'uHit', 'uRing', 'uPulse', 'uDawn', 'uRich', 'uPx', 'uL', 'uG', 'uA', 'uS']);
    arc = program(VS_ARC, FS_ARC, ['uR0', 'uR1', 'uR2', 'uC', 'uRes', 'uRad', 'uHalf', 'uAct', 'uProg', 'uTime', 'uAll', 'uRun', 'uEvery', 'uShow', 'uSgn', 'uLabA', 'uLabB']);
    pts = program(VS_PT, FS_PT, ['uR0', 'uR1', 'uR2', 'uC', 'uRes', 'uRad', 'uSize', 'uAct', 'uTime', 'uFlash', 'uShow', 'uLabA', 'uLabB']);
    copy = program(VS_QUAD, FS_COPY, ['uRes', 'uT']);
  } catch (e) { flat(); return; }

  quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  /* дуги: большой круг от Петербурга до города, приподнятый над шаром тем выше, чем дальше город */
  (function () {
    var data = [], h = home.v;
    cities.forEach(function (c, ci) {
      var dotp = Math.max(-1, Math.min(1, h[0] * c.v[0] + h[1] * c.v[1] + h[2] * c.v[2])), ang = Math.acos(dotp), sn = Math.sin(ang) || 1e-6;
      var lift = (0.014 + ang * 0.25) * (0.84 + 0.34 * ((ci * 0.618) % 1)), pt = [];   // соседние дуги разной высоты, чтобы не слипались
      for (var i = 0; i <= SEG; i++) {
        var t = i / SEG, ka = Math.sin((1 - t) * ang) / sn, kb = Math.sin(t * ang) / sn, r = 1.002 + lift * Math.sin(Math.PI * t);
        pt.push([(h[0] * ka + c.v[0] * kb) * r, (h[1] * ka + c.v[1] * kb) * r, (h[2] * ka + c.v[2] * kb) * r]);
      }
      c.path = pt;
      for (var j = 0; j < SEG; j++) [[j, -1], [j, 1], [j + 1, -1], [j + 1, -1], [j, 1], [j + 1, 1]].forEach(function (k) {
        var n = k[0]; data.push.apply(data, pt[n].concat(pt[Math.max(0, n - 1)], pt[Math.min(SEG, n + 1)], [k[1], n / SEG, ci]));
      });
    });
    arcCount = data.length / STRIDE;
    arcBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    var pd = []; cities.forEach(function (c, ci) { pd.push(c.v[0] * 1.003, c.v[1] * 1.003, c.v[2] * 1.003, ci); });
    ptBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pd), gl.STATIC_DRAW);
  })();

  /* ---------- карты: огни, рельеф, небо (размытое свечение и облака), космос. На телефон идут лёгкие ---------- */
  var EX = { x0: -0.86, x1: 0.86, y0: -0.56, y1: 0.70 }, CEN = { lat: 57.5, lon: 62 };   // рамка карты, как в _tools/gen-globe.mjs
  var bE = [Math.cos(CEN.lon * RAD), 0, -Math.sin(CEN.lon * RAD)], bF = vec(CEN.lat, CEN.lon), bN = [-Math.sin(CEN.lat * RAD) * Math.sin(CEN.lon * RAD), Math.cos(CEN.lat * RAD), -Math.sin(CEN.lat * RAD) * Math.cos(CEN.lon * RAD)];
  var dot3 = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
  var toMap = function (v) { return [dot3(bE, v), dot3(bN, v), dot3(bF, v)]; };
  var mapOn = 0, mapFade = 0, left = 4, small = innerWidth < 760 ? '-m' : '';
  var aniso = two && (gl.getExtension('EXT_texture_filter_anisotropic') || null);
  var me = document.currentScript || document.querySelector('script[src*="home-globe.js"]'), dirImg = ((me && me.src) || '').replace(/js\/home-globe\.js.*$/, 'img/');
  var ready = function () { if (--left || lost) return; mapOn = 1; last = 0; kick(); };
  ['globe-ogni' + small, 'globe-zemlya' + small, 'globe-nebo' + small, 'globe-kosmos'].forEach(function (name, unit) {
    var t = gl.createTexture(), im = new Image(), fmt = unit < 2 ? gl.LUMINANCE : gl.RGB;
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0]));
    im.onload = function () {
      if (lost) return;
      try {
        gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, fmt, fmt, gl.UNSIGNED_BYTE, im);
        if (two && unit < 2) { gl.generateMipmap(gl.TEXTURE_2D); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, two && unit < 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      } catch (e) { /* без этой карты шар темнее, дуги и подписи работают */ }
      ready();
    };
    im.onerror = ready; im.decoding = 'async'; im.src = dirImg + name + '.webp';
  });

  /* ---------- размеры и вид ---------- */
  var W = 0, H = 0, dpr = 1, phone = false, R = 1, Rb = 1, cy0 = 0, fyPx = 0, elev = 0, sinE = 0, quality = 1, SHARP = fig.hasAttribute('data-sharp');
  var hubP = hub.querySelector('p'), tagP = tag.querySelector('p'), boxHub = null, boxTag = null, boxFrom = null, upX = 0;
  var size = function () {
    var r = stage.getBoundingClientRect(); W = r.width; H = r.height; if (!W || !H) return;
    phone = matchMedia('(max-width: 660px)').matches;
    dpr = Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.5) * quality;
    var w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    /* шар больше окна: видна верхняя шапка. Точка внимания стоит на высоте fy окна */
    Rb = phone ? W * opt('r-phone', 1.72) : Math.max(H * opt('r', 1.78), W * 0.74);
    var top = H * (phone ? opt('top-phone', 0.11) : opt('top', 0.115)); fyPx = H * (phone ? opt('fy-phone', 0.47) : opt('fy', 0.5));
    cy0 = top + Rb; sinE = Math.min(0.98, (cy0 - fyPx) / Rb); elev = Math.asin(sinE); R = Rb;
    boxHub = boxTag = null;
    gl.viewport(0, 0, cv.width, cv.height);
  };

  /* вращение: сначала долгота точки внимания к зрителю, потом наклон, чтобы её широта встала на нужную высоту */
  var R0 = [1, 0, 0], R1 = [0, 1, 0], R2 = [0, 0, 1];
  var setRot = function (lat, lon) {
    var cl = Math.cos(lon * RAD), sl = Math.sin(lon * RAD), t = elev - lat * RAD, ct = Math.cos(t), st = Math.sin(t);
    R0 = [cl, 0, -sl]; R1 = [sl * st, ct, cl * st]; R2 = [sl * ct, -st, cl * ct];
  };
  var proj = function (v, cy) { return { x: W / 2 + R * (R0[0] * v[0] + R0[1] * v[1] + R0[2] * v[2]), y: cy - R * (R1[0] * v[0] + R1[1] * v[1] + R1[2] * v[2]), z: R2[0] * v[0] + R2[1] * v[1] + R2[2] * v[2] }; };

  /* ---------- состояние ---------- */
  var MID = { lat: 57.5, lon: 62 };            // середина всех городов: на компьютере шар от неё почти не уходит
  /* act: номер города, -1 когда не выбран ни один (Петербург или «другой город»); every: горят сразу все дуги */
  var act = -1, every = 0, prog = reduce ? 1 : 0, cur = { lat: MID.lat, lon: MID.lon }, tgt = { lat: MID.lat, lon: MID.lon };
  var vel = { lat: 0, lon: 0, z: 0 }, zoom = 1, hit = reduce ? 1 : 0, runT = 0, began = false, slow = 0, frames = 0, odd = 0;
  var over = false, look = { x: 0, y: 0 };                   // шар чуть поворачивается вслед за мышью
  var rise = reduce ? 1 : 0, hold = 0, since = 0, last = 0, clock = 0, raf = 0, seen = false, shown = !document.hidden, lost = false, picked = null;
  var STEP = opt('step', 4200), STICK = fig.hasAttribute('data-stick'), BOTH = fig.hasAttribute('data-both'), FLASH = opt('flash', 0.6);
  var aim = function () {
    if (act < 0) { tgt.lat = MID.lat; tgt.lon = phone ? home.lon + 12 : MID.lon; return; }
    var c = cities[act], k = phone ? 0.78 : opt('turn', 0.36), kh = phone ? 0.22 : 0;
    /* на телефоне шар поворачивается к городу, но Петербург старается оставить в кадре */
    tgt.lat = MID.lat + (c.lat - MID.lat) * k * 0.6 + (home.lat - MID.lat) * kh * 0.4;
    tgt.lon = MID.lon + (c.lon - MID.lon) * k + (home.lon - MID.lon) * kh;
    if (phone) tgt.lon = Math.max(home.lon + 9, Math.min(tgt.lon, c.lon + 4));
  };
  /* how: auto (сам по очереди), look (навели или дошли клавишей Tab), pick (человек выбрал). Вариант секции слушает событие gp:city */
  var go = function (i, how, all) {
    if (how === 'pick') { picked = { i: i, all: !!all }; hold = performance.now() + 9000; }
    if (how === 'look') hold = performance.now() + 9000;
    if (i !== act || every !== (all ? 1 : 0) || !tagName.textContent) {
      act = i; every = all ? 1 : 0; prog = hit = reduce ? 1 : 0; runT = since = 0; aim();
      if (i >= 0) { tagName.textContent = cities[i].name; boxTag = null; }
      if (reduce) { cur.lat = tgt.lat; cur.lon = tgt.lon; }
    }
    /* нажатой показываем кнопку города: обычно того, что сейчас на планете, а с data-stick только выбранного человеком */
    var on = STICK ? (picked && !picked.all ? picked.i : -1) : act;
    cities.forEach(function (c, k) { if (c.el.tagName !== 'BUTTON') return; c.el.setAttribute('aria-pressed', k === on ? 'true' : 'false'); c.el.classList.toggle('is-at', k === act); });
    if (how !== 'look' && list && i >= 0 && list.scrollWidth > list.clientWidth + 4) { var b = cities[i].el, room = list.clientWidth - b.offsetWidth, x = b.offsetLeft - list.offsetLeft - (list.clientWidth < 420 ? 0 : room / 2); /* слева лента начинается с целого названия, без пустоты */ var lefts = cities.filter(function (c) { return c.el.tagName === 'BUTTON'; }).map(function (c) { return c.el.offsetLeft - list.offsetLeft; }).filter(function (l) { return l <= x + 1; }); x = lefts.length ? Math.max.apply(null, lefts) : 0; try { list.scrollTo({ left: x, behavior: reduce ? 'auto' : 'smooth' }); } catch (e) { list.scrollLeft = x; } }
    fig.dispatchEvent(new CustomEvent('gp:city', { detail: { i: i, name: i < 0 ? '' : cities[i].name, where: i < 0 ? '' : cities[i].where, how: how, all: !!all } }));
    kick();
  };
  var next = function (d, how) { var k = tour.indexOf(act); go(tour[((k < 0 ? (d > 0 ? -1 : 0) : k) + d + N) % N], how); };

  var place = function (el, p, on) {
    el.style.transform = 'translate3d(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px,0)';
    el.classList.toggle('is-on', on && p.z > 0.05 && p.x > 8 && p.x < W - 8 && p.y > 8 && p.y < H - 8);
  };
  var bind = function (pr, cy) {
    gl.useProgram(pr.p);
    gl.uniform3fv(pr.u.uR0, R0); gl.uniform3fv(pr.u.uR1, R1); gl.uniform3fv(pr.u.uR2, R2);
    gl.uniform2f(pr.u.uC, W / 2 * dpr, (H - cy) * dpr); gl.uniform1f(pr.u.uRad, R * dpr);
    if (pr.u.uRes) gl.uniform2f(pr.u.uRes, cv.width, cv.height);
  };
  var attr = function (pr, name, n, stride, off) { var l = gl.getAttribLocation(pr.p, name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, off * 4); };

  /* место на дуге города i: t от 0 (Петербург) до 1 (город). По нему вариант секции ведёт значки работы */
  var cyNow = 0;
  var api = fig.__gp = { go: go, next: next, reduce: reduce, onframe: null, along: function (i, t) {
    var a = cities[i].path, f = Math.max(0, Math.min(1, t)) * SEG, n = Math.min(SEG - 1, Math.floor(f)), k = f - n, p = a[n], q = a[n + 1];
    return proj([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k], cyNow);
  } };

  /* выбранный город: его точка на карте, плоскость дуги и её концы */
  var homeM = toMap(home.v), cityM = [0, 0, -9], trM = [0, 0, 0], arcCos = 2, arcLen = 0, aimed = -2;
  var target = function () {
    if (aimed === act) return; aimed = act;
    if (act < 0) { cityM = [0, 0, -9]; trM = [0, 0, 0]; arcCos = 2; arcLen = 0; return; }
    var v = cities[act].v, h = home.v, x = [h[1] * v[2] - h[2] * v[1], h[2] * v[0] - h[0] * v[2], h[0] * v[1] - h[1] * v[0]], l = Math.sqrt(dot3(x, x)) || 1;
    cityM = toMap(v); trM = toMap([x[0] / l, x[1] / l, x[2] / l]); arcCos = dot3(h, v); arcLen = 2 * Math.sin(Math.acos(Math.min(1, arcCos)) / 2);
  };
  var soft = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  /* под подписью огни стихают: текст читается без плашки */
  var box = function (pEl) { return { x: pEl.offsetLeft + pEl.offsetWidth / 2, y: pEl.offsetTop + pEl.offsetHeight / 2, w: pEl.offsetWidth / 2, h: pEl.offsetHeight / 2 }; };
  var quiet = function (u, el, p, b, dx) {
    if (!b || !el.classList.contains('is-on')) { gl.uniform4f(u, -9999, -9999, 1, 1); return; }
    gl.uniform4f(u, (p.x + (dx === undefined ? b.x : dx)) * dpr, (H - p.y - b.y) * dpr, (b.w + 30) * dpr, (b.h + 24) * dpr);
  };

  /* запас: снимок неподвижной планеты. Полоса за полосой он тихо обновляется, чтобы плыли облака и мерцали звёзды */
  var still = false, spare = null, spareKey = '', strip = 0, STRIPS = 24, noSpare = false;
  var quad = function (pr) { gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); attr(pr, 'aP', 2, 2, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  var part = function (x, y, w, h) { gl.scissor(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h)); quad(ball); };
  var waves = function (a, b) { gl.uniform1f(ball.u.uRing, a); gl.uniform1f(ball.u.uPulse, b); };
  /* волна: квадрат вокруг точки ровно под её нынешний размер */
  var wave = function (p, r) { var k = R * (r + 0.014); if (p.z > 0 && p.x > -k && p.x < W + k) part((p.x - k) * dpr, (H - p.y - k) * dpr, 2 * k * dpr + 1, 2 * k * dpr + 1); };
  var planet = function (key, home_, city, ring, pulse) {
    var w = cv.width, h = cv.height;
    if (noSpare || key !== spareKey) { waves(ring, pulse); quad(ball); spareKey = key; if (spare) spare.full = false; return false; }
    gl.activeTexture(gl.TEXTURE4);
    if (!spare) { spare = { t: gl.createTexture(), full: false }; gl.bindTexture(gl.TEXTURE_2D, spare.t);
      [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (o) { gl.texParameteri(gl.TEXTURE_2D, o[0], o[1]); }); }
    gl.bindTexture(gl.TEXTURE_2D, spare.t);
    waves(0, 1);
    if (!spare.full) { while (gl.getError()); quad(ball); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, w, h, 0); spare.full = true; if (gl.getError()) noSpare = true; gl.enable(gl.SCISSOR_TEST); }
    else { gl.useProgram(copy.p); gl.uniform1i(copy.u.uT, 4); gl.uniform2f(copy.u.uRes, w, h); quad(copy); gl.useProgram(ball.p);
    gl.enable(gl.SCISSOR_TEST);
    var sh = Math.ceil(h / STRIPS), y = strip * sh, left2 = Math.min(sh, h - y); strip = (strip + 1) % STRIPS;
    if (left2 > 0) { part(0, y, w, left2); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, y, 0, y, w, left2); } }
    waves(ring, pulse); if (ring > 0.001 && ring < 0.9) wave(city, ring * 0.105); if (pulse < 0.9) wave(home_, pulse * 0.075);
    gl.disable(gl.SCISSOR_TEST);
    return true;
  };

  var draw = function (now) {
    raf = 0; if (lost || !W) return;
    /* на телефоне, когда камера стоит, хватает половины кадров: бережём батарею */
    if (phone && !reduce && rise >= 1 && prog >= 1 && Math.abs(vel.lon) + Math.abs(vel.lat) < 0.2 && (odd ^= 1) && seen && shown) { raf = requestAnimationFrame(draw); return; }
    var real = Math.max(0, now - (last || now)), dt = Math.min(64, real); last = Math.max(last, now);
    if (!reduce && mapOn) {
      clock += dt;
      if (began) rise = Math.min(1, rise + dt / 2600);
      if (rise > 0.62) { since += dt; prog = Math.min(1, prog + dt / 1250); if (prog >= 1) { hit = Math.min(1, hit + dt / 420); runT += dt; } }
      /* камера как на мягкой пружине: трогается и останавливается без рывка */
      for (var left_ = dt / 1000; left_ > 0; left_ -= 0.016) { var h = Math.min(0.016, left_), w = phone ? 3.2 : 2.5;
        vel.lat += (w * w * (tgt.lat + look.y - cur.lat) - 2 * w * vel.lat) * h; cur.lat += vel.lat * h;
        vel.lon += (w * w * (tgt.lon + look.x - cur.lon) - 2 * w * vel.lon) * h; cur.lon += vel.lon * h;
        var zt = every || act < 0 ? 1 : picked ? opt('zoom', 1.05) : 1.02; vel.z += (w * w * (zt - zoom) - 2 * w * vel.z) * h; zoom += vel.z * h; }
      /* хвост пружины меньше трети точки: камеру ставим на место */
      if (Math.abs(vel.lat) + Math.abs(vel.lon) < 0.04 && Math.abs(vel.z) < 0.0006 && Math.abs(tgt.lat + look.y - cur.lat) + Math.abs(tgt.lon + look.x - cur.lon) < 0.03 && Math.abs(zt - zoom) < 0.0005) { cur.lat = tgt.lat + look.y; cur.lon = tgt.lon + look.x; zoom = zt; vel.lat = vel.lon = vel.z = 0; }
      if (since > STEP && now > hold && !over && !(STICK && picked)) next(1, 'auto');
      /* слабой видеокарте уменьшаем число точек, а не плавность */
      if (!SHARP && !still && rise > 0.15 && quality > 0.6 && ++frames > 6) { slow += real; var got = frames - 6; if (got === 30 || got > 5 && slow > 900) { if (slow / got > 27 * (phone ? 1.6 : 1)) { quality = Math.max(0.6, quality * (slow / got > 90 ? 0.6 : 0.78)); size(); } slow = frames = 0; } }
    }
    if (mapOn && mapFade < 1) mapFade = reduce ? 1 : Math.min(1, mapFade + dt / 700);
    target();
    var e = 1 - Math.pow(1 - rise, 3), dawn = soft((rise - 0.12) / 0.8), show = soft((rise - 0.45) / 0.55); R = Rb * (zoom - (1 - e) * 0.05);
    var cy = fyPx + sinE * R + (1 - e) * H * 0.30;
    setRot(cur.lat, cur.lon + (1 - e) * -20);
    var ph = proj(home.v, cy), pc = act < 0 ? { x: W * 2, y: 0, z: -1 } : proj(cities[act].v, cy), dx; cyNow = cy;
    place(hub, ph, show > 0.6); place(tag, pc, prog > 0.82);
    /* на телефоне подпись города стоит под точкой, а Петербурга над точкой: так они не налезают друг на друга */
    var hl = phone ? ph.x > W - 150 : ph.x > (boxHub ? boxHub.w * 2 : 150) + 24, tl = !phone && pc.x > W - 300;
    if (hub.classList.contains('is-left') !== hl) { hub.classList.toggle('is-left', hl); boxHub = null; }
    if (hub.classList.contains('is-up') !== (!phone && !hl)) { hub.classList.toggle('is-up', !phone && !hl); boxHub = null; }
    if (tag.classList.contains('is-left') !== tl) { tag.classList.toggle('is-left', tl); boxTag = null; }
    if (!phone && !hl) { var ux = Math.round(Math.max(-75, 14 - ph.x)); if (ux !== upX) { upX = ux; hub.style.setProperty('--ux', ux + 'px'); boxHub = null; } }
    if (!boxHub) boxHub = box(hubP); if (!boxTag && act >= 0) boxTag = box(tagP);
    if (phone && boxTag) { var mx = boxTag.w + 14; dx = Math.max(mx, Math.min(W - mx, pc.x)) - pc.x; tag.style.setProperty('--gx', dx.toFixed(0) + 'px'); }

    /* Петербург за левым краем: ищем, где дуга входит в окно, и ставим подпись над ней */
    var edge = null;
    if (from) {
      if (act >= 0 && ph.x <= 8 && show > 0.6) for (var q = 1; q <= 48; q++) { var ap = api.along(act, q / 48); if (ap.x >= 46) { edge = { x: 0, y: Math.max(12, Math.min(H - 190, ap.y - 40)) }; break; } }
      from.classList.toggle('is-on', !!edge);
      if (edge) { from.style.transform = 'translate3d(0,' + edge.y.toFixed(1) + 'px,0)'; if (!boxFrom) boxFrom = box(from); }
    }
    var b = runT * 0.00042, beat = b % 1, back = BOTH && Math.floor(b) % 2, run = back ? 1 - beat * 1.14 : beat * 1.14;
    gl.disable(gl.BLEND);
    gl.useProgram(ball.p); var u = ball.u;
    var mv = function (loc, B) { gl.uniform3f(loc, dot3(R0, B), dot3(R1, B), dot3(R2, B)); };
    mv(u.uM0, bE); mv(u.uM1, bN); mv(u.uM2, bF);
    gl.uniform2f(u.uC, W / 2 * dpr, (H - cy) * dpr); gl.uniform2f(u.uRes, cv.width, cv.height); gl.uniform1f(u.uRad, R * dpr);
    gl.uniform4f(u.uEx, EX.x0, EX.y1, 1 / (EX.x1 - EX.x0), 1 / (EX.y1 - EX.y0));
    var sx = opt('sun', 0.36), sy = Math.sqrt(1 - sx * sx), sz = 0.62 + (1 - dawn) * 0.5, sl = Math.sqrt(0.64 + sz * sz); gl.uniform3f(u.uSun, 0.8 * sx / sl, 0.8 * sy / sl, -sz / sl);
    gl.uniform3fv(u.uHome, homeM); gl.uniform3fv(u.uCity, cityM); gl.uniform3fv(u.uTr, trM); gl.uniform2f(u.uArc, arcCos, arcLen * prog + 0.002);
    gl.uniform1f(u.uOn, mapFade); gl.uniform1f(u.uWake, rise >= 1 ? 2 : soft((rise - 0.3) / 0.7) * 1.55); gl.uniform1f(u.uTime, clock / 1000); gl.uniform1f(u.uDawn, dawn); gl.uniform1f(u.uRich, phone ? 0 : 1); gl.uniform1f(u.uPx, dpr);
    gl.uniform1f(u.uHit, hit);
    var calm = function (u) { if (edge) quiet(u.uLabA, from, edge, boxFrom); else quiet(u.uLabA, hub, ph, boxHub); quiet(u.uLabB, tag, pc, boxTag, phone ? dx : undefined); }; calm(u);
    gl.uniform1i(u.uL, 0); gl.uniform1i(u.uG, 1); gl.uniform1i(u.uA, 2); gl.uniform1i(u.uS, 3);
    still = planet([cur.lat, cur.lon, zoom, rise, prog, hit, mapFade, act, cv.width, cv.height, reduce ? now : 0, edge && edge.y, hub.className, tag.className, boxHub && boxHub.x, boxTag && boxTag.x, boxTag && boxTag.w].join(), ph, pc, reduce || act < 0 ? 0 : beat, reduce || prog < 1 ? 1 : beat);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    bind(arc, cy); calm(arc.u); gl.uniform1f(arc.u.uHalf, (phone ? 5.5 : 7.5) * dpr); gl.uniform1f(arc.u.uAct, act); gl.uniform1f(arc.u.uProg, prog); gl.uniform1f(arc.u.uShow, show);
    gl.uniform1f(arc.u.uTime, clock / 1000); gl.uniform1f(arc.u.uAll, reduce ? 0 : 1); gl.uniform1f(arc.u.uEvery, every); gl.uniform1f(arc.u.uRun, run); gl.uniform1f(arc.u.uSgn, back ? -1 : 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf); attr(arc, 'aP', 3, STRIDE, 0); attr(arc, 'aA', 3, STRIDE, 3); attr(arc, 'aB', 3, STRIDE, 6); attr(arc, 'aK', 3, STRIDE, 9);
    gl.drawArrays(gl.TRIANGLES, 0, arcCount);

    bind(pts, cy); calm(pts.u); gl.uniform1f(pts.u.uSize, (phone ? 18 : 22) * dpr); gl.uniform1f(pts.u.uAct, act); gl.uniform1f(pts.u.uTime, clock / 1000); gl.uniform1f(pts.u.uFlash, reduce ? 0 : FLASH); gl.uniform1f(pts.u.uShow, show);
    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); attr(pts, 'aP', 3, 4, 0); attr(pts, 'aI', 1, 4, 3); gl.drawArrays(gl.POINTS, 0, N);

    if (api.onframe) api.onframe(since, act);
    if (mapOn && !fig.classList.contains('is-live')) fig.classList.add('is-live');
    if (!reduce && seen && shown) raf = requestAnimationFrame(draw);
  };
  var kick = function () { if (!raf && seen && shown && !lost) { last = 0; raf = requestAnimationFrame(draw); } };

  /* ---------- события ---------- */
  cities.forEach(function (c, i) {
    var b = c.el; if (b.tagName !== 'BUTTON') return;
    b.addEventListener('click', function () { go(i, 'pick'); });
    if (fine) b.addEventListener('pointerenter', function () { go(i, 'look'); });
    b.addEventListener('focus', function () { if (b.matches(':focus-visible')) go(i, 'look'); });
  });
  /* человек смотрит список: города сами не меняются. Увели мышь со списка: шар возвращается к выбранному городу */
  if (list) list.addEventListener('pointerdown', function () { hold = performance.now() + 9000; });
  if (list && fine) list.addEventListener('pointerenter', function () { over = true; });
  if (list) list.addEventListener('pointerleave', function () { over = false; since = Math.min(since, STEP * 0.5); if (picked && (picked.i !== act || picked.all !== !!every)) go(picked.i, 'look', picked.all); });
  Array.prototype.forEach.call(fig.querySelectorAll('[data-gp-step]'), function (b) { b.addEventListener('click', function () { next(+b.getAttribute('data-gp-step'), 'pick'); }); });
  /* огонь города можно нажать прямо на планете */
  var near = function (e) {
    var r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = -1, d = phone ? 30 : 26;
    cities.forEach(function (c, i) { var p = proj(c.v, cyNow), q = Math.sqrt((p.x - x) * (p.x - x) + (p.y - y) * (p.y - y)); if (p.z > 0 && q < d) { d = q; best = i; } });
    return best;
  };
  stage.addEventListener('click', function (e) { if (e.target.closest('button, a')) return; var i = near(e); if (i >= 0) go(i, 'pick'); });
  if (fine) {
    stage.addEventListener('pointermove', function (e) { cv.style.cursor = near(e) >= 0 ? 'pointer' : ''; var r = stage.getBoundingClientRect(); look.x = ((e.clientX - r.left) / r.width - 0.5) * 7; look.y = (0.5 - (e.clientY - r.top) / r.height) * 2.6; });
    stage.addEventListener('pointerleave', function () { look.x = look.y = 0; });
  }
  cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; flat(); });
  document.addEventListener('visibilitychange', function () { shown = !document.hidden; kick(); });
  /* размер сменился: холст очистился, поэтому рисуем сразу, не дожидаясь следующего кадра. За экраном тоже, если планету уже видели: иначе первый кадр при возврате был бы чёрным */
  var onSize = function () { size(); aim(); if (reduce) { cur.lat = tgt.lat; cur.lon = tgt.lon; } if (raf) { cancelAnimationFrame(raf); raf = 0; } if ((seen || began) && shown && !lost) { odd = 1; draw(performance.now()); } };
  if ('ResizeObserver' in window) new ResizeObserver(onSize).observe(stage); else addEventListener('resize', onSize);
  size(); act = -1; next(1, 'auto'); cur.lat = tgt.lat; cur.lon = tgt.lon;
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { var x = es[es.length - 1]; seen = x.isIntersecting; if (x.intersectionRatio > 0.22) began = true; kick(); }, { threshold: [0, 0.24] }).observe(stage);
  else { seen = began = true; kick(); }
  fig.__globeState = function () { return { act: act, prog: prog, lon: cur.lon, rise: rise, quality: quality, map: mapOn, running: !!raf, lost: lost, picked: picked, still: still, spare: !noSpare }; };
  fig.dispatchEvent(new CustomEvent('gp:ready'));
})();
