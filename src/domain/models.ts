import type { WorkoutCategory } from '@/domain/workout-category';
export type TrackingMode = 'reps_weight' | 'time' | 'time_weight';
export type SetKind = 'warmup' | 'work';
export type Side = 'both' | 'left' | 'right';
export type SessionStatus = 'active' | 'completed' | 'aborted';

/**
 * Womit eine Übung belastet wird.
 *
 * `undefined` zählt wie `'weight'`: alles, was vor der Einführung der Bänder
 * angelegt wurde, bleibt eine Kilo-Übung, ohne dass ein Datensatz angefasst
 * werden muss.
 */
export type LoadKind = 'weight' | 'band';

/**
 * Eine Stufe des Band-Katalogs.
 *
 * `orderIndex` ist die Reihenfolge von leicht nach schwer und damit die
 * einzige Quelle für "stärker als" - ein Band hat keine Zahl, an der sich
 * Fortschritt sonst ablesen ließe.
 */
export interface BandLevel {
  id: string;
  name: string;
  orderIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface Exercise {
  id: string;
  name: string;
  instructions?: string;
  tempo?: string;
  trackingMode: TrackingMode;
  /** Siehe [LoadKind]: `undefined` bedeutet Gewicht in Kilo. */
  loadKind?: LoadKind;
  /**
   * Ob die Übung eine Höhe in Zentimetern mitschreibt.
   *
   * Bewusst *neben* der Belastung und nicht als dritte [LoadKind]: die Höhe
   * ist keine Last, sondern der Weg, den die Übung geht - ein Step-Down von
   * 25 cm kann zusätzlich Kurzhanteln tragen, und beim Absteigen ist die
   * Stufe genau das, woran der Fortschritt hängt.
   *
   * Additiv wie `loadKind`: `undefined` zählt als aus, damit bestehende
   * Übungen ohne Migration bleiben, was sie sind.
   */
  tracksHeight?: boolean;
  /**
   * Die Wiederholungsempfehlung dieser Übung.
   *
   * **Vorlage, kein Fallback.** Wer die Übung einem Workout zuordnet, bekommt
   * die Zahl in `targetReps` vorbelegt und kann sie dort ändern; wird der
   * Default später verstellt, bleiben bestehende Workouts, wie sie sind. Ein
   * Live-Rückgriff wäre das Gegenteil: eine Zahl, die sich hinter dem Rücken
   * eines fertig geplanten Workouts ändert.
   */
  defaultTargetReps?: number;
  /**
   * Ob diese Übung überhaupt eine Steigerung vorschlagen darf.
   *
   * Manches wird nie gesteigert - Rotatorenmanschette, Prehab. Bis hierher
   * ließ sich das nur ausdrücken, indem man `targetRepsMax` leer ließ, was
   * zufällig wirkte und die Spannen-Anzeige mitkostete.
   *
   * Additiv wie `includeWarmup`: `undefined` zählt als `true`, und nur ein
   * ausdrückliches `false` wird je geschrieben, damit "an" genau eine
   * Schreibweise hat.
   */
  suggestProgression?: boolean;
  unilateral: boolean;
  mediaAssetId?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Ein Schritt einer geführten Vorlage: eine Übung, die von selbst abläuft.
 *
 * Ein Wert ohne eigene Identität außerhalb seiner Vorlage - wie
 * `scheduledWeekdays` und aus demselben Grund ohne eigene Tabelle. Er trägt
 * keine Wiederholungen, keine Sätze und kein Gewicht: der Ablauf ist rein
 * zeitgesteuert, und was claude.ai als Runden denkt, rechnet es in Zeit um
 * oder schreibt es aus.
 */
export interface GuidedStep {
  name: string;
  /**
   * Ganze Sekunden über 0 - bei einem beidseitigen Schritt die **Gesamtzeit**
   * beider Seiten; jede Seite läuft die Hälfte (`guidedSideSeconds`).
   */
  seconds: number;
  /** Aus einem Schritt werden links und rechts, mit Seitenwechsel dazwischen. */
  bothSides?: boolean;
  /** Der Text hinter dem „i“. */
  hint?: string;
  /** Der Wechsel **vor** diesem Schritt in Sekunden; fehlt er, gelten 5. */
  transitionSeconds?: number;
  /** Was die Ansage sagt, wenn `name` sich nicht vorlesen lässt („BWS“). */
  spokenName?: string;
  /** Die gesprochene Anleitung: 2–4 Sätze, zum Hören geschrieben. */
  guidance?: string;
  /**
   * Nur im Snapshot einer Einheit (`GuidedRun.steps`), gesetzt von
   * `startGuidedSession`: die Länge des Wechsels vor diesem Schritt, wenn die
   * Anleitung gesprochen wird (fest 5 s; Einheiten von vor dieser Regel tragen
   * die damals gemessene Länge). Vorhanden heißt zugleich: hier wird sie gesprochen.
   */
  guidanceSeconds?: number;
}

/**
 * Ein Steuer-Ereignis einer geführten Einheit, mit dem Zeitpunkt in
 * Millisekunden. Der Ablaufzustand ist die Faltung dieser Liste - siehe
 * [guided-run.ts]. Start, Pause, Weiter und Schritt neu starten gibt es;
 * Überspringen und die übrigen Eingriffe kommen als weitere Mitglieder der
 * Union dazu.
 */
export type GuidedEvent =
  | { type: 'start'; at: number }
  | { type: 'pause'; at: number }
  | { type: 'resume'; at: number }
  | { type: 'restart'; at: number }
  | { type: 'skip'; at: number }
  | { type: 'extend'; at: number }
  | { type: 'back'; at: number }
  | { type: 'startNow'; at: number };

/**
 * Der gespeicherte Teil einer geführten Einheit an der Session: der
 * Schritt-Snapshot beim Start (spätere Importe schreiben die Historie nicht
 * um) und die Ereignisse. Liegt wie `setTimer` in IndexedDB, damit Reload und
 * Hintergrund die Einheit überleben.
 */
/** „Stimme + Ton“ oder „Nur Ton“ - was am Ende einer Übung zu hören ist. */
export type GuidedAudioMode = 'voice' | 'tone';

export interface GuidedRun {
  steps: GuidedStep[];
  events: GuidedEvent[];
  /**
   * Die Audio-Wahl der Einheit. Additiv: fehlt sie (ältere Einheiten), läuft
   * „Nur Ton“.
   */
  audioMode?: GuidedAudioMode;
  /**
   * Das Schritt-Protokoll: wird beim Abschluss und beim Abbruch einmal aus
   * Schritten und Ereignissen abgeleitet (`deriveGuidedProtocol`) und hier
   * festgehalten. Fehlt bei laufenden und bei älteren Einheiten.
   */
  protocol?: GuidedProtocolEntry[];
  /**
   * Beim Start durch eine Einschränkung herausgenommene Schritte, mit ihrer
   * Position in der Vorlage. `steps` enthält sie nicht - nur Anzeige und Protokoll.
   */
  pausedSteps?: { index: number; step: GuidedStep; pausedBy: string[]; pausedUntil?: string }[];
  /** Angepasste Schritte; `index` zählt in `steps`, den abgespielten. */
  adjustedSteps?: {
    index: number;
    adjustedBy: string[];
    /** Nur gesetzt, wenn die Sekunden tatsächlich geändert wurden. */
    secondsBefore?: number;
    notes?: RestrictionNote[];
  }[];
}

/**
 * Was aus einem Schritt wurde. `aborted` gilt für die Übung, in der die
 * Einheit endete, bevor sie zu Ende lief.
 */
export type GuidedProtocolStatus = 'done' | 'skipped' | 'extended' | 'aborted' | 'paused';

/** Eine Zeile des Protokolls: ein Schritt, bei beidseitigen je Seite. */
export interface GuidedProtocolEntry {
  stepIndex: number;
  name: string;
  /** Nur bei einem beidseitigen Schritt. */
  side?: 'left' | 'right';
  status: GuidedProtocolStatus;
  /** Soll: die Dauer der Vorlage ohne „+15 s“. */
  plannedSeconds: number;
  /** Ist: wie lange die Übung tatsächlich lief, ohne Pausen. */
  actualSeconds: number;
  /** Namen der Einschränkungen, die den Schritt pausiert oder angepasst haben. */
  restrictedBy?: string[];
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  notes?: string;
  /** Fehlt bei Kraft - siehe [workout-category.ts]; geschrieben wird nur `'mobility'`. */
  category?: WorkoutCategory;
  /**
   * Die Schritte einer geführten Vorlage, in Reihenfolge - siehe [guided-steps.ts].
   *
   * Additiv und ohne Index: ein fehlendes Feld heißt „keine geführte Vorlage",
   * ebenso eine leere Liste, geschrieben wird sie nur nicht leer. Eine geführte
   * Vorlage hat keine Übungs-Zuordnungen. Die Liste ändert nur der
   * Bibliotheks-Import, und er ersetzt sie als Ganzes.
   */
  steps?: GuidedStep[];
  /**
   * Die Wochentage, an denen dieses Workout ansteht - ISO, 1 = Montag bis
   * 7 = Sonntag.
   *
   * Additiv wie `includeWarmup`: `undefined` und `[]` heißen beide "kein
   * fester Tag", und ein Workout ohne Tage verschwindet nirgends - es steht
   * weiter im Wochenplan und im Kalender unter "Ohne festen Tag".
   *
   * Der Plan wiederholt sich in *jeder* Programmwoche gleich. Ein eigener Plan
   * je Woche wären acht Pläne zu pflegen und die zweite Stelle, an der eine
   * Deload-Woche ausgedrückt wird - dafür gibt es Progressionsregeln und
   * `ProgramWeek.kind`.
   */
  scheduledWeekdays?: number[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutTemplateExercise {
  id: string;
  templateId: string;
  exerciseId: string;
  orderIndex: number;
  workSetCount: number;
  /**
   * Ob beim Materialisieren ein Warmup-Satz entsteht.
   *
   * `undefined` zählt wie `true`: Datensätze, die vor der Einführung des
   * Schalters angelegt wurden, behalten damit ihr Warmup ohne Migration.
   */
  includeWarmup?: boolean;
  /**
   * Gemeinsame Kennung aller Übungen eines Supersatzes.
   *
   * Mitglieder einer Gruppe liegen immer zusammenhängend im `orderIndex` -
   * geprüft von `areGroupsContiguous` in [superset.ts]. Ohne diese Zusage
   * ließe sich eine Gruppe weder als Block darstellen noch am Stück bewegen.
   */
  supersetGroupId?: string;
  /**
   * Der *untere* Rand der geplanten Wiederholungsspanne.
   *
   * Zusammen mit `targetRepsMax` ergibt das "3 × 8-10". Allein gelesen bleibt
   * es die eine Zielzahl, die es immer war - alle Datensätze ohne Maximum
   * verhalten sich unverändert.
   */
  targetReps?: number;
  /**
   * Das obere Ende der Wiederholungsspanne - die Decke der Doppelprogression.
   *
   * Additiv und optional: fehlt es, ist die Decke `targetReps` selbst (siehe
   * `hasProgressionHint`), denn eine einzelne Zielzahl ist die Zahl, die
   * erreicht werden soll. Ein Maximum zu *raten* (etwa `targetReps + 2`) wäre
   * dagegen eine unsichtbare, nicht editierbare Regel - genau die adaptive
   * Progression, die v1 ausschließt.
   */
  targetRepsMax?: number;
  targetSeconds?: number;
  targetWeight?: number;
  /** Ziel-Band bei Band-Übungen - die Entsprechung zu `targetWeight`. */
  targetBandId?: string;
  /** Ziel-Höhe in Zentimetern - siehe `Exercise.tracksHeight`. */
  targetHeightCm?: number;
  restSeconds?: number;
  progressionRuleId?: string;
  notes?: string;
}

/**
 * Laufender Satz-Timer, z. B. für einen Plank über zwei Minuten.
 *
 * Genau einer pro Session: mehr als eine Zeitübung gleichzeitig gibt es nicht,
 * und ein einzelner Datensatz macht das Beenden eindeutig.
 */
export interface SetTimerState {
  /** Satzzeile, deren Zeit gemessen wird - dorthin fließt das Ergebnis. */
  setLogId: string;
  /** Ablaufzeitpunkt als Epoch-Millisekunden. */
  endsAt: number;
  /** Gestartete Dauer in Sekunden, Grundlage der abgelaufenen Zeit. */
  durationSeconds: number;
  /**
   * Ob dieser Lauf Zwischenansagen bekommt.
   *
   * Am Timer, nicht in den Einstellungen: ob gesprochen werden soll, entscheidet
   * sich beim Starten - mit Kopfhörern ja, im vollen Studio nicht. Deshalb gibt
   * es zwei Startknöpfe und keinen Schalter. Persistiert, damit ein Reload
   * mitten im Plank die Wahl nicht verliert.
   */
  cuesEnabled?: boolean;
}

/**
 * Eine laufende Pause - für genau eine Übung und eine Seite.
 *
 * Mehrere davon laufen gleichzeitig, und das ist der ganze Zweck: im Supersatz
 * läuft die Pause der ersten Übung weiter, während die zweite ausgeführt wird,
 * und bei einer einseitigen Übung pausiert rechts, während links trainiert.
 * Der frühere `restTimerEndsAt` konnte beides nicht, weil ein einzelner
 * Zeitstempel pro Session keinen Besitzer hatte und jeder abgehakte Satz ihn
 * überschrieb.
 */
export interface RestTimerTrack {
  sessionExerciseId: string;
  side: Side;
  /** Ablaufzeitpunkt als Epoch-Millisekunden. */
  endsAt: number;
  /** Gestartete Dauer in Sekunden - Grundlage der Fortschrittsanzeige. */
  durationSeconds: number;
}

export interface WorkoutSession {
  id: string;
  templateId: string;
  templateNameSnapshot: string;
  /**
   * Art des Workouts beim Start. Wird seit `materializeSession` immer
   * geschrieben; ein fehlender Wert heißt: vor Einführung der Workout-Art
   * gestartet.
   */
  templateCategorySnapshot?: WorkoutCategory;
  /**
   * Der Termin im Trainingsplan, aus dem diese Session gestartet wurde.
   * Eine Referenz ohne Integritätsprüfung: ein gelöschter Termin kostet die
   * Zuordnung, nie die Session.
   */
  planEntryId?: string;
  /** Der geplante Tag (`YYYY-MM-DD`) zum Startzeitpunkt, falls ein Termin zugeordnet war. */
  planDateSnapshot?: string;
  programNameSnapshot?: string;
  programWeekLabelSnapshot?: string;
  usedWeekOverride?: boolean;
  resolvedProgramWeek: number;
  startedAt: string;
  completedAt?: string;
  status: SessionStatus;
  /**
   * Alle laufenden Pausen.
   *
   * Liegt bewusst in IndexedDB und nicht im UI-Store: die Timer müssen einen
   * Reload und ein Service-Worker-Update mitten im Training überleben.
   */
  restTimers?: RestTimerTrack[];
  /**
   * Timer für einen Satz auf Zeit.
   *
   * Liegt aus demselben Grund wie [restTimers] in IndexedDB: ein Plank über
   * zwei Minuten überdauert Bildschirmsperre, Reload und
   * Service-Worker-Update.
   */
  setTimer?: SetTimerState;
  /**
   * Nur bei einer geführten Einheit: Schritte und Ablauf. Eine solche Session
   * hat keine `WorkoutSessionExercise`-Zeilen - `isGuidedSession` ist der eine
   * Test dafür.
   */
  guided?: GuidedRun;
}

export interface WorkoutSessionExercise {
  id: string;
  sessionId: string;
  exerciseId: string;
  exerciseNameSnapshot: string;
  trackingMode: TrackingMode;
  loadKind?: LoadKind;
  /** Snapshot von `Exercise.tracksHeight` - eine spätere Änderung an der
   * Übung darf die laufende und die vergangene Einheit nicht umschreiben. */
  tracksHeight?: boolean;
  /**
   * Snapshot von `Exercise.suggestProgression`.
   *
   * Steht hier neben `trackingMode` und `loadKind` aus demselben Grund: die
   * Bühne beantwortet "Steigerung möglich?" aus der Session-Zeile, ohne die
   * `exercises`-Tabelle nachzuladen. `undefined` zählt als an.
   */
  suggestProgression?: boolean;
  unilateral: boolean;
  sourceTemplateExerciseId?: string;
  orderIndex: number;
  /**
   * Supersatz-Kennung als Snapshot - siehe [WorkoutTemplateExercise].
   *
   * Wird beim Start aus dem Template kopiert und danach unabhängig gepflegt:
   * eine Verbindung in der laufenden Session zu lösen, darf den Plan nicht
   * anfassen.
   */
  supersetGroupId?: string;
  wasSkipped: boolean;
  addedInSession: boolean;
  workSetCount: number;
  targetReps?: number;
  /** Obere Wiederholungsspanne als Snapshot - siehe [WorkoutTemplateExercise]. */
  targetRepsMax?: number;
  targetSeconds?: number;
  targetWeight?: number;
  targetBandId?: string;
  /** Name des Ziel-Bands zum Zeitpunkt des Starts - siehe [WorkoutSetLog]. */
  targetBandNameSnapshot?: string;
  /** Ziel-Höhe in Zentimetern - siehe `Exercise.tracksHeight`. */
  targetHeightCm?: number;
  restSeconds?: number;
  notes?: string;
  /*
   * Snapshot der Einschränkungen beim Start (bzw. beim Hinzufügen). Spätere
   * Importe oder ein Aufheben schreiben ihn nicht um - siehe
   * `docs/architecture/restrictions.md`. Die Zielfelder oben tragen schon die
   * angepassten Werte.
   */
  /** Namen der Einschränkungen, die die Übung beim Start pausiert haben. */
  pausedBy?: string[];
  /** Spätestes `until` der pausierenden Einschränkungen; fehlt bei offenem Ende. */
  pausedUntil?: string;
  /** Gesetzt bei „Trotzdem machen“; entfernt bei „Wieder pausieren“. */
  pauseOverriddenAt?: string;
  /** Namen aller Einschränkungen mit einer Anpassung an dieser Zeile, auch nur mit Notiz. */
  adjustedBy?: string[];
  /** Die Notizen der Anpassungen, je eine Zeile unter dem Übungsnamen. */
  adjustmentNotes?: RestrictionNote[];
  /**
   * Nur die tatsächlich geänderten Werte, mit ihrem Wert vor der Anpassung - das
   * „statt …“. `null` heißt: Der Plan hatte keinen Wert, erst die Anpassung setzt
   * einen. Auch das ist eine Abweichung - 40 kg statt der freien Wahl nach den
   * letzten Werten.
   */
  targetsBeforeAdjustment?: {
    [Field in
      | 'workSetCount'
      | 'targetReps'
      | 'targetRepsMax'
      | 'targetSeconds'
      | 'targetWeight'
      | 'targetHeightCm']?: number | null;
  };
  /** Eine Anpassung trägt `holdProgression`: kein Steigerungshinweis. */
  progressionHeld?: boolean;
  /** Bei einem Ersatz: die Session-Zeile der pausierten Übung und der Name der Einschränkung. */
  replacementFor?: { sessionExerciseId: string; restrictionName: string };
  /** Gesetzt durch den Schalter in der Historie; entfernt beim Zurücknehmen. */
  excludedFromProgressAt?: string;
}

export interface WorkoutSetLog {
  id: string;
  sessionExerciseId: string;
  setKind: SetKind;
  side: Side;
  setNumber: number;
  reps?: number;
  seconds?: number;
  weight?: number;
  /** Gewähltes Band aus dem Katalog - trägt die Reihenfolge fürs Diagramm. */
  bandId?: string;
  /**
   * Name des Bands zum Zeitpunkt der Ausführung.
   *
   * Steht neben der Id, damit die Historie lesbar bleibt, wenn das Band später
   * umbenannt oder aus dem Katalog gelöscht wird: eine verwaiste Id kostet dann
   * nur den Punkt im Diagramm, nicht den Eintrag.
   */
  bandNameSnapshot?: string;
  /**
   * Erreichte Höhe in Zentimetern.
   *
   * Steht neben Gewicht und Band, nicht an deren Stelle: bei einem Step-Down
   * von einer 25-cm-Stufe können zusätzlich Kurzhanteln in den Händen liegen.
   * Eine eigene Zahl auch deshalb, weil Zentimeter kein Volumen in Kilo
   * ergeben und `sumWorkVolume` sie sonst mitrechnen würde.
   */
  heightCm?: number;
  completed: boolean;
  completedAt?: string;
}

export interface ExerciseTest {
  id: string;
  exerciseId: string;
  exerciseNameSnapshot: string;
  recordedAt: string;
  leftValue: number;
  rightValue: number;
  asymmetryPercent: number;
  notes?: string;
}

/**
 * Ein gelaufener Lauf. `date` ist ein lokaler Kalendertag (`YYYY-MM-DD`) und
 * wird nur über `parseLocalDate` gelesen. Die Pace wird nie gespeichert, sie
 * folgt aus Strecke und Dauer. Fehlende Höhenmeter oder fehlender Puls heißen
 * "nicht erfasst", nicht 0.
 */
export interface RunLog {
  id: string;
  date: string;
  distanceKm: number;
  durationSeconds: number;
  elevationGainM?: number;
  averageHeartRate?: number;
  notes?: string;
  /** Der Termin im Trainingsplan, den dieser Lauf erfüllt; ohne Integritätsprüfung. */
  planEntryId?: string;
  /** Was der Termin beim Eintragen vorsah - bleibt lesbar, auch wenn der Termin später verschwindet. */
  runPlanSnapshot?: RunPlanSnapshot;
  createdAt: string;
  updatedAt: string;
}

/** Art eines Termins im Trainingsplan. */
export type PlanEntryKind = 'workout' | 'run';

/** Die Vorgaben für einen Lauf; jede einzelne ist optional. */
export interface RunTarget {
  targetDistanceKm?: number;
  targetDurationSeconds?: number;
  targetElevationGainM?: number;
  targetAverageHeartRate?: number;
  /** Ziel-Pace in Sekunden pro Kilometer. */
  targetPaceSecondsPerKm?: number;
}

/**
 * Ein Einzeltermin im Trainingsplan: ein Workout oder ein Lauf an einem Tag.
 *
 * Der Plan ist eine Verabredung, keine Ausführung - eine Session oder ein
 * Lauf verweist auf den Termin, nicht umgekehrt. Ob er offen, belegt oder
 * erledigt ist, wird aus diesen Verweisen abgeleitet und nie gespeichert.
 */
export interface PlanEntry extends RunTarget {
  id: string;
  /** Ortszeit-Tag, `YYYY-MM-DD`. */
  date: string;
  /** Reihenfolge innerhalb des Tages, dicht ab 1. */
  orderInDay: number;
  kind: PlanEntryKind;
  /** Nur bei `workout`; ohne Integritätsprüfung, ein gelöschtes Workout lässt den Termin stehen. */
  templateId?: string;
  /** Nur bei `run`: der Name des Laufs. */
  title?: string;
  instructions?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

/** Der Termin, wie er beim Eintragen eines Laufs aussah. */
export interface RunPlanSnapshot extends RunTarget {
  title: string;
  date: string;
  instructions?: string;
}

export interface Program {
  id: string;
  name: string;
  activeWeek: number;
  /**
   * Tag, an dem Woche 1 des Programms begonnen hat (ISO-Datum, `YYYY-MM-DD`).
   *
   * Solange er gesetzt ist, läuft die Programmwoche von selbst mit dem
   * Kalender - `deriveProgramWeek` in [program.ts] zählt die Kalenderwochen
   * seit diesem Montag. Ohne den Wert bleibt es bei `activeWeek`, das von Hand
   * weitergeschaltet wird; additiv wie `includeWarmup`, damit bestehende
   * Programme unverändert weiterlaufen.
   */
  startedOn?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProgramWeek {
  id: string;
  programId: string;
  weekNumber: number;
  label?: string;
  /**
   * Was für eine Woche das ist - **rein beschreibend**.
   *
   * Nichts darf darauf verzweigen: weder `materializeSession` noch
   * `resolveWeekControl` noch `startSessionFromTemplate` lesen dieses Feld.
   * Es färbt den Chip und die Wochenüberschrift, mehr nicht. Die tatsächliche
   * Reduktion bleibt Handarbeit über Progressionsregeln - genau das hält die
   * Deload-Woche innerhalb von v1, dessen Vertrag Deload-Automatik
   * ausschließt. Wer hier eine Automatik anhängt, hat den Vertrag gebrochen.
   */
  kind?: 'deload' | 'test';
}

export interface ProgressionRule {
  id: string;
  templateExerciseId: string;
  programWeekId: string;
  /**
   * Zahl der Arbeitssätze für diese Woche.
   *
   * Das eine Feld, mit dem sich eine Deload-Woche wirklich ausdrücken lässt:
   * zwei Sätze statt vier. Wirkt nur auf künftige Materialisierungen - eine
   * bereits gestartete Session hat ihre Zeilen längst.
   */
  workSetCount?: number;
  targetReps?: number;
  /** Obere Wiederholungsspanne für diese Woche - siehe [WorkoutTemplateExercise]. */
  targetRepsMax?: number;
  targetSeconds?: number;
  targetWeight?: number;
  targetBandId?: string;
  /** Ziel-Höhe in Zentimetern - siehe `Exercise.tracksHeight`. */
  targetHeightCm?: number;
  notes?: string;
}

export interface MediaAsset {
  id: string;
  mimeType: string;
  fileName: string;
  byteSize: number;
  blob?: Blob;
  createdAt: string;
}

export interface AppSettings {
  id: 'app-settings';
  activeProgramId?: string;
  weekOverride?: number;
  /**
   * Zeitpunkt der letzten erfolgreichen Sicherung.
   *
   * Grundlage der Backup-Erinnerung: die gesamte Historie liegt nur lokal, und
   * eine vom Homescreen geloeschte iOS-Web-App nimmt ihren Speicher mit.
   */
  lastBackupAt?: string;
  /**
   * Zeitpunkt, an dem der Analyse-Export zuletzt für Claude kopiert wurde.
   *
   * Kein Backup, siehe Analyse-Export: ein eigenes Feld, damit das Kopieren
   * die Backup-Erinnerung nicht stilllegt. Grundlage des Abgleich-Status
   * "Seitdem: ...".
   */
  lastAnalysisCopiedAt?: string;
  /**
   * Signalton beim Ablauf der Timer.
   *
   * Additiv wie `includeWarmup`: `undefined` zählt als eingeschaltet, damit
   * bestehende Installationen den Ton bekommen, ohne dass eine Migration
   * jede Zeile anfassen müsste.
   */
  timerSoundEnabled?: boolean;
  /**
   * Bildschirm während einer laufenden Einheit wachhalten.
   *
   * Additiv wie `timerSoundEnabled`: `undefined` zählt als eingeschaltet. Das
   * abgeschaltete Display friert die App ein und verschluckt damit den
   * Signalton des Satz-Timers - siehe `lib/wake-lock.ts`.
   */
  keepScreenAwakeEnabled?: boolean;
  /**
   * Die zuletzt gewählte Audio-Wahl einer geführten Einheit: sie ist auf dem
   * Start-Screen vorausgewählt. Additiv; `undefined` heißt „nie gewählt“.
   */
  guidedAudioMode?: GuidedAudioMode;
  /**
   * Die zuletzt gewählte Stellung des Schalters „Mit Anleitung“ auf dem
   * Start-Screen. Additiv; `undefined` heißt aus.
   */
  guidedGuidance?: boolean;
  /**
   * „Übungsinfo vorlesen“: ob eine Krafteinheit die Info einer Übung von
   * selbst vorliest, sobald sie zum ersten Mal dran ist. Der Lautsprecher-Knopf
   * an der Übung geht unabhängig davon. Additiv wie `timerSoundEnabled`:
   * `undefined` zählt als an.
   */
  exerciseInfoSpeechEnabled?: boolean;
  exportSchemaVersion: number;
  updatedAt: string;
}

/**
 * Was ein Bibliotheks-Import geschrieben hat.
 *
 * Der Import legt Übungen, Workouts und Zuordnungen über den *Namen* an oder
 * ändert sie - danach ist an den Datensätzen selbst nicht mehr zu erkennen,
 * wann sie hereinkamen und woraus. Diese Zeile ist die einzige Antwort darauf.
 * `payloadHash` erkennt dieselbe Datei wieder, ohne sie aufzubewahren.
 */
export interface LibraryImportLog {
  id: string;
  importedAt: string;
  /** Dateiname oder "Eingefügter Text" - woher die Nutzlast kam. */
  sourceName?: string;
  payloadHash: string;
  createdExercises: number;
  updatedExercises: number;
  createdTemplates: number;
  updatedTemplates: number;
  createdAssignments: number;
  updatedAssignments: number;
  createdBandLevels: number;
  updatedBandLevels: number;
  /** Zuordnungen, die ein ersetztes Workout verloren hat. Fehlt bei älteren Zeilen. */
  removedAssignments?: number;
  /** Termine aus der Datei; fehlen bei älteren Zeilen. */
  createdPlanEntries?: number;
  updatedPlanEntries?: number;
  /** Offene Termine in `planRange`, die die Datei nicht nannte. */
  removedPlanEntries?: number;
  /** Einschränkungen aus der Datei; fehlen bei älteren Zeilen. */
  createdRestrictions?: number;
  updatedRestrictions?: number;
  liftedRestrictions?: number;
  reactivatedRestrictions?: number;
}

/**
 * Eine Einschränkung: pausiert oder passt Ziele über einen Zeitraum an, ohne
 * die Workouts anzufassen. Kommt nur über den Bibliotheks-Import; die App kann
 * sie nur aufheben. Siehe `docs/architecture/restrictions.md`.
 */
export interface Restriction {
  id: string;
  /** Anzeigename und Identität im Import (über `normalizeImportKey`). */
  name: string;
  /** Freitext, nur in der App und im Export. */
  reason?: string;
  /** Ortszeit-Tag `YYYY-MM-DD`, inklusive. */
  from: string;
  /** Ortszeit-Tag, inklusive; fehlt er, gilt die Einschränkung bis zum Aufheben. */
  until?: string;
  /** Gesetzt durch „Aufheben“ oder `lifted: true`; `lifted: false` entfernt ihn. */
  liftedAt?: string;
  pauses: RestrictionPause[];
  adjustments: RestrictionAdjustment[];
  createdAt: string;
  updatedAt: string;
}

/** Eine Übung; ohne `templateId` überall. */
export interface ExerciseTarget {
  exerciseId: string;
  templateId?: string;
}

/** Ein Schritt einer geführten Vorlage über den Namen; ohne `templateId` in allen, auch künftigen. */
export interface StepTarget {
  stepName: string;
  templateId?: string;
}

/** Die Ersatzübung einer pausierten Übung. */
export interface RestrictionReplacement {
  exerciseId: string;
  workSetCount: number;
  targetReps?: number;
  targetRepsMax?: number;
  targetSeconds?: number;
  targetWeight?: number;
  targetHeightCm?: number;
  /** Fehlt sie, erbt der Ersatz die Pause der pausierten Übung. */
  restSeconds?: number;
}

export type RestrictionPause = (ExerciseTarget & { replacement?: RestrictionReplacement }) | StepTarget;

export interface ExerciseAdjustment extends ExerciseTarget {
  workSetCount?: number;
  targetReps?: number;
  targetRepsMax?: number;
  targetSeconds?: number;
  targetWeight?: number;
  targetHeightCm?: number;
  note?: string;
  /** Unterdrückt nur den Steigerungshinweis, nicht die Wochenregel. */
  holdProgression?: boolean;
}

export interface StepAdjustment extends StepTarget {
  /** Ersetzt `GuidedStep.seconds`, mit derselben Bedeutung (beidseitig: Gesamtzeit). */
  seconds?: number;
  note?: string;
}

export type RestrictionAdjustment = ExerciseAdjustment | StepAdjustment;

/** Eine Notiz einer Anpassung samt dem Namen ihrer Einschränkung. */
export interface RestrictionNote {
  by: string;
  note: string;
}

/**
 * Die Art einer Session-Zeile unter Einschränkungen, für Oberfläche und
 * Export. Genau eine je Zeile, nach Rangfolge - siehe `sessionRestrictionKind`.
 */
export type RestrictionKind =
  | 'pausiert'
  | 'trotzdem'
  | 'angepasst'
  | 'ausgenommen'
  | 'ersatz'
  | 'gehalten'
  | 'hinweis';

export interface SessionBundle {
  session: WorkoutSession;
  sessionExercises: WorkoutSessionExercise[];
  setLogs: WorkoutSetLog[];
}

/**
 * Ein fertig erzeugter Ansagetext als MP3. Der Schlüssel (`id`) setzt sich aus
 * Stimme und Satz zusammen, gleiche Sätze teilen sich also einen Datensatz.
 * Liegt bewusst außerhalb des Backups - siehe `docs/architecture/import-export.md`.
 */
export interface Announcement {
  id: string;
  text: string;
  voice: string;
  /**
   * Die MP3 als Bytes, nicht als `Blob`: Web Audio braucht ohnehin einen
   * `ArrayBuffer`, und WebKit lehnt Blobs in IndexedDB je nach Kontext ab.
   */
  audio: ArrayBuffer;
  byteSize: number;
  /** Gemessene Länge der MP3. Fehlt bei älteren Datensätzen und wenn die Messung scheiterte. */
  durationMs?: number;
  createdAt: string;
}

/**
 * Der eine Datensatz der Sprachausgabe: Google-Schlüssel, Einstellungen und
 * Zeichenzähler pro UTC-Monat (`YYYY-MM`). Liegt außerhalb von `appSettings`
 * und kommt weder in Backup noch in Analyse-Export.
 */
export interface TtsConfig {
  id: 'tts-config';
  apiKey?: string;
  voice: string;
  languageCode: string;
  freeCharsPerMonth: number;
  pricePerMillionUsd: number;
  charsByMonth: Record<string, number>;
  updatedAt: string;
}
