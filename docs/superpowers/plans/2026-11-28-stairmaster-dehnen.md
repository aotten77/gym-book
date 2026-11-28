# Stairmaster und Dehnen – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Zwei neue Workout-Arten (`dehnen` → Mobility, `stairmaster` → eigener Wochenblock), Wochen-Sheet in 2 × 2, neue Zeichen, größere Icon-Kreise und die Art statt „Geführt“ in den Überschriften.

**Architecture:** `WORKOUT_CATEGORIES` bleibt die eine Liste für Import und Backup; eine neue reine Funktion `weekBlockOf` ordnet jede Art einem Wochenblock zu und wird von Wochenrechnung und Wochen-Sheet geteilt. `WeekVolume` bekommt den Block `stairmaster`, den alle drei Leser (Wochen-Sheet, Verlauf, `wochen.csv`) übernehmen. Keine Dexie-Version.

**Tech Stack:** React, TypeScript, Tailwind, Dexie, Zod, vitest (jsdom), Playwright (WebKit).

**Spec:** `docs/superpowers/specs/2026-11-28-stairmaster-dehnen-design.md`

## Global Constraints

- Keine persönlichen Daten in Dateien. Testdaten erkennbar erfunden („Beispiel-Stairmaster“, „Beispiel-Intervall zügig“, „Beispiel-Dehnen“).
- UI-Texte und Kommentare deutsch mit echten Umlauten; jede gerenderte Zahl über `formatNumber`.
- Touch-Ziele ≥ 44 px, Kontrast ≥ 4,5:1, eine Limetten-Fläche je Screen – Kästen und Icon-Kreise nie Limette.
- Keine neue `this.version(n)` in `appDb.ts`, kein `SNAPSHOT_SCHEMA_VERSION`-Sprung.
- Schlüssel/Beschriftungen exakt: `dehnen` → „Dehnen“, `stairmaster` → „Stairmaster“.
- **Committen nur auf ausdrückliche Ansage des Nutzers.** Keine Commits pro Task; am Ende einmal, nach `npm run privacy` und Diff-Prüfung, nie `--no-verify`.
- Vor e2e: `lsof -ti :5173` muss leer sein.

## Review Focus

1. **Bestand ohne `category`** (alte Vorlagen, alte Sessions, alte Backups) zählt weiter als Kraft – in Woche, Wochen-Sheet, Export und Icon. → Task 1/2 Tests.
2. **Woche mit nur Stairmaster** gilt als trainiert: Verlauf-Karte grün mit Zeile „Stairmaster“, Kasten grün. → Task 2 Test `hasTraining`.
3. **320 px mit zweistelligen Zahlen** („10 / 12“, „12 geplant“) und Titel „Stairmaster“: kein Überlauf, Zahl bricht nicht um. → Task 3 e2e.
4. **Nicht geführtes Stairmaster-Workout mit Sätzen und Gewicht** trägt kein Kilo zum Kraftvolumen bei. → Task 2 Test.
5. **Plan-Eintrag eines gelöschten Workouts** zählt im Wochen-Sheet weiter als Kraft (nicht Stairmaster). → bestehender Test in `week-sheet.test.ts` muss grün bleiben.

---

### Task 1: Arten und Zuordnung zum Wochenblock

**Files:**
- Modify: `src/domain/workout-category.ts`
- Test: `src/domain/workout-category.test.ts`

**Interfaces:**
- Produces:
  - `WORKOUT_CATEGORIES = ['strength', 'mobility', 'yoga', 'faszien', 'dehnen', 'stairmaster'] as const`
  - `describeWorkoutCategory(value?) : 'Kraft' | 'Mobility' | 'Yoga' | 'Faszien' | 'Dehnen' | 'Stairmaster'`
  - `export type WeekBlock = 'strength' | 'mobility' | 'stairmaster'`
  - `export function weekBlockOf(category?: WorkoutCategory): WeekBlock`

- [ ] **Step 1: Failing tests** in `workout-category.test.ts`:
  - `describeWorkoutCategory('dehnen') === 'Dehnen'`, `('stairmaster') === 'Stairmaster'`.
  - `normalizeWorkoutCategory('dehnen') === 'dehnen'`, `('stairmaster') === 'stairmaster'`, `('strength') === undefined`, `(undefined) === undefined`.
  - `weekBlockOf`: `undefined` und `'strength'` → `'strength'`; `'mobility' | 'yoga' | 'faszien' | 'dehnen'` → `'mobility'`; `'stairmaster'` → `'stairmaster'`.
- [ ] **Step 2:** `npx vitest run src/domain/workout-category.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Liste und Labels erweitern; `normalizeWorkoutCategory` gibt `value` zurück, wenn es in `WORKOUT_CATEGORIES` steht und nicht `'strength'` ist; `weekBlockOf` über `resolveWorkoutCategory`. Kopfkommentar nennt Dehnen (zählt wie Mobility) und Stairmaster (eigener Block).
- [ ] **Step 4:** Test → PASS. `npm run check` erst nach Task 2 (bis dahin meldet `describeCategoryArt` in `analysis-export.ts` den neuen Wert).

### Task 2: Wochenrechnung, Verlauf „Wochen“, Analyse-Export

**Files:**
- Modify: `src/domain/weekly-volume.ts`, `src/components/WeeklyVolumeList.tsx`, `src/domain/analysis-export.ts`, `docs/architecture/weekly-volume.md`
- Test: `src/domain/weekly-volume.test.ts`, `src/domain/analysis-export.test.ts`

**Interfaces:**
- Consumes: `weekBlockOf` (Task 1).
- Produces: `WeekVolume.stairmaster: { sessions: number; durationSeconds: number }`; `describeWeekVolume(week)` gibt zusätzlich `stairmaster?: string` zurück.

- [ ] **Step 1: Failing tests** in `weekly-volume.test.ts` (Helfer `session`, `exercise`, `setLog`, `week` aus der Datei nutzen; `templateCategorySnapshot` setzen):
  - Geführte Session mit `'stairmaster'`, 30 min → `stairmaster` = `{ sessions: 1, durationSeconds: 1800 }`, `strength.sessions` und `mobility.sessions` = 0.
  - Session mit `'dehnen'` → `mobility.sessions === 1`.
  - Nicht geführte `'stairmaster'`-Session mit abgehaktem Arbeitssatz `weight: 20, reps: 10` → `strength.volumeKg === 0`, `strength.workSets === 0`, `stairmaster.sessions === 1`.
  - `hasTraining(week({ stairmaster: { sessions: 1, durationSeconds: 600 } }))` → `true`.
  - `describeWeekVolume(...)` mit `stairmaster: { sessions: 2, durationSeconds: 2700 }` → `stairmaster` = `'2 Einheiten · ' + formatDurationHours(2700)`.
- [ ] **Step 2: Failing tests** in `analysis-export.test.ts`:
  - Test „wochen.csv: eine Zeile je Woche …“: erwartete Spalten um `'stairmaster_einheiten', 'stairmaster_dauer_min'` **am Ende** erweitern.
  - Neuer Test: eine abgeschlossene geführte `'stairmaster'`-Session à 30 min → in ihrer Woche `stairmaster_einheiten = 1`, `stairmaster_dauer_min = 30`.
  - `sessions.csv`: Spalte `art` liefert `dehnen` bzw. `stairmaster` (Muster wie der bestehende Yoga/Faszien-Test, Zeile ~877).
- [ ] **Step 3:** `npx vitest run src/domain/weekly-volume.test.ts src/domain/analysis-export.test.ts` → FAIL.
- [ ] **Step 4: Implement.**
  - `weekly-volume.ts`: Block in Interface und `emptyWeek`; im Session-Zweig `switch (weekBlockOf(session.templateCategorySnapshot))` – `mobility`/`stairmaster` addieren Einheit und Dauer und `continue`, `strength` wie bisher. `hasTraining` und `describeWeekVolume` erweitern (Zeile gebaut wie Mobility). Kopfkommentar und Feldkommentar anpassen („Mobility, Yoga, Faszien und Dehnen zusammen“).
  - `WeeklyVolumeList.tsx`: Zeilen Kraft, Mobility, **Stairmaster**, Laufen; Untertitel „Kraft, Mobility, Stairmaster und Laufen der letzten acht Wochen“.
  - `analysis-export.ts`: Rückgabetyp von `describeCategoryArt` um `'dehnen' | 'stairmaster'` erweitern; `WEEK_COLUMNS` + die zwei Spalten am Ende; `buildWeeksCsv` füllt sie wie `mobility_einheiten`/`mobility_dauer_min`.
  - `docs/architecture/weekly-volume.md`: Block `stairmaster`, Zuordnung über `weekBlockOf`, Dehnen bei Mobility, zwei neue Spalten am Ende von `wochen.csv` (Begründung: Positionen bestehender Auswertungen bleiben).
- [ ] **Step 5:** Tests → PASS.

### Task 3: Wochen-Sheet – vier Kästen, 2 × 2

**Files:**
- Modify: `src/domain/week-sheet.ts`, `src/components/WeekSheet.tsx:240-262`, `docs/architecture/plan-timeline.md` (Tiles-Absatz, Z. 41)
- Test: `src/domain/week-sheet.test.ts`, `e2e/week-sheet.spec.ts`

**Interfaces:**
- Consumes: `weekBlockOf` (Task 1), `WeekVolume.stairmaster` (Task 2).
- Produces: `WeekSheetTile.kind: 'strength' | 'mobility' | 'run' | 'stairmaster'`, `title` zusätzlich `'Stairmaster'`, neues Feld `planned: boolean` (`true` in einer Zukunftswoche, wo `count` „{n} geplant“ ist).

- [ ] **Step 1: Failing tests** in `week-sheet.test.ts`:
  - `buildWeekSheetTiles(...)` liefert `kind` in der Reihenfolge `['strength', 'mobility', 'run', 'stairmaster']`.
  - Geplanter Eintrag eines `'dehnen'`-Workouts zählt im Kasten `mobility`.
  - Laufende Woche: ein geplanter und erledigter `'stairmaster'`-Eintrag, `volume.stairmaster = { sessions: 1, durationSeconds: 1800 }` → Kasten `stairmaster`: `count '1 / 1'`, `detail formatDurationHours(1800)`, `done: true`.
  - Zukunftswoche mit zwei `'stairmaster'`-Einträgen → `count '2 geplant'`, `planned: true`, kein `detail`; laufende Woche → `planned: false` in allen Kästen.
- [ ] **Step 2:** `npx vitest run src/domain/week-sheet.test.ts` → FAIL.
- [ ] **Step 3: Implement `week-sheet.ts`.** `TileKind` und `TILES` erweitern; `tileKindOf` gibt für Workouts `weekBlockOf(kind)` zurück; Stairmaster-Detail wie Mobility aus `volume.stairmaster`. Kopfkommentar: vier Kästen, Dehnen bei Mobility.
- [ ] **Step 4:** Unit-Tests → PASS.
- [ ] **Step 5: Failing e2e** in `e2e/week-sheet.spec.ts`:
  - Vier `[data-week-tile]` mit `stairmaster` als viertem; die ersten zwei haben dasselbe `boundingBox().y`, ebenso die letzten zwei (zwei Spalten).
  - Bestehender Test „läuft bei 320px nicht über“ um die Zahl erweitern: für jedes Kasten-Zahl-Element `scrollWidth <= clientWidth`; mit Seed, der eine Art auf zweistellig bringt (≥ 10 geplante Einträge eines Workouts in der laufenden Woche → „x / 1x“) und eine Zukunftswoche mit ≥ 10 Einträgen („1x geplant“).
  - Zahlen einer Reihe: `boundingBox().y` der Zahl in Kraft und Mobility gleich, auch wenn nur einer eine Detailzeile hat.
- [ ] **Step 6: Implement `WeekSheet.tsx`.** Maße aus der Spec, Abschnitt „Wochen-Sheet“:
  - Raster `grid grid-cols-2 gap-2.5`.
  - Kasten `min-w-0 min-h-[132px] pt-4 pb-[18px] px-[14px] min-[375px]:px-[18px]`, Rundung/Farben wie bisher.
  - Titel `flex items-center gap-2 text-[15px] font-bold`, Icon `size={20}`.
  - Zahl `mt-4 whitespace-nowrap font-display font-bold leading-none tabular-nums tracking-[-0.02em]`, `text-[32px] min-[375px]:text-[40px]`; bei `tile.planned` stattdessen `text-[22px] min-[375px]:text-[26px]`.
  - Detail `mt-1.5 text-sm tabular-nums`, auf Waldgrün `opacity-75`, sonst `text-content-muted`.
- [ ] **Step 7:** `lsof -ti :5173` leer, dann `npx playwright test e2e/week-sheet.spec.ts` → PASS auf beiden Geräten.
- [ ] **Step 8:** `plan-timeline.md` Tiles-Absatz: vier Kästen, immer 2 × 2, Maße und Regel unter 375 px, Dehnen bei Mobility.
- [ ] **Step 9:** WebKit-Screenshot bei 320 und 390 px gegen das Mock-up prüfen (Skript temporär ins Repo, danach löschen).

### Task 4: Zeichen und `UnitKindBadge`

**Files:**
- Create: `src/components/icons/StairmasterIcon.tsx`, `src/components/icons/StretchIcon.tsx`, `src/components/icons/UnitKindBadge.tsx`
- Modify: `src/components/icons/MobilityIcon.tsx`, `src/components/icons/UnitKindIcon.tsx`, `src/components/TimelineUnitRow.tsx:88-96`, `src/components/NowSheet.tsx:213`, `docs/architecture/plan-timeline.md` (Icon-Absatz, Z. 75)
- Test: `e2e/now-sheet.spec.ts` (bzw. die Plan-e2e, in der Timeline-Zeilen bei 320 px geprüft werden)

**Interfaces:**
- Produces: `UnitKindBadge({ kind: CalendarUnitKind; done?: boolean; className?: string })` – 44 × 44 px Kreis (`h-11 w-11`), `UnitKindIcon size={24}`, `aria-hidden`; offen `border-2 border-accent text-content`, `done` → `bg-success-contrast/15`. Testanker `data-unit-badge`.

- [ ] **Step 1: Failing e2e** in `e2e/now-sheet.spec.ts`: bei 320 px Jetzt-Sheet öffnen → jede Workout-Zeile enthält `[data-unit-badge]` mit Box 44 × 44; Zeile ohne horizontalen Überlauf. Analog in der Plan-e2e: Timeline-Zeile hat `[data-unit-badge]` 44 × 44.
- [ ] **Step 2:** `npx playwright test e2e/now-sheet.spec.ts` → FAIL.
- [ ] **Step 3: Icons.** `StairmasterIcon` und `StretchIcon` nach dem Muster von `FasciaIcon.tsx` (Props, `viewBox="0 0 24 24"`, Strich 2, runde Enden, kurzer deutscher Kommentar je Pfad). Pfade **wörtlich** aus der Spec, Abschnitt „Neue und geänderte Zeichen“. `MobilityIcon` bekommt die Standwaage-Pfade; die doppelte Strichstärke entfällt, Doc-Kommentar „Eine Standwaage …“. `UnitKindIcon`: `dehnen` → `StretchIcon`, `stairmaster` → `StairmasterIcon`; Kommentar listet alle Zeichen.
- [ ] **Step 4: Badge einsetzen.** `TimelineUnitRow` ersetzt den eigenen `<span>`-Kreis durch `<UnitKindBadge kind={unit.kind} done={done} />`; `NowSheet` ersetzt das freie Icon durch `<UnitKindBadge kind={option.kind} />` (Klasse `shrink-0`).
- [ ] **Step 5:** e2e → PASS; zusätzlich `npx playwright test e2e/plan*.spec.ts e2e/week-sheet.spec.ts` grün.
- [ ] **Step 6:** `plan-timeline.md` Icon-Absatz: Standwaage statt Figur mit Armen, `StairmasterIcon` (Treppe), `StretchIcon` (Dehnen), `WorkoutCategory` mit sechs Werten, `UnitKindBadge` in Plan-Zeilen und Jetzt-Sheet.
- [ ] **Step 7:** WebKit-Screenshot von Jetzt-Sheet und Plan bei 320 px gegen das Mock-up „Icons größer“.

### Task 5: Auswahl „Art“ und die Art statt „Geführt“

**Files:**
- Modify: `src/pages/TemplateDetailPage.tsx` (~Z. 720 und ~Z. 785), `src/pages/GuidedStartPage.tsx:295`
- Test: `src/pages/GuidedStartPage.test.tsx:69`, `e2e/guided-start.spec.ts:123`

- [ ] **Step 1: Failing tests.** `GuidedStartPage.test.tsx`: `'Geführt · Yoga'` → `getByText('Yoga')`; neuer Fall Kraft-Vorlage → `'Kraft'` sichtbar, `queryByText(/Geführt/)` null. `guided-start.spec.ts:123`: `'Geführt · Yoga'` → `'Yoga'` (exakt). In einer e2e oder Komponenten-Prüfung der Detailseite: Karte „Start-Screen öffnen“ einer Yoga-Vorlage zeigt Eyebrow „Yoga“.
- [ ] **Step 2:** `npx vitest run src/pages/GuidedStartPage.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** Caption: `describeWorkoutCategory(category)`. `NowCard eyebrow={describeWorkoutCategory(template?.category)}`. Auswahl: `<option value="dehnen">Dehnen</option>` und `<option value="stairmaster">Stairmaster</option>` nach „Faszien“.
- [ ] **Step 4:** vitest → PASS; `npx playwright test e2e/guided-start.spec.ts` → PASS.

### Task 6: Import, Backup und Import-Doku

**Files:**
- Modify: `docs/claude-projekt/import-format.md` (Z. 153 und neues Beispiel nach dem Abschnitt „Geführt ist unabhängig von `category`“)
- Test: `src/domain/library-import.test.ts`, `src/db/library-import-actions.test.ts`, `src/lib/export.test.ts`, `src/db/template-actions.test.ts`, `src/domain/today-units.test.ts`, `src/domain/training-calendar.test.ts`, `src/domain/import-format.test.ts` (läuft automatisch über die `json`-Blöcke)

Kein Produktcode erwartet: `z.enum(WORKOUT_CATEGORIES)` übernimmt die Werte. Bricht ein Test, ist das ein Fund – dann den Code reparieren, nicht den Test.

- [ ] **Step 1: Tests** (Muster: die Yoga/Faszien-Fälle aus Commit `158c682`):
  - `library-import.test.ts`: `"category": "dehnen"` und `"stairmaster"` werden angenommen; geführte Stairmaster-Vorlage mit zwei Schritten und `transitionSeconds: 1` ist gültig.
  - `library-import-actions.test.ts`: Import legt beide Arten an; Art einer bestehenden Vorlage von `mobility` auf `stairmaster` ändern meldet „Mobility“ → „Stairmaster“.
  - `export.test.ts`: Roundtrip mit Vorlage `category: 'dehnen'` und Session `templateCategorySnapshot: 'stairmaster'`.
  - `template-actions.test.ts`: Speichern mit `'stairmaster'` schreibt das Feld, mit `'strength'` entfernt es.
  - `today-units.test.ts`, `training-calendar.test.ts`: `kind` = `'stairmaster'` bzw. `'dehnen'` wird durchgereicht.
- [ ] **Step 2:** `npx vitest run` der genannten Dateien → PASS (sonst Fund untersuchen).
- [ ] **Step 3: `import-format.md`.** `category`-Zeile: Werte `… | dehnen | stairmaster`; Dehnen zählt wie Mobility, Stairmaster als eigener Block mit Einheiten und Dauer; Satzteil „und einen eigenen Filter“ streichen. Neues Unterkapitel „Stairmaster mit Intervallen“: ein Intervall je Schritt, Tempo im `name` oder `hint`, `transitionSeconds: 1` für durchlaufende Intervalle; `json`-Beispiel „Beispiel-Stairmaster“ (`"category": "stairmaster"`, Schritte „Beispiel-Intervall locker“ 120 s, „Beispiel-Intervall zügig“ 60 s mit `transitionSeconds: 1`, nochmals „Beispiel-Intervall locker“ 120 s mit `transitionSeconds: 1`).
- [ ] **Step 4:** `npx vitest run src/domain/import-format.test.ts` → PASS.

### Task 7: Gesamtprüfung

- [ ] **Step 1:** `npm run lint && npm run check && npm run check:strict && npm test && npm run build` → alles grün.
- [ ] **Step 2:** `lsof -ti :5173` leer; volle e2e im Hintergrund: `npm run test:e2e > <scratchpad>/e2e.log 2>&1` (`run_in_background`), Ergebnis aus der Datei lesen → alle grün.
- [ ] **Step 3:** `npm run privacy` → ohne Treffer; `git diff` gezielt auf persönliche Daten prüfen.
- [ ] **Step 4:** Ergebnis melden; Commit nur auf Ansage (Endzeile `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`).
