import {
  BackSide, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, ShaderMaterial, SphereGeometry,
} from 'three'
import { mulberry32 } from '../../rng'
import { SUN_OFFSET } from './lighting'
import { MODERN_COLORS } from './palette'

export const SKY_RADIUS_M = 600

/**
 * The sun disc sits at the sun light's compass bearing, but lower than the light itself (which is high so that it lights
 * the road): at 57 degrees it could never be in a 60 degree view. The disc is raised just enough to be seen.
 */
export const SUN_DISC_ELEVATION_RAD = 0.4
const horizontal = Math.hypot(SUN_OFFSET.x, SUN_OFFSET.z)
export const SUN_DISC_DIR: readonly [number, number, number] = [
  (SUN_OFFSET.x / horizontal) * Math.cos(SUN_DISC_ELEVATION_RAD),
  Math.sin(SUN_DISC_ELEVATION_RAD),
  (SUN_OFFSET.z / horizontal) * Math.cos(SUN_DISC_ELEVATION_RAD),
]

const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const fragmentShader = /* glsl */ `
uniform vec3 horizon;
uniform vec3 zenith;
uniform vec3 sunDir;
uniform float timeS;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03 + 7.1) + 0.125 * vnoise(p * 4.1 + 3.7); }
vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.55, h));
  float c = dot(dir, sunDir);
  col += srgb(vec3(1.0, 0.85, 0.55)) * (pow(max(c, 0.0), 10.0) * 0.18 + pow(max(c, 0.0), 120.0) * 0.4);
  // flat, stylised clouds: a thresholded noise on a plane above the viewer, drifting with time
  vec2 cp = dir.xz / (dir.y + 0.12) * 0.9 + vec2(timeS * 0.012, timeS * 0.004);
  float cover = smoothstep(0.5, 0.56, fbm(cp)) * smoothstep(0.03, 0.2, dir.y);
  float lit = smoothstep(0.5, 0.62, fbm(cp + vec2(0.07, -0.05))); // the side towards the sun is brighter
  col = mix(col, mix(srgb(vec3(0.80, 0.86, 0.96)), vec3(1.0), lit), cover * 0.94);
  float disc = smoothstep(cos(0.056), cos(0.047), c);
  col = mix(col, srgb(vec3(1.0, 0.97, 0.86)), disc * (1.0 - cover * 0.75));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

interface LayerSpec {
  name: string
  kind: 'hills' | 'city'
  radiusM: number
  /** Silhouette tops are this far above the camera, in metres: [lowest, highest]. */
  aboveM: readonly [number, number]
  color: number
  columns: number
  /** Scroll rate: radians turned per metre ridden, as a multiple of 1 / radius (a nearer layer slides faster). */
  rate: number
  renderOrder: number
}

/** Nearest layer last. Colours are the atmosphere's: the nearer, the less haze. */
const LAYERS: readonly LayerSpec[] = [
  { name: 'hills', kind: 'hills', radiusM: 560, aboveM: [8, 52], color: 0xa9cdd0, columns: 96, rate: 0.3, renderOrder: -9 },
  { name: 'skyline-far', kind: 'city', radiusM: 500, aboveM: [6, 46], color: 0xb4c6e0, columns: 120, rate: 0.55, renderOrder: -8 },
  { name: 'skyline-mid', kind: 'city', radiusM: 400, aboveM: [4, 34], color: 0x98b0d2, columns: 96, rate: 0.9, renderOrder: -7 },
]
const BASE_BELOW_M = 14

export interface SkylineLayer {
  mesh: Mesh
  radiusM: number
  rate: number
}

export interface Sky {
  /** The dome and the layers, centred on the camera. */
  mesh: Group
  layers: readonly SkylineLayer[]
  /** Keeps everything centred on the camera, slides the layers by how far the camera has travelled and drifts the clouds. Mutates only. */
  follow(x: number, y: number, z: number, timeS?: number): void
  dispose(): void
}

function layerGeometry(spec: LayerSpec, rand: () => number, haze: Color): BufferGeometry {
  const top = new Color(spec.color)
  const [lo, hi] = spec.aboveM
  const verts: number[] = []
  const colors: number[] = []
  const index: number[] = []
  const vert = (angle: number, y: number, c: Color) => {
    verts.push(Math.cos(angle) * spec.radiusM, y, Math.sin(angle) * spec.radiusM)
    colors.push(c.r, c.g, c.b)
    return verts.length / 3 - 1
  }
  if (spec.kind === 'hills') {
    const phases = [rand() * 6.28, rand() * 6.28, rand() * 6.28, rand() * 6.28]
    const n = spec.columns
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      const wave = (Math.sin(2 * a + phases[0]) + 0.6 * Math.sin(3 * a + phases[1]) + 0.35 * Math.sin(7 * a + phases[2]) + 0.2 * Math.sin(13 * a + phases[3])) / 2.15
      const y = lo + (hi - lo) * (0.5 + 0.5 * wave)
      const t = vert(a, y, top)
      const b = vert(a, -BASE_BELOW_M, haze)
      if (i > 0) index.push(t - 2, b - 2, t, t, b - 2, b)
    }
  } else {
    const widths = Array.from({ length: spec.columns }, () => 0.5 + rand())
    const total = widths.reduce((s, w) => s + w, 0)
    const phase = rand() * 6.28
    let a = 0
    for (const w of widths) {
      const next = a + (w / total) * Math.PI * 2
      const mid = (a + next) / 2
      const district = 0.5 + 0.5 * Math.sin(5 * mid + phase) * Math.cos(2 * mid - phase) // taller downtown clusters
      let y = lo + (hi - lo) * (0.2 + 0.55 * district) * (0.55 + 0.45 * rand())
      if (rand() < 0.07) y = Math.min(hi, y + (hi - lo) * 0.35) // the odd tower
      const tone = new Color().copy(top).multiplyScalar(0.92 + 0.12 * rand())
      const a0 = vert(a, y, tone)
      const a1 = vert(next, y, tone)
      const b0 = vert(a, -BASE_BELOW_M, haze)
      const b1 = vert(next, -BASE_BELOW_M, haze)
      index.push(a0, b0, a1, a1, b0, b1)
      a = next
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setIndex(index)
  return geometry
}

/** A cap on how far one frame can slide the layers (a route change teleports the camera). */
const MAX_STEP_M = 50
const SKYLINE_SEED = 20261214

export function createSky(): Sky {
  const group = new Group()
  group.name = 'sky'
  group.frustumCulled = false
  const horizon = new Color(MODERN_COLORS.skyHorizon)
  const domeGeometry = new SphereGeometry(SKY_RADIUS_M, 24, 12)
  const domeMaterial = new ShaderMaterial({
    uniforms: {
      horizon: { value: horizon },
      zenith: { value: new Color(MODERN_COLORS.skyZenith) },
      sunDir: { value: { x: SUN_DISC_DIR[0], y: SUN_DISC_DIR[1], z: SUN_DISC_DIR[2] } },
      timeS: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
    fog: false,
  })
  const dome = new Mesh(domeGeometry, domeMaterial)
  dome.name = 'sky-dome'
  dome.renderOrder = -10
  dome.frustumCulled = false
  group.add(dome)

  const rand = mulberry32(SKYLINE_SEED)
  const layerMaterial = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false })
  const layers: SkylineLayer[] = LAYERS.map((spec) => {
    const mesh = new Mesh(layerGeometry(spec, rand, horizon), layerMaterial)
    mesh.name = `sky-${spec.name}`
    mesh.renderOrder = spec.renderOrder
    mesh.frustumCulled = false
    group.add(mesh)
    return { mesh, radiusM: spec.radiusM, rate: spec.rate }
  })

  let hasPrev = false
  let prevX = 0
  let prevZ = 0
  let travelM = 0
  const timeUniform = domeMaterial.uniforms.timeS
  return {
    mesh: group,
    layers,
    follow(x, y, z, timeS = 0) {
      group.position.set(x, y, z)
      if (hasPrev) travelM += Math.min(Math.hypot(x - prevX, z - prevZ), MAX_STEP_M)
      hasPrev = true
      prevX = x
      prevZ = z
      for (const l of layers) l.mesh.rotation.y = (-travelM * l.rate) / l.radiusM
      timeUniform.value = timeS
    },
    dispose() {
      group.remove(dome, ...layers.map((l) => l.mesh))
      domeGeometry.dispose()
      domeMaterial.dispose()
      for (const l of layers) l.mesh.geometry.dispose()
      layerMaterial.dispose()
    },
  }
}
