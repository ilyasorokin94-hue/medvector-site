/* МедВектор, главная: планета в блоке «Ваша клиника в любом городе».
   Города сменяются сами: название поднимается от горизонта и ложится по его дуге, в ту же секунду к городу приходит дуга из Петербурга и город вспыхивает.
   Шар, дуги и вспышки рисует видеокарта (WebGL без библиотек), названия стоят на отдельных прозрачных холстах. Всё считается от одних часов, поэтому слово и вспышка не расходятся.
   Подгружается из home.js, когда блок близко к экрану. Карты огней, рельефа и неба: assets/img/globe-*.webp (собирает _tools/gen-globe.mjs, там же источники).
   Пока блок за экраном или вкладка скрыта, кадры не рисуются. При отключённой анимации города не сменяются, а стоят списком под картой.
   Порядок обхода это порядок строк в src/_data/goroda.json: кольцо по стране, конец рядом с началом. Темп: data-step у figure */
(function () {
  'use strict';
  var fig = document.querySelector('[data-globe]');
  if (!fig || fig.__globe) return; fig.__globe = true;
  var stage = fig.querySelector('.gp__stage'), cv = fig.querySelector('.gp__cv');
  var hub = fig.querySelector('.gp__hub'), sky = fig.querySelector('.gp__sky'), marks = Array.prototype.slice.call(fig.querySelectorAll('[data-city]'));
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
  var cities = marks.map(function (b) { var lat = +b.getAttribute('data-lat'), lon = +b.getAttribute('data-lon'); return { lat: lat, lon: lon, v: vec(lat, lon), name: b.textContent.trim(), born: -1e9 }; });
  var N = cities.length;

  /* ---------- шейдеры ---------- */
  var ROT = 'uniform vec3 uR0, uR1, uR2; vec3 rot(vec3 v) { return vec3(dot(uR0, v), dot(uR1, v), dot(uR2, v)); }';
  var VS_QUAD = 'attribute vec2 aP; void main() { gl_Position = vec4(aP, 0., 1.); }';
  /* Земля ночью. uM: поворот из вида в карту (карта лежит в равновеликой проекции с центром над Россией, у полюса ничего не тянется) */
  var FS_BALL = 'precision highp float; uniform vec3 uM0, uM1, uM2, uSun, uHome; uniform vec2 uC, uRes; uniform vec4 uEx, uLabA, uName;' +
    'uniform float uRad, uOn, uWake, uTime, uDawn, uRich, uPx; uniform sampler2D uL, uG, uA, uS;' +
    'float sq(float x) { return x * x; } ' +
    'float lab(vec4 b) { vec2 q = (gl_FragCoord.xy - b.xy) / b.zw; return exp(-dot(q * q, q * q)); }' +
    'float rnd(vec2 v) { vec3 q = fract(vec3(v.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }' +
    'float star(vec2 v, float cell, float rare, float size) { vec2 i = floor(v / cell); float k = rnd(i + 5.1); if (k < rare) return 0.;' +
    '  vec2 c = vec2(rnd(i), rnd(i + 17.7)) * .7 + .15, q = v - (i + c) * cell; if (dot(q, q) > size * size * 7.) return 0.; float b = rnd(i + 31.3); return (.18 + .82 * b * b * b) * exp(-dot(q, q) / (size * size * (.45 + .75 * b))) * (.86 + .14 * sin(uTime * (.5 + b) + k * 40.)); }' +
    'void main() {' +
    '  vec2 p = (gl_FragCoord.xy - uC) / uRad; float d = length(p), h = max(d - 1., 0.); vec3 col; vec2 dir = p / max(d, 1e-4), s2 = normalize(uSun.xy);' +
    /* сколько рассвета в этом месте кромки */
    '  float sd = .5 + .5 * dot(dir, s2), lim = .19 + uDawn * (.50 * pow(sd, 9.) + .58 * pow(sd, 90.));' +
    '  float clear = 1. - .84 * lab(uLabA);' +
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
    '    float dh = distance(m, uHome), wake = 1., front = 0.; if (uWake < 1.6) { wake = smoothstep(uWake, uWake - .22, dh); front = exp(-sq((dh - uWake) / .05)); }' +
    '    float dim = (1. - .8 * day) * (1. - .72 * sky.g) * wake * clear;' +
    '    col *= mix(1., clear, .55);' +
    '    vec3 li = (vec3(.50, .78, 1.) * l * 1.5 + vec3(1.) * l * l * 1.1) * (1. + .6 * front) + vec3(.020, .200, .560) * halo * (1.15 + 1.2 * front);' +
    /* на маленьком шаре телефона огни сжимаются и тускнеют, поэтому там они ярче */
    '    col += li * dim * mix(2.1, 1.3, uRich);' +
    '    if (dh < .12) col += vec3(.05, .36, .85) * exp(-dh * dh / .0012) * .55;' +
    '    col *= mix(.0, 1., uOn);' +
    /* воздух: к кромке земля тонет в голубой дымке */
    '    float f = 1. - n.z; vec3 air = mix(vec3(.010, .085, .310), vec3(.22, .62, 1.), clamp(lim * 1.1, 0., 1.));' +
    '    col = mix(col, air * (.35 + 1.1 * lim), smoothstep(.50, 1., f) * .78); float f2 = f * f, f4 = f2 * f2, f8 = f4 * f4; col += air * f4 * f2 * f * (.35 + 1.5 * lim) + vec3(.75, .92, 1.) * f8 * f8 * f8 * f2 * lim * 1.3;' +
    '    col = mix(col, rim, smoothstep(1. - 2.2 / uRad, 1., d));' +
    '  } else {' +
    /* там, где стоит название, звёзды гаснут: буквы читаются без плашки */
    /* космос: размытая дымка Млечного Пути из картинки, звёзды считает сам шейдер, поэтому они резкие на любом экране */
    '    vec2 px = gl_FragCoord.xy / uPx; vec3 haze = texture2D(uS, vec2(px.x / 1360., (uRes.y / uPx - px.y) / 480.)).rgb;' +
    '    float dust = clamp(haze.b * 1.7, 0., 1.), nm = 1. - .9 * lab(uName), st = star(px, 15., .80 - .35 * dust, .55) * .75 + star(px + 7.3, 37., .50 - .2 * dust, .85) * 1.2 + star(px + 91., 170., .40, 1.4) * 2.4;' +
    '    col = vec3(.0015, .006, .024) + (haze * .72 + vec3(.78, .88, 1.) * st * nm) * (1. - exp(-h * 26.)) * (1. - .9 * clamp(lim - .17, 0., 1.)) * uOn + rim;' +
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
  /* uLv у каждого города: x сколько горит дуга, y докуда она дошла, z вспышка точки, w память о недавней вспышке */
  var VS_ARC = 'precision highp float; attribute vec3 aP, aA, aB, aK;' + ROT +
    'uniform vec2 uC, uRes; uniform float uRad, uHalf; uniform vec4 uLv[' + N + ']; varying vec3 vW; varying vec4 vK; varying float vGo;' +
    'void main() {' +
    '  vec3 w = rot(aP); vec4 lv = uLv[int(aK.z + .5)]; float on = lv.x; vGo = lv.y;' +
    '  vec2 dir = rot(aB).xy - rot(aA).xy; float l = length(dir); dir = l > 1e-6 ? dir / l : vec2(1., 0.);' +
    '  float half_ = uHalf * mix(.60 + .24 * fract(aK.z * .618), 2.3, step(.02, on));' +
    '  vec2 px = uC + w.xy * uRad + vec2(-dir.y, dir.x) * aK.x * half_;' +
    '  vW = w; vK = vec4(aK.x, aK.y, aK.z, on);' +
    '  gl_Position = vec4(px / uRes * 2. - 1., 0., 1.);' +
    '}';
  var FS_ARC = 'precision highp float; varying vec3 vW; varying vec4 vK; varying float vGo; uniform float uTime, uAll, uShow; uniform vec4 uLabA;' +
    'float sq(float x) { return x * x; } float lab(vec4 b) { vec2 q = (gl_FragCoord.xy - b.xy) / b.zw; return exp(-dot(q * q, q * q)); }' +
    'void main() {' +
    '  float behind = dot(vW.xy, vW.xy); if (vW.z < 0. && behind < 1.) discard;' +
    '  float x = vK.x, e = 1. - x * x, t = vK.y, on = vK.w, wide = step(.02, on);' +
    /* тихая дуга: тонкая нить, ярче у Петербурга и у города, раз в несколько секунд по ней проходит слабый свет */
    '  float h0 = fract(uTime * .11 + vK.z * .377), spark = exp(-sq((t - h0) / .07)) * uAll;' +
    '  float thin = exp(-x * x * mix(9., 60., wide)); vec3 dim = vec3(.16, .52, .98) * thin * (.17 + .24 * exp(-t * 3.2) + .28 * t * t + .36 * spark) * smoothstep(t - .08, t, uShow * 1.1 - .05);' +
    /* зажжённая: белая жила и голубое сияние, впереди бежит искра */
    '  float drawn = 1. - smoothstep(vGo - .015, vGo + .01, t), core = exp(-x * x * 95.), glow = exp(-x * x * 7.) * e;' +
    '  float tip = exp(-sq((t - vGo) / .05)) * (1. - step(.999, vGo)), k = drawn * (.75 + .35 * t) + tip * 2.4;' +
    '  vec3 lit = vec3(.80, .93, 1.) * core * k + vec3(.03, .34, .92) * glow * (drawn * .66 + tip * 1.2);' +
    '  vec3 c = (dim + lit * on) * smoothstep(0., .025, t) * smoothstep(1., .985, t) * smoothstep(-.12, .10, vW.z + max(0., behind - 1.) * 3.);' +
    '  gl_FragColor = vec4(c * (1. - .8 * lab(uLabA)), 1.);' +
    '}';
  /* точки городов: вспыхивают вместе с названием и ещё долго помнят вспышку, по карте тянется светлый след обхода */
  var VS_PT = 'precision highp float; attribute vec3 aP; attribute float aI;' + ROT +
    'uniform vec2 uC, uRes; uniform float uRad, uSize; uniform vec4 uLv[' + N + ']; varying float vHide; varying vec2 vLv; varying float vBig;' +
    'void main() { vec3 w = rot(aP); vHide = step(w.z, 0.); vLv = uLv[int(aI + .5)].zw; vBig = 1. + 2.1 * vLv.x + .25 * vLv.y;' +
    '  gl_Position = vec4((uC + w.xy * uRad) / uRes * 2. - 1., 0., 1.); gl_PointSize = uSize * vBig; }';
  var FS_PT = 'precision highp float; varying float vHide; varying vec2 vLv; varying float vBig; uniform float uShow; uniform vec4 uLabA;' +
    'float lab(vec4 b) { vec2 q = (gl_FragCoord.xy - b.xy) / b.zw; q *= q; return exp(-dot(q, q)); }' +
    'void main() { if (vHide > .5) discard; float d = length(gl_PointCoord - .5) * 2., dd = d * d;' +
    '  float dot_ = exp(-dd * 24. * vBig * mix(1., .55, vLv.x)), haze = exp(-dd * 5.) * (1. - d);' +
    '  gl_FragColor = vec4((vec3(.85, .95, 1.) * dot_ * (.62 + .5 * vLv.y + 1.6 * vLv.x) + vec3(.05, .38, .92) * haze * (.55 + .7 * vLv.y + .9 * vLv.x)) * uShow * (1. - .85 * lab(uLabA)), 1.); }';
  /* вспышка города на земле: загораются настоящие огни вокруг, расходится кольцо. То же кольцо, только тише, уходит из Петербурга */
  var VS_HIT = 'precision highp float; attribute vec2 aP;' + ROT +
    'uniform vec3 uV, uE, uN, uB0, uB1, uB2; uniform float uS, uRad; uniform vec2 uC, uRes; varying vec2 vD; varying vec3 vM;' +
    'void main() { vec3 q = uV + (uE * aP.x + uN * aP.y) * uS, w = rot(q); vD = aP * uS; vM = vec3(dot(uB0, q), dot(uB1, q), dot(uB2, q));' +
    '  gl_Position = vec4((uC + w.xy * uRad) / uRes * 2. - 1., 0., 1.); }';
  var FS_HIT = 'precision highp float; varying vec2 vD; varying vec3 vM; uniform vec4 uEx, uLabA; uniform float uHit, uRing, uBig, uAmp, uS; uniform sampler2D uL, uA; float sq(float x) { return x * x; } float lab(vec4 b) { vec2 q = (gl_FragCoord.xy - b.xy) / b.zw; return exp(-dot(q * q, q * q)); }' +
    'void main() { float d = length(vD), dd = d * d / (uBig * uBig); if (d > uS) discard;' +
    '  vec3 m = normalize(vM); vec2 q = m.xy * sqrt(2. / (1.02 + m.z)), uv = vec2(q.x - uEx.x, uEx.y - q.y) * uEx.zw; float l = texture2D(uL, uv).r, halo = texture2D(uA, uv).r; halo *= halo;' +
    '  float near = exp(-dd / .0016) * uHit, rr = uRing * .105 * uBig, ring = exp(-sq((d - rr) / (.0018 + .0045 * uRing) / uBig)) * sq(1. - uRing) * step(.001, uRing);' +
    '  vec3 c = ((vec3(.50, .78, 1.) * l * 1.5 + vec3(1.) * l * l * 1.1) * 1.9 * near + vec3(.02, .20, .56) * halo * 1.6 * near) * uAmp;' +
    '  c += vec3(.05, .42, .95) * exp(-dd / .0011) * .9 * uHit + vec3(.30, .70, 1.) * exp(-dd / .00016) * .8 * uHit + vec3(.45, .80, 1.) * ring * 1.25 * step(.001, uAmp);' +
    '  gl_FragColor = vec4((1. - exp(-c * 1.45)) * smoothstep(uS, uS * .8, d) * (1. - .85 * lab(uLabA)), 1.); }';
  /* кромка под названием: в секунду вспышки горизонт светлеет, буквы подсвечены снизу */
  var FS_RIM = 'precision highp float; uniform vec2 uC; uniform float uRad, uHit, uWide; float sq(float x) { return x * x; }' +
    'void main() { vec2 p = (gl_FragCoord.xy - uC) / uRad; float d = length(p), h = d - 1., up = max(h, 0.), a = exp(-sq(p.x / d / uWide));' +
    '  vec3 c = (vec3(.62, .86, 1.) * exp(-up * 190.) * .55 + vec3(.05, .42, 1.) * exp(-up * 34.) * .62 + vec3(.02, .16, .60) * exp(-up * 11.) * .34) * a * (h < 0. ? exp(h * 75.) : 1.);' +
    '  gl_FragColor = vec4(1. - exp(-c * uHit * 1.45), 1.); }';

  var compile = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  var program = function (vs, fs, names) {
    var p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}; names.forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return { p: p, u: u };
  };
  var ball, arc, pts, copy, burst, rim, quadBuf, arcBuf, ptBuf, arcCount = 0;
  var SEG = 56, STRIDE = 12;
  try {
    ball = program(VS_QUAD, FS_BALL, ['uM0', 'uM1', 'uM2', 'uSun', 'uHome', 'uC', 'uRes', 'uEx', 'uLabA', 'uName', 'uRad', 'uOn', 'uWake', 'uTime', 'uDawn', 'uRich', 'uPx', 'uL', 'uG', 'uA', 'uS']);
    arc = program(VS_ARC, FS_ARC, ['uR0', 'uR1', 'uR2', 'uC', 'uRes', 'uRad', 'uHalf', 'uLv', 'uTime', 'uAll', 'uShow', 'uLabA']);
    pts = program(VS_PT, FS_PT, ['uR0', 'uR1', 'uR2', 'uC', 'uRes', 'uRad', 'uSize', 'uLv', 'uShow', 'uLabA']);
    burst = program(VS_HIT, FS_HIT, ['uR0', 'uR1', 'uR2', 'uC', 'uRes', 'uRad', 'uV', 'uE', 'uN', 'uB0', 'uB1', 'uB2', 'uS', 'uEx', 'uHit', 'uRing', 'uBig', 'uAmp', 'uL', 'uA', 'uLabA']);
    rim = program(VS_QUAD, FS_RIM, ['uC', 'uRad', 'uHit', 'uWide']);
    copy = program(VS_QUAD, FS_COPY, ['uRes', 'uT']);
  } catch (e) { flat(); return; }

  quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  /* дуги: большой круг от Петербурга до города, приподнятый над шаром тем выше, чем дальше город */
  var LIFT = function (ang) { return 0.014 + 0.13 * (1 - Math.exp(-ang * 1.9)); };   // дальние дуги не поднимаются к названию
  (function () {
    var data = [], h = home.v;
    cities.forEach(function (c, ci) {
      var dotp = Math.max(-1, Math.min(1, h[0] * c.v[0] + h[1] * c.v[1] + h[2] * c.v[2])), ang = Math.acos(dotp), sn = Math.sin(ang) || 1e-6;
      var lift = LIFT(ang) * (0.84 + 0.34 * ((ci * 0.618) % 1)), pt = [];   // соседние дуги разной высоты, чтобы не слипались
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
  var W = 0, H = 0, dpr = 1, phone = false, R = 1, Rb = 1, cy0 = 0, fyPx = 0, elev = 0, sinE = 0, quality = 1;
  var hubP = hub.querySelector('p'), boxHub = null, upX = 0;
  var MID = { lat: 57.5, lon: 62 };   // куда смотрит камера
  /* насколько далеко от середины кадра (в долях радиуса) окажутся крайние точки, если смотреть на долготу lon: x самая левая, y самая правая */
  var all = [home].concat(cities), sides = function (lon) { var a = 0, b = 0; all.forEach(function (c) { var x = Math.cos(c.lat * RAD) * Math.sin((c.lon - lon) * RAD); a = Math.max(a, -x); b = Math.max(b, x); }); return { x: a, y: b }; };
  var EVEN = (function () { var a = 30, b = 105, m = 62; for (var i = 0; i < 24; i++) { m = (a + b) / 2; var s = sides(m); if (s.x < s.y) a = m; else b = m; } return { lon: m, k: sides(m).x }; })();   // отсюда все города видны разом
  var fs = 34, gap = 0, rName = 1, skyH = 1;
  var size = function () {
    var r = stage.getBoundingClientRect(); W = r.width; H = r.height; if (!W || !H) return;
    phone = matchMedia('(max-width: 660px)').matches;
    dpr = Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.5) * quality;
    var w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    /* над горизонтом небо под название: поле сверху, строка, зазор до кромки */
    var long = longest(); fs = parseFloat(getComputedStyle(sky).fontSize) || 34; fs = Math.min(fs, (W - (phone ? 32 : 80)) / long);   // самое длинное название помещается всегда
    var top = Math.round((phone ? 26 : 30) + fs * 1.02 + (gap = Math.round(fs * (phone ? 0.5 : 0.42))));
    /* шар больше окна: видна верхняя шапка. Камера стоит, поэтому Петербург и все города должны помещаться в кадр вместе */
    var half = W / 2 - (phone ? 17 : 40);
    Rb = Math.min(phone ? W * 1.72 : Math.max(H * 1.78, W * 0.74), half / EVEN.k);
    for (MID.lon = 62; MID.lon < EVEN.lon && sides(MID.lon).y * Rb > half;) MID.lon += 0.25;
    fyPx = top + (H - top) * (phone ? 0.5 : 0.47); cy0 = top + Rb; sinE = Math.min(0.98, (cy0 - fyPx) / Rb); elev = Math.asin(sinE); R = Rb;
    cur.lon = MID.lon + look.x; cur.lat = MID.lat + look.y;
    boxHub = null; rName = Rb + gap; skyH = top + Math.ceil(Rb - Math.sqrt(Math.max(0, Rb * Rb - W * W / 4))) + 2;
    var line = top - gap, half2 = long * fs / 2 + fs, sag = rName - Math.sqrt(Math.max(0, rName * rName - half2 * half2));   // строка, полширины холста и насколько дуга опускается к его краям
    pad.x = Math.floor(W / 2 - half2); pad.y = Math.floor(line - fs * 1.9); pad.w = Math.ceil(W / 2 + half2) - pad.x; pad.h = Math.ceil(line + sag + fs * 1.2) - pad.y; pad.k = Math.min(window.devicePixelRatio || 1, phone ? 3 : 2);
    layers.forEach(function (l) { l.fit(); });
    gl.viewport(0, 0, cv.width, cv.height);
  };

  /* ---------- названия: два слоя по очереди. Строка лежит на дуге, общей с горизонтом ----------
     Буквы стоят на прозрачном холсте по одной, сплошным цветом, вокруг самого длинного названия поле в целую букву.
     Не SVG с градиентом: Safari на айфоне красит такой текст через прямоугольник вокруг каждой буквы и срезает её край («Саратов» без конца «в») */
  var font = function (px) { return '600 ' + px.toFixed(2) + 'px ' + getComputedStyle(sky).fontFamily; };
  var ruler = document.createElement('canvas').getContext('2d'), SP = -0.005;   // промежуток между буквами, в долях кегля
  /* ширина строки и середина каждой буквы при кегле 1, с учётом пар вроде «Ту» */
  var spell = function (name) {
    ruler.font = font(100); var at = [], w = 0;
    for (var i = 0; i < name.length; i++) { var full = ruler.measureText(name.slice(0, i + 1)).width / 100 + SP * i, own = ruler.measureText(name[i]).width / 100; at.push(full - own / 2); w = full; }
    return { at: at, w: w };
  };
  var longest = function () { return Math.max.apply(0, cities.map(function (c) { return spell(c.name).w; })); };
  var pad = { x: 0, y: 0, w: 0, h: 0, k: 1 };   // холст названия: место в окне, размер, точек на пиксель
  var layers = [0, 1].map(function () {
    var el = document.createElement('div'), cvs = ['gp__halo', 'gp__word'].map(function (cls) { var c = document.createElement('canvas'); c.className = cls; el.appendChild(c); return c; });
    el.className = 'gp__name'; sky.appendChild(el);
    var halo = cvs[0], word = cvs[1];
    return { el: el, halo: halo, word: word, i: -1, wide: 0.3,
      set: function (i) {
        this.i = i; var name = cities[i].name, s = spell(name), k = pad.k, x = word.getContext('2d'), g = halo.getContext('2d'), w = word.width, h = word.height;
        el.setAttribute('data-name', name); this.wide = Math.max(0.12, s.w * fs / 2 / rName * 0.95); if (!w || !h) return;
        var cx = (W / 2 - pad.x) * k, cy = (cy0 - pad.y) * k, r = rName * k;
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
        x.font = font(fs * k); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
        for (var n = 0; n < name.length; n++) { var t = (s.at[n] - s.w / 2) * fs / rName; x.setTransform(Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), cx + r * Math.sin(t), cy - r * Math.cos(t)); x.fillText(name[n], 0, 0); }
        /* свет от кромки: красим весь холст разом, краска остаётся только на готовых буквах. Снизу голубые, кверху белые */
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-atop';
        var c = x.createRadialGradient(cx, cy, r - fs * k * 0.1, cx, cy, r + fs * k * 0.8); c.addColorStop(0, '#86ceff'); c.addColorStop(0.44, '#e6f5ff'); c.addColorStop(1, '#fff'); x.fillStyle = c; x.fillRect(0, 0, w, h);
        /* сияние: тень от готового слова */
        g.clearRect(0, 0, w, h); g.shadowColor = '#3aa6ff'; g.shadowBlur = fs * k * 0.42; g.drawImage(word, 0, 0);
      },
      fit: function () { cvs.forEach(function (c) { c.width = Math.round(pad.w * pad.k); c.height = Math.round(pad.h * pad.k); c.style.cssText = 'left:' + pad.x + 'px;top:' + pad.y + 'px;width:' + pad.w + 'px;height:' + pad.h + 'px'; }); if (this.i >= 0) this.set(this.i); } };
  });

  /* вращение: сначала долгота точки внимания к зрителю, потом наклон, чтобы её широта встала на нужную высоту */
  var R0 = [1, 0, 0], R1 = [0, 1, 0], R2 = [0, 0, 1];
  var setRot = function (lat, lon) {
    var cl = Math.cos(lon * RAD), sl = Math.sin(lon * RAD), t = elev - lat * RAD, ct = Math.cos(t), st = Math.sin(t);
    R0 = [cl, 0, -sl]; R1 = [sl * st, ct, cl * st]; R2 = [sl * ct, -st, cl * ct];
  };
  var proj = function (v, cy) { return { x: W / 2 + R * (R0[0] * v[0] + R0[1] * v[1] + R0[2] * v[2]), y: cy - R * (R1[0] * v[0] + R1[1] * v[1] + R1[2] * v[2]), z: R2[0] * v[0] + R2[1] * v[1] + R2[2] * v[2] }; };

  /* ---------- состояние ---------- */
  var cur = { lat: MID.lat, lon: MID.lon }, vel = { lat: 0, lon: 0 }, look = { x: 0, y: 0 };   // шар чуть поворачивается вслед за мышью
  var act = -1, front = 0, began = false, slow = 0, frames = 0, odd = 0, cyNow = 0;
  var rise = reduce ? 1 : 0, last = 0, clock = 0, raf = 0, seen = false, shown = !document.hidden, lost = false, posed = false;
  var extra = 3;   // при отключённой анимации рисуем три кадра подряд и стоим: одиночный кадр Safari может не показать, окно остаётся чёрным
  var clamp = function (x) { return Math.max(0, Math.min(1, x)); }, soft = function (x) { x = clamp(x); return x * x * (3 - 2 * x); };

  /* ---------- один город, мс от начала его очереди ----------
     0 из Петербурга выходит дуга, прежнее название уходит вверх, за ним поднимается новое; HIT дуга дошла, город вспыхнул, название встало на место; STEP очередь следующего */
  var STEP = opt('step', 2000), HIT = Math.min(560, STEP * 0.3);
  var go = function (age) { var x = clamp(age / HIT); return x * x * (2 - x); };
  var lit = function (age) { return age < 0 ? 0 : age < STEP ? 1 : Math.exp(-(age - STEP) / 300) - 0.02; };
  var hit = function (age) { return age < HIT - 70 ? 0 : soft((age - HIT + 70) / 130) * (0.5 + 0.5 * (1 - soft((age - HIT - 90) / 420))) * (age < STEP ? 1 : Math.exp(-(age - STEP) / 240)); };
  var ember = function (age) { return age < HIT ? 0 : Math.exp(-(age - HIT) / (STEP * 6.7)); };
  var ring = function (age) { return clamp((age - HIT) / 1400); };

  var next = function () {
    act = (act + 1) % N; cities[act].born = act0 = act0 + STEP > clock - 400 ? act0 + STEP : clock;   // от часов, а не от кадра: темп ровный и на слабом телефоне
    front ^= 1; layers[front].set(act);
  }, act0 = 0;
  /* прозрачность и сдвиг: эти свойства меняет видеокарта, страница не пересчитывается */
  var words = function () {
    layers.forEach(function (l) {
      if (l.i < 0) return; var age = clock - cities[l.i].born, a = clamp((age - 200) / (HIT - 200)), e = 1 - Math.pow(1 - a, 3), b = clamp((age - STEP) / 260);
      var y = (1 - e) * gap * 0.5 - b * b * fs * 0.2, o = clamp(a * 2) * (1 - b) * (1 - b);   // ход короче зазора до кромки: слово всегда видно целиком, маска не нужна
      l.el.style.transform = 'translate3d(0,' + y.toFixed(1) + 'px,0)'; l.el.style.opacity = o.toFixed(3); l.halo.style.opacity = (0.45 + 0.55 * hit(age)).toFixed(3);
    });
  };

  var bind = function (pr, cy) {
    gl.useProgram(pr.p);
    gl.uniform3fv(pr.u.uR0, R0); gl.uniform3fv(pr.u.uR1, R1); gl.uniform3fv(pr.u.uR2, R2);
    gl.uniform2f(pr.u.uC, W / 2 * dpr, (H - cy) * dpr); gl.uniform1f(pr.u.uRad, R * dpr);
    if (pr.u.uRes) gl.uniform2f(pr.u.uRes, cv.width, cv.height);
  };
  var attr = function (pr, name, n, stride, off) { var l = gl.getAttribLocation(pr.p, name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, off * 4); };
  /* под подписью Петербурга огни стихают: текст читается без плашки */
  var box = function (pEl) { return { x: pEl.offsetLeft + pEl.offsetWidth / 2, y: pEl.offsetTop + pEl.offsetHeight / 2, w: pEl.offsetWidth / 2, h: pEl.offsetHeight / 2 }; };
  var quiet = function (u, p, b) { if (!b) gl.uniform4f(u, -9999, -9999, 1, 1); else gl.uniform4f(u, (p.x + b.x) * dpr, (H - p.y - b.y) * dpr, (b.w + 30) * dpr, (b.h + 24) * dpr); };

  /* запас: снимок неподвижной планеты. Полоса за полосой он тихо обновляется, чтобы плыли облака и мерцали звёзды. Вспышки, дуги и точки ложатся поверх */
  var still = false, spare = null, spareKey = '', strip = 0, STRIPS = 24, noSpare = false;
  var quad = function (pr) { gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); attr(pr, 'aP', 2, 2, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  var planet = function (key) {
    var w = cv.width, h = cv.height;
    if (noSpare || key !== spareKey) { quad(ball); spareKey = key; if (spare) spare.full = false; return false; }
    gl.activeTexture(gl.TEXTURE4);
    if (!spare) { spare = { t: gl.createTexture(), full: false }; gl.bindTexture(gl.TEXTURE_2D, spare.t);
      [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (o) { gl.texParameteri(gl.TEXTURE_2D, o[0], o[1]); }); }
    gl.bindTexture(gl.TEXTURE_2D, spare.t);
    if (!spare.full) { while (gl.getError()); quad(ball); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, w, h, 0); spare.full = true; if (gl.getError()) noSpare = true; return true; }
    gl.useProgram(copy.p); gl.uniform1i(copy.u.uT, 4); gl.uniform2f(copy.u.uRes, w, h); quad(copy); gl.useProgram(ball.p);
    var sh = Math.ceil(h / STRIPS), y = strip * sh, left2 = Math.min(sh, h - y); strip = (strip + 1) % STRIPS;
    if (left2 > 0) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, w, left2); quad(ball); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, y, 0, y, w, left2); gl.disable(gl.SCISSOR_TEST); }
    return true;
  };
  /* пятно света на земле у точки v */
  var flash = function (v, hit_, ring_, big, amp) {
    var l = Math.sqrt(v[0] * v[0] + v[2] * v[2]), e = [v[2] / l, 0, -v[0] / l], n = [v[1] * e[2], v[2] * e[0] - v[0] * e[2], -v[1] * e[0]], u = burst.u;
    gl.uniform3fv(u.uV, v); gl.uniform3fv(u.uE, e); gl.uniform3fv(u.uN, n); gl.uniform1f(u.uS, 0.13 * big); gl.uniform1f(u.uBig, big); gl.uniform1f(u.uHit, hit_); gl.uniform1f(u.uRing, ring_); gl.uniform1f(u.uAmp, amp); quad(burst);
  };

  var levels = new Float32Array(N * 4);
  var draw = function (now) {
    raf = 0; if (lost || !W) return;
    var age = clock - act0;
    /* на телефоне, когда название уже стоит, хватает половины кадров: бережём батарею */
    if (phone && !reduce && rise >= 1 && act >= 0 && age > HIT + 130 && age < STEP - 40 && !posed && (odd ^= 1) && seen && shown) { raf = requestAnimationFrame(draw); return; }
    var real = Math.max(0, now - (last || now)), dt = Math.min(160, real); last = Math.max(last, now);
    if (!reduce && mapOn && !posed) {
      clock += dt;
      if (began) rise = Math.min(1, rise + dt / 2200);
      /* камера стоит, за мышью идёт как на мягкой пружине */
      for (var left_ = dt / 1000; left_ > 0; left_ -= 0.016) { var h = Math.min(0.016, left_), w = 2.5;
        vel.lat += (w * w * (MID.lat + look.y - cur.lat) - 2 * w * vel.lat) * h; cur.lat += vel.lat * h;
        vel.lon += (w * w * (MID.lon + look.x - cur.lon) - 2 * w * vel.lon) * h; cur.lon += vel.lon * h; }
      if (Math.abs(vel.lat) + Math.abs(vel.lon) < 0.04 && Math.abs(MID.lat + look.y - cur.lat) + Math.abs(MID.lon + look.x - cur.lon) < 0.03) { cur.lat = MID.lat + look.y; cur.lon = MID.lon + look.x; vel.lat = vel.lon = 0; }
      if (rise > 0.8 && (act < 0 || clock - act0 >= STEP)) next();
      /* слабой видеокарте уменьшаем число точек, а не плавность */
      if (!still && rise > 0.15 && quality > 0.6 && ++frames > 6) { slow += real; var got = frames - 6; if (got === 30 || got > 5 && slow > 900) { if (slow / got > 27) { quality = Math.max(0.6, quality * (slow / got > 90 ? 0.6 : 0.78)); size(); } slow = frames = 0; } }
    }
    if (mapOn && mapFade < 1) mapFade = reduce ? 1 : Math.min(1, mapFade + dt / 700);
    var e = 1 - Math.pow(1 - rise, 3), dawn = soft((rise - 0.12) / 0.8), show = soft((rise - 0.45) / 0.55); R = Rb * (1 - (1 - e) * 0.05);
    var cy = fyPx + sinE * R + (1 - e) * H * 0.30; cyNow = cy;
    setRot(cur.lat, cur.lon + (1 - e) * -20);
    var ph = proj(home.v, cy);
    hub.style.transform = 'translate3d(' + ph.x.toFixed(1) + 'px,' + ph.y.toFixed(1) + 'px,0)'; hub.classList.toggle('is-on', show > 0.6);
    /* подпись Петербурга не выходит за левый край */
    var ux = Math.round(Math.max(-75, 14 - ph.x)); if (!phone && ux !== upX) { upX = ux; hub.style.setProperty('--ux', ux + 'px'); boxHub = null; }
    if (!boxHub) boxHub = box(hubP);
    if (!reduce) words();

    gl.disable(gl.BLEND);
    gl.useProgram(ball.p); var u = ball.u;
    var mv = function (loc, B) { gl.uniform3f(loc, dot3(R0, B), dot3(R1, B), dot3(R2, B)); };
    mv(u.uM0, bE); mv(u.uM1, bN); mv(u.uM2, bF);
    gl.uniform2f(u.uC, W / 2 * dpr, (H - cy) * dpr); gl.uniform2f(u.uRes, cv.width, cv.height); gl.uniform1f(u.uRad, R * dpr);
    var ex = function (loc) { gl.uniform4f(loc, EX.x0, EX.y1, 1 / (EX.x1 - EX.x0), 1 / (EX.y1 - EX.y0)); }; ex(u.uEx);
    var sx = 0.36, sy = Math.sqrt(1 - sx * sx), sz = 0.62 + (1 - dawn) * 0.5, sl = Math.sqrt(0.64 + sz * sz); gl.uniform3f(u.uSun, 0.8 * sx / sl, 0.8 * sy / sl, -sz / sl);
    gl.uniform3fv(u.uHome, homeM);
    gl.uniform1f(u.uOn, mapFade); gl.uniform1f(u.uWake, rise >= 1 ? 2 : soft((rise - 0.3) / 0.7) * 1.55); gl.uniform1f(u.uTime, clock / 1000); gl.uniform1f(u.uDawn, dawn); gl.uniform1f(u.uRich, phone ? 0 : 1); gl.uniform1f(u.uPx, dpr);
    var calm = function (loc) { quiet(loc, ph, show > 0.6 ? boxHub : null); }; calm(u.uLabA);
    gl.uniform4f(u.uName, W / 2 * dpr, (H - skyH * 0.5) * dpr, W * (phone ? 0.5 : 0.34) * dpr, skyH * 0.55 * dpr);
    gl.uniform1i(u.uL, 0); gl.uniform1i(u.uG, 1); gl.uniform1i(u.uA, 2); gl.uniform1i(u.uS, 3);
    still = planet([cur.lat, cur.lon, rise, mapFade, cv.width, cv.height, reduce ? now : 0, show > 0.6, boxHub.x, boxHub.w].join());

    cities.forEach(function (c, i) { var a = clock - c.born; levels[i * 4] = reduce ? 0.42 : Math.max(0, lit(a)); levels[i * 4 + 1] = reduce ? 1 : go(a); levels[i * 4 + 2] = reduce ? 0.12 : hit(a); levels[i * 4 + 3] = reduce ? 0.7 : ember(a); });
    gl.enable(gl.BLEND);
    if (!reduce && act >= 0) {
      /* свет складывается так же, как внутри шара: яркое не выгорает в белое пятно */
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      bind(burst, cy); ex(burst.u.uEx); calm(burst.u.uLabA); gl.uniform3fv(burst.u.uB0, bE); gl.uniform3fv(burst.u.uB1, bN); gl.uniform3fv(burst.u.uB2, bF); gl.uniform1i(burst.u.uL, 0); gl.uniform1i(burst.u.uA, 2);
      var big = phone ? 1.35 : 1.1, amp = phone ? 2.1 : 1.3;
      cities.forEach(function (c) { var a = clock - c.born, k = hit(a), q = ring(a); if (k > 0.01 || q > 0 && q < 1) flash(c.v, k, q, big, amp); });
      age = clock - act0; if (age < 900) flash(home.v, 0.35 * (1 - age / 900), age / 900, 0.72 * big, 0.001);
      var top = layers[front], k = hit(age), old = layers[front ^ 1]; if (age < HIT - 70 && old.i >= 0) { top = old; k = hit(age + STEP); }
      if (k > 0.01) {
        gl.useProgram(rim.p); gl.uniform2f(rim.u.uC, W / 2 * dpr, (H - cy) * dpr); gl.uniform1f(rim.u.uRad, R * dpr); gl.uniform1f(rim.u.uHit, k); gl.uniform1f(rim.u.uWide, top.wide);
        gl.enable(gl.SCISSOR_TEST); var low = Math.min(H, skyH + 24); gl.scissor(0, Math.floor((H - low) * dpr), cv.width, Math.ceil(low * dpr)); quad(rim); gl.disable(gl.SCISSOR_TEST);
      }
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    bind(arc, cy); calm(arc.u.uLabA); gl.uniform4fv(arc.u.uLv, levels); gl.uniform1f(arc.u.uHalf, (phone ? 5 : 7.5) * dpr); gl.uniform1f(arc.u.uShow, show); gl.uniform1f(arc.u.uTime, clock / 1000); gl.uniform1f(arc.u.uAll, reduce ? 0 : 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf); attr(arc, 'aP', 3, STRIDE, 0); attr(arc, 'aA', 3, STRIDE, 3); attr(arc, 'aB', 3, STRIDE, 6); attr(arc, 'aK', 3, STRIDE, 9);
    gl.drawArrays(gl.TRIANGLES, 0, arcCount);

    bind(pts, cy); calm(pts.u.uLabA); gl.uniform4fv(pts.u.uLv, levels); gl.uniform1f(pts.u.uSize, (phone ? 16 : 21) * dpr); gl.uniform1f(pts.u.uShow, show);
    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); attr(pts, 'aP', 3, 4, 0); attr(pts, 'aI', 1, 4, 3); gl.drawArrays(gl.POINTS, 0, N);

    if (mapOn && !fig.classList.contains('is-live')) fig.classList.add('is-live');
    if (!posed && seen && shown && (!reduce || --extra > 0)) raf = requestAnimationFrame(draw);
  };
  var kick = function () { if (!raf && seen && shown && !lost) { last = 0; extra = 3; raf = requestAnimationFrame(draw); } };
  var homeM = toMap(home.v);

  /* ---------- события ---------- */
  if (fine && !reduce) {
    stage.addEventListener('pointermove', function (e) { var r = stage.getBoundingClientRect(); look.x = ((e.clientX - r.left) / r.width - 0.5) * 5; look.y = (0.5 - (e.clientY - r.top) / r.height) * 2; });
    stage.addEventListener('pointerleave', function () { look.x = look.y = 0; });
  }
  cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; flat(); });
  document.addEventListener('visibilitychange', function () { shown = !document.hidden; kick(); });
  /* размер сменился: холст очистился, поэтому рисуем сразу, не дожидаясь следующего кадра. За экраном тоже, если планету уже видели: иначе первый кадр при возврате был бы чёрным */
  var onSize = function () { size(); if (raf) { cancelAnimationFrame(raf); raf = 0; } if ((seen || began) && shown && !lost) { odd = 1; extra = 3; draw(performance.now()); } };
  if ('ResizeObserver' in window) new ResizeObserver(onSize).observe(stage); else addEventListener('resize', onSize);
  if (reduce) fig.classList.add('is-calm');
  size();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { boxHub = null; });
  /* названия меряются и рисуются шрифтом сайта: пришёл шрифт, пересчитали */
  if (document.fonts && document.fonts.load) document.fonts.load(font(40), cities.map(function (c) { return c.name; }).join('')).then(function () { onSize(); }, function () {});
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { var x = es[es.length - 1]; seen = x.isIntersecting; if (x.intersectionRatio > 0.22) began = true; kick(); }, { threshold: [0, 0.24] }).observe(stage);
  else { seen = began = true; kick(); }
  /* для проверок: состояние, место города на экране и застывший кадр: город i через age мс от начала его очереди */
  fig.__gp = { pose: function (i, age) { posed = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } rise = mapFade = 1; clock += 1e6; act0 = clock - age; cities.forEach(function (c, k) { var back = (i - k + N) % N; c.born = back > N / 2 ? -1e9 : act0 - back * STEP; }); layers[front ^= 1].set((i - 1 + N) % N); layers[front ^= 1].set(act = i); last = 0; draw(performance.now()); },
    state: function () { return { act: act, name: act < 0 ? '' : cities[act].name, age: clock - act0, clock: clock, step: STEP, hit: act < 0 ? 0 : hit(clock - act0), rise: rise, quality: quality, map: mapOn, running: !!raf, lost: lost, still: still, spare: !noSpare }; },
    at: function (i) { return proj(cities[i].v, cyNow); }, home: function () { return proj(home.v, cyNow); }, along: function (i, t) { return proj(cities[i].path[Math.round(t * SEG)], cyNow); }, edge: function () { return { cy: cyNow, r: R }; } };
})();
