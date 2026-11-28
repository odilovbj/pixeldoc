# Known Gaps & Honest Limitations

This is a polished vertical slice, not the complete 40-case commercial game. Nothing below is faked in the UI.

## Content

- **25 of the planned 40 illness entries** are fully specified. All are marked `reviewStatus: 'draft'` pending clinician sign-off.
- **Emergency module** is partial: ER Bay runs urgent cases (asthma attack, hypoglycemia, anaphylaxis) through the standard case loop. There is no dedicated 14-scenario D-R-S-A-C state machine, AED mini-game or replay timeline.
- **CPR** supports tap/Space rhythm training only. Camera pose tracking and motion-sensor input are not implemented; the UI says so explicitly.
- **Mystery File** multi-stage evidence cases and **Class Mode / teacher reports** are not implemented.
- **Localisation** is English-only; i18n keys and RTL readiness are not wired.
- **Returning patients / story fragments** are not implemented beyond procedural flavour.

## Platform

- **PWA/offline works** in production builds (manifest + service worker + build-time precache). The dev server intentionally does not register a worker, so offline testing requires `npm run build && npm run preview`.
- **LocalStorage**, not IndexedDB/Dexie. Saves are small and versioned, but there is no multi-tab sync or migration framework beyond field merging.
- **No cloud sync, accounts, parental consent flow or class codes.**
- **No Capacitor wrappers.**

## Backend / AI

- The Studio API is a **demo middleware** inside the Vite server. It uses in-memory drafts/tokens and a simple per-IP rate limit. Production needs Fastify/Express, a database, secure sessions, CSRF/CSP hardening and durable audit logs.
- The default provider is a **deterministic mock**. Real provider calls are implemented behind `OPENAI_API_KEY` but were not exercised with live credentials in this build.
- **No automated moderation service** for provider output beyond schema/regex validation and human review. The publish gate is enforced server-side.
- Published Studio drafts are stored in the **player’s local save** (summary + approved illness reference), not a shared content database.

## Engineering

- **Layout is a contract, not a hope.** `tests/e2e/layout.spec.ts` asserts zero document-level overflow at
  360×640, 390×844, 430×932, 768×1024, 1280×600, 1366×768, 1440×900 and 1920×1080, plus that the primary
  control on each step is reachable. If a future change re-introduces page scroll, CI-style runs fail.
- **Where scrolling is allowed on purpose:** the case stage, the patient chart, the library list, the
  mission list, the settings/shop/studio wrappers, the hub map column on very short screens, and the
  Learn Panel body. Everything else is fixed to the viewport.
- **Very short viewports** (<720px tall) drop decorative chrome (hospital ground strip, card eyebrow,
  bedside meter) rather than shrinking text or hiding the task.
- **ESLint 9 (flat config) + Vitest + Playwright** are committed and wired into CI
  (`.github/workflows/ci.yml`). Prettier is listed as a dev dependency but there is no committed Prettier
  config yet (`npm run format:check` uses defaults).
- **No visual-regression snapshots and no axe-core audit.** Accessibility was implemented and manually
  exercised (keyboard, focus rings, reduced motion, text scale, 40px targets) but not automatically audited.
- **No performance profiling on low-end phones.** Canvas scenes are small (112×64 per room, 320×180 for the
  patient) and the hub repaints at ~11 fps with a single loop, but this is not benchmarked on real hardware.
- **No dependency vulnerability scan** in CI.
- Sound relies on the Web Audio API; some iOS/Safari devices may need a second gesture or respect the silent switch differently.
- The Learn Panel “Read” button depends on `speechSynthesis` availability.
- Screenshot/QA helpers (`scripts/shoot.mjs`, `scripts/shoot-results.mjs`, `scripts/check-preview.mjs`)
  need a running dev/preview server and Playwright's Chromium; they are developer tools, not part of the build.

## Deliberately not built (scope control)

- Loot boxes, paid currency, ads, trackers, streaks that punish missed days, energy gates — intentionally excluded by the ethical design rules.
- Teacher dashboards, co-op shifts, seasonal events, cloud saves, mobile wrappers.

## Next recommended increments

1. Clinician review of all KB entries and removal of the `draft` status for approved content.
2. Replace the demo Studio middleware with a Fastify service + Postgres + real sessions.
3. Add axe-core checks and visual regression snapshots to CI.
4. Move saves to IndexedDB with a migration framework.
5. Expand the emergency module (D-R-S-A-C FSM, AED) and the remaining 15 illness entries.
