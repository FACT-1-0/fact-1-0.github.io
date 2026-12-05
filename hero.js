/* hero background: a dexterous robot hand at a harp ("every note begins at the fingertip").
   The strings are a band along the bottom of the first screen, under a rail with their pegs, so the title above
   stays clear; the hand follows the pointer and plays on its own when nobody is pointing.
   Force: a fingertip that crosses a string plucks it (a pulse where they touch, the pad lights up, the string rings).
   Action: the hand's own joints, curling in turn; pressing closes the hand.
   Track: every fingertip leaves its path behind it.
   Canvas 2D, no library. Strings are damped wave equations with fixed ends. */
(function () {
  var top = document.querySelector('.hero-top'), cv = document.getElementById('hand');
  if (!top || !cv || !cv.getContext) return;
  var ctx = cv.getContext('2d'), reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W = 1, H = 1, dpr = 1, sc = 1, clock = 0, K = 18, S = [], rings = [], Y0 = 0, HB = 1;
  var PINK = [239, 191, 220], LILAC = [195, 176, 232], MINT = [162, 230, 208], BG = '#08111a';
  function mix3(t) { var a = t < .5 ? PINK : LILAC, b = t < .5 ? LILAC : MINT, f = t < .5 ? t * 2 : t * 2 - 2 + 1; f = Math.max(0, Math.min(1, f)); return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)]; }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }

  function fit() {
    var r = cv.getBoundingClientRect(); W = Math.max(320, r.width); H = Math.max(240, r.height); dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); sc = Math.max(.82, Math.min(1.45, Math.min(W, H) / 620));
    HB = Math.max(180, Math.min(320, H * .36)); Y0 = H - HB;
    var n = Math.max(9, Math.round(W / (W < 700 ? 24 : 30))); S = [];
    for (var i = 0; i < n; i++) S.push({ x: (i + .5) * W / n, d: new Float32Array(K + 1), v: new Float32Array(K + 1), g: 0, c: 120 + 40 * (i / (n - 1)), col: mix3(i / (n - 1)) });
    if (!hand.init) { hand.x = W * .22; hand.y = Y0 + HB * .8; hand.init = true; }
  }

  /* ---------- strings ---------- */
  function pluck(s, y, vx, col) {
    var ky = (y - Y0) / HB * K, A = Math.max(-460, Math.min(460, vx * .5)); if (Math.abs(A) < 60) A = A < 0 ? -60 : 60;
    for (var k = Math.max(1, Math.ceil(ky - 4)); k <= Math.min(K - 1, Math.floor(ky + 4)); k++) s.v[k] += A * (1 - Math.abs(k - ky) / 4.5);
    s.g = Math.min(1, s.g + .85); if (rings.length < 40) rings.push({ x: s.x, y: y, t: 0, col: col });
  }
  function strings(dt) {
    var sdt = dt / 4, i, k, n;
    for (i = 0; i < S.length; i++) {
      var s = S[i], d = s.d, v = s.v, c2 = s.c * s.c;
      for (n = 0; n < 4; n++) {
        for (k = 1; k < K; k++) v[k] += (c2 * (d[k - 1] + d[k + 1] - 2 * d[k]) - 1.25 * v[k]) * sdt;
        for (k = 1; k < K; k++) { d[k] += v[k] * sdt; if (d[k] > 46) d[k] = 46; else if (d[k] < -46) d[k] = -46; }
      }
      s.g *= Math.exp(-1.1 * dt);
    }
    for (i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > .8) rings.splice(i, 1); }
  }

  /* ---------- hand: palm frame, x to the right, y up the fingers; three joints a finger ---------- */
  var F = [
    { bx: -25, by: 38, a: -.20, L: [30, 20, 15], w: 10.5 },
    { bx: -8, by: 42, a: -.05, L: [34, 22, 16], w: 11 },
    { bx: 9, by: 40, a: .08, L: [31, 20, 15], w: 10.5 },
    { bx: 25, by: 34, a: .24, L: [24, 16, 12], w: 9.5 },
    { bx: -33, by: -6, a: -1.05, L: [26, 20, 15], w: 11.5, thumb: true }
  ];
  F.forEach(function (f, i) { f.c = .3; f.f = 0; f.col = mix3(i === 4 ? 0 : .1 + i * .16); f.tr = []; f.px = null; f.J = [[0, 0], [0, 0], [0, 0], [0, 0]]; });
  var hand = { x: 0, y: 0, vx: 0, vy: 0, phi: -.25, grip: 0, init: false, pulse: 0 }, ptr = { x: 0, y: 0, t: -1e9, in: false, down: false };
  function at(e) { var r = cv.getBoundingClientRect(); ptr.x = (e.clientX - r.left) / r.width * W; ptr.y = (e.clientY - r.top) / r.height * H; ptr.t = performance.now(); ptr.in = true; }
  top.addEventListener('pointermove', at);
  top.addEventListener('pointerdown', function (e) { at(e); ptr.down = true; });
  window.addEventListener('pointerup', function () { ptr.down = false; });
  top.addEventListener('pointerleave', function () { ptr.in = false; ptr.down = false; });
  function toS(x, y, o) { var X = x * sc, Y = -y * sc, c = Math.cos(hand.phi), s = Math.sin(hand.phi); o[0] = hand.x + X * c - Y * s; o[1] = hand.y + X * s + Y * c; return o; }
  function move(dt) {
    var live = ptr.in && (performance.now() - ptr.t) < 5000, tx, ty, i;
    if (live) { tx = ptr.x + 14 * sc; ty = ptr.y + 84 * sc; }
    else { tx = W * (.5 + .42 * Math.sin(clock * .29)); ty = Y0 + HB * .3 + (92 + 12 * Math.sin(clock * .7 + 1.3)) * sc; }
    var k = live ? 70 : 9, cd = live ? 15 : 5.5;
    hand.vx += ((tx - hand.x) * k - hand.vx * cd) * dt; hand.vy += ((ty - hand.y) * k - hand.vy * cd) * dt; hand.x += hand.vx * dt; hand.y += hand.vy * dt;
    var tp = -.22 - Math.max(-.42, Math.min(.42, hand.vx * .0011)) + .07 * Math.sin(clock * .8);
    hand.phi += (tp - hand.phi) * Math.min(1, 7 * dt); hand.grip += ((ptr.down ? 1 : 0) - hand.grip) * Math.min(1, 12 * dt); hand.pulse *= Math.exp(-3 * dt);
    for (i = 0; i < 5; i++) {
      var f = F[i], play = f.thumb ? .3 + .28 * Math.sin(clock * 1.5) : .16 + .56 * Math.pow(Math.max(0, Math.sin(clock * 2.7 - i * 1.15)), 2);
      var tc = play * (1 - hand.grip) + .96 * hand.grip; f.c += (tc - f.c) * Math.min(1, 13 * dt); f.f *= Math.exp(-4 * dt);
      var c = f.c, A = f.thumb ? f.a + .78 * c : f.a * (1 - .45 * c), fs = f.thumb ? .5 : 1, th = 0, x = f.bx, y = f.by, dx = Math.sin(A), dy = Math.cos(A), fl = [1.15, 1.45, .9];
      toS(x, y, f.J[0]);
      for (var j = 0; j < 3; j++) { th += c * fl[j] * fs; x += dx * f.L[j] * Math.cos(th); y += dy * f.L[j] * Math.cos(th); toS(x, y, f.J[j + 1]); }
      var tip = f.J[3];
      if (f.px !== null && dt > 0) {
        for (var n = 0; n < S.length; n++) { var s = S[n]; if ((f.px - s.x) * (tip[0] - s.x) < 0 && tip[1] > Y0 + 2 && tip[1] < H) { pluck(s, tip[1], (tip[0] - f.px) / dt, f.col); f.f = 1; hand.pulse = Math.min(1, hand.pulse + .5); } }
      }
      f.px = tip[0]; f.tr.push(tip[0], tip[1]); if (f.tr.length > 76) f.tr.splice(0, 2);
    }
  }

  /* ---------- drawing ---------- */
  var T = [0, 0], T2 = [0, 0];
  function poly(pts, close) { for (var i = 0; i < pts.length; i += 2) { toS(pts[i], pts[i + 1], T); if (i) ctx.lineTo(T[0], T[1]); else ctx.moveTo(T[0], T[1]); } if (close) ctx.closePath(); }
  function draw() {
    var i, k, s, f;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < S.length; i++) {                 /* strings */
      s = S[i]; var amp = 0; for (k = 1; k < K; k += 3) amp = Math.max(amp, Math.abs(s.d[k])); var g = Math.min(1, s.g + amp / 26);
      ctx.beginPath(); ctx.moveTo(s.x, Y0); for (k = 1; k <= K; k++) ctx.lineTo(s.x + s.d[k], Y0 + k / K * HB + (k === K ? 2 : 0));
      if (g > .04) { ctx.strokeStyle = rgba(s.col, .1 * g); ctx.lineWidth = 7; ctx.stroke(); }
      ctx.strokeStyle = rgba(s.col, .15 + .65 * g); ctx.lineWidth = 1 + .9 * g; ctx.stroke();
    }
    var rg = ctx.createLinearGradient(0, 0, W, 0); rg.addColorStop(0, rgba(PINK, 0)); rg.addColorStop(.12, rgba(PINK, .55)); rg.addColorStop(.5, rgba(LILAC, .6)); rg.addColorStop(.88, rgba(MINT, .55)); rg.addColorStop(1, rgba(MINT, 0));
    ctx.strokeStyle = rg; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, Y0); ctx.lineTo(W, Y0); ctx.stroke();      /* the rail and its pegs */
    for (i = 0; i < S.length; i++) { s = S[i]; ctx.fillStyle = rgba(s.col, .5 + .5 * Math.min(1, s.g)); ctx.beginPath(); ctx.arc(s.x, Y0, 2.1, 0, 6.2832); ctx.fill(); }
    for (i = 0; i < rings.length; i++) {             /* force: a pulse where a fingertip met a string */
      var r = rings[i], q = r.t / .8;
      ctx.strokeStyle = rgba(r.col, .7 * (1 - q) * (1 - q)); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(r.x, r.y, (5 + 62 * Math.sqrt(q)) * sc, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = rgba(r.col, .5 * (1 - q)); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(r.x, r.y, (3 + 30 * q) * sc, 0, 6.2832); ctx.stroke();
    }
    for (i = 0; i < 5; i++) {                        /* track: where each fingertip has been */
      f = F[i]; var n = f.tr.length / 2;
      for (var b = 0; b < 3; b++) {
        var a0 = Math.floor(n * b / 3), a1 = Math.min(n - 1, Math.floor(n * (b + 1) / 3)); if (a1 - a0 < 1) continue;
        ctx.strokeStyle = rgba(f.col, [.07, .17, .34][b]); ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(f.tr[2 * a0], f.tr[2 * a0 + 1]);
        for (k = a0 + 1; k <= a1; k++) ctx.lineTo(f.tr[2 * k], f.tr[2 * k + 1]); ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    /* forearm and palm */
    var fa = toS(0, -150, T2), wr = toS(0, -60, T), lg = ctx.createLinearGradient(wr[0], wr[1], fa[0], fa[1]);
    lg.addColorStop(0, rgba(LILAC, .8)); lg.addColorStop(1, rgba(LILAC, 0));
    ctx.fillStyle = BG; ctx.strokeStyle = lg; ctx.lineWidth = 1.5 * sc; ctx.beginPath(); poly([-20, -62, -23, -150, 23, -150, 21, -62], true); ctx.fill();
    ctx.beginPath(); poly([-20, -62, -23, -150], false); poly([21, -62, 23, -150], false); ctx.stroke();
    ctx.shadowColor = rgba(LILAC, .55); ctx.shadowBlur = 14; ctx.strokeStyle = rgba(LILAC, .95); ctx.fillStyle = BG; ctx.lineWidth = 1.7 * sc;
    ctx.beginPath(); poly([-25, -36, -22, -62, 23, -62, 27, -34], true); ctx.fill(); ctx.stroke();
    ctx.beginPath(); poly([-31, 34, -17, 42, 0, 45, 17, 42, 31, 33, 35, -2, 27, -36, -25, -38, -36, -12], true); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = rgba(LILAC, .4); ctx.lineWidth = 1 * sc;
    ctx.beginPath(); poly([-27, 22, -9, 28, 10, 27, 28, 20], false); ctx.stroke(); ctx.beginPath(); poly([-22, -50, 22, -50], false); ctx.stroke();
    var pc = toS(1, -6, T); ctx.strokeStyle = rgba(MINT, .5 + .5 * hand.pulse); ctx.lineWidth = 1.4 * sc; ctx.shadowColor = rgba(MINT, .8); ctx.shadowBlur = 6 + 18 * hand.pulse;
    ctx.beginPath(); ctx.arc(pc[0], pc[1], 9 * sc, 0, 6.2832); ctx.stroke(); ctx.fillStyle = rgba(MINT, .35 + .65 * hand.pulse); ctx.beginPath(); ctx.arc(pc[0], pc[1], 3 * sc, 0, 6.2832); ctx.fill();
    /* fingers: thumb first, then little finger to index */
    var order = [4, 3, 2, 1, 0];
    for (var o = 0; o < 5; o++) {
      f = F[order[o]]; var J = f.J;
      for (k = 0; k < 3; k++) {
        var w = (f.w - k * 1.1) * sc;
        ctx.shadowColor = rgba(f.col, .5); ctx.shadowBlur = 10; ctx.strokeStyle = rgba(f.col, .95); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(J[k][0], J[k][1]); ctx.lineTo(J[k + 1][0], J[k + 1][1]); ctx.stroke();
        ctx.shadowBlur = 0; ctx.strokeStyle = BG; ctx.lineWidth = w - 3.2 * sc; ctx.beginPath(); ctx.moveTo(J[k][0], J[k][1]); ctx.lineTo(J[k + 1][0], J[k + 1][1]); ctx.stroke();
      }
      ctx.fillStyle = rgba(f.col, .9); ctx.beginPath(); for (k = 0; k < 3; k++) { ctx.moveTo(J[k][0] + 2.3 * sc, J[k][1]); ctx.arc(J[k][0], J[k][1], 2.3 * sc, 0, 6.2832); } ctx.fill();
      ctx.shadowColor = rgba(MINT, .9); ctx.shadowBlur = 5 + 20 * f.f; ctx.fillStyle = rgba(MINT, .55 + .45 * f.f); ctx.beginPath(); ctx.arc(J[3][0], J[3][1], (2.6 + 1.6 * f.f) * sc, 0, 6.2832); ctx.fill(); ctx.shadowBlur = 0;
    }
  }

  /* ---------- run ---------- */
  var running = false, last = 0, seen = true;
  function frame(t) { if (!running) return; var dt = Math.min(.033, Math.max(.001, (t - last) / 1000)); last = t; clock += dt; move(dt); strings(dt); draw(); requestAnimationFrame(frame); }
  function go() { var want = seen && !document.hidden && !reduce; if (want && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); } else if (!want) running = false; }
  fit();
  var rt = 0; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(fit, 140); });
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { seen = es[0].isIntersecting; go(); }).observe(top);
  document.addEventListener('visibilitychange', go);
  for (var w = 0, n0 = reduce ? 240 : 40; w < n0; w++) { clock += 1 / 60; move(1 / 60); strings(1 / 60); }      /* never an empty first frame */
  draw(); if (!reduce) go();
  window.__hand = { bench: function (n) { var t = performance.now(); for (var i = 0; i < n; i++) { clock += 1 / 60; move(1 / 60); strings(1 / 60); draw(); } return (performance.now() - t) / n; }, state: function () { return { W: W, H: H, strings: S.length, rings: rings.length, x: hand.x, y: hand.y }; } };
})();
