import { BufferAttribute, BufferGeometry, CapsuleGeometry, Group, Mesh, SphereGeometry, TorusGeometry, Vector3, type Material } from 'three'
import { CRANK_LENGTH_M, pedalPositionInto, solveKneeInto, WHEEL_RADIUS_M, type Vec2 } from '../../avatarMath'
import { mergeMeshes, type MeshArrays } from '../../meshArrays'
import type { ModernMaterials } from './materials'
import { addOutline } from './outline'
import { hexToLinearRgb } from './palette'
import { tubeMesh, type V3 } from './shapes'

export const THIGH_M = 0.44
export const SHIN_M = 0.44
/** Bottom bracket and hip in the sagittal plane (x forward, y up): the same rider geometry as the 90s avatar. */
export const BB: Vec2 = { x: 0, y: 0.3 }
export const HIP: Vec2 = { x: -0.15, y: 0.95 }

const FRONT_AXLE: Vec2 = { x: 0.52, y: WHEEL_RADIUS_M }
const REAR_AXLE: Vec2 = { x: -0.48, y: WHEEL_RADIUS_M }
const SEAT: Vec2 = { x: -0.2, y: 0.9 }
const HEAD_TUBE_TOP: Vec2 = { x: 0.38, y: 0.9 }
const HEAD_TUBE_BOTTOM: Vec2 = { x: 0.41, y: 0.78 }
const BARS: Vec2 = { x: 0.43, y: 1.0 }
const SHOULDER: Vec2 = { x: 0.25, y: 1.3 }
const LEG_OFFSET_M = 0.1

export interface RiderPoseInput {
  x: number
  y: number
  z: number
  headingRad: number
  pitchRad: number
  leanRad: number
  crankRad: number
  wheelRad: number
}

const finite = (v: number) => (Number.isFinite(v) ? v : 0)
/** Sagittal plane (x forward, y up) → local space: the bike faces −z, axles along x. */
const loc = (p: Vec2, lateral = 0): V3 => [lateral, p.y, -p.x]
const setLocal = (out: Vector3, p: Vec2) => out.set(0, p.y, -p.x)

// Scratch objects: update() runs every frame and must not allocate.
const Z_AXIS = new Vector3(0, 0, 1)
const scratchDir = new Vector3()
const scratchA = new Vector3()
const scratchB = new Vector3()
const scratchPedal: Vec2 = { x: 0, y: 0 }
const scratchKnee: Vec2 = { x: 0, y: 0 }

/** A capsule of fixed length laid between two points: rotated and moved, never scaled, so outlines stay even. */
function placeLimb(mesh: Mesh, a: Vector3, b: Vector3): void {
  const dir = scratchDir.subVectors(b, a)
  const length = Math.max(dir.length(), 1e-6)
  mesh.position.addVectors(a, b).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(Z_AXIS, dir.divideScalar(length))
}

function toGeometry(m: MeshArrays): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(m.positions, 3))
  g.setAttribute('normal', new BufferAttribute(m.normals, 3))
  if (m.colors) g.setAttribute('color', new BufferAttribute(m.colors, 3))
  g.setIndex(new BufferAttribute(m.indices, 1))
  return g
}

interface Leg {
  hip: Vector3
  knee: Vector3
  foot: Vector3
  thigh: Mesh
  shin: Mesh
  lateralM: number
  /** Crank phase offset: the left pedal is half a turn behind the right. */
  phase: number
}

/** The Modern rider: low-poly capsules and tubes in toon materials, outlined. Same joints and pedalling as the 90s avatar. */
export class ModernRider {
  readonly object = new Group()
  readonly joints = {
    hipR: new Vector3(), kneeR: new Vector3(), footR: new Vector3(),
    hipL: new Vector3(), kneeL: new Vector3(), footL: new Vector3(),
  }

  private disposed = false
  private readonly geometries: BufferGeometry[] = []
  private readonly wheelFront: Group
  private readonly wheelRear: Group
  private readonly crankGroup: Group
  private readonly legs: Leg[]

  constructor(materials: ModernMaterials) {
    // parts thinner than ~0.05 m would read black under the body outline, so they get a thinner one
    const outlines = { body: materials.get('outlineRider'), thin: materials.get('outlineRiderThin') }
    const make = (parent: Group, geometry: BufferGeometry, material: Material, withOutline: 'body' | 'thin' | false = 'body') => {
      this.geometries.push(geometry)
      const mesh = new Mesh(geometry, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      if (withOutline) addOutline(mesh, outlines[withOutline])
      parent.add(mesh)
      return mesh
    }
    const red = hexToLinearRgb(0xff5a4f)
    const dark = hexToLinearRgb(0x2b2f3a)
    const jersey = hexToLinearRgb(0x2f6fe0)
    const vertex = materials.get('vertex')
    this.object.name = 'rider'
    this.object.rotation.order = 'YXZ'

    // wheels: a tyre ring plus spokes, so the spin shows
    const tyre = new TorusGeometry(WHEEL_RADIUS_M - 0.02, 0.03, 6, 20)
    tyre.rotateY(Math.PI / 2) // ring in the y-z plane, axle along x
    const makeWheel = (name: string, axle: Vec2) => {
      const g = new Group()
      g.name = name
      g.position.set(...loc(axle))
      const r = WHEEL_RADIUS_M - 0.03
      make(g, name === 'wheelFront' ? tyre : tyre.clone(), materials.get('bike'), 'thin')
      const spokes = mergeMeshes([
        tubeMesh([0, -r, 0], [0, r, 0], 0.012, 4, red),
        tubeMesh([0, 0, -r], [0, 0, r], 0.012, 4, red),
      ])
      make(g, toGeometry(spokes), vertex, false)
      this.object.add(g)
      return g
    }
    this.wheelFront = makeWheel('wheelFront', FRONT_AXLE)
    this.wheelRear = makeWheel('wheelRear', REAR_AXLE)

    // frame
    const tube = (a: Vec2, b: Vec2, lateral = 0) => tubeMesh(loc(a, lateral), loc(b, lateral), 0.018, 5, red)
    const frame = mergeMeshes([
      tube(BB, SEAT), tube(SEAT, HEAD_TUBE_TOP), tube(BB, HEAD_TUBE_BOTTOM), tube(HEAD_TUBE_TOP, HEAD_TUBE_BOTTOM),
      tube(HEAD_TUBE_BOTTOM, FRONT_AXLE, 0.04), tube(HEAD_TUBE_BOTTOM, FRONT_AXLE, -0.04),
      tube(BB, REAR_AXLE, 0.04), tube(BB, REAR_AXLE, -0.04),
      tube(SEAT, REAR_AXLE, 0.04), tube(SEAT, REAR_AXLE, -0.04),
      tube(HEAD_TUBE_TOP, BARS),
      tubeMesh(loc(BARS, -0.2), loc(BARS, 0.2), 0.018, 5, dark),
    ])
    const frameMesh = make(this.object, toGeometry(frame), vertex, 'thin')
    frameMesh.name = 'frame'

    // crank arms and pedals, spun about the bottom bracket
    this.crankGroup = new Group()
    this.crankGroup.name = 'crank'
    this.crankGroup.position.set(...loc(BB))
    const crank = mergeMeshes([
      tubeMesh([0.09, 0, 0], [0.09, CRANK_LENGTH_M, 0], 0.014, 4, dark),
      tubeMesh([-0.09, 0, 0], [-0.09, -CRANK_LENGTH_M, 0], 0.014, 4, dark),
      tubeMesh([0.09, CRANK_LENGTH_M, 0], [0.17, CRANK_LENGTH_M, 0], 0.02, 4, dark),
      tubeMesh([-0.09, -CRANK_LENGTH_M, 0], [-0.17, -CRANK_LENGTH_M, 0], 0.02, 4, dark),
    ])
    make(this.crankGroup, toGeometry(crank), vertex, false)
    this.object.add(this.crankGroup)

    // rider: torso and arms are rigid, so they are one mesh
    const riderGroup = new Group()
    riderGroup.name = 'rider'
    const upper = mergeMeshes([
      tubeMesh(loc(HIP), loc(SHOULDER), 0.13, 8, jersey),
      ...[0.18, -0.18].map((l) => tubeMesh(loc(SHOULDER, l), loc(BARS, l * 1.1), 0.04, 5, jersey)),
    ])
    make(riderGroup, toGeometry(upper), vertex)
    const headAt = loc({ x: SHOULDER.x + 0.1, y: SHOULDER.y + 0.14 })
    const head = make(riderGroup, new SphereGeometry(0.11, 8, 6), materials.get('skin'))
    head.position.set(...headAt)
    const helmetGeometry = new SphereGeometry(1, 8, 6)
    helmetGeometry.scale(0.13, 0.09, 0.15) // baked, not a mesh scale: the outline must stay even
    const helmet = make(riderGroup, helmetGeometry, materials.get('helmet'))
    helmet.position.set(headAt[0], headAt[1] + 0.07, headAt[2] + 0.01)

    // legs: capsules between hip, knee and foot
    const capsule = (radius: number, length: number) => {
      const g = new CapsuleGeometry(radius, length - 2 * radius, 3, 8)
      g.rotateX(Math.PI / 2) // along z, like the limbs are placed
      return g
    }
    const makeLeg = (hip: Vector3, knee: Vector3, foot: Vector3, lateralM: number, phase: number): Leg => ({
      hip, knee, foot, lateralM, phase,
      thigh: make(riderGroup, capsule(0.06, THIGH_M), materials.get('bike')),
      shin: make(riderGroup, capsule(0.045, SHIN_M), materials.get('skin'), 'thin'),
    })
    this.legs = [
      makeLeg(this.joints.hipR, this.joints.kneeR, this.joints.footR, LEG_OFFSET_M, 0),
      makeLeg(this.joints.hipL, this.joints.kneeL, this.joints.footL, -LEG_OFFSET_M, Math.PI),
    ]
    this.object.add(riderGroup)
    this.layoutLegs(0)
  }

  update(pose: RiderPoseInput): void {
    const wheel = finite(pose.wheelRad)
    const crank = finite(pose.crankRad)
    this.wheelFront.rotation.x = -wheel
    this.wheelRear.rotation.x = -wheel
    this.crankGroup.rotation.x = -crank

    const root = this.object
    root.position.set(finite(pose.x), finite(pose.y), finite(pose.z))
    root.rotation.y = -finite(pose.headingRad)
    root.rotation.x = finite(pose.pitchRad)
    root.rotation.z = -finite(pose.leanRad)

    this.layoutLegs(crank)
  }

  /** Feet on the pedals, knees from two-bone IK; the capsules follow the joints. */
  private layoutLegs(crank: number): void {
    for (const leg of this.legs) {
      const pedal = pedalPositionInto(crank + leg.phase, BB, scratchPedal)
      setLocal(leg.hip, HIP)
      setLocal(leg.foot, pedal)
      setLocal(leg.knee, solveKneeInto(HIP, pedal, THIGH_M, SHIN_M, scratchKnee))
      scratchA.copy(leg.hip).x += leg.lateralM
      scratchB.copy(leg.knee).x += leg.lateralM
      placeLimb(leg.thigh, scratchA, scratchB)
      scratchA.copy(leg.foot).x += leg.lateralM
      placeLimb(leg.shin, scratchB, scratchA)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    for (const g of this.geometries) g.dispose()
  }
}
