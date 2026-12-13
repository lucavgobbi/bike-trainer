import {
  Color, DirectionalLight, Fog, HemisphereLight, Mesh, type Camera, type Light, type Material, type Object3D, type Scene,
  type BufferGeometry, Vector3,
} from 'three'

export interface MeshDescription {
  name: string
  vertexCount: number
  indexCount: number
  positionSum: number
  colorSum: number
}

export interface SceneDescription {
  background: string | null
  fog: { color: string; near: number; far: number } | null
  lights: { type: string; color: string; intensity: number; position: number[] }[]
  materials: { type: string; color: string; vertexColors: boolean; polygonOffset: boolean; factor: number; units: number }[]
  chunks: { name: string; meshes: MeshDescription[] }[]
  avatar: { position: number[]; rotation: number[]; joints: Record<string, number[]> } | null
  camera: { position: number[]; lookDir: number[] }
}

const r = (v: number, digits: number) => {
  const k = 10 ** digits
  return Math.round(v * k) / k + 0 // + 0 turns -0 into 0
}
const round3 = (v: number) => r(v, 3)
const round4 = (v: number) => r(v, 4)
const vec = (v: { x: number; y: number; z: number }) => [round4(v.x), round4(v.y), round4(v.z)]
const sum = (a: ArrayLike<number>) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]
  return round3(s)
}

function describeMesh(mesh: Mesh): MeshDescription {
  const geometry = mesh.geometry as BufferGeometry
  const position = geometry.getAttribute('position')
  const color = geometry.getAttribute('color')
  return {
    name: mesh.name,
    vertexCount: position ? position.count : 0,
    indexCount: geometry.index ? geometry.index.count : 0,
    positionSum: position ? sum(position.array) : 0,
    colorSum: color ? sum(color.array) : 0,
  }
}

function collect(root: Object3D, visit: (o: Object3D) => void): void {
  visit(root)
  for (const child of root.children) collect(child, visit)
}

/** A JSON-safe summary of what is drawn: enough to notice any visual change without comparing pixels. */
export function describeScene(scene: Scene, camera: Camera): SceneDescription {
  const lights: SceneDescription['lights'] = []
  const materials: SceneDescription['materials'] = []
  const seen = new Set<string>()
  const chunks: SceneDescription['chunks'] = []
  let avatarRoot: Object3D | null = null

  collect(scene, (o) => {
    if ((o as Light).isLight) {
      const light = o as HemisphereLight | DirectionalLight
      lights.push({
        type: light.type,
        color: light.color.getHexString(),
        intensity: round4(light.intensity),
        position: vec(light.position),
      })
    }
    if (o instanceof Mesh) {
      const list: Material[] = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of list) {
        if (seen.has(m.uuid)) continue
        seen.add(m.uuid)
        const mm = m as Material & { color?: Color; vertexColors?: boolean }
        materials.push({
          type: m.type,
          color: mm.color ? mm.color.getHexString() : '',
          vertexColors: mm.vertexColors ?? false,
          polygonOffset: m.polygonOffset,
          factor: m.polygonOffsetFactor,
          units: m.polygonOffsetUnits,
        })
      }
    }
    if (!avatarRoot && o.getObjectByName('wheelFront') && !o.name.startsWith('chunk')) {
      // the deepest-first match is wanted: the group that directly holds the wheel
      if (o.children.some((c) => c.name === 'wheelFront')) avatarRoot = o
    }
  })

  for (const child of scene.children) {
    if (!child.name.startsWith('chunk')) continue
    const meshes: MeshDescription[] = []
    child.traverse((o) => {
      if (o instanceof Mesh) meshes.push(describeMesh(o))
    })
    chunks.push({ name: child.name, meshes })
  }

  let avatar: SceneDescription['avatar'] = null
  const root = avatarRoot as Object3D | null
  if (root) {
    // The Avatar's joint vectors are not in the scene graph; the four leg limbs (children 0-3 of the 'rider'
    // group) carry the same information as position, orientation and scale.
    const joints: Record<string, number[]> = {}
    const rider = root.getObjectByName('rider')
    const names = ['thighR', 'shinR', 'thighL', 'shinL']
    rider?.children.slice(0, 4).forEach((limb, i) => {
      joints[names[i]] = [
        ...vec(limb.position),
        round4(limb.quaternion.x), round4(limb.quaternion.y), round4(limb.quaternion.z), round4(limb.quaternion.w),
        ...vec(limb.scale),
      ]
    })
    avatar = {
      position: vec(root.position),
      rotation: [round4(root.rotation.x), round4(root.rotation.y), round4(root.rotation.z)],
      joints,
    }
  }

  const dir = camera.getWorldDirection(new Vector3())
  return {
    background: scene.background instanceof Color ? scene.background.getHexString() : null,
    fog: scene.fog instanceof Fog ? { color: scene.fog.color.getHexString(), near: scene.fog.near, far: scene.fog.far } : null,
    lights,
    materials,
    chunks,
    avatar,
    camera: { position: vec(camera.position), lookDir: vec(dir) },
  }
}
