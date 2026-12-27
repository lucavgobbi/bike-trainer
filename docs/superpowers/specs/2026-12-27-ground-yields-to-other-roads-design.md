# Ground and scenery yield to other parts of the route

## Why

On routes with sharp turns or streets ridden twice, the rider sometimes appears to ride on grass beside the road.
The rider, camera and road all follow the same centre line, so the rider never actually leaves the road mesh. What
happens is that ground strips (grass, promenade, water, fields) reach up to 400 m out from the road and are trimmed
only on the inside of a bend, only by the curvature *at that cross-section*. Two cases put another stretch's ground
above the road the rider is on:

- **Doubling back** (out-and-back, U-turn): the other leg is drawn up to 600 m ahead. Its ground lies over this
  leg wherever the GPS line or elevation differs a little between the two passes.
- **Sharp turns**: the straight just before a turn has low curvature, so its inside ground goes out the full 400 m and
  sweeps across the street after the turn.

Measured on `Afternoon_Ride-2.gpx` (17.4 km, Toronto): ground above the rider's road on 4.6% of the ride, up to 0.7 m
above, in six spans (0.40–0.80 km before the U-turn at 0.88 km, 3.64 km after a 125° turn, 9.18 km, 16.6–16.96 km).
The rider noticed it in the first third. Another stretch's *road* above the rider's road: 0.2%, ≤ 0.1 m, at the
U-turn itself only.

## Goal

Wherever the route goes, the road under the rider is visible and nothing from another part of the route (ground,
water, fields, buildings, trees, poles, hedges, animals, boats) is drawn on it.

**Non-goals**
- Merging the two legs of an out-and-back into one road. Both legs' roads stay visible, offset as recorded (the
  rider's call, confirmed).
- Fixing road-on-road overlap at a U-turn's apex (0.2%, ≤ 0.1 m).
- Changing route smoothing, resampling or elevation processing.

**Anti-goals** (failures even if the bug is gone)
- Hills no longer hiding what is behind them (rules out "draw the road over everything").
- Holes in the ground showing sky on ordinary routes, or visible changes to routes without self-approach (a straight
  or gently curving route must render exactly as today).
- Chunks that differ depending on build order or which chunks are live (the engines' determinism rule).
- A noticeable stall when a long route loads.

## Approaches considered

- **A. Draw order / stencil: roads always win.** Roads mark their pixels, and ground never paints over them. Small,
  but hills stop occluding road behind them, and props (buildings, trees, fields) still stand on other roads.
  Rejected.
- **B. Ground and scenery stop where another part of the route is closer.** Chosen by the rider. Fixes the cause
  and keeps depth correct.
- C. Route-data fixes (fusing out-and-back legs, re-smoothing elevation). Only addresses the doubling-back case.
  Dropped.

## Design (B)

### Free reach per side

The world is divided Voronoi-style between stretches of the route: a ground point belongs to the stretch of road it
is nearest to. For each road node and each side (right +, left −), precompute `reachM`: how far out along that
node's lateral ray the points still belong to *this* node's stretch. A point P on the ray counts as this stretch's
while its nearest route position (over the whole route, measured on the smoothed centre line in x/z) is within a
small along-route window of the node, about the node's own neighbourhood. Past the first point that is nearer to
some other part of the route, the reach ends.

- Use the whole route, not the live chunk window, so results are deterministic and independent of build order.
- Combine it with today's inside-of-bend limit: the effective reach is `min(reach, 0.8/|κ|)` on the inside. Keep
  the existing fold-over guard.
- Cap at 400 m (today's furthest strip). A node with nothing nearby gets 400 m on both sides, so plain routes are
  unchanged.
- Store `reachRightM`/`reachLeftM` on `RoadNode` and interpolate them in `roadAt` like the other fields. Compute them in
  `buildRoadPath` (or a step right after it, called from the same place), once per route.
- Performance: use a uniform grid spatial hash over the route nodes. Budget: under 200 ms for a 100 km route
  (~10,000 nodes) on a laptop, and add a test that bounds it loosely.

### Strips

`buildStrip` clamps each section's `innerM`/`outerM` to `[-reachLeft, reachRight]` instead of only the curvature
clamp. A strip lying entirely beyond the reach collapses to zero width at that section, so no geometry is drawn
there. The road strip itself (`kind: 'road'`, ±3.5 m) and the centre-line dashes are never trimmed. Applies to both
engines (retro90s `chunkMeshes.ts`, modern waterfront and countryside scenery, countryside fields and farm yards).

Where two stretches run side by side, each one's ground stops at the shared boundary, so the ground between them is
covered once, with a step at the seam if the elevations differ. Where the boundary is closer than 3.5 m (legs of an
out-and-back a few metres apart), the ground on that side disappears and the other leg's road fills the gap.

### Scenery placement

Every "is this lateral offset still on our side of the bend?" check moves from curvature to reach. Today these are
`clampLateral(lat, node.curvature) !== lat`, `clampedAt` (waterfront `streetscape.ts`, used by `waterlife.ts`),
`isClamped` (countryside `pastures.ts`), and the inline checks in `extras.ts`, `roadside.ts`, `fields.ts` (hedges)
and `waterfront/scenery.ts` (quay wall). Change `clampLateral` to take the node (curvature and reach) rather than the
curvature, so all callers get the new rule from one place. Objects with a footprint (buildings in
`waterfrontLayout.placeBuildings`, farms in `countryside/farm.ts`) check that their far edge (`setback + depth`) is
within reach along their length, replacing today's `|κ|·(setback+depth) > 0.8` test.

Wind turbines (62 m+ out) and other far props go through the same check.

## Constraints

- Engines must not import app stores. The reach lives on the `RoadPath` they already receive, so no contract change
  beyond the new node fields.
- No per-frame allocation. Reach is computed once per route; `roadAt` with `out` stays allocation-free.
- The retro90s parity fixture (`src/world/__fixtures__/retro90s-parity.json`) must still match for its route. If
  that route self-approaches and the fixture changes, regenerate it deliberately and say so in the commit.

## Testing

Tests after implementation (no TDD on this project):
- Reach: a straight road has 400 m both sides. Two parallel legs 40 m apart (out-and-back) have reach ≈ 20 m on the
  facing sides. An L-turn's straight-before-turn has reach on the inside that stops near the street after the turn.
- Strips: on those shapes, no ground triangle covers any road centre-line point from another stretch.
- A regression test built from a small synthetic U-turn plus a sharp turn, plus a check (as in the analysis
  scripts) that over `Afternoon_Ride-2.gpx`-like geometry no ground lies above the rider's road. Keep the GPX itself
  out of the repo (personal data); use synthetic shapes.
- Scenery: a building or tree that would land on another stretch is skipped.

## Left to the builder

- The exact "belongs to this stretch" rule: the along-route window size, and the step size along the ray (or a
  binary search). Pick values that keep a hairpin's own inside from trimming wrongly and that pass the tests above.
- Whether reach lives inside `buildRoadPath` or a separate `withReach(path)` step.
- How strips interpolate reach between sections (sections are ≤ 10 m apart, so linear via `roadAt` is expected
  to be fine).
