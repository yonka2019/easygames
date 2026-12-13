import { eyeOf } from './strafeLogic'

// Surfer + Parkour in 3D: plain WebGL 1, no library. Every brush face becomes flat triangles in one buffer, rebuilt
// when the world changes, around an origin near the player (float32 stays precise however far you go); a sky shader
// behind; world-space grid lines (they show speed and height) and fog that fades into the sky. Z is up.

const PREC = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif`

const SKY_FN = `
uniform vec3 uZen;
uniform vec3 uHor;
uniform vec3 uLow;
uniform vec3 uSun;
uniform vec3 uSunCol;
vec3 sky(vec3 d) {
  float h = d.z;
  vec3 c = h > 0.0 ? mix(uHor, uZen, pow(min(h, 1.0), 0.55)) : mix(uHor, uLow, pow(min(-h, 1.0), 0.45));
  float s = max(dot(d, uSun), 0.0);
  return c + uSunCol * (pow(s, 600.0) * 1.6 + pow(s, 10.0) * 0.16);
}`

const SKY_VS = `
attribute vec2 aPos;
varying vec2 vC;
void main() {
  vC = aPos;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}`
const SKY_FS = `${PREC}
varying vec2 vC;
uniform vec3 uF;
uniform vec3 uR;
uniform vec3 uU;
uniform vec2 uT;
${SKY_FN}
void main() {
  gl_FragColor = vec4(sky(normalize(uF + uR * vC.x * uT.x + uU * vC.y * uT.y)), 1.0);
}`

const WORLD_VS = `
attribute vec3 aPos;
attribute vec3 aN;
attribute vec3 aCol;
uniform mat4 uVP;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vCol;
void main() {
  vPos = aPos;
  vN = aN;
  vCol = aCol;
  gl_Position = uVP * vec4(aPos, 1.0);
}`
// Light = ambient + sky (more on tops) + sun; grid lines on the two axes along each face, fading with distance;
// a rim on grazing faces; fog toward the sky colour behind.
const WORLD_FS = `${PREC}
varying vec3 vPos;
varying vec3 vN;
varying vec3 vCol;
uniform vec3 uEye;
uniform vec3 uOff;
uniform float uGrid;
uniform float uFogK;
uniform vec3 uLight;
${SKY_FN}
void main() {
  vec3 n = normalize(vN);
  vec3 toE = uEye - vPos;
  float dist = length(toE);
  vec3 v = toE / dist;
  vec3 c = vCol * (uLight.x + uLight.y * (0.5 + 0.5 * n.z) + uLight.z * max(dot(n, uSun), 0.0));
  vec3 e = abs(fract((vPos + uOff) / uGrid) - 0.5);
  vec3 lw = smoothstep(vec3(0.468), vec3(0.5), e) * step(abs(n), vec3(0.9));
  c *= 1.0 - 0.26 * max(max(lw.x, lw.y), lw.z) * exp(-dist / 2600.0);
  c += vCol * pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.22;
  gl_FragColor = vec4(mix(c, sky(-v), 1.0 - exp(-dist * uFogK)), 1.0);
}`

const rgb = (c) => [c[0] / 255, c[1] / 255, c[2] / 255]
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const hash = (n) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// Each world's look (its own colours, nothing taken from an existing game). accent = the site's accent colour.
export const LOOKS = {
  surf: {
    zen: [20, 22, 58],
    hor: [232, 124, 112],
    low: [24, 14, 40],
    sun: unit([0.75, -0.3, 0.16]),
    sunCol: [255, 196, 150],
    light: [0.26, 0.42, 0.62],
    fogK: 1 / 9000,
    grid: 128,
    far: 40000,
    color: (b) =>
      b.kind === 'ramp' ? [[70, 205, 222], [236, 98, 152], [250, 190, 84], [146, 124, 246]][b.hue % 4] : [128, 126, 146],
  },
  kz: {
    zen: [30, 52, 88],
    hor: [164, 190, 206],
    low: [16, 22, 32],
    sun: unit([-0.5, 0.35, 0.8]), // behind you: the faces you jump at are lit
    sunCol: [255, 244, 218],
    light: [0.3, 0.42, 0.55],
    fogK: 1 / 4400,
    grid: 64,
    far: 20000,
    color: (b, accent) => {
      if (b.kind === 'pad') return accent
      const base = b.kind === 'bhop' ? [92, 146, 220] : b.max[2] - b.min[2] < 60 ? [166, 152, 132] : [122, 132, 150]
      const k = 0.9 + 0.18 * hash(b.id)
      return [base[0] * k, base[1] * k, base[2] * k]
    },
  },
}

export function createStrafeGL(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true })
  if (!gl) return null
  let R = null
  let lost = false
  let ver = -1
  let built = null // brush list the buffer was built from
  let count = 0
  let origin = [0, 0, 0]
  const vp = new Float32Array(16)

  function program(vs, fs, attrs) {
    const p = gl.createProgram()
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const sh = gl.createShader(type)
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh))
      gl.attachShader(p, sh)
    }
    attrs.forEach((name, i) => gl.bindAttribLocation(p, i, name))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
    const u = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(p, i)
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }
  function init() {
    const quad = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    R = { sky: program(SKY_VS, SKY_FS, ['aPos']), world: program(WORLD_VS, WORLD_FS, ['aPos', 'aN', 'aCol']), quad, mesh: gl.createBuffer(), marks: gl.createBuffer() }
    ver = -1
    built = null
  }
  const onLost = (e) => {
    e.preventDefault()
    lost = true
  }
  const onBack = () => {
    try {
      init()
      lost = false
    } catch (e) {
      console.warn('Strafe: 3D view failed to restart.', e)
    }
  }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onBack)
  try {
    init()
  } catch (e) {
    console.warn('Strafe: 3D view failed to start.', e)
    lost = true
  }

  // Faces → triangles (pos relative to the origin, normal, colour): 9 floats a vertex.
  function build(g, look, accent, at) {
    origin = [Math.round(at[0] / 1024) * 1024, Math.round(at[1] / 1024) * 1024, Math.round(at[2] / 1024) * 1024]
    let n = 0
    for (const b of g.brushes) for (const f of b.faces) n += (f.verts.length - 2) * 3
    const data = new Float32Array(n * 9)
    let i = 0
    for (const b of g.brushes) {
      const c = rgb(look.color(b, accent))
      for (const f of b.faces) {
        const v = f.verts
        for (let k = 1; k + 1 < v.length; k++)
          for (const q of [v[0], v[k], v[k + 1]]) {
            data[i++] = q[0] - origin[0]
            data[i++] = q[1] - origin[1]
            data[i++] = q[2] - origin[2]
            data[i++] = f.n[0]
            data[i++] = f.n[1]
            data[i++] = f.n[2]
            data[i++] = c[0]
            data[i++] = c[1]
            data[i++] = c[2]
          }
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, R.mesh)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
    count = n
    ver = g.ver
    built = g.brushes
  }

  // Parkour pads: three chevrons painted on the top, pointing at the next block (b.arrow = unit xy). A light runs
  // through them toward the tip (t = seconds); still = one fixed shade each (reduced motion). Rebuilt every frame
  // (a few pads near the eye), drawn just above the top.
  const ARROW = [-51, 11, 73] // chevron tips at +26 of these: three of them, ±99 along, ±48 across (fits a 240 pad)
  function marks(g, accent, eye, t, still) {
    const out = []
    const lo = rgb(accent).map((v) => v * 0.28)
    const hi = [1, 1, 0.96]
    const quad = (a, b, c, d, col) => {
      for (const q of [a, b, c, a, c, d]) out.push(q[0] - origin[0], q[1] - origin[1], q[2] - origin[2], 0, 0, 1, col[0], col[1], col[2])
    }
    for (const b of g.brushes) {
      if (b.kind !== 'pad' || !b.arrow) continue
      const cx = (b.min[0] + b.max[0]) / 2
      const cy = (b.min[1] + b.max[1]) / 2
      if (Math.hypot(cx - eye[0], cy - eye[1]) > 5000) continue
      const z = b.max[2] + 0.4
      const [dx, dy] = b.arrow
      const P = (u, v) => [cx + dx * u - dy * v, cy + dy * u + dx * v, z]
      ARROW.forEach((c, i) => {
        const k = still ? 0.35 + 0.3 * i : Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (t * 0.9 - i / 3)), 2)
        const col = lo.map((v, j) => v + (hi[j] - v) * k)
        // A "V" with its tip forward: each arm = the outer edge (tip → arm end) and the same edge 22 further back.
        for (const side of [1, -1]) quad(P(c + 26, 0), P(c - 26, side * 48), P(c - 48, side * 48), P(c + 4, 0), col)
      })
    }
    return new Float32Array(out)
  }

  // o = { accent [r, g, b], cam? { eye, yaw, pitch } (demos: a camera of their own), t (seconds: pad arrows), still }.
  function render(g, o) {
    if (lost || !R) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr))
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const look = LOOKS[g.mode]
    const eye = o.cam ? o.cam.eye : eyeOf(g)
    const yaw = o.cam ? o.cam.yaw : g.p.yaw
    const pitch = o.cam ? o.cam.pitch : g.p.pitch
    if (g.ver !== ver || g.brushes !== built || Math.hypot(eye[0] - origin[0], eye[1] - origin[1], eye[2] - origin[2]) > 16000) build(g, look, o.accent, eye)

    // Camera basis (Z up): forward, right, up. View = rows r, u, −f around the eye, relative to the origin.
    const cp = Math.cos(pitch)
    const f = [Math.cos(yaw) * cp, Math.sin(yaw) * cp, Math.sin(pitch)]
    const r = unit([f[1], -f[0], 0])
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    const e = [eye[0] - origin[0], eye[1] - origin[1], eye[2] - origin[2]]
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    const tv = 0.75 // tan of half the vertical view (≈ 74°; wide screens see more sideways)
    const th = tv * (w / h)
    const near = 3
    const far = look.far
    const A = (far + near) / (near - far)
    const B = (2 * far * near) / (near - far)
    // vp = proj × view, written out (proj is diagonal + the depth terms).
    const view = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1]
    for (let c = 0; c < 4; c++) {
      const x = view[c * 4]
      const y = view[c * 4 + 1]
      const z = view[c * 4 + 2]
      const ww = view[c * 4 + 3]
      vp[c * 4] = x / th
      vp[c * 4 + 1] = y / tv
      vp[c * 4 + 2] = A * z + B * ww
      vp[c * 4 + 3] = -z
    }

    gl.viewport(0, 0, w, h)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    const sky = (u_) => {
      gl.uniform3fv(u_.uZen, rgb(look.zen))
      gl.uniform3fv(u_.uHor, rgb(look.hor))
      gl.uniform3fv(u_.uLow, rgb(look.low))
      gl.uniform3fv(u_.uSun, look.sun)
      gl.uniform3fv(u_.uSunCol, rgb(look.sunCol))
    }
    // 1. Sky (one big triangle over the screen).
    let P = R.sky
    gl.useProgram(P.p)
    sky(P.u)
    gl.uniform3fv(P.u.uF, f)
    gl.uniform3fv(P.u.uR, r)
    gl.uniform3fv(P.u.uU, u)
    gl.uniform2f(P.u.uT, th, tv)
    gl.bindBuffer(gl.ARRAY_BUFFER, R.quad)
    gl.enableVertexAttribArray(0)
    gl.disableVertexAttribArray(1)
    gl.disableVertexAttribArray(2)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // 2. World.
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    P = R.world
    gl.useProgram(P.p)
    sky(P.u)
    gl.uniformMatrix4fv(P.u.uVP, false, vp)
    gl.uniform3fv(P.u.uEye, e)
    // Grid phase from the origin (mod the grid, in doubles), so the lines sit still however far out the origin is.
    const m = (x) => ((x % look.grid) + look.grid) % look.grid
    gl.uniform3f(P.u.uOff, m(origin[0]), m(origin[1]), m(origin[2]))
    gl.uniform1f(P.u.uGrid, look.grid)
    gl.uniform1f(P.u.uFogK, look.fogK)
    gl.uniform3fv(P.u.uLight, look.light)
    gl.bindBuffer(gl.ARRAY_BUFFER, R.mesh)
    gl.enableVertexAttribArray(1)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12)
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24)
    if (count) gl.drawArrays(gl.TRIANGLES, 0, count)

    // 3. Pad arrows (Parkour), pulled toward the eye so they never fight the pad top.
    if (g.mode === 'kz') {
      const data = marks(g, o.accent, eye, o.t || 0, !!o.still)
      if (data.length) {
        gl.disable(gl.CULL_FACE)
        gl.enable(gl.POLYGON_OFFSET_FILL)
        gl.polygonOffset(-1, -4)
        gl.bindBuffer(gl.ARRAY_BUFFER, R.marks)
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW)
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0)
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12)
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24)
        gl.drawArrays(gl.TRIANGLES, 0, data.length / 9)
        gl.disable(gl.POLYGON_OFFSET_FILL)
      }
    }
  }

  // Frees the GL context once the canvas has left the page (a StrictMode remount keeps the same canvas and context).
  function dispose() {
    canvas.removeEventListener('webglcontextlost', onLost)
    canvas.removeEventListener('webglcontextrestored', onBack)
    setTimeout(() => {
      if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
    }, 0)
  }

  return {
    render,
    dispose,
    get live() {
      return !lost
    },
  }
}
