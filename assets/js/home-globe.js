/* МедВектор, главная: планета в блоке «Из Петербурга в 20 регионов».
   Шар, дуги и точки городов рисует видеокарта (WebGL без библиотек), подписи и кнопки обычные элементы.
   Подгружается из home.js, когда блок близко к экрану. Картинка суши и огней: assets/img/globe-map.webp (собирает _tools/gen-globe.mjs).
   Пока блок за экраном или вкладка скрыта, кадры не рисуются. */
(function () {
  'use strict';
  var fig = document.querySelector('[data-globe]');
  if (!fig || fig.__globe) return; fig.__globe = true;
  var stage = fig.querySelector('.gp__stage'), cv = fig.querySelector('.gp__cv');
  var hub = fig.querySelector('.gp__hub'), tag = fig.querySelector('.gp__tag');
  var tagName = fig.querySelector('[data-gp-name]'), tagKm = fig.querySelector('[data-gp-km]');
  var list = fig.querySelector('.gp__list'), btns = Array.prototype.slice.call(fig.querySelectorAll('.gp__city'));
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var flat = function () { fig.classList.remove('is-live'); fig.classList.add('is-flat'); };

  var gl = null;
  try { gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); } catch (e) { gl = null; }
  if (!gl || !btns.length) { flat(); return; }

  var RAD = Math.PI / 180;
  var vec = function (lat, lon) { var c = Math.cos(lat * RAD); return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)]; };
  var home = { lat: +fig.getAttribute('data-lat'), lon: +fig.getAttribute('data-lon') }; home.v = vec(home.lat, home.lon);
  var cities = btns.map(function (b) { var lat = +b.getAttribute('data-lat'), lon = +b.getAttribute('data-lon'); return { lat: lat, lon: lon, v: vec(lat, lon), name: b.textContent, km: b.getAttribute('data-km') }; });
  var N = cities.length;

  /* ---------- шейдеры ---------- */
  var ROT = 'uniform vec3 uR0, uR1, uR2; vec3 rot(vec3 v) { return vec3(dot(uR0, v), dot(uR1, v), dot(uR2, v)); }';
  var VS_QUAD = 'attribute vec2 aP; void main() { gl_Position = vec4(aP, 0., 1.); }';
  var FS_BALL = 'precision highp float; uniform vec3 uR0, uR1, uR2; uniform vec2 uC; uniform float uRad; uniform sampler2D uMap; uniform float uMapOn;' +
    'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }' +
    'void main() {' +
    '  vec2 p = (gl_FragCoord.xy - uC) / uRad; float d = length(p);' +
    '  vec3 space = vec3(0., .024, .11);' +
    /* звёзды: редкие точки на сетке */
    '  vec2 g = floor(gl_FragCoord.xy / 3.); float st = step(.9965, hash(g)) * (.25 + .6 * hash(g + 7.));' +
    '  vec3 col = space + st * vec3(.7, .82, 1.);' +
    /* свечение атмосферы снаружи шара */
    '  float halo = exp(-max(d - 1., 0.) * 26.); col += vec3(0., .42, .78) * halo * .55 + vec3(.35, .72, 1.) * pow(halo, 4.) * .5;' +
    '  if (d < 1.) {' +
    '    vec3 n = vec3(p, sqrt(1. - d * d));' +
    '    vec3 w = uR0 * n.x + uR1 * n.y + uR2 * n.z;' +
    '    float lon = atan(w.x, w.z), lat = asin(clamp(w.y, -1., 1.));' +
    '    float v = clamp(1. - lat / 1.5707963, 0., 1.) * .5;' +
    '    float u = lon / 6.2831853 + .5;' +
    '    float land = texture2D(uMap, vec2(u, min(v, .4995))).r * uMapOn * step(0., lat);' +
    '    float lights = texture2D(uMap, vec2(u, .5 + clamp(v, .0005, .4995))).r * uMapOn * step(0., lat);' +
    '    float isLand = smoothstep(.2, .32, land), isRu = smoothstep(.62, .86, land);' +
    '    vec3 sea = mix(vec3(.002, .016, .085), vec3(.006, .045, .2), n.y * .5 + .5);' +
    '    vec3 soil = mix(vec3(.022, .08, .26), vec3(.035, .15, .44), isRu);' +
    '    vec3 ball = mix(sea, soil, isLand);' +
    '    ball *= .62 + .38 * smoothstep(-.2, .9, n.y * .6 + n.z * .6);' +
    '    ball += vec3(.78, .9, 1.) * lights * isLand * (.75 + 1.05 * isRu) * (.35 + .65 * n.z);' +
    /* кромка: чем ближе к краю шара, тем сильнее голубая дымка */
    '    float rim = pow(1. - n.z, 3.2); ball += vec3(.0, .45, .85) * rim * .9 + vec3(.5, .8, 1.) * pow(1. - n.z, 9.) * .6;' +
    '    col = mix(col, ball, smoothstep(1., 1. - 2.2 / uRad, d));' +
    '  }' +
    '  gl_FragColor = vec4(col, 1.);' +
    '}';
  var VS_ARC = 'precision highp float; attribute vec3 aA, aB; attribute vec4 aK;' + ROT +
    'uniform vec2 uC, uRes; uniform float uRad, uHalf; varying vec3 vW; varying vec3 vK;' +
    'void main() {' +
    '  vec3 a = rot(aA), b = rot(aB); vec3 w = mix(a, b, aK.x);' +
    '  vec2 dir = b.xy - a.xy; float l = length(dir); dir = l > 1e-6 ? dir / l : vec2(1., 0.);' +
    '  vec2 px = uC + w.xy * uRad + vec2(-dir.y, dir.x) * aK.y * uHalf;' +
    '  vW = w; vK = vec3(aK.y, aK.z, aK.w);' +
    '  gl_Position = vec4(px / uRes * 2. - 1., 0., 1.);' +
    '}';
  var FS_ARC = 'precision highp float; varying vec3 vW; varying vec3 vK; uniform float uAct, uProg, uTime, uAll;' +
    'void main() {' +
    '  if (vW.z < 0. && dot(vW.xy, vW.xy) < 1.) discard;' +
    '  float e = 1. - vK.x * vK.x, t = vK.y, on = 1. - step(.5, abs(vK.z - uAct));' +
    '  float core = pow(e, 6.), glow = e * e * .35;' +
    '  float ends = smoothstep(0., .04, t) * smoothstep(1., .96, t);' +
    /* у невыбранных дуг редкая слабая искра, у выбранной линия прорисовывается и по ней бежит свет */
    '  float h0 = fract(uTime * .11 + vK.z * .377), spark = exp(-pow((t - h0) / .05, 2.)) * uAll;' +
    '  float dim = (.2 + .5 * spark) * core + .06 * glow;' +
    '  float drawn = 1. - smoothstep(uProg - .02, uProg + .01, t);' +
    '  float h1 = fract(uTime * .42), run = exp(-pow((t - h1) / .09, 2.)) * step(.999, uProg) * uAll;' +
    '  float tip = exp(-pow((t - uProg) / .05, 2.)) * (1. - step(.999, uProg));' +
    '  float lit = drawn * (.85 * core + .5 * glow) + (run + tip) * (core + glow) * 1.3;' +
    '  float a = mix(dim, lit, on) * ends;' +
    '  vec3 c = mix(vec3(.16, .66, .95), vec3(.86, .95, 1.), clamp(on * (.35 + run + tip) + spark * .5, 0., 1.));' +
    '  gl_FragColor = vec4(c * a, 1.);' +
    '}';
  var VS_PT = 'precision highp float; attribute vec3 aP; attribute float aI;' + ROT +
    'uniform vec2 uC, uRes; uniform float uRad, uSize, uAct; varying float vOn; varying float vHide;' +
    'void main() { vec3 w = rot(aP); vOn = 1. - step(.5, abs(aI - uAct)); vHide = step(w.z, 0.);' +
    '  gl_Position = vec4((uC + w.xy * uRad) / uRes * 2. - 1., 0., 1.); gl_PointSize = uSize; }';
  var FS_PT = 'precision highp float; varying float vOn; varying float vHide;' +
    'void main() { if (vHide > .5) discard; float d = length(gl_PointCoord - .5) * 2.;' +
    '  float dot_ = smoothstep(.42, .3, d), haze = (1. - smoothstep(.2, 1., d)) * .5;' +
    '  gl_FragColor = vec4(vec3(.8, .92, 1.) * dot_ * (1. - vOn) + vec3(.1, .55, .95) * haze * (1. - vOn * .6), 1.); }';

  var compile = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  var program = function (vs, fs, names) {
    var p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}; names.forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return { p: p, u: u };
  };
  var ball, arc, pts, quadBuf, arcBuf, ptBuf, arcCount = 0, tex;
  var SEG = 44, STRIDE = 10;
  try {
    ball = program(VS_QUAD, FS_BALL, ['uR0', 'uR1', 'uR2', 'uC', 'uRad', 'uMap', 'uMapOn']);
    arc = program(VS_ARC, FS_ARC, ['uR0', 'uR1', 'uR2', 'uC', 'uRes', 'uRad', 'uHalf', 'uAct', 'uProg', 'uTime', 'uAll']);
    pts = program(VS_PT, FS_PT, ['uR0', 'uR1', 'uR2', 'uC', 'uRes', 'uRad', 'uSize', 'uAct']);
  } catch (e) { flat(); return; }

  quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  /* дуги: большой круг от Петербурга до города, приподнятый над шаром тем выше, чем дальше город */
  (function () {
    var data = [], h = home.v;
    cities.forEach(function (c, ci) {
      var dotp = Math.max(-1, Math.min(1, h[0] * c.v[0] + h[1] * c.v[1] + h[2] * c.v[2])), ang = Math.acos(dotp), sn = Math.sin(ang) || 1e-6;
      var lift = 0.012 + ang * 0.22, pt = [];
      for (var i = 0; i <= SEG; i++) {
        var t = i / SEG, ka = Math.sin((1 - t) * ang) / sn, kb = Math.sin(t * ang) / sn, r = 1.002 + lift * Math.sin(Math.PI * t);
        pt.push([(h[0] * ka + c.v[0] * kb) * r, (h[1] * ka + c.v[1] * kb) * r, (h[2] * ka + c.v[2] * kb) * r]);
      }
      for (var j = 0; j < SEG; j++) {
        var A = pt[j], B = pt[j + 1], t0 = j / SEG, t1 = (j + 1) / SEG;
        [[0, -1, t0], [0, 1, t0], [1, -1, t1], [1, -1, t1], [0, 1, t0], [1, 1, t1]].forEach(function (k) { data.push(A[0], A[1], A[2], B[0], B[1], B[2], k[0], k[1], k[2], ci); });
      }
    });
    arcCount = data.length / STRIDE;
    arcBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    var pd = []; cities.forEach(function (c, ci) { pd.push(c.v[0] * 1.003, c.v[1] * 1.003, c.v[2] * 1.003, ci); });
    ptBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pd), gl.STATIC_DRAW);
  })();

  /* ---------- картинка суши и огней ---------- */
  var mapOn = 0, mapFade = 0;
  tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  var img = new Image();
  img.onload = function () {
    if (lost) return;
    try {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      mapOn = 1; kick();
    } catch (e) { /* шар останется без суши, но с дугами */ }
  };
  var me = document.currentScript || document.querySelector('script[src*="home-globe.js"]');
  img.src = ((me && me.src) || '').replace(/js\/home-globe\.js.*$/, 'img/globe-map.webp');

  /* ---------- размеры и вид ---------- */
  var W = 0, H = 0, dpr = 1, phone = false, R = 1, cy0 = 0, elev = 0, sinE = 0;
  var size = function () {
    var r = stage.getBoundingClientRect(); W = r.width; H = r.height; if (!W || !H) return;
    phone = W < 620;
    dpr = Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.5);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    /* шар больше окна: видна верхняя шапка. Точка внимания стоит на высоте fy окна */
    R = phone ? W * 1.7 : H * 1.92;
    var top = phone ? H * 0.09 : H * 0.085, fy = phone ? H * 0.52 : H * 0.52;
    cy0 = top + R; sinE = Math.min(0.98, (cy0 - fy) / R); elev = Math.asin(sinE);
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
  var act = 0, prog = reduce ? 1 : 0, cur = { lat: MID.lat, lon: MID.lon }, tgt = { lat: MID.lat, lon: MID.lon };
  var rise = reduce ? 1 : 0, hold = 0, since = 0, last = 0, clock = 0, raf = 0, seen = false, shown = !document.hidden, lost = false, started = false;
  var STEP = 4200;
  var aim = function () {
    var c = cities[act], k = phone ? 0.78 : 0.3, kh = phone ? 0.22 : 0;
    /* на телефоне шар поворачивается к городу, но Петербург старается оставить в кадре */
    tgt.lat = MID.lat + (c.lat - MID.lat) * k * 0.6 + (home.lat - MID.lat) * kh * 0.4;
    tgt.lon = MID.lon + (c.lon - MID.lon) * k + (home.lon - MID.lon) * kh;
    if (phone) tgt.lon = Math.max(home.lon + 9, Math.min(tgt.lon, c.lon + 4));
  };
  var setAct = function (i, byUser) {
    if (i === act && started) { if (byUser) hold = performance.now() + 9000; return; }
    act = i; started = true; prog = reduce ? 1 : 0; since = 0; aim();
    btns.forEach(function (b, k) { b.setAttribute('aria-pressed', k === i ? 'true' : 'false'); });
    tagName.textContent = cities[i].name; tagKm.textContent = cities[i].km + ' км от Петербурга';
    if (byUser) hold = performance.now() + 9000;
    else if (list.scrollWidth > list.clientWidth + 4) { var b = btns[i], x = b.offsetLeft - list.offsetLeft - (list.clientWidth - b.offsetWidth) / 2; try { list.scrollTo({ left: x, behavior: reduce ? 'auto' : 'smooth' }); } catch (e) { list.scrollLeft = x; } }
    if (reduce) { cur.lat = tgt.lat; cur.lon = tgt.lon; }
    kick();
  };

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

  var draw = function (now) {
    raf = 0; if (lost || !W) return;
    var dt = Math.min(64, now - (last || now)); last = now;
    if (!reduce) {
      clock += dt; since += dt;
      rise = Math.min(1, rise + dt / 1700);
      prog = Math.min(1, prog + dt / 1300);
      var k = 1 - Math.exp(-dt * 0.0026); cur.lat += (tgt.lat - cur.lat) * k; cur.lon += (tgt.lon - cur.lon) * k;
      if (since > STEP && now > hold) setAct((act + 1) % N, false);
    }
    if (mapOn && mapFade < 1) mapFade = reduce ? 1 : Math.min(1, mapFade + dt / 900);
    var e = 1 - Math.pow(1 - rise, 3), cy = cy0 + (1 - e) * H * 0.34;
    setRot(cur.lat, cur.lon + (1 - e) * -16);

    gl.disable(gl.BLEND);
    bind(ball, cy); gl.uniform1i(ball.u.uMap, 0); gl.uniform1f(ball.u.uMapOn, mapFade);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); attr(ball, 'aP', 2, 2, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    bind(arc, cy); gl.uniform1f(arc.u.uHalf, (phone ? 5 : 6.5) * dpr); gl.uniform1f(arc.u.uAct, act); gl.uniform1f(arc.u.uProg, prog);
    gl.uniform1f(arc.u.uTime, clock / 1000); gl.uniform1f(arc.u.uAll, reduce ? 0 : 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf); attr(arc, 'aA', 3, STRIDE, 0); attr(arc, 'aB', 3, STRIDE, 3); attr(arc, 'aK', 4, STRIDE, 6);
    gl.drawArrays(gl.TRIANGLES, 0, arcCount);

    bind(pts, cy); gl.uniform1f(pts.u.uSize, (phone ? 13 : 15) * dpr); gl.uniform1f(pts.u.uAct, act);
    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); attr(pts, 'aP', 3, 4, 0); attr(pts, 'aI', 1, 4, 3); gl.drawArrays(gl.POINTS, 0, N);

    var ph = proj(home.v, cy), pc = proj(cities[act].v, cy);
    place(hub, ph, true); place(tag, pc, prog > 0.55);
    /* на телефоне подпись города стоит под точкой, а Петербурга над точкой: так они не налезают друг на друга */
    if (phone) { var mx = 86; tag.style.setProperty('--gx', (Math.max(mx, Math.min(W - mx, pc.x)) - pc.x).toFixed(0) + 'px'); hub.classList.toggle('is-left', ph.x > W - 150); }
    else { hub.classList.toggle('is-left', ph.x > 190 && (pc.x - ph.x < 200 || ph.x > W - 190)); tag.classList.toggle('is-left', pc.x > W - 210); }
    if (!fig.classList.contains('is-live')) fig.classList.add('is-live');
    if (!reduce && seen && shown) raf = requestAnimationFrame(draw);
  };
  var kick = function () { if (!raf && seen && shown && !lost) { last = 0; raf = requestAnimationFrame(draw); } };

  /* ---------- события ---------- */
  btns.forEach(function (b, i) {
    b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    b.addEventListener('click', function () { setAct(i, true); });
    if (fine) b.addEventListener('pointerenter', function () { setAct(i, true); });
    b.addEventListener('focus', function () { if (b.matches(':focus-visible')) setAct(i, true); });
  });
  cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; flat(); });
  document.addEventListener('visibilitychange', function () { shown = !document.hidden; kick(); });
  var onSize = function () { size(); aim(); if (reduce) { cur.lat = tgt.lat; cur.lon = tgt.lon; } kick(); };
  if ('ResizeObserver' in window) new ResizeObserver(onSize).observe(stage); else addEventListener('resize', onSize);
  size(); aim();
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { seen = es[0].isIntersecting; kick(); }, { rootMargin: '80px 0px' }).observe(stage);
  else { seen = true; kick(); }
  fig.__globeState = function () { return { act: act, prog: prog, lon: cur.lon, map: mapOn, running: !!raf, lost: lost }; };
})();
