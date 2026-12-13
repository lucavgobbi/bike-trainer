import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import { MODERN_COLORS } from './palette'

export const SKY_RADIUS_M = 600

const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const fragmentShader = /* glsl */ `
uniform vec3 horizon;
uniform vec3 zenith;
varying vec3 vDir;
void main() {
  float h = clamp(normalize(vDir).y, 0.0, 1.0);
  gl_FragColor = vec4(mix(horizon, zenith, smoothstep(0.0, 0.55, h)), 1.0);
  #include <colorspace_fragment>
}`

export interface Sky {
  mesh: Mesh
  /** Keeps the dome centred on the camera. Mutates only. */
  follow(x: number, y: number, z: number): void
  dispose(): void
}

export function createSky(): Sky {
  const geometry = new SphereGeometry(SKY_RADIUS_M, 24, 12)
  const material = new ShaderMaterial({
    uniforms: {
      horizon: { value: new Color(MODERN_COLORS.skyHorizon) },
      zenith: { value: new Color(MODERN_COLORS.skyZenith) },
    },
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
    fog: false,
  })
  const mesh = new Mesh(geometry, material)
  mesh.name = 'sky'
  mesh.renderOrder = -1
  mesh.frustumCulled = false
  return {
    mesh,
    follow: (x, y, z) => mesh.position.set(x, y, z),
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
