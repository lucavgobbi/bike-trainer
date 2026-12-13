import {
  BoxGeometry, BufferGeometry, Group, IcosahedronGeometry, Material, Mesh, MeshLambertMaterial, TorusGeometry, Vector3,
} from 'three'
import {
  advanceCrank, advanceWheel, CRANK_LENGTH_M, leanRad, pedalPositionInto, pitchRad, solveKneeInto, WHEEL_RADIUS_M, type Vec2,
} from './avatarMath'
import { damp } from './motion'

export const THIGH_M = 0.44
export const SHIN_M = 0.44
/** Bottom bracket and hip in the sagittal plane (x forward, y up). */
export const BB: Vec2 = { x: 0, y: 0.3 }
export const HIP: Vec2 = { x: -0.15, y: 0.95 }
export const PITCH_TAU_S = 0.2
export const LEAN_TAU_S = 0.25

const FRONT_AXLE: Vec2 = { x: 0.52, y: WHEEL_RADIUS_M }
const REAR_AXLE: Vec2 = { x: -0.48, y: WHEEL_RADIUS_M }
const SEAT: Vec2 = { x: -0.2, y: 0.9 }
const HEAD_TUBE_TOP: Vec2 = { x: 0.38, y: 0.9 }
const HEAD_TUBE_BOTTOM: Vec2 = { x: 0.41, y: 0.78 }
const BARS: Vec2 = { x: 0.43, y: 1.0 }
const SHOULDER: Vec2 = { x: 0.25, y: 1.3 }
const LEG_OFFSET_M = 0.1

export interface AvatarInput {
  pose: { x: number; y: number; z: number; headingRad: number }
  gradePct: number
  curvaturePerM: number
  speedMs: number
  /** null = coasting */
  cadenceRpm: number | null
  dtS: number
}

const finite = (v: number) => (Number.isFinite(v) ? v : 0)
/** Sagittal plane (x forward, y up) → local space: the bike faces −z, axles along x. */
const toLocal = (p: Vec2, lateral = 0) => new Vector3(lateral, p.y, -p.x)
const setLocal = (out: Vector3, p: Vec2, lateral = 0) => out.set(lateral, p.y, -p.x)

// Scratch objects: update() runs every frame and must not allocate.
const Z_AXIS = new Vector3(0, 0, 1)
const scratchDir = new Vector3()
const scratchH = new Vector3()
const scratchK = new Vector3()
const scratchF = new Vector3()
const scratchPedal: Vec2 = { x: 0, y: 0 }
const scratchKnee: Vec2 = { x: 0, y: 0 }

/** A unit box stretched between two points, with a thickness of tx × ty. */
function placeLimb(mesh: Mesh, a: Vector3, b: Vector3, tx: number, ty: number): void {
  const dir = scratchDir.subVectors(b, a)
  const length = Math.max(dir.length(), 1e-6)
  mesh.position.addVectors(a, b).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(Z_AXIS, dir.divideScalar(length))
  mesh.scale.set(tx, ty, length)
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

export class Avatar {
  readonly object = new Group()
  readonly joints = {
    hipR: new Vector3(), kneeR: new Vector3(), footR: new Vector3(),
    hipL: new Vector3(), kneeL: new Vector3(), footL: new Vector3(),
  }

  private crank = 0
  private wheel = 0
  private lean = 0
  private disposed = false

  private readonly geometries: BufferGeometry[]
  private readonly materials: Material[]
  private readonly box = new BoxGeometry(1, 1, 1)
  private readonly wheelFront: Group
  private readonly wheelRear: Group
  private readonly crankGroup: Group
  private readonly thighR: Mesh
  private readonly shinR: Mesh
  private readonly thighL: Mesh
  private readonly shinL: Mesh
  private readonly legs: Leg[]

  constructor() {
    const ring = new TorusGeometry(WHEEL_RADIUS_M - 0.02, 0.025, 4, 16)
    ring.rotateY(Math.PI / 2) // ring in the y-z plane, axle along x
    const ball = new IcosahedronGeometry(1, 0)
    this.geometries = [this.box, ring, ball]
    const frameMat = new MeshLambertMaterial({ color: 0xc0392b })
    const tyreMat = new MeshLambertMaterial({ color: 0x222222 })
    const jerseyMat = new MeshLambertMaterial({ color: 0x2f6fbf })
    const skinMat = new MeshLambertMaterial({ color: 0xe0b08c })
    const helmetMat = new MeshLambertMaterial({ color: 0xf2f2f2 })
    this.materials = [frameMat, tyreMat, jerseyMat, skinMat, helmetMat]

    const add = (parent: Group, geometry: BufferGeometry, material: Material, scale: [number, number, number], at: Vector3) => {
      const mesh = new Mesh(geometry, material)
      mesh.scale.set(...scale)
      mesh.position.copy(at)
      parent.add(mesh)
      return mesh
    }
    const addLimb = (parent: Group, material: Material, a: Vector3, b: Vector3, tx: number, ty: number) => {
      const mesh = add(parent, this.box, material, [1, 1, 1], new Vector3())
      placeLimb(mesh, a, b, tx, ty)
      return mesh
    }

    // wheels: tyre ring plus a spoke bar so the spin can be seen
    const makeWheel = (name: string, axle: Vec2) => {
      const g = new Group()
      g.name = name
      g.position.copy(toLocal(axle))
      add(g, ring, tyreMat, [1, 1, 1], new Vector3())
      add(g, this.box, frameMat, [0.02, 2 * (WHEEL_RADIUS_M - 0.03), 0.02], new Vector3())
      this.object.add(g)
      return g
    }
    this.wheelFront = makeWheel('wheelFront', FRONT_AXLE)
    this.wheelRear = makeWheel('wheelRear', REAR_AXLE)

    // frame tubes
    const frame = new Group()
    frame.name = 'frame'
    const tube = (a: Vec2, b: Vec2, lateral = 0) => addLimb(frame, frameMat, toLocal(a, lateral), toLocal(b, lateral), 0.03, 0.03)
    tube(BB, SEAT)
    tube(SEAT, HEAD_TUBE_TOP)
    tube(BB, HEAD_TUBE_BOTTOM)
    tube(HEAD_TUBE_TOP, HEAD_TUBE_BOTTOM)
    tube(HEAD_TUBE_BOTTOM, FRONT_AXLE, 0.04)
    tube(HEAD_TUBE_BOTTOM, FRONT_AXLE, -0.04)
    tube(BB, REAR_AXLE, 0.04)
    tube(BB, REAR_AXLE, -0.04)
    tube(SEAT, REAR_AXLE, 0.04)
    tube(SEAT, REAR_AXLE, -0.04)
    tube(HEAD_TUBE_TOP, BARS)
    addLimb(frame, frameMat, toLocal(BARS, -0.2), toLocal(BARS, 0.2), 0.03, 0.03)
    this.object.add(frame)

    // crank: arms and pedals, spun about the bottom bracket
    this.crankGroup = new Group()
    this.crankGroup.name = 'crank'
    this.crankGroup.position.copy(toLocal(BB))
    add(this.crankGroup, this.box, frameMat, [0.025, CRANK_LENGTH_M, 0.025], new Vector3(0.09, CRANK_LENGTH_M / 2, 0))
    add(this.crankGroup, this.box, frameMat, [0.025, CRANK_LENGTH_M, 0.025], new Vector3(-0.09, -CRANK_LENGTH_M / 2, 0))
    add(this.crankGroup, this.box, tyreMat, [0.1, 0.02, 0.07], new Vector3(0.12, CRANK_LENGTH_M, 0))
    add(this.crankGroup, this.box, tyreMat, [0.1, 0.02, 0.07], new Vector3(-0.12, -CRANK_LENGTH_M, 0))
    this.object.add(this.crankGroup)

    // rider
    const rider = new Group()
    rider.name = 'rider'
    this.thighR = add(rider, this.box, jerseyMat, [1, 1, 1], new Vector3())
    this.shinR = add(rider, this.box, skinMat, [1, 1, 1], new Vector3())
    this.thighL = add(rider, this.box, jerseyMat, [1, 1, 1], new Vector3())
    this.shinL = add(rider, this.box, skinMat, [1, 1, 1], new Vector3())
    addLimb(rider, jerseyMat, toLocal(HIP), toLocal(SHOULDER), 0.3, 0.2)
    for (const lateral of [0.18, -0.18]) {
      addLimb(rider, skinMat, toLocal(SHOULDER, lateral), toLocal(BARS, lateral * 1.1), 0.07, 0.07)
    }
    const headAt = toLocal({ x: SHOULDER.x + 0.1, y: SHOULDER.y + 0.14 })
    add(rider, ball, skinMat, [0.11, 0.11, 0.11], headAt)
    add(rider, ball, helmetMat, [0.13, 0.09, 0.15], headAt.clone().add(new Vector3(0, 0.07, 0.01)))
    this.object.add(rider)

    this.legs = [
      { hip: this.joints.hipR, knee: this.joints.kneeR, foot: this.joints.footR, thigh: this.thighR, shin: this.shinR, lateralM: LEG_OFFSET_M, phase: 0 },
      { hip: this.joints.hipL, knee: this.joints.kneeL, foot: this.joints.footL, thigh: this.thighL, shin: this.shinL, lateralM: -LEG_OFFSET_M, phase: Math.PI },
    ]
    this.object.rotation.order = 'YXZ'
    this.layoutLegs(0)
  }

  get crankAngle(): number {
    return this.crank
  }

  get wheelAngle(): number {
    return this.wheel
  }

  update(input: AvatarInput): void {
    const dt = Number.isFinite(input.dtS) ? Math.max(input.dtS, 0) : 0
    const { pose } = input
    this.crank = advanceCrank(this.crank, input.cadenceRpm, dt)
    this.wheel = advanceWheel(this.wheel, input.speedMs, dt)
    this.wheelFront.rotation.x = -this.wheel
    this.wheelRear.rotation.x = -this.wheel
    this.crankGroup.rotation.x = -this.crank

    const root = this.object
    root.position.set(finite(pose.x), finite(pose.y), finite(pose.z))
    root.rotation.y = -finite(pose.headingRad)
    root.rotation.x = damp(root.rotation.x, pitchRad(finite(input.gradePct)), dt, PITCH_TAU_S)
    this.lean = damp(this.lean, leanRad(finite(input.speedMs), finite(input.curvaturePerM)), dt, LEAN_TAU_S)
    root.rotation.z = -this.lean

    this.layoutLegs(this.crank)
  }

  /** Feet on the pedals, knees from two-bone IK; limb boxes follow the joints. */
  private layoutLegs(crank: number): void {
    for (const leg of this.legs) {
      const pedal = pedalPositionInto(crank + leg.phase, BB, scratchPedal)
      setLocal(leg.hip, HIP)
      setLocal(leg.foot, pedal)
      setLocal(leg.knee, solveKneeInto(HIP, pedal, THIGH_M, SHIN_M, scratchKnee))
      scratchH.copy(leg.hip).x += leg.lateralM
      scratchK.copy(leg.knee).x += leg.lateralM
      scratchF.copy(leg.foot).x += leg.lateralM
      placeLimb(leg.thigh, scratchH, scratchK, 0.11, 0.11)
      placeLimb(leg.shin, scratchK, scratchF, 0.08, 0.08)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
  }
}
