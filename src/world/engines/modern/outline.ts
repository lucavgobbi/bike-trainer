import { BufferAttribute, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, BackSide, Color, type Material } from 'three'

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
 * Per-vertex push vectors for the hull. Vertices at the same place (a box's corners, a sphere's seam) share one
 * averaged normal, scaled (mitre) so every face still moves out by the full thickness; otherwise hard edges split open.
 */
export function outlineNormals(positions: ArrayLike<number>, normals: ArrayLike<number>): Float32Array {
  const count = positions.length / 3
  const sums = new Map<string, [number, number, number]>()
  const keys: string[] = new Array(count)
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(positions[i * 3] * QUANT)},${Math.round(positions[i * 3 + 1] * QUANT)},${Math.round(positions[i * 3 + 2] * QUANT)}`
    keys[i] = key
    const s = sums.get(key) ?? [0, 0, 0]
    s[0] += normals[i * 3]
    s[1] += normals[i * 3 + 1]
    s[2] += normals[i * 3 + 2]
    sums.set(key, s)
  }
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const s = sums.get(keys[i])!
    const len = Math.hypot(s[0], s[1], s[2])
    if (len < 1e-6) {
      out.set([normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]], i * 3)
      continue
    }
    const ax = s[0] / len
    const ay = s[1] / len
    const az = s[2] / len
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
      new BufferAttribute(outlineNormals(geometry.getAttribute('position').array, geometry.getAttribute('normal').array), 3),
    )
  }
  const outline = new Mesh(geometry, material)
  outline.name = 'outline'
  outline.castShadow = false
  outline.receiveShadow = false
  mesh.add(outline)
  return outline
}
