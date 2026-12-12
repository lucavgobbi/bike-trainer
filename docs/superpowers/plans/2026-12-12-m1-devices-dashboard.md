# Milestone 1: Devices + Live Dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Owner preference — no TDD.** Each task is: implement → write tests → run them, they pass → commit. Never write a failing test first, and never commit failing tests.

**Goal:** A static web app that pairs a KICKR CORE 2 (FTMS), a 4iiii power meter (Cycling Power) and a TICKR (Heart Rate) — or simulated versions of each — shows live numbers with their source device, lets the user send a manual grade (SIM) or target power (ERG), and shows raw Bluetooth bytes in an inspector.

**Architecture:** Protocol codecs are pure TypeScript functions over `DataView`/`Uint8Array` (no Web Bluetooth imports), so they're unit-testable with byte fixtures. Device classes wrap Web Bluetooth (or a simulator) behind one `Device`/`TrainerDevice` interface and push readings into a Zustand store. React reads the store at a capped rate (4 Hz) and never re-renders per packet.

**Tech Stack:** Vite 8, React + TypeScript (strict), Zustand 5, Vitest 4 + jsdom + @testing-library/react, `@types/web-bluetooth`. npm. Node 24.

**Spec:** `docs/superpowers/specs/2026-12-12-bike-trainer-design.md` (sections: Devices and protocols, Anti-goals, Constraints, Milestones §1, Risks).

**Why only milestone 1:** The spec's biggest risk (does the KICKR CORE 2 accept FTMS control?) is answered at the end of this milestone, on the owner's hardware. Milestone 2+ plans are written after that hand-off, so they build on what the hardware actually does.

## Global Constraints

- Static site only, no server code; deployable to GitHub Pages at `/bike-trainer/` (Vite `base: '/bike-trainer/'`). Dev server still runs at `http://localhost:5173/bike-trainer/`.
- Web Bluetooth requires a secure context (HTTPS or `localhost`) and a user click to pair. Chromium only. Other browsers must still load the app, show a clear notice, and allow simulated devices.
- All protocol parsing/encoding is hand-written with short comments citing the field layout from the Bluetooth spec. No BLE/FTMS libraries.
- Every displayed metric shows its source device (e.g. "Power · KICKR CORE 2").
- Power source rules: in **workout (ERG)** mode, power always comes from the trainer. In **route (SIM)** mode, it comes from the user's preferred source (power meter by default), falling back to the other source if the preferred one is stale. Cadence comes from the power meter if it reports cadence, otherwise from the trainer.
- Safety: grades sent to the trainer are clamped to **−10% … +20%**. Target power is clamped to the trainer's Supported Power Range (default **0–1500 W** if unknown).
- A value with no fresh reading for **3000 ms** displays as "—", never as 0 or a stale number.
- No user data leaves the browser.

## Review Focus

1. **Browser without Web Bluetooth (Safari, Firefox)** → the app loads, shows "Bluetooth pairing needs Chrome or Edge", and simulated devices still work. Test in Task 9.
2. **Sensor drops mid-session** → status shows "reconnecting", its values go to "—" after 3 s, power falls back to the other source in route mode, and it reconnects with backoff. Tests in Tasks 5 and 8.
3. **Trainer rejects or ignores a control command** (result "control not permitted", or no response) → the error is surfaced, and the command queue doesn't deadlock. Test in Task 5.
4. **Crank counters roll over, or the rider stops pedalling** → no cadence spike, and cadence goes to 0 after 2 s without a new crank event. Test in Task 4.
5. **Out-of-range manual input** (grade 40%, 2500 W) → clamped before it reaches the trainer. Test in Task 5.

---

## File Structure

```
index.html
vite.config.ts                 # base '/bike-trainer/', vitest config (jsdom)
.github/workflows/deploy.yml   # GitHub Pages deploy on push to main
src/
  main.tsx
  util/
    emitter.ts                 # tiny typed event emitter
    bytes.ts                   # toHex, ByteReader (cursor over DataView)
  ble/
    uuids.ts                   # service + characteristic UUIDs
    ftms.ts                    # FTMS parse/encode
    cyclingPower.ts            # Cycling Power Measurement parse + CadenceCalculator
    heartRate.ts               # Heart Rate Measurement parse
    byteLog.ts                 # ring buffer of in/out packets
    controlPointQueue.ts       # one-at-a-time FTMS control point writes
    reconnector.ts             # reconnect with backoff
    safety.ts                  # clampGrade, clampTargetPower
    availability.ts            # isWebBluetoothAvailable
  devices/
    types.ts                   # Device, TrainerDevice, SensorReading, ...
    bleTrainer.ts
    blePowerMeter.ts
    bleHeartRate.ts
    sim/
      simRider.ts              # shared rider state the simulators read
      simTrainer.ts
      simPowerMeter.ts
      simHeartRate.ts
  state/
    liveStore.ts               # Zustand store
    metrics.ts                 # selectDisplayMetrics (source rules, staleness)
    useThrottled.ts            # 4 Hz store subscription hook
  ui/
    App.tsx
    BrowserNotice.tsx
    DevicePanel.tsx
    MetricTile.tsx
    LiveDashboard.tsx
    TrainerControls.tsx
    SimControls.tsx
    ByteInspector.tsx
test/
  fakeGatt.ts                  # fake BluetoothDevice/GATT for device tests
docs/hardware-notes.md         # filled in by the owner in Task 10
```

Tests live next to the code as `*.test.ts(x)`.

---

### Task 1: Project scaffold and Pages deploy

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `src/main.tsx`, `src/ui/App.tsx`, `.github/workflows/deploy.yml`, `README.md`, `src/ui/App.test.tsx`

- [ ] **Step 1: Scaffold.** `npm create vite@latest . -- --template react-ts` (in the existing repo; keep `.gitignore` and `docs/`). Add deps: `zustand`. Dev deps: `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@types/web-bluetooth`. Remove template demo assets.
- [ ] **Step 2: Configure.** `vite.config.ts`: `base: '/bike-trainer/'`, `test: { environment: 'jsdom', setupFiles: ['src/test-setup.ts'] }` (setup imports `@testing-library/jest-dom/vitest`). `tsconfig.app.json`: `strict: true`, add `"types": ["web-bluetooth"]`. Scripts: `dev`, `build` (`tsc -b && vite build`), `test` (`vitest run`), `preview`.
- [ ] **Step 3: Minimal `App`** rendering an `<h1>Bike Trainer</h1>`.
- [ ] **Step 4: Deploy workflow.** `.github/workflows/deploy.yml`: on push to `main` → `actions/checkout`, `actions/setup-node` (node 24, npm cache), `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` (path `dist`), `actions/deploy-pages`. Permissions `pages: write`, `id-token: write`.
- [ ] **Step 5: README** — what it is, `npm run dev`, open in Chrome at `http://localhost:5173/bike-trainer/`, the "close the Wahoo app first" note.
- [ ] **Step 6: Test.** `App.test.tsx`: renders, `getByRole('heading', { name: 'Bike Trainer' })` is in the document.
- [ ] **Step 7: Verify.** `npm test` → 1 passed. `npm run build` → exits 0, `dist/index.html` references assets under `/bike-trainer/assets/`.
- [ ] **Step 8: Commit** `chore: scaffold Vite + React + TS app with Pages deploy`.

---

### Task 2: Utilities — emitter, bytes, byte log

**Files:**
- Create: `src/util/emitter.ts`, `src/util/bytes.ts`, `src/ble/byteLog.ts` + tests

**Interfaces — Produces:**
- `class Emitter<T> { on(cb: (v: T) => void): () => void; emit(v: T): void }`
- `toHex(bytes: Uint8Array | DataView): string` → `"44 00 F6 09"` (uppercase, space-separated)
- `class ByteReader { constructor(view: DataView); offset: number; u8(); u16(); s16(); u24(); u32(); skip(n: number); remaining(): number }` — all little-endian, each advances `offset`.
- `interface ByteLogEntry { t: number; device: string; direction: 'in' | 'out'; characteristic: string; hex: string; decoded?: string }`
- `class ByteLog { constructor(capacity = 500); add(e: ByteLogEntry): void; entries(): ByteLogEntry[] /* oldest first */; clear(): void; onChange(cb): () => void }`

- [ ] **Step 1: Implement** the three modules.
- [ ] **Step 2: Tests:**
  - `toHex(new Uint8Array([0x44,0x00,0xf6,0x09]))` === `"44 00 F6 09"`
  - `ByteReader` over `[0xD4,0xFE, 0xD2,0x04,0x00]`: `s16()` === −300, `u24()` === 1234, `remaining()` === 0
  - `ByteLog(3)` after adding 5 entries → `entries()` has the last 3, oldest first
  - `Emitter`: unsubscribe stops delivery
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add emitter, byte helpers and byte log`.

---

### Task 3: FTMS codec

**Files:**
- Create: `src/ble/uuids.ts`, `src/ble/ftms.ts`, `src/ble/ftms.test.ts`

**Interfaces — Produces:**
- `uuids.ts`: `FTMS_SERVICE = 0x1826`, `INDOOR_BIKE_DATA = 0x2ad2`, `FTMS_CONTROL_POINT = 0x2ad9`, `FTMS_STATUS = 0x2ada`, `FTMS_FEATURE = 0x2acc`, `SUPPORTED_POWER_RANGE = 0x2ad8`, `CYCLING_POWER_SERVICE = 0x1818`, `CYCLING_POWER_MEASUREMENT = 0x2a63`, `HEART_RATE_SERVICE = 0x180d`, `HEART_RATE_MEASUREMENT = 0x2a37`, and `characteristicName(uuid: number): string` for the byte log.
- `interface IndoorBikeData { speedKmh?: number; cadence?: number; totalDistanceM?: number; resistance?: number; power?: number; heartRate?: number; elapsedS?: number }`
- `parseIndoorBikeData(view: DataView): IndoorBikeData`
- `interface FtmsFeatures { cadenceSupported: boolean; powerMeasurementSupported: boolean; ergSupported: boolean; simSupported: boolean }`
- `parseFtmsFeature(view: DataView): FtmsFeatures`
- `interface PowerRange { min: number; max: number; increment: number }`, `parseSupportedPowerRange(view: DataView): PowerRange`
- Encoders returning `Uint8Array`: `encodeRequestControl()`, `encodeStartOrResume()`, `encodeSetTargetPower(watts: number)`, `encodeSetSimulation(p: { gradePercent: number; windSpeedMs?: number; crr?: number; cw?: number })` (defaults: wind 0, crr 0.004, cw 0.51)
- `type ControlResult = 'success' | 'notSupported' | 'invalidParameter' | 'failed' | 'controlNotPermitted' | 'unknown'`
- `interface ControlPointResponse { requestOpCode: number; result: ControlResult }`, `parseControlPointResponse(view: DataView): ControlPointResponse | null` (null if byte 0 ≠ 0x80)
- `OP = { requestControl: 0x00, setTargetPower: 0x05, startOrResume: 0x07, setSimulation: 0x11 }`

**Field layout (Indoor Bike Data, flags = uint16 LE), in order:** bit0 *More Data* — when **0**, Instantaneous Speed uint16 (0.01 km/h) is present; bit1 Avg Speed u16; bit2 Inst. Cadence u16 (0.5 rpm); bit3 Avg Cadence u16; bit4 Total Distance u24 (m); bit5 Resistance s16; bit6 Inst. Power s16 (W); bit7 Avg Power s16; bit8 Expended Energy (u16 + u16 + u8); bit9 Heart Rate u8; bit10 MET u8; bit11 Elapsed Time u16 (s); bit12 Remaining Time u16. Skip fields that aren't returned.

**Feature:** two u32 LE — machine features (bit1 cadence, bit14 power measurement), then target-setting features (bit3 power target → ERG, bit13 indoor bike simulation → SIM).

**Set Simulation (0x11) params:** wind s16 (0.001 m/s), grade s16 (0.01 %), crr u8 (0.0001), cw u8 (0.01 kg/m). Round each to the nearest unit.

**Response:** `[0x80, requestOpCode, result]`, result 0x01 success, 0x02 notSupported, 0x03 invalidParameter, 0x04 failed, 0x05 controlNotPermitted.

- [ ] **Step 1: Implement** `uuids.ts` and `ftms.ts` using `ByteReader`, with a short comment above each parser giving the field layout.
- [ ] **Step 2: Tests (`ftms.test.ts`):**
  - `parseIndoorBikeData([0x44,0x00, 0xF6,0x09, 0xB4,0x00, 0xFA,0x00])` → `{ speedKmh: 25.5, cadence: 90, power: 250 }`
  - `parseIndoorBikeData([0x55,0x00, 0xA0,0x00, 0xD2,0x04,0x00, 0xC8,0x00])` → `{ cadence: 80, totalDistanceM: 1234, power: 200 }`, `speedKmh` undefined
  - `parseIndoorBikeData([0x65,0x02, 0xA0,0x00, 0x0A,0x00, 0xC8,0x00, 0x8C])` → `{ cadence: 80, resistance: 10, power: 200, heartRate: 140 }`
  - `parseFtmsFeature([0x02,0x40,0x00,0x00, 0x08,0x20,0x00,0x00])` → all four `true`. `parseFtmsFeature([0,0,0,0, 0,0,0,0])` → all `false`.
  - `parseSupportedPowerRange([0x00,0x00, 0xD0,0x07, 0x01,0x00])` → `{ min: 0, max: 2000, increment: 1 }`
  - `encodeRequestControl()` → `[0x00]`; `encodeStartOrResume()` → `[0x07]`; `encodeSetTargetPower(250)` → `[0x05, 0xFA, 0x00]`
  - `encodeSetSimulation({ gradePercent: 5.5 })` → `[0x11, 0x00,0x00, 0x26,0x02, 0x28, 0x33]`
  - `encodeSetSimulation({ gradePercent: -3 })` bytes 3–4 → `[0xD4, 0xFE]`
  - `parseControlPointResponse([0x80,0x05,0x01])` → `{ requestOpCode: 5, result: 'success' }`; `[0x80,0x00,0x05]` → `controlNotPermitted`; `[0x01,0x00]` → `null`
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add FTMS codec`.

---

### Task 4: Cycling Power + Heart Rate codecs, cadence from crank revolutions

**Files:**
- Create: `src/ble/cyclingPower.ts`, `src/ble/heartRate.ts` + tests

**Interfaces — Produces:**
- `interface CyclingPowerMeasurement { power: number; crank?: { revs: number; eventTime: number } }`
- `parseCyclingPowerMeasurement(view: DataView): CyclingPowerMeasurement`
- `class CadenceCalculator { update(crank: { revs: number; eventTime: number }, nowMs: number): number | null }`
- `parseHeartRate(view: DataView): number`

**Cycling Power Measurement layout:** flags u16, instantaneous power s16 (W), then in order: bit0 pedal balance u8; bit2 accumulated torque u16; bit4 wheel revs u32 + wheel event time u16; bit5 crank revs u16 + crank event time u16 (1/1024 s). Later fields (bits 6–11) aren't needed, so stop after crank.

**CadenceCalculator rules:**
- The first call returns `null`.
- On a new crank event (eventTime changed), rpm = Δrevs / (ΔeventTime / 1024) × 60. Both deltas are computed modulo 65536 (rollover). Returns rpm rounded to an integer.
- If eventTime is unchanged, it returns the previous cadence, or `0` once 2000 ms of `nowMs` have passed since the last new event.

**Heart Rate:** flags u8; bit0 = 1 → value u16, else u8.

- [ ] **Step 1: Implement** both modules, with layout comments.
- [ ] **Step 2: Tests:**
  - `parseCyclingPowerMeasurement([0x20,0x00, 0xFA,0x00, 0x64,0x00, 0x00,0x08])` → `{ power: 250, crank: { revs: 100, eventTime: 2048 } }`
  - Skipping: `[0x31,0x00, 0xFA,0x00, 0x64, 0xE8,0x03,0x00,0x00, 0x00,0x10, 0x64,0x00, 0x00,0x08]` → same crank `{ revs: 100, eventTime: 2048 }`
  - `[0x00,0x00, 0x96,0x00]` → `{ power: 150 }`, no crank
  - Cadence: `update({100,2048}, 0)` → `null`; `update({101,3072}, 1000)` → `60`
  - Rollover: from `{65535, 65300}` to `{0, 276}` → `120`
  - Stopped: after 60 rpm, `update` with the same event at `nowMs + 1500` → `60`; at `nowMs + 2100` → `0`
  - `parseHeartRate([0x00, 0x48])` → 72; `parseHeartRate([0x01, 0x8C, 0x00])` → 140
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add cycling power and heart rate codecs`.

---

### Task 5: Safety clamps, control point queue, reconnector, availability

**Files:**
- Create: `src/ble/safety.ts`, `src/ble/controlPointQueue.ts`, `src/ble/reconnector.ts`, `src/ble/availability.ts` + tests

**Interfaces — Consumes:** `ControlPointResponse`, `parseControlPointResponse`, `PowerRange` (Task 3), `Emitter` (Task 2).

**Interfaces — Produces:**
- `GRADE_MIN = -10`, `GRADE_MAX = 20`, `DEFAULT_POWER_RANGE: PowerRange = { min: 0, max: 1500, increment: 1 }`
- `clampGrade(g: number): number` (NaN → 0)
- `clampTargetPower(w: number, range: PowerRange = DEFAULT_POWER_RANGE): number` (clamp, then round to the nearest `increment`)
- `class ControlPointError extends Error { constructor(public requestOpCode: number, public result: ControlResult | 'timeout') }`
- `class ControlPointQueue { constructor(write: (bytes: Uint8Array) => Promise<void>, timeoutMs = 3000); send(bytes: Uint8Array): Promise<ControlPointResponse>; handleResponse(view: DataView): void; reset(): void }` — one command in flight at a time. `send` resolves when a response with a matching `requestOpCode` arrives with `success`, rejects with `ControlPointError` on any other result or on timeout, then moves to the next command. `reset()` rejects anything pending (used on disconnect).
- `type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'`
- `backoffMs(attempt: number): number` → `min(1000 × 2^attempt, 30000)`
- `class Reconnector { constructor(connectOnce: () => Promise<void>); status: ConnectionStatus; onStatus(cb): () => void; start(): Promise<void>; handleDisconnect(): void; stop(): void }` — `start` → `connecting` → `connected` (a first-attempt failure → `disconnected` and rethrows, since the user picked a device that isn't there). `handleDisconnect` (an unexpected drop) → `reconnecting` and retries with `backoffMs(0), backoffMs(1), …` until it succeeds or `stop()` is called. `stop()` → `disconnected`, and no more retries.
- `isWebBluetoothAvailable(): boolean` — `typeof navigator !== 'undefined' && !!navigator.bluetooth && window.isSecureContext`

- [ ] **Step 1: Implement** the four modules.
- [ ] **Step 2: Tests:**
  - `clampGrade(-25)` → −10; `clampGrade(40)` → 20; `clampGrade(NaN)` → 0; `clampGrade(5.5)` → 5.5
  - `clampTargetPower(2500, { min:0, max:2000, increment:1 })` → 2000; `clampTargetPower(-5)` → 0; `clampTargetPower(253, { min:0, max:2000, increment:5 })` → 255
  - Queue: two `send`s → the second `write` isn't called until the response for the first arrives (check the write mock's call count)
  - Queue: response `[0x80,0x00,0x05]` → `send` rejects with `ControlPointError` whose `result` is `'controlNotPermitted'`, and a following `send` still writes (no deadlock)
  - Queue (fake timers): no response → rejects with `result: 'timeout'` after 3000 ms, and the next command is written
  - `backoffMs(0)` → 1000, `backoffMs(3)` → 8000, `backoffMs(10)` → 30000
  - Reconnector (fake timers): after `start()` succeeds, `handleDisconnect()` with `connectOnce` failing twice then succeeding → statuses `connected → reconnecting → connected`, with attempts at +1000 ms, +3000 ms, +7000 ms
  - Reconnector: `stop()` while reconnecting → no further `connectOnce` calls, status `disconnected`
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add safety clamps, control point queue and reconnector`.

---

### Task 6: Device interface and Web Bluetooth devices

**Files:**
- Create: `src/devices/types.ts`, `src/devices/bleTrainer.ts`, `src/devices/blePowerMeter.ts`, `src/devices/bleHeartRate.ts`, `test/fakeGatt.ts`, `src/devices/bleTrainer.test.ts`, `src/devices/blePowerMeter.test.ts`

**Interfaces — Consumes:** Tasks 2–5.

**Interfaces — Produces (`types.ts`):**
```ts
export type DeviceKind = 'trainer' | 'powerMeter' | 'heartRate';
export interface SensorReading { power?: number; cadence?: number; speedKmh?: number; heartRate?: number }
export interface Device {
  readonly kind: DeviceKind;
  readonly name: string;
  readonly simulated: boolean;
  readonly status: ConnectionStatus;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  onStatus(cb: (s: ConnectionStatus) => void): () => void;
  onReading(cb: (r: SensorReading) => void): () => void;
}
export type ControlMode = 'sim' | 'erg';
export interface TrainerCapabilities { sim: boolean; erg: boolean; powerRange: PowerRange }
export interface TrainerDevice extends Device {
  readonly kind: 'trainer';
  readonly capabilities: TrainerCapabilities | null;
  readonly controlMode: ControlMode | null;
  onControlError(cb: (e: ControlPointError) => void): () => void;
  setSimulation(gradePercent: number): Promise<void>;   // clamps via clampGrade
  setTargetPower(watts: number): Promise<void>;          // clamps via clampTargetPower(capabilities.powerRange)
}
```
- Factories that open Chrome's picker (each must be called from a click handler): `requestBleTrainer(log: ByteLog): Promise<TrainerDevice>` (filter `services: [FTMS_SERVICE]`), `requestBlePowerMeter(log)` (filter `CYCLING_POWER_SERVICE`), `requestBleHeartRate(log)` (filter `HEART_RATE_SERVICE`). Each returns the device unconnected. The UI calls `connect()`.
- Constructors take a `BluetoothDevice` (so tests can pass a fake): `new BleTrainer(device: BluetoothDevice, log: ByteLog)`, and the same for the other two.

**BleTrainer connect sequence (re-run on every reconnect via `Reconnector`):** GATT connect → get the FTMS service → read Feature and Supported Power Range (if the range characteristic is missing, use `DEFAULT_POWER_RANGE`) → start notifications on Indoor Bike Data and indications on Control Point (responses go to `ControlPointQueue.handleResponse`) → send Request Control → Start/Resume → if a control command was already set before the drop, send it again. Listen for `gattserverdisconnected` → `queue.reset()` + `reconnector.handleDisconnect()` (unless `disconnect()` was called). Every notification and every write is added to the `ByteLog` with hex and a short decoded summary (e.g. `power 250 W, cadence 90 rpm`).

**Power meter:** Cycling Power Measurement → `{ power, cadence }` via `CadenceCalculator` (cadence omitted while it returns `null`). **HR:** → `{ heartRate }`. Both use `Reconnector` the same way.

**`test/fakeGatt.ts`:** `createFakeDevice({ name, services: { [serviceUuid]: { [charUuid]: { value?: number[]; onWrite?: (bytes, ch) => void } } } })` returns an object shaped like `BluetoothDevice`, with `gatt.connect()`, `getPrimaryService`, `getCharacteristic`, `readValue`, `writeValueWithResponse`, `startNotifications`, `addEventListener('characteristicvaluechanged')`. It also exposes test hooks: `ch.notify(bytes)` and `device.simulateDisconnect()`. Cast to the Web Bluetooth types at the boundary.

- [ ] **Step 1: Implement** `types.ts`, the fake, and the three devices.
- [ ] **Step 2: Tests:**
  - Trainer: a fake whose Control Point `onWrite` answers `[0x80, op, 0x01]` → after `connect()`, the writes in order are `[0x00]` then `[0x07]`, `capabilities` equals `{ sim: true, erg: true, powerRange: { min:0, max:2000, increment:1 } }`, and status is `connected`
  - Trainer: `setSimulation(40)` writes `encodeSetSimulation({ gradePercent: 20 })`, and `controlMode` is `'sim'`. `setTargetPower(250)` writes `[0x05,0xFA,0x00]`, and `controlMode` is `'erg'`
  - Trainer: Indoor Bike Data notify `[0x44,0x00,0xF6,0x09,0xB4,0x00,0xFA,0x00]` → `onReading` receives `{ speedKmh: 25.5, cadence: 90, power: 250 }`, and the `ByteLog` has an `in` entry with hex `"44 00 F6 09 B4 00 FA 00"`
  - Trainer: answers `[0x80,0x00,0x05]` to Request Control → `connect()` still resolves, and `onControlError` fires with `controlNotPermitted` (the UI shows "Close other apps using the trainer")
  - Trainer (fake timers): `setTargetPower(200)`, `simulateDisconnect()`, then reconnect → after the reconnect, the writes include `[0x00]`, `[0x07]`, `[0x05,0xC8,0x00]`
  - Power meter: two notifications 1 s apart, `[0x20,0x00,0xFA,0x00,0x64,0x00,0x00,0x08]` then `[0x20,0x00,0xFA,0x00,0x65,0x00,0x00,0x0C]` → the second reading is `{ power: 250, cadence: 60 }`
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add Web Bluetooth trainer, power meter and HR devices`.

---

### Task 7: Simulated devices

**Files:**
- Create: `src/devices/sim/simRider.ts`, `simTrainer.ts`, `simPowerMeter.ts`, `simHeartRate.ts`, `src/devices/sim/sim.test.ts`

**Interfaces — Consumes:** `Device`, `TrainerDevice` (Task 6), clamps (Task 5).

**Interfaces — Produces:**
- `interface SimRiderState { power: number; cadence: number; powerMeterOffsetPct: number }`, `simRider` — a small Zustand vanilla store (defaults: 150 W, 85 rpm, +3%)
- `class SimTrainer implements TrainerDevice` (name `"Sim Trainer"`), `class SimPowerMeter implements Device` (`"Sim Power Meter"`), `class SimHeartRate implements Device` (`"Sim HR"`), all `simulated: true`, emitting once every 1000 ms while connected. `connect()` resolves immediately.
- SimTrainer: capabilities `{ sim: true, erg: true, powerRange: { min: 0, max: 1500, increment: 1 } }`. In ERG mode, the reported power moves 50% of the way to the target each tick. Otherwise it reports `simRider.power`. Cadence = `simRider.cadence`. `speedKmh` is any plausible increasing function of power (milestone 2 replaces displayed speed with physics). `setSimulation`/`setTargetPower` apply the same clamps as the real trainer.
- SimPowerMeter: power = `simRider.power × (1 + offset/100)`, rounded, plus cadence.
- SimHeartRate: each tick, HR moves 10% of the way toward `min(190, 90 + 0.3 × power)`, starting at 90.
- `disconnectForTest()` on each sim → status `reconnecting`, stops emitting, and reconnects after 2000 ms. This lets the owner demo dropouts from the UI ("Simulate dropout" button in Task 9).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests (fake timers):**
  - SimTrainer in ERG: rider 100 W, `setTargetPower(200)`, then 6 ticks → last reading's power within 5 W of 200
  - SimTrainer: `setTargetPower(5000)` → converges toward 1500, not 5000
  - SimPowerMeter: rider 200 W with offset 3 → reading power 206
  - SimHeartRate rises monotonically toward 150 at 200 W and never exceeds 190 at 1000 W
  - `disconnectForTest()` → no readings for 2000 ms, then status `connected` and readings resume
- [ ] **Step 3: Verify** `npm test` → all pass. **Commit** `feat: add simulated trainer, power meter and HR`.

---

### Task 8: Live store and display-metric rules

**Files:**
- Create: `src/state/liveStore.ts`, `src/state/metrics.ts`, `src/state/useThrottled.ts`, `src/state/metrics.test.ts`, `src/state/liveStore.test.ts`

**Interfaces — Consumes:** `Device`, `TrainerDevice`, `SensorReading`, `DeviceKind`, `ConnectionStatus`, `ByteLog`.

**Interfaces — Produces:**
```ts
export interface LatestReading { reading: SensorReading; at: number }
export type RideMode = 'route' | 'workout';     // M1: derived from trainer controlMode (erg → workout, otherwise route)
export interface DisplayMetric { value: number | null; sourceName: string | null }
export interface DisplayMetrics { power: DisplayMetric; cadence: DisplayMetric; speedKmh: DisplayMetric; heartRate: DisplayMetric }
export const STALE_AFTER_MS = 3000;
export function selectDisplayMetrics(input: {
  latest: Partial<Record<DeviceKind, LatestReading>>;
  names: Partial<Record<DeviceKind, string>>;
  mode: RideMode;
  preferredPowerSource: 'powerMeter' | 'trainer';
  now: number;
}): DisplayMetrics;
```
Rules (from Global Constraints): power — workout → trainer only; route → preferred source if fresh, else the other if fresh. Cadence — power meter if fresh and it has `cadence`, else the trainer. Speed — trainer. Heart rate — HR strap. A source counts only if it's fresh (`now − at < STALE_AFTER_MS`) and the field is defined. Otherwise `{ value: null, sourceName: null }`.

- `useLiveStore` (Zustand) state: `devices: Partial<Record<DeviceKind, Device>>`, `status: Partial<Record<DeviceKind, ConnectionStatus>>`, `latest`, `preferredPowerSource` (default `'powerMeter'`), `byteLog: ByteLog`, `lastControlError: string | null`. Actions: `attach(device: Device)` (subscribes to status/readings/control errors and replaces and disconnects any existing device of the same kind), `detach(kind)`, `setPreferredPowerSource(s)`.
- `useThrottled<T>(selector: (s: LiveState) => T, hz = 4): T` — reads the store on an interval, not on every change.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Tests (`metrics.test.ts`, names `{ trainer: 'KICKR CORE 2', powerMeter: '4iiii', heartRate: 'TICKR' }`, now = 10_000):**
  - route, trainer 240 W @9000, PM 250 W + cadence 88 @9500 → power `{250, '4iiii'}`, cadence `{88, '4iiii'}`
  - route, PM @6000 (stale), trainer 240 @9000 → power `{240, 'KICKR CORE 2'}`
  - route, preferred `'trainer'` → power from KICKR even with a fresh PM
  - workout, PM fresh 250, trainer 240 → power `{240, 'KICKR CORE 2'}`, cadence still from 4iiii
  - PM reading without cadence, trainer cadence 90 → cadence `{90, 'KICKR CORE 2'}`
  - HR @6900 (3100 ms old) → `{ value: null, sourceName: null }`
- [ ] **Step 3: Tests (`liveStore.test.ts`):** attach a `SimTrainer` (fake timers, 1 tick) → `latest.trainer.reading.power` is defined. Attaching a second trainer calls `disconnect()` on the first.
- [ ] **Step 4: Verify** `npm test` → all pass. **Commit** `feat: add live store and display metric rules`.

---

### Task 9: Dashboard UI

**Files:**
- Create: `src/ui/BrowserNotice.tsx`, `DevicePanel.tsx`, `MetricTile.tsx`, `LiveDashboard.tsx`, `TrainerControls.tsx`, `SimControls.tsx`, `ByteInspector.tsx`, `src/ui/App.css`; Modify: `src/ui/App.tsx`; Tests: `src/ui/MetricTile.test.tsx`, `src/ui/App.test.tsx`

**Interfaces — Consumes:** everything above.

What each component must do (layout and styling are the builder's call — dark, legible at a distance from the bike):
- **BrowserNotice:** when `!isWebBluetoothAvailable()`, a banner with the text `Bluetooth pairing needs Chrome or Edge on desktop or Android (served over HTTPS or localhost). Simulated devices still work.`
- **DevicePanel:** one row per kind (Trainer, Power meter, Heart rate). Each row has **Pair** (calls `requestBle…` inside the click handler, then `attach` + `connect`; disabled without Web Bluetooth), **Use simulated**, **Disconnect**, the device name, and a status chip (`connected` / `reconnecting…` / `disconnected`). Sim rows also have **Simulate dropout**. The trainer row shows capabilities: `SIM ✓/✗ · ERG ✓/✗ · 0–2000 W`. A preferred power source toggle (Power meter / Trainer) is shown when both are attached.
- **MetricTile** `{ label: string; unit: string; metric: DisplayMetric }`: big value (or `—` when null), the unit, and a source line `"<label> · <sourceName>"`, or `"<label> · no source"`.
- **LiveDashboard:** four MetricTiles (Power W, Cadence rpm, Speed km/h, Heart rate bpm) from `selectDisplayMetrics` via `useThrottled`. It also shows the mode (`SIM` / `ERG` / `—`).
- **TrainerControls** (enabled when a trainer is connected): a grade slider from −10 to 20 in 0.5 steps that sends `setSimulation` on release, and an ERG watts number input + **Set** button that sends `setTargetPower`. Shows `lastControlError` as a dismissible alert. A `controlNotPermitted` error reads `The trainer refused control. Close the Wahoo app or Zwift and reconnect.`
- **SimControls** (visible when any sim device is attached): sliders for rider power (0–1000), cadence (0–130), and power meter offset (−10…+10%).
- **ByteInspector:** a collapsible panel listing ByteLog entries, newest at the bottom: time, device, ↓/↑, characteristic name, hex, decoded text. Has a pause toggle, a device filter, and Clear.

- [ ] **Step 1: Implement** the components and wire them in `App`.
- [ ] **Step 2: Tests:**
  - `MetricTile` with `{ value: 250, sourceName: 'KICKR CORE 2' }`, label "Power" → shows `250` and `Power · KICKR CORE 2`
  - `MetricTile` with `{ value: null, sourceName: null }` → shows `—` and `Power · no source`
  - `App` with `navigator.bluetooth` undefined → the notice text is shown, Pair buttons are disabled, and "Use simulated" buttons are enabled
  - `App` (fake timers): click "Use simulated" for the trainer, advance 2 s → the Power tile shows a number and `Sim Trainer`
- [ ] **Step 3: Verify** `npm test` → all pass. `npm run build` → exits 0. `npm run dev` and open it in Chrome: attach all three simulated devices, numbers update, the source labels change when you switch the preferred source, "Simulate dropout" shows `reconnecting…` then the tiles show `—`, and they recover. The byte inspector stays empty for sims (expected).
- [ ] **Step 4: Commit** `feat: add live dashboard UI`.

---

### Task 10: Owner hand-off — hardware check

**Files:**
- Create: `docs/hardware-notes.md` (template written by the builder, filled in by the owner)

- [ ] **Step 1 (builder):** Write `docs/hardware-notes.md` with the checklist below and blank result fields. Commit `docs: add hardware check checklist`.
- [ ] **Step 2 (owner):** With the Wahoo app closed, run `npm run dev` and open `http://localhost:5173/bike-trainer/` in Chrome. Check and record each item:
  1. The KICKR CORE 2 appears in the picker when you click Pair trainer, and connects. Record the device name shown.
  2. Capabilities line: SIM ✓? ERG ✓? Power range? Copy the hex of the Feature read from the inspector.
  3. While pedalling, power, cadence and speed update, labelled with the KICKR.
  4. Grade slider to +5% → resistance clearly increases. Back to 0% → it eases. Did any `controlNotPermitted` or other error appear?
  5. ERG 150 W → the trainer holds about 150 W as you change cadence. Then 250 W.
  6. Pair the 4iiii → it appears in the picker (confirms it advertises the Cycling Power Service), and power and cadence show `· 4iiii`. Note the typical difference from the KICKR power.
  7. Pair the TICKR → heart rate shows.
  8. Turn off or walk away with the HR strap → `reconnecting…`, HR shows `—`, and it recovers when back in range.
- [ ] **Step 3 (owner → builder):** Share the notes. If item 2 or 4 fails (no FTMS control), the milestone 2 plan starts with a task for Wahoo's proprietary control characteristic. Otherwise, write the milestone 2 plan (route mode core).
