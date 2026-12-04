import type { GuidedStep } from '@/domain/models';
import {
  guidedSideSeconds,
  isGuidedPause,
  plannedTransitionSeconds,
  resolveGuidedSections,
  type GuidedSide,
} from '@/domain/guided-steps';

/*
 * Der Text der Ansagen einer geführten Vorlage. Rein: dieselbe Funktion, die
 * den Satz baut, bestimmt auch, welche Sätze eine Vorlage braucht - so kann
 * der Ablauf nie eine Ansage verlangen, die die Erzeugung nicht kannte.
 */

export const GUIDED_DONE_TEXT = 'Geschafft.';

/**
 * Die Ansage vor der rechten Seite: der Seitenwechsel dauert nur 3 s, ein
 * ganzer Satz mit Name und Dauer würde dort abgeschnitten.
 */
export const GUIDED_SWITCH_TEXT = 'Wechsel.';

/**
 * Wie lange nach dem Wechselsignal die Ansage beginnt: das Signal dauert 0,4 s,
 * dazu eine kurze Atempause - nacheinander statt übereinander. Der Player
 * wartet so lange.
 */
export const GUIDED_ANNOUNCEMENT_DELAY_SECONDS = 0.7;

/**
 * Der Wechsel vor einer Übung mit Anleitung: fest, gleich wie lang die
 * Anleitung ist (eine geplante Pause bleibt, wie sie ist). Die Uhr der Übung
 * startet danach, die Anleitung spricht in die Übung hinein weiter.
 */
export const GUIDED_GUIDANCE_TRANSITION_SECONDS = 5;

/** Bis hierhin (einschließlich) in Sekunden, darüber in Minuten. */
const SECONDS_LIMIT = 90;

/** „75 Sekunden“, „2 Minuten“, „2 Minuten 30“, „1 Minute“. */
export function describeSpokenDuration(seconds: number): string {
  const total = Math.round(seconds);

  if (total <= SECONDS_LIMIT) {
    return `${total} ${total === 1 ? 'Sekunde' : 'Sekunden'}`;
  }

  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  const minuteText = `${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'}`;

  return rest === 0 ? minuteText : `${minuteText} ${rest}`;
}

/**
 * „Als Nächstes: Taube, links, 75 Sekunden“; die Seite fehlt bei einseitigen
 * Schritten. Trägt der Schritt `guidanceSeconds` (nur im Snapshot), folgt die
 * Anleitung im selben Satz - aber nicht vor der rechten Seite.
 */
export function buildNextAnnouncement(
  step: Pick<
    GuidedStep,
    'name' | 'spokenName' | 'seconds' | 'bothSides' | 'guidance' | 'guidanceSeconds'
  >,
  side?: GuidedSide,
): string {
  const name = step.spokenName?.trim() || step.name;
  const parts = [name];

  if (side) {
    parts.push(side === 'left' ? 'links' : 'rechts');
  }

  // Bei einem beidseitigen Schritt die Zeit dieser Seite, nicht die des ganzen Schritts.
  parts.push(describeSpokenDuration(guidedSideSeconds(step)));

  const next = `Als Nächstes: ${parts.join(', ')}`;
  const guidance = step.guidance?.trim();

  return step.guidanceSeconds !== undefined && guidance && side !== 'right'
    ? `${next}. ${guidance}`
    : next;
}

/**
 * Der Satz, der eine Übung ankündigt: vor der rechten Seite eines
 * beidseitigen Schritts nur „Wechsel.“, sonst `buildNextAnnouncement`.
 */
export function announcementTextFor(
  step: Parameters<typeof buildNextAnnouncement>[0],
  side?: GuidedSide,
): string {
  return side === 'right' ? GUIDED_SWITCH_TEXT : buildNextAnnouncement(step, side);
}

/**
 * Alle Sätze einer Vorlage, ohne die „Stimme + Ton“ nicht geht - ohne
 * Duplikate, in der Reihenfolge des Ablaufs: eine Ansage je Übung (die vor
 * dem ersten Wechsel eingeschlossen; vor einer rechten Seite keine) und am
 * Ende „Geschafft.“.
 */
export function requiredAnnouncementTexts(steps: readonly GuidedStep[]): string[] {
  const texts = new Set<string>();

  for (const section of resolveGuidedSections(steps)) {
    if (section.kind === 'exercise' && section.side !== 'right') {
      texts.add(buildNextAnnouncement(steps[section.stepIndex], section.side));
    }
  }

  texts.add(GUIDED_DONE_TEXT);

  return [...texts];
}

/**
 * Sätze, die erzeugt werden, aber „Stimme + Ton“ nicht sperren: „Wechsel.“
 * für Vorlagen mit beidseitigem Schritt. Fehlt er, bleibt der Seitenwechsel
 * still - so braucht keine Vorlage nach einem Update erst einen
 * Erzeugungslauf.
 */
export function optionalAnnouncementTexts(steps: readonly GuidedStep[]): string[] {
  return steps.some((step) => step.bothSides) ? [GUIDED_SWITCH_TEXT] : [];
}

/**
 * Die Sätze mit Anleitung für **Vorlagen**schritte: je Schritt mit Anleitung
 * einer (vor der ersten bzw. einzigen Seite), in Schrittreihenfolge. Gebaut
 * über `buildNextAnnouncement` mit einem Platzhalter-`guidanceSeconds`, damit
 * Erzeugung, Messung und Ablauf garantiert denselben Satz meinen.
 */
export function requiredGuidanceTexts(
  steps: readonly GuidedStep[],
): { stepIndex: number; text: string }[] {
  return steps.flatMap((step, stepIndex) =>
    step.guidance?.trim()
      ? [
          {
            stepIndex,
            text: buildNextAnnouncement(
              { ...step, guidanceSeconds: 1 },
              step.bothSides ? 'left' : undefined,
            ),
          },
        ]
      : [],
  );
}

/**
 * Setzt an jedem Schritt mit Anleitung `guidanceSeconds` auf die festen
 * `GUIDED_GUIDANCE_TRANSITION_SECONDS` - vor einer geplanten Pause
 * (`isGuidedPause`) auf deren Länge - eine Kopie, die Eingabe bleibt
 * unverändert. `null`, wenn kein Schritt eine Anleitung hat oder für einen
 * die gemessene Dauer fehlt (der Satz ist dann nicht sicher abspielbar):
 * dann läuft die Einheit ohne Anleitung.
 */
export function applyGuidance(
  steps: readonly GuidedStep[],
  durationsByText: ReadonlyMap<string, number>,
): GuidedStep[] | null {
  const guided = requiredGuidanceTexts(steps);

  if (guided.length === 0) {
    return null;
  }

  const result = steps.map((step) => ({ ...step }));

  for (const { stepIndex, text } of guided) {
    if (!durationsByText.has(text)) {
      return null;
    }

    // Eine geplante Pause bleibt so lang wie geplant; jeder andere Wechsel fest 5 s.
    result[stepIndex].guidanceSeconds = isGuidedPause(steps, stepIndex)
      ? plannedTransitionSeconds(steps, stepIndex)
      : GUIDED_GUIDANCE_TRANSITION_SECONDS;
  }

  return result;
}
