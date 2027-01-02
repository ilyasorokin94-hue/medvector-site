/* МедВектор, главная: планета в блоке «Города, с которыми мы работаем».
   Ночная Земля, на ней одинаково горят все города из списка: ни начала, ни центра, ни линий между ними.
   Города называются по очереди. Название встаёт на дугу горизонта над своим городом, туда же по кромке переходит рассвет, и в ту же секунду город разгорается.
   Шар и свет рисует видеокарта (WebGL без библиотек), названия стоят на отдельных прозрачных холстах. Всё считается от одних часов, поэтому слово, рассвет и вспышка не расходятся.
   Подгружается из home.js, когда блок близко к экрану. Карты огней, рельефа и неба: assets/img/globe-*.webp (собирает _tools/gen-globe.mjs, там же источники).
   Пока блок за экраном или вкладка скрыта, кадры не рисуются. При отключённой анимации города не сменяются, а стоят списком под картой.
   Список и порядок обхода: строки в src/_data/goroda.json. Порядок лучше держать кольцом по стране, чтобы конец был рядом с началом. Камера сама встаёт так, чтобы были видны все. Темп: data-step у figure */
(function () {
  'use strict';
  var fig = document.querySelector('[data-globe]');
  if (!fig || fig.__globe) return; fig.__globe = true;
  var stage = fig.querySelector('.gp__stage'), cv = fig.querySelector('.gp__cv');
  var sky = fig.querySelector('.gp__sky'), marks = Array.prototype.slice.call(fig.querySelectorAll('[data-city]'));
  var opt = function (n, d) { var v = fig.getAttribute('data-' + n); return v === null || v === '' ? d : +v; };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var flat = function () { fig.classList.remove('is-live'); fig.classList.add('is-flat'); };

  var gl = null, two = true, CTX = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
  try { gl = cv.getContext('webgl2', CTX); if (!gl) { two = false; gl = cv.getContext('webgl', CTX); } } catch (e) { gl = null; }
  if (!gl || !marks.length) { flat(); return; }

  var RAD = Math.PI / 180;
  var vec = function (lat, lon) { var c = Math.cos(lat * RAD); return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)]; };
  var dot3 = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
  var clamp = function (x) { return Math.max(0, Math.min(1, x)); }, soft = function (x) { x = clamp(x); return x * x * (3 - 2 * x); };
  /* рамка карт и базис их проекции, как в _tools/gen-globe.mjs */
  var EX = { x0: -0.86, x1: 0.86, y0: -0.56, y1: 0.70 }, CEN = { lat: 57.5, lon: 62 };
  var bE = [Math.cos(CEN.lon * RAD), 0, -Math.sin(CEN.lon * RAD)], bF = vec(CEN.lat, CEN.lon), bN = [-Math.sin(CEN.lat * RAD) * Math.sin(CEN.lon * RAD), Math.cos(CEN.lat * RAD), -Math.sin(CEN.lat * RAD) * Math.cos(CEN.lon * RAD)];
  var cities = marks.map(function (b) {
    var lat = +b.getAttribute('data-lat'), lon = +b.getAttribute('data-lon'), v = vec(lat, lon), l = Math.sqrt(v[0] * v[0] + v[2] * v[2]), e = [v[2] / l, 0, -v[0] / l];
    var m = [dot3(bE, v), dot3(bN, v), dot3(bF, v)], k = Math.sqrt(2 / (1 + m[2]));
    /* e и n: восток и север в этой точке, we: насколько город к востоку, uv: его место на карте огней */
    return { lat: lat, lon: lon, v: v, e: e, n: [v[1] * e[2], v[2] * e[0] - v[0] * e[2], -v[1] * e[0]], we: m[0], uv: [(m[0] * k - EX.x0) / (EX.x1 - EX.x0), (EX.y1 - m[1] * k) / (EX.y1 - EX.y0)], name: b.textContent.trim(), born: -1e9, t: 0 };
  });
  var N = cities.length;

  /* ---------- шейдеры ---------- */
  var VS_QUAD = 'attribute vec2 aP; void main() { gl_Position = vec4(aP, 0., 1.); }';
  /* точка земли в карту: равновеликая проекция с центром над Россией, у полюса ничего не тянется */
  var MAP = 'uniform vec4 uEx; vec2 map(vec3 m) { vec2 q = m.xy * sqrt(2. / max(.05, 1. + m.z)); return vec2(q.x - uEx.x, uEx.y - q.y) * uEx.zw; } float sq(float x) { return x * x; } ';
  /* свет огней: мелкие голубые, крупные белые */
  var LIGHT = 'vec3 light(float l) { return vec3(.40, .70, 1.) * l * 1.25 + vec3(1., .98, .95) * l * l * 2.; } ';
  /* Земля ночью. uM: поворот из вида в карту */
  var FS_BALL = 'precision highp float; uniform vec3 uM0, uM1, uM2; uniform vec2 uC, uRes, uBand;' + MAP + LIGHT +
    'uniform float uRad, uOn, uWake, uTime, uWind, uDawn, uRich, uPx; uniform sampler2D uL, uG, uA, uS;' +
    'float rnd(vec2 v) { vec3 q = fract(vec3(v.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }' +
    'float star(vec2 v, float cell, float rare, float size) { vec2 i = floor(v / cell); float k = rnd(i + 5.1); if (k < rare) return 0.;' +
    '  vec2 c = vec2(rnd(i), rnd(i + 17.7)) * .7 + .15, q = v - (i + c) * cell; if (dot(q, q) > size * size * 7.) return 0.; float b = rnd(i + 31.3); return (.18 + .82 * b * b * b) * exp(-dot(q, q) / (size * size * (.45 + .75 * b))) * (.86 + .14 * sin(uTime * (.5 + b) + k * 40.)); }' +
    'void main() {' +
    '  vec2 p = (gl_FragCoord.xy - uC) / uRad; float d = length(p), h = max(d - 1., 0.), lim = .13 + .13 * uDawn; vec3 col;' +
    '  vec3 rim = vec3(0.); if (d > 1. - 3. / uRad) rim = (vec3(.80, .94, 1.) * exp(-h * 210.) * 1.3 + vec3(.07, .46, 1.) * exp(-h * 52.) * .95 + vec3(.015, .14, .50) * exp(-h * 15.) * .62) * lim + vec3(.01, .08, .30) * exp(-h * 30.) * .35;' +
    '  if (d < 1.) {' +
    '    vec3 n = vec3(p, sqrt(1. - d * d)), m = vec3(dot(uM0, n), dot(uM1, n), dot(uM2, n)); vec2 uv = map(m);' +
    '    float ins = smoothstep(0., .05, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)));' +
    '    float g = mix(.2, texture2D(uG, uv).r, ins), l = texture2D(uL, uv).r * ins; vec3 sky = texture2D(uA, uv + n.xy * .010 + vec2(uWind, 0.)).rgb * ins;' +
    '    float halo = texture2D(uA, uv).r * ins; halo *= halo;' +
    '    float land = smoothstep(.29, .37, g), tone = clamp((g - .34) / .66, 0., 1.), moon = clamp(dot(n, vec3(-.42, .36, .83)), 0., 1.);' +
    /* вода: глубина дна и холодный отблеск луны; суша: рельеф */
    '    float m2 = moon * moon; vec3 sea = mix(vec3(.0010, .0045, .020), vec3(.004, .022, .078), smoothstep(.08, .30, g)) + vec3(.015, .07, .19) * m2 * m2 * m2 * m2 * m2 * m2 * m2 * .5;' +
    '    vec3 soil = mix(vec3(.0030, .014, .054), vec3(.070, .225, .540), tone * (.25 + 1.55 * tone));' +
    '    col = mix(sea, soil * mix(1.45, 1.15, uRich), land) * mix(.60 + .66 * moon, .42 + .88 * moon, uRich);' +
    '    col += vec3(.020, .090, .220) * exp(-sq((g - .335) / .020)) * ins * mix(.9, .6, uRich) * (.4 + .6 * moon);' +
    /* облака тонкие, над огнями подсвечены снизу */
    '    float c = sky.g * sky.g * 1.25 + sky.g * .12; if (uRich > .5) { float cs = texture2D(uA, uv + vec2(.006, .008)).g; col *= 1. - .5 * cs * cs; }' +
    '    col = mix(col, vec3(.16, .33, .70) * (.2 + .8 * moon) + vec3(.03, .20, .58) * halo * 1.4, clamp(c * .85, 0., .9));' +
    /* огни просыпаются волной с запада на восток */
    '    float wake = 1., front = 0.; if (uWake < 1.2) { wake = smoothstep(uWake, uWake - .30, m.x); front = exp(-sq((m.x - uWake + .10) / .07)); }' +
    '    float dim = (1. - .72 * sky.g) * wake;' +
    '    col += (light(l) * (.44 + 1.1 * front) + vec3(.012, .135, .420) * halo * (.85 + 1.3 * front)) * dim * mix(1.5, 1.15, uRich);' +
    '    col *= uOn;' +
    /* воздух: к кромке земля тонет в голубой дымке */
    '    float f = 1. - n.z; vec3 air = mix(vec3(.010, .085, .310), vec3(.22, .62, 1.), clamp(lim * 1.1, 0., 1.));' +
    '    col = mix(col, air * (.30 + .95 * lim), smoothstep(.52, 1., f) * .74); float f2 = f * f, f4 = f2 * f2, f8 = f4 * f4; col += air * f4 * f2 * f * (.35 + 1.5 * lim) + vec3(.75, .92, 1.) * f8 * f8 * f8 * f2 * lim * 1.3;' +
    '    col = mix(col, rim, smoothstep(1. - 2.2 / uRad, 1., d));' +
    '  } else {' +
    /* космос: размытая дымка Млечного Пути из картинки, звёзды считает сам шейдер, поэтому они резкие на любом экране. В полосе, где стоят названия, звёзды гаснут: буквы читаются без плашки */
    '    vec2 px = gl_FragCoord.xy / uPx; vec3 haze = texture2D(uS, vec2(px.x / 1360., (uRes.y / uPx - px.y) / 480.)).rgb;' +
    '    float dust = clamp(haze.b * 1.7, 0., 1.), nm = 1. - .86 * smoothstep(uBand.x * .3, uBand.x, h) * smoothstep(uBand.y * 1.25, uBand.y, h), st = star(px, 15., .80 - .35 * dust, .55) * .75 + star(px + 7.3, 37., .50 - .2 * dust, .85) * 1.2 + star(px + 91., 170., .40, 1.4) * 2.4;' +
    '    col = vec3(.0015, .006, .024) + (haze * .72 + vec3(.78, .88, 1.) * st * nm) * (1. - exp(-h * 26.)) * uOn + rim;' +
    '  }' +
    '  col = 1. - exp(-col * 1.45);' +
    /* мелкое зерно вместо полос на тёмных переходах */
    '  float gr = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); col += (gr - .5) / 200.;' +
    '  gl_FragColor = vec4(col, 1.);' +
    '}';
  /* камера стоит: кладём на экран готовый кадр, заново считаем только живые места */
  var FS_COPY = 'precision highp float; uniform vec2 uRes; uniform sampler2D uT; void main() { gl_FragColor = vec4(texture2D(uT, gl_FragCoord.xy / uRes).rgb, 1.); }';
  /* свет одного города. uLit: ровное горение, одинаковое у всех; uFl: разгорелся, его название в небе; uWv: волна, которая проходит по настоящим огням вокруг */
  var VS_CITY = 'precision highp float; attribute vec2 aP; uniform vec3 uR0, uR1, uR2, uV, uE, uN, uB0, uB1, uB2; uniform float uS, uRad; uniform vec2 uC, uRes; varying vec2 vD; varying vec3 vM;' +
    'void main() { vec3 q = uV + (uE * aP.x + uN * aP.y) * uS; vD = aP * uS; vM = vec3(dot(uB0, q), dot(uB1, q), dot(uB2, q));' +
    '  gl_Position = vec4((uC + vec2(dot(uR0, q), dot(uR1, q)) * uRad) / uRes * 2. - 1., 0., 1.); }';
  var FS_CITY = 'precision highp float; varying vec2 vD; varying vec3 vM;' + MAP + LIGHT + 'uniform vec2 uCen, uWv; uniform float uS, uK, uH, uSoft, uLit, uFl, uWind; uniform sampler2D uL, uG, uA;' +
    'void main() { float d = length(vD); if (d > uS) discard; vec2 uv = map(normalize(vM)); float x = d / uK, xx = x * x, y = d / uH, yy = y * y;' +
    /* у больших и малых городов огни разной силы, здесь они выравниваются: в списке все равны */
    '  float gain = clamp(.60 / (.10 + texture2D(uA, uCen).r), .75, 3.); vec3 li = light(texture2D(uL, uv).r) * gain;' +
    '  float near = exp(-xx / .00060), wide = exp(-yy / .0036), on = uLit + uFl * .8;' +
    '  vec3 c = li * (near * 1.9 + wide * .34 * uSoft) * on + vec3(.94, .98, 1.) * 2.2 / sq(1. + xx / .0000050) * on' +
    '    + (vec3(.06, .40, 1.) * exp(-y / .0090) * 1.15 + vec3(.02, .18, .66) * exp(-y / .026) * .50 * uSoft) * on;' +
    /* разгорелся: светлеет земля, облака и все огни вокруг */
    '  if (uFl > .004) { float g = texture2D(uG, uv).r, cl = texture2D(uA, uv + vec2(uWind, 0.)).g, tone = clamp((g - .34) / .66, 0., 1.), far = exp(-yy / .0052);' +
    '    c += uFl * (li * wide * 2. + vec3(.90, .97, 1.) * 3. / sq(1. + xx / .000022) + vec3(.40, .78, 1.) * exp(-y / .0110) * 1.5 + vec3(.03, .32, 1.) * exp(-y / .034) * .95 + mix(vec3(.003, .045, .15), vec3(.05, .24, .62) * (.30 + 1.7 * tone), smoothstep(.29, .37, g)) * far * 1.25 + vec3(.10, .36, .90) * cl * cl * far); }' +
    '  if (uWv.y > .004) c += li * exp(-sq((y - uWv.x) / .011)) * uWv.y * 2.6;' +
    '  gl_FragColor = vec4((1. - exp(-c * 1.45)) * smoothstep(uS, uS * .55, d), 1.); }';
  /* рассвет на кромке: стоит там, где название, и переходит вместе с ним */
  var FS_DAWN = 'precision highp float; uniform vec2 uC, uAz; uniform float uRad, uPow, uWide, uLow; float sq(float x) { return x * x; }' +
    'void main() { vec2 p = (gl_FragCoord.xy - uC) / uRad; float d = length(p), h = d - 1., up = max(h, 0.), cr = (p.x * uAz.y - p.y * uAz.x) / d, a = exp(-sq(cr / uWide)), b = exp(-sq(cr / uWide / .55));' +
    '  vec3 c = (vec3(.72, .90, 1.) * exp(-up * 190.) * (.35 * a + .75 * b) + vec3(.05, .42, 1.) * exp(-up * 36.) * (.45 * a + .35 * b) + vec3(.02, .16, .60) * exp(-up * 11.) * a * .42) * (h < 0. ? exp(h * 75.) : 1.);' +
    '  vec2 q = p - uAz * .998; float s = dot(q, q); c += vec3(.10, .42, .95) * exp(-s / .018) * .30 + vec3(.75, .91, 1.) * exp(-s / .0011) * .42;' +
    '  if (h < 0.) c += vec3(.03, .17, .48) * exp(h * 14.) * a * .6;' +
    '  gl_FragColor = vec4(1. - exp(-c * uPow * 1.45 * smoothstep(uLow, uLow + uRad * .075, gl_FragCoord.y)), 1.); }';

  var compile = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  var program = function (vs, fs, names) {
    var p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}; names.split(' ').forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return { p: p, u: u };
  };
  var ball, copy, city, dawn;
  try {
    ball = program(VS_QUAD, FS_BALL, 'uM0 uM1 uM2 uC uRes uBand uEx uRad uOn uWake uTime uWind uDawn uRich uPx uL uG uA uS');
    city = program(VS_CITY, FS_CITY, 'uR0 uR1 uR2 uV uE uN uB0 uB1 uB2 uS uRad uC uRes uEx uCen uWv uK uH uSoft uLit uFl uWind uL uG uA');
    dawn = program(VS_QUAD, FS_DAWN, 'uC uAz uRad uPow uWide uLow');
    copy = program(VS_QUAD, FS_COPY, 'uRes uT');
  } catch (e) { fig.__why = e.message; flat(); return; }

  /* все проходы рисуют один и тот же прямоугольник */
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var quad = function (pr) { gl.useProgram(pr.p); var l = pr.a === undefined ? pr.a = gl.getAttribLocation(pr.p, 'aP') : pr.a; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };

  /* ---------- карты: огни, рельеф, небо (размытое свечение и облака), космос. На телефон идут лёгкие ---------- */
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
      } catch (e) { /* без этой карты шар темнее, города и названия работают */ }
      ready();
    };
    im.onerror = ready; im.decoding = 'async'; im.src = dirImg + name + '.webp';
  });

  /* ---------- размеры и вид ---------- */
  var W = 0, H = 0, dpr = 1, phone = false, R = 1, Rb = 1, cy0 = 0, fyPx = 0, elev = 0, sinE = 0, quality = 1;
  /* насколько далеко от середины кадра (в долях радиуса) окажутся крайние города, если смотреть на долготу lon: x самый левый, y самый правый */
  var sides = function (lon) { var a = 0, b = 0; cities.forEach(function (c) { var x = Math.cos(c.lat * RAD) * Math.sin((c.lon - lon) * RAD); a = Math.max(a, -x); b = Math.max(b, x); }); return { x: a, y: b }; };
  var EVEN = (function () { var a = 20, b = 140, m = 62; for (var i = 0; i < 24; i++) { m = (a + b) / 2; var s = sides(m); if (s.x < s.y) a = m; else b = m; } return { lon: m, k: Math.max(0.02, sides(m).x) }; })();
  var MID = { lat: 57.5, lon: EVEN.lon };   // куда смотрит камера: отсюда слева и справа поровну
  var fs = 34, gap = 0, rName = 1, skyH = 1, side = 16;
  var size = function () {
    var r = stage.getBoundingClientRect(); W = r.width; H = r.height; if (!W || !H) return;
    phone = matchMedia('(max-width: 660px)').matches; side = phone ? 14 : 36;
    dpr = Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.5) * quality;
    var w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    /* над горизонтом небо под название: поле сверху, строка, зазор до кромки. Самое длинное название помещается всегда */
    fs = parseFloat(getComputedStyle(sky).fontSize) || 34; fs = Math.min(fs, (W - side * 2 - 6) / longest());
    var top = Math.round((phone ? 26 : 30) + fs * 1.02 + (gap = Math.round(fs * (phone ? 0.5 : 0.42))));
    if (reduce) top = phone ? 40 : 84;   // названий в небе нет, планета стоит выше и освобождает низ под список
    /* шар больше окна, видна верхняя шапка. Камера стоит, поэтому в кадр помещаются все города сразу */
    Rb = Math.min(W * (phone ? 1.72 : 1.3), (W / 2 - (phone ? 17 : Math.max(40, W * 0.088))) / EVEN.k);
    fyPx = top + (reduce ? phone ? W * 0.4 : (H - top) * 0.42 : (H - top) * 0.5); cy0 = top + Rb; sinE = Math.min(0.98, (cy0 - fyPx) / Rb); elev = Math.asin(sinE); R = Rb;
    cur.lon = MID.lon + look.x; cur.lat = MID.lat + look.y;
    rName = Rb + gap; skyH = top + Math.ceil(Rb - Math.sqrt(Math.max(0, Rb * Rb - W * W / 4))) + 2;
    places(); layers.forEach(function (l) { l.fit(); });
    gl.viewport(0, 0, cv.width, cv.height);
  };

  /* ---------- названия: два слоя по очереди. Строка лежит на дуге, общей с горизонтом, и стоит над своим городом ----------
     Буквы стоят на прозрачном холсте по одной, сплошным цветом, вокруг слова поле в целую букву.
     Не SVG с градиентом: Safari на айфоне красит такой текст через прямоугольник вокруг каждой буквы и срезает её край («Саратов» без конца «в») */
  var font = function (px) { return '600 ' + px.toFixed(2) + 'px ' + getComputedStyle(sky).fontFamily; };
  var ruler = document.createElement('canvas').getContext('2d'), SP = -0.005;   // промежуток между буквами, в долях кегля
  /* ширина строки и середина каждой буквы при кегле 1, с учётом пар вроде «Ту» */
  var spell = function (name) {
    ruler.font = font(100); var at = [], w = 0;
    for (var i = 0; i < name.length; i++) { var full = ruler.measureText(name.slice(0, i + 1)).width / 100 + SP * i, own = ruler.measureText(name[i]).width / 100; at.push(full - own / 2); w = full; }
    return { at: at, w: w };
  };
  var longest = function () { return Math.max.apply(0, cities.map(function (c) { return (c.sp = spell(c.name)).w; })); };
  var pad = { w: 0, h: 0, k: 1 };   // холст названия: один размер на все слова, точек на пиксель
  /* где на дуге стоит каждое название: прямо над городом, но целиком в окне. t: угол середины строки */
  var places = function () {
    pad.w = pad.h = 0; pad.k = Math.min(window.devicePixelRatio || 1, phone ? 3 : 2); setRot(MID.lat, MID.lon);
    cities.forEach(function (c) {
      var half = c.sp.w * fs / 2 / rName, lim = Math.max(0, Math.asin(Math.min(1, (W / 2 - side) / (rName + fs * 0.8))) - half), x = dot3(R0, c.v) * Rb / rName;
      c.t = Math.max(-lim, Math.min(lim, Math.asin(Math.max(-1, Math.min(1, x))))); c.half = half;
      /* рамка: углы всех букв и поле вокруг */
      var a = [1e9, 1e9, -1e9, -1e9]; c.sp.at.forEach(function (at) { var t = c.t + (at - c.sp.w / 2) * fs / rName; [-0.3, 0.85].forEach(function (o) { [-0.5, 0.5].forEach(function (l) { var px = W / 2 + (rName + o * fs) * Math.sin(t) + l * fs * Math.cos(t), py = cy0 - (rName + o * fs) * Math.cos(t) + l * fs * Math.sin(t); a = [Math.min(a[0], px), Math.min(a[1], py), Math.max(a[2], px), Math.max(a[3], py)]; }); }); });
      c.mid = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2]; pad.w = Math.max(pad.w, Math.ceil(a[2] - a[0] + fs * 1.8)); pad.h = Math.max(pad.h, Math.ceil(a[3] - a[1] + fs * 1.8));
    });
  };
  var layers = [0, 1].map(function () {
    var el = document.createElement('div'), cvs = ['gp__halo', 'gp__word'].map(function (cls) { var c = document.createElement('canvas'); c.className = cls; el.appendChild(c); return c; });
    el.className = 'gp__name'; sky.appendChild(el);
    var halo = cvs[0], word = cvs[1];
    return { el: el, halo: halo, word: word, i: -1, from: 0, to: 0,
      set: function (i) {
        this.i = i; var c = cities[i], name = c.name, k = pad.k, x = word.getContext('2d'), g = halo.getContext('2d'), w = word.width, h = word.height, left_ = Math.round(c.mid[0] - pad.w / 2), top_ = Math.round(c.mid[1] - pad.h / 2);
        el.setAttribute('data-name', name); if (!w || !h) return;
        cvs.forEach(function (o) { o.style.left = left_ + 'px'; o.style.top = top_ + 'px'; });
        var cx = (W / 2 - left_) * k, cy = (cy0 - top_) * k, r = rName * k;
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
        x.font = font(fs * k); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
        for (var n = 0; n < name.length; n++) { var t = c.t + (c.sp.at[n] - c.sp.w / 2) * fs / rName; x.setTransform(Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), cx + r * Math.sin(t), cy - r * Math.cos(t)); x.fillText(name[n], 0, 0); }
        /* свет от кромки: красим весь холст разом, краска остаётся только на готовых буквах. Снизу голубые, кверху белые */
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-atop';
        var q = x.createRadialGradient(cx, cy, r - fs * k * 0.1, cx, cy, r + fs * k * 0.8); q.addColorStop(0, '#86ceff'); q.addColorStop(0.44, '#e6f5ff'); q.addColorStop(1, '#fff'); x.fillStyle = q; x.fillRect(0, 0, w, h);
        /* сияние: тень от готового слова */
        g.clearRect(0, 0, w, h); g.shadowColor = '#3aa6ff'; g.shadowBlur = fs * k * 0.42; g.drawImage(word, 0, 0);
      },
      fit: function () {
        el.style.transformOrigin = (W / 2).toFixed(1) + 'px ' + cy0.toFixed(1) + 'px';   // сдвиг по дуге это поворот вокруг центра шара
        cvs.forEach(function (c) { c.width = Math.round(pad.w * pad.k); c.height = Math.round(pad.h * pad.k); c.style.width = pad.w + 'px'; c.style.height = pad.h + 'px'; }); if (this.i >= 0) this.set(this.i);
      } };
  });

  /* вращение: сначала долгота точки внимания к зрителю, потом наклон, чтобы её широта встала на нужную высоту */
  var R0 = [1, 0, 0], R1 = [0, 1, 0], R2 = [0, 0, 1];
  var setRot = function (lat, lon) {
    var cl = Math.cos(lon * RAD), sl = Math.sin(lon * RAD), t = elev - lat * RAD, ct = Math.cos(t), st = Math.sin(t);
    R0 = [cl, 0, -sl]; R1 = [sl * st, ct, cl * st]; R2 = [sl * ct, -st, cl * ct];
  };
  var proj = function (v, cy) { return { x: W / 2 + R * dot3(R0, v), y: cy - R * dot3(R1, v), z: dot3(R2, v) }; };

  /* ---------- состояние ---------- */
  var cur = { lat: MID.lat, lon: MID.lon }, vel = { lat: 0, lon: 0 }, look = { x: 0, y: 0 };   // шар чуть поворачивается вслед за мышью
  var act = -1, act0 = 0, front = 0, az0 = 0, began = false, slow = 0, frames = 0, odd = 0, cyNow = 0;
  var rise = reduce ? 1 : 0, last = 0, clock = 0, raf = 0, seen = false, shown = !document.hidden, lost = false, posed = false;
  var extra = 3;   // при отключённой анимации рисуем три кадра подряд и стоим: одиночный кадр Safari может не показать, окно остаётся чёрным

  /* ---------- один город, мс от начала его очереди ----------
     0 рассвет пошёл по кромке к его месту, прежнее название уходит, за ним поднимается новое; HIT название и рассвет на месте, город вспыхнул; дальше он горит ярче остальных; STEP очередь следующего */
  var STEP = opt('step', 2000), HIT = Math.min(540, STEP * 0.3);
  var hit = function (age) { return age < HIT - 90 ? 0 : soft((age - HIT + 90) / 150) * (0.55 + 0.45 * (1 - soft((age - HIT - 90) / 620))) * (age < STEP ? 1 : Math.exp(-(age - STEP) / 260)); };
  var wave = function (age) { var q = clamp((age - HIT) / 1300); return [0.006 + 0.088 * (1 - Math.pow(1 - q, 2)), age < HIT ? 0 : soft(q * 8) * (1 - q) * (1 - q)]; };
  var moved = function (age) { return soft((age - 40) / (HIT - 20)); };

  /* название на своё место: прежнее уходит в сторону нового, новое приходит со стороны прежнего */
  var turn = function (i) {
    var was = layers[front], l = layers[front ^= 1]; az0 = was.i < 0 ? cities[i].t : cities[was.i].t; act = i; l.set(i);
    var s = Math.max(-1, Math.min(1, (cities[i].t - az0) * 12)) * fs * 0.45 / rName; l.from = -s; l.to = 0; was.to = s;
  };
  var next = function () {
    act0 = act0 + STEP > clock - 400 ? act0 + STEP : clock;   // от часов, а не от кадра: темп ровный и на слабом телефоне
    var i = (act + 1) % N; cities[i].born = act0; turn(i);
  };
  /* прозрачность и сдвиг: эти свойства меняет видеокарта, страница не пересчитывается */
  var words = function () {
    layers.forEach(function (l) {
      if (l.i < 0) return; var c = cities[l.i], age = clock - c.born, a = clamp((age - 180) / (HIT - 180)), e = Math.pow(1 - a, 3), b = clamp((age - STEP) / 220);
      var up = b * b * fs * 0.18 - e * gap * 0.5, o = clamp(a * 2) * (1 - b) * (1 - b);   // ход короче зазора до кромки: слово всегда видно целиком, маска не нужна
      l.el.style.transform = 'translate3d(' + (Math.sin(c.t) * up).toFixed(1) + 'px,' + (-Math.cos(c.t) * up).toFixed(1) + 'px,0) rotate(' + (l.from * e + l.to * b * b).toFixed(5) + 'rad)';
      l.el.style.opacity = o.toFixed(3); l.halo.style.opacity = (0.45 + 0.55 * hit(age)).toFixed(3);
    });
  };

  /* ---------- проходы ---------- */
  var ex = function (u) { gl.uniform4f(u.uEx, EX.x0, EX.y1, 1 / (EX.x1 - EX.x0), 1 / (EX.y1 - EX.y0)); gl.uniform1i(u.uL, 0); gl.uniform1i(u.uG, 1); gl.uniform1i(u.uA, 2); };
  var place = function (u, cy) { gl.uniform2f(u.uC, W / 2 * dpr, (H - cy) * dpr); gl.uniform1f(u.uRad, R * dpr); };
  var wake = 2, lit = function (c) { return wake > 1.2 ? 1 : soft((wake - 0.02 - c.we) / 0.22); };
  /* свет складывается так же, как внутри шара: яркое не выгорает в белое пятно */
  var glow = function () { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); };
  var spot = function (c, big, on, fl, wv) {
    var u = city.u, k = phone ? 1.4 : 1; gl.useProgram(city.p); gl.uniform3fv(u.uV, c.v); gl.uniform3fv(u.uE, c.e); gl.uniform3fv(u.uN, c.n); gl.uniform2fv(u.uCen, c.uv);
    gl.uniform1f(u.uS, big * k); gl.uniform1f(u.uK, phone ? 1.9 : 1); gl.uniform1f(u.uH, k); gl.uniform1f(u.uSoft, phone ? 0.5 : 1); gl.uniform1f(u.uLit, on); gl.uniform1f(u.uFl, fl); gl.uniform2fv(u.uWv, wv); quad(city);
  };
  /* шар и ровный свет всех городов. y0 и y1: полоса в точках холста снизу, если обновляем не весь кадр */
  var scene = function (y0, y1) {
    gl.disable(gl.BLEND); quad(ball); glow();
    cities.forEach(function (c) { var y = (H - proj(c.v, cyNow).y) * dpr, r = (phone ? 0.084 : 0.06) * R * dpr; if (y + r > y0 && y - r < y1) spot(c, 0.06, lit(c) * mapFade, 0, [0, 0]); });
    gl.disable(gl.BLEND);
  };
  /* запас: снимок неподвижной планеты. Полоса за полосой он тихо обновляется, чтобы плыли облака и мерцали звёзды. Рассвет и вспышка ложатся поверх */
  var still = false, spare = null, spareKey = '', strip = 0, STRIPS = 24, noSpare = false;
  var planet = function (key) {
    var w = cv.width, h = cv.height;
    if (noSpare || key !== spareKey) { scene(0, h); spareKey = key; if (spare) spare.full = false; return false; }
    gl.activeTexture(gl.TEXTURE4);
    if (!spare) { spare = { t: gl.createTexture(), full: false }; gl.bindTexture(gl.TEXTURE_2D, spare.t);
      [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (o) { gl.texParameteri(gl.TEXTURE_2D, o[0], o[1]); }); }
    gl.bindTexture(gl.TEXTURE_2D, spare.t);
    if (!spare.full) { while (gl.getError()); scene(0, h); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, w, h, 0); spare.full = true; if (gl.getError()) noSpare = true; return true; }
    gl.disable(gl.BLEND); gl.useProgram(copy.p); gl.uniform1i(copy.u.uT, 4); gl.uniform2f(copy.u.uRes, w, h); quad(copy);
    var sh = Math.ceil(h / STRIPS), y = strip * sh, left2 = Math.min(sh, h - y); strip = (strip + 1) % STRIPS;
    if (left2 > 0) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, w, left2); scene(y, y + left2); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, y, 0, y, w, left2); gl.disable(gl.SCISSOR_TEST); }
    return true;
  };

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
    var e = 1 - Math.pow(1 - rise, 3), up = soft((rise - 0.12) / 0.8); R = Rb * (1 - (1 - e) * 0.05);
    var cy = cyNow = fyPx + sinE * R + (1 - e) * H * 0.30;
    setRot(cur.lat, cur.lon + (1 - e) * -20); wake = rise >= 1 ? 2 : -0.7 + soft((rise - 0.3) / 0.7) * 1.6;
    if (!reduce) words();

    /* облака плывут и за пять минут возвращаются: уйди они далеко, край их карты потянулся бы по земле полосами */
    var wind = Math.sin(clock / 1000 * 0.02) * 0.04;
    var u = ball.u, mv = function (loc, B) { gl.uniform3f(loc, dot3(R0, B), dot3(R1, B), dot3(R2, B)); };
    gl.useProgram(ball.p); ex(u); place(u, cy); mv(u.uM0, bE); mv(u.uM1, bN); mv(u.uM2, bF); gl.uniform2f(u.uRes, cv.width, cv.height); gl.uniform1i(u.uS, 3);
    gl.uniform1f(u.uOn, mapFade); gl.uniform1f(u.uWake, wake); gl.uniform1f(u.uTime, clock / 1000); gl.uniform1f(u.uWind, wind); gl.uniform1f(u.uDawn, up); gl.uniform1f(u.uRich, phone ? 0 : 1); gl.uniform1f(u.uPx, dpr); gl.uniform2f(u.uBand, gap / R, (gap + fs * 0.8) / R);
    u = city.u; gl.useProgram(city.p); ex(u); place(u, cy); gl.uniform3fv(u.uR0, R0); gl.uniform3fv(u.uR1, R1); gl.uniform3fv(u.uR2, R2); gl.uniform3fv(u.uB0, bE); gl.uniform3fv(u.uB1, bN); gl.uniform3fv(u.uB2, bF); gl.uniform2f(u.uRes, cv.width, cv.height); gl.uniform1f(u.uWind, wind);
    still = planet([cur.lat, cur.lon, rise, mapFade, cv.width, cv.height, reduce ? now : 0].join());

    /* рассвет: пока названий нет, стоит посередине */
    glow(); age = clock - act0; var k = act < 0 ? 0 : hit(age), go = act < 0 ? 0 : moved(age), az = act < 0 ? cities[0].t * (reduce ? 0 : 1) : az0 + (cities[act].t - az0) * go, half = act < 0 ? 0.1 : cities[act].half;
    u = dawn.u; gl.useProgram(dawn.p); place(u, cy); gl.uniform2f(u.uAz, Math.sin(az), Math.cos(az)); gl.uniform1f(u.uPow, up * mapFade * (act < 0 ? 0.8 : 0.62 + 0.5 * k)); gl.uniform1f(u.uWide, Math.max(phone ? 0.2 : 0.17, half * 1.35));
    var low = Math.min(H, skyH + (1 - e) * H * 0.34 + H * 0.12); gl.uniform1f(u.uLow, (H - low) * dpr); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, Math.floor((H - low) * dpr), cv.width, Math.ceil(low * dpr)); quad(dawn); gl.disable(gl.SCISSOR_TEST);
    /* город, чьё название в небе, и тот, что гаснет после него */
    if (!reduce && act >= 0) cities.forEach(function (c) { var a = clock - c.born, f = a < STEP * 2 ? hit(a) : 0, q = wave(a); if (f > 0.01 || a < STEP * 2 && q[1] > 0.004) spot(c, 0.13, 0, f, q); });

    if (mapOn && !fig.classList.contains('is-live')) fig.classList.add('is-live');
    if (!posed && seen && shown && (!reduce || --extra > 0)) raf = requestAnimationFrame(draw);
  };
  var kick = function () { if (!raf && seen && shown && !lost) { last = 0; extra = 3; raf = requestAnimationFrame(draw); } };

  /* ---------- события ---------- */
  if (fine && !reduce) {
    stage.addEventListener('pointermove', function (e) { var r = stage.getBoundingClientRect(); look.x = ((e.clientX - r.left) / r.width - 0.5) * 4; look.y = (0.5 - (e.clientY - r.top) / r.height) * 1.6; });
    stage.addEventListener('pointerleave', function () { look.x = look.y = 0; });
  }
  cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; flat(); });
  document.addEventListener('visibilitychange', function () { shown = !document.hidden; kick(); });
  /* размер сменился: холст очистился, поэтому рисуем сразу, не дожидаясь следующего кадра. За экраном тоже, если планету уже видели: иначе первый кадр при возврате был бы чёрным */
  var onSize = function () { size(); if (raf) { cancelAnimationFrame(raf); raf = 0; } if ((seen || began) && shown && !lost) { odd = 1; extra = 3; draw(performance.now()); } };
  if ('ResizeObserver' in window) new ResizeObserver(onSize).observe(stage); else addEventListener('resize', onSize);
  if (reduce) fig.classList.add('is-calm');
  size();
  /* названия меряются и рисуются шрифтом сайта: пришёл шрифт, пересчитали */
  if (document.fonts && document.fonts.load) document.fonts.load(font(40), cities.map(function (c) { return c.name; }).join('')).then(onSize, function () {});
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { var x = es[es.length - 1]; seen = x.isIntersecting; if (x.intersectionRatio > 0.22) began = true; kick(); }, { threshold: [0, 0.24] }).observe(stage);
  else { seen = began = true; kick(); }
  /* для проверок: состояние, место города на экране и застывший кадр: город i через age мс от начала его очереди */
  fig.__gp = { pose: function (i, age) { posed = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } rise = mapFade = 1; act0 = clock - age; cities.forEach(function (c, k) { var back = (i - k + N) % N; c.born = back > N / 2 ? -1e9 : act0 - back * STEP; }); turn((i - 1 + N) % N); turn(i); last = 0; spareKey = ''; draw(performance.now()); },
    state: function () { return { act: act, name: act < 0 ? '' : cities[act].name, age: clock - act0, clock: clock, step: STEP, hit: act < 0 ? 0 : hit(clock - act0), rise: rise, quality: quality, map: mapOn, running: !!raf, lost: lost, still: still, spare: !noSpare, fs: fs, r: Rb }; },
    at: function (i) { return proj(cities[i].v, cyNow); }, name: function (i) { return { t: cities[i].t, half: cities[i].half }; }, edge: function () { return { cy: cyNow, r: R }; } };
})();
