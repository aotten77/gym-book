import { useEffect, useRef, useState } from "react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { GuidedEndDialog } from "@/components/GuidedEndDialog";
import { GuidedHintDialog } from "@/components/GuidedHintDialog";
import { GuidedSideTag } from "@/components/GuidedSideTag";
import { GuidedStage } from "@/components/GuidedStage";
import { Button, IconButton } from "@/components/ui/Button";
import { DONE_SURFACE } from "@/components/ui/StatusCard";
import { db } from "@/db/appDb";
import {
  getStepsAnnouncementAvailability,
  loadAnnouncementAudio,
} from "@/db/announcement-actions";
import {
  abortGuidedSession,
  completeGuidedSession,
  recordGuidedControl,
  setGuidedSessionAudioMode,
  type GuidedControl,
} from "@/db/guided-session-actions";
import {
  GUIDED_EXTEND_SECONDS,
  deriveGuidedRunState,
  keepsAnnouncement,
  type GuidedRunState,
} from "@/domain/guided-run";
import { GUIDED_ANNOUNCEMENT_DELAY_SECONDS } from "@/domain/guided-announcements";
import { guidedSideSeconds, type GuidedSection } from "@/domain/guided-steps";
import type {
  GuidedAudioMode,
  GuidedRun,
  GuidedStep,
  WorkoutSession,
} from "@/domain/models";
import { useNowTicker } from "@/hooks/useNowTicker";
import { formatStepClock } from "@/lib/format";
import {
  decodeAnnouncements,
  playDecodedAnnouncement,
  stopAnnouncement,
} from "@/lib/announcement-audio";
import {
  playGuidedCountTone,
  playGuidedGoTone,
  playGuidedSignal,
  primeTimerSound,
} from "@/lib/sound";
import { keepScreenAwake } from "@/lib/wake-lock";
import { cn } from "@/lib/utils";

/** Kleinschrift über einem Block - auf Tinte in gedämpftem Papier. */
const CAPTION_CLASSES =
  "text-[10px] font-bold uppercase tracking-[0.16em] text-stage-fg/60";

/** Der Umfang des Rings im Wechsel (Radius 56). */
const RING_CIRCUMFERENCE = 2 * Math.PI * 56;

/**
 * Der Screen der laufenden geführten Einheit und ihr Abschluss.
 *
 * Er liest die Session (Schritt-Snapshot und Ereignisse stehen in IndexedDB)
 * und leitet daraus bei jedem Takt den Stand ab - `deriveGuidedRunState` hat
 * keine Uhr, deshalb stimmt die Zeit nach Reload und Hintergrund von selbst.
 * Verpasste Signale fallen nach der Frische-Regel weg.
 *
 * Der Takt ist ein Viertelsekunden-Takt: die Restzeit rundet auf, und ein
 * Sekundentakt ließe den Wechsel bis zu eine Sekunde nach dem Ende der Übung
 * kommen. Das Signal selbst merkt sich seinen Schlüssel, damit es nur einmal
 * klingt, auch wenn der Stand mehrere Takte lang „fällig“ ist.
 *
 * Pause hält die Zeit an (Ereignisse, nicht Zustand im Screen) und zeigt den
 * Pause-Screen mit Weiter, Schritt neu starten und - nach Rückfrage - Einheit
 * beenden, das abbricht und den Plan-Termin offen lässt. „Beenden“ in der
 * Kopfzeile des Ablaufs führt direkt dorthin: Pause plus dieselbe Rückfrage.
 *
 * Stimme + Ton: nach dem Signal kommt die Ansage der nächsten Übung (zu Beginn
 * die der ersten), am Ende „Geschafft.“. Die MP3s werden beim Öffnen des
 * Screens einmal aus IndexedDB gelesen und dekodiert, im Ablauf geht nichts
 * ins Netz; fehlt eine Ansage oder lässt sie sich nicht dekodieren, bleibt es
 * beim Signal. Die Pille schaltet die Wahl um, ohne die Zeit zu berühren. Wie
 * beim Signal merkt sich der Screen den Schlüssel, damit nichts doppelt klingt.
 *
 * Das X verkleinert nur: die Einheit läuft weiter, und der Streifen der App
 * führt zurück. Solange der Screen zu ist, klingt nichts - der Ton gehört zu
 * diesem Screen. Dunkel ist alles, was läuft; auf jedem Screen steht höchstens
 * eine Lime-Fläche (die Übung, im Wechsel der Ring).
 */
export function GuidedRunPage() {
  const { sessionId } = useParams();
  const session = useLiveQuery(
    async () =>
      sessionId ? ((await db.workoutSessions.get(sessionId)) ?? null) : null,
    [sessionId],
  );

  if (session === undefined) {
    return (
      <GuidedStage label="Geführte Einheit" screen="loading" tone="dark">
        {null}
      </GuidedStage>
    );
  }

  if (!session?.guided || session.status === "aborted") {
    // Abgebrochen oder keine geführte Session: hier gibt es nichts zu zeigen.
    return <Navigate to="/" replace />;
  }

  return <GuidedRunScreen session={session} guided={session.guided} />;
}

function GuidedRunScreen({
  session,
  guided,
}: {
  session: WorkoutSession;
  guided: GuidedRun;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const isActive = session.status === "active";
  const now = useNowTicker(isActive, 250);
  const state = deriveGuidedRunState(guided.steps, guided.events, now);
  const playedSignals = useRef<Set<string>>(new Set());
  // Der Abschnitt, in dem der Hinweis aufging: ein Wechsel schließt ihn von selbst.
  const [hintSection, setHintSection] = useState<number | null>(null);
  const [isEndAsked, setIsEndAsked] = useState(false);

  // Der nächste Abschnittswechsel schließt den Hinweis - auch ein Sprung vor oder zurück:
  // ohne das ginge er beim Zurück in denselben Abschnitt wieder von selbst auf.
  useEffect(() => {
    if (hintSection !== null && hintSection !== state.sectionIndex) {
      setHintSection(null);
    }
  }, [hintSection, state.sectionIndex]);

  // Der Bildschirm bleibt an, solange die Einheit läuft - unabhängig von der
  // Einstellung: schläft iOS ein, friert es die App ein, und das Signal bleibt aus.
  useEffect(() => (isActive ? keepScreenAwake() : undefined), [isActive]);

  // Nach einem Reload ist der Ton noch gesperrt; die nächste Berührung gibt ihn frei.
  useEffect(() => {
    if (isActive) {
      primeTimerSound();
    }
  }, [isActive]);

  const audioMode: GuidedAudioMode = guided.audioMode ?? "tone";
  // Vollständig mit der jetzigen Stimme? Sonst ist „Stimme + Ton“ nicht wählbar.
  const availability = useLiveQuery(
    () => getStepsAnnouncementAvailability(guided.steps),
    [session.id],
  );
  const isVoiceAvailable = availability?.complete === true;
  const buffers = useRef<Map<string, AudioBuffer>>(new Map());
  const playedAnnouncements = useRef<Set<string>>(new Set());
  const [announcedKey, setAnnouncedKey] = useState<string | null>(null);
  // Jede fertig dekodierte Ansage weckt die Ansage-Wirkung: die erste ist beim Start fällig.
  const [decodedCount, setDecodedCount] = useState(0);
  const [isDecodingDone, setIsDecodingDone] = useState(false);

  // Einmal dekodieren, in beiden Modi: so kostet das Umschalten nichts.
  // In Ablauf-Reihenfolge und einzeln bereitgestellt, damit die erste Ansage nicht wartet.
  useEffect(() => {
    if (!isActive || !isVoiceAvailable) {
      return undefined;
    }

    let cancelled = false;

    buffers.current = new Map();
    setIsDecodingDone(false);

    void loadAnnouncementAudio(guided.steps)
      .then((audio) =>
        audio
          ? decodeAnnouncements(audio, (text, buffer) => {
              if (!cancelled) {
                buffers.current.set(text, buffer);
                setDecodedCount((count) => count + 1);
              }
            })
          : null,
      )
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setIsDecodingDone(true);
        }
      });

    return () => {
      cancelled = true;
    };
    // Die Schritte sind der Snapshot der Session und ändern sich nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, isVoiceAvailable, session.id]);

  const signalKey = isActive ? (state.dueSignal?.key ?? null) : null;
  // Die Art steckt im Schlüssel: sie wechselt nie ohne ihn.
  const signalKind = isActive ? (state.dueSignal?.kind ?? null) : null;
  const announcement =
    isActive && audioMode === "voice" ? state.dueAnnouncement : null;
  const announcementKey = announcement?.key ?? null;

  useEffect(() => {
    if (signalKey && !playedSignals.current.has(signalKey)) {
      playedSignals.current.add(signalKey);

      if (signalKind === "count") {
        playGuidedCountTone();
      } else if (signalKind === "go") {
        playGuidedGoTone();
      } else {
        playGuidedSignal();
      }
    }
  }, [signalKey, signalKind]);

  /*
   * Ein neuer Abschnitt, eine Pause oder „Nur Ton“ macht die laufende Ansage
   * hinfällig - außer im natürlichen Lauf vom Wechsel in die Übung dahinter
   * (`keepsAnnouncement`): dort spricht die Anleitung in die Übung hinein,
   * bis deren Ende, ein Sprung oder eine Pause sie stoppt. Steht vor der
   * Ansage-Wirkung: beim Abschnittswechsel erst stoppen, dann die neue
   * spielen. Nach einer Pause wird die Anleitung nicht wiederholt.
   */
  const lastPosition = useRef({ sectionIndex: state.sectionIndex, phase: state.phase });

  useEffect(() => {
    const prev = lastPosition.current;
    const next = { sectionIndex: state.sectionIndex, phase: state.phase };

    lastPosition.current = next;

    if (!keepsAnnouncement(prev, next)) {
      stopAnnouncement();
    }
  }, [state.sectionIndex, state.phase]);

  useEffect(() => {
    stopAnnouncement();
  }, [audioMode]);

  useEffect(() => () => stopAnnouncement(), []);

  useEffect(() => {
    if (!announcement || playedAnnouncements.current.has(announcement.key)) {
      return;
    }

    const buffer = buffers.current.get(announcement.text);

    // Beim Start dekodiert sie womöglich noch: warten, solange sie frisch ist.
    if (!buffer && !isDecodingDone) {
      return;
    }

    playedAnnouncements.current.add(announcement.key);
    setAnnouncedKey(announcement.key);

    if (buffer) {
      // Nur das Ende einer Übung hat ein Signal vor sich; Start und Sprung nicht.
      playDecodedAnnouncement(
        buffer,
        announcement.key.startsWith("announce:exercise-end")
          ? GUIDED_ANNOUNCEMENT_DELAY_SECONDS
          : 0,
      );
    }
    // Der Schlüssel genügt: `announcement` ist bei jedem Takt ein neues Objekt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announcementKey, decodedCount, isDecodingDone]);

  const anchors = {
    "data-guided-audio": audioMode,
    "data-guided-announced": announcedKey ?? undefined,
  } as const;

  // Das automatische Ende. Die Aktion prüft selbst, ob es erreicht ist.
  const isFinishedRun = isActive && state.phase === "finished";

  useEffect(() => {
    if (isFinishedRun) {
      void completeGuidedSession(session.id).catch(() => {});
    }
  }, [isFinishedRun, session.id]);

  function control(type: GuidedControl) {
    // Ungültig (zweiter Tipp, schon zu Ende): der Stand aus der DB bleibt maßgeblich.
    void recordGuidedControl(session.id, type).catch(() => {});
  }

  function toggleAudioMode() {
    const next: GuidedAudioMode = audioMode === "voice" ? "tone" : "voice";

    // Die Aktion lehnt „Stimme + Ton“ ohne Ansagen ab; die Pille ist dann ohnehin aus.
    void setGuidedSessionAudioMode(session.id, next).catch(() => {});
  }

  const audioPill = {
    audioMode,
    canUseVoice: isVoiceAvailable,
    onToggle: toggleAudioMode,
  };

  /** „Beenden“ im Ablauf: hält die Zeit an und stellt die Rückfrage im Pause-Screen. */
  function askEnd() {
    control("pause");
    setIsEndAsked(true);
  }

  function endRun() {
    setIsEndAsked(false);
    void abortGuidedSession(session.id)
      .catch(() => {})
      .then(() => navigate("/", { replace: true }));
  }

  function handleClose() {
    if (location.key === "default") {
      navigate("/");
      return;
    }

    navigate(-1);
  }

  if (state.phase === "finished") {
    return (
      <GuidedFinishedScreen
        name={session.templateNameSnapshot}
        steps={guided.steps}
        state={state}
        anchors={anchors}
        onDone={() => navigate("/", { replace: true })}
      />
    );
  }

  const current = state.current;
  const step = guided.steps[state.stepIndex];
  const isHintOpen =
    hintSection === state.sectionIndex && Boolean(step?.hint || step?.guidance);

  if (!current || !step) {
    return null;
  }

  // Eine Pause steht hell - auch pausiert: der Screen behält den Ton des Abschnitts.
  const tone = current.pause ? "light" : "dark";
  const pauseAnchor = current.pause ? "true" : undefined;

  if (state.phase === "paused") {
    return (
      <GuidedStage
        label={session.templateNameSnapshot}
        screen="pause"
        tone={tone}
        anchors={anchors}
      >
        <div
          data-guided-run
          data-guided-phase="paused"
          data-guided-pause={pauseAnchor}
          data-guided-section={current.kind}
          data-guided-now={state.stepIndex}
          data-guided-remaining={state.remainingSeconds}
          className="flex min-h-0 flex-1 flex-col"
        >
          <RunTop
            state={state}
            stepCount={guided.steps.length}
            onClose={handleClose}
            audio={audioPill}
          />

          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_13.1rem] gap-[18px] pt-2.5">
            <div className="flex min-w-0 flex-col justify-center opacity-70">
              {/* Volle Farbe: gedämpft läge das Symbol auf Papier unter 3:1. */}
              <p className={cn(CAPTION_CLASSES, "text-stage-fg")}>
                <Pause size={14} fill="currentColor" aria-hidden="true" />
                <span className="sr-only">Pausiert</span>
              </p>
              <h1
                data-guided-name
                className="mt-1 break-words font-display text-[34px] font-extrabold leading-[1.02] tracking-[-0.03em]"
              >
                {step.name}
                {current.side ? <GuidedSideTag side={current.side} /> : null}
              </h1>
              <p
                data-guided-clock
                className="mt-2 font-display text-[72px] font-extrabold leading-[0.9] tracking-[-0.05em] tabular-nums"
              >
                {formatStepClock(state.remainingSeconds)}
              </p>
            </div>

            <div className="flex flex-col items-stretch justify-center gap-2">
              <Button
                variant="primary"
                className={cn(PAPER_BUTTON_CLASSES, "gap-1.5")}
                onClick={() => control("resume")}
              >
                <Play size={14} fill="currentColor" aria-hidden="true" />
                Weiter
              </Button>
              <Button
                variant="secondary"
                className={cn(SOFT_BUTTON_CLASSES, "bg-stage-fg/10")}
                onClick={() => control("restart")}
              >
                Schritt neu starten
              </Button>
              <Button
                variant="secondary"
                className={cn(
                  SOFT_BUTTON_CLASSES,
                  "bg-transparent text-stage-fg/60",
                )}
                onClick={() => setIsEndAsked(true)}
              >
                Einheit beenden …
              </Button>
            </div>
          </div>
        </div>

        {isEndAsked ? (
          <GuidedEndDialog
            onConfirm={endRun}
            onCancel={() => setIsEndAsked(false)}
          />
        ) : null}
      </GuidedStage>
    );
  }

  return (
    <GuidedStage
      label={session.templateNameSnapshot}
      screen="run"
      tone={tone}
      anchors={anchors}
    >
      <div
        data-guided-run
        data-guided-phase={state.phase}
        data-guided-pause={pauseAnchor}
        data-guided-section={current.kind}
        data-guided-now={state.stepIndex}
        data-guided-remaining={state.remainingSeconds}
        className="flex min-h-0 flex-1 flex-col"
      >
        <RunTop
          state={state}
          stepCount={guided.steps.length}
          onClose={handleClose}
          onEnd={askEnd}
          audio={audioPill}
        />

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_13.1rem] gap-[18px] pt-2.5">
          {current.kind === "exercise" ? (
            <ExerciseLeft
              state={state}
              steps={guided.steps}
              notes={
                guided.adjustedSteps?.find(
                  (adjusted) => adjusted.index === state.stepIndex,
                )?.notes
              }
              onOpenHint={() => setHintSection(state.sectionIndex)}
            />
          ) : current.pause ? (
            <PauseLeft
              section={current}
              step={step}
              onOpenHint={() => setHintSection(state.sectionIndex)}
            />
          ) : (
            <TransitionLeft
              section={current}
              step={step}
              onOpenHint={() => setHintSection(state.sectionIndex)}
            />
          )}

          <div className="flex flex-col items-stretch justify-center gap-2">
            {current.kind === "exercise" ? (
              <>
                <p
                  data-guided-clock
                  className="text-center font-display text-[84px] font-extrabold leading-[0.9] tracking-[-0.05em] tabular-nums"
                >
                  {formatStepClock(state.remainingSeconds)}
                </p>
                <button
                  type="button"
                  className={cn(PLUS_CLASSES)}
                  onClick={() => control("extend")}
                >
                  +{GUIDED_EXTEND_SECONDS} s
                </button>
              </>
            ) : (
              <CountdownRing
                tone={current.pause ? "ink" : "highlight"}
                remainingSeconds={state.remainingSeconds}
                fraction={
                  (current.startSeconds +
                    current.seconds -
                    state.elapsedSeconds) /
                  current.seconds
                }
              />
            )}
            <div className="flex items-center gap-2">
              <IconButton
                label="Zurück"
                className={cn(ROUND_ICON_CLASSES)}
                onClick={() => control("back")}
              >
                <SkipBack size={18} fill="currentColor" aria-hidden="true" />
              </IconButton>
              {current.kind === "exercise" ? (
                <Button
                  variant="primary"
                  aria-label="Pausieren"
                  className={cn(PAPER_BUTTON_CLASSES, "min-w-0 flex-1 px-2")}
                  onClick={() => control("pause")}
                >
                  <Pause size={16} fill="currentColor" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  variant="primary"
                  className={cn(PAPER_BUTTON_CLASSES, "min-w-0 flex-1 px-2")}
                  onClick={() => control("startNow")}
                >
                  Sofort starten
                </Button>
              )}
              {current.kind === "exercise" ? (
                <IconButton
                  label="Überspringen"
                  className={cn(ROUND_ICON_CLASSES)}
                  onClick={() => control("skip")}
                >
                  <SkipForward
                    size={18}
                    fill="currentColor"
                    aria-hidden="true"
                  />
                </IconButton>
              ) : (
                <IconButton
                  label="Pausieren"
                  className={cn(ROUND_ICON_CLASSES)}
                  onClick={() => control("pause")}
                >
                  <Pause size={16} fill="currentColor" aria-hidden="true" />
                </IconButton>
              )}
            </div>
          </div>
        </div>
      </div>

      {isHintOpen ? (
        <GuidedHintDialog
          title={step.name}
          hint={step.hint}
          guidance={step.guidance}
          footer={
            <span className="flex items-center justify-between gap-3">
              <span>Die Zeit läuft weiter</span>
              <span className="font-display text-xl font-extrabold tabular-nums text-accent-contrast">
                {formatStepClock(state.remainingSeconds)}
              </span>
            </span>
          }
          onClose={() => setHintSection(null)}
        />
      ) : null}
    </GuidedStage>
  );
}

/** Papier auf Tinte: die Hauptaktion des Screens, ohne Lime. */
const PAPER_BUTTON_CLASSES =
  "rounded-full bg-stage-fg text-stage-bg hover:opacity-90 focus-visible:ring-stage-fg focus-visible:ring-offset-stage-bg";

/** „+15 s“: ein leiser Knopf, mindestens 44 px hoch. */
const PLUS_CLASSES =
  "mx-auto inline-flex min-h-touch items-center rounded-full bg-stage-fg/10 px-4 text-xs font-bold text-stage-fg hover:bg-stage-fg/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stage-fg focus-visible:ring-offset-2 focus-visible:ring-offset-stage-bg";

/** Zurück und Überspringen: runde Symbolknöpfe neben der Hauptaktion. */
const ROUND_ICON_CLASSES =
  "rounded-full border-transparent bg-stage-fg/10 text-stage-fg hover:bg-stage-fg/20 focus-visible:ring-stage-fg focus-visible:ring-offset-stage-bg";

/** Die leisen Aktionen daneben. */
const SOFT_BUTTON_CLASSES =
  "rounded-full text-stage-fg hover:bg-stage-fg/20 focus-visible:ring-stage-fg focus-visible:ring-offset-stage-bg";

/**
 * Die Kopfzeile von Ablauf und Pause: Verkleinern, Fortschritt, Restzeit,
 * Audio und - nur im Ablauf - „Beenden“ (der Pause-Screen hat seinen eigenen).
 */
function RunTop({
  state,
  stepCount,
  onClose,
  onEnd,
  audio,
}: {
  state: GuidedRunState;
  stepCount: number;
  onClose: () => void;
  onEnd?: () => void;
  audio: AudioPillProps;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <IconButton
        label="Verkleinern"
        className="rounded-full border-transparent bg-stage-fg/10 text-stage-fg hover:bg-stage-fg/20 focus-visible:ring-stage-fg focus-visible:ring-offset-stage-bg"
        onClick={onClose}
      >
        <X size={14} aria-hidden="true" />
      </IconButton>
      <ProgressSegments state={state} />
      <span
        data-guided-meta
        className="whitespace-nowrap text-[11px] tabular-nums text-stage-fg/60"
      >
        {describeMeta(state, stepCount)}
      </span>
      <AudioPill {...audio} />
      {onEnd ? (
        <button
          type="button"
          data-guided-end-button
          onClick={onEnd}
          className={TOP_PILL_CLASSES}
        >
          <Square size={11} fill="currentColor" aria-hidden="true" />
          Beenden
        </button>
      ) : null}
    </div>
  );
}

/** Die leisen Pillen der Kopfzeile: Audio und Beenden, mindestens 44 px hoch. */
const TOP_PILL_CLASSES =
  "inline-flex min-h-touch items-center gap-1.5 whitespace-nowrap rounded-full bg-stage-fg/10 px-2.5 text-[11px] font-bold text-stage-fg hover:bg-stage-fg/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stage-fg focus-visible:ring-offset-2 focus-visible:ring-offset-stage-bg disabled:cursor-not-allowed disabled:opacity-45";

interface AudioPillProps {
  audioMode: GuidedAudioMode;
  /** Alle Ansagen da: nur dann lässt sich auf „Stimme + Ton“ schalten. */
  canUseVoice: boolean;
  onToggle: () => void;
}

/**
 * Die Pille der Kopfzeile: zeigt die Audio-Wahl, ein Tipp schaltet um. Ohne
 * vollständige Ansagen steht sie auf „Nur Ton“ und ist aus. Ein leiser Knopf
 * auf Tinte - Lime bleibt dem Namen oder dem Ring.
 */
function AudioPill({ audioMode, canUseVoice, onToggle }: AudioPillProps) {
  const isVoice = audioMode === "voice";
  const Icon = isVoice ? Volume2 : VolumeX;

  return (
    <button
      type="button"
      data-guided-audio-pill={audioMode}
      aria-label={isVoice ? "Stimme + Ton, tippen für Nur Ton" : "Nur Ton, tippen für Stimme + Ton"}
      disabled={!isVoice && !canUseVoice}
      onClick={onToggle}
      className={TOP_PILL_CLASSES}
    >
      <Icon size={13} aria-hidden="true" />
      {isVoice ? "Stimme + Ton" : "Nur Ton"}
    </button>
  );
}

/**
 * „3 / 12 · noch 15:20“ in der Übung, „Wechsel · noch 14:55“ davor, „Pause ·
 * noch 14:55“ in einem langen Wechsel.
 */
function describeMeta(state: GuidedRunState, stepCount: number): string {
  const rest = `noch ${formatStepClock(state.remainingTotalSeconds)}`;

  switch (state.current?.kind) {
    case "transition":
      return state.current.pause ? `Pause · ${rest}` : `Wechsel · ${rest}`;
    case "sideSwitch":
      return `Seitenwechsel · ${rest}`;
    default:
      return `${state.stepIndex + 1} / ${stepCount} · ${rest}`;
  }
}

/**
 * Ein Segment je Schritt: erledigte gedämpft, der laufende in Weiß teilgefüllt.
 *
 * Weiß und nicht Lime, damit Lime auf dem Screen nur einmal vorkommt.
 */
function ProgressSegments({ state }: { state: GuidedRunState }) {
  return (
    <div
      role="progressbar"
      aria-label="Fortschritt der Einheit"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(state.progress * 100)}
      data-guided-progress={state.progress.toFixed(3)}
      className="flex flex-1 gap-[3px]"
    >
      {state.stepProgress.map((fraction, index) => {
        const isDone = fraction >= 1;
        const isNow = index === state.stepIndex;

        return (
          <i
            key={index}
            data-guided-segment={isDone ? "done" : isNow ? "now" : "todo"}
            className="relative h-1 flex-1 overflow-hidden rounded-sm bg-stage-fg/15"
          >
            <span
              className={cn(
                "absolute inset-y-0 left-0 rounded-sm",
                isNow ? "bg-stage-fg" : "bg-stage-fg/55",
              )}
              style={{
                width: `${Math.round((isDone ? 1 : isNow ? fraction : 0) * 100)}%`,
              }}
            />
          </i>
        );
      })}
    </div>
  );
}

function InfoButton({
  stepName,
  onOpen,
}: {
  stepName: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Hinweis: ${stepName}`}
      onClick={onOpen}
      className="-my-2 ml-1 inline-grid h-11 w-11 place-items-center rounded-full align-middle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stage-fg"
    >
      <span
        aria-hidden="true"
        className="grid h-7 w-7 place-items-center rounded-full bg-stage-fg/15 font-serif text-base font-bold italic leading-none tracking-normal text-stage-fg"
      >
        i
      </span>
    </button>
  );
}

/** Dauer der Übung für den Vorschau-Block: „0:45“, bei einem beidseitigen Schritt „je Seite“. */
function describeUpcomingDuration(step: GuidedStep): string {
  const clock = formatStepClock(guidedSideSeconds(step));

  return step.bothSides ? `${clock} je Seite` : clock;
}

/**
 * Links in der Übung: sie in Lime, darunter die nächste groß in Weiß. Die
 * Notizen einer Einschränkung stehen als Textzeile unter dem Namen - ohne
 * Ansage, denn die Ansagen sind vorab erzeugt und eine Notiz hat keine.
 */
function ExerciseLeft({
  state,
  steps,
  notes,
  onOpenHint,
}: {
  state: GuidedRunState;
  steps: readonly GuidedStep[];
  notes?: { by: string; note: string }[];
  onOpenHint: () => void;
}) {
  const current = state.current;
  const step = steps[state.stepIndex];
  const next = state.nextExercise;
  const nextStep = next ? steps[next.stepIndex] : undefined;

  return (
    <div className="flex min-w-0 flex-col justify-center">
      <p className={CAPTION_CLASSES}>Jetzt</p>
      <h1
        data-guided-name
        className="mt-1 break-words font-display text-[34px] font-extrabold leading-[1.02] tracking-[-0.03em] text-highlight"
      >
        {step.name}
        {current?.side ? <GuidedSideTag side={current.side} /> : null}
        {step.hint || step.guidance ? (
          <InfoButton stepName={step.name} onOpen={onOpenHint} />
        ) : null}
      </h1>
      {notes?.map((note, index) => (
        <p
          key={`${note.by}-${index}`}
          data-guided-note
          className="mt-1 break-words text-[13px] leading-snug text-stage-fg/75"
        >
          {note.note}
        </p>
      ))}

      <p className={cn(CAPTION_CLASSES, "mt-4")}>Als Nächstes</p>
      {next && nextStep ? (
        <>
          <p
            data-guided-next
            className="mt-1 break-words font-display text-[25px] font-extrabold leading-[1.05] tracking-[-0.03em]"
          >
            {nextStep.name}
            {next.side ? <GuidedSideTag side={next.side} /> : null}
          </p>
          <p className="mt-[5px] text-[13px] tabular-nums text-stage-fg/60">
            {formatStepClock(next.seconds)}
          </p>
        </>
      ) : (
        <p
          data-guided-next
          className="mt-1 font-display text-[25px] font-extrabold leading-[1.05] tracking-[-0.03em]"
        >
          Ende der Einheit
        </p>
      )}
    </div>
  );
}

/** Links im Wechsel und im Seitenwechsel: was gleich kommt, groß in Weiß. */
function TransitionLeft({
  section,
  step,
  onOpenHint,
}: {
  section: GuidedSection;
  step: GuidedStep;
  onOpenHint: () => void;
}) {
  const isSideSwitch = section.kind === "sideSwitch";

  return (
    <div className="flex min-w-0 flex-col justify-center">
      <p className={CAPTION_CLASSES}>
        {isSideSwitch ? "Seite wechseln" : "Als Nächstes"}
      </p>
      <h1
        data-guided-name
        className="mt-1 break-words font-display text-[34px] font-extrabold leading-[1.02] tracking-[-0.03em]"
      >
        {step.name}
        {isSideSwitch ? <GuidedSideTag side="left" done /> : null}
        {section.side ? <GuidedSideTag side={section.side} /> : null}
        {step.hint || step.guidance ? (
          <InfoButton stepName={step.name} onOpen={onOpenHint} />
        ) : null}
      </h1>
      <p className="mt-[5px] text-[13px] tabular-nums text-stage-fg/60">
        {describeUpcomingDuration(step)}
      </p>
    </div>
  );
}

/**
 * Links in einer Pause: groß „Pause“, darunter, was danach kommt - Tinte auf
 * Papier, ohne Lime: in der Pause ist nichts „jetzt dran“.
 */
function PauseLeft({
  section,
  step,
  onOpenHint,
}: {
  section: GuidedSection;
  step: GuidedStep;
  onOpenHint: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <p className="font-display text-[72px] font-extrabold uppercase leading-[0.9] tracking-[-0.03em]">
        Pause
      </p>
      <p className={cn(CAPTION_CLASSES, "mt-4")}>Danach</p>
      <h1
        data-guided-name
        className="mt-1 break-words font-display text-[25px] font-extrabold leading-[1.05] tracking-[-0.03em]"
      >
        {step.name}
        {section.side ? <GuidedSideTag side={section.side} /> : null}
        {step.hint || step.guidance ? (
          <InfoButton stepName={step.name} onOpen={onOpenHint} />
        ) : null}
      </h1>
      <p className="mt-[5px] text-[13px] tabular-nums text-stage-fg/60">
        {describeUpcomingDuration(step)}
      </p>
    </div>
  );
}

/**
 * Der Ring im Wechsel: zählt still herunter, ohne Ticks. Im kurzen Wechsel
 * ist er die eine Lime-Fläche; in der Pause steht er in Tinte - Lime ist auf
 * Papier nicht lesbar und hieße „jetzt dran“.
 */
function CountdownRing({
  tone,
  remainingSeconds,
  fraction,
}: {
  tone: "highlight" | "ink";
  remainingSeconds: number;
  /** Wie viel vom Wechsel noch übrig ist, 1 bis 0. */
  fraction: number;
}) {
  const clamped = Math.min(1, Math.max(0, fraction));

  return (
    <div data-guided-ring className="relative mx-auto h-32 w-32">
      <svg width="128" height="128" viewBox="0 0 128 128" aria-hidden="true">
        <circle
          cx="64"
          cy="64"
          r="56"
          fill="none"
          className="stroke-stage-fg/15"
          strokeWidth="8"
        />
        <circle
          cx="64"
          cy="64"
          r="56"
          fill="none"
          className={tone === "ink" ? "stroke-stage-fg" : "stroke-highlight"}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - clamped)}
          transform="rotate(-90 64 64)"
        />
      </svg>
      <b
        data-guided-clock
        className="absolute inset-0 grid place-items-center font-display text-[62px] font-extrabold tabular-nums"
      >
        {remainingSeconds}
      </b>
    </div>
  );
}

/**
 * Der Abschluss (Screen 6): die Forest-Karte mit den Kennzahlen.
 *
 * Gespeichert ist längst: das automatische Ende hat die Session abgeschlossen,
 * bevor jemand „Fertig“ tippt. Es steht auch nach einem Reload wieder da.
 * Lime gibt es hier nicht - nichts ist mehr „jetzt dran“.
 */
function GuidedFinishedScreen({
  name,
  steps,
  state,
  anchors,
  onDone,
}: {
  name: string;
  steps: readonly GuidedStep[];
  state: GuidedRunState;
  anchors: Record<`data-${string}`, string | undefined>;
  onDone: () => void;
}) {
  return (
    <GuidedStage label={name} screen="finished" tone="dark" anchors={anchors}>
      <div
        data-guided-done
        className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_13.1rem] items-center gap-[18px]"
      >
        <section className={cn(DONE_SURFACE, "p-4")}>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] opacity-75">
            Erledigt
          </p>
          <h1 className="mt-1 break-words font-display text-[26px] font-extrabold leading-[1.02] tracking-[-0.03em]">
            {name}
          </h1>
          <dl className="mt-3 grid grid-cols-2 gap-2">
            <Stat
              label="Dauer"
              value={formatStepClock(Math.round(state.totalSeconds))}
            />
            <Stat
              label="Schritte"
              value={`${steps.length - state.skippedStepIndexes.length}/${steps.length}`}
            />
          </dl>
        </section>

        <div className="flex flex-col justify-center">
          {/* Papier auf Tinte: „Fertig“ ist eine Handlung, kein Zustand. */}
          <Button
            variant="primary"
            className="rounded-full bg-accent-contrast text-accent hover:opacity-90 focus-visible:ring-accent-contrast focus-visible:ring-offset-accent"
            onClick={onDone}
          >
            Fertig
          </Button>
        </div>
      </div>
    </GuidedStage>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] bg-success-contrast/10 px-2.5 py-[9px]">
      <dt className="text-[10px] font-bold uppercase tracking-[0.12em] opacity-70">
        {label}
      </dt>
      <dd className="font-display text-2xl font-extrabold tabular-nums">
        {value}
      </dd>
    </div>
  );
}
