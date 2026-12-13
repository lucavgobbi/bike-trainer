import { ATLAS_COLS, ATLAS_ROWS, TILE_DOOR, TILE_SHOP, WINDOW_CELL_M } from '../../textures'

const f = (n: number) => n.toFixed(4)

const vertexDecl = /* glsl */ `
attribute vec2 aFacade;
varying vec2 vFacade;
`

const fragmentDecl = /* glsl */ `
varying vec2 vFacade;
const vec2 CELL = vec2(${f(WINDOW_CELL_M.u)}, ${f(WINDOW_CELL_M.v)});
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }
/** One fake room behind a window: the ray from the eye meets a box (back wall, side walls, floor, ceiling). */
vec3 roomColor(vec3 rayDir, vec2 start, float h1, float h2, bool lit) {
  float depth = 2.6 + 1.4 * h2;
  vec3 d = rayDir;
  float tz = depth / d.z;
  float tx = d.x > 0.0 ? (CELL.x - start.x) / d.x : (d.x < 0.0 ? -start.x / d.x : 1e5);
  float ty = d.y > 0.0 ? (CELL.y - start.y) / d.y : (d.y < 0.0 ? -start.y / d.y : 1e5);
  float t = min(tz, min(tx, ty));
  vec3 hit = vec3(start, 0.0) + d * t;
  int variant = int(floor(h1 * 4.0));
  vec3 wallC = variant == 0 ? vec3(0.96, 0.86, 0.68) : variant == 1 ? vec3(0.62, 0.82, 0.93) : variant == 2 ? vec3(0.93, 0.64, 0.74) : vec3(0.66, 0.86, 0.66);
  vec3 col;
  if (t == tz) { // back wall, with one bit of furniture per variant
    col = wallC;
    vec2 q = hit.xy;
    if (variant == 0 && abs(q.x - 1.5) < 0.45 && abs(q.y - 2.0) < 0.35) col = abs(q.x - 1.5) < 0.38 && abs(q.y - 2.0) < 0.28 ? vec3(0.95, 0.9, 0.55) : vec3(0.35, 0.25, 0.2);
    if (variant == 1 && q.x > 0.4 && q.x < 2.6 && q.y > 0.5 && q.y < 2.5) col = mix(vec3(0.45, 0.3, 0.2), vec3(0.85, 0.35, 0.3), step(0.5, fract(q.x * 3.0 + floor(q.y * 3.0) * 0.37)));
    if (variant == 2 && q.y < 0.9 && q.x > 0.4 && q.x < 2.6) col = vec3(0.35, 0.3, 0.55);
    if (variant == 3 && abs(q.x - 1.5) < 0.7 && abs(q.y - 1.9) < 0.6) col = vec3(0.75, 0.92, 1.0);
  } else if (t == tx) { // side walls, a little darker
    col = wallC * 0.82;
  } else if (d.y > 0.0) { // ceiling
    col = vec3(0.95);
  } else { // floor: planks
    col = vec3(0.6, 0.42, 0.28) * (0.9 + 0.1 * step(0.5, fract(hit.x * 2.0)));
  }
  col *= 1.0 - 0.45 * clamp(t / 6.0, 0.0, 1.0);
  return lit ? col * vec3(1.0, 0.93, 0.78) : col * vec3(0.55, 0.62, 0.78) * 0.5;
}
vec3 curtainColor(float h1, vec2 cellUv) {
  vec3 c = h1 < 0.25 ? vec3(0.9, 0.55, 0.5) : h1 < 0.5 ? vec3(0.95, 0.9, 0.78) : h1 < 0.75 ? vec3(0.55, 0.65, 0.85) : vec3(0.6, 0.78, 0.6);
  return c * (0.82 + 0.18 * sin(cellUv.x * CELL.x * 15.0));
}
`

/** Replaces map_fragment: picks the atlas tile, then draws a room, a curtain or nothing in the transparent glass. */
const mapFragment = /* glsl */ `
vec2 fuv = vMapUv;
bool plain = fuv.y < 0.0;
vec2 cell = fuv / CELL;
vec2 cellId = floor(cell);
vec2 fc = plain ? vec2(0.04, 0.5) : fract(cell);
float hA = hash21(cellId + vFacade.y * 91.7);
float hB = hash21(cellId.yx + vFacade.y * 17.3 + 5.0);
float hC = hash21(cellId + vFacade.y * 53.1 + 11.0);
bool ground = cellId.y < 0.5;
float tile = vFacade.x * 2.0;
if (!plain) tile = ground ? (hA > 0.62 ? ${f(TILE_DOOR)} : ${f(TILE_SHOP)}) : tile + (hA < 0.2 ? 1.0 : 0.0);
vec2 atlas = vec2(${f(ATLAS_COLS)}, ${f(ATLAS_ROWS)});
float trow = floor(tile / atlas.x);
vec2 tuv = vec2(mod(tile, atlas.x) + mix(0.004, 0.996, fc.x), (atlas.y - 1.0 - trow) + mix(0.004, 0.996, fc.y)) / atlas;
// derivatives stay outside any branch: they need uniform control flow
vec3 P = -vViewPosition;
vec3 dpx = dFdx(P);
vec3 dpy = dFdy(P);
vec2 duvx = dFdx(fuv);
vec2 duvy = dFdy(fuv);
vec2 gx = plain ? vec2(0.0) : duvx / CELL / atlas * 0.992;
vec2 gy = plain ? vec2(0.0) : duvy / CELL / atlas * 0.992;
vec4 facade = textureGrad(map, tuv, gx, gy);
float glassMask = plain ? 0.0 : 1.0 - smoothstep(0.35, 0.7, facade.a);
diffuseColor.rgb *= facade.rgb * (1.0 - glassMask);
if (glassMask > 0.01) {
  vec3 N = normalize(cross(dpx, dpy));
  if (dot(N, P) > 0.0) N = -N;
  vec3 dp2perp = cross(dpy, N);
  vec3 dp1perp = cross(N, dpx);
  vec3 T = normalize(dp2perp * duvx.x + dp1perp * duvy.x);
  vec3 B = normalize(dp2perp * duvx.y + dp1perp * duvy.y);
  vec3 ray = vec3(dot(P, T), dot(P, B), max(-dot(P, N), 1e-3));
  bool lit = ground ? hB < 0.75 : hB < 0.4;
  bool curtained = ground ? hB > 0.92 : hB < 0.2;
  vec3 inside = curtained ? curtainColor(hC, fc) : roomColor(ray, fc * CELL, hC, hB * 7.0 - floor(hB * 7.0), lit && !curtained);
  if (curtained) inside *= 0.9;
  float band = fc.x * 0.9 + fc.y * 0.35;
  float sheen = smoothstep(0.30, 0.33, band) * (1.0 - smoothstep(0.42, 0.45, band));
  inside = mix(inside, vec3(0.8, 0.9, 1.0), 0.12 + 0.14 * sheen);
  totalEmissiveRadiance += srgb(inside) * glassMask;
}
`

/** Injects interior mapping into a MeshToonMaterial that has a facade atlas as its map and an aFacade attribute. */
export function patchFacadeShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${vertexDecl}`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacade = aFacade;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${fragmentDecl}`)
    .replace('#include <map_fragment>', mapFragment)
}
