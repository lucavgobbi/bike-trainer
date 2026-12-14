# Workout Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Owner rule: no TDD** — every task implements first, then writes tests that pass. Never commit a failing test.

**Goal:** Ride structured workouts (built-in, edited, or imported from `.zwo`) with the trainer in ERG mode on a generated visual road.

**Architecture:** A pure workout model (types, timeline maths, `.zwo` parser, built-ins) under `src/workout/`. `RideSession` stops owning a `GradeSender` and hosts a `RideProgram` instead: `RouteProgram` (today's SIM behaviour, moved) or `WorkoutProgram` (ERG targets from the workout clock via a rate-limited `ErgSender`). Selecting a workout also selects a generated `Route` as its road, so the 3D world, physics and stage need no changes.

**Tech Stack:** TypeScript 7 (`erasableSyntaxOnly`), React 19, Zustand 5, Vitest 4 + jsdom, IndexedDB (fake-indexeddb in tests, see `src/storage/idb.test-util.ts`).

**Spec:** `docs/superpowers/specs/2026-12-13-workout-mode-design.md` (parent: `docs/superpowers/specs/2026-12-12-bike-trainer-design.md`).

## Global Constraints

- No enums, no parameter properties (`erasableSyntaxOnly`). No three.js outside `src/world/engines/**`.
- No TDD: implement, then add passing tests. `npm test` and `npm run build` green before every commit.
- Work on `main`; do not push.
- Existing route-mode tests pass unchanged except mechanical renames; `src/world/__fixtures__/retro90s-parity.json` passes **without** `-u`.
- ERG: increases limited to **50 W/s**, at most **one write per second**; decreases sent at once; targets clamped to **0–1500 W** (the trainer additionally clamps to its reported power range in `setTargetPower`).
- Pause target **50 W** (easy spin). Intensity **50–150 %** in **5 %** steps. Release = SIM **0 %** grade (`GradeSender.release`).
- `.zwo`: power values are FTP fractions; skip an element with duration ≤ 0 or > 4 h (14 400 s) or target < 0 or > 300 % FTP; reject a file with no valid steps, total > 6 h (21 600 s), or absolute watts.
- Generated road: grades within ±4 %, length = workout duration × 20 m/s + 2 000 m.
- FTP read at ride start only.
- UI must not re-render React per sensor packet: use `useThrottled` (4 Hz) as existing HUD does.

## Review Focus

1. Trainer disconnects mid-interval → workout clock holds; on reconnect the target ramps up from current trainer power (or 50 W), never a jump. (Task 7)
2. Resume after pause, leaving a free step, or intensity +, during a 300 W+ step → every ERG write rises ≤ 50 W over the previous write and writes are ≥ 1 s apart. (Tasks 5, 7)
3. A `.zwo` with garbage values (`Duration="-5"`, `Power="NaN"`, `Power="9"`, missing attributes, nested unknown tags) → those elements skipped and counted; no NaN anywhere in the resulting workout. (Task 2)
4. Rider faster than 20 m/s average (descents, sim power slider) reaches the end of the generated road → rider holds at the end; the workout continues until its last step. (Tasks 6, 7)
5. Selecting a workout (or a route) while a ride is running → the running ride keeps its own road/workout; after reset the new selection is used, and a route ride after a workout ride is plain SIM with no ERG writes. (Task 8)

---

### Task 1: Workout model, timeline and built-ins

**Files:**
- Create: `src/workout/types.ts`, `src/workout/timeline.ts`, `src/workout/builtins.ts`
- Test: `src/workout/timeline.test.ts`, `src/workout/builtins.test.ts`

**Interfaces — Produces:**
```ts
// types.ts — targets are % of FTP (75 = 75 %)
export type Step =
  | { kind: 'steady'; durationS: number; targetPct: number }
  | { kind: 'ramp'; durationS: number; fromPct: number; toPct: number }
  | { kind: 'free'; durationS: number }
export type Block = Step | { kind: 'repeat'; count: number; steps: Step[] }
export interface Workout { id: string; name: string; blocks: Block[]; builtIn?: boolean }

// timeline.ts
export interface TimelineStep { index: number; startS: number; endS: number; step: Step; label: string } // label e.g. "2/3 · Steady 90%"
export function flatten(w: Workout): TimelineStep[]        // repeats expanded in order
export function totalDurationS(w: Workout): number
export function stepAt(t: TimelineStep[], elapsedS: number): TimelineStep | null // null once elapsedS >= total
export function targetPctAt(s: TimelineStep, elapsedS: number): number | null    // null for free; ramps linear
export function validateWorkout(w: Workout): string[]      // empty = ok; messages for bad durations/targets/counts
```
- `builtins.ts`: `export const BUILT_IN_WORKOUTS: Workout[]` — ids `builtin-endurance-45`, `builtin-sweet-spot-3x10`, `builtin-vo2-5x3`, `builtin-ramp-test`, all `builtIn: true`. Ramp test: warm-up then 1-min steady steps from 50 % rising +6 % to 152 % (rider stops when done).

- [ ] **Step 1:** Implement the three files. Validation limits: step 1–14 400 s, targets 0–300, repeat count 1–50, total ≤ 21 600 s, at least one step.
- [ ] **Step 2:** Tests: `flatten` expands `repeat ×3 [steady 60 @100, steady 30 @50]` to 6 steps with contiguous start/end; `targetPctAt` on ramp 100 s 50→100 at t=25 is 62.5; `stepAt` at total returns null; `validateWorkout` flags duration 0 and target 400; every built-in validates clean and Endurance 45 totals 2 700 s.
- [ ] **Step 3:** `npm test && npm run build`, commit `feat: workout model and built-in workouts`.

### Task 2: `.zwo` import

**Files:** Create `src/workout/zwo.ts`; Test `src/workout/zwo.test.ts` (+ fixtures inline as strings).

**Interfaces — Consumes:** Task 1 types. **Produces:**
```ts
export class ZwoError extends Error {}
export interface ZwoResult { workout: Workout; ignored: number }
export function parseZwo(xml: string, id: string): ZwoResult // throws ZwoError with a user-facing message
```
- Use `DOMParser`. Name from `<name>`, else "Imported workout". Mapping: `SteadyState` (`Duration`, `Power`) → steady; `Warmup`/`Cooldown`/`Ramp` (`Duration`, `PowerLow`→`PowerHigh` in file order) → ramp; `IntervalsT` (`Repeat`, `OnDuration`, `OnPower`, `OffDuration`, `OffPower`) → repeat of two steadies; `FreeRide` (`Duration`) → free. Power × 100 → %. Any other element (text events, cadence, unknown) → ignored++.
- Reject (ZwoError): not XML / no `<workout>`, absolute-watt files (`<workout_file>` with `ftpOverride`/power attributes > 10 treated as absolute — message "This file uses absolute watts, which isn't supported"), zero valid steps, total > 6 h.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Tests: one fixture per element type with expected blocks; a Cooldown 0.75→0.45 ramps down; Review Focus 3 fixture (garbage values) → `ignored` counts them and `JSON.stringify(workout)` contains no `null`/`NaN`; empty workout and >6 h rejected with messages.
- [ ] **Step 3:** `npm test && npm run build`, commit `feat: zwo workout import`.

### Task 3: Workout storage

**Files:** Modify `src/storage/idb.ts` (append migration: `db.createObjectStore('workouts', { keyPath: 'id' })`; update the comment so M4's `rides` step comes after); Create `src/storage/workoutLibrary.ts`; Test `src/storage/workoutLibrary.test.ts`.

**Interfaces — Produces:** `export class WorkoutLibrary { constructor(db: IDBDatabase); list(): Promise<Workout[]>; get(id): Promise<Workout | null>; save(w: Workout): Promise<void>; delete(id): Promise<void> }` — refuses to save `builtIn` workouts or invalid ones (`validateWorkout`), throwing `StorageError`. Follow `routeLibrary.ts` patterns.

- [ ] **Step 1:** Implement. **Step 2:** Tests: save/list/get/delete round trip; v1 database with a stored route upgrades to v2 and the route is still there; saving a built-in throws. **Step 3:** test+build, commit `feat: store workouts in IndexedDB`.

### Task 4: Generated workout road

**Files:** Create `src/workout/road.ts`; Test `src/workout/road.test.ts`.

**Interfaces — Produces:** `export function workoutRoadPoints(seed: number, lengthM: number): GpxPoint[]` and `export function workoutRoad(w: Workout): Route` (= `buildRoute(w.name, workoutRoadPoints(hash(w.id), totalDurationS(w) * 20 + 2000))`). Follow `src/route/demo.ts` (25 m spacing, lat/lon around a fixed origin); gentle bends (heading change ≤ 2°/25 m) and rolling elevation from a seeded sum of sines.

- [ ] **Step 1:** Implement. **Step 2:** Tests: deterministic for a seed; every `route.samples[i].gradePct` within ±4; `lengthM` ≥ requested − 25. **Step 3:** test+build, commit `feat: generated workout road`.

### Task 5: ERG sender

**Files:** Create `src/ride/ergSender.ts`; Test `src/ride/ergSender.test.ts`.

**Interfaces — Consumes:** `TrainerDevice` (`setTargetPower`, `setSimulation`), `GradeSender` (for `release`). **Produces:**
```ts
export const ERG_MAX_RISE_W_PER_S = 50
export const ERG_SEND_INTERVAL_MS = 1000
export const ERG_EASY_W = 50
export const ERG_MAX_W = 1500
export class ErgSender {
  constructor(trainer: TrainerDevice)
  /** Set where the next rise starts from (current trainer power, else ERG_EASY_W). Call on ride start, resume, leaving free, reconnect. */
  rebase(fromW: number | null): void
  update(targetW: number, nowMs: number): void   // clamps 0..ERG_MAX_W; rise limited; falls immediate; ≤1 write/s except falls
  free(): Promise<void>                           // SIM 0 % (free-ride step); next update ramps via rebase
  release(): Promise<void>                        // SIM 0 %, end of ride
  readonly lastSentW: number | null
}
```
Rounded to 1 W; skip writes when the rounded value is unchanged.

- [ ] **Step 1:** Implement. **Step 2:** Tests with a fake trainer recording writes + times: from rebase(null) to 300 W writes 100,150,200,250,300 at 1 s spacing (first write = 50+50); drop 300→50 sent immediately; 5000 clamps to 1500; NaN target ignored; Review Focus 2 property test over random target sequences: every rise ≤ 50 W and rises ≥ 1000 ms apart. **Step 3:** test+build, commit `feat: rate-limited ERG sender`.

### Task 6: Ride programs (refactor, route behaviour unchanged)

**Files:** Create `src/ride/program.ts`, `src/ride/routeProgram.ts`; Modify `src/ride/rideSession.ts`, `src/ride/rideEngine.ts`, `src/ride/rideStore.ts`; Tests: existing `rideSession.test.ts`, `rideEngine.test.ts`, `rideStore.test.ts` (mechanical updates only) + `src/ride/routeProgram.test.ts`.

**Interfaces — Produces:**
```ts
// program.ts
export interface ProgramTick { nowMs: number; dtS: number; state: RideState; trainer: TrainerDevice | null; trainerPowerW: number | null; settings: Settings }
export interface RideProgram {
  readonly mode: RideMode                // 'route' | 'workout' (from src/state/metrics)
  readonly road: Route
  readonly holdAtEnd: boolean            // false for route, true for workout
  start(t: ProgramTick): Promise<void>
  tick(t: ProgramTick): void             // drives the trainer
  pause(): Promise<void>; resume(t: ProgramTick): void
  finished(state: RideState): boolean
  release(): Promise<void>
  snapshotPart(): ProgramSnapshot
}
export type ProgramSnapshot =
  | { mode: 'route'; trainerGradePct: number | null; hasTrainer: boolean }
  | { mode: 'workout'; hasTrainer: boolean; workout: WorkoutSnapshot } // WorkoutSnapshot defined in Task 7
```
- `RideEngine` constructor gains `opts?: { holdAtEnd?: boolean }`: when true, distance clamps at `lengthM` and `finished` stays false.
- `RideSnapshot` becomes `RideState & { status; endReason: 'route-end' | 'workout-end' | 'stopped' | null; powerW; mode: RideMode } & ProgramSnapshot`-compatible: keep `trainerGradePct` and `hasTrainer` at top level for route (no renames in route UI), add optional `workout?: WorkoutSnapshot`.
- `RideSessionDeps` replaces `route` with `program: RideProgram`; `getPowerW` stays (store picks the source by program mode). `rideStore.startRide(route)` builds a `RouteProgram` — its public signature is unchanged in this task.

- [ ] **Step 1:** Move all `GradeSender` use into `RouteProgram`; session calls program hooks at the same points as today. **Step 2:** Run the existing ride tests unchanged → green; add `routeProgram.test.ts` (sends grade × difficulty, releases on pause/finish) and a `rideEngine` test for `holdAtEnd` (Review Focus 4: distance clamps, never finishes). Parity test still passes without `-u`. **Step 3:** test+build, commit `refactor: ride session hosts a ride program`.

### Task 7: Workout program

**Files:** Create `src/ride/workoutProgram.ts`; Test `src/ride/workoutProgram.test.ts`, plus a workout case in `src/ride/rideSession.test.ts`.

**Interfaces — Consumes:** Tasks 1, 4, 5, 6. **Produces:**
```ts
export interface WorkoutSnapshot {
  workout: Workout; timeline: TimelineStep[]; totalS: number
  clockS: number                          // workout clock (holds on pause and while trainer missing)
  step: TimelineStep | null; next: TimelineStep | null; stepLeftS: number
  targetW: number | null                  // null on free steps
  intensityPct: number                    // 100 default
  ftpW: number                            // captured at start
  trace: Float32Array; traceLen: number   // actual power per workout second (NaN = no data); same array mutated, length = ceil(totalS)
  waitingForTrainer: boolean
}
export class WorkoutProgram implements RideProgram {
  constructor(workout: Workout, road: Route)
  skipStep(): void                        // clock jumps to current step end
  setIntensity(pct: number): void         // clamped 50..150, rounded to 5
}
```
- Clock advances by `dtS` only while riding **and** a trainer is attached; on trainer return → `ErgSender.rebase(trainerPowerW)`. Target W = round(targetPct × ftpW × intensity / 10 000). Free step → `ErgSender.free()` once; leaving it → rebase. Pause → send 50 W at once; resume → rebase. `finished` when clock ≥ totalS (`endReason 'workout-end'`). `release()` → `ErgSender.release()`.

- [ ] **Step 1:** Implement. **Step 2:** Tests (fake trainer, fake clock): targets follow steps × FTP; ramp re-sent ≈ 1/s; skip moves to next step; intensity 110 scales ramps both ends; Review Focus 1 (trainer null for 10 s → clock unchanged, then ramp from 50 W); Review Focus 2 via session (pause/resume at 320 W); finishes at last step and releases to SIM 0 %; trace filled once per second. **Step 3:** test+build, commit `feat: workout program drives ERG`.

### Task 8: Selection and ride store

**Files:** Modify `src/route/selection.ts`, `src/ride/rideStore.ts`, `src/ui/RideControls.tsx`, `src/ui/RoutePanel.tsx`, `src/ui/RideHud.tsx`; Tests: their existing tests + new cases.

**Interfaces — Produces:**
- `useRouteSelection` state becomes `{ route: Route | null; workout: Workout | null; select(route: Route | null): void; selectWorkout(w: Workout | null): void }`. `selectWorkout(w)` sets `workout = w` and `route = workoutRoad(w)`; `select(route)` clears `workout`. (WorldStage keeps reading `route` and needs no change.)
- `rideStore`: `route` stays; add `workout: Workout | null`; `startRide(route: Route, workout?: Workout | null)` builds `WorkoutProgram` (with a structured-clone copy of the workout) or `RouteProgram`; add `skipStep()`, `setIntensity(pct)`; `currentPower()` passes the session's mode (`'workout'` → trainer power).
- `RideControls`: starts with the selected workout when present; in workout mode shows Skip step and Intensity −/+ (with %), and replaces the "resistance won't follow the route" warning with "No trainer connected: the workout clock waits for it".
- `RoutePanel`/`RideHud`: in workout mode hide the elevation profile, Grade and Trainer grade tiles, and the "x of y km" line.

- [ ] **Step 1:** Implement. **Step 2:** Tests: Review Focus 5 (select workout during a route ride → ride keeps its route, its program mode stays 'route' and no `setTargetPower` calls; after reset, start uses the workout); select route clears workout; workout mode uses trainer power even with a power meter attached; controls render Skip/Intensity only in workout mode. **Step 3:** test+build, commit `feat: ride a selected workout`.

### Task 9: Workouts panel, editor and chart

**Files:** Create `src/ui/WorkoutPanel.tsx`, `src/ui/WorkoutEditor.tsx`, `src/ui/WorkoutChart.tsx`, `src/ui/WorkoutPanel.css`; Modify `src/ui/App.tsx` (panel after `RoutePanel`), `src/ui/SettingsPanel.tsx` (FTP note → "FTP sets workout targets."); Tests: `WorkoutPanel.test.tsx`, `WorkoutEditor.test.tsx`, `WorkoutChart.test.tsx`.

**Interfaces — Consumes:** Tasks 1–3, 8. **Produces:** `WorkoutChart({ timeline, totalS, ftpW, trace?, traceLen?, nowS? })` — SVG: target blocks (ramps as trapezoids, free steps hatched/grey), optional actual-power polyline and a "now" line; y scale 0..max(150 %, max target).
- Panel: built-ins + saved list (name, duration, mini chart), Select, Edit (saved) / Duplicate (built-in), Delete (saved, with confirm button state — no `window.confirm`), New workout, Import .zwo (file input; shows `ZwoError` message or "Imported · ignored N elements"). Disabled while a ride is riding/paused.
- Editor: name; add Steady / Ramp / Free / Repeat; per step duration (mm:ss) and % FTP with "= N W" from current FTP; up/down + drag reorder; delete; steps inside a repeat; live `WorkoutChart`; total duration; Save disabled with `validateWorkout` messages shown; Cancel.

- [ ] **Step 1:** Implement. **Step 2:** Tests: import a valid and an invalid zwo file (messages); duplicate a built-in → editable copy saved; editor add/reorder (buttons)/delete, repeat with 2 children, validation blocks save; chart renders one shape per flattened step and the trace polyline when given. **Step 3:** test+build, commit `feat: workouts panel and editor`.

### Task 10: Workout HUD and hand-off docs

**Files:** Create `src/ui/WorkoutHud.tsx`; Modify `src/ui/App.tsx` (render `WorkoutHud` as a `WorldStage` child next to `RideHud`; it renders nothing unless `snapshot.workout` exists), `docs/hardware-notes.md`; Test `src/ui/WorkoutHud.test.tsx`.

- HUD (throttled 4 Hz via `useThrottled`): current step label, target "N W · P %", step time left (m:ss), next step label, total time left, intensity %, "Waiting for trainer…" when `waitingForTrainer`, and `WorkoutChart` with trace and now line. Must pass the existing HUD contrast test helpers (`src/ui/contrast.ts`).
- `docs/hardware-notes.md`: "## Milestone 5 — ERG workout on the KICKR CORE 2" checklist: targets hold within ±5 W at steady cadence; step up is smooth (≤ 50 W/s); pause drops to easy spin; skip and intensity work; unplugging/turning off the trainer holds the clock and recovers; end returns to flat-road feel; `.zwo` import of a real Zwift file.

- [ ] **Step 1:** Implement. **Step 2:** Tests: renders step/target/time left/next from a snapshot fixture; hidden in route mode; "Waiting for trainer" shown. **Step 3:** test+build, commit `feat: workout HUD`.

---

**Done when:** all tasks committed on `main`, `npm test` and `npm run build` green, parity passes without `-u`, final cross-harness review addressed, owner hand-off listed in `docs/hardware-notes.md`.
