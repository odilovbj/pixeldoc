# 🏥 Pixel Doc — Future Doctors Academy

A cozy-but-exciting **pixel-art medical learning RPG** for young learners (roughly ages 10–18).
You are a doctor-in-training at *Pixel General Hospital*: meet a fictional patient, **observe** them,
**ask** questions, **examine** with real tools, **diagnose**, choose safe **care**, and watch them recover —
with a Learn Panel that explains the science as you play.

> **Educational fiction.** Pixel Doc is not a medical service, does not diagnose real people, and never
> replaces professional care. All patients and cases are invented. In a real emergency, call your local
> emergency number first.

## ▶ Play it

**https://odilovbj.github.io/pixeldoc/** — open it in any browser, no account or install needed.
It is an installable offline PWA, so on a phone you can *Add to Home Screen* and play with no network.

- **Repository:** https://github.com/odilovbj/pixeldoc
- **Locally:** `npm install && npm run dev` → http://127.0.0.1:5180
- **How it deploys:** every push to `main` builds the game and publishes it with
  `.github/workflows/deploy-pages.yml` (GitHub Pages, Actions source). The build uses a relative base,
  so it works at `/pixeldoc/` as well as at a domain root.

---

## Why it exists

Most health apps for kids are quizzes. Pixel Doc is a **game with clinical reasoning at its core**:
the fun is noticing clues, forming hypotheses and testing them. AI may reword flavour text, but the
medicine comes from a curated, review-gated knowledge base — **“AI proposes. Rules decide.”**

Design pillars: Observe → Think → Act · Learn on the go · Real skills, gentle stakes · Rewarding but
ethical (no loot boxes, no ads, no streak shaming) · Kind by design · Endless variety, trusted content.

---

## What is playable today

| Area | What you can do |
|---|---|
| **Viewport-first shell** | The game fills the screen like a game, not a web page: fixed header, content, bottom game dock. Core screens never scroll the document; only optional panels scroll internally |
| **Title screen** | Animated pixel hospital skyline, ECG line, `TAP TO START` audio unlock, how-to-play — fits short phone screens |
| **Hospital hub** | Three-floor pixel-art cross-section with elevator floor buttons — every room is its own animated scene (patients breathing, ECG sweeps, fish, walking nurse). 8 rooms, rank gates, mission board, daily case, Dr. Byte tips |
| **Patient cases** | 25 curated illnesses. Scene + step tabs + play area side by side (no scrolling to reach the task): observe hotspots → interview → 6 exam tools → differential diagnosis with clue linking and confidence calibration → safety-gated care choices → recovery animation → debrief |
| **Patient chart** | Sticky side column on large screens, slide-up sheet on phones/tablets; one tap away with a live clue counter |
| **Learn Panel** | Tappable symptom/illness/word cards, Simple + Detailed text, doctor tips, read-aloud, saved dictionary. Slides above the dock so it never hides navigation |
| **Endless Ward** | Seeded mission director, 7 mission types, objective tracking, resume, run bonus claimed once |
| **CPR Dojo** | Real 110 BPM rhythm trainer: live BPM, time-in-target, combo, medal report, personal best |
| **Library** | Pokédex-style collection with silhouettes, dictionary and achievements (scrolling inside the list panel) |
| **Penny's Corner** | Coin-priced clinic decorations that appear in the hub map |
| **Settings** | Music/SFX volume + mute, reduced motion, text size, dyslexia-friendly font, data export/reset |
| **Admin Case Studio** | Server-side AI provider adapter, structured draft → validate → human approve → publish workflow with audit trail. **No API key ever reaches the browser** |
| **Offline PWA** | Installable, service-worker precache, fully playable with no network |

Content is marked `draft` in the UI until a qualified clinician signs it off — the review gate is part of
the product, not an afterthought.

---

## Quick start

```bash
npm install
npm run dev        # http://127.0.0.1:5180
```

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with the Studio API middleware |
| `npm run build` | Strict typecheck + production build (relative base, portable to any sub-path) |
| `npm run preview` | Serve `dist/` locally (Studio API included) |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint 9 flat config |
| `npm test` | Vitest unit tests (KB integrity, seeded cases, scoring, missions, drafts, audio) |
| `npm run test:e2e` | Playwright: full player flow, locked rooms, settings, plus a **viewport contract suite** (8 sizes × every main screen must fit without page scroll) |
| `npm run verify` | typecheck → lint → unit tests → build |

### Layout contract (why the game never scrolls like a web page)

- The shell is `height: 100%` with a header, a `min-height: 0` content area and a bottom dock; the
  document itself is locked (`overflow: hidden`) so a stray tall element cannot create a second scroller.
- Each screen decides what may scroll: the case **stage**, the **chart**, the library list, the mission
  list. Primary actions live outside those scroll areas so they are always visible and never cover a card.
- Verified at 360×640, 390×844, 430×932, 768×1024, 1280×600, 1366×768, 1440×900 and 1920×1080 with zero
  document-level vertical or horizontal overflow (`tests/e2e/layout.spec.ts`).
- Short viewports drop decorative chrome first (ground strip, eyebrow, bedside meter), never the task.
- `prefers-reduced-motion` and the in-game **Reduced motion** setting both calm every animation.

### Controls

- **Mouse / touch:** everything is tappable. Drag is never required.
- **Keyboard:** `Tab` to move, `Enter`/`Space` to activate, `Space` to compress in the CPR Dojo, `Esc` to close the Learn Panel.
- **Settings → Reduced motion** calms every animation; sound-off mode keeps all feedback readable.

---

## Architecture

```
src/
  core/      seeded RNG, save store (localStorage), procedural chiptune audio engine, tracks
  data/      curated knowledge base: illnesses, symptoms, care actions, dictionary, achievements, rooms
  systems/   case builder (deterministic), scoring/rewards, mission director, draft validation
  render/    procedural pixel art: per-room hub scenes, patient scene, CPR scene, title skyline
  ui/        screens: title, hub, case, results, ward, cpr, library, shop, settings, studio, Learn Panel
server/      Admin Case Studio API (Vite middleware; secrets stay server-side)
tests/       Vitest unit tests + Playwright end-to-end specs
docs/        implementation status, known gaps, review gate, checklists, font licences
```

**Gameplay logic never lives in the renderer.** Cases are built from the KB with a seeded RNG, so the
same seed always produces the same patient — reproducible for tests, demos and daily shifts.

### The AI safety boundary

1. The knowledge base owns all medical truth: symptoms, vitals ranges, red flags, correct/harmful actions, teaching text.
2. The case builder assembles a case deterministically from KB entries only.
3. The optional LLM (Admin Studio) may rewrite *flavour*; its output is schema-validated and stays a **draft**.
4. Publishing requires a named human reviewer; the publish gate is enforced server-side.
5. The player game never calls a model at runtime — it is 100 % playable offline.

---

## Admin Case Studio

Open **Settings → Admin Case Studio** (or the hub footer link).

- Demo password: `pixeldoc-demo` (override with `ADMIN_PASSWORD`).
- Provider: deterministic **mock** unless `OPENAI_API_KEY` is set server-side (see `.env.example`).
- Workflow: `draft → validated → approved → published`, with a JSON export and audit trail.

---

## Privacy

No accounts, no ads, no trackers, no analytics. Progress lives in `localStorage` on the device and can be
exported or deleted from Settings. The game never asks a player for their own symptoms or health data.

---

## Deployment

- **One command:** `gh auth login` once, then `./scripts/publish.sh` — it creates the public repo, pushes
  `main`, enables GitHub Pages (Actions source) and optionally adds a collaborator. Override with
  `REPO_NAME=… COLLABORATOR=… VISIBILITY=private ./scripts/publish.sh`.
- **GitHub Pages:** `.github/workflows/deploy-pages.yml` builds and publishes on every push to `main`
  (enable *Settings → Pages → Source: GitHub Actions*). The build uses a relative base, so it works at
  `/pixeldoc/` as well as at a domain root.
- **CI:** `.github/workflows/ci.yml` runs typecheck, lint, unit tests, build and the Playwright flow.

---

## Contributing & review

- Medical content changes must keep `reviewStatus: 'draft'` until a clinician signs them off
  (`docs/MEDICAL_REVIEW.md`).
- Run `npm run verify` and `npm run test:e2e` before opening a pull request.
- Honest status lives in `docs/IMPLEMENTATION_STATUS.md`; unimplemented work is listed in
  `docs/KNOWN_GAPS.md` rather than faked in the UI.

## Licence

MIT for the code. Bundled fonts are SIL OFL 1.1 (`docs/FONT_LICENSES.md`). All art and audio are generated
procedurally in code — no ripped or copyrighted game assets.
