import { BoxGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, type BufferGeometry, type Material } from 'three'
import type { RiderFrame } from '../../frameState'
import type { ModernMaterials } from './materials'

/**
 * A stand-in rider: a few toon shapes driven by the frame. Task 9 replaces it with the real one.
 * The bike points along -z at heading 0, like the 90s avatar.
 */
export interface PlaceholderRider {
  object: Group
  update(r: Readonly<RiderFrame>): void
  dispose(): void
}

export function createPlaceholderRider(materials: ModernMaterials): PlaceholderRider {
  const geometries: BufferGeometry[] = []
  const part = (geometry: BufferGeometry, material: Material, x: number, y: number, z: number, parent: Group) => {
    geometries.push(geometry)
    const mesh = new Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const bike = materials.get('bike')
  const body = materials.get('rider')
  const object = new Group()
  object.name = 'rider'
  object.rotation.order = 'YXZ'
  object.visible = false

  const wheels: Group[] = []
  for (const z of [-0.55, 0.55]) {
    const wheel = new Group()
    wheel.position.set(0, 0.34, z)
    const tyre = part(new CylinderGeometry(0.34, 0.34, 0.06, 16), bike, 0, 0, 0, wheel)
    tyre.rotation.z = Math.PI / 2
    part(new BoxGeometry(0.08, 0.1, 0.06), body, 0, 0.3, 0, wheel) // marker so the spin shows
    object.add(wheel)
    wheels.push(wheel)
  }
  part(new BoxGeometry(0.06, 0.08, 1.1), bike, 0, 0.62, 0, object) // frame
  part(new BoxGeometry(0.3, 0.55, 0.22), body, 0, 1.15, -0.05, object) // torso
  part(new SphereGeometry(0.13, 12, 8), body, 0, 1.55, -0.2, object) // head

  return {
    object,
    update(r) {
      object.visible = r.visible
      if (!r.visible) return
      object.position.set(r.x, r.y, r.z)
      object.rotation.y = -r.headingRad
      object.rotation.x = r.pitchRad
      object.rotation.z = -r.leanRad
      for (const w of wheels) w.rotation.x = -r.wheelRad
    },
    dispose() {
      object.removeFromParent()
      for (const g of geometries) g.dispose()
    },
  }
}
