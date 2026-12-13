import { DirectionalLight, HemisphereLight, type Scene } from 'three'

export const SHADOW_HALF_EXTENT_M = 60
export const SHADOW_MAP_SIZE = 1024
/** Texel size is 120 m / 1024 = 0.117 m, so this is a ~0.25 m soft edge. */
export const SHADOW_SOFTNESS_TEXELS = 2
/** Sun position relative to what it lights. */
export const SUN_OFFSET = { x: -40, y: 70, z: 25 }

const len = Math.hypot(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z)
/** The light camera's axes (it looks along -z with y up): constant, because the sun keeps a fixed offset. */
const Z = { x: SUN_OFFSET.x / len, y: SUN_OFFSET.y / len, z: SUN_OFFSET.z / len }
const xLen = Math.hypot(Z.z, Z.x)
const X = { x: Z.z / xLen, y: 0, z: -Z.x / xLen } // normalize(up × z)
const Y = { x: Z.y * X.z - Z.z * X.y, y: Z.z * X.x - Z.x * X.z, z: Z.x * X.y - Z.y * X.x } // z × x
export const LIGHT_BASIS = { x: X, y: Y, z: Z }
export const SHADOW_TEXEL_M = (2 * SHADOW_HALF_EXTENT_M) / SHADOW_MAP_SIZE

export interface Lighting {
  sun: DirectionalLight
  hemisphere: HemisphereLight
  /** Re-centres the shadow volume on the rider, snapped to the texel grid. Mutates only. */
  follow(x: number, y: number, z: number): void
  dispose(): void
}

export function createLighting(scene: Scene): Lighting {
  const hemisphere = new HemisphereLight(0xdcefff, 0x7fae6a, 0.9) // sun 2.2 + sky 0.9 (each over π): the brightest lit step is about 1.0
  const sun = new DirectionalLight(0xfff4e0, 2.2)
  sun.position.set(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z)
  sun.castShadow = true
  sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)
  const cam = sun.shadow.camera
  cam.left = -SHADOW_HALF_EXTENT_M
  cam.right = SHADOW_HALF_EXTENT_M
  cam.top = SHADOW_HALF_EXTENT_M
  cam.bottom = -SHADOW_HALF_EXTENT_M
  cam.near = 1
  cam.far = 250
  cam.updateProjectionMatrix()
  sun.shadow.radius = SHADOW_SOFTNESS_TEXELS // PCFShadowMap blurs by this many texels; there is no PCFSoftShadowMap any more
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.08
  scene.add(hemisphere, sun, sun.target)
  return {
    sun,
    hemisphere,
    follow(x, y, z) {
      // Snap the centre to the shadow-map texel grid in light space so shadow edges don't shimmer.
      const a = Math.round((x * X.x + y * X.y + z * X.z) / SHADOW_TEXEL_M) * SHADOW_TEXEL_M
      const b = Math.round((x * Y.x + y * Y.y + z * Y.z) / SHADOW_TEXEL_M) * SHADOW_TEXEL_M
      const c = x * Z.x + y * Z.y + z * Z.z
      const tx = X.x * a + Y.x * b + Z.x * c
      const ty = X.y * a + Y.y * b + Z.y * c
      const tz = X.z * a + Y.z * b + Z.z * c
      sun.target.position.set(tx, ty, tz)
      sun.position.set(tx + SUN_OFFSET.x, ty + SUN_OFFSET.y, tz + SUN_OFFSET.z)
    },
    dispose() {
      sun.shadow.dispose()
      scene.remove(hemisphere, sun, sun.target)
    },
  }
}
