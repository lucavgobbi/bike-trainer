import type { ChunkLayout } from '../../../../layout'
import { buildDashes, buildStrip, EMPTY_MESH, mergeMeshes } from '../../../../meshArrays'
import type { RoadPath } from '../../../../roadPath'
import type { SceneryLayer } from '../../theme'
import { chunkCount } from '../../../../chunks'
import { countrysideLayout } from './layout'
import { animalsMesh, fencesMesh } from './pastures'
import { farmMeshes, farmsIn } from './farm'
import { fieldMapFor, fieldsMesh, hedgesMesh } from './fields'
import { gapTreesMesh, roadsideMesh, treesMesh } from './roadside'
import { turbinesMesh } from './turbines'

const RECEIVE_ONLY = new Set(['road', 'ground', 'fields', 'markings'])

function layer(key: string, mesh: SceneryLayer['mesh'], extra: Partial<SceneryLayer> = {}): SceneryLayer {
  return {
    key, mesh, material: key, castShadow: !RECEIVE_ONLY.has(key), receiveShadow: true, vertexAttribute: 'aFacade', ...extra,
  }
}

/**
 * The chunk's meshes, at most eleven (twelve counting the farm outline): road, grass, fields, paint, hedges, props
 * (fences, poles, wires, signs, yard, tractor, bales), farm buildings (outlined), trees, animals and turbines.
 */
export function countrysideScenery(path: RoadPath, layout: ChunkLayout, seed: number): SceneryLayer[] {
  const { fromM, toM } = layout
  const map = fieldMapFor(path, seed)
  const farms = farmsIn(path, layout, map)
  const farm = farmMeshes(path, farms)
  // poles are strung across chunk boundaries: they need to know the neighbours' farms too
  const nearFarms = [layout.index - 1, layout.index, layout.index + 1]
    .filter((i) => i >= 0 && i < chunkCount(path.lengthM))
    .flatMap((i) => (i === layout.index ? farms : farmsIn(path, countrysideLayout(path, i), map)))
  const strips = (kind: string) =>
    mergeMeshes(layout.strips.filter((s) => s.kind === kind).map((s) => buildStrip(path, fromM, toM, { innerM: s.innerM, outerM: s.outerM, dyM: s.dyM, uvs: true, reach: s.kind !== 'road' })))
  const propParts = [fencesMesh(path, layout, map, farms), roadsideMesh(path, layout, seed, nearFarms), farm.props].filter((m) => m.indices.length > 0)
  const props = propParts.length ? mergeMeshes(propParts) : EMPTY_MESH
  const hedges = hedgesMesh(path, layout, map, farms)
  const animals = animalsMesh(path, layout, map, farms)
  const placed = treesMesh(path, layout, map, farms)
  const treeParts = [placed, gapTreesMesh(path, layout, map, nearFarms, [props, hedges, animals, placed, farm.buildings])].filter((m) => m.indices.length > 0)
  const turbines = turbinesMesh(path, layout, seed, map, farms)
  const layers: SceneryLayer[] = [
    layer('road', strips('road')),
    layer('ground', strips('ground')),
    layer('fields', fieldsMesh(path, layout, map)),
    layer('markings', layout.dashes ? buildDashes(path, fromM, toM, { uvs: true }) : EMPTY_MESH),
    layer('hedges', hedges, { material: 'props' }),
    layer('props', props),
    layer('farm', farm.buildings, { material: 'props', outline: 'outlineFarm' }),
    layer('trees', treeParts.length ? mergeMeshes(treeParts) : EMPTY_MESH, { material: 'props' }),
    layer('animals', animals, { vertexAttribute: 'aBob', depthMaterial: 'animalsDepth' }),
  ]
  if (turbines) {
    layers.push(
      layer('turbines', turbines.mesh, {
        castShadow: false,
        receiveShadow: false,
        frustumCulled: false, // the rotor turns in the shader, outside the bounds of the geometry as it was built
        extraAttributes: { aHub: { itemSize: 3, array: turbines.hub }, aSpin: { itemSize: 3, array: turbines.spin } },
      }),
    )
  }
  return layers
}
