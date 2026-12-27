# Ground Yields to Other Roads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ground strips and scenery stop where another part of the route is nearer, so nothing from another stretch is drawn over the road the rider is on.

**Architecture:** Once per route, every road node gets a free reach on each side: how far its lateral ray runs before another node of the route is nearer (Voronoi bisector), capped at 400 m. `roadAt` interpolates it. `clampLateral` takes the node and applies both the existing inside-of-bend limit and the reach. That single change trims every ground strip and every scenery check that already asks "would this offset be clamped?". Building and farm footprints switch from their curvature test to the reach.

**Tech Stack:** TypeScript, Vitest, three.js (untouched here). Run tests with `npx vitest run <path>`.

**Spec:** `docs/superpowers/specs/2026-12-27-ground-yields-to-other-roads-design.md`

> **Superseded in execution (2026-12-27):** review fix round 1 replaced the node-bisector rule with "reach = half the distance to the first other road segment the lateral ray crosses" and raised the cap to `MAX_REACH_M = 500` (countryside ground goes to 450 m). The parity fixture was regenerated, owner-approved. The spec is current; where this plan says 400 m or bisector, the spec wins. See `.oh-my-captain/plans/v10/working_folder/fix-round1.md`.

## Global Constraints

- No TDD on this project: each task is implement → write tests → run, they pass → commit. No failing-test-first steps.
- Work on `main`; commit per task; do not push (the owner pushes).
- Cap reach at `MAX_REACH_M = 400` (today's furthest strip). A route that never comes near itself must render exactly as today.
- The road strip (`kind: 'road'`, ±`ROAD_HALF_WIDTH_M` = 3.5 m), centre dashes and crosswalks are never trimmed by reach (they keep the curvature fold guard).
- Results depend on the whole route only, never on which chunks are live (engines' determinism rule).
- No per-frame allocation: reach is computed once in `buildRoadPath`; `roadAt(path, d, out)` stays allocation-free.
- Budget: reach for a 100 km route (~10,000 nodes) under 200 ms on a laptop.
- `src/world/parity.test.ts` must pass with the fixture unchanged. Its fixture must never be regenerated. If it fails, stop and report.
- Engines must not import app stores (existing rule, enforced by a test).

## Review Focus

1. **Plain routes unchanged:** a straight road or a single gentle bend far from the rest of the route gets 400 m reach on the outside, so its strips are bit-identical to today's (Task 1 test, plus the parity test in Task 4).
2. **GPS wiggle on a straight should not eat the grass:** small lateral noise along a straight must keep a wide reach (Task 1 test).
3. **A loop that ends where it started:** the first and last chunks sit side by side; ground from either must not cover the other's road (Task 2 test).
4. **Hairpin / U-turn:** the outside of the turn keeps its ground; the inside and the facing sides of the two legs meet midway (Tasks 1 and 2 tests).
5. **Long routes load without a stall:** a 100 km synthetic route computes reach under a loose CI bound (Task 1 test).

---

### Task 1: Free reach on every road node

**Files:**
- Create: `src/world/reach.ts`
- Modify: `src/world/roadPath.ts` (`RoadNode` fields, `buildRoadPath` calls `computeReach`, `roadAt` interpolates and its default `out` literal gets the fields)
- Modify: `src/world/worldCore.ts:66` (the `node` scratch literal gets the two fields, initialised to `MAX_REACH_M`)
- Test: `src/world/reach.test.ts`

**Interfaces:**
- Produces: `RoadNode.reachRightM: number`, `RoadNode.reachLeftM: number` (metres, both ≥ 0, ≤ `MAX_REACH_M`; right = +lateral, the direction `(cos ψ, sin ψ)` used by `buildStrip`). `export const MAX_REACH_M = 400` in `reach.ts`. `export function computeReach(nodes: RoadNode[]): void`, which writes both fields on every node. `roadAt` interpolates both fields linearly, like `curvature`.

- [ ] **Step 1: Implement `computeReach(nodes: RoadNode[]): void` in `src/world/reach.ts`**

  For node A with right vector `u = (cos ψ, sin ψ)` and any other node Q, let `dx, dz = Q − A`, `d2 = dx² + dz²`, `s = u·(Q−A)`. On the ray `A + u·L` the point equidistant from A and Q is at `L = d2 / (2s)`. So:
  - if `s > 1e-9`: `reachRightM = min(reachRightM, d2 / (2s))`
  - if `s < −1e-9`: `reachLeftM = min(reachLeftM, d2 / (−2s))`
  - start both at `MAX_REACH_M`. No along-route exclusion window: neighbours on a straight have `s ≈ 0`, and on a circle every neighbour gives exactly the radius, which the existing `0.8/|κ|` fold guard already undercuts.

  Speed: bucket nodes in a uniform grid (cell 50 m, numeric keys, no string keys). Since `d2/(2|s|) ≥ |Q−A|/2`, a node farther than `2 × max(reachRightM, reachLeftM)` can't lower either reach. Visit grid rings outward from A's cell and stop once the ring's nearest distance exceeds that bound. A prototype with string keys and no early exit took 101 ms for 1,737 nodes, so both optimisations matter.

- [ ] **Step 2: Wire it in.** Add the two fields to `RoadNode`. In `buildRoadPath`, after the nodes are final (after the heading/curvature end fixes), call `computeReach(nodes)`. Interpolate both in `roadAt`. Add them to `roadAt`'s default `out` and to `worldCore.ts`'s `node` literal. Run `npx tsc -b` and fix any test helper that builds `RoadNode` literals by hand.

- [ ] **Step 3: Write tests in `src/world/reach.test.ts`** (build paths with `buildRoadPath` from synthetic `RoadSource`s, like `roadPath.test.ts`'s `src()` helper):
  - `straight road reaches 400 m both sides`: a 1 km straight, every node `reachRightM === 400 && reachLeftM === 400`.
  - `noisy straight keeps wide reach`: a 1 km straight with lateral offsets alternating `+0.5, −0.5` m per point; `min` over nodes of both reaches `≥ 20`, median `≥ 100`. If this fails, report the measured values; don't loosen the numbers silently.
  - `out-and-back legs 40 m apart meet midway`: go 500 m north at x=0, a 40 m-diameter semicircle, 500 m south at x=40. For nodes on the straight parts, more than 60 m from the turn: the facing side's reach is within `20 ± 1` m, and the other side's is `400`.
  - `L-turn trims the inside before the corner`: 300 m east, then a 90° left (corner radius ~15 m), 300 m north. A node 50 m before the corner has inside reach `< 60` and outside reach `400`.
  - `reach is independent of build order`: call `computeReach` twice on copies and expect identical arrays (guards accidental state).
  - `100 km route computes fast`: a 100 km zig-zag (10,000 nodes, 1 km legs 200 m apart) completes `computeReach` in `< 1000` ms (loose CI bound; log the time).
  - `roadAt interpolates reach`: midway between two nodes with reaches 10 and 20, `roadAt` gives 15.

- [ ] **Step 4: Run** `npx vitest run src/world` and expect all to pass, including `parity.test.ts` (nothing reads reach yet).

- [ ] **Step 5: Commit** `feat: free reach per side on every road node (where another part of the route is nearer)`

### Task 2: Strips and scenery checks respect the reach

**Files:**
- Modify: `src/world/meshArrays.ts` (`clampLateral`, `buildStrip`)
- Modify: every `clampLateral` caller: `engines/retro90s/chunkMeshes.ts:60`, `engines/modern/themes/waterfront/{scenery.ts:104,146, extras.ts:77,148, streetscape.ts:26,85}`, `engines/modern/themes/countryside/{scenery.ts:35, roadside.ts:31,99, pastures.ts:30,207, fields.ts:148,182,201, farm.ts:114,118}`
- Modify: `engines/modern/themes/countryside/turbines.ts` (tower position must be within reach)
- Test: `src/world/meshArrays.test.ts`, `src/world/groundCoverage.test.ts` (new), existing `streetscape.test.ts` / `scenery.test.ts` call sites

**Interfaces:**
- Consumes: `RoadNode.reachRightM`, `RoadNode.reachLeftM` (Task 1).
- Produces: `type LateralLimits = Pick<RoadNode, 'curvature' | 'reachRightM' | 'reachLeftM'>`;
  `clampLateral(lateralM: number, at: LateralLimits, opts?: { reach?: boolean }): number`. This is today's curvature clamp, then, when `opts.reach !== false`, clamped to `[−reachLeftM, reachRightM]`.
  `buildStrip(path, from, to, o: { innerM; outerM; dyM; uvs?; reach?: boolean })`, where `reach` defaults to `true`.

- [ ] **Step 1: Change `clampLateral` and `buildStrip`** to the signatures above. `buildStrip` passes the `roadAt` node and `o.reach`.

- [ ] **Step 2: Update callers.**
  - Road strips (`s.kind === 'road'`) and the waterfront crosswalk (`streetscape.ts:85`) pass `reach: false`.
  - Every other strip uses the default.
  - Each "is it clamped?" check (`clampLateral(lat, node.curvature) !== lat`, `clampedAt`, `isClamped`, the roadside `clamped` closures, the quay wall at `waterfront/scenery.ts:104`, the kerb `point` at `extras.ts:77`) now passes the node instead of `node.curvature`.
  - In `turbines.ts`, skip a candidate when `clampLateral(lateralM, node) !== lateralM`. Draw all of that candidate's `rand()` values before the check, as the existing `continue`s already do, so the order of draws is unchanged.
  - Update the existing `clampLateral(x, curvature)` test calls to pass `{ curvature, reachRightM: 400, reachLeftM: 400 }`.

- [ ] **Step 3: Write tests.**
  - `meshArrays.test.ts`, `clampLateral applies reach`: `clampLateral(50, { curvature: 0, reachRightM: 20, reachLeftM: 400 })` is `20`. `clampLateral(-50, { curvature: 0, reachRightM: 400, reachLeftM: 30 })` is `-30`. With `{ reach: false }` the first returns `50`. With reach 400 both sides, results match today's values (reuse the existing curvature cases).
  - `meshArrays.test.ts`, `road strip ignores reach`: on the out-and-back path from Task 1, `buildStrip(... innerM: -3.5, outerM: 3.5, dyM: 0, reach: false)` gives the same positions as a path whose reach fields are forced to 400.
  - New `src/world/groundCoverage.test.ts`. Helper `groundAboveRoad(path, strips)`: for every 5 m along the route, take the rider point `roadAt(path, d)`. Over all chunks in `wantedChunks(d)` (`chunks.ts`), build ground strips `buildStrip(path, from, to, { innerM: 3.5, outerM: 400, dyM: -0.05 })` and the mirror `(-400, -3.5)`. Find, by barycentric test in x/z, any triangle containing the point whose interpolated y is above `roadAt(...).y`. Return the count. Cases, each expecting `0`:
    - the Task 1 out-and-back with the return leg 1.5 m higher;
    - the L-turn, descending 2 m over the 300 m after the corner;
    - a 600 m square loop (short enough that start and end chunks are live together) whose end runs 6 m beside its start (Review Focus 3).

    As a control, on the same out-and-back with reach forced to 400 (overwrite the node fields), the count is `> 0`. That proves the test can see the bug.

- [ ] **Step 4: Run** `npx vitest run` (the whole suite) and expect it to pass, `parity.test.ts` included with the fixture unchanged. Then run `npm run lint` and `npx tsc -b`, both clean.

- [ ] **Step 5: Commit** `fix: ground strips and scenery stop where another part of the route is nearer`

### Task 3: Building and farm footprints use the reach

**Files:**
- Modify: `src/world/themes/waterfrontLayout.ts` (`placeBuildings`, the `onInside` test)
- Modify: `src/world/engines/modern/themes/countryside/farm.ts` (`pickFarms`, the `inside` test)
- Test: `src/world/themes/waterfrontLayout.test.ts` (create if absent), `src/world/engines/modern/themes/countryside/countryside.test.ts`

**Interfaces:**
- Consumes: `clampLateral(lateralM, at, opts?)` (Task 2), `roadAt`.

- [ ] **Step 1: Replace the curvature footprint tests.**
  - Building: skip it when, at `d`, `d + lengthM/2` or `d + lengthM`, `clampLateral(side × (setbackM + depthM), roadAt(path, at)) !== side × (setbackM + depthM)`. This subsumes the old `|κ|·(setback+depth) > 0.8` inside-of-bend test.
  - Farm: the same test at `d − 24`, `d` and `d + 24` with lateral `cand.side × (cand.setback + YARD_ACROSS_M / 2)`, replacing the `kappa`/`inside` lines.
  - Keep every `rng()` draw in place so the order of draws is unchanged.

- [ ] **Step 2: Write tests.**
  - On the Task 1 out-and-back (legs 40 m apart), no building from `placeBuildings` on the facing side, for any chunk, has `setbackM + depthM > 20`. On a straight, the count of buildings equals what the old rule would give: compare against a path with reach forced to 400.
  - On the same path, `pickFarms` (or the theme's exported farm list, whichever the countryside tests already use) returns no farm on the facing side.

- [ ] **Step 3: Run** `npx vitest run` and expect it to pass (parity fixture unchanged). Then `npm run lint` and `npx tsc -b`, both clean.

- [ ] **Step 4: Commit** `fix: buildings and farms are not placed across another part of the route`

### Task 4: Verify on a real route

- [ ] **Step 1:** Run `npm run build`; it should succeed.
- [ ] **Step 2:** Run the coverage check from Task 2's helper against the owner's `~/Downloads/Afternoon_Ride-2.gpx`, as a throwaway scratch script outside the repo, never committed (personal data). Before the change it was 159 of 3,472 samples; it must now be 0.
- [ ] **Step 3:** Ask the owner to ride that GPX locally (`npm run dev`, simulated trainer) past 0.4–0.9 km and 3.6 km in both graphics engines and both modern themes. Report what they see; don't claim it fixed until they confirm.
