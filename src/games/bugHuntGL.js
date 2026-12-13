import { BORN, DYING, FOV, KINDS, ZAP, fallOf } from './bugHuntLogic'

const GOLD = [240, 190, 70] // maze keys (a fixed color: reads on both themes, unlike the UI tokens)

// Bug hunt in real 3D: plain WebGL 1, no library. The map becomes wall / floor / ceiling quads with generated
// textures, bugs are built from boxes, and one lamp at the player's head lights it all (plus the zapper's flash).
// Map (x, y) = world (X, Z); Y is up, floor at 0, ceiling at 1, eyes at 0.5.

const LIGHT = `
uniform vec3 uEye;
uniform vec3 uFlashPos;
uniform vec3 uFlashCol;
uniform vec3 uFog;
uniform float uFogK;
uniform float uAmb;
uniform float uLamp;
vec3 shade(vec3 albedo, vec3 pos, vec3 n, float ao, vec3 glow) {
  vec3 toL = uEye - pos;
  float d = length(toL);
  float lamp = max(dot(n, toL / max(d, 0.001)), 0.0) / (1.0 + 0.35 * d + 0.12 * d * d);
  vec3 light = vec3(uAmb * (0.8 + 0.2 * n.y) + uLamp * lamp) * ao;
  vec3 toF = uFlashPos - pos;
  float df = length(toF);
  light += uFlashCol * max(dot(n, toF / max(df, 0.001)), 0.0) / (1.0 + 1.5 * df * df);
  // Soft shoulder instead of a hard clip: a surface right under the lamp keeps its colour instead of going white.
  vec3 lit = vec3(1.0) - exp(-albedo * light * 1.25);
  return mix(lit + glow, uFog, 1.0 - exp(-uFogK * d * d));
}`

const WORLD_VS = `
attribute vec3 aPos;
attribute vec3 aN;
attribute vec2 aUv;
uniform mat4 uVP;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
void main() {
  vPos = aPos;
  vN = aN;
  vUv = aUv;
  gl_Position = uVP * vec4(aPos, 1.0);
}`

// Texture: rgb = brightness detail (0.5 = the plain tint), a = how much the pixel glows.
// Floor and ceiling darken next to walls (looked up in the map texture); walls darken at their top and bottom.
const WORLD_FS = `
precision mediump float;
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uMap;
uniform vec2 uMapSize;
uniform vec3 uTint;
uniform vec3 uGlow;
uniform float uFlat;
${LIGHT}
float solid(vec2 cell) {
  return step(0.002, texture2D(uMap, (cell + 0.5) / uMapSize).r);
}
void main() {
  vec4 t = texture2D(uTex, vUv);
  float ao;
  if (uFlat > 0.5) {
    vec2 c = floor(vPos.xz);
    vec2 f = vPos.xz - c;
    ao = mix(1.0, smoothstep(0.0, 0.45, f.x), solid(c + vec2(-1.0, 0.0)));
    ao *= mix(1.0, smoothstep(0.0, 0.45, 1.0 - f.x), solid(c + vec2(1.0, 0.0)));
    ao *= mix(1.0, smoothstep(0.0, 0.45, f.y), solid(c + vec2(0.0, -1.0)));
    ao *= mix(1.0, smoothstep(0.0, 0.45, 1.0 - f.y), solid(c + vec2(0.0, 1.0)));
  } else {
    ao = smoothstep(0.0, 0.3, vPos.y) * smoothstep(0.0, 0.3, 1.0 - vPos.y);
  }
  gl_FragColor = vec4(shade(uTint * t.rgb * 2.0, vPos, normalize(vN), 0.45 + 0.55 * ao, uGlow * t.a), 1.0);
}`

const SOLID_VS = `
attribute vec3 aPos;
attribute vec3 aN;
uniform mat4 uVP;
uniform mat4 uM;
uniform mat3 uNM;
varying vec3 vPos;
varying vec3 vN;
void main() {
  vec4 w = uM * vec4(aPos, 1.0);
  vPos = w.xyz;
  vN = uNM * aN;
  gl_Position = uVP * w;
}`

const SOLID_FS = `
precision mediump float;
varying vec3 vPos;
varying vec3 vN;
uniform vec3 uColor;
uniform float uEmit;
${LIGHT}
void main() {
  gl_FragColor = vec4(shade(uColor, vPos, normalize(vN), 1.0, uColor * uEmit), 1.0);
}`

// Soft round spot on the floor: shadows under bugs, glow under packs and the gate.
const BLOB_VS = `
attribute vec3 aPos;
uniform mat4 uVP;
uniform mat4 uM;
varying vec3 vPos;
varying vec2 vUv;
void main() {
  vec4 w = uM * vec4(aPos, 1.0);
  vPos = w.xyz;
  vUv = aPos.xz;
  gl_Position = uVP * w;
}`

const BLOB_FS = `
precision mediump float;
varying vec3 vPos;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uAlpha;
uniform vec3 uEye;
uniform float uFogK;
void main() {
  float d = distance(vPos, uEye);
  gl_FragColor = vec4(uColor, uAlpha * (1.0 - smoothstep(0.15, 1.0, length(vUv))) * exp(-uFogK * d * d));
}`

// ---- Generated textures (grey detail × a theme tint in the shader, so a theme change costs nothing) ----
const TEX = 256
const hash = (x, y) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
// Smooth noise that tiles: `n` lattice points per side.
function noise(u, v, n) {
  const x = u * n
  const y = v * n
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = (x - x0) * (x - x0) * (3 - 2 * (x - x0))
  const fy = (y - y0) * (y - y0) * (3 - 2 * (y - y0))
  const at = (i, j) => hash((((i % n) + n) % n) + n * 131, (((j % n) + n) % n) + n * 17)
  const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx
  const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx
  return a + (b - a) * fy
}
const grain = (u, v) => noise(u, v, 8) * 0.14 + noise(u, v, 32) * 0.08 + noise(u, v, 96) * 0.05 - 0.135

// Each returns [brightness (1 = plain), glow (0..1)] for a point of the tile; v = 0 is the floor end of a wall.
const PAINT = {
  // Outer walls: two courses of bolted slabs, the upper one shifted half a slab, rain streaks, a dark skirting.
  slab(u, v) {
    let l = 1 + grain(u, v) + (noise(u, v * 0.12, 24) - 0.5) * 0.16
    const uu = (u + (v < 0.5 ? 0 : 0.5)) % 1
    const vv = v < 0.5 ? v : v - 0.5
    const seam = Math.min(uu, 1 - uu, vv, 0.5 - vv)
    if (seam < 0.012) l *= 0.5
    else if (seam < 0.028) l *= 1.1
    const bolt = Math.hypot(Math.min(uu, 1 - uu) - 0.07, Math.min(vv, 0.5 - vv) - 0.07)
    if (bolt < 0.014) l *= 0.55
    else if (bolt < 0.024) l *= 1.18
    if (v < 0.07) l *= 0.68
    return [l, 0]
  },
  // Inner walls: two tall panels with a light strip at eye height and ribs below.
  panel(u, v) {
    let l = 0.98 + grain(u, v) * 0.7
    const du = Math.min(u % 0.5, 0.5 - (u % 0.5))
    if (du < 0.012) l *= 0.5
    else if (du < 0.028) l *= 1.1
    const dv = Math.abs(v - 0.5)
    let glow = 0
    if (dv < 0.026 && du > 0.05) {
      glow = 1
      l = 1.7
    } else if (dv < 0.05) l *= 0.5
    if (v > 0.1 && v < 0.32) l *= Math.sin(v * Math.PI * 2 * 16) > 0 ? 1.05 : 0.88
    if (v < 0.07) l *= 0.65
    if (v > 0.94) l *= 0.72
    return [l, glow]
  },
  // Floor: four tiles per cell, each a shade of its own, dark grout.
  tile(u, v) {
    const tu = (u * 2) % 1
    const tv = (v * 2) % 1
    let l = 0.9 + hash(Math.floor(u * 2) + 3, Math.floor(v * 2) + 7) * 0.14 + grain(u, v)
    const d = Math.min(tu, 1 - tu, tv, 1 - tv)
    if (d < 0.02) l *= 0.5
    else if (d < 0.045) l *= 0.86
    return [l, 0]
  },
  // Ceiling: one framed panel per cell with a small lamp in the middle.
  roof(u, v) {
    let l = 0.95 + grain(u, v) * 0.6
    const d = Math.min(u, 1 - u, v, 1 - v)
    if (d < 0.015) l *= 0.55
    else if (d < 0.04) l *= 0.85
    const lamp = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5))
    if (lamp < 0.085) return [1.8, 1]
    if (lamp < 0.12) l *= 0.5
    return [l, 0]
  },
}

const painted = new Map()
function paint(fn) {
  if (painted.has(fn)) return painted.get(fn)
  const data = new Uint8Array(TEX * TEX * 4)
  painted.set(fn, data)
  for (let y = 0; y < TEX; y++)
    for (let x = 0; x < TEX; x++) {
      const [l, glow] = fn((x + 0.5) / TEX, (y + 0.5) / TEX)
      const i = (y * TEX + x) * 4
      data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, l * 128))
      data[i + 3] = glow * 255
    }
  return data
}

// ---- Geometry ----
// Unit cube around the origin: position + normal per vertex.
const CUBE = (() => {
  const v = []
  for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    const a = [n[1], n[2], n[0]]
    const b = [n[2], n[0], n[1]]
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]])
      v.push((n[0] + a[0] * i + b[0] * j) / 2, (n[1] + a[1] * i + b[1] * j) / 2, (n[2] + a[2] * i + b[2] * j) / 2, n[0], n[1], n[2])
  }
  return new Float32Array(v)
})()
const SPOT = new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, -1, 1, 0, 1, -1, 0, 1])

// Wall faces (only those next to floor), then the floor, then the ceiling. 8 floats per vertex: pos, normal, uv.
function buildWorld(map) {
  const { w, h, m } = map
  const out = { 1: [], 2: [], floor: [], roof: [] }
  const quad = (to, p, n, uv) => {
    for (const i of [0, 1, 2, 0, 2, 3]) to.push(p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], uv[i][0], uv[i][1])
  }
  const open = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !m[y * w + x]
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const kind = m[y * w + x]
      if (!kind) continue
      const to = out[kind]
      const along = (a, b) => [[a, 0], [b, 0], [b, 1], [a, 1]]
      if (open(x - 1, y)) quad(to, [[x, 0, y], [x, 0, y + 1], [x, 1, y + 1], [x, 1, y]], [-1, 0, 0], along(y, y + 1))
      if (open(x + 1, y)) quad(to, [[x + 1, 0, y], [x + 1, 0, y + 1], [x + 1, 1, y + 1], [x + 1, 1, y]], [1, 0, 0], along(y, y + 1))
      if (open(x, y - 1)) quad(to, [[x, 0, y], [x + 1, 0, y], [x + 1, 1, y], [x, 1, y]], [0, 0, -1], along(x, x + 1))
      if (open(x, y + 1)) quad(to, [[x, 0, y + 1], [x + 1, 0, y + 1], [x + 1, 1, y + 1], [x, 1, y + 1]], [0, 0, 1], along(x, x + 1))
    }
  const plane = [[0, 0], [w, 0], [w, h], [0, h]]
  quad(out.floor, plane.map(([x, z]) => [x, 0, z]), [0, 1, 0], plane)
  quad(out.roof, plane.map(([x, z]) => [x, 1, z]), [0, -1, 0], plane)
  const parts = [out[1], out[2], out.floor, out.roof]
  const data = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  const ranges = []
  let at = 0
  for (const p of parts) {
    data.set(p, at)
    ranges.push([at / 8, p.length / 8])
    at += p.length
  }
  return { data, ranges }
}

// ---- Matrices (column-major, each call post-multiplies the matrix in place) ----
const ident = (m) => {
  m.fill(0)
  m[0] = m[5] = m[10] = m[15] = 1
  return m
}
function move(m, x, y, z) {
  for (let i = 0; i < 4; i++) m[12 + i] += m[i] * x + m[4 + i] * y + m[8 + i] * z
}
function size(m, x, y, z) {
  for (let i = 0; i < 4; i++) {
    m[i] *= x
    m[4 + i] *= y
    m[8 + i] *= z
  }
}
// Mixes two columns: a rotation about the third axis.
function turn(m, i, j, a) {
  const c = Math.cos(a)
  const s = Math.sin(a)
  for (let k = 0; k < 4; k++) {
    const p = m[i + k]
    const q = m[j + k]
    m[i + k] = c * p + s * q
    m[j + k] = c * q - s * p
  }
}
const spinY = (m, a) => turn(m, 0, 8, a) // X → (cos, 0, sin)
const spinX = (m, a) => turn(m, 4, 8, a) // Z tips down for a > 0
const spinZ = (m, a) => turn(m, 0, 4, a)
function mul(o, a, b) {
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
  return o
}

// ---- Models: boxes in the bug's own space (+X = ahead, +Y = up, +Z = its right side) ----
const box = (c, s, col, o = {}) => ({ c, s, col, ...o })
// Three pairs of legs: hinged at the body, reaching out and down, swinging in two alternating groups.
const legs = (xs, y, z, len, th, tilt) =>
  xs.flatMap((x, i) => [1, -1].map((side) => ({ leg: true, c: [x, y, side * z], side, len, th, tilt, ph: (i + (side > 0 ? 0 : 1)) % 2 ? Math.PI : 0, col: 'dark' })))
const MODELS = {
  // Round beetle: domed shell with a seam, small head, glowing eyes.
  crawler: {
    gait: 13,
    parts: [
      box([0, 0.2, 0], [0.42, 0.2, 0.4], 'body'),
      box([-0.02, 0.32, 0], [0.32, 0.08, 0.3], 'shell'),
      box([-0.02, 0.364, 0], [0.34, 0.012, 0.03], 'dark'),
      box([0.25, 0.15, 0], [0.14, 0.13, 0.2], 'dark'),
      box([0.325, 0.18, 0.06], [0.02, 0.04, 0.045], 'eye', { emit: 0.8 }),
      box([0.325, 0.18, -0.06], [0.02, 0.04, 0.045], 'eye', { emit: 0.8 }),
      box([0.34, 0.1, 0.045], [0.07, 0.025, 0.025], 'body'),
      box([0.34, 0.1, -0.045], [0.07, 0.025, 0.025], 'body'),
      ...legs([0.12, 0, -0.12], 0.14, 0.2, 0.2, 0.035, 0.6),
    ],
  },
  // Fly: three body segments, two beating wings, a sting.
  flyer: {
    gait: 0,
    parts: [
      box([0, 0.1, 0], [0.16, 0.12, 0.14], 'body'),
      box([-0.17, 0.085, 0], [0.2, 0.1, 0.1], 'dark'),
      box([0.12, 0.1, 0], [0.09, 0.09, 0.11], 'body'),
      box([0.165, 0.115, 0.04], [0.02, 0.035, 0.03], 'eye', { emit: 0.5 }),
      box([0.165, 0.115, -0.04], [0.02, 0.035, 0.03], 'eye', { emit: 0.5 }),
      box([-0.3, 0.075, 0], [0.07, 0.03, 0.03], 'eye'),
      { wing: true, c: [-0.02, 0.165, 0.06], side: 1, len: 0.25, th: 0.016, w: 0.14, col: 'wing' },
      { wing: true, c: [-0.02, 0.165, -0.06], side: -1, len: 0.25, th: 0.016, w: 0.14, col: 'wing' },
    ],
  },
  // Stag beetle: wide shell, a horn, two jaws curling in.
  tank: {
    gait: 7,
    parts: [
      box([-0.05, 0.27, 0], [0.6, 0.34, 0.62], 'body'),
      box([-0.08, 0.48, 0], [0.46, 0.1, 0.48], 'shell'),
      box([-0.08, 0.535, 0], [0.48, 0.014, 0.04], 'dark'),
      box([0.3, 0.22, 0], [0.16, 0.2, 0.3], 'dark'),
      box([0.385, 0.27, 0.09], [0.02, 0.035, 0.04], 'eye', { emit: 0.6 }),
      box([0.385, 0.27, -0.09], [0.02, 0.035, 0.04], 'eye', { emit: 0.6 }),
      box([0.28, 0.4, 0], [0.06, 0.16, 0.05], 'body', { rz: -0.5 }),
      box([0.45, 0.19, 0.13], [0.18, 0.05, 0.05], 'pale', { ry: -0.3 }),
      box([0.58, 0.19, 0.1], [0.13, 0.04, 0.04], 'pale', { ry: 0.6 }),
      box([0.45, 0.19, -0.13], [0.18, 0.05, 0.05], 'pale', { ry: 0.3 }),
      box([0.58, 0.19, -0.1], [0.13, 0.04, 0.04], 'pale', { ry: -0.6 }),
      ...legs([0.16, -0.04, -0.24], 0.2, 0.31, 0.27, 0.055, 0.65),
    ],
  },
}
// The zapper, in view space (the camera looks down −Z): body, rail, three coil rings, two prongs with lit tips.
const TIP = [0, -0.1, -0.64]
const ZAPPER = [
  box([0, -0.15, -0.42], [0.08, 0.08, 0.26], 'body'),
  box([0, -0.104, -0.44], [0.03, 0.014, 0.2], 'trim'),
  box([0, -0.15, -0.35], [0.096, 0.096, 0.016], 'trim'),
  box([0, -0.15, -0.42], [0.096, 0.096, 0.016], 'trim'),
  box([0, -0.15, -0.49], [0.096, 0.096, 0.016], 'trim'),
  box([0, -0.19, -0.31], [0.05, 0.09, 0.06], 'trim'),
  box([0.034, -0.115, -0.585], [0.014, 0.014, 0.12], 'prong'),
  box([-0.034, -0.115, -0.585], [0.014, 0.014, 0.12], 'prong'),
  box([0.034, -0.115, -0.645], [0.022, 0.022, 0.022], 'accent', { tip: true }),
  box([-0.034, -0.115, -0.645], [0.022, 0.022, 0.022], 'accent', { tip: true }),
]
const AMBER = [198, 136, 66]
const VIOLET = [143, 111, 224]
const LAMP_WHITE = [1, 0.96, 0.86]
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

// Returns null when WebGL is missing (the caller falls back to the flat ray-caster).
export function createGL(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true })
  if (!gl) return null
  let R = null // GPU resources, rebuilt after a lost context
  let map = null
  let ranges = []
  const proj = new Float32Array(16)
  const view = new Float32Array(16)
  const vp = new Float32Array(16)
  const base = new Float32Array(16)
  const cur = new Float32Array(16)
  const nm = new Float32Array(9)
  const v3 = new Float32Array(3)

  function program(vs, fs) {
    const p = gl.createProgram()
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type)
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh))
      gl.attachShader(p, sh)
    }
    ;['aPos', 'aN', 'aUv'].forEach((name, i) => gl.bindAttribLocation(p, i, name))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
    const u = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(p, i)
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }
  const buffer = (data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, data, usage)
    return b
  }

  function init() {
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    const texture = (fn) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TEX, TEX, 0, gl.RGBA, gl.UNSIGNED_BYTE, paint(fn))
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      // Sharper floors and ceilings at a flat angle, where plain mipmaps blur.
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
      return t
    }
    R = {
      world: program(WORLD_VS, WORLD_FS),
      solid: program(SOLID_VS, SOLID_FS),
      blob: program(BLOB_VS, BLOB_FS),
      cube: buffer(CUBE),
      spot: buffer(SPOT),
      mesh: gl.createBuffer(),
      mapTex: gl.createTexture(),
      tex: [texture(PAINT.slab), texture(PAINT.panel), texture(PAINT.tile), texture(PAINT.roof)],
    }
    map = null
    gl.enable(gl.DEPTH_TEST)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  }

  function setMap(next) {
    map = next
    const built = buildWorld(map)
    ranges = built.ranges
    gl.bindBuffer(gl.ARRAY_BUFFER, R.mesh)
    gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.STATIC_DRAW)
    gl.bindTexture(gl.TEXTURE_2D, R.mapTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, map.w, map.h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, map.m)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v)
  }

  // Lost (GPU reset, too many contexts) or failed to start: render() draws nothing and `live` is false, so the
  // view paints the flat fallback instead. A restored context brings the 3D back.
  let lost = false
  const onLost = (e) => {
    e.preventDefault()
    lost = true
  }
  const onBack = () => {
    try {
      init()
      lost = false
    } catch (e) {
      console.warn('Bug hunt: 3D view failed to restart.', e)
    }
  }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onBack)
  try {
    init()
  } catch (e) {
    console.warn('Bug hunt: 3D view failed to start.', e)
    lost = true
  }

  const col = (c, k = 1 / 255) => {
    v3[0] = c[0] * k
    v3[1] = c[1] * k
    v3[2] = c[2] * k
    return v3
  }
  const attribs = (n) => {
    for (let i = 0; i < 3; i++) i < n ? gl.enableVertexAttribArray(i) : gl.disableVertexAttribArray(i)
  }
  // Lamp, flash and fog for a program; `eye` = where the lamp is.
  function light(u, L, eye, flashPos) {
    gl.uniform3fv(u.uEye, eye)
    gl.uniform3fv(u.uFlashPos, flashPos)
    gl.uniform3fv(u.uFlashCol, L.flash)
    gl.uniform3fv(u.uFog, L.fog)
    gl.uniform1f(u.uFogK, L.fogK)
    gl.uniform1f(u.uAmb, L.amb)
    gl.uniform1f(u.uLamp, L.lamp)
  }
  // Draws the unit cube with the current matrix (`cur`); its normals turn with `nm`.
  function cube(color, emit) {
    const u = R.solid.u
    gl.uniformMatrix4fv(u.uM, false, cur)
    gl.uniformMatrix3fv(u.uNM, false, nm)
    gl.uniform3fv(u.uColor, col(color))
    gl.uniform1f(u.uEmit, emit)
    gl.drawArrays(gl.TRIANGLES, 0, 36)
  }
  const keepTurn = () => {
    nm[0] = cur[0]; nm[1] = cur[1]; nm[2] = cur[2]
    nm[3] = cur[4]; nm[4] = cur[5]; nm[5] = cur[6]
    nm[6] = cur[8]; nm[7] = cur[9]; nm[8] = cur[10]
  }
  // One model part on top of `base`. `t` drives legs and wings (0 = the still pose).
  function part(q, color, emit, t, gait) {
    cur.set(base)
    move(cur, q.c[0], q.c[1], q.c[2])
    if (q.leg) {
      spinY(cur, Math.sin(t * gait + q.ph) * 0.4 * (gait ? 1 : 0))
      spinX(cur, q.side * q.tilt)
      move(cur, 0, 0, (q.side * q.len) / 2)
      keepTurn()
      size(cur, q.th, q.th, q.len)
    } else if (q.wing) {
      spinX(cur, -q.side * (0.25 + Math.sin(t * 46) * 0.75))
      spinZ(cur, 0.55) // tipped back, so the wing's face shows from the front
      move(cur, 0, 0, (q.side * q.len) / 2)
      keepTurn()
      size(cur, q.w, q.th, q.len)
    } else {
      if (q.ry) spinY(cur, q.ry)
      if (q.rz) spinZ(cur, q.rz)
      keepTurn()
      size(cur, q.s[0], q.s[1], q.s[2])
    }
    cube(color, emit)
  }
  // A thin box from a to b (the bolt's segments).
  function beam(a, b, th, color, emit) {
    let zx = b[0] - a[0]
    let zy = b[1] - a[1]
    let zz = b[2] - a[2]
    const len = Math.hypot(zx, zy, zz) || 1e-6
    zx /= len
    zy /= len
    zz /= len
    const up = Math.abs(zy) > 0.95 ? [1, 0, 0] : [0, 1, 0]
    let xx = up[1] * zz - up[2] * zy
    let xy = up[2] * zx - up[0] * zz
    let xz = up[0] * zy - up[1] * zx
    const xl = Math.hypot(xx, xy, xz) || 1e-6
    xx /= xl
    xy /= xl
    xz /= xl
    const yx = zy * xz - zz * xy
    const yy = zz * xx - zx * xz
    const yz = zx * xy - zy * xx
    nm.set([xx, xy, xz, yx, yy, yz, zx, zy, zz])
    cur.set([xx * th, xy * th, xz * th, 0, yx * th, yy * th, yz * th, 0, zx * len, zy * len, zz * len, 0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 1])
    cube(color, emit)
  }
  function spot(x, z, r, color, alpha) {
    const u = R.blob.u
    ident(cur)
    move(cur, x, 0.012, z)
    size(cur, r, 1, r)
    gl.uniformMatrix4fv(u.uM, false, cur)
    gl.uniform3fv(u.uColor, col(color))
    gl.uniform1f(u.uAlpha, alpha)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  // k = theme palette ([r, g, b] 0..255), o = { fx (motion on), cam? (camera motion 0..1, default 1), aspect, tv? }.
  // tv set = fixed vertical lens (a wide window then sees more sideways instead of cropping top and bottom).
  function render(g, k, o) {
    if (lost || !R) return
    const fx = o.fx !== false
    if (g.map !== map) setMap(g.map)
    const p = g.p
    const bright = (k.bg[0] + k.bg[1] + k.bg[2]) / 765 // a light theme = a lit room, a dark one = lamp light only
    const fog = [k.bg[0] / 255, k.bg[1] / 255, k.bg[2] / 255]
    const flashOn = fx ? g.flash : 0
    const L = { fog, fogK: 0.011, amb: 0.3 + 0.55 * bright, lamp: 1.7 - 1.25 * bright, flash: [(k.accent[0] / 255) * flashOn * 1.6, (k.accent[1] / 255) * flashOn * 1.6, (k.accent[2] / 255) * flashOn * 1.6] }

    // Camera: yaw + pitch, plus (motion on) a walking bob, a lean into strafes, a kick on a shot, a shake on a bite.
    // cam (0..1, the player's Camera setting, eased) scales those four; the zapper's own sway stays.
    const cam = fx ? (o.cam ?? 1) : 0
    // Death: the view drops to the floor and tips over (whatever the camera setting; none under reduced motion).
    const fallen = fx ? fallOf(g) : 0
    const ca = Math.cos(p.a)
    const sa = Math.sin(p.a)
    const stride = fx ? Math.sin(g.walk * 9) : 0
    const pitch = (p.pitch || 0) + g.kick * 0.03 * cam + fallen * 0.35
    const cp = Math.cos(pitch)
    const sp = Math.sin(pitch)
    const jolt = g.hurt > 0.5 ? (g.hurt - 0.5) * 0.05 * cam : 0
    // Eye height: + the jump (always: it is the move itself), − a short dip on landing (camera motion).
    const stand = 0.5 + (p.z || 0) + (Math.sin(g.walk * 18) * 0.012 - (g.land || 0) * 0.045) * cam
    const ez = stand + (0.13 - stand) * fallen
    const eye = [p.x + (Math.random() - 0.5) * jolt, ez + (Math.random() - 0.5) * jolt, p.y + (Math.random() - 0.5) * jolt]
    const f = [ca * cp, sp, sa * cp]
    let r = [-sa, 0, ca]
    let u = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]]
    const roll = (((p.vx || 0) * -sa + (p.vy || 0) * ca) / 3.1) * -0.035 * cam + fallen * 1.1
    if (roll) {
      const cr = Math.cos(roll)
      const sr = Math.sin(roll)
      const r2 = [r[0] * cr + u[0] * sr, r[1] * cr + u[1] * sr, r[2] * cr + u[2] * sr]
      u = [u[0] * cr - r[0] * sr, u[1] * cr - r[1] * sr, u[2] * cr - r[2] * sr]
      r = r2
    }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    view.set([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1])
    const tv = o.tv || FOV / o.aspect // tan of half the vertical view angle
    const th = o.tv ? o.tv * o.aspect : FOV
    const near = 0.04
    const far = 40
    proj.fill(0)
    proj[0] = 1 / th
    proj[5] = 1 / tv
    proj[10] = (far + near) / (near - far)
    proj[11] = -1
    proj[14] = (2 * far * near) / (near - far)
    mul(vp, proj, view)

    // The zapper sways with the steps and kicks back; its tip is where the bolt and the flash start.
    // (On death it drops out of the hands.)
    const sway = [stride * 0.006 + fallen * 0.05, (fx ? -Math.abs(Math.cos(g.walk * 9)) * 0.006 : 0) - fallen * 0.45, (fx ? g.kick * 0.035 : 0) + fallen * 0.12]
    const tip = [TIP[0] + sway[0], TIP[1] + sway[1], TIP[2] + sway[2]]
    const muzzle = [0, 1, 2].map((i) => eye[i] + r[i] * tip[0] + u[i] * tip[1] - f[i] * tip[2])

    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(fog[0], fog[1], fog[2], 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.BLEND)
    gl.depthMask(true)

    // 1. Room.
    let P = R.world
    gl.useProgram(P.p)
    light(P.u, L, eye, muzzle)
    gl.uniformMatrix4fv(P.u.uVP, false, vp)
    gl.bindBuffer(gl.ARRAY_BUFFER, R.mesh)
    attribs(3)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12)
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, R.mapTex)
    gl.uniform1i(P.u.uMap, 1)
    gl.uniform2f(P.u.uMapSize, map.w, map.h)
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform1i(P.u.uTex, 0)
    const wall = mixc(k.line, k.muted, 0.62)
    const looks = [
      [wall, [0, 0, 0], 0],
      [mixc(wall, k.accent, 0.1), [k.accent[0] / 255, k.accent[1] / 255, k.accent[2] / 255], 0],
      [mixc(k.line, k.muted, 0.4), [0, 0, 0], 1],
      [mixc(k.line, k.muted, 0.22), LAMP_WHITE, 1],
    ]
    looks.forEach(([tint, glow, flat], i) => {
      if (!ranges[i][1]) return
      gl.bindTexture(gl.TEXTURE_2D, R.tex[i])
      gl.uniform3fv(P.u.uTint, col(tint))
      gl.uniform3fv(P.u.uGlow, glow)
      gl.uniform1f(P.u.uFlat, flat)
      gl.drawArrays(gl.TRIANGLES, ranges[i][0], ranges[i][1])
    })

    // 2. Bugs, packs, gate, bolt.
    P = R.solid
    gl.useProgram(P.p)
    light(P.u, L, eye, muzzle)
    gl.uniformMatrix4fv(P.u.uVP, false, vp)
    gl.bindBuffer(gl.ARRAY_BUFFER, R.cube)
    attribs(2)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12)
    for (const b of g.bugs) {
      if (b.dead && !fx) continue
      const kind = KINDS[b.kind]
      const model = MODELS[b.kind]
      const grow = fx ? Math.min(1, b.born / BORN) : 1
      const gone = b.dead ? b.dead / DYING : 0 // a zapped bug flattens
      const face = Math.atan2(p.y - b.y, p.x - b.x)
      const lunge = fx ? b.bite * 0.12 : 0
      const body = b.kind === 'crawler' ? AMBER : b.kind === 'flyer' ? k.danger : VIOLET
      const tones = { body, shell: mixc(body, [0, 0, 0], 0.28), dark: mixc(body, [0, 0, 0], 0.62), pale: mixc(body, [255, 255, 255], 0.55), wing: k.muted, eye: b.kind === 'crawler' ? k.danger : [255, 255, 255] }
      ident(base)
      move(base, b.x + Math.cos(face) * lunge, kind.z * grow + (b.kind === 'flyer' && fx ? Math.sin(b.ph * 5) * 0.05 : 0), b.y + Math.sin(face) * lunge)
      spinY(base, face)
      size(base, 1 + gone * 0.4, grow * (2 - grow) * (1 - gone), 1 + gone * 0.4)
      const t = fx && b.awake && !b.dead ? b.ph : 0
      for (const q of model.parts) part(q, b.hit > 0 ? k.accent : tones[q.col], b.hit > 0 ? 0.9 : q.emit || 0, t, model.gait)
    }
    for (const it of g.items) {
      ident(base)
      move(base, it.x, 0.24 + (fx ? Math.sin(it.ph * 3) * 0.04 : 0), it.y)
      spinY(base, fx ? it.ph * 2 : 0.6)
      part(box([0, 0, 0], [0.07, 0.2, 0.07]), k.accent, 0.8, 0, 0)
      part(box([0, 0, 0], [0.2, 0.07, 0.07]), k.accent, 0.8, 0, 0)
    }
    // Keys: a gold crystal with a ring of bits around it, bobbing and turning.
    for (const key of g.keys || []) {
      ident(base)
      move(base, key.x, 0.38 + (fx ? Math.sin(key.ph * 2.6) * 0.05 : 0), key.y)
      spinY(base, fx ? key.ph * 1.8 : 0.4)
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2
        part(box([Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16], [0.04, 0.04, 0.04]), GOLD, 0.9, 0, 0)
      }
      spinX(base, 0.62)
      part(box([0, 0, 0], [0.12, 0.12, 0.12], '', { rz: Math.PI / 4 }), GOLD, 1.1, 0, 0)
    }
    if (g.exit) {
      // Gate: four posts under a frame, a crystal turning in the middle. Locked = dim posts and a red crystal;
      // they light up as the last key comes in (gateK 0 → 1).
      const open = g.gateK ?? 1
      const frame = mixc(k.muted, k.accent, open)
      const pulse = fx ? 0.75 + Math.sin(g.t * 4) * 0.25 : 0.75
      ident(base)
      move(base, g.exit.x, 0, g.exit.y)
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) part(box([x * 0.22, 0.4, z * 0.22], [0.05, 0.8, 0.05]), frame, 0.15 + open * 0.35, 0, 0)
      for (const [x, z, sx, sz] of [[0, 1, 0.49, 0.05], [0, -1, 0.49, 0.05], [1, 0, 0.05, 0.49], [-1, 0, 0.05, 0.49]]) part(box([x * 0.22, 0.82, z * 0.22], [sx, 0.05, sz]), frame, 0.15 + open * 0.35, 0, 0)
      move(base, 0, 0.45 + (fx ? Math.sin(g.t * 2) * 0.04 : 0), 0)
      spinY(base, fx ? g.t * (0.5 + open * 1.1) : 0.5)
      spinX(base, 0.62)
      part(box([0, 0, 0], [0.17, 0.17, 0.17], '', { rz: Math.PI / 4 }), mixc(k.danger, k.accent, open), 0.6 + pulse * open, 0, 0)
    }
    if (g.zap && fx) {
      // Bolt: a jagged chain of thin boxes from the tip to where it struck, thinner as it fades.
      const end = [p.x + ca * g.zap.d, g.zap.z, p.y + sa * g.zap.d]
      const th = 0.01 * Math.min(1, (g.zap.t / ZAP) * 1.4)
      let a = muzzle
      for (let i = 1; i <= 6; i++) {
        const s = i / 6
        const wob = i < 6 ? Math.sin(s * Math.PI) * 0.09 : 0
        const b = [0, 1, 2].map((n) => muzzle[n] + (end[n] - muzzle[n]) * s + (Math.random() - 0.5) * wob)
        beam(a, b, th, k.accent, 2.2)
        a = b
      }
    }

    // 3. Soft spots on the floor (see-through, so after everything solid).
    P = R.blob
    gl.useProgram(P.p)
    gl.uniformMatrix4fv(P.u.uVP, false, vp)
    gl.uniform3fv(P.u.uEye, eye)
    gl.uniform1f(P.u.uFogK, L.fogK)
    gl.bindBuffer(gl.ARRAY_BUFFER, R.spot)
    attribs(1)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0)
    gl.enable(gl.BLEND)
    gl.depthMask(false)
    for (const b of g.bugs) {
      if (b.dead) continue
      const grow = fx ? Math.min(1, b.born / BORN) : 1
      spot(b.x, b.y, KINDS[b.kind].r * (b.kind === 'flyer' ? 0.9 : 1.35) * grow, [0, 0, 0], b.kind === 'flyer' ? 0.3 : 0.5)
    }
    for (const it of g.items) spot(it.x, it.y, 0.34, k.accent, 0.28)
    for (const key of g.keys || []) spot(key.x, key.y, 0.3, GOLD, 0.35)
    if (g.exit) spot(g.exit.x, g.exit.y, 0.62, mixc(k.danger, k.accent, g.gateK ?? 1), 0.4)
    gl.disable(gl.BLEND)
    gl.depthMask(true)

    // 4. The zapper, over a cleared depth buffer so it never pokes into a wall.
    if (o.weapon === false) return
    gl.clear(gl.DEPTH_BUFFER_BIT)
    P = R.solid
    gl.useProgram(P.p)
    light(P.u, { ...L, fogK: 0, amb: L.amb + 0.2 }, [0, 0, 0], tip)
    gl.uniformMatrix4fv(P.u.uVP, false, proj)
    gl.bindBuffer(gl.ARRAY_BUFFER, R.cube)
    attribs(2)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12)
    ident(base)
    move(base, sway[0], sway[1], sway[2])
    if (fx) {
      move(base, 0, -0.15, -0.3)
      spinX(base, -g.kick * 0.1)
      move(base, 0, 0.15, 0.3)
    }
    // Greys picked between the theme's own, so the zapper reads on a dark and on a light room.
    const metal = { body: mixc(k.muted, k.bg, 0.25), trim: mixc(k.muted, k.text, 0.4), prong: mixc(k.muted, [255, 255, 255], 0.6), accent: k.accent }
    for (const q of ZAPPER) part(q, metal[q.col], q.tip ? 0.7 + (fx ? flashOn : g.cool > 0.06 ? 1 : 0) * 1.5 : 0, 0, 0)
  }

  return {
    render,
    get live() {
      return !lost && !!R && !gl.isContextLost()
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onBack)
      // Free the context once the canvas has really left the page (a remount on the same canvas keeps it).
      setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      }, 0)
    },
  }
}
