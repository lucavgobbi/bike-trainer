import { DirectionalLight, HemisphereLight, type Scene } from 'three'

export const SHADOW_HALF_EXTENT_M = 40
export const SHADOW_MAP_SIZE = 1024
/** Sun position relative to what it lights. */
export const SUN_OFFSET = { x: -40, y: 70, z: 25 }

export interface Lighting {
  sun: DirectionalLight
  hemisphere: HemisphereLight
  /** Re-centres the shadow volume on the rider. Mutates only. */
  follow(x: number, y: number, z: number): void
  dispose(): void
}

export function createLighting(scene: Scene): Lighting {
  const hemisphere = new HemisphereLight(0xdcefff, 0x7fae6a, 1.2)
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
  cam.far = 200
  cam.updateProjectionMatrix()
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.05
  scene.add(hemisphere, sun, sun.target)
  return {
    sun,
    hemisphere,
    follow(x, y, z) {
      sun.target.position.set(x, y, z)
      sun.position.set(x + SUN_OFFSET.x, y + SUN_OFFSET.y, z + SUN_OFFSET.z)
    },
    dispose() {
      sun.shadow.dispose()
      scene.remove(hemisphere, sun, sun.target)
    },
  }
}
