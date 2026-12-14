import { describeSpokenDuration } from '@/domain/guided-announcements';
import type { LoadKind, RestrictionNote } from '@/domain/models';
import { parseMarkdownLite, toPlainText, type Inline, type MarkdownBlock } from '@/lib/markdown-lite';

/*
 * Die Übungsinfo zum Vorlesen: was eine Krafteinheit sagt, wenn eine Übung
 * dran ist. Wer mit Kopfhörern trainiert, liest den Bildschirm nicht - die
 * Ansage ersetzt den Blick auf Kopf, Notiz und Info-Modal.
 *
 * Rein wie [guided-announcements.ts]: dieselbe Funktion bestimmt den Satz für
 * die Erzeugung und für das Abspielen, die beiden können also nie
 * auseinanderlaufen. Gesprochen wird über die MP3s der geführten Einheiten
 * (Google TTS, eine Stimme) - deshalb muss der Text schon hier so dastehen,
 * wie man ihn hören will: die Stimme liest, was dasteht.
 */

/** Was die Ansage aus einer Session-Zeile und ihrer Übung braucht. */
export interface ExerciseSpeechInput {
  /** `exerciseNameSnapshot` - der Name, den auch die Bühne zeigt. */
  name: string;
  unilateral: boolean;
  workSetCount: number;
  targetReps?: number;
  targetRepsMax?: number;
  targetSeconds?: number;
  targetWeight?: number;
  targetBandNameSnapshot?: string;
  targetHeightCm?: number;
  loadKind?: LoadKind;
  /** Die Notiz der Zuordnung: die Vorgabe für genau diese Einheit. */
  notes?: string;
  /** Die Notizen der Anpassungen aus dem Snapshot der Einschränkungen. */
  adjustmentNotes?: readonly RestrictionNote[];
  /** `Exercise.instructions` (Markdown), live aus der Bibliothek. */
  instructions?: string;
}

/** Die Überschrift, deren Abschnitt mitgelesen wird - alle anderen nicht. */
const SPOKEN_SECTION = 'achtung';

const UNITS: Record<number, string> = {
  0: 'null',
  1: 'eins',
  2: 'zwei',
  3: 'drei',
  4: 'vier',
  5: 'fünf',
  6: 'sechs',
  7: 'sieben',
  8: 'acht',
  9: 'neun',
  10: 'zehn',
  11: 'elf',
  12: 'zwölf',
  13: 'dreizehn',
  14: 'vierzehn',
  15: 'fünfzehn',
  16: 'sechzehn',
  17: 'siebzehn',
  18: 'achtzehn',
  19: 'neunzehn',
};

const TENS: Record<number, string> = {
  2: 'zwanzig',
  3: 'dreißig',
  4: 'vierzig',
  5: 'fünfzig',
  6: 'sechzig',
  7: 'siebzig',
  8: 'achtzig',
  9: 'neunzig',
};

/**
 * Eine ganze Zahl von 0 bis 999 als deutsches Zahlwort - „neunzig“,
 * „einundzwanzig“, „hundertachtzig“. Darüber bleiben es Ziffern: dort liest
 * die Stimme sie ohnehin richtig, und ein Zahlwort braucht es nur, wo zwei
 * Zahlen ohne Wort dazwischen stehen („90/90“).
 */
export function spellGermanNumber(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > 999) {
    return String(value);
  }

  if (value < 20) {
    return UNITS[value];
  }

  if (value < 100) {
    const unit = value % 10;
    const tens = TENS[Math.floor(value / 10)];

    return unit === 0 ? tens : `${unit === 1 ? 'ein' : UNITS[unit]}und${tens}`;
  }

  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const prefix = `${hundreds === 1 ? '' : UNITS[hundreds]}hundert`;

  return rest === 0 ? prefix : `${prefix}${rest === 1 ? 'eins' : spellGermanNumber(rest)}`;
}

/** „82,5“ als „82 Komma 5“; ganze Zahlen bleiben Ziffern. */
function spokenNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ' Komma ');
}

const LETTER = 'A-Za-zÄÖÜäöüß';
const NUMBER = String.raw`\d+(?:[.,]\d+)?`;

/**
 * Abkürzungen, die die Stimme Buchstabe für Buchstabe läse. Jedes Muster
 * beginnt mit `(^|[^\p{L}])`, damit nur ganze Wörter treffen („li.“, nicht
 * das Ende von „Pendeli.“) - ein Lookbehind wäre kürzer, bricht aber älteres
 * Safari schon beim Laden des Moduls.
 */
const ABBREVIATIONS: [RegExp, string][] = [
  [/(^|[^\p{L}])z\.\s?B\./gu, 'zum Beispiel'],
  [/(^|[^\p{L}])u\.\s?a\./gu, 'unter anderem'],
  [/(^|[^\p{L}])Wdhl?\.?(?![\p{L}])/gu, 'Wiederholungen'],
  [/(^|[^\p{L}])Sek\.?(?![\p{L}])/gu, 'Sekunden'],
  [/(^|[^\p{L}])Min\.?(?![\p{L}])/gu, 'Minuten'],
  [/(^|[^\p{L}])bzw\./gu, 'beziehungsweise'],
  [/(^|[^\p{L}])ggf\./gu, 'gegebenenfalls'],
  [/(^|[^\p{L}])evtl\./gu, 'eventuell'],
  [/(^|[^\p{L}])inkl\./gu, 'inklusive'],
  [/(^|[^\p{L}])mind\./gu, 'mindestens'],
  [/(^|[^\p{L}])max\./gu, 'maximal'],
  [/(^|[^\p{L}])ca\./gu, 'circa'],
  [/(^|[^\p{L}])li\./gu, 'links'],
  [/(^|[^\p{L}])re\./gu, 'rechts'],
];

/**
 * Ersetzt eine Abkürzung, ohne das Satzende zu verschlucken: „12 Wdh. Dann
 * …“ behält seinen Punkt, „12 Wdh. pro Seite“ nicht.
 */
function replaceAbbreviation(text: string, pattern: RegExp, word: string): string {
  return text.replace(pattern, (match: string, prefix: string, offset: number, whole: string) => {
    if (!match.endsWith('.')) {
      return `${prefix}${word}`;
    }

    const after = whole.slice(offset + match.length);

    return /^\s*($|[A-ZÄÖÜ])/.test(after) ? `${prefix}${word}.` : `${prefix}${word}`;
  });
}

/**
 * Macht einen Text aussprechbar - nach denselben Regeln, die
 * `docs/claude-projekt/import-format.md` für `spokenName` und `guidance`
 * vorgibt, nur hier von der App selbst angewandt, weil Anleitungen und
 * Notizen für das Lesen geschrieben sind.
 *
 * Bewusst ein fester Katalog statt einer allgemeinen Normalisierung: was
 * nicht darin steht, bleibt stehen, wie es ist. Die Stimme liest Ziffern und
 * gewöhnliche Wörter selbst richtig.
 */
export function toSpeakableText(text: string): string {
  let result = text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

  // Markdown-Reste in Klartext (Notizen tragen keins, aber es steht trotzdem mal eins drin).
  result = result.replace(/[*#`]/g, '').replace(/_/g, ' ');

  for (const [pattern, word] of ABBREVIATIONS) {
    result = replaceAbbreviation(result, pattern, word);
  }

  // „3 x 12“, „3×12“, „3 à 12“ → „3 mal 12“; „2x täglich“ → „2 mal täglich“.
  result = result.replace(/(\d)\s*[x×à]\s*(?=\d)/g, '$1 mal ');
  result = result.replace(new RegExp(String.raw`(\d)\s*[x×]\s+(?=[${LETTER}])`, 'g'), '$1 mal ');

  /*
   * Spannen: „35–45“ → „35 bis 45“. Nur genau zwei Zahlen - eine Kette wie
   * das Tempo „3-1-1“ ist keine Spanne und bleibt stehen.
   */
  result = result.replace(
    new RegExp(String.raw`${NUMBER}(?:\s*[–—-]\s*${NUMBER})+`, 'g'),
    (match) => {
      const parts = match.split(/\s*[–—-]\s*/);

      return parts.length === 2 ? `${parts[0]} bis ${parts[1]}` : match;
    },
  );

  // „90/90“ → „neunzig neunzig“: zwei Zahlen ohne Wort dazwischen.
  result = result.replace(/\b(\d{1,3})\s*\/\s*(\d{1,3})\b/g, (_, left: string, right: string) =>
    `${spellGermanNumber(Number(left))} ${spellGermanNumber(Number(right))}`,
  );
  // „Katze/Kuh“ → „Katze und Kuh“.
  result = result.replace(new RegExp(String.raw`([${LETTER}])\s*/\s*(?=[${LETTER}])`, 'g'), '$1 und ');

  // Vorzeichen und „ungefähr“ vor einer Zahl.
  result = result.replace(/(^|[\s(])\+\s*(?=\d)/g, '$1plus ');
  result = result.replace(/(^|[\s(])~\s*(?=\d)/g, '$1circa ');

  // Einheiten hinter einer Zahl.
  result = result.replace(/(\d)\s*kg(?![\p{L}])/gu, '$1 Kilo');
  result = result.replace(/(^|[^\p{L}])kg(?![\p{L}])/gu, '$1Kilo');
  result = result.replace(/(\d)\s*cm(?![\p{L}])/gu, '$1 Zentimeter');
  result = result.replace(/(\d+)\s*s(?![\p{L}\d-])/gu, (_, value: string) =>
    `${value} ${value === '1' ? 'Sekunde' : 'Sekunden'}`,
  );
  // „5s-Pause“ → „5-Sekunden-Pause“.
  result = result.replace(/(\d+)\s*s-(?=\p{L})/gu, '$1-Sekunden-');
  result = result.replace(/(\d+)\s*min\.?(?![\p{L}])/gu, (_, value: string) =>
    `${value} ${value === '1' ? 'Minute' : 'Minuten'}`,
  );
  result = result.replace(/\s*°/g, ' Grad');
  result = result.replace(/(\d)\s*%/g, '$1 Prozent');

  /*
   * Dezimalzahlen: „15.8“ und „82,5“ → „15 Komma 8“, „82 Komma 5“. Ein Datum
   * („30.09.“) ist keine: zwei Ziffern, Punkt, höchstens zwei Ziffern, Punkt.
   */
  result = result.replace(
    /\b(\d+)([.,])(\d+)\b(\.?)/g,
    (match, whole: string, separator: string, fraction: string, dot: string) => {
      const isDate = separator === '.' && dot === '.' && whole.length <= 2 && fraction.length <= 2;

      return isDate ? match : `${whole} Komma ${fraction}${dot}`;
    },
  );

  // Klammern werden zu Kommas, Gedankenstriche zu Pausen, Zeichen zu Wörtern.
  result = result.replace(/\s*\(\s*/g, ', ').replace(/\s*\)/g, ',');
  result = result.replace(/\s+[–—-]\s+/g, ', ');
  result = result.replace(/\s*&\s*/g, ' und ');
  result = result.replace(/\s*(→|->)\s*/g, ', dann ');

  return result
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?:;])/g, '$1')
    .replace(/,+/g, ',')
    .replace(/,([.!?:;])/g, '$1')
    .replace(/^[,\s]+|[,\s]+$/g, '')
    .trim();
}

/** Ein Satz mit Schlusszeichen - so legt die Stimme zwischen zwei Punkten eine Pause ein. */
function asSentence(text: string): string | undefined {
  const spoken = toSpeakableText(text);

  if (!spoken) {
    return undefined;
  }

  if (/[.!?]$/.test(spoken)) {
    return spoken;
  }

  return `${spoken.replace(/[:;]$/, '')}.`;
}

/** Die kursive Verlaufszeile („*Neu seit 30.09., …*“) - nie vorgelesen. */
function isEmphasisOnly(line: Inline[]): boolean {
  const visible = line.filter((span) => span.text.trim());

  return visible.length > 0 && visible.every((span) => span.emphasis);
}

function blockLines(block: MarkdownBlock): Inline[][] {
  if (block.kind === 'list') {
    return block.items;
  }

  return block.kind === 'paragraph' ? block.lines : [];
}

/**
 * Was aus der Anleitung gesprochen wird: die Ausführung vor der ersten
 * Überschrift und der Abschnitt „### Achtung“. „Steigerung“, „Warum“ und
 * die kursive Verlaufszeile bleiben stumm - sie helfen beim Planen, nicht am
 * Gerät. Jeder Listenpunkt und jede Zeile wird ein eigener Satz.
 */
export function extractSpokenInstructions(instructions?: string): string[] {
  const sentences: string[] = [];
  let section: 'intro' | 'spoken' | 'silent' = 'intro';

  for (const block of parseMarkdownLite(instructions ?? '')) {
    if (block.kind === 'heading') {
      const title = toPlainText(block.content).trim().replace(/[:.!]+$/, '').toLowerCase();

      section = title === SPOKEN_SECTION ? 'spoken' : 'silent';

      if (section === 'spoken') {
        sentences.push('Achtung.');
      }

      continue;
    }

    if (section === 'silent') {
      continue;
    }

    for (const line of blockLines(block)) {
      if (isEmphasisOnly(line)) {
        continue;
      }

      const sentence = asSentence(toPlainText(line));

      if (sentence) {
        sentences.push(sentence);
      }
    }
  }

  // Eine Überschrift ohne gesprochenen Inhalt sagt nichts.
  return sentences.at(-1) === 'Achtung.' ? sentences.slice(0, -1) : sentences;
}

/**
 * Das Ziel aus der Zuordnung, gesprochen: „3 Sätze, je 12 Wiederholungen,
 * 80 Kilo“. Bei einseitigen Übungen gilt die Vorgabe je Seite. `undefined`,
 * wenn die Zeile kein Ziel trägt.
 */
export function describeSpokenTarget(input: ExerciseSpeechInput): string | undefined {
  const parts: string[] = [];

  if (input.workSetCount > 0) {
    parts.push(`${input.workSetCount} ${input.workSetCount === 1 ? 'Satz' : 'Sätze'}`);

    const perSet: string[] = [];

    if (typeof input.targetReps === 'number') {
      const max = input.targetRepsMax;
      const reps =
        typeof max === 'number' && max > input.targetReps
          ? `${input.targetReps} bis ${max} Wiederholungen`
          : `${input.targetReps} ${input.targetReps === 1 ? 'Wiederholung' : 'Wiederholungen'}`;

      perSet.push(reps);
    }

    if (typeof input.targetSeconds === 'number') {
      perSet.push(describeSpokenDuration(input.targetSeconds));
    }

    if (perSet.length > 0) {
      parts.push(`je ${perSet.join(' und ')}${input.unilateral ? ' je Seite' : ''}`);
    } else if (input.unilateral) {
      parts[parts.length - 1] += ' je Seite';
    }
  }

  if (typeof input.targetHeightCm === 'number') {
    parts.push(`Höhe ${spokenNumber(input.targetHeightCm)} Zentimeter`);
  }

  if (typeof input.targetWeight === 'number' && input.loadKind !== 'band') {
    parts.push(`${spokenNumber(input.targetWeight)} Kilo`);
  }

  if (input.targetBandNameSnapshot?.trim()) {
    parts.push(`Band ${toSpeakableText(input.targetBandNameSnapshot)}`);
  }

  return parts.length > 0 ? parts.join(', ') : undefined;
}

/**
 * Der ganze Ansagetext einer Übung, in dieser Reihenfolge: Name, Ziel,
 * Notiz der Zuordnung, Notizen der Einschränkungen, Ausführung und
 * „Achtung“. Ein Satz - eine MP3; die Punkte dazwischen geben die Pausen.
 */
export function buildExerciseSpeech(input: ExerciseSpeechInput): string {
  const target = describeSpokenTarget(input);
  const sentences = [
    asSentence(input.name),
    target ? `${target}.` : undefined,
    input.notes ? asSentence(input.notes) : undefined,
    ...(input.adjustmentNotes ?? []).map((entry) => asSentence(entry.note)),
    ...extractSpokenInstructions(input.instructions),
  ];

  return sentences.filter((sentence): sentence is string => Boolean(sentence)).join(' ');
}
