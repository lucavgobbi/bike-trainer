# Recording and FIT Export (Milestone 4) — Design

**Status:** approved by the owner ("looks good") on 2026-12-14. **Parent spec:** `docs/superpowers/specs/2026-12-12-bike-trainer-design.md` ("Recording and export"). Built after milestone 5 (workout mode), so it covers both route and workout rides.

## Intent

Indoor rides should land on Strava like any other ride. Every ride is recorded, can be exported as a FIT file for a manual Strava upload, and is never lost to a reload or a sensor dropout.

## Goals

- **Recording:** every ride (route or workout) records one sample per second of riding: timestamp, power, cadence, heart rate, speed, distance, elevation, and lat/lon (route rides only). A missing or stale sensor is recorded as a **gap** (no value), never as zero.
- **Autosave:** the recording is saved to IndexedDB as it goes (at least every 10 s, and on pause and finish), so a reload loses at most a few seconds.
- **After a reload** with an unfinished ride stored: a banner "Unfinished ride from HH:MM (N min)" with **Save** (turns it into a normal finished ride) and **Discard**. There is **no true resume** (owner's decision): devices must be re-paired after a reload anyway.
- **Summary screen** when a ride finishes: totals — moving time, elapsed time, distance, average and max power, normalized power (NP), average heart rate, average cadence, elevation gain (route rides) — and charts of power, heart rate and speed over time (plus elevation for route rides). Buttons: **Export FIT** and **Done**.
- **Past rides:** a Rides list (date, name, duration, distance) where any saved ride can be opened (its summary), re-exported, or deleted. *(Added beyond the parent spec, approved: a ride you forget to export would otherwise be stuck.)*
- **FIT export** with `@garmin/fitsdk` (Encoder): file_id, event (timer start/stop around pauses), record messages, laps, session, activity.
  - Route rides: sport cycling, sub-sport **virtual_activity**, record messages carry lat/lon from the route, so Strava draws the map but doesn't match real segments.
  - Workout rides: sport cycling, sub-sport **indoor_cycling**, no position, **one lap per workout step** actually ridden (a skipped step ends its lap early; steps never reached produce no lap). Route rides have one lap.
  - Records are written only for riding seconds; pauses are timer stop/start events. Session `total_timer_time` excludes pauses; `total_elapsed_time` includes them.
  - File name: `YYYY-MM-DD-HHmm-<ride name>.fit` (name sanitised to letters, digits, dashes).
- **Auto-pause (route rides only):** the ride pauses when there is no pedalling for about 3 s (no fresh cadence > 0 and no fresh power > 0) and resumes by itself when pedalling resumes. A manual pause is never auto-resumed. A setting "Auto-pause route rides" (default on) turns it off. Workout rides keep the clock running (milestone 5 decision).

## Non-goals

- Resuming a ride after a reload; direct Strava upload (OAuth secret can't live in a static site); TCX/GPX export; editing or merging rides; recording a ride that was never started (live dashboard use).

## Anti-goals

- A ride is lost (reload, crash, sensor dropout, storage quota).
- Gaps recorded as zeros (drags averages down, Strava shows false drops).
- Ride data leaves the browser (the file is only downloaded locally).
- A FIT file Strava rejects or misreads (wrong timestamps, semicircles, units, or a virtual ride counted on real segments).

## Constraints

- Same stack/rules as before: TS 7 `erasableSyntaxOnly`, React 19, Zustand, Vitest; no TDD (implement, then passing tests); work on `main`, push only when asked.
- New dependency: `@garmin/fitsdk` (Garmin's official JS FIT SDK, browser-only use). Load it lazily (dynamic import) on export, so it is not in the main bundle.
- IndexedDB: a new schema step after `workouts` adds ride storage. Sample storage must be append-friendly (a 3-hour ride is ~10 800 samples; don't rewrite the whole ride every save).
- Values in FIT must use the SDK's units: timestamps as `Date`, lat/lon in semicircles (`deg × 2^31 / 180`), speed m/s, distance m, altitude m.

## Approaches

- **A. One recorder owned by the ride store, fed from the shared ride session (chosen).** The recorder observes each session snapshot plus the live sensor readings, writes a sample per riding second, and starts a new lap when the workout program's step changes. Works for both ride kinds because milestone 5 already made one session host either program. Export and the summary read only stored rides, so a recovered unfinished ride and a fresh one go through the same path.
- **B. Each program records for itself.** Duplicates sampling, gap handling and autosave in two places.
- **C. Record raw sensor packets and derive samples at export.** Most faithful, but much more data, more complex export, and the summary would have to re-derive everything.

## Decided details (my calls, approved with the design)

- **Samples are taken on the session's tick** whenever the ride's elapsed time crosses a whole second; power is the session's power for physics (workout: trainer; route: the selected source), cadence per the parent spec's preference (power meter, else trainer), heart rate from the HR strap; a value older than the existing 3 s staleness limit is a gap.
- **Laps** are recorded as `{ startIndex, startTime, label }`; route rides get a single lap.
- **NP:** 30 s rolling average of power, 4th-power mean, 4th root; computed over riding seconds; gaps excluded. Shown when at least 60 s of power exists.
- **Storage layout:** a `rides` store (one record per ride: id, name, mode, start time, status `recording` | `finished`, laps, totals once finished) and a `rideSamples` store of fixed-size chunks (e.g. 60 samples) keyed by `[rideId, chunkIndex]`, written append-only.
- **Unfinished-ride check** runs once on app start; if more than one is found (shouldn't happen), each gets its own banner entry.
- **Quota or write errors** while recording show a non-blocking warning and keep the samples in memory; the ride is never stopped because storage failed.

## Left to the builder

- Exact module layout, chart drawing (reuse the SVG approach of `WorkoutChart`/`ElevationProfile`), chunk size, autosave scheduling details, summary layout, how the Rides list is placed in the page.

## Testing

- Unit: sampling (one per riding second, gaps not zeros, pauses produce no samples), laps from step changes and skips, totals and NP, auto-pause timing, storage append/recover/delete, FIT encode then decode with `@garmin/fitsdk`'s Decoder (route: sub-sport virtual_activity, semicircle positions, one lap; workout: indoor_cycling, no positions, one lap per step; timer events around pauses; timer vs elapsed time).
- UI: unfinished-ride banner Save/Discard, summary renders totals and Export, Rides list re-export/delete.
- Owner hand-off (hardware/real services): export a real route ride and a real workout ride and upload both to Strava; check map (route only), laps, power/HR/cadence graphs, and that the route ride is not matched to real segments. Add to `docs/hardware-notes.md`.
