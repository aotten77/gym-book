import { describe, expect, it } from 'vitest';
import {
  buildAnalysisExport,
  buildAnalysisPasteText,
  type AnalysisExportInput,
} from '@/domain/analysis-export';
import type {
  Exercise,
  ExerciseTest,
  GuidedProtocolEntry,
  PlanEntry,
  Restriction,
  RunLog,
  Side,
  TrackingMode,
  WorkoutSession,
  WorkoutSessionExercise,
  WorkoutSetLog,
  WorkoutTemplate,
} from '@/domain/models';
import type { WeekControl } from '@/domain/program';

const weekControl: WeekControl = { effectiveWeek: 1, maxWeek: 4, mode: 'derived', derivedWeek: 1 };

function session(overrides: Partial<WorkoutSession> & { id: string }): WorkoutSession {
  return {
    templateId: 'template-a',
    templateNameSnapshot: 'Einheit A',
    resolvedProgramWeek: 1,
    startedAt: '2026-08-25T17:00:00.000Z',
    completedAt: '2026-08-25T18:00:00.000Z',
    status: 'completed',
    ...overrides,
  };
}

function sessionExercise(
  overrides: Partial<WorkoutSessionExercise> & { id: string; sessionId: string },
): WorkoutSessionExercise {
  return {
    exerciseId: 'exercise-1',
    exerciseNameSnapshot: 'Front Squat LH',
    trackingMode: 'reps_weight' as TrackingMode,
    unilateral: false,
    orderIndex: 1,
    wasSkipped: false,
    addedInSession: false,
    workSetCount: 3,
    ...overrides,
  };
}

function setLog(
  overrides: Partial<WorkoutSetLog> & { id: string; sessionExerciseId: string },
): WorkoutSetLog {
  return {
    setKind: 'work',
    side: 'both' as Side,
    setNumber: 1,
    completed: true,
    ...overrides,
  };
}

function exerciseTest(overrides: Partial<ExerciseTest> & { id: string }): ExerciseTest {
  return {
    exerciseId: 'exercise-9',
    exerciseNameSnapshot: 'Hüft-Innenrotation (Grad)',
    recordedAt: '2026-08-25T09:00:00',
    leftValue: 10,
    rightValue: 12,
    asymmetryPercent: 16.7,
    ...overrides,
  };
}

function run(overrides: Partial<RunLog> & { id: string }): RunLog {
  return {
    date: '2026-10-04',
    distanceKm: 10,
    durationSeconds: 3120,
    createdAt: '2026-10-04T10:00:00.000Z',
    updatedAt: '2026-10-04T10:00:00.000Z',
    ...overrides,
  };
}

function build(input: Partial<AnalysisExportInput>) {
  return buildAnalysisExport({
    exportedAt: new Date('2026-08-26T09:00:00'),
    exercises: [],
    sessions: [],
    sessionExercises: [],
    setLogs: [],
    bandLevels: [],
    tests: [],
    runs: [],
    planEntries: [],
    templates: [],
    templateExercises: [],
    programWeeks: [],
    progressionRules: [],
    restrictions: [],
    weekControl,
    ...input,
  });
}

function parseCsv(csv: string) {
  const [header, ...rows] = csv.trimEnd().split('\n');

  return {
    columns: header.split(','),
    rows: rows.map((row) => row.split(',')),
  };
}

describe('buildAnalysisExport', () => {
  it('schreibt eine Zeile je Session, Übung und Seite', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1', orderIndex: 4 }),
        sessionExercise({
          id: 'e2',
          sessionId: 's1',
          orderIndex: 11,
          exerciseId: 'exercise-2',
          exerciseNameSnapshot: 'Step-Downs vom Kasten',
          unilateral: true,
        }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 }),
        setLog({ id: 'l2', sessionExerciseId: 'e1', setNumber: 2, weight: 40, reps: 6 }),
        setLog({ id: 'l3', sessionExerciseId: 'e2', side: 'left', reps: 8 }),
        setLog({ id: 'l4', sessionExerciseId: 'e2', side: 'right', reps: 7 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(columns.slice(0, 7)).toEqual([
      'datum',
      'wochentag',
      'einheit',
      'pos',
      'uebung',
      'seite',
      'arbeitssaetze',
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0].slice(0, 6)).toEqual(['2026-08-25', 'Di', 'Einheit A', '4', 'Front Squat LH', 'beide']);
    expect(rows[1][5]).toBe('links');
    expect(rows[2][5]).toBe('rechts');
  });

  it('nimmt den schwersten Satz und summiert das Volumen über die Arbeitssätze', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [
        setLog({ id: 'w', sessionExerciseId: 'e1', setKind: 'warmup', setNumber: 0, weight: 20, reps: 10 }),
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 30, reps: 10 }),
        setLog({ id: 'l2', sessionExerciseId: 'e1', setNumber: 2, weight: 40, reps: 6 }),
        setLog({ id: 'l3', sessionExerciseId: 'e1', setNumber: 3, weight: 40, reps: 5 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);
    const cell = (name: string) => rows[0][columns.indexOf(name)];

    // Der Aufwärmsatz zählt nicht als Arbeitssatz und nicht ins Volumen.
    expect(cell('arbeitssaetze')).toBe('3');
    expect(cell('aufwaermsaetze')).toBe('1');
    expect(cell('top_gewicht')).toBe('40');
    expect(cell('top_wdh')).toBe('6');
    expect(cell('volumen')).toBe(`${300 + 240 + 200}`);
  });

  it('lässt Sessions ohne abgeschlossenen Arbeitssatz fallen und begründet das', () => {
    const files = build({
      sessions: [
        session({ id: 's1', startedAt: '2026-08-02T21:39:00', completedAt: '2026-08-02T21:39:30', status: 'aborted' }),
        session({ id: 's2' }),
      ],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's2' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', completed: false, weight: 40, reps: 6 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', weight: 40, reps: 6 }),
      ],
    });
    const meta = JSON.parse(files.metaJson);

    expect(meta.sessions).toEqual({ gesamt: 2, exportiert: 1, verworfen: 1 });
    expect(meta.verworfeneSessions).toEqual([
      { datum: '2026-08-02T21:39', einheit: 'Einheit A', grund: 'keine abgeschlossenen Sätze' },
    ]);
    expect(parseCsv(files.sessionsCsv).rows).toHaveLength(1);
  });

  it('verwirft eine laufende Session, auch wenn sie schon Sätze hat', () => {
    const files = build({
      sessions: [session({ id: 's1', status: 'active', completedAt: undefined })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 })],
    });
    const meta = JSON.parse(files.metaJson);

    expect(meta.verworfeneSessions[0].grund).toBe('läuft noch');
    expect(parseCsv(files.sessionsCsv).rows).toHaveLength(0);
  });

  it('markiert eine Session unter 20 % der geplanten Sätze als unvollständig', () => {
    const planned = Array.from({ length: 9 }, (_, index) =>
      setLog({
        id: `l${index}`,
        sessionExerciseId: 'e1',
        setNumber: index + 1,
        completed: index === 0,
        weight: 40,
        reps: 6,
      }),
    );
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1', workSetCount: 9 })],
      setLogs: planned,
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(rows[0][columns.indexOf('unvollstaendig')]).toBe('ja');
  });

  it('zählt übersprungene Übungen nicht in die geplanten Sätze', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({
          id: 'e2',
          sessionId: 's1',
          orderIndex: 2,
          exerciseNameSnapshot: 'Hip Thrust',
          wasSkipped: true,
          workSetCount: 20,
        }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 }),
        ...Array.from({ length: 20 }, (_, index) =>
          setLog({
            id: `s${index}`,
            sessionExerciseId: 'e2',
            setNumber: index + 1,
            completed: false,
          }),
        ),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(rows).toHaveLength(2);
    expect(rows[0][columns.indexOf('unvollstaendig')]).toBe('nein');
    // Die übersprungene Übung bekommt trotzdem ihre Zeile - das ist eine
    // Aussage über den Plan, kein fehlender Messwert.
    expect(rows[1][columns.indexOf('uebersprungen')]).toBe('ja');
    expect(rows[1][columns.indexOf('arbeitssaetze')]).toBe('0');
  });

  it('lässt Übungen weg, die weder ausgeführt noch übersprungen wurden', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's1', orderIndex: 2, exerciseNameSnapshot: 'Hip Thrust' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', completed: false }),
      ],
    });

    expect(parseCsv(files.sessionsCsv).rows).toHaveLength(1);
  });

  it('rechnet die Stunden seit der letzten Einheit und seit der letzten Einheit B', () => {
    const files = build({
      sessions: [
        session({
          id: 's1',
          templateNameSnapshot: 'Einheit B',
          startedAt: '2026-08-20T17:00:00',
          completedAt: '2026-08-20T18:00:00',
        }),
        session({
          id: 's2',
          templateNameSnapshot: 'Einheit A',
          startedAt: '2026-08-22T18:00:00',
          completedAt: '2026-08-22T19:00:00',
        }),
        session({
          id: 's3',
          templateNameSnapshot: 'Einheit A',
          startedAt: '2026-08-25T19:00:00',
          completedAt: '2026-08-25T20:00:00',
        }),
      ],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's2' }),
        sessionExercise({ id: 'e3', sessionId: 's3' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', weight: 40, reps: 6 }),
        setLog({ id: 'l3', sessionExerciseId: 'e3', weight: 40, reps: 6 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);
    const since = columns.indexOf('std_seit_letzter_einheit');
    const sinceB = columns.indexOf('std_seit_letzter_einheit_b');

    // Erste Einheit: kein Vorgänger, beide Spalten leer.
    expect([rows[0][since], rows[0][sinceB]]).toEqual(['', '']);
    // 20.08. 18:00 -> 22.08. 18:00 sind 48 Stunden, und es war eine Einheit B.
    expect([rows[1][since], rows[1][sinceB]]).toEqual(['48', '48']);
    // 22.08. 19:00 -> 25.08. 19:00 sind 72 Stunden, seit Einheit B aber 121.
    expect([rows[2][since], rows[2][sinceB]]).toEqual(['72', '121']);
  });

  it('lässt die Referenzspalte leer, wenn es das Workout nicht gibt', () => {
    const files = build({
      referenceTemplateName: 'Einheit Z',
      sessions: [session({ id: 's1' }), session({ id: 's2', startedAt: '2026-08-27T17:00:00' })],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's2' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', weight: 40, reps: 6 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(rows.every((row) => row[columns.indexOf('std_seit_letzter_einheit_b')] === '')).toBe(true);
  });

  it('lässt das Volumen bei Zeit- und Körpergewichtsübungen leer', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [
        sessionExercise({
          id: 'e1',
          sessionId: 's1',
          exerciseNameSnapshot: 'Plank',
          trackingMode: 'time_weight',
        }),
        sessionExercise({
          id: 'e2',
          sessionId: 's1',
          orderIndex: 2,
          exerciseNameSnapshot: 'Liegestütz',
        }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', seconds: 45, weight: 10 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', reps: 12 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(rows[0][columns.indexOf('volumen')]).toBe('');
    expect(rows[0][columns.indexOf('top_sekunden')]).toBe('45');
    expect(rows[1][columns.indexOf('volumen')]).toBe('');
    expect(rows[1][columns.indexOf('top_wdh')]).toBe('12');
  });

  it('nennt Band und Höhe, statt sie wie Körpergewicht aussehen zu lassen', () => {
    const files = build({
      bandLevels: [
        { id: 'band-1', name: 'Gelb', orderIndex: 1, createdAt: '', updatedAt: '' },
        { id: 'band-2', name: 'Lila', orderIndex: 2, createdAt: '', updatedAt: '' },
      ],
      sessions: [session({ id: 's1' })],
      sessionExercises: [
        sessionExercise({
          id: 'e1',
          sessionId: 's1',
          exerciseNameSnapshot: 'Face Pull',
          loadKind: 'band',
        }),
        sessionExercise({
          id: 'e2',
          sessionId: 's1',
          orderIndex: 2,
          exerciseNameSnapshot: 'Step-Downs vom Kasten',
          tracksHeight: true,
        }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', bandId: 'band-1', bandNameSnapshot: 'Gelb', reps: 12 }),
        setLog({
          id: 'l2',
          sessionExerciseId: 'e1',
          setNumber: 2,
          bandId: 'band-2',
          bandNameSnapshot: 'Lila',
          reps: 8,
        }),
        setLog({ id: 'l3', sessionExerciseId: 'e2', heightCm: 25, reps: 8 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    // Das stärkere Band gewinnt, obwohl es weniger Wiederholungen hat.
    expect(rows[0][columns.indexOf('top_band')]).toBe('Lila');
    expect(rows[0][columns.indexOf('top_wdh')]).toBe('8');
    expect(rows[1][columns.indexOf('top_hoehe_cm')]).toBe('25');
    expect(files.progressionCsv).toContain('Lila x8');
    expect(files.progressionCsv).toContain('25cm x8');
  });

  it('setzt Felder mit Komma in Anführungszeichen', () => {
    const files = build({
      sessions: [session({ id: 's1', templateNameSnapshot: 'Einheit A, kurz' })],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1', exerciseNameSnapshot: 'Rudern, einarmig' }),
      ],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 22.5, reps: 8 })],
    });

    expect(files.sessionsCsv).toContain('"Einheit A, kurz"');
    expect(files.sessionsCsv).toContain('"Rudern, einarmig"');
    // Dezimalpunkt statt Komma: die Datei ist kommagetrennt.
    expect(files.sessionsCsv).toContain('22.5');
  });

  it('pivotiert den Verlauf je Übung und Seite über die Trainingstage', () => {
    const files = build({
      sessions: [
        session({ id: 's1', startedAt: '2026-07-30T17:00:00', completedAt: '2026-07-30T18:00:00' }),
        session({ id: 's2', startedAt: '2026-08-04T17:00:00', completedAt: '2026-08-04T18:00:00' }),
      ],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1', exerciseNameSnapshot: 'Hip Thrust' }),
        sessionExercise({ id: 'e2', sessionId: 's2', exerciseNameSnapshot: 'Front Squat LH' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 25, reps: 7 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', weight: 35, reps: 6 }),
      ],
    });

    expect(files.progressionCsv).toBe(
      [
        'uebung,seite,2026-07-30,2026-08-04',
        'Front Squat LH,beide,,35x6',
        'Hip Thrust,beide,25x7,',
        '',
      ].join('\n'),
    );
  });

  it('beschreibt Zeitraum, Programm und trainierte Übungen in meta.json', () => {
    const files = build({
      program: {
        id: 'p1',
        name: 'Sommerplan',
        activeWeek: 1,
        createdAt: '2026-07-01T00:00:00.000Z',
        updatedAt: '2026-07-01T00:00:00.000Z',
      },
      weekControl: { effectiveWeek: 1, maxWeek: 4, mode: 'override' },
      bandLevels: [{ id: 'band-2', name: 'Lila', orderIndex: 2, createdAt: '', updatedAt: '' }],
      sessions: [
        session({ id: 's1', startedAt: '2026-07-29T17:00:00', completedAt: '2026-07-29T18:00:00' }),
        session({ id: 's2', startedAt: '2026-08-25T17:00:00', completedAt: '2026-08-25T18:00:00' }),
      ],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's2' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', weight: 40, reps: 6 }),
      ],
    });
    const meta = JSON.parse(files.metaJson);

    expect(meta.exportiertAm).toMatch(/^2026-08-26T09:00:00[+-]\d{2}:\d{2}$/);
    expect(meta.zeitraum).toEqual({ von: '2026-07-29', bis: '2026-08-25' });
    expect(meta.programm).toBe('Sommerplan');
    expect(meta.aktiveWoche).toBe(1);
    expect(meta.weekOverrideAktiv).toBe(true);
    expect(meta.bandLevels).toEqual(['Lila']);
    expect(meta.uebungen).toEqual([
      { name: 'Front Squat LH', trackingMode: 'reps_weight', unilateral: false },
    ]);
  });

  it('schreibt die Tests zeitlich absteigend, den neuesten oben', () => {
    const files = build({
      tests: [
        exerciseTest({ id: 't1', recordedAt: '2026-07-01T09:00:00', leftValue: 8, rightValue: 11 }),
        exerciseTest({ id: 't3', recordedAt: '2026-08-25T09:00:00', leftValue: 10, rightValue: 12 }),
        exerciseTest({ id: 't2', recordedAt: '2026-08-02T09:00:00', leftValue: 9, rightValue: 12 }),
      ],
    });
    const { columns, rows } = parseCsv(files.testsCsv);

    expect(columns).toEqual(['datum', 'uebung', 'links', 'rechts', 'asymmetrie_prozent', 'notiz']);
    expect(rows.map((row) => row[0])).toEqual(['2026-08-25', '2026-08-02', '2026-07-01']);
    expect(rows[0].slice(1, 5)).toEqual(['Hüft-Innenrotation (Grad)', '10', '12', '16.7']);
  });

  it('nimmt einen Test auf, der zu keiner exportierten Session gehört', () => {
    /*
     * Tests werden unabhängig vom Training erhoben - am Sonntag auf dem
     * Wohnzimmerboden, ohne Einheit. Hingen sie an einer Session, verlöre man
     * ausgerechnet die Messreihe, an der der Fortschritt hängt.
     */
    const files = build({ tests: [exerciseTest({ id: 't1' })] });

    expect(files.sessionsCsv.trimEnd().split('\n')).toHaveLength(1);
    expect(parseCsv(files.testsCsv).rows).toHaveLength(1);
  });

  it('schreibt die Testzahlen mit Dezimalpunkt und den Snapshot-Namen', () => {
    const files = build({
      tests: [
        exerciseTest({
          id: 't1',
          exerciseId: 'gelöschte-übung',
          exerciseNameSnapshot: 'Knie-zur-Wand (cm)',
          leftValue: 10.5,
          rightValue: 12,
          asymmetryPercent: 13.043,
        }),
      ],
    });

    // Punkt, nicht Komma: in einer kommagetrennten Datei wäre das Komma ein
    // Trennzeichen - dieselbe Regel wie in sessions.csv.
    expect(parseCsv(files.testsCsv).rows[0]).toEqual([
      '2026-08-25',
      'Knie-zur-Wand (cm)',
      '10.5',
      '12',
      '13.043',
      '',
    ]);
  });

  it('setzt eine Notiz mit Komma in Anführungszeichen', () => {
    const files = build({
      tests: [exerciseTest({ id: 't1', notes: 'morgens, vor dem Lauf' })],
    });

    expect(files.testsCsv).toContain('"morgens, vor dem Lauf"');
  });

  it('bleibt ohne Daten eine gültige, leere Datei', () => {
    const files = build({});
    const meta = JSON.parse(files.metaJson);

    expect(files.sessionsCsv.trimEnd().split('\n')).toHaveLength(1);
    expect(files.progressionCsv.trimEnd()).toBe('uebung,seite');
    expect(files.testsCsv.trimEnd().split('\n')).toHaveLength(1);
    expect(meta.zeitraum).toEqual({ von: null, bis: null });
    expect(meta.programm).toBeNull();
  });

  it('enthält keine einzige Id', () => {
    const files = build({
      sessions: [session({ id: 'a4f0c2de-0000-4000-8000-000000000001' })],
      sessionExercises: [
        sessionExercise({ id: 'a4f0c2de-0000-4000-8000-000000000002', sessionId: 'a4f0c2de-0000-4000-8000-000000000001' }),
      ],
      setLogs: [
        setLog({
          id: 'a4f0c2de-0000-4000-8000-000000000003',
          sessionExerciseId: 'a4f0c2de-0000-4000-8000-000000000002',
          weight: 40,
          reps: 6,
        }),
      ],
      tests: [
        exerciseTest({
          id: 'a4f0c2de-0000-4000-8000-000000000004',
          exerciseId: 'a4f0c2de-0000-4000-8000-000000000005',
        }),
      ],
    });

    for (const content of [
      files.sessionsCsv,
      files.progressionCsv,
      files.testsCsv,
      files.metaJson,
    ]) {
      expect(content).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    }
  });
});

describe('buildAnalysisPasteText', () => {
  it('stellt meta.json vor die Zahlen', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', reps: 5, weight: 60 })],
    });
    const text = buildAnalysisPasteText(files, new Date('2026-08-28T09:00:00'));

    // Ohne trackingMode und weekOverrideAktiv liest man die Tabelle falsch -
    // deshalb steht meta.json oben, nicht als Anhang unten.
    expect(text.indexOf('## meta.json')).toBeLessThan(text.indexOf('## sessions.csv'));
    expect(text.indexOf('## sessions.csv')).toBeLessThan(text.indexOf('## progression.csv'));
    expect(text.indexOf('## progression.csv')).toBeLessThan(text.indexOf('## tests.csv'));
  });

  it('nennt das Exportdatum und rahmt jede Datei ein', () => {
    const text = buildAnalysisPasteText(build({}), new Date('2026-08-28T09:00:00'));

    expect(text.startsWith('# Gym Book Analyse-Export 2026-08-28')).toBe(true);
    expect(text).toContain('```json');
    // Siebenmal csv-Rahmen: sessions, progression, tests, wochen, laeufe, plan und protokoll.
    expect(text.match(/```csv/g)).toHaveLength(7);
  });

  it('bestand.json: Workouts mit Zuordnungen, auch ohne ein einziges Training', () => {
    const files = build({
      exercises: [libraryExercise({ id: 'x1', name: 'Front Squat LH' })],
      templates: [template({ id: 'tpl-a', name: 'Einheit A' })],
      templateExercises: [
        { id: 'a1', templateId: 'tpl-a', exerciseId: 'x1', orderIndex: 1, workSetCount: 4, targetReps: 5 },
      ],
    });
    const inventory = JSON.parse(files.inventoryJson);
    const meta = JSON.parse(files.metaJson);

    expect(inventory.schemaVersion).toBeUndefined();
    expect(inventory.templateAssignments).toEqual([
      { template: 'Einheit A', exercise: 'Front Squat LH', orderIndex: 1, workSetCount: 4, targetReps: 5 },
    ]);
    expect(meta.hinweise.some((text: string) => text.includes('bestand.json'))).toBe(true);
  });

  it('trägt den Inhalt aller neun Dateien', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', reps: 5, weight: 60 })],
      tests: [exerciseTest({ id: 't1' })],
    });
    const text = buildAnalysisPasteText(files, new Date('2026-08-28T09:00:00'));

    for (const content of [
      files.sessionsCsv,
      files.progressionCsv,
      files.testsCsv,
      files.weeksCsv,
      files.runsCsv,
      files.planCsv,
      files.protocolCsv,
      files.metaJson,
      files.inventoryJson,
    ]) {
      expect(text).toContain(content.trimEnd());
    }
  });
});

function libraryExercise(
  overrides: Partial<Exercise> & { id: string; name: string },
): Exercise {
  return {
    trackingMode: 'reps_weight' as TrackingMode,
    unilateral: false,
    createdAt: '2026-07-01T09:00:00',
    updatedAt: '2026-07-01T09:00:00',
    ...overrides,
  };
}

describe('meta.uebungen: Tracking-Modus', () => {
  it('nennt den Bibliothekswert, nicht den haeufigsten Snapshot', () => {
    // Der Fall aus der Praxis: Nordic Curl von 'time' auf 'reps_weight'
    // umgestellt. Alte Sessions tragen den alten Snapshot in der Ueberzahl -
    // frueher meldete der Export deshalb 'time' und eine Auswertung schloss
    // daraus, die Umstellung sei nie angekommen.
    const files = build({
      exercises: [libraryExercise({ id: 'x1', name: 'Nordic Curl', trackingMode: 'reps_weight' })],
      sessions: [session({ id: 's1' }), session({ id: 's2', startedAt: '2026-08-26T17:00:00' })],
      sessionExercises: [
        sessionExercise({
          id: 'e1',
          sessionId: 's1',
          exerciseNameSnapshot: 'Nordic Curl',
          trackingMode: 'time' as TrackingMode,
        }),
        sessionExercise({
          id: 'e2',
          sessionId: 's2',
          exerciseNameSnapshot: 'Nordic Curl',
          trackingMode: 'reps_weight' as TrackingMode,
        }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', seconds: 37 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', reps: 3 }),
      ],
    });
    const [uebung] = JSON.parse(files.metaJson).uebungen;

    expect(uebung.trackingMode).toBe('reps_weight');
    expect(uebung.trackingModeHistorisch).toEqual(['time']);
  });

  it('laesst die historische Angabe weg, wenn nichts abweicht', () => {
    const files = build({
      exercises: [libraryExercise({ id: 'x1', name: 'Front Squat LH' })],
      sessions: [session({ id: 's1' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', reps: 5, weight: 60 })],
    });
    const [uebung] = JSON.parse(files.metaJson).uebungen;

    expect(uebung.trackingMode).toBe('reps_weight');
    expect(uebung).not.toHaveProperty('trackingModeHistorisch');
  });

  it('faellt auf den Snapshot zurueck, wenn die Uebung nicht mehr in der Bibliothek steht', () => {
    // Umbenannt oder geloescht: der Snapshot ist dann die bestmoegliche Auskunft.
    const files = build({
      exercises: [],
      sessions: [session({ id: 's1' })],
      sessionExercises: [
        sessionExercise({
          id: 'e1',
          sessionId: 's1',
          exerciseNameSnapshot: 'Plank alt',
          trackingMode: 'time' as TrackingMode,
        }),
      ],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', seconds: 60 })],
    });
    const [uebung] = JSON.parse(files.metaJson).uebungen;

    expect(uebung.trackingMode).toBe('time');
    expect(uebung).not.toHaveProperty('trackingModeHistorisch');
  });
});

describe('Läufe und Wochensummen', () => {
  it('laeufe.csv: Spalten und Werte, neueste zuerst', () => {
    const files = build({
      runs: [
        run({ id: 'r1', date: '2026-10-01', createdAt: '2026-10-01T10:00:00.000Z' }),
        run({ id: 'r2' }),
      ],
    });
    const { columns, rows } = parseCsv(files.runsCsv);

    expect(columns).toEqual([
      'datum',
      'wochentag',
      'strecke_km',
      'dauer_sek',
      'pace_sek_pro_km',
      'hoehenmeter',
      'puls_avg',
      'notiz',
      'geplant_am',
      'plan_titel',
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(['2026-10-04', 'So', '10', '3120', '312', '', '', '', '', '']);
    expect(rows[1][0]).toBe('2026-10-01');
  });

  it('wochen.csv: eine Zeile je Woche über den ganzen Zeitraum', () => {
    const files = build({
      exportedAt: new Date('2026-10-04T09:00:00'),
      sessions: [session({ id: 's1', startedAt: '2026-09-02T10:00:00', completedAt: '2026-09-02T11:00:00' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 5 })],
      runs: [run({ id: 'r1', date: '2026-10-01' })],
    });
    const { columns, rows } = parseCsv(files.weeksCsv);

    expect(columns).toEqual([
      'woche_beginn',
      'kraft_einheiten',
      'kraft_dauer_min',
      'kraft_volumen_kg',
      'kraft_arbeitssaetze',
      'mobility_einheiten',
      'mobility_dauer_min',
      'lauf_anzahl',
      'lauf_km',
      'lauf_hm',
      'lauf_hm_unvollstaendig',
      'lauf_dauer_min',
      'stairmaster_einheiten',
      'stairmaster_dauer_min',
    ]);
    expect(rows.map((row) => row[0])).toEqual([
      '2026-08-31',
      '2026-09-07',
      '2026-09-14',
      '2026-09-21',
      '2026-09-28',
    ]);
    expect(rows[0].slice(1, 5)).toEqual(['1', '60', '200', '1']);
    expect(rows[1]).toEqual(['2026-09-07', '0', '0', '0', '0', '0', '0', '0', '0', '0', 'nein', '0', '0', '0']);
    expect(rows[4].slice(7, 12)).toEqual(['1', '10', '0', 'ja', '52']);
  });

  it('wochen.csv: Minuten gerundet', () => {
    const files = build({
      sessions: [session({ id: 's1', startedAt: '2026-08-25T17:00:00.000Z', completedAt: '2026-08-25T18:10:00.000Z' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 5 })],
    });
    const { rows } = parseCsv(files.weeksCsv);

    expect(rows[0][2]).toBe('70');
  });

  it('sessions.csv: Spalte art am Ende, vor den Plan- und Einschränkungsspalten', () => {
    const files = build({
      sessions: [
        session({ id: 's1' }),
        session({
          id: 's2',
          startedAt: '2026-08-26T17:00:00.000Z',
          completedAt: '2026-08-26T18:00:00.000Z',
          templateCategorySnapshot: 'mobility',
        }),
      ],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's2' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 5 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', reps: 5 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(columns.slice(-5, -3)).toEqual(['art', 'geplant_am']);
    expect(columns.slice(0, 7)).toHaveLength(7);
    expect(rows.map((row) => row[columns.indexOf('art')])).toEqual(['kraft', 'mobility']);
  });

  it('sessions.csv: Yoga und Faszien tragen ihre Art, nicht kraft', () => {
    const stamps = { startedAt: '2026-08-26T17:00:00.000Z', completedAt: '2026-08-26T18:00:00.000Z' };
    const files = build({
      sessions: [
        session({ id: 's1', ...stamps, templateCategorySnapshot: 'yoga' }),
        session({ id: 's2', ...stamps, templateCategorySnapshot: 'faszien' }),
      ],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's2' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', reps: 5 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', reps: 5 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(rows.map((row) => row[columns.indexOf('art')])).toEqual(['yoga', 'faszien']);
  });

  it('sessions.csv: Dehnen und Stairmaster tragen ihre Art', () => {
    const stamps = { startedAt: '2026-08-26T17:00:00.000Z', completedAt: '2026-08-26T18:00:00.000Z' };
    const files = build({
      sessions: [
        session({ id: 's1', ...stamps, templateCategorySnapshot: 'dehnen' }),
        session({ id: 's2', ...stamps, templateCategorySnapshot: 'stairmaster' }),
      ],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's2' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', reps: 5 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', reps: 5 }),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(rows.map((row) => row[columns.indexOf('art')])).toEqual(['dehnen', 'stairmaster']);
  });

  it('meta.json: Zeitraum über Sessions und Läufe', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 5 })],
      runs: [run({ id: 'r1', date: '2026-08-10' })],
    });
    const meta = JSON.parse(files.metaJson);

    expect(meta.zeitraum.von).toBe('2026-08-10');
    expect(meta.laeufe.anzahl).toBe(1);
    expect(meta.hinweise.some((text: string) => text.includes('kraft_dauer_min'))).toBe(true);
    expect(meta.hinweise.some((text: string) => text.includes('abgebrochene'))).toBe(true);
  });

  it('Zwischenablage: wochen.csv und laeufe.csv nach tests.csv', () => {
    const text = buildAnalysisPasteText(build({}), new Date('2026-08-28T09:00:00'));
    const order = ['meta.json', 'sessions.csv', 'progression.csv', 'tests.csv', 'wochen.csv', 'laeufe.csv', 'plan.csv', 'bestand.json'].map(
      (name) => text.indexOf(`## ${name}`),
    );

    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('ohne Läufe und Sessions: nur Kopfzeilen', () => {
    const files = build({});

    expect(files.runsCsv.trimEnd().split('\n')).toHaveLength(1);
    expect(files.weeksCsv.trimEnd().split('\n')).toHaveLength(1);
  });
});

function template(overrides: Partial<WorkoutTemplate> & { id: string; name: string }): WorkoutTemplate {
  return {
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T10:00:00.000Z',
    ...overrides,
  } as WorkoutTemplate;
}

function planEntry(overrides: Partial<PlanEntry> & { id: string }): PlanEntry {
  return {
    date: '2026-08-26',
    orderInDay: 1,
    kind: 'workout',
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('Plandaten', () => {
  const planColumns = [
    'datum',
    'reihenfolge',
    'art',
    'name',
    'soll_km',
    'soll_dauer_min',
    'soll_hm',
    'soll_puls',
    'soll_pace',
    'notiz',
    'status',
  ];

  function planBuild() {
    return build({
      exportedAt: new Date('2026-08-26T09:00:00'),
      templates: [
        template({ id: 't-a', name: 'Einheit A' }),
        template({ id: 't-m', name: 'Mobility', category: 'mobility' }),
      ],
      planEntries: [
        planEntry({ id: 'p-future', date: '2026-09-01', templateId: 't-m' }),
        planEntry({ id: 'p-done', date: '2026-08-20', templateId: 't-a' }),
        planEntry({ id: 'p-past', date: '2026-08-22', templateId: 't-a', notes: 'locker' }),
        planEntry({
          id: 'p-run',
          date: '2026-08-26',
          orderInDay: 2,
          kind: 'run',
          title: 'Intervalle',
          targetDistanceKm: 8.5,
          targetDurationSeconds: 2700,
          targetElevationGainM: 120,
          targetAverageHeartRate: 145,
          targetPaceSecondsPerKm: 330,
        }),
      ],
      sessions: [
        session({ id: 's1', planEntryId: 'p-done', planDateSnapshot: '2026-08-20' }),
      ],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 5 })],
    });
  }

  it('plan.csv: Kopfzeile wörtlich', () => {
    expect(planBuild().planCsv.split('\n')[0]).toBe(
      'datum,reihenfolge,art,name,soll_km,soll_dauer_min,soll_hm,soll_puls,soll_pace,notiz,status',
    );
    expect(parseCsv(planBuild().planCsv).columns).toEqual(planColumns);
  });

  it('plan.csv: alle Termine nach Datum, mit Status und Art', () => {
    const { rows } = parseCsv(planBuild().planCsv);

    expect(rows.map((row) => [row[0], row[2], row[3], row[10]])).toEqual([
      ['2026-08-20', 'kraft', 'Einheit A', 'erledigt'],
      ['2026-08-22', 'kraft', 'Einheit A', 'verstrichen'],
      ['2026-08-26', 'lauf', 'Intervalle', 'offen'],
      ['2026-09-01', 'mobility', 'Mobility', 'offen'],
    ]);
    expect(rows[1][9]).toBe('locker');
  });

  it('plan.csv: Termine von Yoga- und Faszien-Workouts tragen ihre Art', () => {
    const { rows } = parseCsv(
      build({
        exportedAt: new Date('2026-08-26T09:00:00'),
        templates: [
          template({ id: 't-y', name: 'Yoga', category: 'yoga' }),
          template({ id: 't-f', name: 'Faszien', category: 'faszien' }),
        ],
        planEntries: [
          planEntry({ id: 'p-y', date: '2026-09-01', templateId: 't-y' }),
          planEntry({ id: 'p-f', date: '2026-09-02', templateId: 't-f' }),
        ],
      }).planCsv,
    );

    expect(rows.map((row) => [row[2], row[3]])).toEqual([
      ['yoga', 'Yoga'],
      ['faszien', 'Faszien'],
    ]);
  });

  it('plan.csv: Lauf-Termin mit Sollwerten, Pace als m:ss', () => {
    const run = parseCsv(planBuild().planCsv).rows[2];

    expect(run.slice(1)).toEqual(['2', 'lauf', 'Intervalle', '8.5', '45', '120', '145', '5:30', '', 'offen']);
  });

  it('sessions.csv und laeufe.csv: Planspalten zuletzt', () => {
    const files = build({
      sessions: [session({ id: 's1', planDateSnapshot: '2026-08-24' }), session({ id: 's2', startedAt: '2026-08-26T17:00:00.000Z', completedAt: '2026-08-26T18:00:00.000Z' })],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({ id: 'e2', sessionId: 's2' }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 5 }),
        setLog({ id: 'l2', sessionExerciseId: 'e2', weight: 40, reps: 5 }),
      ],
      runs: [
        run({
          id: 'r1',
          runPlanSnapshot: { title: 'Dauerlauf', date: '2026-10-03' },
        }),
        run({ id: 'r2', date: '2026-10-01', createdAt: '2026-10-01T10:00:00.000Z' }),
      ],
    });
    const sessions = parseCsv(files.sessionsCsv);
    const runs = parseCsv(files.runsCsv);

    // Nach geplant_am kommen nur noch die drei Einschränkungsspalten.
    expect(sessions.columns.slice(-4, -3)).toEqual(['geplant_am']);
    expect(sessions.rows.map((row) => row[sessions.columns.indexOf('geplant_am')])).toEqual([
      '2026-08-24',
      '',
    ]);
    expect(runs.columns.slice(-2)).toEqual(['geplant_am', 'plan_titel']);
    expect(runs.rows[0].slice(-2)).toEqual(['2026-10-03', 'Dauerlauf']);
    expect(runs.rows[1].slice(-2)).toEqual(['', '']);
  });

  it('meta.json: plan-Zähler und Hinweis zu verstrichen', () => {
    const meta = JSON.parse(planBuild().metaJson);

    expect(meta.plan).toEqual({ anzahl: 4, erledigt: 1, offen: 2, verstrichen: 1 });
    expect(meta.hinweise).toContain(
      'verstrichen heißt: vergangen und keiner Session oder keinem Lauf zugeordnet – nicht zwingend ausgelassen.',
    );
  });

  it('Zwischenablage: plan.csv steht nach laeufe.csv', () => {
    const text = buildAnalysisPasteText(planBuild(), new Date('2026-08-26T09:00:00'));

    expect(text.indexOf('## laeufe.csv')).toBeLessThan(text.indexOf('## plan.csv'));
  });
});

describe('geführte Sessions im Analyse-Export', () => {
  const protocol: GuidedProtocolEntry[] = [
    { stepIndex: 0, name: 'Hund', status: 'extended', plannedSeconds: 60, actualSeconds: 75 },
    { stepIndex: 1, name: 'Taube, tief', side: 'left', status: 'done', plannedSeconds: 90, actualSeconds: 90 },
    { stepIndex: 1, name: 'Taube, tief', side: 'right', status: 'skipped', plannedSeconds: 90, actualSeconds: 20 },
  ];

  function guidedSession(overrides: Partial<WorkoutSession> & { id: string }, withProtocol = true) {
    return session({
      templateNameSnapshot: 'Abendflow',
      templateCategorySnapshot: 'yoga',
      guided: {
        steps: [
          { name: 'Hund', seconds: 60 },
          { name: 'Taube, tief', seconds: 90, bothSides: true },
        ],
        events: [{ type: 'start', at: 1 }],
        ...(withProtocol ? { protocol } : {}),
      },
      ...overrides,
    });
  }

  it('schreibt das Protokoll mit einer Zeile je Schritt und Seite in protokoll.csv', () => {
    const files = build({ sessions: [guidedSession({ id: 'g1' })] });
    const { columns, rows } = parseCsv(files.protocolCsv.split('"Taube, tief"').join('Taube tief'));

    expect(columns).toEqual([
      'datum',
      'wochentag',
      'einheit',
      'art',
      'schritt_nr',
      'schritt',
      'seite',
      'status',
      'soll_sekunden',
      'ist_sekunden',
      'abgebrochen',
      'einschraenkung',
    ]);
    expect(rows).toEqual([
      ['2026-08-25', 'Di', 'Abendflow', 'yoga', '1', 'Hund', 'beide', 'verlaengert', '60', '75', 'nein', ''],
      ['2026-08-25', 'Di', 'Abendflow', 'yoga', '2', 'Taube tief', 'links', 'gemacht', '90', '90', 'nein', ''],
      ['2026-08-25', 'Di', 'Abendflow', 'yoga', '2', 'Taube tief', 'rechts', 'uebersprungen', '90', '20', 'nein', ''],
    ]);
    expect(files.protocolCsv).toContain('"Taube, tief"');
  });

  it('zählt die Session als exportiert und nicht als verworfen', () => {
    const meta = JSON.parse(build({ sessions: [guidedSession({ id: 'g1' })] }).metaJson);

    expect(meta.sessions).toEqual({ gesamt: 1, exportiert: 1, verworfen: 0 });
    expect(meta.verworfeneSessions).toEqual([]);
    expect(meta.zeitraum.von).toBe('2026-08-25');
  });

  it('nimmt einen Abbruch auf und kennzeichnet ihn als abgebrochen', () => {
    const files = build({
      sessions: [
        guidedSession({
          id: 'g1',
          status: 'aborted',
          guided: {
            steps: [{ name: 'Hund', seconds: 60 }],
            events: [{ type: 'start', at: 1 }],
            protocol: [{ stepIndex: 0, name: 'Hund', status: 'aborted', plannedSeconds: 60, actualSeconds: 20 }],
          },
        }),
      ],
    });
    const { rows } = parseCsv(files.protocolCsv);

    expect(rows[0].slice(7)).toEqual(['abgebrochen', '60', '20', 'ja', '']);
  });

  it('verwirft eine geführte Session ohne Protokoll mit Begründung', () => {
    const meta = JSON.parse(
      build({
        sessions: [
          guidedSession({ id: 'g1', status: 'aborted' }, false),
          guidedSession({ id: 'g2', status: 'active', completedAt: undefined }, false),
        ],
      }).metaJson,
    );

    expect(meta.sessions).toEqual({ gesamt: 2, exportiert: 0, verworfen: 2 });
    expect(meta.verworfeneSessions.map((item: { grund: string }) => item.grund)).toEqual([
      'kein Protokoll',
      'läuft noch',
    ]);
  });

  it('lässt sessions.csv und den Abstand der Kraft-Einheiten unberührt', () => {
    const strength = {
      sessions: [session({ id: 's1', startedAt: '2026-08-25T17:00:00.000Z', completedAt: '2026-08-25T18:00:00.000Z' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 })],
    };
    const withGuided = build({
      ...strength,
      sessions: [
        ...strength.sessions,
        guidedSession({ id: 'g1', startedAt: '2026-08-26T08:00:00.000Z', completedAt: '2026-08-26T08:30:00.000Z' }),
        session({ id: 's2', startedAt: '2026-08-27T17:00:00.000Z', completedAt: '2026-08-27T18:00:00.000Z' }),
      ],
      sessionExercises: [...strength.sessionExercises, sessionExercise({ id: 'e2', sessionId: 's2' })],
      setLogs: [...strength.setLogs, setLog({ id: 'l2', sessionExerciseId: 'e2', weight: 40, reps: 6 })],
    });
    const without = build({
      sessions: [strength.sessions[0], session({ id: 's2', startedAt: '2026-08-27T17:00:00.000Z', completedAt: '2026-08-27T18:00:00.000Z' })],
      sessionExercises: [...strength.sessionExercises, sessionExercise({ id: 'e2', sessionId: 's2' })],
      setLogs: [...strength.setLogs, setLog({ id: 'l2', sessionExerciseId: 'e2', weight: 40, reps: 6 })],
    });

    expect(withGuided.sessionsCsv).toBe(without.sessionsCsv);
    expect(withGuided.progressionCsv).toBe(without.progressionCsv);
  });

  it('hat ohne geführte Session nur die Kopfzeile in protokoll.csv', () => {
    expect(build({}).protocolCsv.trimEnd().split('\n')).toHaveLength(1);
  });

  it('wochen.csv: Stairmaster in eigenen Spalten am Ende', () => {
    const files = build({
      sessions: [
        guidedSession({
          id: 'g1',
          templateNameSnapshot: 'Beispiel-Stairmaster',
          templateCategorySnapshot: 'stairmaster',
          startedAt: '2026-08-26T08:00:00.000Z',
          completedAt: '2026-08-26T08:30:00.000Z',
        }),
      ],
    });
    const { columns, rows } = parseCsv(files.weeksCsv);

    expect(rows[0][columns.indexOf('stairmaster_einheiten')]).toBe('1');
    expect(rows[0][columns.indexOf('stairmaster_dauer_min')]).toBe('30');
    expect(rows[0][columns.indexOf('kraft_einheiten')]).toBe('0');
    expect(rows[0][columns.indexOf('mobility_einheiten')]).toBe('0');
  });

  it('hängt protokoll.csv an den Einfügetext', () => {
    const files = build({ sessions: [guidedSession({ id: 'g1' })] });
    const text = buildAnalysisPasteText(files, new Date('2026-08-28T09:00:00'));

    expect(text).toContain('## protokoll.csv');
    expect(text).toContain(files.protocolCsv.trimEnd());
  });
});

describe('Einschränkungen im Analyse-Export', () => {
  const by = ['Beispiel A'];
  const kinds: Partial<WorkoutSessionExercise>[] = [
    { exerciseNameSnapshot: 'Sprungkniebeuge', pausedBy: by, pausedUntil: '2026-09-14' },
    { exerciseNameSnapshot: 'Kniebeuge', pausedBy: by, pauseOverriddenAt: '2026-08-25T17:10:00.000Z' },
    { exerciseNameSnapshot: 'Ausfallschritt', adjustedBy: by, targetsBeforeAdjustment: { targetWeight: 45 } },
    { exerciseNameSnapshot: 'Beinpresse', excludedFromProgressAt: '2026-08-26T08:00:00.000Z' },
    { exerciseNameSnapshot: 'Step-up', replacementFor: { sessionExerciseId: 'e1', restrictionName: 'Beispiel A' } },
    { exerciseNameSnapshot: 'Hip Thrust', adjustedBy: by, progressionHeld: true },
    { exerciseNameSnapshot: 'Rudern', adjustedBy: by, adjustmentNotes: [{ by: 'Beispiel A', note: 'Langsam' }] },
  ];

  function restrictedSession() {
    return build({
      sessions: [session({ id: 's1' })],
      sessionExercises: kinds.map((kind, index) =>
        sessionExercise({ id: `e${index + 1}`, sessionId: 's1', orderIndex: index + 1, ...kind }),
      ),
      setLogs: kinds.flatMap((_, index) =>
        // Die pausierte Übung hat nur offene Sätze, wie beim Start angelegt.
        [1, 2, 3].map((setNumber) =>
          setLog({
            id: `l${index}-${setNumber}`,
            sessionExerciseId: `e${index + 1}`,
            setNumber,
            completed: index !== 0,
            weight: 40,
            reps: 6,
          }),
        ),
      ),
    });
  }

  it('sessions.csv: endet auf einschraenkung, einschraenkung_art und ersatz_fuer', () => {
    const { columns } = parseCsv(restrictedSession().sessionsCsv);

    expect(columns.slice(-3)).toEqual(['einschraenkung', 'einschraenkung_art', 'ersatz_fuer']);
  });

  it('sessions.csv: je eine Zeile für alle sieben Arten, der Ersatz nennt die pausierte Übung', () => {
    const { columns, rows } = parseCsv(restrictedSession().sessionsCsv);
    const cell = (row: string[], column: string) => row[columns.indexOf(column)];

    expect(rows.map((row) => [cell(row, 'uebung'), cell(row, 'einschraenkung_art')])).toEqual([
      ['Sprungkniebeuge', 'pausiert'],
      ['Kniebeuge', 'trotzdem'],
      ['Ausfallschritt', 'angepasst'],
      ['Beinpresse', 'ausgenommen'],
      ['Step-up', 'ersatz'],
      ['Hip Thrust', 'gehalten'],
      ['Rudern', 'hinweis'],
    ]);
    expect(rows.map((row) => cell(row, 'einschraenkung'))).toEqual([
      'Beispiel A',
      'Beispiel A',
      'Beispiel A',
      '',
      'Beispiel A',
      'Beispiel A',
      'Beispiel A',
    ]);
    expect(rows.map((row) => cell(row, 'ersatz_fuer'))).toEqual(['', '', '', '', 'Sprungkniebeuge', '', '']);
    // Pausiert ist nicht übersprungen.
    expect(cell(rows[0], 'uebersprungen')).toBe('nein');
    expect(cell(rows[0], 'arbeitssaetze')).toBe('0');
  });

  it('eine pausierte Übung macht die Einheit nicht unvollständig', () => {
    const files = build({
      sessions: [session({ id: 's1' })],
      sessionExercises: [
        sessionExercise({ id: 'e1', sessionId: 's1' }),
        sessionExercise({
          id: 'e2',
          sessionId: 's1',
          orderIndex: 2,
          exerciseNameSnapshot: 'Sprungkniebeuge',
          pausedBy: by,
          workSetCount: 20,
        }),
      ],
      setLogs: [
        setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 }),
        ...Array.from({ length: 20 }, (_, index) =>
          setLog({ id: `p${index}`, sessionExerciseId: 'e2', setNumber: index + 1, completed: false }),
        ),
      ],
    });
    const { columns, rows } = parseCsv(files.sessionsCsv);

    expect(rows.map((row) => row[columns.indexOf('unvollstaendig')])).toEqual(['nein', 'nein']);
  });

  it('protokoll.csv: Status pausiert und die Einschränkung am Ende', () => {
    const files = build({
      sessions: [
        session({
          id: 'g1',
          templateNameSnapshot: 'Abendflow',
          templateCategorySnapshot: 'yoga',
          guided: {
            steps: [{ name: 'Hund', seconds: 60 }],
            events: [{ type: 'start', at: 1 }],
            protocol: [
              { stepIndex: 0, name: 'Hund', status: 'done', plannedSeconds: 30, actualSeconds: 30, restrictedBy: by },
              { stepIndex: 1, name: 'Kosakenhocke', status: 'paused', plannedSeconds: 40, actualSeconds: 0, restrictedBy: by },
            ],
          },
        }),
      ],
    });
    const { columns, rows } = parseCsv(files.protocolCsv);

    expect(columns.at(-1)).toBe('einschraenkung');
    expect(rows.map((row) => [row[columns.indexOf('status')], row.at(-1)])).toEqual([
      ['gemacht', 'Beispiel A'],
      ['pausiert', 'Beispiel A'],
    ]);
  });

  const restriction = (overrides: Partial<Restriction>): Restriction => ({
    id: 'r1',
    name: 'Beispiel A',
    reason: 'Erfundener Grund',
    from: '2026-08-20',
    until: '2026-09-14',
    pauses: [{ exerciseId: 'exercise-1' }],
    adjustments: [],
    createdAt: '2026-08-20T08:00:00.000Z',
    updatedAt: '2026-08-20T08:00:00.000Z',
    ...overrides,
  });

  it('meta.json: einschraenkungen im Zeitraum oder heute wirksam, mit Zielen und Hinweis', () => {
    const files = build({
      exercises: [
        {
          id: 'exercise-1',
          name: 'Front Squat LH',
          trackingMode: 'reps_weight',
          unilateral: false,
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
        },
      ],
      templates: [template({ id: 'template-a', name: 'Einheit A' })],
      templateExercises: [
        { id: 'te1', templateId: 'template-a', exerciseId: 'exercise-1', orderIndex: 1, workSetCount: 3 },
      ],
      sessions: [session({ id: 's1' })],
      sessionExercises: [sessionExercise({ id: 'e1', sessionId: 's1' })],
      setLogs: [setLog({ id: 'l1', sessionExerciseId: 'e1', weight: 40, reps: 6 })],
      restrictions: [
        restriction({}),
        restriction({ id: 'r2', name: 'Beispiel F', from: '2026-09-01', until: undefined, reason: undefined }),
        restriction({ id: 'r3', name: 'Alt', from: '2026-06-01', until: '2026-06-30' }),
        // Am Tag der Einheit aufgehoben: galt im Zeitraum noch.
        restriction({ id: 'r4', name: 'Aufgehoben', liftedAt: '2026-08-25T19:00:00.000Z' }),
        restriction({ id: 'r5', name: 'Früh aufgehoben', liftedAt: '2026-08-22T10:00:00.000Z' }),
      ],
    });
    const meta = JSON.parse(files.metaJson);

    expect(meta.einschraenkungen).toEqual([
      {
        name: 'Aufgehoben',
        grund: 'Erfundener Grund',
        von: '2026-08-20',
        bis: '2026-09-14',
        aufgehoben_am: '2026-08-25',
        zustand: 'aufgehoben',
        ziele: ['Pause: Front Squat LH'],
      },
      {
        name: 'Beispiel A',
        grund: 'Erfundener Grund',
        von: '2026-08-20',
        bis: '2026-09-14',
        aufgehoben_am: null,
        zustand: 'aktiv',
        ziele: ['Pause: Front Squat LH'],
      },
      {
        name: 'Beispiel F',
        grund: null,
        von: '2026-09-01',
        bis: null,
        aufgehoben_am: null,
        zustand: 'angekündigt',
        ziele: ['Pause: Front Squat LH'],
      },
    ]);
    expect(meta.hinweise.join(' ')).toContain(
      'angepasst, trotzdem oder ausgenommen sind kein Leistungsstand',
    );
  });

  it('der Einfügetext beschreibt die neuen Spalten', () => {
    const text = buildAnalysisPasteText(restrictedSession(), new Date('2026-08-26T09:00:00'));

    expect(text).toContain('einschraenkung_art');
    expect(text).toMatch(/ersatz_fuer[^\n]*pausierten/);
    expect(text).toMatch(/Status[^\n]*pausiert/);
  });
});
