# Pixel Doc — Implementation Status

**Build:** v1.2 (Operation 2 — compact UI overhaul) · **Updated:** 2026-11-29
**Verified gates:** `typecheck` · `eslint` · 25 Vitest unit tests · production build · 12 Playwright flows
(8 viewport sizes × every main screen + full desktop/mobile player loops) · preview-build smoke check ·
zero console errors.

## Operation 2 — viewport-first UI (this pass)

| Change | Status | Evidence |
|---|---|---|
| Game shell instead of a scrolling document | ✅ Done | `html/body/#app` are height-locked; `.screen` is a flex column of `hud → body → nav`; the document reports `scrollHeight === innerHeight` on every screen |
| Bottom game dock | ✅ Done | 5-item thumb-reachable nav, active-state ping, safe-area padding; replaces the sticky top tabs |
| Hub rebuilt as map + shift notes + missions | ✅ Done | Elevator floor buttons (3F/2F/1F), 8 animated rooms, Dr. Byte, next-reward progress, daily featured case; two panes on ≤980px |
| Case screen: scene + steps + play side by side | ✅ Done | No scrolling to reach the task; the patient scene keeps its 16:9 pixel ratio, the stage scrolls internally |
| Case primary actions | ✅ Done | Rendered outside the scroll area, so they are always visible and can never cover a card (was a real bug) |
| Patient chart | ✅ Done | Side column when there is room, slide-up sheet otherwise; clue counter on the toggle |
| Results / debrief | ✅ Done | Hero + scrollable 3-up grid + fixed action row; verified at 360×640 → 1920×1080 |
| Compact copies | ✅ Done | Removed marketing-length paragraphs from core screens; long explanations stay in the Learn Panel |
| Motion polish | ✅ Done | Screen entrance, panel pop, floor swap, step pop, meter easing, dock ping; all respect reduced motion |
| Viewport regression suite | ✅ Done | `tests/e2e/layout.spec.ts`: 8 viewports, per-screen overflow + reachable primary controls |
| Interaction audit | ✅ Done | `scripts/audit-controls.mjs` trial-clicks every visible button at 5 sizes: 0 dead/covered controls (only intentionally disabled ones remain) |

## Feature matrix

| Blueprint area | Status | Evidence / notes |
|---|---|---|
| Title screen + audio unlock + TAP TO START | ✅ Done | Animated logo, ECG line, how-to modal, procedural title theme, pixel-art hospital skyline (canvas, no emoji) |
| Self-hosted pixel fonts | ✅ Done | Press Start 2P, Pixelify Sans, Silkscreen, VT323 bundled through Vite assets (hashed, relative base); `font-synthesis: none` keeps single-weight pixel fonts crisp |
| Cozy Neon visual system | ✅ Done | Design tokens, pixel panels/buttons/chips, responsive layouts, scanline texture |
| Animated hospital hub | ✅ Done | Three floors behind elevator buttons; 8 rooms each with its own 112×64 animated interior (patients breathing, ECG sweeps, fish, walking nurse, pulsing dojo ring); name plates outside the art; lift; day/night wash; rank locks |
| Hub responsiveness | ✅ Done | 3 → 2 → 1 column rooms; map/mission panes on narrow screens; verified no horizontal overflow at 360px |
| Mission board + daily case | ✅ Done | Deterministic seeded missions, rank gates, daily featured case |
| Complete patient case loop | ✅ Done | Observe → interview → examine → diagnose → care → recovery → results; Playwright walks the whole loop |
| Observation hotspots | ✅ Done | 44×44 targets, body-region clues, key/optional clues |
| Interview + empathy | ✅ Done | 5 question categories, key answers add clues, 4 bedside actions, trust meter |
| Examination tools | ✅ Done | 6 tools, Resident-gated pulse oximeter, animated tool badge; **vitals shown in the chart and the tool result now come from one source** (generated case values) |
| Differential diagnosis | ✅ Done | 4–6 options, clue chips + clue-to-card links, fit meters, confidence calibration, retry-once rule; the "Correct!" reveal now waits for submission |
| Care choices + safety gate | ✅ Done | Grouped conceptual actions, ordered picks, harmful-action pause, treatment cap, safe care plan in the debrief |
| Learn Panel | ✅ Done | Symptom / illness / word cards, Simple + More, doctor tip, source line, speech synthesis, words/notes tabs. **No longer auto-opens on clue capture** (it used to cover the stage); the dock shows "Learn: <clue>" instead |
| Audio | ✅ Done | Procedural Web Audio engine, 9 tracks, 20 SFX, gesture unlock, crossfades, mute, tab-hidden pause |
| Persistence | ✅ Done | Versioned localStorage save, export/reset in Settings, guest mode (no accounts) |
| Endless Ward | ✅ Done | Seeded director, 7 mission types, objectives, resume, exactly-once run bonus |
| CPR Dojo | ✅ Done | Tap/Space rhythm trainer, live BPM, target %, combo, medal report; header best/sessions refresh after a run |
| Library / collection | ✅ Done | 25 illness cards with silhouettes, dictionary, achievements |
| Shop | ✅ Done | Coin cosmetics that render in the hub |
| Settings | ✅ Done | Music/SFX volume + mute, reduced motion, text size, dyslexia font, sound cues, data controls |
| Admin Case Studio | ✅ Done (demo backend) | Server-side provider adapter, structured draft → validate → approve → publish, audit trail, no key in the browser |
| PWA / offline | ✅ Done | Manifest + icons + service worker with build-time precache manifest (`sw-precache.json`); offline reload verified in the production build |
| Accessibility | ✅ Partial | Keyboard reachable, 40px+ targets, reduced motion, text scale, dyslexia font, ARIA labels; no automated axe audit yet |
| Automated quality gates | ✅ Done | ESLint 9 flat config, Vitest, Playwright e2e + viewport contract suite, CI workflow, Pages deploy workflow |
| Content library | 🟡 Partial | 25 of the planned 40 illness entries; all marked `draft` pending clinician review |
| Emergency module (D-R-S-A-C FSM, AED) | 🟡 Partial | Urgent cases run through the standard loop; no dedicated 14-scenario FSM or AED mini-game |
| CPR camera/motion tracking | ❌ Not built | UI states clearly that only tap/Space mode is active |
| Class mode, co-op, cloud sync, Capacitor | ❌ Not built | Listed in `KNOWN_GAPS.md` |

## Verification commands

```bash
npm run verify      # typecheck + lint + unit tests + production build
npm run test:e2e    # Playwright desktop + mobile flows + viewport contract
node scripts/shoot.mjs /tmp/shots            # (dev server running) screenshots + overflow report
node scripts/check-preview.mjs               # (preview running) production build smoke check
node scripts/audit-controls.mjs              # (dev server running) every visible control must be tappable
```

Last run: all green — 25 unit tests; 12 Playwright results = 12 passed, 12 intentionally skipped
(project-scoped guards); viewport matrix 0px overflow on every screen; interaction audit at 5 sizes
found **0 dead controls** (the only non-actionable buttons are the rank-locked pulse oximeter and
"Submit diagnosis" before a diagnosis is picked — both intentionally disabled); preview build: 0
overflow, 0 console errors, service worker active.
