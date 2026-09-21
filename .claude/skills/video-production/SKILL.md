---
name: video-production
description: Produce, edit, fix, or audit SimpliaLeads Help Center videos (the 26-video catalog under docs/help-center/ and scripts/video/). Use this whenever the task involves writing or updating a video script fiche, building or fixing a shot manifest (scripts/video/shots/video-NN.json), running the video build/publish pipeline, debugging anchor-timing warnings from build-video.mjs, recording new app-capture footage, or touching anything under scripts/video/. Also use it before recording any capture shot against Test 3 Leads SaaS (a real shared production business) to apply the safety rules for which controls are click-safe. Trigger on requests like "build video 14", "fix the anchor warning on video 9", "add a new help center video for X", "why did the build fail with an aviso", or "record the catalog screen for the tutorial video" — even if the user doesn't name this pipeline directly.
---

# SimpliaLeads video production

Compiles a Help Center video (`/ayuda` → "Videos guía") straight from its Markdown script — no manual video editor, no paid TTS/hosting. One video = one script fiche + one shot manifest, run through `build-video.mjs`.

**Pipeline, so you know what's producing what:**
- Narration: free Microsoft Edge TTS (`lib/edge-narration.mjs`, voice "Paloma C" = `es-US-PalomaNeural`), not OpenAI TTS.
- Concept slides: Playwright renders Brand V2 HTML as PNG frames (`lib/slides.mjs`).
- Real app footage: Playwright screen recording with an on-page spotlight/cursor/callout overlay (`lib/app-capture.mjs`).
- Assembly: `ffmpeg-static` muxes narration + visuals (`lib/build-video.mjs` orchestrates; `lib/themes.mjs` holds the 4 visual themes: `aurora`, `spotlight`, `signal`, `pulse`).
- Hosting: Cloudflare R2 (`videos.simpliaconsulting.com`) — chosen because this Supabase org is on the free egress plan and a handful of full-catalog views would exhaust it; R2 never charges egress.

Read `docs/help-center/PRODUCCION_DE_VIDEOS.md` (full pipeline runbook) and `docs/help-center/ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md` (current catalog status: which videos exist, which are published) before starting non-trivial work. CLAUDE.md's "Video production pipeline + catalog v3" bullet has the per-video theme assignments and the history of script drifts already found and fixed — check it before assuming a script section is still accurate, since the product changes faster than the scripts.

## Two files per video, always kept in sync

1. **Script fiche** — a table in `docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md`, one row per shot: `| Tiempo | Voz en off | Pantalla / acción |`. This is the source of truth for narration text. **Never hand-edit the generated `.docx`** — regenerate it with `python scripts/docs_generation/create_help_center_video_plan_docx.py` after editing the `.md`.
2. **Shot manifest** — `scripts/video/shots/video-NN.json`, one entry per row of that same table, in the same order. This is the source of truth for *visuals*: which theme, which layout (chapter card / bullet list / real app capture), and — for capture shots — which selectors to click/highlight and when.

**These two must describe the same shots in the same order.** Before writing or editing a manifest, count the real rows in the `.md` table for that video and make sure `shots[]` has exactly that many entries, indices `0..N-1`. A manifest with an extra or missing shot doesn't error loudly — it silently checks every subsequent shot's anchors against the wrong narration row, and every anchor after the mismatch point fails or (worse) matches the wrong word. This was the single biggest bug class encountered producing this catalog.

## Shot manifest schema

```jsonc
{
  "videoNumber": 14,
  "theme": "signal",              // aurora | spotlight | signal | pulse — see lib/themes.mjs
  "captureDefaults": { ... },     // optional: shared route/selectors/setup for all capture shots
  "safetyNote": "...",            // required whenever any shot captures against Test 3 — see below
  "note": "...",                  // context for a future editor, not rendered
  "shots": [
    { "index": 0, "visual": { "kind": "chapter", ... } },
    { "index": 1, "visual": { "kind": "bullets", ... } },
    { "index": 2, "visual": { "kind": "capture", ... } }
  ]
}
```

`visual.kind`:
- `"chapter"` — a title/section-break slide (index, eyebrow, headline, subheadline, chips).
- `"bullets"` — a conceptual slide with a bullet list, each bullet timed to an `anchor`.
- `"capture"` — real recorded app footage:
  ```jsonc
  {
    "kind": "capture",
    "route": "/ajustes/bot",
    "waitForSelector": "[data-testid=...]",
    "preSettleMs": 500, "settleMs": 800,
    "setup": [ { "action": "click", "selector": "text=Productos", "thenWaitMs": 400 } ],
    "redactions": [ { "selector": "...", "text": "..." } ],
    "steps": [
      { "anchor": "primer paso", "action": "highlight", "selector": "...", "label": "...", "pad": 8 },
      { "anchor": "siguiente", "action": "click", "selector": "..." },
      { "atFromEnd": 2, "action": "outro" }
    ]
  }
  ```

`steps[].action`: `"highlight"` (spotlight ring, no click), `"click"` (real Playwright click during recording), `"note"` (text callout, no DOM interaction), `"clear"`/`"clearNotes"` (remove overlays), `"outro"` (closing beat, usually pinned with `atFromEnd`).

## The three anchor-sync rules (read this before writing any `steps[]`)

`resolveAnchorTimes` in `build-video.mjs` finds each step's timing by searching for its `anchor` string inside the real Edge TTS word-boundary data for that shot's narration — it does NOT search the whole script, just that one shot, and it never rewinds once it finds a match. That makes anchors precise, but only if you follow these:

1. **Copy the anchor character-for-character from the narration row, including accents.** `"catálogo"` and `"catalogo"` are different strings to a literal search — `"módulo"` ≠ `"modulo"`, `"versión"` ≠ `"version"`. Never paraphrase or retype from memory; copy-paste from the `.md` table.
2. **Account for the pronunciation fix.** `lib/pronunciation.mjs` rewrites `leads`→`lids` and, just as importantly, singular `lead`→`lid` before the text ever reaches TTS. If the narration says "un lead nuevo," the real spoken/boundary token is "lid," so your anchor must be `"un lid nuevo"`, not `"un lead nuevo"`.
3. **List anchors in the order they're actually spoken.** The search cursor only moves forward. If shot narration says "...productos distintos... información general..." and your `steps[]` lists the "información general" anchor before "productos distintos," the second lookup starts searching *after* the first match and never finds "productos distintos" again (it already passed it). Reorder to match speech order, not display/logical order.

**As pure CSS.** `steps[].selector` is resolved twice — once by Playwright (`page.click()`/etc.) and once inside the page by a live overlay calling `document.querySelector()`. Playwright-only syntax (`text=`, `:has-text()`, `>> nth=`) fails silently in the second one. `setup[].selector` runs once, before the recording starts (its clicks land in the trimmed pre-roll), and is Playwright-only, so `text=`/`:has-text()` locator syntax is fine there.

## Safety rule for capture shots against Test 3 Leads SaaS

Most `capture` shots record real screens of **Test 3 Leads SaaS**, a live business other automated QA (the conversational battery) depends on — it is not a disposable sandbox. Before writing `steps[]` for a capture shot:

- If the control **persists state immediately with no save/publish step** (a toggle, a switch, a checkbox, anything that writes to the database on click) — use `"highlight"` or `"note"`, never `"click"`. Examples already hit: the bot Disponibilidad toggle, the qualifying-tree on/off switch, per-day schedule switches.
- Only **stateless navigation** (switching tabs, opening a dialog that doesn't submit anything) is safe to `"click"`.
- Add a `safetyNote` field at the manifest's top level explaining which shots are click-restricted and why, so the next editor doesn't "fix" a highlight into a click.

If a shot needs a specific screen state that would be unsafe to reach by clicking during recording (e.g. opening a dialog), put that click in `setup[]` instead — it runs before recording starts and its effect is what's on screen, without it being a risky live action.

## Building and publishing

```sh
# Build one video (renders slides + narration + capture, muxes with ffmpeg)
node scripts/video/build-video.mjs <N>

# Re-record app footage too (slower — only needed when the app UI or the capture steps changed)
node scripts/video/build-video.mjs <N> --recapture

# Output lands at scripts/video/out/video-NN/video-NN.mp4 — review it before publishing.

# Upload to R2 and register/update the row in help_videos (status stays whatever it already was —
# this never auto-publishes to customers):
CLOUDFLARE_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
node scripts/video/publish-video.mjs <N> <slug> --publish
```

`publish-video.mjs` mints a real `platform_admin` session (via `mintSessionForEmail`, same Auth Admin API magiclink pattern used elsewhere in this repo) to call `support-api`'s `admin_save_help_video` — a bare service-role JWT 401s there because `getAuthProfile` requires a real `auth.users` row. Never send `SUPABASE_SERVICE_ROLE_KEY` directly as the Authorization bearer to `support-api`.

**Credentials are runtime environment variables only** — never write R2 keys, the Cloudflare account id, or `SUPABASE_SERVICE_ROLE_KEY` into a file, script default, or commit. If the user pastes credentials in chat, use them only as in-memory env vars for the shell command and remind them to rotate afterward.

To actually make published videos visible to customers, `help_center_settings.videos_enabled` must be `true` (requires ≥12 `published` rows) — flip it from `/admin` → Soporte → Contenido. Individual `help_videos.status = 'published'` and the catalog-wide toggle are independent; both need to be set.

## Full-catalog verification sweep

Editing a script fiche after its video was already built can silently break that video's anchors (e.g. rewording a sentence the manifest still quotes verbatim) — and can *also* break a neighboring video if a table row shifted. After any script edit, re-verify the whole catalog without re-recording:

```sh
for n in $(seq -w 1 26); do
  echo "=== video $n ==="
  node scripts/video/build-video.mjs "$n" 2>&1 | grep -i "aviso\|warn"
done
```

(No `--recapture` — this only re-renders slides/narration/mux and re-checks anchor resolution against the existing capture footage; it's fast and catches drift without burning fresh recordings.) Any "aviso"/warning output means an anchor didn't resolve — fix it using the three rules above, then rebuild just that video with `--recapture` only if the capture steps themselves also need to change.

## Reference

- `docs/help-center/PRODUCCION_DE_VIDEOS.md` — full pipeline runbook, credentials setup, R2 bucket/domain setup history.
- `docs/help-center/ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md` — current state: which of the 26 videos exist, are built, are published, and what's still pending.
- `CLAUDE.md` → "Video production pipeline + catalog v3" bullet — per-video theme assignments, the list of script-vs-product drifts already found and fixed (don't rediscover these), and the narration/pronunciation details.
- `scripts/video/lib/` — `edge-narration.mjs`, `slides.mjs`, `app-capture.mjs`, `themes.mjs`, `pronunciation.mjs`, `capture.mjs` (has `mintSessionForEmail`).
