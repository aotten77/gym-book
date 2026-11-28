# Stairmaster und Dehnen als Arten, größere Icons

Stand: 28.11.2026 · Status: Entwurf, im Brainstorming abgestimmt, Wochen-Kästen
und Icons per Mock-up gewählt

Alle Beispiele in diesem Dokument sind erfunden. Das Repo ist öffentlich;
echte Workout- und Übungsnamen aus dem eigenen Plan, Gesundheitsangaben und
Termine gehören nie in Spec, Tests oder Fixtures.

## Ziel

Zwei neue Arten von Workout: **Stairmaster** und **Dehnen**. Stairmaster soll
als geführte Vorlage mit Intervallen laufen können und in der Woche eigens
zählen; Dehnen gehört zu Mobility wie Yoga und Faszien. Dazu bekommt Mobility
ein neues Zeichen, die Kind-Icons werden an den Stellen größer, an denen man
eine Einheit antippt, und das Wort „Geführt“ verschwindet aus den
Überschriften zugunsten der Art.

**Erfolg heißt:** Ein Import mit `"category": "stairmaster"` oder
`"category": "dehnen"` legt die Vorlage mit eigenem Zeichen an. Das
Wochen-Sheet zeigt vier gleich große Kästen in 2 × 2, auch bei 320 px. Der
Verlauf und `wochen.csv` führen Stairmaster als eigene Zeile bzw. Spalten.
Bestehende Daten, Backups und Exporte bleiben gültig.

## Entscheidungen

| Frage | Entscheidung |
|---|---|
| Stairmaster – Lauf oder Workout? | **Art von Workout** (`category: 'stairmaster'`), keine lauf-artige Erfassung. Geführte Intervalle laufen über eine geführte Vorlage mit `steps`; geführt ist wie bisher unabhängig von `category`. |
| Intervalle | Jedes Intervall ist ein eigener Schritt. Das Tempo steht nur im Namen oder Hinweis des Schritts. Durchlaufende Intervalle bekommen `transitionSeconds: 1`. Ein Übergang ganz ohne Wechsel ist **nicht** Teil dieses Pakets. |
| Dehnen | **Art von Workout** (`category: 'dehnen'`), zählt wie Yoga und Faszien im Block bzw. Kasten **Mobility**. |
| Schlüssel und Beschriftung | Deutsch und klein wie `faszien`: `dehnen` → „Dehnen“, `stairmaster` → „Stairmaster“. |
| Wochenrechnung | Variante C2: `WeekVolume` bekommt einen eigenen Block `stairmaster: { sessions, durationSeconds }`. Ein Stairmaster-Workout zählt nie als Kraftvolumen und nie als Mobility. |
| Wochen-Sheet | Vier Kästen, **immer 2 × 2**: Kraft, Mobility / Laufen, Stairmaster. Größer als heute. Kein einspaltiger Rückfall unter 360 px. |
| Verlauf „Wochen“ | Eigene Zeile „Stairmaster“ zwischen Mobility und Laufen. Kein Icon in den Zeilen. |
| `wochen.csv` | Zwei neue Spalten `stairmaster_einheiten`, `stairmaster_dauer_min`, **ans Ende** gehängt, damit bestehende Auswertungen nach Spaltenposition weiter stimmen. |
| Datenbank | **Keine** neue Dexie-Version: `category` ist nicht indiziert, nichts wird umgeformt. |
| Mobility-Zeichen | Neu: Standwaage statt Figur mit ausgebreiteten Armen. |
| Größere Icons | Jetzt-Sheet (Starten) und Plan-Zeilen bekommen denselben Kreis: 44 px, Icon 24 px. Die Karten im Verlauf-Tab bleiben unverändert. |
| „Geführt“ in Überschriften | Start-Screen und die Karte „Start-Screen öffnen“ zeigen nur noch die Art („Kraft“, „Mobility“, „Stairmaster“ …). |
| Filter nach Art | Gibt es nicht mehr (Jetzt-Sheet-Filter am 24.11. entfernt); nichts zu tun. |

Verworfen: Stairmaster als Lauf (keine Strecke, keine Höhenmeter, und geführte
Intervalle gibt es nur für Vorlagen); Stairmaster unter Mobility zählen (es ist
Ausdauer, nicht Beweglichkeit, und der Nutzer will es getrennt sehen); einen
Kasten „Ausdauer“ für Laufen und Stairmaster zusammen (zwei verschiedene
Einheiten – Kilometer gegen Dauer – in einer Zahl); einspaltige Kästen unter
360 px (vier Kästen übereinander schieben die Vorgaben aus dem Bild).

## Domäne

### `workout-category.ts`

- `WORKOUT_CATEGORIES = ['strength', 'mobility', 'yoga', 'faszien', 'dehnen', 'stairmaster']`.
  Die Liste bleibt die eine Quelle für Import- und Backup-Schema.
- `CATEGORY_LABELS` und der Rückgabetyp von `describeWorkoutCategory` um
  „Dehnen“ und „Stairmaster“ erweitert.
- `normalizeWorkoutCategory` gibt jede Art außer `strength` zurück. Statt der
  aufgezählten Vergleiche prüft es `value !== 'strength'` gegen die Liste, damit
  eine künftige Art nicht wieder an zwei Stellen nachgetragen werden muss.
- Neue reine Hilfe `weekBlockOf(category): 'strength' | 'mobility' | 'stairmaster'`:
  `strength` → `strength`; `stairmaster` → `stairmaster`; `mobility`, `yoga`,
  `faszien`, `dehnen` → `mobility`. Wochenrechnung und Wochen-Sheet nutzen sie
  beide, damit die Zuordnung an genau einer Stelle steht.
- Der Kopfkommentar nennt die neuen Arten und die Zuordnung.

`CalendarUnitKind` (`WorkoutCategory | 'run' | 'test'`) erweitert sich von
selbst; `today-units.ts` und `training-calendar.ts` reichen die Art unverändert
durch.

### `weekly-volume.ts`

- `WeekVolume.stairmaster: { sessions: number; durationSeconds: number }`,
  in `emptyWeek` mit Nullen.
- In `buildWeeklyVolume` ersetzt `weekBlockOf(...)` die Abfrage `!== 'strength'`:
  `mobility` und `stairmaster` zählen Einheit und Dauer in ihren Block, `strength`
  wie heute. Was als Einheit zählt (abgeschlossen, abgehakter Arbeitssatz oder
  geführt), bleibt unverändert – auch ein nicht geführtes Stairmaster-Workout
  mit Sätzen zählt nur Einheit und Dauer, nie Kilo.
- `hasTraining` berücksichtigt `stairmaster.sessions`.
- `describeWeekVolume` liefert zusätzlich `stairmaster`: „{n} Einheit(en) · {Dauer}“,
  gebaut wie die Mobility-Zeile.
- Kopfkommentar: „getrennt nach Kraft, Mobility (mit Yoga, Faszien und Dehnen),
  Stairmaster und Laufen“.

### `week-sheet.ts`

- `TileKind = 'strength' | 'mobility' | 'run' | 'stairmaster'`, Titel um
  „Stairmaster“ erweitert.
- `TILES` in der Reihenfolge **Kraft, Mobility, Laufen, Stairmaster** – im
  2 × 2-Raster ergibt das Kraft, Mobility / Laufen, Stairmaster.
- `tileKindOf` nutzt `weekBlockOf` für Workouts; `run` bleibt `run`.
- Kasten Stairmaster: Zählung wie die anderen („{erledigt} / {geplant}“ bzw.
  „{n} geplant“ in der Zukunft). Detail wie Mobility: die Dauer aus
  `volume.stairmaster`, nur wenn mindestens eine Einheit erledigt ist.

## Oberfläche

### Wochen-Sheet (`WeekSheet.tsx`)

Vom Nutzer freigegebenes Mock-up „Wochen-Kästen 2 × 2“. Maße:

| Teil | Heute | Neu |
|---|---|---|
| Raster | 1 Spalte, ab 360 px 3 Spalten, Abstand 8 px | **immer 2 Spalten**, Abstand 10 px |
| Kasten | Innenabstand 12 px seitlich, 8 px oben und unten | Innenabstand 16 px oben, 18 px seitlich und unten; Mindesthöhe 132 px; Rundung `rounded-card` wie heute |
| Titel | Icon 15 px, Titel 12 px fett | Icon 20 px, Titel 15 px fett, Abstand 8 px |
| Zahl | `text-xl` | 40 px, `font-display`, fett, `tabular-nums`, 16 px unter dem Titel; „{n} geplant“ (Zukunft) 26 px |
| Detail | 12 px (`text-xs`) | 14 px, `tabular-nums`; auf Waldgrün über `opacity-75` |

**Schmale Bildschirme (unter 375 px):** Bei 320 px bleiben einem Kasten rund
109 px Innenbreite. Gemessen in WebKit passen „10 / 12“ in 40 px (≈ 118 px) und
„3 geplant“ in 26 px (≈ 109 px) dort nicht. Deshalb unter 375 px: Zahl 32 px,
„{n} geplant“ 22 px, Innenabstand seitlich 14 px. Auch der Titel wird dort
kleiner: 14 px, Abstand zum Icon 6 px; „Stairmaster“ braucht in 15 px mit 8 px
Abstand rund 114 px und liefe sonst in den Innenabstand. Ab 375 px gelten die Maße des
Mock-ups. Die Zahl bricht nie um (`whitespace-nowrap`).

Die Zahl steht in jedem Kasten auf gleicher Höhe, auch wenn ein Kasten keine
Detailzeile hat (Titel gleich hoch, feste Abstände, Kästen einer Reihe gleich
hoch). Farben unverändert: erledigt Waldgrün (`DONE_SURFACE`), sonst weiß mit
Rand, **nie Limette**. Die Testanker `data-week-tile` und `data-tile-done`
bleiben; `data-week-tile="stairmaster"` kommt dazu.

### Verlauf, Karte „Wochen“ (`WeeklyVolumeList.tsx`)

Zeilen Kraft, Mobility, Stairmaster, Laufen. Untertitel: „Kraft, Mobility,
Stairmaster und Laufen der letzten acht Wochen“. Sonst unverändert, kein Icon.

### Größere Icons: `UnitKindBadge`

Neue Komponente `src/components/icons/UnitKindBadge.tsx`: der Kreis um ein
`UnitKindIcon`, 44 × 44 px, Icon 24 px, `aria-hidden`. Zwei Zustände, wie heute
in `TimelineUnitRow`:

- offen: `border-2 border-accent text-content` (Tinte-Ring, nie Limette),
- erledigt (`done`): `bg-success-contrast/15` auf der Waldgrün-Zeile.

Nutzer:

- **Plan-Zeilen** (`TimelineUnitRow.tsx`): ersetzt den eigenen Kreis
  (heute 36 px, Icon 18 px).
- **Jetzt-Sheet** (`NowSheet.tsx`, Zeilen der Workouts): ersetzt das freie
  20-px-Icon in `text-content-secondary`. Die Zeile ist mindestens 58 px hoch; der Kreis passt hinein.
  Die Zeilen sind nie „erledigt“, also immer offen.

Lauf-Karte und Wochen-Karte im Verlauf-Tab bleiben, wie sie sind.

### Neue und geänderte Zeichen

Selbst gezeichnet wie `YogaIcon` und `FasciaIcon` (24er-Raster, Strich 2,
runde Enden, Props wie die lucide-Icons). Pfade unverändert aus der
Abstimmung übernehmen:

- **`StairmasterIcon.tsx`** (Treppe):
  `<path d="M2.5 20H9v-6h6V8h6.5"/>`
- **`StretchIcon.tsx`** (Dehnen):
  `<circle cx="15.3" cy="8.7" r="2"/>`
  `<path d="M8.6 14C9.85 12.6 10.4 9.6 13.1 8.8"/>`
  `<path d="M11.7 9.1 9.9 3.7"/>`
  `<path d="m11.9 9.2 1.2 6"/>`
  `<path d="M8.6 14 6 22"/>`
  `<path d="M8.6 14 13 21.5"/>`
- **`MobilityIcon.tsx`** neu (Standwaage; ersetzt die Figur mit Armen und den
  Rumpf in doppelter Strichstärke):
  `<circle cx="20" cy="12" r="2"/>`
  `<path d="M11 12h6"/>`
  `<path d="M11 12H2.5"/>`
  `<path d="M11 12v9.5"/>`
  `<path d="m16 12.2-.3 3.6"/>`

`UnitKindIcon.tsx` bildet `dehnen` → `StretchIcon` und `stairmaster` →
`StairmasterIcon` ab; der Kommentar nennt alle Zeichen. Damit erscheinen die
neuen Arten überall, wo es heute Zeichen gibt: Plan-Zeilen, Wochen-Kästen,
Jetzt-Sheet, `ActiveSessionBar`.

### „Geführt“ → Art

- **Start-Screen** (`GuidedStartPage.tsx`, Zeile über dem Namen): nur
  `describeWorkoutCategory(category)` – also auch „Kraft“ bei einer Kraft-Vorlage.
- **Workout-Detailseite** (`TemplateDetailPage.tsx`, `NowCard` „Start-Screen
  öffnen“): `eyebrow` ist `describeWorkoutCategory(template.category)` statt
  „Geführt“.

Das „geführt“ am Ende mancher Workout-Namen im Plan steht im Namen selbst und
kommt aus dem Import; das ändert der Nutzer in der App und im claude.ai-Projekt,
nicht dieses Paket.

### Auswahl „Art“ (`TemplateDetailPage.tsx`)

Das Auswahlfeld bekommt `<option value="dehnen">Dehnen</option>` und
`<option value="stairmaster">Stairmaster</option>`, Reihenfolge wie
`WORKOUT_CATEGORIES`.

## Import, Backup, Analyse-Export

- **Library-Import** (`library-import.ts`) und **Backup** (`export.ts`)
  übernehmen die neuen Werte über `z.enum(WORKOUT_CATEGORIES)` automatisch. Der
  Hinweis beim Ändern der Art einer bestehenden Vorlage nennt dank
  `describeWorkoutCategory` auch die neuen Namen. Kein
  `SNAPSHOT_SCHEMA_VERSION`-Sprung: ein altes Backup bleibt gültig, ein neues
  enthält nur Werte, die ein Gerät mit diesem Stand kennt.
- **Analyse-Export** (`analysis-export.ts`): `describeCategoryArt` liefert
  `dehnen` und `stairmaster` in der Spalte `art` (`sessions.csv` und die übrigen
  Dateien mit `art`). `WEEK_COLUMNS` bekommt am Ende `stairmaster_einheiten`,
  `stairmaster_dauer_min`; `buildWeeksCsv` füllt sie aus `week.stairmaster`
  (Dauer in Minuten wie bei Mobility).

## Dokumentation

Im selben Schritt wie der Code:

- **`docs/claude-projekt/import-format.md`**: `category`-Zeile um `dehnen` und
  `stairmaster` erweitern und sagen, dass Dehnen wie Mobility zählt und
  Stairmaster eigens. Den veralteten Satz „… und einen eigenen Filter“ streichen.
  Dazu ein erfundenes Beispiel einer geführten Stairmaster-Intervall-Vorlage
  (z. B. „Beispiel-Stairmaster“ mit Schritten „Beispiel-Intervall locker“ und
  „Beispiel-Intervall zügig“, `transitionSeconds: 1`) samt kurzer Erklärung:
  ein Intervall je Schritt, Tempo im Namen oder `hint`. Jeder `json`-Block wird
  gegen den Parser getestet.
- **`docs/architecture/weekly-volume.md`**: Block `stairmaster`, Zuordnung über
  `weekBlockOf`, neue Spalten in `wochen.csv`.
- **`docs/architecture/plan-timeline.md`**: Kästen-Absatz (vier Kästen, immer
  2 × 2, neue Maße, Dehnen im Kasten Mobility), Icon-Absatz (Standwaage,
  Treppe, Dehnen, `UnitKindBadge` in Plan-Zeilen und Jetzt-Sheet, neue Liste
  `WorkoutCategory`).

## Tests

Unit (vitest), jeweils erst rot:

- `workout-category.test.ts`: neue Werte, Beschriftungen, `normalizeWorkoutCategory`,
  `weekBlockOf` für alle sechs Arten.
- `weekly-volume.test.ts`: Stairmaster-Einheit landet in `stairmaster`, nicht in
  Kraft oder Mobility; Dehnen landet in `mobility`; nicht geführtes
  Stairmaster-Workout mit Sätzen trägt kein Kilo bei; `hasTraining` mit nur
  Stairmaster; `describeWeekVolume().stairmaster`.
- `week-sheet.test.ts`: vier Kästen in der Reihenfolge Kraft, Mobility, Laufen,
  Stairmaster; Dehnen zählt im Kasten Mobility; Stairmaster geplant/erledigt
  mit Dauer als Detail; Zukunftswoche „{n} geplant“.
- `analysis-export.test.ts`: `wochen.csv`-Spalten mit den zwei neuen am Ende
  und befüllt; `art` = `dehnen` / `stairmaster`.
- `library-import.test.ts`, `library-import-actions.test.ts`: beide Arten werden
  angenommen und gespeichert; Änderung der Art einer bestehenden Vorlage.
- `export.test.ts`: Backup-Roundtrip mit beiden Arten (Vorlage und
  `templateCategorySnapshot`).
- `template-actions.test.ts`: Speichern der neuen Arten.
- `today-units.test.ts`, `training-calendar.test.ts`: die Art wird durchgereicht.
- `GuidedStartPage.test.tsx`: Überschrift „Yoga“ statt „Geführt · Yoga“, bei
  Kraft „Kraft“.
- Die `json`-Blöcke in `import-format.md` laufen über `import-format.test.ts`.

e2e (Playwright, WebKit):

- `week-sheet.spec.ts`: vier Kästen in zwei Spalten; bei 320 px kein Überlauf
  von Raster, Kästen und Zahl – auch mit zweistelliger Zählung („10 / 12“) und
  „12 geplant“; Zahlen einer Reihe auf gleicher Höhe.
- `guided-start.spec.ts`: Überschrift „Yoga“ statt „Geführt · Yoga“.
- `now-sheet.spec.ts`: Kreis 44 px um das Zeichen, bei 320 px kein Überlauf.

Selbstprüfung der Kästen und Kreise per WebKit-Screenshot gegen die Mock-ups.

## Nicht Teil dieses Pakets

- Ein Übergang ganz ohne Wechsel zwischen zwei Schritten.
- Tempo, Stufe oder Puls als eigene Felder eines Schritts.
- Icons in der Wochen-Karte und größere Icons in der Lauf-Karte des Verlauf-Tabs.
- Umbenennen von Workouts per Import.
- Ein Filter nach Art.
