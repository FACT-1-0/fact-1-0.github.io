/* FACT hero, v6: two Sharpa Wave hands at a harp, drawn in real 3D.
   WebGL2, no library. The hand is the vendor's own model (assets/sharpa_wave.bin, packed from the
   Sharpa Wave URDF, Apache-2.0, see assets/SHARPA_NOTICE.txt): 22 joints, forward kinematics here.
   Strings are damped wave equations; a finger that passes through the string plane drags the
   string it meets and lets it go, which is the only thing that ever plucks one. */
(() => {
'use strict';
const cv = document.getElementById('hand');
if (!cv) return;
const gl = cv.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
if (!gl) { cv.style.display = 'none'; return; }
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hero = cv.parentElement, block = hero.querySelector('.hero-in');

/* ───────── tunables ───────── */
const P = {
  fov: 24 * Math.PI / 180, yaw0: -0.20, pitch0: 0.035,
  sp: 0.0265,            // string spacing, m
  zA: 0.046,             // knuckles in front of the string plane, m
  side: -1, lean: 0.62, dive: 0.55, roll: 0.35, tilt: -0.18,
  rest: [.30, .52, .30], pull: [.50, .80, .45], spread: .075, thumb: [.55, .10, .25, .28],
  rt: 0.0075, umax: 0.0215,
  glide: 0.05, T: 3.4,
  exposure: 0.64, bloom: 0.5, freeze: -1,
};

/* ───────── small matrix kit (column-major) ───────── */
const mat = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
function mul(o, a, b) {
  for (let c = 0; c < 16; c += 4) {
    const b0 = b[c], b1 = b[c + 1], b2 = b[c + 2], b3 = b[c + 3];
    o[c] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    o[c + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    o[c + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    o[c + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return o;
}
function rpy(o, r, p, y, tx, ty, tz) {          // URDF: R = Rz(yaw) Ry(pitch) Rx(roll)
  const cr = Math.cos(r), sr = Math.sin(r), cp = Math.cos(p), sp = Math.sin(p), cy = Math.cos(y), sy = Math.sin(y);
  o[0] = cy * cp; o[1] = sy * cp; o[2] = -sp; o[3] = 0;
  o[4] = cy * sp * sr - sy * cr; o[5] = sy * sp * sr + cy * cr; o[6] = cp * sr; o[7] = 0;
  o[8] = cy * sp * cr + sy * sr; o[9] = sy * sp * cr - cy * sr; o[10] = cp * cr; o[11] = 0;
  o[12] = tx; o[13] = ty; o[14] = tz; o[15] = 1; return o;
}
function rotZ(o, a, q) {                         // o = a · Rz(q)
  const c = Math.cos(q), s = Math.sin(q);
  for (let i = 0; i < 4; i++) { const x = a[i], y = a[4 + i]; o[i] = x * c + y * s; o[4 + i] = -x * s + y * c; o[8 + i] = a[8 + i]; o[12 + i] = a[12 + i]; }
  return o;
}
function persp(o, fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
function ortho(o, l, r, b, t, n, f) { o.fill(0); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n); o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1; return o; }
const nrm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function lookAt(o, e, c, up) {
  const f = nrm([c[0] - e[0], c[1] - e[1], c[2] - e[2]]), s = nrm(cross(f, up)), u = cross(s, f);
  o[0] = s[0]; o[4] = s[1]; o[8] = s[2]; o[12] = -dot(s, e);
  o[1] = u[0]; o[5] = u[1]; o[9] = u[2]; o[13] = -dot(u, e);
  o[2] = -f[0]; o[6] = -f[1]; o[10] = -f[2]; o[14] = dot(f, e);
  o[3] = 0; o[7] = 0; o[11] = 0; o[15] = 1; return o;
}
function inv(o, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7], a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; d = 1 / d;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d; o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d; o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d; o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d; o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return o;
}
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/* ───────── shaders ───────── */
const LIGHTS = `
const vec3 KEY=vec3(-.36,.66,.66), PINK=vec3(.80,.16,-.58), MINT=vec3(-.82,.10,-.56), FILL=vec3(.12,-.72,.68);
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
float sb(vec3 d, vec3 l, float s, float w){ float c=dot(d,normalize(l)); return smoothstep(cos(min(s+w*1.5,3.1)), cos(s*.55), c)/(1.+w*5.); }
vec3 env(vec3 d, float r){
  float w=mix(.02,.62,r);
  vec3 c=mix(vec3(.010,.014,.024), vec3(.055,.07,.10), smoothstep(-.5,1.,d.y));
  c+=vec3(1.,.98,.96)*2.1*sb(d,KEY,.30,w);
  c+=vec3(.72,.82,1.)*1.5*smoothstep(.05+w*.22,0.,abs(d.y-.16))*smoothstep(-.1,.7,d.z)/(1.+w*3.);
  c+=vec3(1.,.36,.72)*2.6*sb(d,PINK,.36,w);
  c+=vec3(.30,.96,.86)*2.1*sb(d,MINT,.36,w);
  c+=vec3(.62,.60,1.)*.55*sb(d,FILL,.55,w);
  c+=vec3(.9,.95,1.)*.5*sb(d,vec3(0.,.25,1.),.16,w);
  return c; }`;
const VS_MESH = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec2 aN;
uniform mat4 uM,uVP,uL; uniform vec3 uLo; uniform float uSc;
out vec3 vW,vN; out vec4 vL;
vec3 oct(vec2 e){ vec3 v=vec3(e,1.-abs(e.x)-abs(e.y)); float t=max(-v.z,0.); v.x+=v.x>=0.?-t:t; v.y+=v.y>=0.?-t:t; return normalize(v); }
void main(){ vec4 w=uM*vec4(uLo+aP*uSc,1.); vW=w.xyz; vN=mat3(uM)*oct(aN); vL=uL*w; gl_Position=uVP*w; }`;
const FS_DEPTH = `#version 300 es
precision mediump float; out vec4 o; void main(){ o=vec4(1.); }`;
const FS_MESH = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW,vN; in vec4 vL; out vec4 o;
uniform vec3 uCam,uBase,uGlowC; uniform float uMetal,uRough,uGlow,uFade,uExp; uniform sampler2DShadow uSh;
${LIGHTS}
float D(float nh,float a){ float a2=a*a, d=nh*nh*(a2-1.)+1.; return a2/(3.14159*d*d); }
float G(float nv,float nl,float a){ float k=a*.5; return 1./((nv*(1.-k)+k)*(nl*(1.-k)+k)*4.); }
vec3 lit(vec3 N,vec3 V,vec3 Ld,vec3 Lc,vec3 F0,vec3 dif,float a){
  vec3 L=normalize(Ld), H=normalize(L+V); float nl=max(dot(N,L),0.), nv=max(dot(N,V),.001), nh=max(dot(N,H),0.), vh=max(dot(V,H),0.);
  vec3 F=F0+(1.-F0)*pow(1.-vh,5.);
  return (dif*(1.-F)/3.14159 + F*D(nh,a)*G(nv,nl,a))*Lc*nl; }
float shadow(){
  vec3 p=vL.xyz/vL.w*.5+.5; if(p.x<0.||p.x>1.||p.y<0.||p.y>1.||p.z>1.) return 1.;
  float s=0., t=1./1024.; p.z-=.0016;
  for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=texture(uSh, vec3(p.xy+vec2(float(i),float(j))*t*1.3, p.z));
  return s/9.; }
void main(){
  vec3 N=normalize(vN), V=normalize(uCam-vW); if(dot(N,V)<0.) N=-N;
  float a=max(uRough*uRough,.03), nv=max(dot(N,V),.001);
  vec3 F0=mix(vec3(.04),uBase,uMetal), dif=uBase*(1.-uMetal);
  float sh=shadow();
  vec3 c=lit(N,V,KEY,vec3(1.,.97,.93)*2.7,F0,dif,a)*sh;
  c+=lit(N,V,PINK,vec3(1.,.34,.70)*3.0,F0,dif,a);
  c+=lit(N,V,MINT,vec3(.28,.95,.84)*2.6,F0,dif,a);
  c+=lit(N,V,vec3(.15,.2,1.),vec3(.80,.84,1.)*1.1,F0,dif,a)*mix(.6,1.,sh);
  vec3 R=reflect(-V,N);
  vec4 r4=uRough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);
  float a004=min(r4.x*r4.x,exp2(-9.28*nv))*r4.x+r4.y; vec2 ab=vec2(-1.04,1.04)*a004+r4.zw;
  float occ=mix(.55,1.,sh);
  c+=env(R,uRough)*(F0*ab.x+ab.y)*occ;
  c+=env(N,1.)*dif*1.5*occ;
  c+=uGlowC*uGlow*(1.6+2.4*pow(1.-nv,2.));
  c=pow(aces(c*uExp),vec3(1./2.2));
  o=vec4(c,1.)*uFade; }`;
const VS_STR = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aS; layout(location=2) in float aU; layout(location=3) in vec3 aC; layout(location=4) in vec2 aE;
uniform mat4 uVP; out vec3 vW,vS,vC; out float vU; out vec2 vE;
void main(){ vW=aP; vS=aS; vU=aU; vC=aC; vE=aE; gl_Position=uVP*vec4(aP,1.); }`;
const FS_STR = `#version 300 es
precision highp float;
in vec3 vW,vS,vC; in float vU; in vec2 vE; out vec4 o;
uniform vec3 uCam; uniform vec4 uTB; uniform float uFeather,uExp,uSheet;
${LIGHTS}
void main(){
  vec3 V=normalize(uCam-vW), S=normalize(vS);
  float w=uSheet>.5?0.:vU;
  vec3 N=normalize(S*w+V*sqrt(max(1.-w*w,0.)));
  vec3 T=normalize(cross(S,V));
  vec3 c=vC*(.035+.22*max(dot(N,normalize(KEY)),0.));
  vec3 Lk=normalize(KEY), H=normalize(Lk+V); float th=dot(T,H); c+=vec3(1.)*pow(max(1.-th*th,0.),90.)*.45*max(dot(N,Lk),0.);
  c+=vec3(1.,.36,.72)*pow(max(dot(N,normalize(PINK)),0.),2.)*.42;
  c+=vec3(.30,.96,.86)*pow(max(dot(N,normalize(MINT)),0.),2.)*.34;
  c+=env(reflect(-V,N),.25)*.10;
  c+=vC*vE.x*(2.2+1.2*(1.-w*w));
  c=pow(aces(c*uExp),vec3(1./2.2));
  vec2 p=gl_FragCoord.xy, h=(uTB.zw-uTB.xy)*.5, q=abs(p-(uTB.xy+uTB.zw)*.5)-h;
  float sd=length(max(q,0.))+min(max(q.x,q.y),0.);
  float m=mix(.07,1.,smoothstep(-uFeather*.25,uFeather,sd));
  float dw=uSheet>.5?.55+1.9*pow(abs(vU),6.):1.;
  o=vec4(c,1.)*min(vE.y*dw,1.)*m; }`;
const VS_PT = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; layout(location=2) in float aS;
uniform mat4 uVP; uniform float uPx; out vec4 vC;
void main(){ gl_Position=uVP*vec4(aP,1.); gl_PointSize=clamp(aS*uPx/gl_Position.w,1.5,420.); vC=aC; }`;
const FS_PT = `#version 300 es
precision highp float; in vec4 vC; out vec4 o;
void main(){ float d=length(gl_PointCoord-.5)*2.;
  if(vC.a>=3.){ float l=vC.a-3.; float g=exp(-pow((d-.86)/.05,2.))+.4*exp(-pow((d-.60)/.04,2.))*l; vec3 r=vC.rgb*g*l*l*.30; o=vec4(r,max(r.r,max(r.g,r.b))*.7); return; }
  float a=mix(pow(max(1.-d,0.),2.2), smoothstep(1.,.82,d)*(.55+.45*smoothstep(.5,.95,d)), vC.a>1.?1.:0.);
  vec3 c=vC.rgb*a*min(vC.a,1.)*(vC.a>1.?(vC.a-1.):1.); o=vec4(c, max(c.r,max(c.g,c.b))*.7); }`;
const VS_FS = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const FS_BRIGHT = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx;
void main(){ vec4 c=vec4(0.); for(int i=0;i<2;i++) for(int j=0;j<2;j++) c+=texture(uT,uv+(vec2(float(i),float(j))-.5)*uPx*2.);
  c*=.25; float l=max(c.r,max(c.g,c.b)); o=c*smoothstep(.46,.95,l); }`;
const FS_BLUR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uT; uniform vec2 uD;
void main(){ o=texture(uT,uv)*.227+ (texture(uT,uv+uD*1.385)+texture(uT,uv-uD*1.385))*.316 + (texture(uT,uv+uD*3.231)+texture(uT,uv-uD*3.231))*.0703; }`;
const FS_OUT = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uT,uB,uB2; uniform float uK;
void main(){ vec4 s=texture(uT,uv), b=texture(uB,uv)*.9+texture(uB2,uv)*1.1; vec3 g=b.rgb*uK;
  o=vec4(s.rgb+g, clamp(s.a+max(g.r,max(g.g,g.b)),0.,1.)); }`;

function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').slice(0, 4).join('\n')); return s; }
function prog(vs, fs) {
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  return { p, u };
}
let PG, ERR = '';
try {
  PG = { mesh: prog(VS_MESH, FS_MESH), depth: prog(VS_MESH, FS_DEPTH), str: prog(VS_STR, FS_STR), pt: prog(VS_PT, FS_PT), bright: prog(VS_FS, FS_BRIGHT), blur: prog(VS_FS, FS_BLUR), out: prog(VS_FS, FS_OUT) };
} catch (e) { ERR = String(e.message || e); console.warn('hero3d', ERR); cv.style.display = 'none'; window.__hand = { state: () => ({ ok: false, err: ERR }) }; return; }

/* ───────── model ───────── */
let LINKS = null, MESH = [], ARM = null, loaded = 0, fadeT = 0;
const MATS = [
  { base: [.86, .875, .91], metal: .78, rough: .36 },      // shell: satin silver
  { base: [.27, .28, .32], metal: .70, rough: .42 },      // joints and wrist: gunmetal
  { base: [.022, .022, .028], metal: 0, rough: .50 },      // elastomer pads
  { base: [.075, .08, .095], metal: .55, rough: .38 },     // forearm
];
function vao(buf, vo, nv, io, ni) {
  const v = gl.createVertexArray(); gl.bindVertexArray(v);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, vo, nv * 8), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 8, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.BYTE, true, 8, 6);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(buf, io, ni * 2), gl.STATIC_DRAW);
  gl.bindVertexArray(null); return v;
}
function lathe(prof, seg) {                       // a turned part about z (profile: [z, r]), for the forearm
  const n = prof.length, V = new ArrayBuffer(n * (seg + 1) * 8), dv = new DataView(V), I = new Uint16Array((n - 1) * seg * 6);
  let rmax = 0, z0 = 1e9, z1 = -1e9;
  for (const [z, r] of prof) { rmax = Math.max(rmax, r); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const lo = [-rmax, -rmax, z0], sc = Math.max(2 * rmax, z1 - z0);
  for (let i = 0; i < n; i++) {
    const a = prof[Math.max(i - 1, 0)], b = prof[Math.min(i + 1, n - 1)];
    // tangent along the profile is (dz, dr); the outward normal is (dr, -dz) turned to point away from the axis
    let dz = b[0] - a[0], dr = b[1] - a[1], nr = -dz, nz = dr; if (nr < 0) { nr = -nr; nz = -nz; }
    const l = Math.hypot(nz, nr) || 1; nz /= l; nr /= l;
    for (let s = 0; s <= seg; s++) {
      const t = s / seg * Math.PI * 2, c = Math.cos(t), si = Math.sin(t), o = (i * (seg + 1) + s) * 8;
      const p = [prof[i][1] * c, prof[i][1] * si, prof[i][0]], N = [nr * c, nr * si, nz];
      for (let k = 0; k < 3; k++) dv.setUint16(o + k * 2, Math.round((p[k] - lo[k]) / sc * 65535), true);
      const sum = Math.abs(N[0]) + Math.abs(N[1]) + Math.abs(N[2]); let ox = N[0] / sum, oy = N[1] / sum;
      if (N[2] < 0) { const tx = (1 - Math.abs(oy)) * (ox >= 0 ? 1 : -1), ty = (1 - Math.abs(ox)) * (oy >= 0 ? 1 : -1); ox = tx; oy = ty; }
      dv.setInt8(o + 6, Math.round(ox * 127)); dv.setInt8(o + 7, Math.round(oy * 127));
    }
  }
  let q = 0;
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < seg; s++) { const a = i * (seg + 1) + s, b = a + seg + 1; I[q++] = a; I[q++] = b; I[q++] = a + 1; I[q++] = a + 1; I[q++] = b; I[q++] = b + 1; }
  const buf = new ArrayBuffer(V.byteLength + I.byteLength); new Uint8Array(buf).set(new Uint8Array(V)); new Uint8Array(buf).set(new Uint8Array(I.buffer), V.byteLength);
  return { v: vao(buf, 0, n * (seg + 1), V.byteLength, I.length), ni: I.length, lo, sc };
}
fetch('assets/sharpa_wave.bin?v=1').then(r => { if (!r.ok) throw new Error('model ' + r.status); return r.arrayBuffer(); }).then(buf => {
  const dv = new DataView(buf), hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), data = buf.slice(8 + hl);
  MESH = head.meshes.map(m => ({ v: vao(data, m.vo, m.nv, m.io, m.ni), ni: m.ni, lo: m.lo, sc: m.sc }));
  const pr = [[-.0285, .0205], [-.031, .0232], [-.047, .0238], [-.049, .0212], [-.055, .0212], [-.057, .0262], [-.075, .0272], [-.20, .031], [-.21, .0335], [-.225, .0335], [-.235, .031], [-.46, .036], [-.9, .040]];
  ARM = lathe(pr, 40);
  LINKS = head.links.map(l => ({ ...l, O: l.parent < 0 ? mat() : rpy(mat(), l.rpy[0], l.rpy[1], l.rpy[2], l.xyz[0], l.xyz[1], l.xyz[2]) }));
  for (const h of HANDS) h.bind();
  loaded = 1; kick();
}).catch(e => { ERR = String(e.message || e); console.warn('hero3d', ERR); });

/* ───────── hands ───────── */
const FING = ['index', 'middle', 'ring', 'pinky'];
const T0 = mat(), T1 = mat(), IDN = mat();
class Hand {
  constructor(m) {
    this.m = m; this.base = mat(); this.W = null; this.q = null; this.J = {};
    this.ax = 0; this.ay = 0; this.vx = 0; this.vy = 0; this.hx = 0; this.hy = 0; this.init = 0; this.px = null;
    this.curl = [0, 0, 0, 0, 0]; this.dip = 0; this.glow = [0, 0, 0, 0, 0];
    this.hold = [-1, -1, -1, -1, -1]; this.side = [1, 1, 1, 1, 1]; this.pp = [null, null, null, null, null];
    this.L = mat(); this.ph = m > 0 ? 0 : .43; this.ctr = [0, 0, 0]; this.f = [0, 1, 0];
  }
  bind() {
    this.W = LINKS.map(() => mat()); this.q = new Float32Array(LINKS.length);
    LINKS.forEach((l, i) => { if (l.joint) this.J[l.joint] = i; });
    const ix = n => LINKS.findIndex(l => l.name === n);
    this.chain = FING.map(f => [ix(f + '_PP'), ix(f + '_MP'), ix(f + '_DP'), ix(f + '_fingertip')]);
    this.chain.push([ix('thumb_PP'), ix('thumb_DP'), ix('thumb_fingertip')]);
    this.pad = FING.map(f => ix(f + '_elastomer')).concat([ix('thumb_elastomer')]);
  }
  set(n, v) { const i = this.J[n], l = LINKS[i]; this.q[i] = clamp(v, l.lo, l.hi); }
  pose(t) {
    const c = this.curl, R = P.rest, K = P.pull;
    for (let k = 0; k < 4; k++) {
      const f = FING[k], x = c[k], lift = (1 - this.dip) * (1 - x);
      this.set(f + '_MCP_FE', R[0] + K[0] * x - .26 * lift + .03 * (k - 1.5));
      this.set(f + '_PIP', R[1] + K[1] * x - .16 * lift);
      this.set(f + '_DIP', R[2] + K[2] * x);
      this.set(f + '_MCP_AA', (1.5 - k) * P.spread * (1 - .6 * x) + .02 * Math.sin(t * .7 + k));
    }
    this.set('pinky_CMC', .06 + .12 * c[3]);
    const x = c[4];
    this.set('thumb_CMC_FE', P.thumb[0] + .34 * x); this.set('thumb_CMC_AA', P.thumb[1] - .2 * x);
    this.set('thumb_MCP_FE', P.thumb[2] + .35 * x); this.set('thumb_MCP_AA', 0); this.set('thumb_IP', P.thumb[3] + .5 * x);
  }
  fk() {
    // side +1: the hands are ours, in front of the strings, backs to the camera.
    // side -1: the player faces us from behind the strings; palms and fingertip pads show, fingers come through.
    const m = this.m, sd = P.side, hd = m * sd, a = P.lean, f = nrm([-m * Math.sin(a), Math.cos(a), -sd * Math.tan(P.dive)]);
    let n = [-m * P.roll, P.tilt, -sd]; const d = dot(n, f); n = nrm([n[0] - d * f[0], n[1] - d * f[1], n[2] - d * f[2]]);
    let y = cross(f, n); if (hd < 0) y = [-y[0], -y[1], -y[2]];        // the left hand is the mirror image
    this.hd = hd;
    const b = this.base; b[0] = n[0]; b[1] = n[1]; b[2] = n[2]; b[3] = 0; b[4] = y[0]; b[5] = y[1]; b[6] = y[2]; b[7] = 0; b[8] = f[0]; b[9] = f[1]; b[10] = f[2]; b[11] = 0;
    const A = .099;                                                     // the knuckles sit at the anchor
    b[12] = this.ax - f[0] * A; b[13] = this.ay - f[1] * A; b[14] = sd * P.zA - f[2] * A; b[15] = 1;
    this.f = f; this.ctr = [this.ax, this.ay, sd * P.zA * .5];
    this.W[0].set(b);
    for (let i = 1; i < LINKS.length; i++) {
      const l = LINKS[i]; mul(T0, this.W[l.parent], l.O);
      if (l.joint) rotZ(this.W[i], T0, this.q[i]); else this.W[i].set(T0);
    }
  }
}
const HANDS = [new Hand(1), new Hand(-1)];

/* ───────── strings ───────── */
const NN = 34; let SX0 = -1, SX1 = 1, NS = 0, XS, U, Lo, Hi, Vv, E, RAD, COL, F1, S0, BR, BV, own, act, cool, heldK, heldU, SY0 = -.5, SY1 = .5, strVAO, strBuf, strIB, strArr, strIdxN = 0;
const ROSE = [1, .30, .52], SKY = [.22, .52, 1.0], SILVER = [.60, .65, .76], BRASS = [.86, .60, .30];
function makeStrings(x0, x1, y0, y1) {
  const n = Math.max(8, Math.ceil((x1 - x0) / P.sp) + 2), first = Math.floor(x0 / P.sp) - 1;
  SY0 = y0; SY1 = y1; SX0 = x0; SX1 = x1;
  if (n === NS && XS && Math.abs(XS[0] - first * P.sp) < 1e-6) return;
  NS = n; XS = new Float32Array(n); U = new Float32Array(n * NN); Lo = new Float32Array(n * NN); Hi = new Float32Array(n * NN); Vv = new Float32Array(n * NN); E = new Float32Array(n); RAD = new Float32Array(n); COL = [];
  F1 = new Float32Array(n); S0 = new Float32Array(n); BR = new Float32Array(n); BV = new Float32Array(n); own = new Uint8Array(n); act = new Uint8Array(n);
  cool = new Float32Array(n); heldK = new Int16Array(n).fill(-1); heldU = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const gi = first + i, o = ((gi % 7) + 7) % 7, fr = i / (n - 1);
    XS[i] = gi * P.sp;
    RAD[i] = .00095 - .00045 * fr;
    F1[i] = 26 * Math.pow(60 / 26, fr);                                   // fundamental, Hz: bass on the left, treble on the right
    S0[i] = .55 + 1.25 * fr;                                              // loss: a bass string rings longer than a treble one
    COL.push(o === 0 ? ROSE : o === 3 ? SKY : fr < .16 ? BRASS : SILVER);
  }
  for (const h of HANDS) h.hold.fill(-1);
  strArr = new Float32Array(n * NN * 2 * 12 * 2);                       // the strings, then what each swept through in the last frame
  const idx = new Uint32Array(n * (NN - 1) * 6 * 2); let q = 0;
  for (let g = 0; g < 2; g++) for (let s = 0; s < n; s++) for (let k = 0; k < NN - 1; k++) { const a = ((g * n + s) * NN + k) * 2; idx[q++] = a; idx[q++] = a + 1; idx[q++] = a + 2; idx[q++] = a + 2; idx[q++] = a + 1; idx[q++] = a + 3; }
  strIdxN = q;
  if (!strVAO) { strVAO = gl.createVertexArray(); strBuf = gl.createBuffer(); strIB = gl.createBuffer(); }
  gl.bindVertexArray(strVAO); gl.bindBuffer(gl.ARRAY_BUFFER, strBuf); gl.bufferData(gl.ARRAY_BUFFER, strArr.byteLength, gl.DYNAMIC_DRAW);
  [[0, 3, 0], [1, 3, 12], [2, 1, 24], [3, 3, 28], [4, 2, 40]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 48, o); });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, strIB); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
}
let plucks = 0;
/* Each string is the damped wave equation  u_tt = c² u_yy − 2σ0 u_t + 2σ1 u_tyy : c = 2 L f1, σ0 the loss every partial shares,
   σ1 the loss that takes the high partials first, so a pluck starts angular and bright and settles into its fundamental.
   The top end is fixed. The bottom end sits on the board: a heavy sprung point the string pulls on, tied to its
   neighbours' points, so a ringing string sets the ones beside it going, slowly, and the board takes energy out of all
   of them. A finger on a string holds one point of it and damps the rest. What the string swept through within the
   frame (Lo..Hi) is kept, because that, not one instant, is what an eye or a shutter sees of a string. */
const ST = { sig1: .0016, bm: 40, wb2: 4e5, wc2: 1.2e6, gb: 40, mute: 15, cfl: .9 };   // measured: a 13 mm pluck sets its neighbours ringing to about 1.4 mm
function stepStrings(dt) {
  const L = SY1 - SY0, dx = L / (NN - 1), i2 = 1 / (dx * dx); let cmax = 0;
  for (let s = 0; s < NS; s++) {
    const o = s * NN; let m = 0;
    for (let k = 0; k < NN; k++) { const u = U[o + k]; Lo[o + k] = u; Hi[o + k] = u; const a = Math.abs(u) + Math.abs(Vv[o + k]) * .003; if (a > m) m = a; }
    own[s] = heldK[s] >= 0 ? 2 : m > 4e-4 ? 2 : m > 3e-6 ? 1 : 0;
  }
  for (let s = 0; s < NS; s++) {
    act[s] = own[s] || (s > 0 && own[s - 1] > 1) || (s < NS - 1 && own[s + 1] > 1) ? 1 : 0;
    if (act[s]) { const c = 2 * L * F1[s]; if (c > cmax) cmax = c; }
    else { E[s] *= .9; if (own[s] === 0 && (BR[s] !== 0 || U[s * NN + 1] !== 0)) { U.fill(0, s * NN, s * NN + NN); Vv.fill(0, s * NN, s * NN + NN); BR[s] = BV[s] = 0; } }
  }
  if (!cmax) return;
  const SIG1 = ST.sig1, BM = ST.bm, WB2 = ST.wb2, WC2 = ST.wc2, GB = ST.gb, MUTE = ST.mute;
  const ns = Math.max(2, Math.ceil(dt * cmax / (dx * ST.cfl))), h = dt / ns, s1 = 2 * SIG1 * i2;
  for (let it = 0; it < ns; it++) {
    // every kick from the positions as they stand, then every drift: taken one string at a time the coupled board gains energy
    for (let s = 0; s < NS; s++) {
      if (!act[s]) continue;
      const o = s * NN, c = 2 * L * F1[s], c2 = c * c * i2, hk = heldK[s], s0 = 2 * (hk >= 0 ? S0[s] + MUTE : S0[s]);
      const b = BR[s], bl = s > 0 ? BR[s - 1] : 0, br = s < NS - 1 ? BR[s + 1] : 0;
      BV[s] += h * (c2 / BM * (U[o + 1] - b) - WB2 * b - WC2 * (2 * b - bl - br) - GB * BV[s]);
      let vp = 0;
      for (let k = 1; k < NN - 1; k++) { const v = Vv[o + k]; Vv[o + k] = v + h * (c2 * (U[o + k - 1] - 2 * U[o + k] + U[o + k + 1]) - s0 * v + s1 * (vp - 2 * v + Vv[o + k + 1])); vp = v; }
      if (hk >= 0) Vv[o + hk] = 0;
    }
    for (let s = 0; s < NS; s++) {
      if (!act[s]) continue;
      const o = s * NN, hk = heldK[s];
      BR[s] = U[o] = BR[s] + h * BV[s];
      for (let k = 1; k < NN - 1; k++) { let u = U[o + k] + Vv[o + k] * h; if (u > .034) { u = .034; Vv[o + k] = 0; } else if (u < -.034) { u = -.034; Vv[o + k] = 0; } U[o + k] = u; if (u < Lo[o + k]) Lo[o + k] = u; else if (u > Hi[o + k]) Hi[o + k] = u; }
      if (hk >= 0) { const u = U[o + hk] = heldU[s]; if (u < Lo[o + hk]) Lo[o + hk] = u; else if (u > Hi[o + hk]) Hi[o + hk] = u; }
    }
  }
  for (let s = 0; s < NS; s++) {
    if (!act[s]) continue;
    const o = s * NN; let m = 0; for (let k = 1; k < NN - 1; k++) { const a = Math.max(-Lo[o + k], Hi[o + k]); if (a > m) m = a; }
    E[s] = Math.max(E[s] * Math.exp(-dt * 3.2), Math.min(m / P.umax, 1.3));
  }
}
/* a pluck: the whole string is drawn into the triangle a finger or a pick leaves it in, then let go */
function pluck(s, k, a) { if (s < 0 || s >= NS || heldK[s] >= 0) return; const o = s * NN; for (let j = 1; j < NN - 1; j++) U[o + j] += a * (j <= k ? j / k : (NN - 1 - j) / (NN - 1 - k)); }
/* how far a string can be pulled at node k before it slips off the finger: the force it pulls back with is
   T·u·(1/a + 1/(L−a)), so near an end it lets go sooner than in the middle */
function slip(k) { const a = k / (NN - 1); return P.umax * 4 * a * (1 - a); }
/* sparks thrown off where a string is let go, and dust hanging in the light */
const NP = 220, ND = 90, NR = 8, PT = new Float32Array((NP + ND + NR) * 8), RG = new Float32Array(NR).fill(9), PV = new Float32Array(NP * 4); let pHead = 0, ptVAO, ptBuf;
const DUST = [];
let rHead = 0;
function spark(x, y, col, dir, n = 12, ring = true) {
  if (ring) { const o = (NP + ND + rHead) * 8; RG[rHead] = 0; rHead = (rHead + 1) % NR; PT[o] = x; PT[o + 1] = y; PT[o + 2] = 0; PT[o + 3] = col[0] * .6 + .4; PT[o + 4] = col[1] * .6 + .4; PT[o + 5] = col[2] * .6 + .4; }
  for (let i = 0; i < n; i++) {
    const j = pHead; pHead = (pHead + 1) % NP; const o = j * 8, a = Math.random() * 6.283, sp = .05 + Math.random() * .28;
    PT[o] = x; PT[o + 1] = y + (Math.random() - .5) * .01; PT[o + 2] = (Math.random() - .5) * .004;
    PT[o + 3] = col[0] * .7 + .3; PT[o + 4] = col[1] * .7 + .3; PT[o + 5] = col[2] * .7 + .3; PT[o + 6] = 1; PT[o + 7] = .0022 + Math.random() * .003;
    PV[j * 4] = Math.cos(a) * sp * .6 + dir * .22; PV[j * 4 + 1] = Math.sin(a) * sp * .8 + .05; PV[j * 4 + 2] = (Math.random() - .25) * .3; PV[j * 4 + 3] = .5 + Math.random() * .7;
  }
}
function stepPoints(t, dt) {
  for (let i = 0; i < NR; i++) { const o = (NP + ND + i) * 8, a = (RG[i] += dt) / .85; PT[o + 6] = a < 1 ? 4 - a : 0; PT[o + 7] = .004 + .032 * (1 - (1 - Math.min(a, 1)) ** 3); }
  for (let j = 0; j < NP; j++) {
    const o = j * 8; if (PT[o + 6] <= 0) continue;
    PT[o] += PV[j * 4] * dt; PT[o + 1] += PV[j * 4 + 1] * dt; PT[o + 2] += PV[j * 4 + 2] * dt;
    const k = Math.exp(-dt * 3.2); PV[j * 4] *= k; PV[j * 4 + 1] = PV[j * 4 + 1] * k - .05 * dt; PV[j * 4 + 2] *= k;
    PT[o + 6] -= dt / PV[j * 4 + 3]; if (PT[o + 6] < 0) PT[o + 6] = 0;
  }
  if (!DUST.length) for (let i = 0; i < ND; i++) DUST.push([Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random(), Math.random() * 6.3, .4 + Math.random() * .6]);
  const wx = (SX1 - SX0) * .5, wy = (SY1 - SY0) * .5, cx = (SX0 + SX1) * .5, cy = (SY0 + SY1) * .5;
  for (let i = 0; i < ND; i++) {
    const d = DUST[i], o = (NP + i) * 8, z = -.45 + d[2] * .8, foc = Math.abs(z) * 3.2;
    PT[o] = cx + wx * (d[0] + .04 * Math.sin(t * .11 * d[4] + d[3])); PT[o + 1] = cy + wy * (((d[1] + t * .012 * d[4] + 1) % 2) - 1); PT[o + 2] = z;
    const tw = .5 + .5 * Math.sin(t * .9 * d[4] + d[3] * 3), w = i % 3;
    PT[o + 3] = w === 0 ? 1 : .75; PT[o + 4] = w === 1 ? .95 : .7; PT[o + 5] = w === 2 ? 1 : .9;
    PT[o + 6] = 1 + (.10 + .16 * tw) / (1 + foc * foc);          // >1 marks a bokeh disc; the excess is its brightness
    PT[o + 7] = .0016 * (1 + foc * 2.4);
  }
}
/* where a finger passes through the string plane */
function pierce(h, f) {
  const ch = h.chain[f];
  for (let i = ch.length - 1; i > 0; i--) {
    const a = h.W[ch[i - 1]], b = h.W[ch[i]], za = a[14], zb = b[14];
    if ((za > 0) !== (zb > 0)) { const t = za / (za - zb); return [a[12] + (b[12] - a[12]) * t, a[13] + (b[13] - a[13]) * t]; }
  }
  const tip = h.W[ch[ch.length - 1]];
  if (Math.abs(tip[14]) < P.rt * .7) return [tip[12], tip[13]];
  return null;
}
let sPrev = null;
function strum(px, py) {
  if (!NS || !loaded) return;
  const w = unproject(px, py, 0), pv = sPrev; sPrev = w;
  if (!pv || Math.abs(w[0] - pv[0]) > P.sp * 7) return;
  if (px > TB.x0 - 20 && px < TB.x1 + 20 && py > TB.y0 - 20 && py < TB.y1 + 20) return;       // the strings behind the title stay quiet
  const a = Math.min(pv[0], w[0]), b = Math.max(pv[0], w[0]), dir = w[0] > pv[0] ? 1 : -1, amp = clamp(.0035 + (b - a) * .16, .0035, .0105);   // a faster pass plucks harder
  const k = clamp(Math.round((w[1] - SY0) / (SY1 - SY0) * (NN - 1)), 4, NN - 5);
  for (let i = Math.max(0, Math.ceil((a - XS[0]) / P.sp)); i < NS && XS[i] <= b; i++) {
    if (XS[i] < a || cool[i] > T || heldK[i] >= 0) continue;
    pluck(i, k, dir * amp); cool[i] = T + .1; plucks++; spark(XS[i], w[1], COL[i], dir, 4, false);
  }
}
function contacts(t, dt) {
  heldK.fill(-1);
  for (const h of HANDS) for (let f = 0; f < 5; f++) {
    const p = pierce(h, f), pp = h.pp[f]; h.pp[f] = p;
    let s = h.hold[f];
    if (!p) { h.hold[f] = -1; h.glow[f] *= Math.exp(-dt * 7); continue; }
    const k = clamp(Math.round((p[1] - SY0) / (SY1 - SY0) * (NN - 1)), 3, NN - 4);
    if (s < 0) {
      const i0 = clamp(Math.round((p[0] - XS[0]) / P.sp), 0, NS - 1);
      for (let i = Math.max(i0 - 1, 0); i <= Math.min(i0 + 1, NS - 1); i++) {
        if (cool[i] > t || heldK[i] >= 0) continue;
        const xs = XS[i] + U[i * NN + k];
        if (Math.abs(xs - p[0]) < P.rt) { s = i; h.side[f] = xs >= p[0] ? 1 : -1; break; }
        if (pp && (pp[0] - xs) * (p[0] - xs) < 0) { s = i; h.side[f] = p[0] > pp[0] ? 1 : -1; break; }
      }
      h.hold[f] = s;
    }
    if (s >= 0) {
      const sd = h.side[f], want = p[0] + sd * P.rt - XS[s];
      if (sd * want <= 0) { if (sd * (XS[s] + U[s * NN + k] - p[0]) > P.rt * 1.6) h.hold[f] = -1; h.glow[f] *= Math.exp(-dt * 7); }
      else if (Math.abs(want) > slip(k)) { h.hold[f] = -1; cool[s] = t + .22; plucks++; h.glow[f] = 1; spark(XS[s] + U[s * NN + k], p[1], COL[s], -sd); h.vx -= Math.sign(want) * .034; h.vy -= .012; }
      else { heldK[s] = k; heldU[s] = want; h.glow[f] = Math.max(h.glow[f], Math.abs(want) / slip(k)); }
    } else h.glow[f] *= Math.exp(-dt * 7);
  }
}

/* ───────── layout and camera ───────── */
let W = 0, H = 0, DPR = 1, PW = 0, PH = 0, TB = { x0: 0, y0: 0, x1: 0, y1: 0 }, narrow = false, dist = 1.4, handPx = 240;
const proj = mat(), view = mat(), VP = mat(), IVP = mat(), cam = [0, 0, 1.4];
let yaw = P.yaw0, pitch = P.pitch0, yawT = P.yaw0, pitchT = P.pitch0;
let FB = null;
function camera(y, p) {
  cam[0] = Math.sin(y) * Math.cos(p) * dist; cam[1] = Math.sin(p) * dist; cam[2] = Math.cos(y) * Math.cos(p) * dist;
  lookAt(view, cam, [0, 0, 0], [0, 1, 0]); persp(proj, P.fov, W / H, .15, 8); mul(VP, proj, view); inv(IVP, VP);
}
function unproject(px, py, z) {                   // canvas px → world point on the plane z
  const x = px / W * 2 - 1, y = 1 - py / H * 2, a = [0, 0, 0], b = [0, 0, 0];
  for (const [zz, o] of [[-1, a], [1, b]]) { const w = IVP[3] * x + IVP[7] * y + IVP[11] * zz + IVP[15]; o[0] = (IVP[0] * x + IVP[4] * y + IVP[8] * zz + IVP[12]) / w; o[1] = (IVP[1] * x + IVP[5] * y + IVP[9] * zz + IVP[13]) / w; o[2] = (IVP[2] * x + IVP[6] * y + IVP[10] * zz + IVP[14]) / w; }
  const t = (z - a[2]) / (b[2] - a[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z];
}
function tex(w, h, filter) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }
function target(w, h) { const t = tex(w, h, gl.LINEAR), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; }
function buffers() {
  if (FB) { for (const k of ['rs', 'b1', 'b2', 'c1', 'c2']) { gl.deleteFramebuffer(FB[k].f); gl.deleteTexture(FB[k].t); } gl.deleteFramebuffer(FB.ms.f); gl.deleteRenderbuffer(FB.ms.c); gl.deleteRenderbuffer(FB.ms.d); }
  const smp = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  const ms = { f: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer() };
  gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f);
  gl.bindRenderbuffer(gl.RENDERBUFFER, ms.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smp, gl.RGBA8, PW, PH); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c);
  gl.bindRenderbuffer(gl.RENDERBUFFER, ms.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smp, gl.DEPTH_COMPONENT24, PW, PH); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d);
  const w4 = Math.max(2, PW >> 2), h4 = Math.max(2, PH >> 2), w8 = Math.max(2, PW >> 3), h8 = Math.max(2, PH >> 3);
  FB = { ms, rs: target(PW, PH), b1: target(w4, h4), b2: target(w4, h4), c1: target(w8, h8), c2: target(w8, h8) };
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
const SHD = [0, 1].map(() => {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1024, 1024, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { t, f };
});

function fit() {
  const r = cv.getBoundingClientRect(); W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
  DPR = Math.min(window.devicePixelRatio || 1, 2); while (W * H * DPR * DPR > 3.6e6 && DPR > 1) DPR -= .25;
  PW = Math.round(W * DPR); PH = Math.round(H * DPR);
  if (cv.width !== PW || cv.height !== PH || !FB) { cv.width = PW; cv.height = PH; buffers(); }
  // the title block, and how wide it is beside where the hands go
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const rows = [];
  if (block) for (const el of block.children) { const b = el.getBoundingClientRect(); if (!b.width) continue; const a = { x0: b.left - r.left, x1: b.right - r.left, y0: b.top - r.top, y1: b.bottom - r.top }; rows.push(a); x0 = Math.min(x0, a.x0); x1 = Math.max(x1, a.x1); y0 = Math.min(y0, a.y0); y1 = Math.max(y1, a.y1); }
  if (x0 > x1) { x0 = W * .3; x1 = W * .7; y0 = H * .3; y1 = H * .6; }
  TB = { x0, y0, x1, y1 };
  handPx = clamp(Math.min(W * .25, H * .40), 150, 380);
  const room = H - y1, fadePx = Math.min(120, H * .14);                    // what is left under the block; the canvas stops short of the film
  if (room > 0) handPx = Math.min(handPx, Math.max(170, (room - fadePx * .75) / .66));
  // each hand rises beside the lower, narrower rows of the block: palm clear of the rows at its height,
  // fingertips clear of the rows at theirs. If there is no room, the hands go below the block.
  const span = (ya, yb) => { let h = 0; for (const a of rows) if (a.y1 > ya && a.y0 < yb) h = Math.max(h, Math.max(a.x1 - W / 2, W / 2 - a.x0)); return h; };
  let yc = 0, off = 0; narrow = W < 760;
  if (!narrow) {
    for (let tries = 0; tries < 6; tries++) {
      yc = y1 + handPx * .14;
      off = Math.max(span(yc - handPx * .12, yc + handPx * .5) + handPx * .30, span(yc - handPx * .52, yc - handPx * .12) + handPx * .40 + 14);
      if (W / 2 - off >= handPx * .34) break;
      if (handPx > 190) handPx *= .88; else { narrow = true; break; }
    }
  }
  if (narrow) { handPx = Math.min(clamp(Math.min(W * .34, H * .26), 120, 240), Math.max(104, (room - 56) / 1.15)); yc = y1 + handPx * .62; off = Math.max(W * .25, handPx * .5); }
  dist = (H / (handPx / .185)) / 2 / Math.tan(P.fov / 2);
  camera(P.yaw0, P.pitch0);
  HANDS.forEach(h => {
    const w = unproject(W / 2 + h.m * off, yc, P.side * P.zA); h.hx = w[0]; h.hy = w[1];
    if (!h.init) { h.ax = h.hx + h.m * .25; h.ay = h.hy - .2; h.init = 1; }
  });
  // strings cover everything the camera can see, at its widest swing
  let sx0 = 1e9, sx1 = -1e9, sy0 = 1e9, sy1 = -1e9;
  for (const yy of [P.yaw0 - .17, P.yaw0 + .17]) { camera(yy, P.pitch0); for (const [px, py] of [[0, 0], [W, 0], [0, H], [W, H]]) { const w = unproject(px, py, 0); sx0 = Math.min(sx0, w[0]); sx1 = Math.max(sx1, w[0]); sy0 = Math.min(sy0, w[1]); sy1 = Math.max(sy1, w[1]); } }
  makeStrings(sx0 - .03, sx1 + .03, sy0 - .08, sy1 + .08);
  camera(yaw, pitch);
}

/* ───────── pointer ───────── */
let ptr = null, ptrT = -9, down = false;
addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); if (e.clientY > r.bottom || e.clientY < r.top) { ptr = null; sPrev = null; return; } ptr = [e.clientX - r.left, e.clientY - r.top]; strum(ptr[0], ptr[1]); ptrT = performance.now() / 1000; kick(); }, { passive: true });
addEventListener('pointerdown', () => { down = true; ptrT = performance.now() / 1000; }, { passive: true });
addEventListener('pointerup', () => { down = false; }, { passive: true });

/* ───────── animation ───────── */
function pulse(ph) { return ph < .16 ? ease(ph / .16) : ph < .24 ? 1 : ph < .52 ? 1 - ease((ph - .24) / .28) : 0; }
function animate(t, dt) {
  const now = performance.now() / 1000, live = ptr && now - ptrT < 2.5;
  let near = null;
  if (live) { const w = unproject(ptr[0], ptr[1], P.side * P.zA); near = (w[0] > 0) === (HANDS[0].hx > 0) ? HANDS[0] : HANDS[1]; near.px = w; }
  yawT = P.yaw0 + .045 * Math.sin(t * .23) + (live ? (ptr[0] / W - .5) * -.17 : 0);
  pitchT = P.pitch0 + .012 * Math.sin(t * .31 + 1) + (live ? (ptr[1] / H - .5) * .075 : 0);
  yaw += (yawT - yaw) * Math.min(1, dt * 2.2); pitch += (pitchT - pitch) * Math.min(1, dt * 2.2);
  for (const h of HANDS) {
    const ph = t / P.T + h.ph;
    let tx = h.hx + P.glide * Math.sin(ph * Math.PI) * (narrow ? .5 : 1), ty = h.hy + .012 * Math.sin(ph * Math.PI * .74 + h.m);
    let dipT = .5 + .5 * Math.sin(ph * Math.PI * .5);
    if (h === near) { const lim = narrow ? .12 : .16; const inw = narrow ? .05 : .022; tx = clamp(h.px[0] + h.m * .02, h.hx - (h.hx > 0 ? inw : lim), h.hx + (h.hx > 0 ? lim : inw)); ty = clamp(h.px[1] - .05, h.hy - .14, h.hy + (narrow ? .05 : .028)); dipT = 1; }
    const k = h === near ? 46 : 14, c = h === near ? 11 : 6.5;
    h.vx += ((tx - h.ax) * k - h.vx * c) * dt; h.vy += ((ty - h.ay) * k - h.vy * c) * dt;
    h.ax += h.vx * dt; h.ay += h.vy * dt;
    h.dip += (dipT - h.dip) * Math.min(1, dt * 3);
    for (let f = 0; f < 5; f++) {
      const p = ((ph - (f === 4 ? .62 : (3 - f) * .105)) % 1 + 1) % 1;
      let tgt = pulse(p) * (f === 4 ? .8 : 1); if (P.freeze >= 0) tgt = P.freeze;
      if (h === near && down) tgt = 1;
      h.curl[f] += (tgt - h.curl[f]) * Math.min(1, dt * (h.hold[f] >= 0 ? 16 - 11.5 * Math.min(h.glow[f], 1) : 16));
    }
    h.pose(t); h.fk();
  }
}

/* ───────── drawing ───────── */
function lightFor(h) {
  const c = [h.ctr[0] + h.f[0] * .03, h.ctr[1] + h.f[1] * .03 - .02, h.ctr[2]], L = nrm([-.36, .66, .66]), e = [c[0] + L[0] * .9, c[1] + L[1] * .9, c[2] + L[2] * .9];
  lookAt(T0, e, c, [0, 1, 0]); ortho(T1, -.2, .2, -.2, .2, .3, 1.6); mul(h.L, T1, T0);
}
function drawHand(h, pg, pass) {
  const u = pg.u; gl.uniformMatrix4fv(u.uL, false, h.L);
  gl.frontFace(h.hd > 0 ? gl.CCW : gl.CW);
  for (let i = 0; i < LINKS.length; i++) {
    const l = LINKS[i]; if (l.mesh === undefined) continue; const m = MESH[l.mesh];
    gl.uniformMatrix4fv(u.uM, false, h.W[i]); gl.uniform3fv(u.uLo, m.lo); gl.uniform1f(u.uSc, m.sc);
    if (pass) { const mt = MATS[l.mat]; gl.uniform3fv(u.uBase, mt.base); gl.uniform1f(u.uMetal, mt.metal); gl.uniform1f(u.uRough, mt.rough); const pi = h.pad.indexOf(i); gl.uniform1f(u.uGlow, pi >= 0 ? h.glow[pi] : 0); }
    gl.bindVertexArray(m.v); gl.drawElements(gl.TRIANGLES, m.ni, gl.UNSIGNED_SHORT, 0);
  }
  gl.uniformMatrix4fv(u.uM, false, h.W[0]); gl.uniform3fv(u.uLo, ARM.lo); gl.uniform1f(u.uSc, ARM.sc);
  if (pass) { const mt = MATS[3]; gl.uniform3fv(u.uBase, mt.base); gl.uniform1f(u.uMetal, mt.metal); gl.uniform1f(u.uRough, mt.rough); gl.uniform1f(u.uGlow, 0); }
  gl.disable(gl.CULL_FACE); gl.bindVertexArray(ARM.v); gl.drawElements(gl.TRIANGLES, ARM.ni, gl.UNSIGNED_SHORT, 0); if (P.cull !== 0) gl.enable(gl.CULL_FACE);
}
function buildStrings() {
  const A = strArr, dy = (SY1 - SY0) / (NN - 1), wpp = 2 * Math.tan(P.fov / 2) / PH; let o = 0, o2 = NS * NN * 24;
  for (let s = 0; s < NS; s++) {
    const x = XS[s], c = COL[s], e = Math.min(E[s], 1.2), r0 = RAD[s] * (1 + .25 * e), ub = s * NN;
    for (let k = 0; k < NN; k++) {
      const u = U[ub + k], lo = Lo[ub + k], hi = Hi[ub + k], px = x + u, py = SY0 + k * dy, k0 = k > 0 ? k - 1 : k, k1 = k < NN - 1 ? k + 1 : k;
      let tx = U[ub + k1] - U[ub + k0], ty = (k1 - k0) * dy; const tl = Math.hypot(tx, ty); tx /= tl; ty /= tl;
      const vx = cam[0] - px, vy = cam[1] - py, vz = cam[2], d = Math.hypot(vx, vy, vz);
      let sx = ty * vz, sy = -tx * vz, sz = tx * vy - ty * vx; const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
      const g = e * .35 + Math.min(Math.abs(Vv[ub + k]) * .3 + Math.abs(u) * 60, 1.5);
      const minr = d * wpp * .62, r = r0 > minr ? r0 : minr, sw = hi - lo, bl = 2 * r / (2 * r + sw), al = (r0 > minr ? 1 : r0 / minr) * (.2 + .8 * bl), a2 = sw > r * .6 ? Math.min(1, (r0 > minr ? 1 : r0 / minr) * bl * 1.5) : 0;
      for (let q = -1; q <= 1; q += 2) {
        A[o] = px + sx * r * q; A[o + 1] = py + sy * r * q; A[o + 2] = sz * r * q; A[o + 3] = sx; A[o + 4] = sy; A[o + 5] = sz; A[o + 6] = q;
        A[o + 7] = c[0]; A[o + 8] = c[1]; A[o + 9] = c[2]; A[o + 10] = g; A[o + 11] = al; o += 12;
      }
      for (let q = 0; q < 2; q++) {                 // the blur: a sheet across what the string swept through within this frame
        A[o2] = x + (q ? hi : lo); A[o2 + 1] = py; A[o2 + 2] = 0; A[o2 + 3] = 1; A[o2 + 4] = 0; A[o2 + 5] = 0; A[o2 + 6] = q ? 1 : -1;
        A[o2 + 7] = c[0]; A[o2 + 8] = c[1]; A[o2 + 9] = c[2]; A[o2 + 10] = g; A[o2 + 11] = a2; o2 += 12;
      }
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, strBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, A);
}
function fsq(pg, dst, w, h) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.viewport(0, 0, w, h); gl.useProgram(pg.p); }
let frames = 0;
function draw() {
  camera(yaw, pitch);
  gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.cullFace(gl.BACK);
  if (P.cull !== 0) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
  const fade = loaded ? ease(fadeT) : 0;
  if (loaded) {
    gl.useProgram(PG.depth.p);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 3);
    HANDS.forEach((h, i) => { lightFor(h); gl.bindFramebuffer(gl.FRAMEBUFFER, SHD[i].f); gl.viewport(0, 0, 1024, 1024); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(PG.depth.u.uVP, false, h.L); drawHand(h, PG.depth, 0); });
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, FB.ms.f); gl.viewport(0, 0, PW, PH); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (loaded && fade > 0) {
    const u = PG.mesh.u; gl.useProgram(PG.mesh.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uCam, cam); gl.uniform1f(u.uFade, fade); gl.uniform1f(u.uExp, P.exposure); gl.uniform3f(u.uGlowC, 1, .28, .62); gl.uniform1i(u.uSh, 0);
    if (fade < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    gl.activeTexture(gl.TEXTURE0);
    HANDS.forEach((h, i) => { gl.bindTexture(gl.TEXTURE_2D, SHD[i].t); drawHand(h, PG.mesh, 1); });
  }
  buildStrings();
  gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  { const u = PG.str.u; gl.useProgram(PG.str.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uCam, cam); gl.uniform1f(u.uExp, P.exposure);
    const pad = 16 * DPR; gl.uniform4f(u.uTB, TB.x0 * DPR - pad, PH - TB.y1 * DPR - pad, TB.x1 * DPR + pad, PH - TB.y0 * DPR + pad); gl.uniform1f(u.uFeather, 70 * DPR);
    gl.bindVertexArray(strVAO); gl.uniform1f(u.uSheet, 1); gl.drawElements(gl.TRIANGLES, strIdxN / 2, gl.UNSIGNED_INT, strIdxN * 2);
    gl.uniform1f(u.uSheet, 0); gl.drawElements(gl.TRIANGLES, strIdxN / 2, gl.UNSIGNED_INT, 0); }
  // sparks and dust: light only, they do not write depth
  if (!ptVAO) { ptVAO = gl.createVertexArray(); ptBuf = gl.createBuffer(); gl.bindVertexArray(ptVAO); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferData(gl.ARRAY_BUFFER, PT.byteLength, gl.DYNAMIC_DRAW);
    [[0, 3, 0], [1, 4, 12], [2, 1, 28]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); }); }
  gl.bindVertexArray(ptVAO); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, PT);
  gl.useProgram(PG.pt.p); gl.uniformMatrix4fv(PG.pt.u.uVP, false, VP); gl.uniform1f(PG.pt.u.uPx, proj[5] * PH);
  gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, NP + ND + NR); gl.depthMask(true);
  gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  // resolve, bloom, out
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, FB.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, FB.rs.f); gl.blitFramebuffer(0, 0, PW, PH, 0, 0, PW, PH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  fsq(PG.bright, FB.b1.f, FB.b1.w, FB.b1.h); gl.bindTexture(gl.TEXTURE_2D, FB.rs.t); gl.uniform2f(PG.bright.u.uPx, 1 / PW, 1 / PH); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const blur = (src, dst, dx, dy) => { fsq(PG.blur, dst.f, dst.w, dst.h); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform2f(PG.blur.u.uD, dx / dst.w, dy / dst.h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  blur(FB.b1, FB.b2, 1, 0); blur(FB.b2, FB.b1, 0, 1);
  blur(FB.b1, FB.c1, 1.4, 0); blur(FB.c1, FB.c2, 0, 1.4); blur(FB.c2, FB.c1, 2.4, 0); blur(FB.c1, FB.c2, 0, 2.4);
  fsq(PG.out, null, PW, PH); gl.uniform1i(PG.out.u.uT, 0); gl.uniform1i(PG.out.u.uB, 1); gl.uniform1i(PG.out.u.uB2, 2); gl.uniform1f(PG.out.u.uK, P.bloom);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, FB.c2.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, FB.b1.t); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, FB.rs.t);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  frames++;
}

/* ───────── loop ───────── */
let T = 0, last = 0, raf = 0, fps = 60, lost = false;
function step(dt) {
  T += dt; if (loaded) fadeT = Math.min(1, fadeT + dt / .9);
  if (loaded) { animate(T, dt); contacts(T, dt); }
  stepStrings(dt); stepPoints(T, dt);
}
function frame(now) {
  raf = 0;
  const r = hero.getBoundingClientRect();
  if (document.hidden || r.bottom < -40 || r.top > innerHeight + 40) { last = 0; return; }
  let dt = last ? (now - last) / 1000 : 1 / 60; last = now; fps += (1 / Math.max(dt, 1e-3) - fps) * .05; dt = Math.min(dt, 1 / 24);
  step(dt); draw();
  if (!RM) raf = requestAnimationFrame(frame);
}
function kick() { if (!raf && !lost) raf = requestAnimationFrame(frame); }
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
cv.addEventListener('webglcontextrestored', () => location.reload());
addEventListener('resize', () => { fit(); kick(); });
addEventListener('scroll', kick, { passive: true });
document.addEventListener('visibilitychange', kick);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fit(); kick(); });
addEventListener('load', () => { fit(); kick(); });
fit();
if (RM) { const settle = () => { if (!loaded) return setTimeout(settle, 120); fadeT = 1; for (let i = 0; i < 200; i++) step(1 / 60); draw(); }; settle(); }
kick();
window.__hand = {
  P, HANDS,
  state: () => ({ ok: true, loaded, err: ERR, glerr: gl.getError(), fps: Math.round(fps), strings: NS, plucks, frames, W, H, DPR, narrow, handPx: Math.round(handPx), tris: MESH.reduce((a, m) => a + m.ni / 3, 0) }),
  bench: n => { const t0 = performance.now(); for (let i = 0; i < n; i++) { step(1 / 60); draw(); } gl.finish(); return (performance.now() - t0) / n; },
  fit, pluck, ST,
  strings: () => ({ L: SY1 - SY0, NN, F1: Array.from(F1), amp: Array.from({ length: NS }, (_, s) => { let m = 0; for (let k = 1; k < NN - 1; k++) m = Math.max(m, Math.abs(U[s * NN + k])); return m; }), env: Array.from({ length: NS }, (_, s) => { let m = 0; for (let k = 1; k < NN - 1; k++) m = Math.max(m, Hi[s * NN + k] - Lo[s * NN + k]); return m; }), act: Array.from(act) }),
  sim: (n, dt = 1 / 60) => { const t0 = performance.now(); for (let i = 0; i < n; i++) stepStrings(dt); return (performance.now() - t0) / n; },
};
})();
