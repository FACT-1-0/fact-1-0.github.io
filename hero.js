/* hero background: two dexterous robot hands at a harp, behind the title ("every note begins at the fingertip").
   The strings run the whole height of the first screen and thin out behind the title block; the hands are drawn
   after the robot hand in the FACT harp clip: polished silver shells, boxy phalanges with dark seams, tapered
   fingertips, a dark wrist motor. The nearer hand follows the pointer; with nobody pointing both play by themselves.
   Force: a fingertip that crosses a string plucks it (a pulse where they touch, the string rings, light runs along it).
   Action: the hand's own joints, curling in turn; pressing closes the hand.
   Track: every fingertip leaves its path behind it.
   Canvas 2D, no library. Strings are damped wave equations with fixed ends. */
(function () {
  var top = document.querySelector('.hero-top'), cv = document.getElementById('hand');
  if (!top || !cv || !cv.getContext) return;
  var ctx = cv.getContext('2d'), reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W = 1, H = 1, dpr = 1, sc = 1, clock = 0, K = 24, S = [], rings = [], beads = [], motes = [], narrow = false;
  var TB = { x0: 0, x1: 1, y0: 0, y1: 1 };
  var PINK = [246, 168, 212], LILAC = [195, 176, 232], MINT = [150, 232, 214], ROSE = [255, 128, 164], SKY = [132, 208, 255], SILVER = [222, 229, 242];
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; }

  function fit() {
    var r = cv.getBoundingClientRect(); W = Math.max(320, r.width); H = Math.max(240, r.height); dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    var inn = top.querySelector('.hero-in'), x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    if (inn) for (var c = 0; c < inn.children.length; c++) { var b = inn.children[c].getBoundingClientRect(); if (!b.width) continue; x0 = Math.min(x0, b.left); x1 = Math.max(x1, b.right); y0 = Math.min(y0, b.top); y1 = Math.max(y1, b.bottom); }
    if (x1 < x0) { x0 = r.left + W * .2; x1 = r.left + W * .8; y0 = r.top + H * .25; y1 = r.top + H * .7; }
    TB = { x0: x0 - r.left, x1: x1 - r.left, y0: y0 - r.top, y1: y1 - r.top };
    narrow = W < 760 || TB.x0 < 120;
    sc = Math.max(.8, Math.min(1.5, Math.min(W / 980, H / 600)));
    var n = Math.max(11, Math.round(W / (W < 700 ? 22 : 27))); S = [];
    for (var i = 0; i < n; i++) {
      var col = i % 7 === 0 ? ROSE : i % 7 === 3 ? SKY : SILVER;       /* a harp's C strings are red, its F strings blue */
      S.push({ x: (i + .5) * W / n, d: new Float32Array(K + 1), v: new Float32Array(K + 1), g: 0, c: 118 + 44 * (i / (n - 1)), col: col, base: col === SILVER ? .12 : .28 });
    }
    motes = []; for (var m = 0, nm = Math.round(Math.min(46, W / 30)); m < nm; m++) motes.push({ x: Math.random() * W, y: Math.random() * H, r: .7 + Math.random() * 1.6, s: 5 + Math.random() * 13, ph: Math.random() * 6.28, col: [PINK, LILAC, MINT][m % 3], a: .06 + Math.random() * .16 });
    for (var k = 0; k < HANDS.length; k++) { var hd = HANDS[k]; home(hd, 0); if (!hd.init) { hd.x = hd.tx; hd.y = hd.ty + 60; hd.init = true; } }
  }

  /* ---------- strings ---------- */
  function pluck(s, y, vx, col) {
    var ky = y / H * K, A = Math.max(-460, Math.min(460, vx * .5)); if (Math.abs(A) < 70) A = A < 0 ? -70 : 70;
    for (var k = Math.max(1, Math.ceil(ky - 4)); k <= Math.min(K - 1, Math.floor(ky + 4)); k++) s.v[k] += A * (1 - Math.abs(k - ky) / 4.5);
    s.g = Math.min(1, s.g + .85);
    if (rings.length < 40) rings.push({ x: s.x, y: y, t: 0, col: col });
    if (beads.length < 60) { beads.push({ s: s, y: y, v: -760, t: 0 }); beads.push({ s: s, y: y, v: 760, t: 0 }); }
  }
  function strings(dt) {
    var NS = Math.max(4, Math.ceil(dt * 165 / .55)), sdt = dt / NS, i, k, n;      /* enough substeps to stay stable on a slow frame */
    for (i = 0; i < S.length; i++) {
      var s = S[i], d = s.d, v = s.v, c2 = s.c * s.c;
      for (n = 0; n < NS; n++) {
        for (k = 1; k < K; k++) v[k] += (c2 * (d[k - 1] + d[k + 1] - 2 * d[k]) - 1.2 * v[k]) * sdt;
        for (k = 1; k < K; k++) { d[k] += v[k] * sdt; if (d[k] > 30) { d[k] = 30; if (v[k] > 0) v[k] = 0; } else if (d[k] < -30) { d[k] = -30; if (v[k] < 0) v[k] = 0; } }
      }
      var pv = 0; for (k = 1; k < K; k++) { var cvv = v[k]; v[k] = cvv + .06 * (pv + v[k + 1] - 2 * cvv); pv = cvv; }      /* the shortest waves die first */
      s.g *= Math.exp(-1.1 * dt);
    }
    for (i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > .8) rings.splice(i, 1); }
    for (i = beads.length - 1; i >= 0; i--) { var b = beads[i]; b.t += dt; b.y += b.v * dt; if (b.t > .75 || b.y < 0 || b.y > H) beads.splice(i, 1); }
    for (i = 0; i < motes.length; i++) { var m = motes[i]; m.y -= m.s * dt; m.x += Math.sin(clock * .6 + m.ph) * 5 * dt; if (m.y < -4) { m.y = H + 4; m.x = Math.random() * W; } }
  }
  function sx(s, y) { var g = Math.max(0, Math.min(K - .001, y / H * K)), k = Math.floor(g), f = g - k; return s.x + s.d[k] * (1 - f) + s.d[k + 1] * f; }

  /* ---------- hands: palm frame, x toward the little finger, y up the fingers; three joints a finger ---------- */
  var BASE = [
    { bx: -25, by: 38, a: -.18, L: [31, 21, 17], w: 14.2 },
    { bx: -8.500, by: 43, a: -.05, L: [35, 23, 18], w: 14.6 },
    { bx: 8.500, by: 41, a: .07, L: [32, 21, 17], w: 14.2 },
    { bx: 24.500, by: 35, a: .22, L: [25, 17, 14], w: 12.6 },
    { bx: -35, by: -8, a: -1.02, L: [27, 21, 17], w: 15.4, thumb: true }
  ];
  var TINT = [PINK, PINK, LILAC, MINT, MINT];
  function Hand(m) {
    this.m = m; this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.phi = -.3 * m; this.grip = 0; this.pulse = 0; this.init = false; this.tx = 0; this.ty = 0; this.al = 1; this.ph = m > 0 ? 0 : 2.3;
    this.F = BASE.map(function (b, i) { return { bx: b.bx, by: b.by, a: b.a, L: b.L, w: b.w, thumb: !!b.thumb, c: .3, f: 0, col: TINT[i], tr: [], px: null, J: [[0, 0], [0, 0], [0, 0], [0, 0]], D: [0, 0, 0] }; });
  }
  var HANDS = [new Hand(1), new Hand(-1)];       /* the right hand plays on the right of the title, the left hand on its left */
  var ptr = { x: 0, y: 0, t: -1e9, in: false, down: false };
  function at(e) { var r = cv.getBoundingClientRect(); ptr.x = (e.clientX - r.left) / r.width * W; ptr.y = (e.clientY - r.top) / r.height * H; ptr.t = performance.now(); ptr.in = true; }
  top.addEventListener('pointermove', at);
  top.addEventListener('pointerdown', function (e) { at(e); ptr.down = true; });
  window.addEventListener('pointerup', function () { ptr.down = false; });
  top.addEventListener('pointerleave', function () { ptr.in = false; ptr.down = false; });
  function toS(hd, x, y, o) { var X = x * sc * hd.m, Y = -y * sc, c = Math.cos(hd.phi), s = Math.sin(hd.phi); o[0] = hd.x + X * c - Y * s; o[1] = hd.y + X * s + Y * c; return o; }
  function home(hd) {                            /* where a hand plays when nobody is pointing */
    var t = clock + hd.ph;
    if (narrow) {
      hd.tx = W * (.5 + .3 * Math.sin(t * .31) * hd.m); hd.ty = Math.min(H - 60, TB.y1 + (128 + 10 * Math.sin(t * .7)) * sc);
    } else {
      var gap = hd.m > 0 ? W - TB.x1 : TB.x0, off = Math.max(gap * .5, 92 * sc), xc = hd.m > 0 ? W - off : off, ax = Math.max(18, Math.min(gap * .5 - 56 * sc, 150));
      var roomy = Math.max(0, Math.min(1, (gap - 170) / 120));      /* beside a wide title the hands play lower, under the author line */
      hd.tx = xc + ax * Math.sin(t * .33); hd.ty = (TB.y0 + TB.y1) / 2 + (150 - 84 * roomy) * sc + (30 + 28 * roomy) * Math.sin(t * .21 + 1);
    }
  }
  function move(dt) {
    var live = ptr.in && (performance.now() - ptr.t) < 5000, lead = !live ? -1 : narrow ? 0 : ptr.x > W / 2 ? 0 : 1;
    for (var h = 0; h < HANDS.length; h++) {
      var hd = HANDS[h], mine = lead === h, i;
      home(hd); if (mine) { hd.tx = ptr.x + 12 * sc * hd.m; hd.ty = ptr.y + 88 * sc; }
      var k = mine ? 70 : 9, cd = mine ? 15 : 5.5;
      hd.vx += ((hd.tx - hd.x) * k - hd.vx * cd) * dt; hd.vy += ((hd.ty - hd.y) * k - hd.vy * cd) * dt; hd.x += hd.vx * dt; hd.y += hd.vy * dt;
      var tp = -.3 * hd.m - Math.max(-.42, Math.min(.42, hd.vx * .0011)) + .07 * Math.sin(clock * .8 + hd.ph);
      hd.phi += (tp - hd.phi) * Math.min(1, 7 * dt); hd.grip += ((mine && ptr.down ? 1 : 0) - hd.grip) * Math.min(1, 12 * dt); hd.pulse *= Math.exp(-3 * dt);
      hd.al += ((narrow && h === 1 ? 0 : 1) - hd.al) * Math.min(1, 6 * dt);
      for (i = 0; i < 5; i++) {
        var f = hd.F[i], play = f.thumb ? .3 + .28 * Math.sin(clock * 1.5 + hd.ph) : .14 + .58 * Math.pow(Math.max(0, Math.sin(clock * 2.7 + hd.ph - i * 1.15)), 2);
        var tc = play * (1 - hd.grip) + .96 * hd.grip; f.c += (tc - f.c) * Math.min(1, 13 * dt); f.f *= Math.exp(-4 * dt);
        var c = f.c, A = f.thumb ? f.a + .78 * c : f.a * (1 - .45 * c), fs = f.thumb ? .5 : 1, th = 0, x = f.bx, y = f.by, dx = Math.sin(A), dy = Math.cos(A), fl = [1.15, 1.45, .9];
        toS(hd, x, y, f.J[0]);
        for (var j = 0; j < 3; j++) { th += c * fl[j] * fs; f.D[j] = Math.min(1, th / 2.4); x += dx * f.L[j] * Math.cos(th); y += dy * f.L[j] * Math.cos(th); toS(hd, x, y, f.J[j + 1]); }
        var tip = f.J[3];
        if (f.px !== null && dt > 0 && hd.al > .5) {
          for (var n = 0; n < S.length; n++) { var s = S[n]; if ((f.px - s.x) * (tip[0] - s.x) < 0 && tip[1] > 4 && tip[1] < H - 4) { pluck(s, tip[1], (tip[0] - f.px) / dt, f.col); f.f = 1; hd.pulse = Math.min(1, hd.pulse + .5); } }
        }
        f.px = tip[0]; f.tr.push(tip[0], tip[1]); if (f.tr.length > 84) f.tr.splice(0, 2);
      }
    }
  }

  /* ---------- drawing ---------- */
  function shade(v, k) { return Math.round(v * k); }
  function metal(x0, y0, x1, y1, dark) {           /* polished silver across a shell, light from the left; a little of the page's pink and mint in its edges */
    var g = ctx.createLinearGradient(x0, y0, x1, y1), k = 1 - .42 * dark;
    function c(r, gg, b) { return 'rgb(' + shade(r, k) + ',' + shade(gg, k) + ',' + shade(b, k) + ')'; }
    g.addColorStop(0, c(120, 104, 128)); g.addColorStop(.1, c(176, 178, 194)); g.addColorStop(.3, c(240, 243, 248)); g.addColorStop(.44, c(255, 255, 255));
    g.addColorStop(.62, c(206, 212, 222)); g.addColorStop(.86, c(128, 138, 152)); g.addColorStop(1, c(70, 96, 100));
    return g;
  }
  function seg(ax, ay, bx, by, w0, w1, tipped, dark) {   /* one phalanx: a boxy shell, or a tapered fingertip */
    var dx = bx - ax, dy = by - ay, L = Math.max(1.5, Math.hypot(dx, dy)), h0 = w0 / 2, h1 = w1 / 2, r = Math.min(h1 * .55, L * .3);
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(Math.atan2(dy, dx)); ctx.beginPath();
    if (!tipped) {
      ctx.moveTo(r, -h0); ctx.lineTo(L - r, -h1); ctx.quadraticCurveTo(L, -h1, L, -h1 + r); ctx.lineTo(L, h1 - r); ctx.quadraticCurveTo(L, h1, L - r, h1);
      ctx.lineTo(r, h0); ctx.quadraticCurveTo(0, h0, 0, h0 - r); ctx.lineTo(0, -h0 + r); ctx.quadraticCurveTo(0, -h0, r, -h0);
    } else {
      ctx.moveTo(r, -h0); ctx.lineTo(L * .4, -h0 * .97); ctx.bezierCurveTo(L * .8, -h0 * .9, L, -h0 * .5, L, 0); ctx.bezierCurveTo(L, h0 * .5, L * .8, h0 * .9, L * .4, h0 * .97);
      ctx.lineTo(r, h0); ctx.quadraticCurveTo(0, h0, 0, h0 - r); ctx.lineTo(0, -h0 + r); ctx.quadraticCurveTo(0, -h0, r, -h0);
    }
    ctx.closePath(); ctx.fillStyle = metal(0, -h0, 0, h0, dark); ctx.fill(); ctx.strokeStyle = 'rgba(8,11,17,.8)'; ctx.lineWidth = .9; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (.6 * (1 - dark)).toFixed(2) + ')'; ctx.lineWidth = Math.max(.8, w0 * .075); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(L * .16, -h0 * .3); ctx.lineTo(L * (tipped ? .62 : .82), -h1 * (tipped ? .26 : .3)); ctx.stroke();
    if (!tipped && L > 9) { ctx.strokeStyle = 'rgba(20,24,34,.28)'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(L * .5, -h0 * .82); ctx.lineTo(L * .5, h0 * .82); ctx.stroke(); }
    ctx.restore();
  }
  function blob(P) {                              /* a smooth closed outline through the midpoints of P */
    var n = P.length, i, a = P[n - 1], b = P[0]; ctx.beginPath(); ctx.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    for (i = 0; i < n; i++) { a = P[i]; b = P[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
    ctx.closePath();
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath(); }
  var PALM = [[-31, 33], [-18, 44], [0, 47], [18, 44], [32, 34], [37, 4], [32, -30], [20, -41], [-18, -41], [-29, -33], [-36, -6]];
  var THENAR = [[-27, 10], [-43, 2], [-44, -20], [-34, -33], [-22, -30]];
  function drawHand(hd) {
    if (hd.al < .02) return;
    var i, k, f, lit = hd.m;                      /* in the mirrored frame the light still comes from the screen's left */
    ctx.save(); ctx.globalAlpha = hd.al; ctx.translate(hd.x, hd.y); ctx.rotate(hd.phi); ctx.scale(sc * hd.m, -sc); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    /* forearm link, fading out; the dark wrist motor; the silver wrist ring */
    var ag = ctx.createLinearGradient(0, -96, 0, -250); ag.addColorStop(0, 'rgba(46,51,62,1)'); ag.addColorStop(1, 'rgba(46,51,62,0)');
    ctx.fillStyle = ag; rr(-19, -250, 38, 158, 6); ctx.fill();
    var eg = ctx.createLinearGradient(0, -96, 0, -230); eg.addColorStop(0, 'rgba(150,158,176,.5)'); eg.addColorStop(1, 'rgba(150,158,176,0)');
    ctx.strokeStyle = eg; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-12 * lit, -98); ctx.lineTo(-12 * lit, -240); ctx.stroke();
    var mg = ctx.createLinearGradient(-26 * lit, 0, 26 * lit, 0); mg.addColorStop(0, '#1b1f27'); mg.addColorStop(.26, '#5a6170'); mg.addColorStop(.42, '#3a404c'); mg.addColorStop(.8, '#1e222a'); mg.addColorStop(1, '#0f1217');
    ctx.fillStyle = mg; rr(-26, -100, 52, 50, 9); ctx.fill(); ctx.strokeStyle = 'rgba(6,8,12,.9)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.moveTo(-22, -74); ctx.lineTo(22, -74); ctx.stroke();
    ctx.fillStyle = metal(-22 * lit, 0, 22 * lit, 0, .08); rr(-22, -54, 44, 16, 4); ctx.fill(); ctx.strokeStyle = 'rgba(8,11,17,.8)'; ctx.stroke();
    /* the thumb's base, then the back of the hand */
    ctx.fillStyle = metal(lit > 0 ? -46 : -18, 0, lit > 0 ? -18 : -46, 0, .22); blob(THENAR); ctx.fill(); ctx.strokeStyle = 'rgba(8,11,17,.8)'; ctx.stroke();
    ctx.shadowColor = 'rgba(195,176,232,.32)'; ctx.shadowBlur = 22;
    ctx.fillStyle = metal(-40 * lit, 0, 40 * lit, 0, 0); blob(PALM); ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(8,11,17,.85)'; ctx.lineWidth = 1; ctx.stroke();
    var hg = ctx.createRadialGradient(-12 * lit, 20, 2, -12 * lit, 20, 46); hg.addColorStop(0, 'rgba(255,255,255,.6)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg; blob(PALM); ctx.fill();
    var lg = ctx.createLinearGradient(0, -6, 0, -42); lg.addColorStop(0, 'rgba(60,66,86,0)'); lg.addColorStop(1, 'rgba(60,66,86,.42)'); ctx.fillStyle = lg; blob(PALM); ctx.fill();
    ctx.strokeStyle = 'rgba(18,22,32,.5)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(-30, 23); ctx.quadraticCurveTo(0, 33, 31, 22); ctx.stroke();      /* seams */
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(-29, 21.500); ctx.quadraticCurveTo(0, 31.500, 30, 20.500); ctx.stroke();
    ctx.strokeStyle = 'rgba(18,22,32,.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-30, -24); ctx.quadraticCurveTo(0, -29, 31, -23); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,46,62,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(2, -2, 10.5, 0, 6.2832); ctx.stroke();                                 /* the round emblem on the back */
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = .7; ctx.beginPath(); ctx.arc(2, -2.800, 10.5, .3, 2.8); ctx.stroke();
    ctx.fillStyle = rgba(MINT, .5 + .5 * hd.pulse); ctx.shadowColor = rgba(MINT, .9); ctx.shadowBlur = 4 + 16 * hd.pulse; ctx.beginPath(); ctx.arc(2, -2, 2.2 + hd.pulse, 0, 6.2832); ctx.fill(); ctx.shadowBlur = 0;
    ctx.restore();
    /* fingers, in screen space: thumb first, then little finger to index */
    ctx.save(); ctx.globalAlpha = hd.al; ctx.lineCap = 'round';
    var order = [4, 3, 2, 1, 0];
    for (var o = 0; o < 5; o++) {
      f = hd.F[order[o]]; var J = f.J, w = f.w * sc;
      ctx.strokeStyle = '#0d1016'; ctx.lineWidth = w * .74; ctx.beginPath(); ctx.moveTo(J[0][0], J[0][1]); for (k = 1; k < 3; k++) ctx.lineTo(J[k][0], J[k][1]); ctx.stroke();   /* the dark mechanism in the seams */
      ctx.fillStyle = '#0d1016'; ctx.beginPath(); ctx.arc(J[0][0], J[0][1], w * .56, 0, 6.2832); ctx.fill();
      for (k = 0; k < 3; k++) {
        var ax = J[k][0], ay = J[k][1], bx = J[k + 1][0], by = J[k + 1][1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) + 1e-3, g = Math.min(1.7 * sc, L * .2);
        seg(ax + dx / L * g, ay + dy / L * g, bx - (k < 2 ? dx / L * g : 0), by - (k < 2 ? dy / L * g : 0), w * (1 - k * .06), w * (1 - (k + 1) * .06), k === 2, f.D[k] * .8);
      }
      if (f.f > .03) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = rgba(f.col, .5 * f.f); ctx.shadowColor = rgba(f.col, .9); ctx.shadowBlur = 18 * f.f; ctx.beginPath(); ctx.arc(J[3][0], J[3][1], (3 + 3 * f.f) * sc, 0, 6.2832); ctx.fill(); ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'source-over'; }
    }
    ctx.restore();
  }
  function draw() {
    var i, k, s, f, h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < motes.length; i++) { var m = motes[i]; ctx.fillStyle = rgba(m.col, m.a * (.6 + .4 * Math.sin(clock * 1.3 + m.ph))); ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.2832); ctx.fill(); }
    for (i = 0; i < S.length; i++) {                 /* strings, with a slow sheen passing over them */
      s = S[i]; var amp = 0; for (k = 1; k < K; k += 2) amp = Math.max(amp, Math.abs(s.d[k])); var g = Math.min(1, s.g + amp / 20);
      ctx.beginPath(); ctx.moveTo(s.x, 0); for (k = 1; k <= K; k++) ctx.lineTo(s.x + s.d[k], k / K * H);
      if (g > .04) { ctx.strokeStyle = rgba(s.col, .11 * g); ctx.lineWidth = 7; ctx.stroke(); }
      ctx.strokeStyle = rgba(s.col, s.base * (1 + .45 * Math.sin(clock * .7 - i * .34)) + .72 * g); ctx.lineWidth = 1 + .8 * g; ctx.stroke();
    }
    for (i = 0; i < beads.length; i++) {             /* light running along a plucked string */
      var b = beads[i], q0 = 1 - b.t / .75, bx = sx(b.s, b.y);
      ctx.fillStyle = rgba(b.s.col, .85 * q0 * q0); ctx.beginPath(); ctx.arc(bx, b.y, 1.2 + 1.6 * q0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = rgba(b.s.col, .16 * q0); ctx.beginPath(); ctx.arc(bx, b.y, 7 * q0, 0, 6.2832); ctx.fill();
    }
    for (i = 0; i < rings.length; i++) {             /* force: a pulse where a fingertip met a string */
      var r = rings[i], q = r.t / .8;
      ctx.strokeStyle = rgba(r.col, .7 * (1 - q) * (1 - q)); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(r.x, r.y, (5 + 58 * Math.sqrt(q)) * sc, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = rgba(r.col, .5 * (1 - q)); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(r.x, r.y, (3 + 28 * q) * sc, 0, 6.2832); ctx.stroke();
    }
    for (h = 0; h < HANDS.length; h++) for (i = 0; i < 5; i++) {     /* track: where each fingertip has been */
      f = HANDS[h].F[i]; var n = f.tr.length / 2, al = HANDS[h].al;
      for (var bb = 0; bb < 3; bb++) {
        var a0 = Math.floor(n * bb / 3), a1 = Math.min(n - 1, Math.floor(n * (bb + 1) / 3)); if (a1 - a0 < 1) continue;
        ctx.strokeStyle = rgba(f.col, [.06, .15, .32][bb] * al); ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(f.tr[2 * a0], f.tr[2 * a0 + 1]);
        for (k = a0 + 1; k <= a1; k++) ctx.lineTo(f.tr[2 * k], f.tr[2 * k + 1]); ctx.stroke();
      }
    }
    /* the strings thin out behind the title block, with no edge to it */
    var cx = (TB.x0 + TB.x1) / 2, cy = (TB.y0 + TB.y1) / 2, rx = (TB.x1 - TB.x0) * .62 + 50, ry = (TB.y1 - TB.y0) * .64 + 40;
    ctx.globalCompositeOperation = 'destination-out'; ctx.save(); ctx.translate(cx, cy); ctx.scale(rx, ry);
    var eg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); eg.addColorStop(0, 'rgba(0,0,0,.84)'); eg.addColorStop(.55, 'rgba(0,0,0,.74)'); eg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 6.2832); ctx.fill(); ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    drawHand(HANDS[1]); drawHand(HANDS[0]);
  }

  /* ---------- run ---------- */
  var running = false, last = 0, seen = true;
  function frame(t) { if (!running) return; var dt = Math.min(.033, Math.max(.001, (t - last) / 1000)); last = t; clock += dt; move(dt); strings(dt); draw(); requestAnimationFrame(frame); }
  function go() { var want = seen && !document.hidden && !reduce; if (want && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); } else if (!want) running = false; }
  fit();
  var rt = 0; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(fit, 140); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  window.addEventListener('load', fit);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { seen = es[0].isIntersecting; go(); }).observe(top);
  document.addEventListener('visibilitychange', go);
  for (var w = 0, n0 = reduce ? 240 : 50; w < n0; w++) { clock += 1 / 60; move(1 / 60); strings(1 / 60); }      /* never an empty first frame */
  draw(); if (!reduce) go();
  window.__hand = { bench: function (n) { var t = performance.now(); for (var i = 0; i < n; i++) { clock += 1 / 60; move(1 / 60); strings(1 / 60); draw(); } return (performance.now() - t) / n; }, state: function () { return { W: W, H: H, sc: sc, narrow: narrow, strings: S.length, rings: rings.length, TB: TB, hands: HANDS.map(function (h) { return [Math.round(h.x), Math.round(h.y), +h.al.toFixed(2)]; }) }; } };
})();
