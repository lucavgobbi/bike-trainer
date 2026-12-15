# UI Reorganization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Full-viewport 3D world with a configurable HUD, auto-hiding centre ride controls, an Options dialog with seven tabs, and standard icon-only add/remove/close/cancel buttons.

**Architecture:** A new page shell (`App.tsx`) renders `WorldStage` full screen with a `Hud` (layout/size/visibility from settings), a floating `RideControlsOverlay`, an Options button and an `OptionsDialog` (native `<dialog>`) whose tabs host today's panels mostly unchanged. A shared `IconButton` replaces every add/remove/close/cancel button. Ride, recording, workout and world-engine logic is untouched.

**Tech Stack:** React 19, Zustand 5, TypeScript 7 (`erasableSyntaxOnly`), Vitest 4 + Testing Library + jsdom, oxlint (strict).

**Spec:** `docs/superpowers/specs/2026-12-14-ui-reorganization-design.md`

## Global Constraints

- No TDD (owner rule): implement first, then write tests that pass; never commit failing tests.
- Work on `main`; do not push (push deploys to Pages; only on owner request).
- `npm test`, `npm run build`, `npm run lint` (oxlint `--deny-warnings`) green before every commit.
- No new dependencies. Icons are inline SVG in code; no icon library, no asset files.
- Existing behaviour of every panel must stay reachable; ride must not pause/stutter and the 3D view must not remount when Options opens/closes or the HUD layout changes.
- Keep the 4 Hz throttled HUD rendering (`useThrottled`); no re-render per sensor packet.
- Colour is never the only signal for an action; icon buttons have `aria-label` + tooltip; icon contrast ≥ 3:1 against the HUD background and the panel background; hit target ≥ 32 px.
- Existing tests may change only mechanically (new labels/locations); say so in the commit message body.

## Review Focus

1. **Options open while riding:** opening/closing Options, switching tabs, or changing HUD layout/size mid-ride must not remount `WorldStage`'s canvas or reset the ride. Test in Task 5.
2. **Hidden controls and keyboard users:** after the 3 s fade, pressing any key (e.g. Tab or Space) must bring the controls back before the key acts on a hidden button; hidden controls are `inert`. Test in Task 4.
3. **Two-step delete with a stale arm:** arming delete on one item, then clicking delete on another item, must arm the second item and not delete either one. Test in Task 1 (IconButton) and Task 2 (RoutePanel).
4. **Old settings records:** a stored settings record from before this change (no new fields) or with garbage values must load with the defaults (`split`, `md`, nothing hidden, 3D on, inspector and FPS off). Test in Task 1.
5. **Editor modal over Options:** Esc in the editor closes only the editor (cancel) and leaves Options open on the Workouts tab; a ride starting is still blocked while editing as today. Test in Task 5.

---

### Task 1: Settings fields, IconButton and icon colours

**Files:**
- Modify: `src/storage/settings.ts`, `src/storage/settings.test.ts` (or the existing settings test file)
- Create: `src/ui/icons.tsx`, `src/ui/IconButton.tsx`, `src/ui/IconButton.css`, `src/ui/iconTheme.ts`
- Test: `src/ui/IconButton.test.tsx`, extend `src/ui/hudContrast.test.ts`

**Interfaces:**
- Produces (settings, in `Settings` + defaults + sanitise):
  - `type HudLayout = 'top' | 'bottom' | 'split'` (default `'split'`)
  - `type HudSize = 'sm' | 'md' | 'lg'` (default `'md'`)
  - `type HudItemId = 'power' | 'cadence' | 'speed' | 'heartRate' | 'grade' | 'trainerGrade' | 'distance' | 'elapsed' | 'elevation' | 'workout'`, exported `HUD_ITEMS: readonly HudItemId[]` in that order
  - fields `hudLayout: HudLayout`, `hudSize: HudSize`, `hudHidden: HudItemId[]` (default `[]`; sanitise drops unknown ids and duplicates), `show3d: boolean` (default `true`), `showByteInspector: boolean` (default `false`), `showFrameStats: boolean` (default `false`)
- Produces (UI):
  - `type IconAction = 'add' | 'remove' | 'close' | 'cancel'`
  - `IconButton(props: { action: IconAction; label: string; onClick(): void; confirm?: boolean; disabled?: boolean; className?: string }): JSX.Element` (default export of `src/ui/IconButton.tsx`)
  - `iconTheme.ts`: `ICON_COLORS: Record<IconAction, string>` = `{ add: '#3fb950', remove: '#f85149', close: '#9aa7b5', cancel: '#9aa7b5' }`, `CANCEL_HOVER = '#d29922'`, `PANEL_BG = '#131820'`
  - `icons.tsx`: `PlusIcon`, `TrashIcon`, `CloseIcon`, `UndoIcon`, `GearIcon` (inline SVG components, `aria-hidden`, `currentColor`)

- [ ] **Step 1: Add the six settings fields** with defaults and sanitising in `src/storage/settings.ts` (enum fields fall back to the default for any unknown value; booleans fall back unless `typeof === 'boolean'`).
- [ ] **Step 2: Implement `IconButton`**: `<button type="button" className="icon-btn icon-btn--<action>" aria-label={label} title={label}>` with the matching icon; CSS sets colour from the action (CSS custom properties mirroring `ICON_COLORS`; cancel turns `CANCEL_HOVER` on hover/focus), min 32×32 px.
  - With `confirm`: the first click arms it (`data-armed="true"`, solid red background, `aria-label` and `title` become `` `${label} (click again to confirm)` ``). A second click within 3 s calls `onClick` and disarms it. The arm clears after 3000 ms or on blur. Clear the timer on unmount.
- [ ] **Step 3: Write tests.**
  - `settings.test`: an old record without the fields gives `hudLayout 'split'`, `hudSize 'md'`, `hudHidden []`, `show3d true`, `showByteInspector false`, `showFrameStats false`. Garbage values (`hudLayout: 'left'`, `hudHidden: ['power', 'bogus', 'power']`) give `'split'` and `['power']`.
  - `IconButton.test`:
    - each action renders its class, `aria-label` and `title`
    - click calls `onClick`
    - `confirm`: first click doesn't call `onClick` and sets `data-armed`; second click calls it once
    - after `vi.advanceTimersByTime(3000)` it is disarmed and the next click only re-arms
    - blur disarms
    - `disabled` blocks clicks
  - `hudContrast.test`: `contrastRatio(ICON_COLORS[a], HUD_BG) >= 3` and `contrastRatio(ICON_COLORS[a], PANEL_BG) >= 3` for every action, plus `CANCEL_HOVER`.
- [ ] **Step 4:** `npm test`, `npm run build`, `npm run lint` all pass.
- [ ] **Step 5: Commit** `feat: HUD settings fields and standard icon buttons`.

### Task 2: Use IconButton everywhere

**Files:**
- Modify: `src/ui/RoutePanel.tsx`, `src/ui/RidesPanel.tsx`, `src/ui/WorkoutPanel.tsx`, `src/ui/WorkoutEditor.tsx`, `src/ui/UnfinishedRideBanner.tsx`, `src/ui/RideSummary.tsx`, `src/ui/ByteInspector.tsx`, and their tests
- Create: `src/ui/AddStepMenu.tsx`

**Interfaces:**
- Consumes: `IconButton`, `IconAction` (Task 1).
- Produces: `AddStepMenu(props: { label: string; kinds: readonly ('steady' | 'ramp' | 'free' | 'repeat')[]; onAdd(kind): void; disabled?: boolean })`: a green add `IconButton` that toggles a small menu (`role="menu"`, items `role="menuitem"` with the words *Steady*, *Ramp*, *Free*, *Repeat block*). Esc or an outside click closes it, and choosing an item calls `onAdd` and closes it.

- [ ] **Step 1: Replace buttons** per the spec's mapping:
  - **Delete** (route, ride, workout): `action="remove" confirm`, with labels `` `Delete route ${name}` ``, `` `Delete ride ${name}` ``, `` `Delete workout ${name}` ``. Remove each panel's own `confirmId` state; the arm lives in IconButton. A workout delete gains the two-step confirm.
  - **Editor step and repeat delete**: `remove` without confirm, keeping today's labels (`Delete ${label}`, `Delete repeat ${n}`).
  - **Discard** on the banner: `remove confirm`, label `` `Discard unfinished ride from ${HH:MM}` ``.
  - **Clear** in the byte inspector: `remove`, label `Clear packet log`.
  - **New workout**: `add`, label `New workout`.
  - **Upload GPX**: the file input gets an add-styled label: a visually hidden input plus a `<label className="icon-btn icon-btn--add" title="Upload GPX route">` holding `PlusIcon`. Keep the input's accessible name `Upload GPX route`.
  - **Import .zwo**: same pattern, `Import .zwo workout`.
  - **Editor add**: *Add steady*, *Add ramp* and *Add free* become one `AddStepMenu` labelled `Add step` with kinds `['steady', 'ramp', 'free', 'repeat']`, keeping today's repeat-block add. *Add steady/ramp to repeat N* become an `AddStepMenu` labelled `` `Add step to repeat ${n}` `` with kinds `['steady', 'ramp']`.
  - **Editor Cancel**: `cancel`, label `Cancel editing`.
  - **Summary Done**: `close`, label `Close summary`.
- [ ] **Step 2: Update tests mechanically** for the new labels: Confirm delete becomes the second click on the same button, and *Add steady* becomes the `Add step` menu, then *Steady*. Then add:
  - RoutePanel: arming delete on route A, then clicking delete on route B, arms B and deletes neither (`list` still has both).
  - WorkoutEditor: the menu adds each kind, and Esc closes the menu.
  - WorkoutPanel: workout delete needs two clicks.
- [ ] **Step 3:** `npm test`, `npm run build`, `npm run lint` all pass.
- [ ] **Step 4: Commit** `feat: icon-only add, remove, close and cancel buttons`.

### Task 3: Full-viewport world and configurable HUD

**Files:**
- Create: `src/ui/Hud.tsx`, `src/ui/Hud.css`
- Modify: `src/ui/WorldStage.tsx`, `src/ui/WorldStage.css`, `src/ui/LiveDashboard.tsx`, `src/ui/RideHud.tsx`, `src/ui/RoutePanel.tsx` (`RouteProfile`), `src/ui/FrameStatsPanel.tsx`, `src/ui/App.css`, and their tests
- Test: `src/ui/Hud.test.tsx`

**Interfaces:**
- Consumes: settings `hudLayout`, `hudSize`, `hudHidden`, `show3d`, `showFrameStats`, `HUD_ITEMS` (Task 1); `useRideMode()` from `src/ui/useRideMode.ts`.
- Produces: `Hud(): JSX.Element` (default export), rendered as `WorldStage`'s child. `WorldStage` reads `show3d` from settings instead of its local `shown` state, and its *Hide/Show 3D view* button is removed (the toggle moves to Display in Task 5).
- Produces: `LiveDashboard` and `RideHud` accept `hidden: ReadonlySet<HudItemId>` and render only the visible tiles; `LiveDashboard` loses the `Mode:` line.

- [ ] **Step 1: Make `WorldStage` fill the viewport.** `position: fixed; inset: 0`, with no 16:9 box. The canvas covers it; when the canvas isn't shown (3D off, no WebGL, no route, or failed), the stage keeps the dark `HUD_BG` background and the overlay. Children stay mounted as today. `body` doesn't scroll.
- [ ] **Step 2: Implement `Hud`.**
  - It computes `hidden` from `hudHidden`, plus `grade`, `trainerGrade` and `elevation` on workout rides, plus `workout` on route rides.
  - It renders two regions, `.hud-top` and `.hud-bottom`, absolutely placed:
    - `split`: live tiles (power, cadence, speed, heart rate) on top; ride tiles, elevation chart and workout panel at the bottom
    - `top`: everything on top
    - `bottom`: everything at the bottom
  - The root class is `hud hud--<size>`; CSS scales tile font sizes and the chart height (sm 0.75×, md 1×, lg 1.35×).
  - The **elevation item** is `RouteProfile` plus the progress text (`x of y (pct%)`), moved from `RideHud` into this item.
  - When `showFrameStats` is on, `FrameStatsPanel` renders as a small top-left corner readout.
- [ ] **Step 3: Write tests** (`Hud.test`):
  - split puts Power in `.hud-top` and Distance in `.hud-bottom`; top and bottom put both in one region
  - `hudSize 'lg'` adds `hud--lg`
  - `hudHidden ['cadence']` removes Cadence
  - a workout ride hides Grade and the elevation chart even when not in `hudHidden`
  - a route ride hides the workout panel
  - no `Mode:` text anywhere
  - FPS readout only with `showFrameStats`
  - Update `WorldStage.test`: 3D on/off follows the `show3d` setting, and the overlay children don't remount when `show3d` toggles (same DOM node).
- [ ] **Step 4:** `npm test`, `npm run build`, `npm run lint` all pass; the retro90s parity test passes without `-u`.
- [ ] **Step 5: Commit** `feat: full-viewport world and configurable HUD`.

### Task 4: Auto-hiding centre ride controls

**Files:**
- Create: `src/ui/RideControlsOverlay.tsx`, `src/ui/useIdleVisible.ts`
- Modify: `src/ui/RideControls.tsx` (styling hooks only), CSS
- Test: `src/ui/RideControlsOverlay.test.tsx`, `src/ui/useIdleVisible.test.ts`

**Interfaces:**
- Produces: `useIdleVisible(opts: { hideAfterMs: number; forceVisible: boolean }): boolean`. It is `true` initially and after any `pointermove`, `pointerdown`, `touchstart` or `keydown` on `window`, and `false` `hideAfterMs` after the last such event, unless `forceVisible`. Listeners are removed on unmount.
- Produces: `RideControlsOverlay(): JSX.Element`. It renders `RideControls` centred over the world, with `forceVisible` when the ride is `idle` or `paused`, or when focus is inside it. Hidden means `opacity: 0` (0.3 s transition) plus the `inert` attribute.
- Constant: `CONTROLS_HIDE_MS = 3000`.

- [ ] **Step 1: Implement** the hook and overlay. A `keydown` while hidden only reveals the controls and is not passed to a button: the controls stay `inert` until the next render.
- [ ] **Step 2: Write tests** with fake timers:
  - while riding, visible at mount and hidden after 3000 ms (`inert` set)
  - a `pointermove` reveals them, and they hide again 3000 ms later
  - idle and paused never hide
  - a `keydown` (Space) while hidden reveals them and doesn't trigger Pause
  - focus inside keeps them visible
  - listeners are removed on unmount (no state update after unmount)
- [ ] **Step 3:** `npm test`, `npm run build`, `npm run lint` all pass.
- [ ] **Step 4: Commit** `feat: auto-hiding centre ride controls`.

### Task 5: Options dialog, tabs, app shell, overlays and docs

**Files:**
- Create: `src/ui/options/optionsStore.ts`, `src/ui/options/OptionsDialog.tsx`, `src/ui/options/OptionsDialog.css`, `src/ui/options/DisplayTab.tsx`, `src/ui/options/GeneralTab.tsx`, `src/ui/options/AdvancedTab.tsx`, `src/ui/Modal.tsx`
- Modify: `src/ui/App.tsx`, `src/ui/App.css`, `src/ui/SettingsPanel.tsx` (split into Display and General parts, or removed with its fields moved), `src/ui/WorkoutPanel.tsx` (editor in `Modal`), `src/ui/RidesPanel.tsx` (open closes Options), `src/ui/RideSummary.tsx` and `src/ui/UnfinishedRideBanner.tsx` (overlay card styling), `src/test-setup.ts` (dialog shim), `README.md`, `docs/hardware-notes.md`
- Test: `src/ui/options/OptionsDialog.test.tsx`, `src/ui/App.test.tsx` and the other App tests, `src/ui/WorkoutPanel.test.tsx`

**Interfaces:**
- Produces: `type OptionsTabId = 'sensors' | 'display' | 'routes' | 'workouts' | 'history' | 'general' | 'advanced'` and `OPTIONS_TABS: readonly { id: OptionsTabId; label: string }[]`, in that order, with labels Sensors, Display, Routes, Workouts, History, General, Advanced.
- Produces: `useOptionsStore`, a Zustand store with `{ open: boolean; tab: OptionsTabId; show(tab?: OptionsTabId): void; close(): void }`. The default tab is `'sensors'`; the last tab is kept for the session and not persisted.
- Produces: `Modal(props: { label: string; open: boolean; onClose(): void; children: ReactNode })`, a native `<dialog>` with `showModal()`/`close()` synced to `open`. Its `cancel` event (Esc) calls `onClose` and stops there, so a nested modal doesn't close its parent. A backdrop click calls `onClose`, and it has a close `IconButton` labelled `` `Close ${label}` ``.
- Produces: `OptionsDialog()`, a `Modal` labelled `Options` with a `role="tablist"` of `role="tab"` buttons (`aria-selected`, Left/Right/Home/End keys move between tabs) and one `role="tabpanel"`.

- [ ] **Step 1: Tab contents**, reusing existing panels:
  - **Sensors:** `DevicePanel`, the trainer difficulty field, `SimControls`.
  - **Display:**
    - layout radio group (All on top / All on bottom / Split)
    - size radio group (Small / Medium / Large)
    - one checkbox per `HUD_ITEMS` entry (labels Power, Cadence, Speed, Heart rate, Grade, Trainer grade, Distance, Elapsed, Elevation chart, Workout panel)
    - graphics engine and theme selects, moved from `SettingsPanel`
    - a `3D view` checkbox (`show3d`)
    - units (Metric/Imperial)
  - **Routes:** `RoutePanel` with `showProfile={false}`.
  - **Workouts:** `WorkoutPanel`. Its editor now renders inside `Modal` with label `Workout editor`.
  - **History:** `RidesPanel`. Opening a ride calls `useOptionsStore.getState().close()`.
  - **General:** rider weight, bike weight, FTP, auto-pause route rides.
  - **Advanced:** checkboxes `Byte inspector` (`showByteInspector`) and `FPS display` (`showFrameStats`), `ByteInspector` rendered below when on, then `TrainerControls`.
- [ ] **Step 2: App shell.** `App` renders:
  - `BrowserNotice` and `UnfinishedRideBanner` as top overlay banners
  - `WorldStage` with `Hud` inside
  - `RideControlsOverlay`
  - a top-right Options button (`GearIcon`, label `Options`, plain styled button, not an add/remove/close/cancel action)
  - `OptionsDialog`
  - `SummaryHost`, as a centred overlay card that scrolls inside itself on short screens

  Remove the `<h1>` and the stacked panels. When the user presses Start with nothing selected, `RideControls` calls `useOptionsStore.getState().show('routes')` instead of being disabled. Its existing disabled-reason text becomes the button's tooltip.
- [ ] **Step 3: Shim `HTMLDialogElement.showModal/close`** in `src/test-setup.ts` if jsdom lacks them (set and remove the `open` attribute).
- [ ] **Step 4: Write tests.**
  - `OptionsDialog.test`:
    - the Options button opens it; ✕ and Esc close it
    - the tabs appear in the listed order; arrow keys move selection
    - each tab shows its panel (Sensors has the pair buttons; Display has layout, size, item checkboxes, engine, 3D view and units; Routes has the upload control; Workouts has New workout; History has the rides list; General has FTP and auto-pause; Advanced has the two toggles and the trainer controls)
    - Display changes update the settings store
    - turning on Byte inspector shows the inspector
  - `App.test`:
    - opening Options and switching tabs mid-ride leaves `useRideStore` status `riding` and the world canvas element is the same node before and after; changing `hudLayout` mid-ride keeps the same canvas node
    - Start with nothing selected opens Options on Routes
    - opening a ride from History closes Options and shows the summary card
  - `WorkoutPanel.test`: New workout opens the editor modal over Options, and Esc closes only the editor (Options still open on Workouts).
  - Update the existing App and panel tests mechanically for the new locations.
- [ ] **Step 5: Docs.** Update the README: "Run" mentions the Options button; the route-mode steps say where things are (Options, then Sensors / Routes); "3D world" mentions Display, then 3D view. In `docs/hardware-notes.md`, add "UI reorganization — visual check": full screen in Chrome during a ride, all three layouts and sizes, controls fade after 3 s and return on mouse or key, Options over a running ride, icon colours readable.
- [ ] **Step 6:** `npm test`, `npm run build`, `npm run lint` all pass.
- [ ] **Step 7: Commit** `feat: options dialog with tabs and full-screen app shell`. The commit may be split: tabs/dialog, then shell/docs.

---

**Done when:** all five tasks are committed on `main`; tests, build and lint are green; reviews and a two-harness validation are addressed; the owner hand-off is written in `docs/hardware-notes.md`; nothing is pushed.
