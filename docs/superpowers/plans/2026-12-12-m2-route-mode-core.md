# Milestone 2: Route Mode Core — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Owner preference — no TDD.** Each task is: implement → write tests → run them, they pass → commit. Never write a failing test first, and never commit failing tests.

**Goal:** The user loads a GPX file (stored in the browser), picks it, and rides it: speed comes from a cycling power model, the trainer's SIM resistance follows the route grade at the rider's position (smoothed, clamped, rate-limited), and a 2D elevation profile shows the rider moving along the route.

**Architecture:** Pure, framework-free modules do the work: a GPX parser, a route builder (despike source geometry → resample → smooth → grade), a physics step function and a grade rate-limiter. A `RideEngine` integrates position and speed; a `RideSession` glues it to a timer, the M1 `useLiveStore` (power in, trainer out) and publishes snapshots to a small Zustand `useRideStore`. React reads that store. Routes and settings persist in IndexedDB through a thin hand-written wrapper.

**Tech Stack:** unchanged from M1 (Vite 8, React + TS strict, Zustand 5, Vitest 4 + jsdom + Testing Library). One new dev dependency: `fake-indexeddb` (tests only).

**Spec:** `docs/superpowers/specs/2026-12-12-bike-trainer-design.md` (sections: Route mode, Ride physics, Devices and protocols, Anti-goals, Constraints, Left to the builder, Milestones §2). Builds on `docs/superpowers/plans/2026-12-12-m1-devices-dashboard.md` and the M1 code in `src/`. `docs/hardware-notes.md`: the owner confirmed FTMS control works on the KICKR CORE 2, so there is **no** Wahoo-proprietary-control task.

**Scope:** GPX load/storage, smoothing/grade, ride physics, SIM control, 2D elevation profile. **Not in M2:** 3D world (M3); recording, auto-pause, ride persistence across reloads, FIT export (M4); workouts/ERG (M5).

## Global Constraints

- Static site only; GitHub Pages at `/bike-trainer/` (Vite `base: '/bike-trainer/'`). **No user data leaves the browser** (routes, settings, rides).
- All persistence is in the browser's **IndexedDB** (spec Constraints).
- Grades sent to the trainer are clamped to **−10% … +20%** (`clampGrade`, `src/ble/safety.ts`) and the trainer gets a new grade **no more than about once per second**, only when it changed meaningfully. Resistance changes must be gradual.
- The trainer's own speed reading is **not** used for virtual speed. Distance is the integral of the simulated speed.
- Descents: the trainer can't push the rider; resistance drops to its minimum (the −10% clamp) while physics speeds the avatar up.
- Every displayed metric shows its source (`"Speed · Ride physics"`). A value with no fresh reading for **3000 ms** shows `—` (`STALE_AFTER_MS`).
- Power source in route mode follows M1 `selectDisplayMetrics` (preferred source, fallback to the other if stale).
- `erasableSyntaxOnly` is ON: no TS parameter properties (declare fields explicitly, assign in the constructor). `verbatimModuleSyntax` is ON: use `import type`.
- Units: metric default, imperial toggle. All internal values are SI (m, kg, km/h for `SensorReading.speedKmh`); conversion only at the display edge.
- Test conventions: Vitest 4 + jsdom, tests next to code as `*.test.ts(x)`. With `fake-indexeddb`, fake timers must not fake `setImmediate`/`queueMicrotask`: use `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })` in any test that touches IndexedDB. Tests that stub globals use `vi.stubGlobal` and call `vi.unstubAllGlobals()` in `afterEach`.
- Code is for the owner to read: short comments where the physics or format isn't obvious (cite the equation or the GPX element).

## Review Focus

1. **Noisy GPX elevation** (a single bad point in dense *or sparse* data, a bad first/last point, missing `ele`, a point repeated, a 100% wall) → the grade stays sane and the trainer never jumps (spikes removed on source geometry in Task 2; slew-limited in Task 5; end-to-end check in Task 7).
2. **Bad input and unavailable storage** (not XML, not GPX, empty track, one point, 30 MB file, a route under 100 m, IndexedDB missing or full) → a clear message, nothing half-stored, the demo route still rides (Tasks 1, 2, 4, 10).
3. **Power glitches** (no power source, stale source, negative or 5000 W reading, NaN) → the rider coasts or is capped; speed never NaN or negative (Tasks 3, 6, 7).
4. **Tab hidden or timers throttled** (a 60 s gap between ticks) → bounded step; the rider doesn't teleport and the trainer isn't slammed (Tasks 6, 7).
5. **Trainer misbehaves or the ride ends** (not connected or rejects at ride start, drops out, is swapped, ride stopped, route finished) → one write in flight, retry after 1 s, grade returns to 0% on stop/finish, ride keeps running without a trainer (Tasks 5, 7).

## Task graph (what can run in parallel)

```
Wave 1 (parallel):  T1 GPX parser        T3 Ride physics        T5 Grade sender
Wave 2 (parallel):  T2 Route builder (T1)        T4 Storage + settings (T1)
Wave 3 (parallel):  T6 Ride engine (T2,T3)   T8 Elevation profile (T2)   T9 Units + settings UI (T4)
Wave 4 (parallel):  T7 Ride session + store (T4,T5,T6)      T10 Demo route + route panel (T1,T2,T4,T8,T9)
Wave 5:             T11 Ride controls, HUD, wiring (T7,T9,T10)
Wave 6:             T12 Owner hardware check
```

File-conflict rules for parallel tasks: only T4 edits `package.json`; only T6 edits `metrics.ts` and `liveStore.ts`; T8 keeps its styles in its own `ElevationProfile.css` (so it never touches `App.css`). `App.tsx`, `App.css`, and `LiveDashboard.tsx` are edited by T9, then T10, then T11 in that order, which the dependencies already enforce. T7 only touches `src/ride/`, so it can't conflict with T10.

---

## File Structure

```
src/
  route/
    types.ts            # GpxPoint, ParsedGpx, Route, RouteSample           (T1 creates, T2 extends)
    gpx.ts              # parseGpx, GpxError                                 (T1)
    profile.ts          # buildRoute, routeAt, RouteError                    (T2)
    demo.ts             # demoRoutePoints (rolling 4 km demo)                (T10)
    selection.ts        # useRouteSelection: the route chosen to ride        (T10)
  ride/
    physics.ts          # stepSpeed + constants                              (T3)
    gradeSender.ts      # GradeSender: slew + rate limit + clamp             (T5)
    rideEngine.ts       # RideEngine: position, speed, distance, finish      (T6)
    rideSession.ts      # RideSession: timer glue to live store + trainer    (T7)
    rideStore.ts        # useRideStore (Zustand): status + snapshot          (T7)
  storage/
    idb.ts              # openAppDb, promisified requests, StorageError      (T4)
    routeLibrary.ts     # RouteLibrary (routes + routePoints stores)         (T4)
    settings.ts         # Settings, sanitizeSettings, load/save              (T4)
  state/
    settingsStore.ts    # useSettingsStore (hydrate, update, debounced save) (T4)
    metrics.ts          # + virtual speed override                           (T6, modify)
    liveStore.ts        # + selectTrainer                                    (T6, modify)
  ui/
    profileGeometry.ts, ElevationProfile.tsx, ElevationProfile.css           (T8)
    units.ts, SettingsPanel.tsx                                              (T9)
    RoutePanel.tsx                                                           (T10)
    RideControls.tsx, RideHud.tsx                                            (T11)
```

---

### Task 1: GPX parser and route types  ·  *Wave 1*

**Files:**
- Create: `src/route/types.ts`, `src/route/gpx.ts`, `src/route/gpx.test.ts`

**Interfaces — Produces:**
- `types.ts`: `interface GpxPoint { lat: number; lon: number; eleM: number | null }`, `interface ParsedGpx { name: string; points: GpxPoint[] }`
- `gpx.ts`: `class GpxError extends Error {}`, `const MAX_GPX_CHARS = 25_000_000`, `parseGpx(xml: string, fallbackName: string): ParsedGpx`

**Rules:** parse with `DOMParser` (`application/xml`); a `parsererror` element → `GpxError('This file is not valid GPX/XML')`. Use `getElementsByTagNameNS('*', …)` so GPX 1.0/1.1 and no-namespace files all work. Points come from the **first `<trk>`**, all its `<trkseg>` concatenated in order. If there is no `<trk>` with points, use the first `<rte>`'s `<rtept>`s. None → `GpxError('No track or route points found')`. Skip points whose lat/lon aren't finite or are out of range (|lat| ≤ 90, |lon| ≤ 180). `<ele>` missing, empty or non-numeric → `eleM: null`. Name: the chosen `<trk>`/`<rte>` `<name>`, else `<metadata><name>`, else `fallbackName`. Input longer than `MAX_GPX_CHARS` → `GpxError` before parsing.

- [ ] **Step 1: Implement** `types.ts` and `gpx.ts`.
- [ ] **Step 2: Tests.** Fixture `TRK` = `<gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>Meta</name></metadata><trk><name>Morning Loop</name><trkseg><trkpt lat="51.5000" lon="-0.1000"><ele>10.5</ele></trkpt><trkpt lat="51.5010" lon="-0.1000"><ele>12</ele></trkpt></trkseg><trkseg><trkpt lat="51.5020" lon="-0.1000"></trkpt></trkseg></trk></gpx>`
  - `parseGpx(TRK, 'f')` → `{ name: 'Morning Loop', points: [{lat:51.5,lon:-0.1,eleM:10.5},{lat:51.501,lon:-0.1,eleM:12},{lat:51.502,lon:-0.1,eleM:null}] }` (two segments joined)
  - Same file without `xmlns` and without `<trk><name>` → name `'Meta'`; also without `<metadata>` → `'f'`
  - Route fallback: `<gpx><rte><rtept lat="1" lon="2"><ele>3</ele></rtept><rtept lat="1.001" lon="2"/></rte></gpx>` → 2 points, second `eleM: null`, name `'f'`
  - Two `<trk>` elements → only the first one's points
  - A point with `lat="95"` and one with `lat="abc"` are skipped; `<ele>NaN</ele>` → `null`
  - `'not xml <<'` → `GpxError` matching `/not valid GPX/`; `'<gpx></gpx>'` and a `<trk>` whose points are all invalid → `GpxError` matching `/No track or route points/`
  - `'x'.repeat(25_000_001)` → `GpxError` (it must not reach `DOMParser`: spy on `DOMParser.prototype.parseFromString` and assert it was not called)
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add GPX parser`.

---

### Task 2: Route builder — despike, resample, smooth, grade  ·  *Wave 2 (needs T1)*

**Files:**
- Create: `src/route/profile.ts`, `src/route/profile.test.ts`; Modify: `src/route/types.ts`

**Interfaces — Consumes:** `GpxPoint` (Task 1).

**Interfaces — Produces:**
```ts
export interface RouteSample { distanceM: number; lat: number; lon: number; eleM: number; gradePct: number }
export interface Route {
  name: string; lengthM: number; spacingM: number;
  samples: RouteSample[];          // uniform spacing: samples[i].distanceM = i × spacingM; last sample at lengthM
  ascentM: number; descentM: number; minEleM: number; maxEleM: number; hasElevation: boolean;
}
export class RouteError extends Error {}
export const SPACING_M = 10, MIN_ROUTE_LENGTH_M = 100, MAX_ROUTE_GRADE_PCT = 30, SPIKE_GRADE_PCT = 25, MAX_SPIKE_RUN = 3
export function buildRoute(name: string, points: GpxPoint[]): Route
export function routeAt(route: Route, distanceM: number): { lat: number; lon: number; eleM: number; gradePct: number }
```

**Algorithm (constants are starting values; the builder may tune them, the tests below must still pass):**
1. Cumulative distance with haversine (R = 6 371 000 m). Drop a point closer than 0.1 m to the previous kept one (this removes repeats).
2. Total length < `MIN_ROUTE_LENGTH_M` (or < 2 kept points) → `RouteError('Route is too short to ride (under 100 m)')`.
3. Elevation: all `null` → `hasElevation: false`, every `eleM` and `gradePct` 0, skip steps 4–6's elevation work. Partly missing → linearly interpolate by distance (leading/trailing take the nearest known value).
4. **Despike on the source geometry, before resampling** (this is the safety-critical step: a source point 100 m from its neighbours is wider than any filter on 10 m samples). Work in grade between *source* points, so it holds at any spacing:
   - *Interior run:* for a run of 1…`MAX_SPIKE_RUN` consecutive points `i..j` with neighbours `a = i−1` and `b = j+1`, it is a spike when the grade `a→i` and the grade `j→b` both exceed `SPIKE_GRADE_PCT` in magnitude, have **opposite signs**, and every run point lies on the same side of the straight line `a→b`. Replace the run's elevations with that line (by distance).
   - *End points:* the first (last) point is a spike when its grade to its neighbour exceeds `SPIKE_GRADE_PCT` while the next segment's grade is under `SPIKE_GRADE_PCT / 2`; replace its elevation with the neighbour's.
   - A consistent steep ramp (same sign on both sides) is never touched. Known limit, accepted: a genuine pyramid steeper than 25% on both sides at sparse spacing gets flattened.
5. Resample at uniform spacing: `n = ceil(lengthM / SPACING_M)`, `spacingM = lengthM / n` (so about 9–10 m, and the last sample is exactly at `lengthM`, with no short final interval); linear interpolation of lat/lon/ele.
6. Second line of defence on the samples: median filter (window 5) then moving average (window 7), both shrinking *symmetrically* at the ends (so a straight slope survives unchanged).
7. Grade at sample i = Δele / Δdistance across samples `i−2 … i+2` (window shrinks at the ends), in percent, capped to ±`MAX_ROUTE_GRADE_PCT`. This is the **real** grade (physics and the avatar use it); the trainer gets `clampGrade` of it later.
8. `ascentM`/`descentM`: sum of positive/negative deltas of the smoothed elevation.
`routeAt` linearly interpolates between samples and clamps `distanceM` to `[0, lengthM]`.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests.** Helper `line(n, dLat, ele: (i) => number | null)` builds points due north at lon 0. `dLat = 0.0009` ≈ 100.08 m (sparse), `0.0001` ≈ 11.12 m (dense), `0.00018` ≈ 20.01 m. Expected values below were computed with a script that mirrors the algorithm.
  - **Straight 5%:** `line(11, 0.0009, i => 100 + 5*i)`: `lengthM` 1000.75 ± 1; every `gradePct` within 4.9…5.1; `ascentM` 50 ± 1; `descentM` 0; every consecutive `distanceM` difference equals `spacingM` (±1e-6), `spacingM` in (9, 10]; last sample `distanceM === lengthM`
  - **Sparse spike (the anti-goal):** `line(21, 0.0009, i => i === 10 ? 150 : 100)` → every `|gradePct| < 0.1`, `ascentM < 0.1`. (Without step 4 this route reaches ±30% grade and 40 m of ascent: this test fails if the despike on source geometry is missing.)
  - Sparse dip: `i === 10 ? 50 : 100` → same assertions
  - Dense spike: `line(100, 0.0001, i => i === 50 ? 150 : 100)`, and runs of two (`i === 50 || i === 51`) and three points → every `|gradePct| < 0.1`, `ascentM < 0.1`
  - Bad first point, bad last point: `line(21, 0.0009, i => i === 0 ? 150 : 100)` and `i === 20 ? 150 : 100` → every `|gradePct| < 0.1`
  - **Real features survive:** sparse crest `line(21, 0.0009, i => 100 + 8 * Math.min(i, 20 - i))` → `maxEleM` within 176…180.1 (actual ≈ 178.3), max `|gradePct|` within 7.5…8.5, `ascentM` within 70…80. Steep consistent ramp `line(11, 0.0009, i => 100 + 30*i)` → `ascentM` within 295…305 and every `gradePct` within 29…30
  - **Wall:** `line(7, 0.00018, i => 100 + 20*i)` (120 m, 20 m rise per 20 m = 100%) → no throw, `lengthM` 120.1 ± 1, every `gradePct` is 30 (`toBeCloseTo(30, 5)`)
  - **Repeated point:** the 5% line with every point duplicated → same `lengthM` (±0.5), no `NaN` anywhere
  - **No elevation:** `line(20, 0.0001, () => null)` → `hasElevation === false`, all `gradePct` 0, all `eleM` 0
  - **Missing middle:** `line(11, 0.0009, i => i === 5 ? null : 100 + 5*i)` → all finite, sample nearest 500 m has `eleM` ≈ 125 ± 1
  - **Descent sign:** `line(11, 0.0009, i => 200 - 5*i)` → grades ≈ −5 (±0.1), `descentM` ≈ 50 ± 1, `ascentM` 0
  - Too short: `line(2, 0.0004, i => 100)` (≈ 44 m) → throws `RouteError` `/too short/`; a single point → throws
  - `routeAt(route5pct, 0)` and `routeAt(…, 99999)` clamp to the first/last sample; `routeAt(route5pct, 505).eleM` ≈ 125.23 ± 0.5
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add route builder with despike, smoothing and grade`.

---

### Task 3: Ride physics  ·  *Wave 1 (no dependencies)*

**Files:**
- Create: `src/ride/physics.ts`, `src/ride/physics.test.ts`

**Interfaces — Produces:**
```ts
export const GRAVITY = 9.80665, AIR_DENSITY = 1.226, DEFAULT_CDA = 0.32, DEFAULT_CRR = 0.004,
  DRIVETRAIN_EFFICIENCY = 0.976, WHEEL_INERTIA_KG = 0.14, MAX_SPEED_MS = 25, MAX_POWER_W = 2500,
  V_MIN_MS = 2, MAX_SUBSTEP_S = 0.1
export interface PhysicsParams { totalMassKg: number; cda?: number; crr?: number }   // rider + bike
/** Advance speed (m/s) by dtS (0 < dtS ≤ MAX_SUBSTEP_S) at the given power (W) and grade (%). */
export function stepSpeed(speedMs: number, powerW: number, gradePct: number, dtS: number, p: PhysicsParams): number
```

**Model (comment it with the equation):** θ = atan(grade/100). Resisting force `F = ½·ρ·CdA·v² + Crr·m·g·cosθ + m·g·sinθ` (negative on descents). Drive force `ηP / max(v, V_MIN_MS)` (the floor avoids dividing by ~0 at a standstill). Effective mass `m + WHEEL_INERTIA_KG`. `v' = v + dt·(drive − F) / mEff`, then clamp to `[0, MAX_SPEED_MS]`. Power is first sanitised: NaN → 0, clamped to `[0, MAX_POWER_W]`; NaN grade → 0. Speed never goes negative (no rolling backwards uphill). Kinetic energy is what gives momentum: coasting decays slowly, descents accelerate.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests** (`P = { totalMassKg: 84 }`; helper `run(v0, power, grade, seconds)` calls `stepSpeed` in 0.1 s steps; helper `steady(power, grade)` bisects `η·P − (½ρ·CdA·v² + Crr·m·g·cosθ + m·g·sinθ)·v = 0` on `v ∈ [0, 40]`). Expected values were computed with a script that mirrors the model:
  - Flat, 200 W, from 0, 300 s → within 0.5% of `steady(200, 0)` (≈ 33.9 km/h), and in 32…36 km/h
  - 8% climb, 250 W, 300 s → within 0.5% of `steady(250, 8)` (≈ 12.3 km/h), and in 11.5…13 km/h
  - Descent −5%, 0 W, from 0, 300 s → in 45…55 km/h (≈ 50.0; it accelerates from a standstill)
  - **Momentum:** start 10 m/s, flat, 0 W: after 3 s in (9.0, 9.5) (≈ 9.23); after 5 s in (8.5, 9.0) (≈ 8.78). Both strictly below 10 and decreasing
  - **No overshoot:** from 0 at 1000 W flat, 120 s → never exceeds `steady(1000, 0) × 1.02`; ends within 1% (≈ 16.74 m/s)
  - Uphill 10%, 0 W, from 0 → stays exactly 0 (never negative)
  - Steep descent −10%, 0 W, 600 s → ≤ `MAX_SPEED_MS` (≈ 20 m/s)
  - Garbage in: power `NaN` or `−300` behaves as 0 W; power `5000` equals `2500` W; grade `NaN` behaves as 0%; the result is always finite
  - Heavier rider climbs slower: `totalMassKg` 110 < 79 at 250 W on 8% after 300 s
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add ride physics`.

---

### Task 4: Browser storage — IndexedDB, route library, settings  ·  *Wave 2 (needs T1 for `GpxPoint`)*

**Files:**
- Create: `src/storage/idb.ts`, `src/storage/routeLibrary.ts`, `src/storage/settings.ts`, `src/state/settingsStore.ts`, and a test file next to each
- Modify: `package.json` (`npm i -D fake-indexeddb`)

**Interfaces — Consumes:** `GpxPoint` (Task 1).

**Interfaces — Produces:**
- `idb.ts`: `class StorageError extends Error {}`; `openAppDb(factory?: IDBFactory): Promise<IDBDatabase>` (default `globalThis.indexedDB`; if that is undefined → rejects `StorageError('Browser storage is unavailable')`). DB `bike-trainer`, version 1, object stores: `routes` (keyPath `id`), `routePoints` (out-of-line key = route id), `kv` (out-of-line key). Keep a `const MIGRATIONS` list so M4 can add a `rides` store by bumping the version. `reqToPromise<T>(req: IDBRequest<T>): Promise<T>` and `txDone(tx): Promise<void>`.
- `routeLibrary.ts`:
  ```ts
  export interface RouteSummary { id: string; name: string; addedAt: number; lengthM: number; ascentM: number }
  export class RouteLibrary {
    constructor(open?: () => Promise<IDBDatabase>)              // default: () => openAppDb()
    add(name: string, points: GpxPoint[], summary: { lengthM: number; ascentM: number }): Promise<RouteSummary>
    list(): Promise<RouteSummary[]>                             // newest first, never loads points
    getPoints(id: string): Promise<GpxPoint[] | null>
    delete(id: string): Promise<void>
  }
  ```
  `add` writes both stores in **one transaction** (id from `crypto.randomUUID()`, `addedAt` = `Date.now()`); a `QuotaExceededError` → `StorageError('Not enough browser storage to save this route')`.
- `settings.ts`:
  ```ts
  export interface Settings { riderKg: number; bikeKg: number; ftpW: number; unitSystem: 'metric' | 'imperial'; trainerDifficultyPct: number }
  export const DEFAULT_SETTINGS: Settings = { riderKg: 75, bikeKg: 9, ftpW: 200, unitSystem: 'metric', trainerDifficultyPct: 100 }
  export function sanitizeSettings(raw: unknown): Settings          // field-by-field: bad/missing → default; clamp riderKg 30–200, bikeKg 3–30, ftpW 50–600, trainerDifficultyPct 0–100
  export function loadSettings(db: IDBDatabase): Promise<Settings>  // kv key 'settings'
  export function saveSettings(db: IDBDatabase, s: Settings): Promise<void>
  ```
- `settingsStore.ts`: `useSettingsStore` (Zustand) = `Settings & { hydrated: boolean; storageError: string | null; hydrate(open?: () => Promise<IDBDatabase>): Promise<void>; update(patch: Partial<Settings>): void }`. `hydrate` never rejects (on failure: defaults stay, `storageError` set, `hydrated: true`) and doesn't overwrite fields the user already changed via `update` before it finished. `update` sanitises, applies immediately, and saves after a 500 ms debounce (a failed save sets `storageError`).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests** (use `new IDBFactory()` from `fake-indexeddb` per test for isolation; fake timers per the Global Constraints note):
  - Library: `add` two routes then `list()` → newest first, summaries have no `points`; `getPoints(id)` returns the exact array saved (including a `null` ele); `delete` removes both stores (`getPoints` → `null`, `list()` empty)
  - Library: a second `RouteLibrary` over the same factory still sees the routes (persisted)
  - **Missing storage:** `vi.stubGlobal('indexedDB', undefined)`, then `openAppDb()` (no argument, so it takes the default path) rejects `StorageError` matching `/unavailable/`; `new RouteLibrary().list()` rejects the same way. `afterEach` calls `vi.unstubAllGlobals()`
  - Library `add` where the transaction throws `new DOMException('x', 'QuotaExceededError')` (pass an `open` returning a db whose `transaction()` is wrapped to throw) → `StorageError` `/Not enough browser storage/` and `list()` on a normal library over the same factory shows nothing added
  - `sanitizeSettings({})` equals `DEFAULT_SETTINGS`; `sanitizeSettings({ riderKg: 'x', bikeKg: 500, ftpW: NaN, unitSystem: 'furlongs', trainerDifficultyPct: 250 })` → `{ riderKg: 75, bikeKg: 30, ftpW: 200, unitSystem: 'metric', trainerDifficultyPct: 100 }`; `sanitizeSettings(null)` equals defaults
  - Store: `hydrate()` loads saved settings; `update({ riderKg: 82 })` then advance 500 ms → a fresh `loadSettings` returns 82; two quick `update`s cause one save
  - Store: `hydrate(() => Promise.reject(new StorageError('Browser storage is unavailable')))` → resolves, `hydrated` true, defaults kept, `storageError` set, `update` still changes the in-memory value
  - Store: `update({ riderKg: 90 })` before `hydrate` finishes → after hydrate, `riderKg` is still 90
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add IndexedDB route library and settings storage`.

---

### Task 5: Grade sender — clamp, scale, slew, rate-limit, retry  ·  *Wave 1 (no dependencies)*

**Files:**
- Create: `src/ride/gradeSender.ts`, `src/ride/gradeSender.test.ts`

**Interfaces — Consumes:** `TrainerDevice.setSimulation(gradePercent)` and `.status` (`src/devices/types.ts`), `clampGrade` (`src/ble/safety.ts`).

**Interfaces — Produces:**
```ts
export const SEND_INTERVAL_MS = 1000, MIN_CHANGE_PCT = 0.3, MAX_STEP_PCT = 2
export class GradeSender {
  constructor(trainer: TrainerDevice)
  get lastSentPct(): number | null                         // null until the baseline succeeded
  begin(nowMs: number): Promise<boolean>                   // baseline: send 0%. Never rejects; true on success
  update(routeGradePct: number, difficultyPct: number, nowMs: number): void   // fire-and-forget
  release(): Promise<void>                                 // send 0% now (ignores the rate limit); never rejects
}
```
**Rules.** *Baseline:* `begin` sends 0 (this puts the trainer in SIM mode, and means a ride starting on a steep grade eases in) and sets `lastSent = 0` on success. If the trainer isn't `connected`, `begin` sends nothing and returns `false`. If the send rejects, it records the attempt time and returns `false`. **The baseline is retried:** while no baseline has succeeded, `update` does *only* this: if the trainer is `connected`, no send is in flight and `nowMs − lastAttemptAt ≥ SEND_INTERVAL_MS` (or there was no attempt yet), it tries the baseline again; the route grade is ignored until it succeeds. So a trainer that was reconnecting at ride start, or rejected once, picks up as soon as it is connected, within a second.
*Normal updates:* `target = clampGrade(routeGradePct × difficultyPct / 100)` (NaN → 0). Do nothing if the trainer isn't `connected`, a send is in flight, or `nowMs − lastAttemptAt < SEND_INTERVAL_MS`. Otherwise `next = lastSent + clamp(target − lastSent, ±MAX_STEP_PCT)`, rounded to 0.1; if `|next − lastSent| < MIN_CHANGE_PCT` do nothing. Else send via `setSimulation(next)`, record `lastAttemptAt = nowMs`; on success `lastSent = next`; on failure leave `lastSent` (the error already reaches the store through the trainer's `onControlError`; swallow the rejection here) so it retries after 1 s. `release` waits for any in-flight send, then sends 0.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests** (fake trainer `{ status: 'connected', setSimulation: vi.fn(() => Promise.resolve()) }` cast to `TrainerDevice`; `await` microtasks after each call):
  - `begin(0)` → resolves `true`, `setSimulation` called once with `0`, `lastSentPct` 0; `update` before the baseline succeeded sends no route grade
  - Route grade 12, difficulty 100: `update` at t=1000 → `2`; at t=1500 → no call; at t=2000 → `4`; at t=3000 → `6`
  - **Never jumps:** route grade 40 held for 30 simulated seconds (one `update` per 250 ms) → every consecutive pair of sent values differs by ≤ 2, at least 1000 ms apart, none > 20; final value is `20`
  - Difficulty 50, route grade 10 → settles at `5`; difficulty 0 → never sends anything but the baseline 0
  - Descent: route grade −15 → settles at `−10`, never lower
  - Grade `NaN` → no call beyond the baseline (treated as 0); change of 0.2% (lastSent 5, target 5.2) → no call; 0.4% → sends
  - **Baseline retry, rejection:** `setSimulation` rejects once on `begin` → `begin` resolves `false` and does not throw; `update(8, 100, t)` before 1000 ms after the attempt sends nothing; at ≥ 1000 ms it sends `0`; the next `update` ≥ 1000 ms later sends `2`
  - **Baseline retry, reconnecting at start:** trainer `status: 'reconnecting'` → `begin` returns `false` and calls nothing; switch the fake to `'connected'` → the next `update` sends `0` (immediately, since there was no attempt), then following updates ramp normally
  - Failure after the baseline: `setSimulation` rejects once → no unhandled rejection, `lastSentPct` unchanged, next attempt ≥ 1000 ms later succeeds
  - In flight: while the first send is unresolved (deferred promise), further `update`s don't call `setSimulation`
  - Trainer `status: 'reconnecting'` mid-ride → no calls; when it returns to `'connected'`, sending resumes from `lastSent`
  - `release()` at 200 ms after a send → calls `setSimulation(0)` as soon as the in-flight send settles; if `setSimulation` rejects, `release` still resolves
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add rate-limited grade sender`.

---

### Task 6: Ride engine, virtual-speed metric, `selectTrainer`  ·  *Wave 3 (needs T2, T3)*

**Files:**
- Create: `src/ride/rideEngine.ts`, `src/ride/rideEngine.test.ts`
- Modify: `src/state/metrics.ts`, `src/state/metrics.test.ts`, `src/state/liveStore.ts`, `src/state/liveStore.test.ts`

**Interfaces — Consumes:** `Route`, `routeAt` (T2); `stepSpeed`, `PhysicsParams`, `MAX_SUBSTEP_S` (T3); `useLiveStore`, `selectDisplayMetrics`, `TrainerDevice` (M1).

**Interfaces — Produces:**
- `metrics.ts`: `selectDisplayMetrics` input gains `virtualSpeedKmh?: number | null`; when it is a number, `speedKmh` is `{ value: virtualSpeedKmh, sourceName: VIRTUAL_SPEED_SOURCE }` regardless of the trainer's reading. `export const VIRTUAL_SPEED_SOURCE = 'Ride physics'`.
- `liveStore.ts`: `selectTrainer(s: LiveState): TrainerDevice | null` (reuses the existing private `isTrainer`).
- `rideEngine.ts`:
  ```ts
  export const MAX_STEP_S = 2
  export interface RideState { distanceM: number; elapsedS: number; speedMs: number; gradePct: number; eleM: number; lat: number; lon: number; finished: boolean }
  export class RideEngine {
    constructor(route: Route)
    step(dtS: number, powerW: number | null, params: PhysicsParams): void   // dt clamped to [0, MAX_STEP_S], then split into ≤ MAX_SUBSTEP_S sub-steps; null power = 0
    get state(): RideState
    pause(): void                                                          // speed → 0 (the rider stopped); step() is a no-op while paused
    resume(): void
  }
  ```
  Per sub-step: grade = `routeAt(route, distanceM).gradePct`; new speed from `stepSpeed`; `distanceM += (v_old + v_new)/2 × dt`; reaching `route.lengthM` sets `distanceM = lengthM`, `finished = true`; after that `step` is a no-op. `elapsedS += dt` while not paused/finished. `state.gradePct/eleM/lat/lon` are for the current `distanceM`. `dtS` of `NaN` or negative counts as 0.

- [ ] **Step 1: Implement** the engine, the `metrics.ts` override and `selectTrainer`.
- [ ] **Step 2: Tests — metrics/liveStore:** `selectDisplayMetrics` with `virtualSpeedKmh: 31.2` and a fresh trainer speed 25.5 → speed `{ value: 31.2, sourceName: 'Ride physics' }`; with `virtualSpeedKmh: null`/omitted → trainer speed (M1 behaviour unchanged, existing tests still pass). `selectTrainer` returns the attached `SimTrainer`, and `null` when only a power meter is attached.
- [ ] **Step 3: Tests — engine** (route = Task 2's 5% line `line(11, 0.0009, i => 100 + 5*i)` built with `buildRoute`, ≈ 1000.75 m; `P = { totalMassKg: 84 }`):
  - 200 W for 60 s of 0.25 s steps → `distanceM` > 0, `speedMs` > 0, `elapsedS` ≈ 60, `gradePct` ≈ 5
  - Distance is the integral: after 10 s the distance equals the sum of `(v_before + v_after)/2 × dt` over the 0.25 s steps taken from the public `state` (±2%; steps are subdivided internally, so the tolerance isn't tighter)
  - **Bounded step:** `step(60, 200, P)` from rest gives the same state as `step(2, 200, P)` (`elapsedS` 2); `step(NaN, …)` and `step(-1, …)` change nothing
  - A flat 500 m route (`line(6, 0.0009, () => 100)`, ≈ 500.4 m) at 400 W stepped 0.25 s at a time → `finished` true, `distanceM === route.lengthM` exactly; further `step`s change nothing
  - `pause()` → `speedMs` 0 and `step(1, 300, P)` leaves state unchanged; after `resume()` it moves again
  - `power = null`, `NaN`, `−50` all behave like 0 W; state fields are always finite
- [ ] **Step 4: Verify** `npm test` → all pass (including the unchanged M1 tests). **Commit** `feat: add ride engine and virtual speed metric`.

---

### Task 7: Ride session and store  ·  *Wave 4 (needs T4, T5, T6; parallel with T10)*

**Files:**
- Create: `src/ride/rideSession.ts`, `src/ride/rideStore.ts`, `src/ride/rideSession.test.ts`, `src/ride/rideStore.test.ts`

**Interfaces — Consumes:** `RideEngine`, `RideState` (T6); `GradeSender` (T5); `Settings`, `useSettingsStore` (T4); `Route` (T2); `useLiveStore`, `selectTrainer`, `selectDisplayMetrics`, `TrainerDevice` (M1/T6).

**Interfaces — Produces:**
```ts
// rideSession.ts
export const TICK_MS = 250
export type RideStatus = 'idle' | 'riding' | 'paused' | 'finished'
export interface RideSnapshot extends RideState {
  status: RideStatus; endReason: 'route-end' | 'stopped' | null
  powerW: number | null; trainerGradePct: number | null; hasTrainer: boolean
}
export interface RideSessionDeps {
  route: Route
  getSettings(): Settings
  getPowerW(): number | null                 // default wiring: selectDisplayMetrics(mode 'route').power.value
  getTrainer(): TrainerDevice | null
  now(): number                              // Date.now
  onSnapshot(s: RideSnapshot): void
}
export class RideSession { constructor(deps: RideSessionDeps); start(): Promise<void>; pause(): void; resume(): void; stop(): Promise<void> }
// rideStore.ts
export const IDLE_SNAPSHOT: RideSnapshot
export const useRideStore: /* Zustand */ { route: Route | null; snapshot: RideSnapshot;
  startRide(route: Route): Promise<void>; pauseRide(): void; resumeRide(): void; stopRide(): Promise<void>; reset(): void }
```
**Behaviour.** `start` creates a `GradeSender` for the current trainer (if any and it has `setSimulation`) and calls `begin` (a `false` result is fine: `update` retries it), then runs a `setInterval(TICK_MS)`. Each tick: `dt = (now − last)/1000`; `engine.step(dt, getPowerW(), { totalMassKg: riderKg + bikeKg })`; `sender.update(state.gradePct, trainerDifficultyPct, now)`; publish a snapshot (`trainerGradePct` = `sender.lastSentPct`). If `getTrainer()` returns a different instance than the sender's, build a new sender and `begin` it; no trainer → `hasTrainer: false`, the ride continues. On `finished` or `stop()`: clear the timer, `await sender.release()` (grade back to 0%), publish a final snapshot with `endReason`. `pause`/`resume` also reset `last` so no big `dt` appears on resume; the engine's `pause` zeroes the speed. The store owns one session wired to `useLiveStore` (via `selectTrainer` + `selectDisplayMetrics`) and `useSettingsStore`; snapshots publish at the tick rate (4 Hz), so React may subscribe directly. `startRide` while a ride is active stops the old one first; `reset()` (from `finished`) returns to `IDLE_SNAPSHOT`.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests — session** (`vi.useFakeTimers` for `setInterval`/`Date`; `SimTrainer` from M1; settings `riderKg 75, bikeKg 9, difficulty 100`; route = 5% line, ≈ 1000 m):
  - `start()` → the trainer received `setSimulation(0)` first; after 10 s at 200 W the trainer's `gradePercent` is in `(0, 5]` and rises by ≤ 2 per second; snapshot `status` `'riding'`, `trainerGradePct` matches the trainer
  - Difficulty 50 → the trainer settles at ≈ 2.5 while `snapshot.gradePct` stays ≈ 5 (the avatar still follows the real grade)
  - `getPowerW` returning `null` throughout → the rider coasts (speed 0 on a climb), no error
  - **Hidden tab:** advance the clock 60 s in one go with a single tick → `elapsedS` increased by ≤ 2 and the trainer received at most one new grade
  - `stop()` → the trainer's `gradePercent` returns to 0, `status` `'finished'`, `endReason` `'stopped'`, the timer is cleared (no more snapshots after more time passes)
  - Route end → `endReason: 'route-end'` and the trainer is back at 0
  - **No trainer** (`getTrainer` → null): the ride runs, `hasTrainer` false, no throw; attach a trainer mid-ride → it gets `setSimulation(0)` then follows the grade
  - **Trainer not connected at start:** a `SimTrainer` whose status is `'reconnecting'` when `start()` runs (use `disconnectForTest`) → no grade written yet, the ride advances; once it reconnects it receives `0` then follows the grade (the baseline retry from Task 5)
  - Trainer replaced by another instance mid-ride → the new one gets `0` first, then grades; the old one gets nothing more
  - Trainer `setSimulation` rejecting every call → the ride continues and the snapshot's speed/distance keep advancing
  - `pause()` freezes `distanceM` and `elapsedS`; `resume()` doesn't add the paused time
  - **Safety chain (Review Focus 1):** a route built with `buildRoute` from `line(21, 0.0009, i => i === 10 ? 150 : 100)` (a bad sparse point) ridden at 250 W for the whole route → every grade written to the trainer is within ±1 (the spike never reaches the trainer)
- [ ] **Step 3: Tests — store:** `startRide` → `snapshot.status` `'riding'`; `stopRide` → `'finished'`; `reset()` → `'idle'`; `startRide` twice stops the first (the first trainer is released to 0%).
- [ ] **Step 4: Verify** `npm test` → all pass. **Commit** `feat: add ride session and store`.

---

### Task 8: Elevation profile component  ·  *Wave 3 (needs T2)*

**Files:**
- Create: `src/ui/profileGeometry.ts`, `src/ui/ElevationProfile.tsx`, `src/ui/ElevationProfile.css`, `src/ui/profileGeometry.test.ts`, `src/ui/ElevationProfile.test.tsx`

**Interfaces — Consumes:** `Route`, `routeAt` (T2).

**Interfaces — Produces:**
```ts
export const MIN_VERTICAL_SPAN_M = 50, VIEW_WIDTH = 1000, VIEW_HEIGHT = 200
export interface ProfileGeometry {
  points: { x: number; y: number }[]            // decimated to ≤ maxPoints, always includes first and last sample
  xOf(distanceM: number): number                // clamped to [0, width]
  yOf(eleM: number): number                     // SVG y: higher elevation → smaller y
  minEleM: number; maxEleM: number              // displayed range (padded)
}
export function buildProfileGeometry(route: Route, o?: { width?: number; height?: number; maxPoints?: number }): ProfileGeometry
// component
export function ElevationProfile(props: { route: Route; positionM: number | null; formatDistance(m: number): string; formatElevation(m: number): string }): JSX.Element
```
Vertical range = route min…max padded by 10%, widened to at least `MIN_VERTICAL_SPAN_M` (so a flat route looks flat, not like the Alps). The component draws an SVG (`viewBox 0 0 1000 200`, `role="img"`, `aria-label="Elevation profile"`): a filled area for the whole route, the already-ridden part in a stronger colour (clip at `xOf(positionM)`), a rider marker (`data-testid="rider-marker"`, a circle at `(xOf(positionM), yOf(routeAt(...).eleM))`), and text labels for the total distance and the min/max elevation via the passed formatters. Styles live in `ElevationProfile.css`, imported by the component. `positionM === null` → no marker and no ridden part.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests — geometry** (routes built via `buildRoute` from Task 2's `line` fixtures or hand-made `Route` objects):
  - 2-sample route (0 m @100 m, 1000 m @200 m), width 1000, height 100: `xOf(0)` 0, `xOf(1000)` 1000, `xOf(500)` 500, `xOf(-5)` 0, `xOf(5000)` 1000; `yOf(200) < yOf(100)`; every `y` within `[0, 100]`
  - Flat route (all 100 m): `maxEleM − minEleM ≥ 50`, and `yOf(100)` ≈ `height / 2` ± 1
  - 5000-sample route with `maxPoints: 600` → `points.length ≤ 600`, first x 0, last x = width
- [ ] **Step 3: Tests — component** (formatters `m => ${m} m`):
  - With `positionM` = half the route length → marker `cx` attribute is `"500"`; with `null` → no marker; with `positionM` 10× the length → marker `cx` `"1000"` (clamped)
  - Shows the total distance label and min/max elevation labels from the formatters; `getByRole('img', { name: 'Elevation profile' })` present
  - Re-rendering with a new `positionM` moves the marker without changing the route path's `d` attribute
- [ ] **Step 4: Verify** `npm test` → all pass. **Commit** `feat: add elevation profile`.

---

### Task 9: Units and settings UI  ·  *Wave 3 (needs T4)*

**Files:**
- Create: `src/ui/units.ts`, `src/ui/units.test.ts`, `src/ui/SettingsPanel.tsx`, `src/ui/SettingsPanel.test.tsx`
- Modify: `src/ui/LiveDashboard.tsx` (speed tile follows the unit system), `src/ui/App.tsx` (add `SettingsPanel`), `src/ui/App.css`; create `src/ui/LiveDashboard.test.tsx` if absent

**Interfaces — Consumes:** `useSettingsStore`, `Settings` (T4).

**Interfaces — Produces (`units.ts`, all take `system: 'metric' | 'imperial'`):**
`kmhToSpeed(kmh, system): number`, `speedUnit(system): 'km/h' | 'mph'`, `metersToDistance(m, system): number` (km | mi), `distanceUnit(system)`, `metersToElevation(m, system): number` (m | ft), `elevationUnit(system)`, `kgToWeight(kg, system): number` (kg | lb), `weightToKg(v, system): number`, `weightUnit(system)`, and string formatters `formatDistance(m, system): string` (`"12.3 km"` / `"7.7 mi"`, one decimal), `formatElevation(m, system): string` (`"120 m"` / `"394 ft"`, integer), `formatDuration(s: number): string` (`"4:07"`, `"1:02:03"`).

**SettingsPanel:** rider weight, bike weight (in the chosen unit, converted via `kgToWeight`/`weightToKg`), FTP (W, labelled "used for workouts in a later milestone"), unit system toggle, trainer difficulty slider (0–100 %, step 5, caption "Scales the grade sent to the trainer; the avatar still follows the real grade"). A field only commits when it parses to a finite number (empty or `abc` keeps the previous value; the store's `sanitizeSettings` handles the range). Shows `storageError` when set ("Settings can't be saved in this browser").

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests — units:** `kmhToSpeed(32.18688, 'imperial')` ≈ 20 (2 dp); metric is the identity; `metersToDistance(1000, 'imperial')` ≈ 0.621 (3 dp); `metersToElevation(100, 'imperial')` ≈ 328.1 (1 dp); `kgToWeight(75, 'imperial')` ≈ 165.35 (2 dp) and `weightToKg(kgToWeight(75,'imperial'),'imperial')` ≈ 75; `formatDistance(12345, 'metric')` `"12.3 km"`; `formatDistance(12345, 'imperial')` `"7.7 mi"`; `formatDuration(247)` `"4:07"`, `formatDuration(3723)` `"1:02:03"`, `formatDuration(0)` `"0:00"`; negative/NaN seconds → `"0:00"`.
- [ ] **Step 3: Tests — panel/dashboard** (reset `useSettingsStore` to defaults in `beforeEach`):
  - Default: the rider-weight input shows `75` with unit `kg`; click the Imperial toggle → input shows `165.3` and unit `lb`, store `unitSystem` is `'imperial'`
  - In imperial, typing `165` in rider weight → store `riderKg` ≈ 74.84; typing `abc` or clearing → store unchanged
  - Difficulty slider to 50 → store `trainerDifficultyPct` 50
  - `storageError` set → the "can't be saved" message is shown
  - `LiveDashboard` with a trainer reading of 32.18688 km/h and imperial → the Speed tile shows `20.0` and unit `mph`
- [ ] **Step 4: Verify** `npm test` → all pass; `npm run build` exits 0. **Commit** `feat: add units and settings panel`.

---

### Task 10: Demo route and route panel  ·  *Wave 4 (needs T1, T2, T4, T8, T9; parallel with T7)*

**Files:**
- Create: `src/route/demo.ts`, `src/route/demo.test.ts`, `src/route/selection.ts`, `src/ui/RoutePanel.tsx`, `src/ui/RoutePanel.test.tsx`
- Modify: `src/ui/App.tsx` (add `RoutePanel`), `src/ui/App.css`

**Interfaces — Consumes:** `parseGpx`, `GpxError` (T1); `buildRoute`, `RouteError`, `Route` (T2); `RouteLibrary`, `StorageError`, `RouteSummary` (T4); `ElevationProfile` (T8); `formatDistance`, `formatElevation` and `useSettingsStore` for the unit system (T9).

**Interfaces — Produces:**
- `demoRoutePoints(): GpxPoint[]` — a 4 km route going north from lat 51.5, lon −0.1, built from segments `[length m, grade %]`: `[500, 0], [1000, 8], [500, 0], [1000, −11], [1000, 3]`, one point every 25 m, starting at 100 m elevation. It exists so route mode can be demoed with the simulated devices and no GPX file; its −11% descent is steeper than the −10% clamp, so the clamp is visible in a demo.
- `selection.ts`: `useRouteSelection` (Zustand) = `{ route: Route | null; select(route: Route | null): void }`. The ride controls (T11) read the selected route from here.
- `RoutePanel` props: `{ library?: RouteLibrary }` (default: a lazily created module-level instance; tests inject one over `new IDBFactory()`).

**RoutePanel behaviour (layout and style are the builder's call):** a file input (`accept=".gpx"`). On a file: `file.text()` → `parseGpx(text, filename-without-extension)` → `buildRoute` (this validates the route **before** it is stored) → `library.add` → select it. Errors from `GpxError`, `RouteError`, `StorageError` show as an alert with the error message; nothing is stored on any failure. A "Ride demo route" button selects the demo route without storing it. A list of stored routes (name, length and ascent via the unit formatters, newest first) with **Select** and a two-step **Delete** ("Delete" → "Confirm delete"). Selecting loads points with `getPoints` and `buildRoute`. If storage is unavailable (`StorageError` on `list`), show "Routes can't be saved in this browser" and keep file loading and the demo working in memory. The selected route is shown with `ElevationProfile` (`positionM={null}` here; T11 passes the live position).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests** (RouteLibrary over `new IDBFactory()`; fake timers per the Global Constraints note; `File` objects built from the Task 1 `TRK` fixture extended to ≥ 120 m):
  - `buildRoute('d', demoRoutePoints())`: `lengthM` within 4000 ± 40; `ascentM` within 110 ± 15; max `gradePct` in 7.5…8.5; min `gradePct` in −11.5…−10.5
  - Loading a valid `.gpx` file → it appears in the list, `library.list()` has one entry, the elevation profile is rendered, `useRouteSelection.getState().route` is set
  - A file containing `not xml <<` → alert `/not valid GPX/`; `library.list()` still empty. A GPX with one point → alert `/too short|No track/`, nothing stored
  - A 60 m GPX → alert `/too short/`, nothing stored
  - Delete requires the second click; after confirming the route is gone from the list and from `library`
  - **No storage:** `vi.stubGlobal('indexedDB', undefined)` and no library injected → "can't be saved" message is shown, the demo button still selects a route and the profile renders
- [ ] **Step 3: Verify** `npm test` → all pass; `npm run build` exits 0. **Commit** `feat: add demo route and route panel`.

---

### Task 11: Ride controls, HUD and wiring  ·  *Wave 5 (needs T7, T9, T10)*

**Files:**
- Create: `src/ui/RideControls.tsx`, `src/ui/RideHud.tsx`, `src/ui/RideControls.test.tsx`, `src/ui/RideHud.test.tsx`
- Modify: `src/ui/App.tsx`, `src/ui/App.css`, `src/ui/RoutePanel.tsx` (pass the live position to the profile), `src/ui/LiveDashboard.tsx` (virtual speed), `src/ui/TrainerControls.tsx` (+ its test), `src/ui/App.test.tsx`, `README.md` (a short "Route mode" section: load a GPX, ride it, close the Wahoo app first, keep the tab visible)

**Interfaces — Consumes:** `useRideStore`, `RideSnapshot` (T7); `useRouteSelection` (T10); `VIRTUAL_SPEED_SOURCE`/`selectDisplayMetrics` (T6); `formatDistance`, `formatDuration`, `speedUnit` and friends (T9); `useLiveStore` (M1).

**What each piece must do (layout and style are the builder's call):**
- **RideControls:** **Start** (needs a selected route from `useRouteSelection`), **Pause/Resume**, **Stop**, **New ride** (after `finished`, calls `reset`). Non-blocking warnings (the ride can always start), shown before and during the ride: no trainer attached → "No trainer connected: resistance won't follow the route"; trainer without SIM support → "This trainer doesn't support simulation mode"; no fresh power → "No power: you'll coast". `lastControlError` from the live store is shown here too (reuse the M1 wording for `controlNotPermitted`).
- **RideHud:** tiles for Grade (real grade, `%`, one decimal), Trainer grade (what was last sent; `—` without a trainer), Distance and Elapsed (via `formatDistance`/`formatDuration` in the current unit system), plus the route progress text. Subscribes to `useRideStore` directly (4 Hz).
- **RoutePanel:** passes `snapshot.distanceM` as `positionM` to `ElevationProfile` while status is `riding`/`paused`/`finished`, `null` when `idle`.
- **LiveDashboard:** passes `virtualSpeedKmh = snapshot.speedMs × 3.6` to `selectDisplayMetrics` while the ride status is `riding` or `paused` (read inside the throttled selector with `useRideStore.getState()`); the Speed tile source then reads `Speed · Ride physics`. Outside a ride it shows the trainer's speed as in M1. Mode shows `SIM` during a route ride.
- **TrainerControls:** while a ride is `riding`/`paused`, the manual grade slider and ERG input are disabled with the note "A route ride is controlling the trainer".
- **App:** order the page for the bike: HUD tiles → elevation profile and ride controls → devices → route list → settings → manual trainer controls → sim controls → byte inspector.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests** (`SimTrainer` + `SimPowerMeter` attached via the store; fake timers; demo route selected through `useRouteSelection`):
  - Select the demo route, Start, advance 20 s at the sim rider's 150 W → Distance tile > 0, Elapsed ≈ `0:20`, Speed tile source text is `Speed · Ride physics`, the profile marker's `cx` > 0, and `SimTrainer.gradePercent` has been set
  - Stop → status shows finished, the trainer's `gradePercent` is 0, Speed tile source returns to the trainer
  - No trainer attached → Start still works and the "No trainer connected" warning is shown; no power source → "No power" warning and the rider coasts
  - During a ride the manual grade slider is disabled; after Stop it is enabled again
  - Start is disabled with no selected route
  - Imperial units → Distance tile unit `mi`, Speed unit `mph`
  - Existing M1 tests still pass
- [ ] **Step 3: Verify** `npm test` → all pass; `npm run build` exits 0. `npm run dev`, Chrome: attach the three simulated devices, click "Ride demo route", Start. The marker moves, speed is labelled "Ride physics", Trainer grade climbs by ≤ 2 per second to ~8 then eases back, the −11% section sends −10 (never lower), Stop returns it to 0, and dragging the rider power slider to 0 W on the climb makes the rider stop.
- [ ] **Step 4: Commit** `feat: add ride controls, HUD and wiring`.

---

### Task 12: Owner hand-off — route ride on the real trainer  ·  *Wave 6*

**Files:**
- Modify: `docs/hardware-notes.md` (append a "Milestone 2" checklist with blank result fields)

- [ ] **Step 1 (builder):** Append the checklist below to `docs/hardware-notes.md` (same format as the milestone 1 section). Commit `docs: add milestone 2 hardware check checklist`.
- [ ] **Step 2 (owner):** Wahoo app closed; `npm run dev`; Chrome at `http://localhost:5173/bike-trainer/`. Keep the tab visible and in front for the whole ride. Check and record:
  1. Load a real GPX (a route you know, ideally with a climb and a descent). It appears in the list, the profile looks like the real route, and it is still there after a page reload.
  2. Start with the KICKR (and the 4iiii if you like). In the byte inspector, filter to the trainer: the first write is Set Simulation with grade 0. Then writes arrive **no faster than about once per second** and each grade differs from the last by **no more than 2 points**.
  3. On a climb: resistance rises smoothly, with no sudden jump. Note any moment that felt abrupt, plus the gradient in the HUD at that moment.
  4. On a descent: resistance drops to its minimum and the speed rises while you coast. Does it feel too light or too heavy compared with Zwift/MyWhoosh?
  5. Speed realism: ride about 2 minutes steady on the flat at a known power. Does the speed look plausible for you? Record power, speed, your weight/bike weight settings.
  6. Trainer difficulty slider at 50%: the trainer's resistance feels about half on a climb, while the HUD grade stays the real grade.
  7. Stop mid-climb: the resistance returns to flat (0%) within a couple of seconds. Let a short route finish: same.
  8. Power fallback: switch the preferred source Power meter ↔ Trainer; the Power tile source label changes and physics keeps working. Turn the power meter off mid-ride: power falls back to the trainer after about 3 s.
  9. Trainer dropout: toggle the trainer off and on (or walk the bike out of range). The ride continues, and after it reconnects the grade follows the route again. Also try starting a ride while the trainer is still reconnecting: it should pick up resistance within about a second of connecting.
  10. Switch the unit system to imperial: speed `mph`, distance `mi`, elevation `ft`, weights `lb`.
  11. Any step that felt too slow to react (the 2%/s limit) or too jumpy: record it. These constants (`MAX_STEP_PCT`, `SEND_INTERVAL_MS`, the smoothing windows, `SPIKE_GRADE_PCT`) are meant to be tuned from this feedback.
- [ ] **Step 3 (owner → builder):** Share the notes; tuning changes go in as small follow-ups before the milestone 3 plan.

---

## Interface consistency check (for the reviewer)

- `GpxPoint` (T1) → `buildRoute` (T2), `RouteLibrary` (T4), `demoRoutePoints` (T10).
- `Route`/`routeAt` (T2) → `RideEngine` (T6), `ElevationProfile` (T8), `RouteLibrary` summaries computed by `RoutePanel` (T10).
- `stepSpeed`/`PhysicsParams` (T3) → `RideEngine` (T6). `GradeSender` (T5) → `RideSession` (T7). `RideEngine`/`RideState` (T6) → `RideSession`/`RideSnapshot` (T7).
- `Settings` (T4) → `RideSession` (T7), `SettingsPanel` (T9). `selectTrainer`, `VIRTUAL_SPEED_SOURCE` (T6) → T7 and UI (T11).
- `formatDistance` and `formatElevation` (T9) → supplied by `RoutePanel` (T10) to the `ElevationProfile` props declared in T8 (`formatDistance`, `formatElevation`). `formatDuration` (T9) is used only by `RideHud` (T11); `ElevationProfile` does not show elapsed time and takes no duration prop.
- `useRouteSelection` (T10) → `RideControls` (T11). `useRideStore` (T7) → `RoutePanel` position, `LiveDashboard` speed, `TrainerControls` lock, `RideHud` (all T11).

## Decisions made in this plan (not in the spec)

Chosen by the builder:
- Only the first `<trk>` of a GPX file is ridden (its segments joined); `<rte>` is the fallback.
- Elevation despike runs on the **source geometry** (grade-outlier test on runs of up to 3 points and on the end points), then the route is resampled at uniform ≈10 m spacing, then a median(5) and a moving average(7) are applied as a second line of defence; grade is taken over ±20 m and capped at ±30%.
- The trainer follows the route grade with a slew limit of 2 points per second on top of the once-per-second, ≥ 0.3-point-change rule. A ride begins by sending 0% (retried until it succeeds), and stop or finish sends 0%.
- Physics: Crr 0.004, CdA 0.32 m², drivetrain 97.6%, air density 1.226 kg/m³, no wind, power capped at 2500 W; a step is capped at 2 s of ride time. The trainer's own resistance model is separate, so the avatar's speed will not exactly match the flywheel feel.
- Settings and routes persist in IndexedDB; routes are stored as raw GPX points and rebuilt on load.
- Manual pause is in M2 (speed drops to 0 and restarts from 0 on resume). Auto-pause, recording and surviving a reload belong to M4.
- FTP is stored in settings now but only used by workouts (M5).

Confirmed by the owner (answers to the questions raised on the first draft):
- **Speed with no ride running:** show the trainer's own speed, as in M1; physics speed replaces it once a ride starts.
- **Trainer difficulty:** 0–100%, default 100%.
- **Start without a trainer or power:** allowed, with a warning (no resistance changes / you coast).
- **Hidden tab:** the 2 s per-tick cap stands; the ride effectively pauses while the tab is hidden. No background-timer task.
- **Reload mid-ride:** losing the ride is acceptable until M4 adds recording.
- **Demo route:** keep the built-in 4 km demo route.
