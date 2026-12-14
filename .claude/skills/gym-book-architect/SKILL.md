---
name: gym-book-architect
description: Binding architecture and v1 scope contract for the Gym Book offline-first PWA. Invoke when planning, implementing, or reviewing any feature — domain entities, persistence, migrations, session flows, progression logic, media, import/export, PWA behaviour, or history views.
---

# Gym Book PWA Architect

Binding contract for this repository. Mirrored from `.trae/documents` / `.trae/skills/gym-book-pwa-architect/SKILL.md`, which the Trae editor uses. **When one changes, change both** — two diverging copies of a contract are worse than none.

Use this skill when:
- planning project structure or feature boundaries
- defining or changing domain entities, persistence, or migrations
- implementing PWA, offline, storage, import/export, or media handling
- designing session flows, progression logic, or history views
- reviewing whether a change still fits the v1 constraints

Do not use it for generic framework tutorials or unrelated repositories.

## Top rule: no personal data in files

This repository is **public**. Above every other rule here: nothing personal about the user ever goes into a file — not into code, tests, fixtures, docs, specs, plans, commit messages or PR texts. Personal means anything that says something about the user: health and physical complaints (body part with side, reasons, appointments with practitioners), their real training plan, real workout and exercise names from it, heart rates, real dates of their life.

- Examples are **recognisably invented**: „Beispiel A“, „Erfundener Beispielgrund“, „Beispiel-Mobility“. Taken together they must not tell a coherent story about the user — a disclaimer like "all examples are invented" does not make a realistic one safe.
- Material the user hands over (e.g. the import format from the claude.ai project) is neutralised **before** it is written, and they are shown what was changed.
- Enforced by [scripts/privacy-guard.mjs](scripts/privacy-guard.mjs) in the `pre-commit` and `pre-push` hooks (`.githooks/`, activated by `npm install` via `prepare`, or `git config core.hooksPath .githooks`). It checks added lines against generic patterns and against the user's private term list outside the repo (`~/.config/privat-begriffe.txt`). A hit blocks the commit or push; reword, never bypass (`--no-verify` is not an option). `npm run privacy` checks the working tree.

## Product constraints

- Hosting is fixed to GitHub Pages. The app is a static, client-side PWA.
- Stack is Vite + React + TypeScript. Routing uses `HashRouter` for Pages compatibility.
- Offline-first. v1 is single-user, no cloud sync, no backend.
- Local media upload is required. Media is images plus animated GIF/WebP — **not video**.
- One optional, fail-safe network call exists: Google Cloud Text-to-Speech, called straight from the client with the user's own API key, **only to generate spoken announcements** — those of guided sessions and the exercise info a strength session reads aloud. It is not a backend. Playback never touches the network, and nothing ever waits for it: without a key, offline or on any error a guided session runs with "Nur Ton" (signal only) and a strength session simply stays silent. The one place generation overlaps the training flow is the exercise info, generated in the background once a strength session is open (with "Übungsinfo vorlesen" on), without a cost prompt — over the free quota it generates nothing. The key, the TTS settings, the character counter and the generated announcements stay out of backup, restore and the analysis export.

## Core architecture

- Local-first client app, not a web app with deferred server features.
- Domain data lives in IndexedDB via Dexie. `src/db/` is the only place that touches Dexie.
- Zustand holds **ephemeral UI state only** — never domain records. If state must survive a reload, it belongs in IndexedDB.
- Keep business rules out of UI components. `src/domain/` is pure: no Dexie, no React.
- Every persisted entity has stable IDs and timestamps supporting migrations and export/import.

## The plan/execution split — the central invariant

`WorkoutTemplate` + `WorkoutTemplateExercise` describe the *plan*. Starting a workout **materializes** an independent execution copy (`WorkoutSession` + `WorkoutSessionExercise` + `WorkoutSetLog`) via `materializeSession`.

- Editing a running session — adding, skipping, reordering, changing targets — must **never** mutate the template.
- Session rows carry `*Snapshot` fields and `resolvedProgramWeek` so history stays correct when templates, programs, or the active week later change.
- Ad hoc additions may be applied back to the template only through an explicit user action.
- Persist enough session state to survive reload and recovery **during** a workout.

## Set logging rules

- At most one warmup round per exercise, modelled explicitly (`setKind: 'warmup'`, `setNumber: 0`) — not implied in UI only. A template exercise may switch it off via `includeWarmup: false`. The round follows the same side rule as a work set: `side: 'both'` on a bilateral exercise, mirrored `left`/`right` rows on a unilateral one.
- Work sets are logged separately from the warmup set.
- Time-based exercises may carry both `seconds` and `weight`.
- Unilateral exercises capture left/right. Both sides start with the same set count; a running session may drop a single row per side.
- Keep the set-log model flat so queries and history stay simple.

## Progression rules

- Calendar-week based, never driven by completed session count.
- Resolve the active week at session start (`weekOverride ?? derived from `Program.startedOn` ?? `program.activeWeek` ?? 1`, all in `resolveWeekControl`) and persist it on the session, so historical sessions do not shift when the current week changes.
- A program that carries a `startedOn` date derives its week from the calendar and stops at the last planned week — that derivation is the one bridge between calendar week and program week, and it lives in `deriveProgramWeek` alone.
- Manual week override must stay possible, but as a deliberate choice rather than a side effect of stepping the week. No deload or reset automation in v1.
- The app may **observe** that a set is ready to progress — per set row and per side, against the exact set number of the last completed execution (`hasProgressionHint`). It must not **prescribe** the step: no number, no step size, no automatic write. Which jump is possible at the bar is the user's knowledge, and inventing it would be the adaptive progression v1 excludes. An exercise may switch the observation off entirely (`Exercise.suggestProgression`).

## History and "last values"

- "Last values" means the last **completed** execution of the same `Exercise` — not the last row, and not scoped to the same template slot.
- Show source context (template name, date) where it helps.
- Keep test history separate from workout history.
- An execution under a restriction (adjusted, done anyway despite a pause, or excluded in history) does not count as last values nor for the progression hint; a replacement counts normally.
- The one exception to "a completed session is history": the history switch "Zählt nicht als Leistungsstand" sets or removes `excludedFromProgressAt` on one exercise of a completed session. No value, set or target changes — only the marker.

## Persistence and import/export

- Explicit tables per entity, never opaque blobs.
- Schema versioning and migrations from the start. The DB lives on real user devices and **cannot be reset** — every schema change needs a new `version(n).stores({...})` plus an `upgrade()` where data reshaping is required.
- Export format is versioned and validated. Validate imports for: schema version, **referential integrity**, and **supported media types**.
- No multi-device conflict resolution in v1.

## PWA and GitHub Pages

- `base: '/'`, `HashRouter`, manifest and service worker scoped to the root — the app is served from the custom domain `gym.andreasotten.de` (pinned by `public/CNAME`), not from the `/gym-book/` project path.
- Cache the app shell for offline startup. No runtime server features, API routes, or SSR assumptions.

## UX guardrails

- One-handed phone use. Large touch targets (≥44px), primary actions reachable at the bottom.
- Minimise text entry during workouts. The training flow is a focused execution mode, not a CRUD form.
- The current exercise must be visually dominant.
- Rest timer must be one-tap and **recoverable after backgrounding or reload**.

## Runs

- A run is its own table (`runLogs`), one row per run: local calendar day, distance, duration, optional elevation gain, optional average heart rate, optional notes. It has no sets and no session machinery — no materialization, no timers, no set snapshots. Its one snapshot is `runPlanSnapshot`, what the plan entry it fulfils prescribed.
- Pace is derived from distance and duration and never stored.
- Unlike a completed session, a run stays editable and deletable: it is one row of numbers copied off a watch, and a typo should be correctable.
- The date is a local calendar day (`YYYY-MM-DD`), not a timestamp.
- The app invents no heart-rate formulas: no zones, no maximum-pulse estimate, no training load. It stores the number the user entered.

## The dated plan

- Training is planned as single dated entries (`planEntries`): a local calendar day, an order within the day, and either a workout or a run prescription (title plus optional distance, duration, elevation, heart rate, pace and instructions). Several entries per day are fine; the same workout or run title only once per day.
- Entries arrive only through the library import; the user cannot create, edit, move or delete them. The app itself writes them in a few fixed places only: the weekday data fix, the sample data, the `deleteTemplate` cascade of open entries, backup restore and local reset. A series exists only as a copy in the sample data. No recurring weekday schedule, no rule that generates future entries, no automatic rescheduling of a missed day — that would be a second plan source and the automation v1 excludes.
- Whether an entry is open, taken or done is **derived** from the sessions and runs that point at it (`planEntryId`), never stored on the entry. An aborted session takes nothing.
- A taken entry is history: it cannot be changed, deleted or moved.
- The link is made when a session starts or a run is saved. A session takes today's open matching entry, or another day's entry only when the user chose it explicitly (pull forward or catch up, at most 7 days around today) — otherwise it is an extra session and no other day changes. A run takes today's open matching entry, else the earliest open one of the current calendar week, shown and changeable in the run sheet. The program week still comes from `resolveWeekControl`; an entry never chooses it, and `materializeSession` knows nothing of the plan.
- Sessions keep `planDateSnapshot`, runs `runPlanSnapshot`, so history stays readable after an entry changes or goes.

## Restrictions

- A restriction (`restrictions` table) pauses exercises or guided steps for a period — optionally with a replacement exercise — or adjusts their targets, without touching any template. Templates stay the plan; a restriction is a period-bound overlay on it.
- Restrictions arrive only through the library import (block `restrictions`, described for the training assistant in `docs/claude-projekt/import-format.md`). The app's one write path is lifting one (`liftRestriction`); it never creates or edits one — that would be a second place where the plan is made.
- They take effect at session start and **freeze as a snapshot** on the session rows (`pausedBy`, `adjustedBy`, `targetsBeforeAdjustment`, `replacementFor`, …) and on the guided run (`pausedSteps`, `adjustedSteps`). A stored session never changes when a restriction is edited or lifted later. Order of targets: assignment → week rule → adjustment.
- A paused exercise is skipped like a skipped one, but stays visible and can be done anyway (`pauseOverriddenAt`); a guided step is simply not played. No automatic rescheduling, no derived restrictions, no medical logic — the app executes what the plan says.
- Restrictions are information, never a signal colour (see `docs/architecture/ui-palette.md`); details in `docs/architecture/restrictions.md`.

## v1 scope

Must include: template management · local media upload · session start from template · per-session execution edits · optional warmup set · work set logging · left/right capture · time plus optional load · rest timer · last values · exercise history graph · tests with left/right values and asymmetry · export/import backup · run logging (distance, duration, elevation, average heart rate) · guided session (step list from the library import, hands-free run with signal, optional spoken announcements and optional spoken guidance) · spoken exercise info in strength sessions (same voice and playback as guided announcements) · dated training plan (single entries for workouts and runs, written by the library import, read-only in the app) · restrictions (pause with optional replacement or adjust exercises and guided steps for a period, written by the library import, frozen at session start, liftable in the app) · installable PWA on Pages.

Must exclude: backend services · cloud sync · multi-user · sharing · video upload · complex adaptive progression · deload automation · recurring plan rules or automatic rescheduling · semantic conflict resolution.

## Review checklist

Before finalising any change, answer these:

1. Does it still work on a static GitHub Pages deployment?
2. Does it preserve offline-first behaviour?
3. Is domain state in IndexedDB rather than only in UI state? **Would it survive a reload mid-workout?**
4. Does it avoid mutating templates when changing a running session?
5. Does it preserve historical correctness through snapshots or resolved values?
6. Can a write path **delete** data the user already entered? (Dexie `Table.update` treats `undefined` as *delete this property*.)
7. Is every user-facing failure visible to the user, or does it fail silently?
8. Does it stay within v1 scope and introduce no backend/sync assumptions?

## Conventions

- UI strings are German with real umlauts (`Übung`, `ungültig`, `schließen`) — in strings and in comments. Error messages thrown from `db/` actions are user-facing.
- `@/` alias for `src/`. IDs via `createId()` from `src/lib/id.ts`. Timestamps are ISO strings.
- Tests concentrate on `domain/`, `db/` actions and import/export — not components.
