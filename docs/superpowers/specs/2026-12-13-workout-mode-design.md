# Workout Mode (Milestone 5) — Design

**Status:** draft for owner review. **Date:** 2026-12-13. **Parent spec:** `docs/superpowers/specs/2026-12-12-bike-trainer-design.md` (section "Workout mode").

## Intent

The owner wants to do structured training on the KICKR CORE 2 from this app, not only ride GPX routes. A workout is a list of power steps (relative to FTP). The trainer holds each target in ERG mode while the avatar rides a gentle, purely visual road in the 3D world. Recording and FIT export (milestone 4) come **right after** this milestone, so this design must leave a clean place for them, but does not build them.

## Goals

- **Pick a workout:** a Workouts panel next to the route picker lists built-in workouts, the user's saved workouts, and an **Import .zwo** button. Each entry shows a small chart of its steps. Choosing a workout makes it the thing to ride; choosing a route switches back to route mode. Exactly one of them is selected at a time.
- **Built-in workouts** (four, my call on content): *Endurance 45* (Z2 steady with warm-up/cool-down), *Sweet Spot 3×10*, *VO2 Max 5×3*, *Ramp Test* (1-minute steps +6% FTP until the rider stops). Built-ins are read-only; "Duplicate" makes an editable copy.
- **Editor:** name; add a steady step (duration + target), a ramp (duration + start/end target), or a repeat block (N × a list of steady/ramp steps; one level of nesting); reorder (drag, plus up/down buttons for keyboard users), delete; targets typed as % FTP with the watts shown next to them; a live chart of the whole workout; total duration shown. Saved to IndexedDB.
- **.zwo import:** parse Zwift workout XML in the browser: `SteadyState`, `Warmup`, `Cooldown` and `Ramp` (as ramps), `IntervalsT` (as a repeat block of on/off), `FreeRide` (as a steady step with **no ERG target**: the trainer is released and the rider rides free). Text events, cadence targets and unknown elements are ignored with a short "ignored N elements" note. Imported workouts become normal saved workouts.
- **ERG player** (workout ride):
  - Power for physics and display always comes from the **trainer** (parent spec decision).
  - The trainer is put in ERG mode with Set Target Power. Target = step % × FTP × intensity, rounded to 1 W.
  - **Gradual changes (anti-goal guard):** the watts actually sent move toward the target at most **50 W per second**, and at most one write per second. Ramp steps are re-sent about once per second as they climb. A target is clamped to 0–1500 W and to the trainer's supported power range when it reports one.
  - **Intensity** −/+ buttons change all targets by 5% steps (50%–150%), applied gradually.
  - **Skip step** jumps to the next step (after a repeat's last step, to what follows the repeat).
  - **Pause:** the workout clock stops; the ERG target drops to a low **easy-spin value (50 W)** so the rider is never fighting resistance while stopped. Resume ramps back up through the same 50 W/s limit.
  - **No auto-pause** in workout mode: the clock keeps running when the rider stops pedalling (matches TrainerRoad/Zwift behaviour; the rider pauses manually).
  - The workout **ends** when the last step finishes, or when the user stops it. At the end the trainer is released (target 0 / control released), same as route mode releases grade.
  - FTP is read when the ride starts; changing FTP mid-ride does not change targets (avoids a surprise jump).
- **HUD in workout mode:** current step (name/type and its target in W and % FTP), time left in the step, next step, total time left, intensity %, and a workout chart with the target drawn as blocks and **actual power** drawn over it as a line, with a marker at "now". Grade tiles are hidden in workout mode; speed, distance, cadence, HR, power and elapsed time stay.
- **Road:** a procedurally generated, gently rolling road (grades within ±4%, gentle bends), long enough for the whole workout. It is rendered by whatever graphics engine and theme the user has chosen. Hills are visual only and **never** change resistance.

## Non-goals

- Recording, autosave, ride summary and FIT export (milestone 4, the very next milestone).
- Power match (correcting ERG from the power meter), cadence targets, text events, heart-rate-based workouts.
- Workout library sharing, training plans, calendars.
- Exporting workouts back to `.zwo`.

## Anti-goals

- The trainer jumps to a punishing resistance: a bad import, a huge target, a step change or resume slamming from easy to 120% FTP. Guarded by clamping and the 50 W/s rate limit.
- Route mode changes behaviour. Every existing route-mode test must still pass unchanged (except for mechanical renames), and the 90s parity fixture must still pass without `-u`.
- A malformed `.zwo` file crashes the app or produces a workout with NaN/negative durations or targets.

## Constraints

- Same stack and rules as the rest of the app: TypeScript 7 with `erasableSyntaxOnly` (no enums, no parameter properties), React 19, Zustand, Vitest; three.js only inside engines; no per-frame allocations in the world core/engines.
- Owner rule: **no TDD**. Implement first, then write passing tests; never commit failing tests.
- Work directly on `main`; push only when the owner asks.
- Everything stays in the browser (IndexedDB). A new IndexedDB schema step adds a `workouts` store; milestone 4 will append its own `rides` step after it.
- The trainer is controlled through the existing `TrainerDevice.setTargetPower` / control-release paths (already used by the manual ERG box).

## Approaches considered

- **A. One ride session that hosts either kind of ride through a small "program" plug-in.** *(Chosen by the owner.)* The parts that differ — what drives the trainer and when the ride ends — become a program: a *route program* (grade from position → SIM grade, ends at route end) and a *workout program* (target from elapsed time → ERG watts, ends at the last step). Physics, the timer, pause/stop, the ride store, the HUD frame and the 3D world stay shared. Trade-off: it touches working route-mode code, so route tests must prove nothing changed. Chosen because recording/export (next milestone) can then hook in once for both ride kinds.
- **B. A separate workout session, store and HUD beside the route ones.** Safer for route mode today, but duplicates physics, pause logic and timers, and recording would need wiring twice.
- **C. Treat a workout as a fake route.** Quickest, but a workout is timed, not measured by distance: the ride would end at the wrong moment and laps/export would fight it.

## How it fits together (decided)

- **Ride program:** `RideSession` stops owning a `GradeSender` directly and instead takes a program with roughly these duties: provide the road the rider moves along; given elapsed ride time, distance and now, update the trainer (SIM grade or ERG watts) through its own rate-limited sender; say whether the ride is finished; release the trainer on pause/finish; and contribute its own part of the snapshot (route: trainer grade; workout: step index, step time left, target W, intensity, etc.). The exact interface is left to the plan.
- **The road in workout mode** is a generated `Route` built the same way the demo route is (a seeded point generator → the existing route builder), so profile, physics and the 3D world need no changes. The ride engine's "finished at route end" must not end a workout: the generated road is long enough for the workout at a generous speed (duration × 20 m/s plus margin), and in workout mode reaching the end of the road just holds the rider there rather than finishing the ride.
- **Physics in workout mode:** speed uses the same model with the trainer's power **and the visual road's grade**, so the avatar slows on the visual hills and speeds up downhill like a real ride. *(My call: it looks natural, and resistance is still unaffected.)*
- **Workout model:** a plain data structure (steps: steady/ramp/repeat/free) plus pure functions: flatten to a timeline, total duration, target at time t, step at time t, next step. All framework-free and unit-tested.
- **Selection:** the existing route selection becomes "what to ride": a route or a workout. Ride controls start whichever is selected.
- **Power source:** the existing metrics selector already supports a workout mode that uses trainer power; the ride store passes the real mode instead of the hard-coded `'route'`.

## Trainer and ERG details (settled after the builder check; my calls unless marked)

- **Release** (end of workout, stop): switch the trainer back to SIM at 0% grade — the same flat-road feel route mode leaves behind (`GradeSender.release`). Not ERG 0 W.
- **FreeRide steps:** trainer in SIM at 0% (rides like a flat road). Leaving a free step back into ERG ramps up like a resume (below).
- **Rate limit:** applies to **increases only**, at most 50 W/s. Decreases (step down, pause to 50 W, intensity down) are sent at once. The limit is applied to the already-clamped target. The first ERG write of a ride, and the first after a pause or a free step, ramps up from the trainer's current measured power if it has one, else from 50 W.
- **Intensity** scales every ERG target live, including both ends of a ramp; it does not apply to free steps.
- **Engine finish:** the ride engine may gain an option (off by default, so route mode is unchanged) to hold at the end of the road instead of finishing.
- **FTP** always has a value (setting defaults to 200 W, range 50–600 W); no refusal to start.
- **.zwo rules:** Zwift power values are fractions of FTP (0.75 = 75%). `Warmup`/`Cooldown`/`Ramp` use `PowerLow` → `PowerHigh` in file order (so a Cooldown written high→low ramps down). `IntervalsT` maps `Repeat`, `OnDuration`/`OnPower`, `OffDuration`/`OffPower` to a repeat block of two steady steps. Absolute-watt files are not supported (rejected with a message). A malformed or out-of-range element (duration ≤ 0 or > 4 h, target < 0 or > 300% FTP) is **skipped** and counted in the "ignored N elements" note; a file with no valid steps, or total duration > 6 h, is rejected.
- **Storage:** a `workouts` IndexedDB store, keyPath `id`, one whole record per workout. Built-ins live in code, not in the store.
- **Trainer drop mid-workout** *(owner's decision)*: the workout clock holds while the trainer is disconnected and resumes when it reconnects, ramping back up to the target like a resume. Any power meter is ignored for power in workout mode.
- **Selection** is not persisted across reloads (same as routes today). Starting a ride takes a copy of the workout, so editing or deleting it mid-ride does not affect the running ride.

## Left to the builder

- Exact program interface and file layout; how the snapshot type is split between shared and per-program fields.
- Chart drawing technique (SVG is fine; must not re-render React on every sensor packet — reuse the 4 Hz throttling pattern).
- Exact seeded road generator parameters (within: gentle, ±4%, bends the world handles).
- Exact built-in workout step lists, within the names and intents above.
- Editor layout details, within the behaviours listed.

## Testing

- Pure unit tests: workout timeline maths (steady/ramp/repeat/free, skip, totals), `.zwo` parser (fixtures for each element type, malformed files, absurd values), ERG sender (rate limit, clamps, pause/resume, intensity), road generator (deterministic, grade bounds, length).
- Ride session tests with a fake trainer: a workout ride sends ERG targets at the right times and never jumps more than the limit; ends at the last step; releases the trainer. Existing route session tests pass unchanged.
- UI tests: workouts panel, editor (add/reorder/delete/repeat, validation), import error messages, workout HUD.
- Owner hand-off (hardware): ride an ERG workout on the KICKR CORE 2 and confirm targets hold, step changes are smooth, pause drops to easy spin, and the end releases the trainer. Add this to `docs/hardware-notes.md`.
