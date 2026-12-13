import { BufferAttribute, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, BackSide, Color, type Material } from 'three'

/** The ink colour of every outline in the Modern engine, the rider's and every theme's. */
export const OUTLINE_COLOR = 0x1c2230

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float thickness;
attribute vec3 outlineNormal;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position + outlineNormal * thickness, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

const fragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 outlineColor;
void main() {
  gl_FragColor = vec4(outlineColor, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

/** Inverted hull: back faces only, pushed out along the normal, one flat dark colour. */
export function createOutlineMaterial(color: number, thicknessM: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      { thickness: { value: thicknessM }, outlineColor: { value: new Color(color) } },
    ]),
    vertexShader,
    fragmentShader,
    side: BackSide,
    fog: true,
  })
}

const QUANT = 1000

/**
 * Per-vertex push vectors for the hull. Vertices at the same place share one averaged normal, scaled (mitre) so every
 * face still moves out by the full thickness; otherwise a box's hard edges split open. Vertices are only welded
 * within one source primitive (`primitives`), so a parapet standing on a roof never bends the roof's outline.
 */
export function outlineNormals(positions: ArrayLike<number>, normals: ArrayLike<number>, primitives?: ArrayLike<number>): Float32Array {
  const count = positions.length / 3
  const q = new Int32Array(count * 3)
  const group = new Int32Array(count)
  const next = new Int32Array(count)
  const head = new Map<number, number>() // numeric hash → latest vertex with it; collisions are checked exactly
  for (let i = 0; i < count; i++) {
    const x = Math.round(positions[i * 3] * QUANT)
    const y = Math.round(positions[i * 3 + 1] * QUANT)
    const z = Math.round(positions[i * 3 + 2] * QUANT)
    const id = primitives ? primitives[i] : 0
    q[i * 3] = x
    q[i * 3 + 1] = y
    q[i * 3 + 2] = z
    const hash = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(id + 1, 2654435761)) | 0
    group[i] = i
    let j = head.get(hash) ?? -1
    while (j !== -1) {
      const sameId = (primitives ? primitives[j] : 0) === id
      if (sameId && q[j * 3] === x && q[j * 3 + 1] === y && q[j * 3 + 2] === z) {
        group[i] = group[j]
        break
      }
      j = next[j]
    }
    next[i] = head.get(hash) ?? -1
    head.set(hash, i)
  }
  const sums = new Float64Array(count * 3)
  for (let i = 0; i < count; i++) {
    const g = group[i]
    sums[g * 3] += normals[i * 3]
    sums[g * 3 + 1] += normals[i * 3 + 1]
    sums[g * 3 + 2] += normals[i * 3 + 2]
  }
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const g = group[i] * 3
    const len = Math.hypot(sums[g], sums[g + 1], sums[g + 2])
    if (len < 1e-6) {
      out.set([normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]], i * 3)
      continue
    }
    const ax = sums[g] / len
    const ay = sums[g + 1] / len
    const az = sums[g + 2] / len
    const dot = ax * normals[i * 3] + ay * normals[i * 3 + 1] + az * normals[i * 3 + 2]
    const k = 1 / Math.max(dot, 0.4) // cap the mitre so sharp corners cannot spike
    out.set([ax * k, ay * k, az * k], i * 3)
  }
  return out
}

/** A child mesh that shares the parent's geometry (which owns disposal). */
export function addOutline(mesh: Mesh, material: Material): Mesh {
  const geometry = mesh.geometry
  if (!geometry.getAttribute('outlineNormal')) {
    geometry.setAttribute(
      'outlineNormal',
      new BufferAttribute(outlineNormals(
          geometry.getAttribute('position').array,
          geometry.getAttribute('normal').array,
          geometry.userData.primitives as Uint32Array | undefined,
        ), 3),
    )
  }
  const outline = new Mesh(geometry, material)
  outline.name = 'outline'
  outline.castShadow = false
  outline.receiveShadow = false
  mesh.add(outline)
  return outline
}
