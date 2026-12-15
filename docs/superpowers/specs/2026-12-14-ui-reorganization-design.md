# UI Reorganization — Design

**Status:** approved in conversation on 2026-12-14 (layout and tabs from the owner; approach 1 chosen). **Parent spec:** `docs/superpowers/specs/2026-12-12-bike-trainer-design.md`.

## Intent

Riding should feel like an immersive app: the 3D world fills the screen, the HUD sits on top of it, and setup lives behind one **Options** button until it is needed. Today the page is a 16:9 world box followed by about 14 stacked panels in one long column.

## Goals

- **Full-viewport world.** The 3D view fills the browser window (100% width and height, no page scroll). With 3D off, unavailable (no WebGL), or no route/workout selected, the same full screen shows a plain dark background and the HUD stays.
- **HUD items** over the world: Power, Cadence, Speed, Heart rate, Grade, Trainer grade, Distance, Elapsed, the **elevation/progress chart** (today's 2D route profile with the rider marker), and the workout panel (step, targets, workout chart) during workout rides.
  - Each item can be shown or hidden (Display tab). Items that don't apply are hidden automatically, whatever the toggle says (grade, trainer grade and the elevation chart on workout rides; the workout panel on route rides).
  - **Layout:** *all on top*, *all on bottom*, or *split* (default, today's arrangement: live metrics on top; ride items, elevation chart and workout panel at the bottom).
  - **Size:** sm / md / lg (default md = today's size). It scales the tiles and the chart.
- **The "Mode: SIM/ERG" line is removed** (owner request).
- **Ride controls** (Start / Pause / Resume / Stop, plus the existing "Ride not being saved" warning) float in the **centre** of the screen.
  - They appear when the mouse moves, the screen is touched, or a key is pressed, and fade out **3 s** after the last such event.
  - *My call:* they stay visible while the ride is **idle** (before Start) or **paused**, so Start and Resume are never hidden. Focus inside the controls keeps them visible (keyboard users).
  - The existing "New ride" behaviour stays where the summary's Done already handles it.
- **⚙ Options** button, always visible at the top right. It opens a panel over the world (a modal dialog); the ride keeps running underneath. Close with ✕, Esc, or a click on the backdrop. The last open tab is remembered for the session.
- **Tabs, in this order:**
  1. **Sensors:** device pairing and list (DevicePanel), trainer difficulty, simulated devices (SimControls).
  2. **Display:** HUD layout, per-item visibility toggles, size; graphics engine and theme; 3D view on/off; units.
  3. **Routes:** upload GPX, demo route, select, delete (RoutePanel's list; its profile moves to the HUD).
  4. **Workouts:** the workout list, import .zwo, duplicate/delete, and a button that opens the **workout editor in a modal** (on top of Options).
  5. **History:** past rides, both route and workout rides (RidesPanel): open the summary, export FIT, delete. *The owner said "workout history"; I read it as all recorded rides, since route rides are recorded too.*
  6. **General:** rider weight, bike weight, FTP, auto-pause route rides.
  7. **Advanced:** byte inspector toggle (off by default), FPS/frame stats display toggle (off by default; shown as a small HUD corner readout when on), and the manual trainer controls (raw grade/ERG box, TrainerControls).
- **Standard action buttons (owner request):** add, remove, close and cancel buttons are **icon only**, everywhere in the app, and colour shows the kind of action. One shared `IconButton` component provides them, so they look and behave the same everywhere.
  - **Add:** "+" icon, green. Covers *New workout*, upload GPX, and adding steps in the workout editor. *My call:* the editor's three buttons (*Add steady*, *Add ramp*, *Add free*) would become three identical green "+" buttons, so they become **one "+" that opens a small menu** (Steady / Ramp / Free / Repeat block, the menu items keeping their words).
  - **Remove:** trash icon, red. Covers delete route, delete workout, delete ride, delete a step or block in the editor, *Discard* on the unfinished-ride banner, and *Clear* in the byte inspector. A remove that can't be undone keeps today's two-step confirmation, shown in the icon: the first click arms it (solid red, tooltip "Click again to delete"), and it disarms after 3 s or when focus leaves.
  - **Close:** "✕" icon, neutral grey. Covers closing Options, closing the editor, and *Done* on the ride summary.
  - **Cancel:** "↺"/back icon, neutral grey with an amber hover. Covers *Cancel* in the editor (discard edits) and any other cancel.
  - **Accessibility:** colour is never the only signal; the icon shape carries the meaning. Every icon button has an `aria-label` and a hover/focus tooltip with the action and its object ("Delete route Seaside loop"). Contrast is at least 3:1 for the icon against its background, checked like the HUD colours. The hit target is at least 32 px.
  - **Icons are inline SVG**, defined in code (no icon library or asset files).
  - **Other buttons keep their words.** Start/Pause/Resume/Stop, Pair, Select, Edit, Duplicate, Export FIT, Save, Skip step, Open and similar are not add/remove/close/cancel.
- **Overlays on the world:** the ride summary and the unfinished-ride banner appear as cards over the world (centred card for the summary, top banner for recovery). The browser notice (no Web Bluetooth) stays as a top banner. Opening a ride from History closes Options and shows its summary card.
- **Persistence:** HUD layout, size, item visibility, 3D on/off, byte inspector and FPS toggles are saved with the other settings (IndexedDB settings record, sanitised like existing fields). Today the 3D on/off is not saved; it becomes a setting.

## Non-goals

- Restyling panel contents beyond what fitting into a tab needs; new HUD metrics; drag-and-drop HUD placement; mobile-specific layouts beyond what the existing responsive rules give; changes to ride, recording, workout or world-engine logic.

## Anti-goals

- The ride pauses, stutters, or the 3D view remounts when Options opens/closes or the HUD layout changes.
- Start/Resume can't be found (hidden controls with no way to bring them back).
- Losing any existing function in the move (every panel's behaviour must still be reachable).
- HUD re-rendering on every sensor packet (keep the existing 4 Hz throttling).

## Constraints

- Same stack and rules: React 19, Zustand, TS 7 `erasableSyntaxOnly`, Vitest, strict oxlint (`npm run lint` with `--deny-warnings`); no TDD (implement, then passing tests); work on `main`, push only when asked.
- WorldStage keeps its children mounted whether or not the canvas is shown (existing design), so the HUD never remounts.
- Accessibility: the Options dialog traps focus and restores it on close; tabs use proper tab roles with arrow-key navigation; the editor modal likewise.

## Approaches

1. **Rearrange existing panels in place (chosen).** A new page shell holds the world, HUD, centre controls and the Options dialog; today's panels move into tabs mostly unchanged. Least churn; existing panel tests keep working; ride code untouched.
2. **Rebuild each panel for its new home.** Cleaner per-tab look, but rewrites working, tested UI for little gain.
3. **Separate pages / router per tab.** Ruled out: the ride must keep running behind the settings.

## Decided details (my calls)

- Native `<dialog>` (`showModal`) for Options and the editor: built-in focus trap, Esc and top-layer stacking; jsdom gaps are shimmed in tests.
- The HUD is one component that places items by the layout setting; existing tile components (`MetricTile`, RideHud tiles, `WorkoutHud`, `RouteProfile`) are reused.
- Settings fields (names left to the plan): layout `'top' | 'bottom' | 'split'`, size `'sm' | 'md' | 'lg'`, hidden HUD items as a list of ids, `show3d`, `showByteInspector`, `showFrameStats`.
- Controls auto-hide timer is reset by `pointermove`, `pointerdown`, `keydown` and `touchstart` on the window; fading is an opacity transition, and hidden controls are not focusable (`inert`) but come back on the next key press.
- Byte inspector when enabled: shown inside the Advanced tab (it is a debugging tool, not a HUD item).

## Left to the builder

- Exact component/file layout, CSS for sizes and layouts, tab styling, how the summary card scrolls on short screens, icon for the Options button.

## Testing

- Unit/UI: Options opens/closes (✕, Esc), tab switching and order, each tab contains its panels; HUD layout top/bottom/split places items correctly; size classes applied; item toggles hide items; non-applicable items hidden per ride mode; mode line gone; controls show on pointer move and hide after 3 s (fake timers), stay while idle/paused; editor opens as a modal from Workouts; every add/remove/close/cancel uses IconButton with the right colour, aria-label and tooltip; two-step remove arms then disarms after 3 s; the editor + menu adds each step type; History open shows the summary card and closes Options; settings persist and sanitise the new fields; world does not remount when Options opens or layout changes.
- Owner hand-off: look at the full-screen layout in Chrome on the real screen during a ride; check all three layouts and sizes, controls fade, Options over a running ride.
