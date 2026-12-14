# Recording and FIT Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Owner rule: no TDD** — implement first, then write tests that pass. Never commit a failing test.

**Goal:** Record every ride at 1 Hz with autosave, recover unfinished rides after a reload, show a ride summary and a list of past rides, and export rides as FIT files for Strava.

**Architecture:** A pure recording layer under `src/record/` (sample/lap model, recorder fed from ride snapshots, totals/NP, FIT encoder). Ride storage in IndexedDB (`rides` + append-only `rideSamples` chunks) under `src/storage/`. The ride store owns one `Recorder` per ride and autosaves it. Auto-pause lives in `RideSession` behind an option (route rides only). UI adds a summary, a Rides panel and an unfinished-ride banner.

**Tech Stack:** TypeScript 7 (`erasableSyntaxOnly`), React 19, Zustand 5, Vitest 4 + jsdom, IndexedDB (fake-indexeddb in tests), `@garmin/fitsdk` (new dependency, lazily imported).

**Spec:** `docs/superpowers/specs/2026-12-14-recording-export-design.md` (parent: `docs/superpowers/specs/2026-12-12-bike-trainer-design.md`).

## Global Constraints

- No enums / parameter properties; no TDD; `npm test`, `npm run build`, `npm run lint` (no new warnings) green before every commit; work on `main`, no push.
- One sample per **riding** second; none while paused. Missing/stale (older than `STALE_AFTER_MS` = 3000 ms) values are `null` gaps, never `0`.
- Autosave at least every **10 s**, plus on pause and finish. Storage failure never stops a ride; it shows a non-blocking warning and samples stay in memory.
- Samples stored append-only in chunks of **60** keyed `[rideId, chunkIndex]`.
- FIT: route → sport `cycling`, sub-sport `virtualActivity`, positions in semicircles (`deg × 2^31 / 180`); workout → `cycling` / `indoorCycling`, no positions, one lap per step ridden. Timer stop/start events around pauses; `totalTimerTime` excludes pauses, `totalElapsedTime` includes them.
- FIT file name `YYYY-MM-DD-HHmm-<name>.fit`, name sanitised to `[A-Za-z0-9-]` (spaces → `-`, collapse repeats, max 40 chars, fallback `ride`).
- `@garmin/fitsdk` only via dynamic `import()` inside the export path (not in the main chunk; check `npm run build` output).
- NP: 30 s rolling mean of power over riding seconds, gaps excluded from the window, mean of 4th powers, 4th root; only when ≥ 60 s of power.
- Auto-pause: route rides only, after **3 s** without fresh cadence > 0 and without fresh power > 0; auto-resume when either returns; never auto-resume a manual pause. Setting `autoPauseRoute` default `true`.

## Review Focus

1. Sensor drops for 20 s mid-ride → those samples have `null` power/HR/cadence, averages ignore them, and the FIT has no zero-power records for that span. (Tasks 1, 2, 5)
2. Reload mid-ride (ride status still `recording` in storage, last chunk partial) → banner shows; Save produces a finished ride whose samples equal what was autosaved, totals computed; Discard deletes ride and all its chunks. (Tasks 3, 6)
3. Pause/resume (manual and auto) several times → no samples during pauses, elapsed vs timer time correct, FIT has matching stop/start events. (Tasks 1, 4, 5)
4. Workout with a skipped step and stopped before the end → laps only for steps actually ridden, the skipped step's lap is short, lap totals sum to the session. (Tasks 1, 5)
5. IndexedDB write throws (quota) during a ride → ride continues, warning shown, finishing still yields a summary and export from in-memory samples. (Tasks 3, 4)

---

### Task 1: Recording model and recorder

**Files:** Create `src/record/types.ts`, `src/record/recorder.ts`; Test `src/record/recorder.test.ts`.

**Interfaces — Produces:**
```ts
// types.ts
export interface RideSample { t: number /* epoch ms */; elapsedS: number; powerW: number | null; cadenceRpm: number | null; hrBpm: number | null; speedMs: number; distanceM: number; eleM: number | null; lat: number | null; lon: number | null }
export interface RideLap { startIndex: number; startT: number; label: string }
export interface TimerEvent { t: number; kind: 'start' | 'stop' }
export interface RideMeta { id: string; name: string; mode: 'route' | 'workout'; startT: number; status: 'recording' | 'finished'; laps: RideLap[]; events: TimerEvent[]; endT: number | null }

// recorder.ts
export interface RecorderInput { nowMs: number; snapshot: RideSnapshot; cadenceRpm: number | null; hrBpm: number | null }
export class Recorder {
  constructor(meta: Omit<RideMeta, 'status' | 'laps' | 'events' | 'endT'>)
  /** Call on every published snapshot. Adds a sample each time snapshot.elapsedS crosses a whole second while riding; tracks pause/resume as timer events; starts a lap when the workout step index changes. */
  observe(input: RecorderInput): void
  finish(nowMs: number): void
  readonly meta: RideMeta
  readonly samples: readonly RideSample[]
  /** Samples not yet handed to storage; drain() returns them and marks them handed over. */
  drain(): RideSample[]
}
```
- Power = `snapshot.powerW` (already the mode's source; `null` → gap). Lat/lon only for `mode === 'route'`; `eleM` from snapshot for route, `null` for workout. Workout lap label = step label; route = one lap "Ride".

- [ ] **Step 1:** Implement. **Step 2:** Tests: 10 s of snapshots at 250 ms → 10 samples; pause 5 s → no samples, events stop/start; null power stays null (Review Focus 1); workout step index 0→1→(skip)→2 gives 3 laps with correct startIndex; route samples carry lat/lon, workout samples don't. **Step 3:** test+build+lint, commit `feat: ride recorder`.

### Task 2: Totals and NP

**Files:** Create `src/record/totals.ts`; Test `src/record/totals.test.ts`.

**Interfaces — Produces:** `export interface RideTotals { movingS: number; elapsedS: number; distanceM: number; avgPowerW: number | null; maxPowerW: number | null; npW: number | null; avgHrBpm: number | null; avgCadenceRpm: number | null; ascentM: number | null }` and `export function computeTotals(meta: RideMeta, samples: readonly RideSample[]): RideTotals` plus `export function lapTotals(meta, samples): RideTotals[]`. `movingS` = sample count; `elapsedS` = (endT ?? last t) − startT; averages ignore nulls; ascent sums positive ele deltas > 0.1 m (route only, else null); average cadence ignores 0 and null.

- [ ] **Step 1:** Implement. **Step 2:** Tests: constant 200 W for 600 s → avg 200, NP 200; 30 s on/30 s off 300/100 → NP > avg; < 60 s power → NP null; nulls excluded (Review Focus 1); lap totals sum to session movingS and distance (Review Focus 4). **Step 3:** commit `feat: ride totals and normalized power`.

### Task 3: Ride storage

**Files:** Modify `src/storage/idb.ts` (append migration: `rides` keyPath `id`; `rideSamples` with no keyPath, keys `[rideId, chunkIndex]`); Create `src/storage/rideLibrary.ts`; Test `src/storage/rideLibrary.test.ts`.

**Interfaces — Produces:**
```ts
export const SAMPLE_CHUNK = 60
export class RideLibrary {
  constructor(open: () => Promise<IDBDatabase>)
  saveMeta(meta: RideMeta): Promise<void>
  /** Appends samples after `already` stored samples (fills the last partial chunk, then new chunks). */
  appendSamples(rideId: string, already: number, samples: RideSample[]): Promise<void>
  list(): Promise<RideMeta[]>            // newest first
  load(rideId: string): Promise<{ meta: RideMeta; samples: RideSample[] } | null>
  unfinished(): Promise<RideMeta[]>
  delete(rideId: string): Promise<void>  // meta + all chunks
}
```
Follow `workoutLibrary.ts` (open factory, `StorageError`, quota message).

- [ ] **Step 1:** Implement. **Step 2:** Tests: append 25 + 50 + 7 samples → load returns 82 in order across chunk boundaries; v2 DB with routes and workouts upgrades to v3 keeping both; delete removes meta and chunks; unfinished lists only `recording`. **Step 3:** commit `feat: store rides in IndexedDB`.

### Task 4: Recording wired into rides, with autosave

**Files:** Create `src/record/autosave.ts`; Modify `src/ride/rideStore.ts`; Test `src/record/autosave.test.ts`, `src/ride/rideStore.test.ts` (new cases).

**Interfaces — Produces:**
- `export class Autosaver { constructor(lib: RideLibrary, recorder: Recorder, opts?: { intervalMs?: number /* 10000 */ }); start(): void; flush(): Promise<void>; stop(): Promise<void>; readonly error: string | null }` — writes meta + drained samples every interval and on `flush()`; on failure keeps the undrained samples for the next try and sets `error`.
- `rideStore` gains `recorder: Recorder | null`, `lastRide: { meta: RideMeta; samples: readonly RideSample[] } | null` (set on finish), `recordingWarning: string | null`. `startRide` creates Recorder (id `crypto.randomUUID()`, name = route or workout name, mode) and Autosaver; each snapshot calls `recorder.observe` with cadence/HR from `selectDisplayMetrics` (respecting staleness); pause → `flush()`; finish → `recorder.finish`, `flush()` with `status: 'finished'`, set `lastRide`.

- [ ] **Step 1:** Implement. **Step 2:** Tests: a 30 s simulated ride saves ≥ 3 times and the stored ride equals `recorder.samples`; library throwing → ride keeps going, `recordingWarning` set, `lastRide` still complete (Review Focus 5). **Step 3:** commit `feat: record rides with autosave`.

### Task 5: Auto-pause for route rides

**Files:** Modify `src/storage/settings.ts` (`autoPauseRoute: boolean`, default `true`, sanitised), `src/ride/rideSession.ts` (option + snapshot field), `src/ride/rideStore.ts`, `src/ui/SettingsPanel.tsx` (checkbox "Auto-pause route rides"); Tests: `rideSession.test.ts`, `settings.test.ts`, `SettingsPanel.test.tsx` new cases.

**Interfaces — Produces:** `RideSessionDeps.getPedalling?(): boolean` and `RideSessionDeps.autoPause?: boolean`; `RideSnapshot.pausedBy: 'user' | 'auto' | null`. Session (route program only) auto-pauses after 3 s of `getPedalling() === false` and auto-resumes when it returns `true`, only if `pausedBy === 'auto'`. Store: pedalling = fresh cadence > 0 or fresh power > 0.

- [ ] **Step 1:** Implement. **Step 2:** Tests: stop pedalling 3 s → paused `auto`; pedal → riding; manual pause not auto-resumed; workout rides never auto-pause; setting off disables; recorder sees no samples during auto-pause (Review Focus 3). **Step 3:** commit `feat: auto-pause route rides`.

### Task 6: FIT export

**Files:** `npm install @garmin/fitsdk` (dependency); Create `src/record/fitExport.ts`, `src/record/download.ts`; Test `src/record/fitExport.test.ts`.

**Interfaces — Produces:**
- `export async function encodeRideFit(meta: RideMeta, samples: readonly RideSample[]): Promise<Uint8Array>` — dynamic `import('@garmin/fitsdk')`; messages in order: fileId (type activity, manufacturer development, timeCreated), event timer start, records, timer stop/start events at pauses, laps (from `meta.laps` + `lapTotals`), session (sport/subSport per Global Constraints, totals from `computeTotals`), activity. Omit null fields from records.
- `export function fitFileName(meta: RideMeta): string`.
- `download.ts`: `export function downloadBytes(bytes: Uint8Array, fileName: string): void` (Blob + object URL + temporary `<a download>`; revoke URL).

- [ ] **Step 1:** Implement. **Step 2:** Tests decode with the SDK's `Decoder`: route ride → subSport virtualActivity, positions in semicircles within 1e-6° of the input, 1 lap; workout → indoorCycling, no `positionLat`, laps = steps ridden (Review Focus 4); two pauses → 2 stop + 3 start events, timer < elapsed (Review Focus 3); null-power seconds produce records without `power` (Review Focus 1); `decoder.checkIntegrity()` true; `fitFileName` sanitising. Build output: `@garmin/fitsdk` code is in a separate chunk. **Step 3:** commit `feat: FIT export`.

### Task 7: Summary, Rides list, unfinished-ride banner, docs

**Files:** Create `src/ui/RideSummary.tsx`, `src/ui/RideCharts.tsx`, `src/ui/RidesPanel.tsx`, `src/ui/UnfinishedRideBanner.tsx` (+ CSS); Modify `src/ui/App.tsx`, `src/ui/RideControls.tsx` ("Done" from summary resets the ride), `docs/hardware-notes.md`; Tests for each component.

- `RideSummary({ meta, samples, onDone })`: totals from `computeTotals` (unit system aware via `src/ui/units.ts`), NP and laps table, `RideCharts` (power, HR, speed; elevation for route; SVG, gaps as breaks), **Export FIT** (calls `encodeRideFit` + `downloadBytes`, shows errors), **Done**. Shown after a ride finishes (`lastRide`) and when opening a ride from the list.
- `RidesPanel`: list newest first (date, name, duration, distance), Open (summary), Export FIT, Delete (two-step button, no `window.confirm`), refreshes after a ride finishes.
- `UnfinishedRideBanner`: on app start `RideLibrary.unfinished()`; per ride "Unfinished ride from HH:MM (N min)" with **Save** (load, compute `endT` = last sample t, mark finished, open summary) and **Discard** (delete).
- `docs/hardware-notes.md`: "## Milestone 4 — Strava upload" checklist from the spec's owner hand-off.

- [ ] **Step 1:** Implement. **Step 2:** Tests: summary shows totals and calls export with the ride; Rides panel open/export/delete; banner Save → finished ride + summary, Discard → gone (Review Focus 2); recording warning visible during a ride. **Step 3:** commit `feat: ride summary, rides list and recovery`.

---

**Done when:** all tasks committed on `main`; tests, build, lint green; review + two-harness validation addressed; owner hand-off in `docs/hardware-notes.md`.
