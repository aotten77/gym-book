import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  findAvailableAnnouncementTexts,
  generateAnnouncementTexts,
  loadAnnouncementAudioForTexts,
} from '@/db/announcement-actions';
import { buildExerciseSpeech } from '@/domain/exercise-speech';
import type { WorkoutSessionExercise } from '@/domain/models';
import {
  getAnnouncementTag,
  getSharedAudioContext,
  playAudioBufferWhenAwake,
  primeTimerSound,
  setAmbientAudioSession,
  stopAnnouncement,
  subscribeAnnouncement,
} from '@/lib/sound';
import { useUiStore } from '@/store/ui-store';

/*
 * Die Übungsinfo einer laufenden Krafteinheit: vorlesen, was zur Übung
 * gehört, sobald sie dran ist - für das Training mit Kopfhörern.
 *
 * Gesprochen wird genau wie in geführten Einheiten: vorab bei Google erzeugte
 * MP3s aus der Tabelle `announcements`, abgespielt über Web Audio mit der
 * Audio-Sitzung `ambient`, damit Musik weiterläuft. Es läuft immer nur eine
 * Ansage (`sound.ts`); jede neue und jeder Timer-Ton beendet die vorige.
 *
 * Die Regeln:
 * - Dran ist die Übung, deren Fokus-Sheet offen ist und auf der der Fokus
 *   liegt. Sie liest einmal pro Session von selbst vor (Einstellung
 *   „Übungsinfo vorlesen“), danach nur noch auf den Lautsprecher-Knopf.
 * - Wer die Übung verlässt - andere Übung, Liste, Seite, App im Hintergrund -,
 *   beendet die Ansage sofort. Nichts wartet, nichts läuft nach.
 * - Fehlende Sätze entstehen im Hintergrund, sobald die Einheit offen ist;
 *   das Training wartet nie darauf. Ohne Schlüssel, offline oder über dem
 *   Freikontingent bleibt es still (keine Kostenfrage mitten im Training).
 */

const TAG_PREFIX = 'exercise-info:';

export type ExerciseSpeechStatus =
  /** Die Ansage dieser Übung klingt gerade. */
  | 'playing'
  /** Abspielbereit. */
  | 'ready'
  /** Wird gerade erzeugt. */
  | 'pending'
  /** Noch nicht erzeugt - der Knopf versucht es. */
  | 'missing';

interface UseExerciseSpeechOptions {
  sessionId: string;
  /** Nur eine laufende Einheit spricht und erzeugt. */
  isActive: boolean;
  exercises: readonly WorkoutSessionExercise[];
  /** Live aus der Bibliothek, wie im Info-Modal. */
  instructionsByExerciseId: Readonly<Record<string, string | undefined>>;
  /** Die Übung, die dran ist - `null`, solange die Liste offen ist. */
  currentExerciseId: string | null;
  /** „Übungsinfo vorlesen“: von selbst vorlesen und im Hintergrund erzeugen. */
  autoEnabled: boolean;
}

function tagFor(sessionExerciseId: string) {
  return `${TAG_PREFIX}${sessionExerciseId}`;
}

export function useExerciseSpeech({
  sessionId,
  isActive,
  exercises,
  instructionsByExerciseId,
  currentExerciseId,
  autoEnabled,
}: UseExerciseSpeechOptions) {
  const spoken = useUiStore((state) => state.exerciseInfoSpoken);
  const markSpoken = useUiStore((state) => state.markExerciseInfoSpoken);
  const playingTag = useSyncExternalStore(
    subscribeAnnouncement,
    getAnnouncementTag,
    (): string | null => null,
  );

  const textById = useMemo(
    () =>
      new Map(
        exercises.map((exercise) => [
          exercise.id,
          buildExerciseSpeech({
            name: exercise.exerciseNameSnapshot,
            unilateral: exercise.unilateral,
            workSetCount: exercise.workSetCount,
            targetReps: exercise.targetReps,
            targetRepsMax: exercise.targetRepsMax,
            targetSeconds: exercise.targetSeconds,
            targetWeight: exercise.targetWeight,
            targetBandNameSnapshot: exercise.targetBandNameSnapshot,
            targetHeightCm: exercise.targetHeightCm,
            loadKind: exercise.loadKind,
            notes: exercise.notes,
            adjustmentNotes: exercise.adjustmentNotes,
            instructions: instructionsByExerciseId[exercise.exerciseId],
          }),
        ]),
      ),
    [exercises, instructionsByExerciseId],
  );
  // Ein Schlüssel aus Zeichenketten, damit die Abfrage nicht bei jedem Emit neu startet.
  const textsKey = [...textById.values()].join('\u0001');
  const available = useLiveQuery(
    () => findAvailableAnnouncementTexts([...new Set(textsKey ? textsKey.split('\u0001') : [])]),
    [textsKey],
  );

  const [pendingTexts, setPendingTexts] = useState<ReadonlySet<string>>(new Set());
  const [generationRound, setGenerationRound] = useState(0);
  const isGeneratingRef = useRef(false);
  /** Was diese Seite schon zu erzeugen versucht hat - ein Fehlschlag wiederholt sich nicht im Kreis. */
  const attemptedRef = useRef(new Set<string>());
  const decodedRef = useRef(new Map<string, AudioBuffer>());
  /** Zählt jede Bitte um Start oder Stopp; ein Abspielen, das danach erst fertig dekodiert, entfällt. */
  const requestRef = useRef(0);
  const currentRef = useRef(currentExerciseId);
  /** Ein Tipp auf den Knopf, dessen Satz erst noch entsteht. */
  const wantedRef = useRef<string | null>(null);

  currentRef.current = currentExerciseId;

  /** Erzeugt Sätze und führt sie so lange als „wird erzeugt“, bis die Erzeugung zurück ist. */
  const runGeneration = useCallback(async (texts: readonly string[]) => {
    for (const text of texts) {
      attemptedRef.current.add(text);
    }

    setPendingTexts((current) => new Set([...current, ...texts]));

    try {
      await generateAnnouncementTexts(texts);
    } finally {
      setPendingTexts((current) => new Set([...current].filter((text) => !texts.includes(text))));
    }
  }, []);

  /** Die Erzeugung im Hintergrund: eine Runde zur Zeit. */
  const generateInBackground = useCallback(
    (texts: readonly string[]) => {
      if (isGeneratingRef.current || texts.length === 0) {
        return;
      }

      isGeneratingRef.current = true;
      void runGeneration(texts).finally(() => {
        isGeneratingRef.current = false;
        // Was während der Erzeugung dazukam (eine ergänzte Übung), kommt in der nächsten Runde.
        setGenerationRound((round) => round + 1);
      });
    },
    [runGeneration],
  );

  const stop = useCallback(() => {
    requestRef.current += 1;
    wantedRef.current = null;

    // Auf dieser Seite spricht nichts anderes über `sound.ts` - und eine Ansage, die
    // noch auf das Wecken des Kontexts wartet, trägt noch keine Kennung.
    stopAnnouncement();
  }, []);

  const play = useCallback(async (sessionExerciseId: string, text: string) => {
    const request = (requestRef.current += 1);
    let buffer = decodedRef.current.get(text);

    if (!buffer) {
      try {
        const data = (await loadAnnouncementAudioForTexts([text])).get(text);
        const context = getSharedAudioContext();

        if (!data || !context) {
          return;
        }

        buffer = await context.decodeAudioData(data);
        decodedRef.current.set(text, buffer);
      } catch {
        // Eine kaputte MP3 ist kein Grund, das Training zu stören.
        return;
      }
    }

    if (
      request !== requestRef.current ||
      currentRef.current !== sessionExerciseId ||
      document.visibilityState === 'hidden'
    ) {
      return;
    }

    playAudioBufferWhenAwake(buffer, 0, tagFor(sessionExerciseId));
  }, []);

  const hasSpoken = (sessionExerciseId: string) =>
    spoken?.sessionId === sessionId && spoken.sessionExerciseIds.includes(sessionExerciseId);

  // Im Hintergrund erzeugen, was fehlt - die Übung, die dran ist, zuerst.
  useEffect(() => {
    if (!isActive || !autoEnabled || !available) {
      return;
    }

    const ordered = [
      ...(currentExerciseId ? [textById.get(currentExerciseId)] : []),
      ...textById.values(),
    ].filter((text): text is string => Boolean(text));
    const missing = [...new Set(ordered)].filter(
      (text) => !available.has(text) && !attemptedRef.current.has(text),
    );

    generateInBackground(missing);
  }, [autoEnabled, available, currentExerciseId, generateInBackground, generationRound, isActive, textById]);

  /*
   * Verlassen heißt verstummen: der Aufräumer läuft, sobald eine andere Übung
   * dran ist, das Sheet zugeht (`null`) oder die Seite verschwindet - also
   * auch bei Beenden und Abbrechen der Einheit. Er steht vor dem Effekt, der
   * die neue Übung startet, damit erst gestoppt und dann gespielt wird.
   */
  useEffect(() => stop, [currentExerciseId, stop]);

  // App im Hintergrund: sofort still. Beim Zurückkommen läuft nichts von selbst weiter.
  useEffect(() => {
    const handleHidden = () => {
      if (document.visibilityState === 'hidden') {
        stop();
      }
    };
    const handlePageHide = () => stop();

    document.addEventListener('visibilitychange', handleHidden);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleHidden);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [stop]);

  const currentText = currentExerciseId ? textById.get(currentExerciseId) : undefined;
  const currentReady = Boolean(currentText && available?.has(currentText));
  const currentSpoken = currentExerciseId ? hasSpoken(currentExerciseId) : true;

  // Von selbst: einmal pro Übung und Session - auch, wenn der Satz erst nach dem Öffnen fertig wird.
  useEffect(() => {
    if (!isActive || !currentExerciseId || !currentText || !currentReady) {
      return;
    }

    const wanted = wantedRef.current === currentExerciseId;

    if (!wanted && (!autoEnabled || currentSpoken)) {
      return;
    }

    wantedRef.current = null;
    markSpoken(sessionId, currentExerciseId);
    void play(currentExerciseId, currentText);
  }, [
    autoEnabled,
    currentExerciseId,
    currentReady,
    currentSpoken,
    currentText,
    isActive,
    markSpoken,
    play,
    sessionId,
  ]);

  /**
   * Der Lautsprecher-Knopf: startet oder stoppt die Ansage dieser Übung, auch
   * zum Wiederholen. Aus der Geste heraus aufrufen - dort wird der Ton
   * freigeschaltet. Fehlt der Satz noch, wird er erzeugt und danach gespielt,
   * sofern die Übung dann noch dran ist.
   */
  const toggle = useCallback(
    (sessionExerciseId: string) => {
      setAmbientAudioSession();
      primeTimerSound();

      if (getAnnouncementTag() === tagFor(sessionExerciseId)) {
        stop();
        return;
      }

      const text = textById.get(sessionExerciseId);

      if (!text) {
        return;
      }

      markSpoken(sessionId, sessionExerciseId);

      if (available?.has(text)) {
        void play(sessionExerciseId, text);
        return;
      }

      stop();
      wantedRef.current = sessionExerciseId;

      // Läuft dieser Satz schon in einer Erzeugung mit, genügt es zu warten.
      if (!pendingTexts.has(text)) {
        void runGeneration([text]);
      }
    },
    [available, markSpoken, pendingTexts, play, runGeneration, sessionId, stop, textById],
  );

  const statusOf = useCallback(
    (sessionExerciseId: string): ExerciseSpeechStatus => {
      const text = textById.get(sessionExerciseId);

      if (playingTag === tagFor(sessionExerciseId)) {
        return 'playing';
      }

      if (text && available?.has(text)) {
        return 'ready';
      }

      return text && pendingTexts.has(text) ? 'pending' : 'missing';
    },
    [available, pendingTexts, playingTag, textById],
  );

  return { statusOf, toggle };
}
