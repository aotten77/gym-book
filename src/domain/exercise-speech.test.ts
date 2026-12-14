import { describe, expect, it } from 'vitest';
import {
  buildExerciseSpeech,
  describeSpokenTarget,
  extractSpokenInstructions,
  spellGermanNumber,
  toSpeakableText,
  type ExerciseSpeechInput,
} from '@/domain/exercise-speech';

/*
 * Die Anleitungen hier sind erfunden, folgen aber dem Aufbau der echten aus
 * der Bibliothek (siehe anleitungstexte.md außerhalb des Repos): Liste ohne
 * Überschrift, dann `### Steigerung`, `### Achtung`, `### Warum`, am Ende die
 * kursive Verlaufszeile.
 */
const FULL_INSTRUCTIONS = [
  '- **Beispielpolster** unterlegen',
  '- 3 x 12 Wdh., 2 s oben halten',
  '- Beispielgelenk bleibt ca. 90° gebeugt',
  '',
  '### Steigerung',
  'Start 20 kg, +2,5 kg pro Woche.',
  '',
  '### Achtung',
  'Bei Ziehen im Beispielgelenk sofort abbrechen.',
  '',
  '### Warum',
  'Erfundener Beispielgrund.',
  '',
  '*Neu seit 01.01., Beispielquelle.*',
].join('\n');

function input(overrides: Partial<ExerciseSpeechInput> = {}): ExerciseSpeechInput {
  return { name: 'Beispiel A', unilateral: false, workSetCount: 3, ...overrides };
}

describe('spellGermanNumber', () => {
  it('schreibt Zahlen bis 999 aus', () => {
    expect(spellGermanNumber(0)).toBe('null');
    expect(spellGermanNumber(12)).toBe('zwölf');
    expect(spellGermanNumber(21)).toBe('einundzwanzig');
    expect(spellGermanNumber(90)).toBe('neunzig');
    expect(spellGermanNumber(101)).toBe('hunderteins');
    expect(spellGermanNumber(180)).toBe('hundertachtzig');
    expect(spellGermanNumber(245)).toBe('zweihundertfünfundvierzig');
  });

  it('lässt größere und gebrochene Zahlen als Ziffern', () => {
    expect(spellGermanNumber(1000)).toBe('1000');
    expect(spellGermanNumber(2.5)).toBe('2.5');
  });
});

describe('toSpeakableText', () => {
  it('spricht Abkürzungen und Einheiten aus', () => {
    expect(toSpeakableText('12 Wdh. pro Seite')).toBe('12 Wiederholungen pro Seite');
    expect(toSpeakableText('20 kg')).toBe('20 Kilo');
    expect(toSpeakableText('Stufe 25 cm')).toBe('Stufe 25 Zentimeter');
    expect(toSpeakableText('2 s oben halten')).toBe('2 Sekunden oben halten');
    expect(toSpeakableText('1 s Pause')).toBe('1 Sekunde Pause');
    expect(toSpeakableText('90s halten')).toBe('90 Sekunden halten');
    expect(toSpeakableText('Beispielwinkel 90°')).toBe('Beispielwinkel 90 Grad');
  });

  it('behält das Satzende hinter einer Abkürzung', () => {
    expect(toSpeakableText('Danach 12 Wdh. Dann Pause.')).toBe('Danach 12 Wiederholungen. Dann Pause.');
    expect(toSpeakableText('Am Ende 12 Wdh.')).toBe('Am Ende 12 Wiederholungen.');
  });

  it('macht aus Multiplikation „mal“', () => {
    expect(toSpeakableText('3 x 12')).toBe('3 mal 12');
    expect(toSpeakableText('3x12')).toBe('3 mal 12');
    expect(toSpeakableText('3 × 12')).toBe('3 mal 12');
    expect(toSpeakableText('3 à 12')).toBe('3 mal 12');
    expect(toSpeakableText('2x täglich')).toBe('2 mal täglich');
  });

  it('macht aus Spannen „bis“, lässt aber ein Tempo stehen', () => {
    expect(toSpeakableText('35–45 s')).toBe('35 bis 45 Sekunden');
    expect(toSpeakableText('8-10 Wdh')).toBe('8 bis 10 Wiederholungen');
    expect(toSpeakableText('Tempo 3-1-1')).toBe('Tempo 3-1-1');
  });

  it('spricht zwei Zahlen mit Schrägstrich aus und verbindet Wörter mit „und“', () => {
    expect(toSpeakableText('90/90 Beispieldehnung')).toBe('neunzig neunzig Beispieldehnung');
    expect(toSpeakableText('Beispiel A/Beispiel B')).toBe('Beispiel A und Beispiel B');
  });

  it('liest den Dezimalpunkt und das Dezimalkomma als „Komma“', () => {
    expect(toSpeakableText('15.8 kg')).toBe('15 Komma 8 Kilo');
    expect(toSpeakableText('+2,5 kg')).toBe('plus 2 Komma 5 Kilo');
    expect(toSpeakableText('2,5–5 kg')).toBe('2 Komma 5 bis 5 Kilo');
  });

  it('lässt ein Datum unangetastet', () => {
    expect(toSpeakableText('seit 01.01. dabei')).toBe('seit 01.01. dabei');
  });

  it('löst Abkürzungen, Klammern und Gedankenstriche auf', () => {
    expect(toSpeakableText('z. B. ca. 3 Runden')).toBe('zum Beispiel circa 3 Runden');
    expect(toSpeakableText('Beispiel A li. und re. gleich')).toBe('Beispiel A links und rechts gleich');
    expect(toSpeakableText('Polster (dick) unterlegen')).toBe('Polster, dick, unterlegen');
    expect(toSpeakableText('Langsam – kontrolliert')).toBe('Langsam, kontrolliert');
  });

  it('entfernt Markdown-Reste', () => {
    expect(toSpeakableText('**fett** und `code` # weg')).toBe('fett und code weg');
  });
});

describe('extractSpokenInstructions', () => {
  it('liest die Ausführung und „Achtung“, nicht Steigerung, Warum und Verlauf', () => {
    expect(extractSpokenInstructions(FULL_INSTRUCTIONS)).toEqual([
      'Beispielpolster unterlegen.',
      '3 mal 12 Wiederholungen, 2 Sekunden oben halten.',
      'Beispielgelenk bleibt circa 90 Grad gebeugt.',
      'Achtung.',
      'Bei Ziehen im Beispielgelenk sofort abbrechen.',
    ]);
  });

  it('nimmt einen Absatz Zeile für Zeile und überspringt eine kursive Zeile davor', () => {
    expect(
      extractSpokenInstructions('Langsam absenken\nOben kurz halten\n\n*Neu seit 01.01.*'),
    ).toEqual(['Langsam absenken.', 'Oben kurz halten.']);
  });

  it('erkennt „Achtung“ auch mit Doppelpunkt und anderer Ebene', () => {
    expect(extractSpokenInstructions('## Achtung:\n- Nie ins Beispielmuster')).toEqual([
      'Achtung.',
      'Nie ins Beispielmuster.',
    ]);
  });

  it('sagt kein leeres „Achtung“', () => {
    expect(extractSpokenInstructions('- Beispielregel\n\n### Achtung\n\n### Warum\nGrund')).toEqual([
      'Beispielregel.',
    ]);
  });

  it('liefert ohne Anleitung nichts', () => {
    expect(extractSpokenInstructions(undefined)).toEqual([]);
    expect(extractSpokenInstructions('### Warum\nNur Begründung.')).toEqual([]);
  });
});

describe('describeSpokenTarget', () => {
  it('nennt Sätze, Wiederholungen und Gewicht', () => {
    expect(describeSpokenTarget(input({ targetReps: 12, targetWeight: 80 }))).toBe(
      '3 Sätze, je 12 Wiederholungen, 80 Kilo',
    );
  });

  it('nennt eine Spanne und ein halbes Kilo', () => {
    expect(
      describeSpokenTarget(input({ targetReps: 8, targetRepsMax: 10, targetWeight: 82.5 })),
    ).toBe('3 Sätze, je 8 bis 10 Wiederholungen, 82 Komma 5 Kilo');
  });

  it('sagt bei einseitigen Übungen „je Seite“', () => {
    expect(describeSpokenTarget(input({ unilateral: true, targetReps: 10 }))).toBe(
      '3 Sätze, je 10 Wiederholungen je Seite',
    );
    expect(describeSpokenTarget(input({ unilateral: true }))).toBe('3 Sätze je Seite');
  });

  it('nennt Zeit, Höhe und Band', () => {
    expect(
      describeSpokenTarget(
        input({
          workSetCount: 1,
          targetSeconds: 45,
          targetHeightCm: 25,
          loadKind: 'band',
          targetWeight: 99,
          targetBandNameSnapshot: 'Beispielband',
        }),
      ),
    ).toBe('1 Satz, je 45 Sekunden, Höhe 25 Zentimeter, Band Beispielband');
  });

  it('liefert ohne Ziel nichts', () => {
    expect(describeSpokenTarget(input({ workSetCount: 0 }))).toBeUndefined();
  });
});

describe('buildExerciseSpeech', () => {
  it('setzt Name, Ziel, Notiz, Einschränkung und Anleitung in dieser Reihenfolge', () => {
    expect(
      buildExerciseSpeech(
        input({
          name: 'Beispiel A',
          targetReps: 12,
          targetWeight: 80,
          notes: 'Direkt nach Beispiel B',
          adjustmentNotes: [{ by: 'Beispiel C', note: 'Nur bis 90° beugen' }],
          instructions: FULL_INSTRUCTIONS,
        }),
      ),
    ).toBe(
      'Beispiel A. 3 Sätze, je 12 Wiederholungen, 80 Kilo. Direkt nach Beispiel B. ' +
        'Nur bis 90 Grad beugen. Beispielpolster unterlegen. ' +
        '3 mal 12 Wiederholungen, 2 Sekunden oben halten. Beispielgelenk bleibt circa 90 Grad gebeugt. ' +
        'Achtung. Bei Ziehen im Beispielgelenk sofort abbrechen.',
    );
  });

  it('macht auch den Namen aussprechbar und lässt Fehlendes weg', () => {
    expect(buildExerciseSpeech(input({ name: '90/90 Beispiel', workSetCount: 0 }))).toBe(
      'neunzig neunzig Beispiel.',
    );
  });
});
