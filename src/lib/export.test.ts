import { describe, expect, it } from 'vitest';
import { db } from '@/db/appDb';
import {
  type DatabaseSnapshot,
  parseDatabaseSnapshot,
  restoreDatabaseSnapshot,
  SNAPSHOT_SCHEMA_VERSION,
  summarizeDatabaseSnapshot,
} from '@/lib/export';

function createSnapshot(overrides: Partial<DatabaseSnapshot> = {}): DatabaseSnapshot {
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    exportedAt: '2026-07-27T20:00:00.000Z',
    exercises: [],
    workoutTemplates: [],
    workoutTemplateExercises: [],
    workoutSessions: [],
    workoutSessionExercises: [],
    workoutSetLogs: [],
    exerciseTests: [],
    programs: [],
    programWeeks: [],
    progressionRules: [],
    mediaAssets: [],
    bandLevels: [],
    libraryImports: [],
    runLogs: [],
    planEntries: [],
    appSettings: [
      {
        id: 'app-settings',
        exportSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
        updatedAt: '2026-07-27T20:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('parseDatabaseSnapshot', () => {
  it('trägt Höhen-Schalter und Zentimeter durch Export und Import', () => {
    const snapshot = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          exercises: [
            {
              id: 'exercise-1',
              name: 'Step-Down',
              trackingMode: 'reps_weight',
              tracksHeight: true,
              unilateral: true,
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
          workoutSessions: [
            {
              id: 'session-1',
              templateId: 'template-1',
              templateNameSnapshot: 'Unterkörper',
              resolvedProgramWeek: 1,
              startedAt: '2026-07-01T08:00:00.000Z',
              status: 'completed',
            },
          ],
          workoutTemplates: [
            {
              id: 'template-1',
              name: 'Unterkörper',
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
          workoutSessionExercises: [
            {
              id: 'session-exercise-1',
              sessionId: 'session-1',
              exerciseId: 'exercise-1',
              exerciseNameSnapshot: 'Step-Down',
              trackingMode: 'reps_weight',
              tracksHeight: true,
              unilateral: true,
              orderIndex: 1,
              wasSkipped: false,
              addedInSession: false,
              workSetCount: 2,
              targetHeightCm: 25,
            },
          ],
          workoutSetLogs: [
            {
              id: 'set-1',
              sessionExerciseId: 'session-exercise-1',
              setKind: 'work',
              side: 'left',
              setNumber: 1,
              reps: 8,
              heightCm: 25,
              completed: true,
              completedAt: '2026-07-01T08:20:00.000Z',
            },
          ],
        }),
      ),
    );

    expect(snapshot.exercises[0].tracksHeight).toBe(true);
    expect(snapshot.workoutSessionExercises[0].targetHeightCm).toBe(25);
    expect(snapshot.workoutSetLogs[0].heightCm).toBe(25);
    /*
     * Und die beiden Steigerungs-Felder fehlen einfach - das Backup oben ist
     * eines von vor ihrer Einführung, und die Schemaversion ist bewusst nicht
     * gestiegen. Ginge das schief, wäre jede vorhandene Sicherung ungültig.
     */
    expect(snapshot.exercises[0].defaultTargetReps).toBeUndefined();
    expect(snapshot.exercises[0].suggestProgression).toBeUndefined();
    expect(snapshot.workoutSessionExercises[0].suggestProgression).toBeUndefined();
  });

  it('trägt Wiederholungsempfehlung und Steigerungs-Schalter durch', () => {
    const snapshot = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          exercises: [
            {
              id: 'exercise-1',
              name: 'Außenrotation',
              trackingMode: 'reps_weight',
              defaultTargetReps: 12,
              suggestProgression: false,
              unilateral: true,
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
          workoutSessions: [
            {
              id: 'session-1',
              templateId: 'template-1',
              templateNameSnapshot: 'Prehab',
              resolvedProgramWeek: 1,
              startedAt: '2026-07-01T08:00:00.000Z',
              status: 'completed',
            },
          ],
          workoutTemplates: [
            {
              id: 'template-1',
              name: 'Prehab',
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
          workoutSessionExercises: [
            {
              id: 'session-exercise-1',
              sessionId: 'session-1',
              exerciseId: 'exercise-1',
              exerciseNameSnapshot: 'Außenrotation',
              trackingMode: 'reps_weight',
              suggestProgression: false,
              unilateral: true,
              orderIndex: 1,
              wasSkipped: false,
              addedInSession: false,
              workSetCount: 2,
            },
          ],
        }),
      ),
    );

    expect(snapshot.exercises[0].defaultTargetReps).toBe(12);
    expect(snapshot.exercises[0].suggestProgression).toBe(false);
    expect(snapshot.workoutSessionExercises[0].suggestProgression).toBe(false);
  });


  it('parses a valid export and returns a compact summary', () => {
    const snapshot = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          exercises: [
            {
              id: 'exercise-1',
              name: 'Deadlift',
              trackingMode: 'reps_weight',
              unilateral: false,
              mediaAssetId: 'asset-1',
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
          workoutTemplates: [
            {
              id: 'template-1',
              name: 'Pull',
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
          workoutSessions: [
            {
              id: 'session-1',
              templateId: 'template-1',
              templateNameSnapshot: 'Pull',
              programNameSnapshot: 'Block A',
              programWeekLabelSnapshot: 'Woche 4',
              usedWeekOverride: true,
              resolvedProgramWeek: 4,
              startedAt: '2026-07-27T09:00:00.000Z',
              completedAt: '2026-07-27T10:00:00.000Z',
              status: 'completed',
            },
          ],
          workoutSessionExercises: [
            {
              id: 'session-exercise-1',
              sessionId: 'session-1',
              exerciseId: 'exercise-1',
              exerciseNameSnapshot: 'Deadlift',
              trackingMode: 'reps_weight',
              unilateral: false,
              orderIndex: 1,
              wasSkipped: false,
              addedInSession: false,
              workSetCount: 3,
            },
          ],
          workoutSetLogs: [
            {
              id: 'set-log-1',
              sessionExerciseId: 'session-exercise-1',
              setKind: 'work',
              side: 'both',
              setNumber: 1,
              reps: 5,
              weight: 140,
              completed: true,
              completedAt: '2026-07-27T09:10:00.000Z',
            },
          ],
          exerciseTests: [
            {
              id: 'test-1',
              exerciseId: 'exercise-1',
              exerciseNameSnapshot: 'Deadlift',
              recordedAt: '2026-07-27T12:00:00.000Z',
              leftValue: 0,
              rightValue: 0,
              asymmetryPercent: 0,
            },
          ],
          mediaAssets: [
            {
              id: 'asset-1',
              mimeType: 'image/jpeg',
              fileName: 'deadlift.jpg',
              byteSize: 1234,
              createdAt: '2026-07-27T12:30:00.000Z',
              blobDataUrl: 'data:image/jpeg;base64,AA==',
            },
          ] as unknown as DatabaseSnapshot['mediaAssets'],
        }),
      ),
    );

    expect(snapshot.mediaAssets[0]?.blob).toBeInstanceOf(Blob);
    expect(snapshot.workoutSessions[0]).toMatchObject({
      programNameSnapshot: 'Block A',
      programWeekLabelSnapshot: 'Woche 4',
      usedWeekOverride: true,
    });
    expect(summarizeDatabaseSnapshot(snapshot)).toEqual({
      exercises: 1,
      templates: 1,
      sessions: 1,
      setLogs: 1,
      tests: 1,
      mediaAssets: 1,
    });
  });

  it('keeps band data and accepts backups written before bands existed', () => {
    const withBands = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          bandLevels: [
            {
              id: 'band-gelb',
              name: 'gelb',
              orderIndex: 1,
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
          exercises: [
            {
              id: 'exercise-band',
              name: 'Band Pull-Apart',
              trackingMode: 'reps_weight',
              loadKind: 'band',
              unilateral: false,
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
        }),
      ),
    );

    expect(withBands.bandLevels).toHaveLength(1);
    expect(withBands.exercises[0].loadKind).toBe('band');

    // Alte Sicherungen kennen den Schlüssel nicht - sie bleiben gültig und
    // kommen mit leerem Katalog zurück. Ein Versionssprung hätte sie abgewiesen.
    const legacy = createSnapshot();
    delete (legacy as Partial<DatabaseSnapshot>).bandLevels;

    expect(parseDatabaseSnapshot(JSON.stringify(legacy)).bandLevels).toEqual([]);
  });

  it('trägt Import-Protokoll und Programmstart durch und bleibt zu älteren Sicherungen kompatibel', () => {
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          programs: [
            {
              id: 'program-1',
              name: 'Rehab',
              activeWeek: 1,
              startedOn: '2026-08-24',
              createdAt: '2026-08-24T08:00:00.000Z',
              updatedAt: '2026-08-24T08:00:00.000Z',
            },
          ],
          libraryImports: [
            {
              id: 'import-1',
              importedAt: '2026-08-26T09:00:00.000Z',
              sourceName: 'bibliothek.json',
              payloadHash: 'a1b2c3d4',
              createdExercises: 18,
              updatedExercises: 0,
              createdTemplates: 2,
              updatedTemplates: 0,
              createdAssignments: 17,
              updatedAssignments: 0,
              createdBandLevels: 3,
              updatedBandLevels: 0,
            },
          ],
        }),
      ),
    );

    expect(parsed.programs[0].startedOn).toBe('2026-08-24');
    expect(parsed.libraryImports[0]).toMatchObject({ payloadHash: 'a1b2c3d4', createdExercises: 18 });

    // Wie beim Band-Katalog: ältere Dateien kennen den Schlüssel nicht und
    // kommen mit leerer Liste zurück, statt am z.literal zu scheitern.
    const legacy = createSnapshot();
    delete (legacy as Partial<DatabaseSnapshot>).libraryImports;

    expect(parseDatabaseSnapshot(JSON.stringify(legacy)).libraryImports).toEqual([]);
  });

  it('trägt die obere Wiederholungsspanne durch und akzeptiert Sicherungen ohne sie', () => {
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          workoutTemplateExercises: [
            {
              id: 'template-exercise-spanne',
              templateId: 'template-1',
              exerciseId: 'exercise-1',
              orderIndex: 1,
              workSetCount: 3,
              targetReps: 8,
              targetRepsMax: 10,
            },
          ],
          progressionRules: [
            {
              id: 'rule-spanne',
              templateExerciseId: 'template-exercise-spanne',
              programWeekId: 'week-1',
              targetRepsMax: 12,
              workSetCount: 2,
            },
          ],
          programWeeks: [
            { id: 'week-1', programId: 'program-1', weekNumber: 1, kind: 'deload' },
          ],
          programs: [
            {
              id: 'program-1',
              name: 'Block A',
              activeWeek: 1,
              createdAt: '2026-08-26T08:00:00.000Z',
              updatedAt: '2026-08-26T08:00:00.000Z',
            },
          ],
          exercises: [
            {
              id: 'exercise-1',
              name: 'Front Squat',
              trackingMode: 'reps_weight',
              unilateral: false,
              createdAt: '2026-08-26T08:00:00.000Z',
              updatedAt: '2026-08-26T08:00:00.000Z',
            },
          ],
          workoutTemplates: [
            {
              id: 'template-1',
              name: 'Einheit A',
              createdAt: '2026-08-26T08:00:00.000Z',
              updatedAt: '2026-08-26T08:00:00.000Z',
            },
          ],
        }),
      ),
    );

    expect(parsed.workoutTemplateExercises[0].targetRepsMax).toBe(10);
    expect(parsed.progressionRules[0].targetRepsMax).toBe(12);
    // Die Deload-Woche: Satzzahl an der Regel, Kennzeichnung an der Woche.
    expect(parsed.progressionRules[0].workSetCount).toBe(2);
    expect(parsed.programWeeks[0].kind).toBe('deload');

    /*
     * Der Test, der beweist, dass kein Versionssprung nötig war: eine
     * Sicherung ohne den Schlüssel bleibt gültig. Ein Bump von
     * SNAPSHOT_SCHEMA_VERSION hätte über das z.literal jede bestehende Datei
     * abgewiesen - additive Felder gehen deshalb nur als .optional() hinein.
     */
    const legacy = createSnapshot();

    expect(parseDatabaseSnapshot(JSON.stringify(legacy)).workoutTemplateExercises).toEqual([]);
    expect(parseDatabaseSnapshot(JSON.stringify(legacy)).schemaVersion).toBe(
      SNAPSHOT_SCHEMA_VERSION,
    );
  });

  it('keeps a switched-off timer sound and accepts backups written before it existed', () => {
    // Zod entfernt unbekannte Schlüssel: fehlte das Feld im Schema, käme das
    // Aus des Nutzers beim Import stillschweigend als Ein zurück.
    const withSound = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          appSettings: [
            {
              id: 'app-settings',
              timerSoundEnabled: false,
              keepScreenAwakeEnabled: false,
              exportSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
              updatedAt: '2026-07-27T20:00:00.000Z',
            },
          ],
        }),
      ),
    );

    expect(withSound.appSettings[0].timerSoundEnabled).toBe(false);
    expect(withSound.appSettings[0].keepScreenAwakeEnabled).toBe(false);

    // Ältere Sicherungen kennen die Schlüssel nicht und bleiben gültig.
    const withoutSound = parseDatabaseSnapshot(JSON.stringify(createSnapshot())).appSettings[0];

    expect(withoutSound.timerSoundEnabled).toBeUndefined();
    expect(withoutSound.keepScreenAwakeEnabled).toBeUndefined();
  });

  it('accepts a set log whose band was deleted from the catalogue', () => {
    // Kein Integritätsfehler: sonst scheiterte der Nutzer am Import seines
    // eigenen Backups, nur weil er ein Band aufgeräumt hat.
    const snapshot = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          workoutSessions: [
            {
              id: 'session-band',
              templateId: 'template-band',
              templateNameSnapshot: 'Band-Einheit',
              resolvedProgramWeek: 1,
              startedAt: '2026-07-03T09:00:00.000Z',
              status: 'completed',
            },
          ],
          workoutSessionExercises: [
            {
              id: 'session-exercise-band',
              sessionId: 'session-band',
              exerciseId: 'exercise-band',
              exerciseNameSnapshot: 'Band Pull-Apart',
              trackingMode: 'reps_weight',
              loadKind: 'band',
              unilateral: false,
              orderIndex: 1,
              wasSkipped: false,
              addedInSession: false,
              workSetCount: 3,
            },
          ],
          workoutSetLogs: [
            {
              id: 'set-log-band',
              sessionExerciseId: 'session-exercise-band',
              setKind: 'work',
              side: 'both',
              setNumber: 1,
              reps: 15,
              bandId: 'band-geloescht',
              bandNameSnapshot: 'gelb',
              completed: true,
              completedAt: '2026-07-03T09:10:00.000Z',
            },
          ],
        }),
      ),
    );

    expect(snapshot.workoutSetLogs[0].bandNameSnapshot).toBe('gelb');
  });

  it('rejects unsupported schema versions with a readable message', () => {
    expect(() =>
      parseDatabaseSnapshot(
        JSON.stringify({
          ...createSnapshot(),
          schemaVersion: 999,
        }),
      ),
    ).toThrow(/neueren App-Version/i);
  });

  it('rejects a snapshot whose references do not resolve', () => {
    expect(() =>
      parseDatabaseSnapshot(
        JSON.stringify(
          createSnapshot({
            workoutSetLogs: [
              {
                id: 'set-log-orphan',
                sessionExerciseId: 'does-not-exist',
                setKind: 'work',
                side: 'both',
                setNumber: 1,
                completed: true,
              },
            ],
          }),
        ),
      ),
    ).toThrow(/nicht schlüssig/i);
  });

  it('rejects settings pointing at a missing program', () => {
    expect(() =>
      parseDatabaseSnapshot(
        JSON.stringify(
          createSnapshot({
            appSettings: [
              {
                id: 'app-settings',
                activeProgramId: 'program-missing',
                exportSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
                updatedAt: '2026-07-27T20:00:00.000Z',
              },
            ],
          }),
        ),
      ),
    ).toThrow(/aktives Programm/i);
  });

  it('rejects media types the app cannot render', () => {
    expect(() =>
      parseDatabaseSnapshot(
        JSON.stringify(
          createSnapshot({
            mediaAssets: [
              {
                id: 'asset-video',
                mimeType: 'video/mp4',
                fileName: 'clip.mp4',
                byteSize: 10,
                createdAt: '2026-07-27T12:30:00.000Z',
              },
            ] as unknown as DatabaseSnapshot['mediaAssets'],
          }),
        ),
      ),
    ).toThrow(/nicht unterstützt/i);
  });
});

describe('restoreDatabaseSnapshot', () => {
  it('replaces the current database content with the imported snapshot', async () => {
    await db.exercises.add({
      id: 'exercise-old',
      name: 'Old Exercise',
      trackingMode: 'reps_weight',
      unilateral: false,
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    });
    await db.workoutTemplates.add({
      id: 'template-old',
      name: 'Old Template',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    });

    const snapshot = createSnapshot({
      exercises: [
        {
          id: 'exercise-new',
          name: 'Bench Press',
          trackingMode: 'reps_weight',
          unilateral: false,
          createdAt: '2026-07-02T00:00:00.000Z',
          updatedAt: '2026-07-02T00:00:00.000Z',
        },
      ],
      workoutTemplates: [
        {
          id: 'template-new',
          name: 'Upper',
          createdAt: '2026-07-02T00:00:00.000Z',
          updatedAt: '2026-07-02T00:00:00.000Z',
        },
      ],
      workoutTemplateExercises: [
        {
          id: 'template-exercise-new',
          templateId: 'template-new',
          exerciseId: 'exercise-new',
          orderIndex: 1,
          workSetCount: 3,
          targetReps: 8,
          targetRepsMax: 10,
        },
      ],
      workoutSessions: [
        {
          id: 'session-new',
          templateId: 'template-new',
          templateNameSnapshot: 'Upper',
          resolvedProgramWeek: 2,
          startedAt: '2026-07-03T09:00:00.000Z',
          completedAt: '2026-07-03T09:45:00.000Z',
          status: 'completed',
        },
      ],
      workoutSessionExercises: [
        {
          id: 'session-exercise-new',
          sessionId: 'session-new',
          exerciseId: 'exercise-new',
          exerciseNameSnapshot: 'Bench Press',
          trackingMode: 'reps_weight',
          unilateral: false,
          orderIndex: 1,
          wasSkipped: false,
          addedInSession: false,
          workSetCount: 3,
          targetReps: 8,
          targetRepsMax: 10,
        },
      ],
      workoutSetLogs: [
        {
          id: 'set-log-new',
          sessionExerciseId: 'session-exercise-new',
          setKind: 'work',
          side: 'both',
          setNumber: 1,
          reps: 8,
          weight: 80,
          completed: true,
          completedAt: '2026-07-03T09:10:00.000Z',
        },
      ],
      appSettings: [
        {
          id: 'app-settings',
          activeProgramId: 'program-1',
          weekOverride: 3,
          exportSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
          updatedAt: '2026-07-03T10:00:00.000Z',
        },
      ],
      mediaAssets: [
        {
          id: 'asset-new',
          mimeType: 'image/png',
          fileName: 'bench.png',
          byteSize: 4,
          createdAt: '2026-07-03T10:00:00.000Z',
          blob: new Blob(['test'], { type: 'image/png' }),
        },
      ],
      bandLevels: [
        {
          id: 'band-new',
          name: 'grün',
          orderIndex: 1,
          createdAt: '2026-07-03T10:00:00.000Z',
          updatedAt: '2026-07-03T10:00:00.000Z',
        },
      ],
    });

    await restoreDatabaseSnapshot(snapshot);

    expect(await db.exercises.get('exercise-old')).toBeUndefined();
    expect(await db.workoutTemplates.get('template-old')).toBeUndefined();
    expect(await db.exercises.get('exercise-new')).toMatchObject({
      name: 'Bench Press',
    });
    expect(await db.workoutTemplates.get('template-new')).toMatchObject({
      name: 'Upper',
    });
    expect(await db.workoutSessionExercises.get('session-exercise-new')).toMatchObject({
      targetReps: 8,
      targetRepsMax: 10,
      exerciseNameSnapshot: 'Bench Press',
    });
    expect(await db.workoutTemplateExercises.get('template-exercise-new')).toMatchObject({
      targetReps: 8,
      targetRepsMax: 10,
    });
    expect(await db.workoutSetLogs.get('set-log-new')).toMatchObject({
      weight: 80,
      completed: true,
    });
    expect(await db.appSettings.get('app-settings')).toMatchObject({
      activeProgramId: 'program-1',
      weekOverride: 3,
    });
    expect(await db.mediaAssets.get('asset-new')).toMatchObject({
      fileName: 'bench.png',
      mimeType: 'image/png',
    });
    expect(await db.bandLevels.get('band-new')).toMatchObject({
      name: 'grün',
      orderIndex: 1,
    });
  });

  it('trägt die Art des Workouts und ihren Snapshot durch', async () => {
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          workoutTemplates: [
            {
              id: 'template-1',
              name: 'Mobility A',
              category: 'mobility',
              createdAt: '2026-07-01T08:00:00.000Z',
              updatedAt: '2026-07-01T08:00:00.000Z',
            },
          ],
          workoutSessions: [
            {
              id: 'session-1',
              templateId: 'template-1',
              templateNameSnapshot: 'Mobility A',
              templateCategorySnapshot: 'mobility',
              resolvedProgramWeek: 1,
              startedAt: '2026-07-01T08:00:00.000Z',
              status: 'completed',
            },
          ],
        }),
      ),
    );

    await restoreDatabaseSnapshot(parsed);

    expect((await db.workoutTemplates.get('template-1'))?.category).toBe('mobility');
    expect((await db.workoutSessions.get('session-1'))?.templateCategorySnapshot).toBe('mobility');
  });

  it('trägt Dehnen und Stairmaster als Art und Snapshot durch', async () => {
    const stamp = '2026-07-01T08:00:00.000Z';
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          workoutTemplates: [
            { id: 'template-d', name: 'Beispiel-Dehnen', category: 'dehnen', createdAt: stamp, updatedAt: stamp },
            {
              id: 'template-s',
              name: 'Beispiel-Stairmaster',
              category: 'stairmaster',
              createdAt: stamp,
              updatedAt: stamp,
            },
          ],
          workoutSessions: [
            {
              id: 'session-s',
              templateId: 'template-s',
              templateNameSnapshot: 'Beispiel-Stairmaster',
              templateCategorySnapshot: 'stairmaster',
              resolvedProgramWeek: 1,
              startedAt: stamp,
              status: 'completed',
            },
          ],
        }),
      ),
    );

    await restoreDatabaseSnapshot(parsed);

    expect((await db.workoutTemplates.get('template-d'))?.category).toBe('dehnen');
    expect((await db.workoutTemplates.get('template-s'))?.category).toBe('stairmaster');
    expect((await db.workoutSessions.get('session-s'))?.templateCategorySnapshot).toBe('stairmaster');
  });

  it('trägt Yoga und Faszien als Art und Snapshot durch', async () => {
    const stamp = '2026-07-01T08:00:00.000Z';
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          workoutTemplates: [
            { id: 'template-y', name: 'Yoga A', category: 'yoga', createdAt: stamp, updatedAt: stamp },
            { id: 'template-f', name: 'Faszien A', category: 'faszien', createdAt: stamp, updatedAt: stamp },
          ],
          workoutSessions: [
            {
              id: 'session-y',
              templateId: 'template-y',
              templateNameSnapshot: 'Yoga A',
              templateCategorySnapshot: 'yoga',
              resolvedProgramWeek: 1,
              startedAt: stamp,
              status: 'completed',
            },
            {
              id: 'session-f',
              templateId: 'template-f',
              templateNameSnapshot: 'Faszien A',
              templateCategorySnapshot: 'faszien',
              resolvedProgramWeek: 1,
              startedAt: stamp,
              status: 'completed',
            },
          ],
        }),
      ),
    );

    await restoreDatabaseSnapshot(parsed);

    expect((await db.workoutTemplates.get('template-y'))?.category).toBe('yoga');
    expect((await db.workoutTemplates.get('template-f'))?.category).toBe('faszien');
    expect((await db.workoutSessions.get('session-y'))?.templateCategorySnapshot).toBe('yoga');
    expect((await db.workoutSessions.get('session-f'))?.templateCategorySnapshot).toBe('faszien');
  });

  it('trägt die Schrittliste einer geführten Vorlage durch', async () => {
    const stamp = '2026-07-01T08:00:00.000Z';
    const steps = [
      { name: 'Kindhaltung', seconds: 60 },
      {
        name: 'Taube',
        seconds: 75,
        bothSides: true,
        hint: 'Hüfte sinken lassen.',
        transitionSeconds: 10,
        spokenName: 'Taubenhaltung',
      },
    ];
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          workoutTemplates: [
            { id: 'template-g', name: 'Yoga Abend', category: 'yoga', steps, createdAt: stamp, updatedAt: stamp },
            { id: 'template-k', name: 'Einheit A', createdAt: stamp, updatedAt: stamp },
          ],
        }),
      ),
    );

    // Ohne das Feld im Schema striche zod es still - das Backup wäre dann verlustbehaftet.
    expect(parsed.workoutTemplates[0].steps).toEqual(steps);

    await restoreDatabaseSnapshot(parsed);

    expect((await db.workoutTemplates.get('template-g'))?.steps).toEqual(steps);
    expect('steps' in ((await db.workoutTemplates.get('template-k')) ?? {})).toBe(false);
  });

  it('trägt den Ablauf einer geführten Session durch', async () => {
    const stamp = '2026-07-01T08:00:00.000Z';
    const guided = {
      steps: [{ name: 'Taube', seconds: 75, bothSides: true }],
      // Alle Ereignistypen: ohne ihre Schemas striche zod sie beim Restore.
      events: [
        { type: 'start' as const, at: 1_790_000_000_000 },
        { type: 'pause' as const, at: 1_790_000_010_000 },
        { type: 'restart' as const, at: 1_790_000_011_000 },
        { type: 'resume' as const, at: 1_790_000_020_000 },
        { type: 'extend' as const, at: 1_790_000_021_000 },
        { type: 'skip' as const, at: 1_790_000_022_000 },
        { type: 'back' as const, at: 1_790_000_023_000 },
        { type: 'startNow' as const, at: 1_790_000_024_000 },
      ],
    };
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          workoutSessions: [
            {
              id: 'session-g',
              templateId: 'template-g',
              templateNameSnapshot: 'Yoga Abend',
              templateCategorySnapshot: 'yoga',
              resolvedProgramWeek: 1,
              startedAt: stamp,
              completedAt: stamp,
              status: 'completed',
              guided,
            },
          ],
        }),
      ),
    );

    // Ohne das Feld im Schema striche zod den Ablauf still - das Backup verlöre die Schritte.
    expect(parsed.workoutSessions[0].guided).toEqual(guided);

    await restoreDatabaseSnapshot(parsed);

    expect((await db.workoutSessions.get('session-g'))?.guided).toEqual(guided);
  });

  it('trägt die Audio-Wahl der Session und die zuletzt gewählte durch', async () => {
    const stamp = '2026-07-01T08:00:00.000Z';
    const guided = {
      audioMode: 'voice' as const,
      steps: [{ name: 'Taube', seconds: 75 }],
      events: [{ type: 'start' as const, at: 1_790_000_000_000 }],
    };
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          appSettings: [
            {
              id: 'app-settings',
              guidedAudioMode: 'tone',
              exportSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
              updatedAt: stamp,
            },
          ],
          workoutSessions: [
            {
              id: 'session-a',
              templateId: 'template-g',
              templateNameSnapshot: 'Yoga Abend',
              templateCategorySnapshot: 'yoga',
              resolvedProgramWeek: 1,
              startedAt: stamp,
              status: 'active',
              guided,
            },
          ],
        }),
      ),
    );

    // Zod striche beide Felder still, wenn sie im Schema fehlten.
    expect(parsed.appSettings[0].guidedAudioMode).toBe('tone');
    expect(parsed.workoutSessions[0].guided?.audioMode).toBe('voice');
  });

  it('trägt Anleitung, Wechsel mit Anleitung und die gemerkte Wahl durch', async () => {
    const stamp = '2026-07-01T08:00:00.000Z';
    const templateSteps = [{ name: 'Beispiel A', seconds: 40, guidance: 'Erfundener Beispieltext.' }];
    const guided = {
      audioMode: 'voice' as const,
      steps: [{ ...templateSteps[0], guidanceSeconds: 15 }],
      events: [{ type: 'start' as const, at: 1_790_000_000_000 }],
    };
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          appSettings: [
            {
              id: 'app-settings',
              guidedGuidance: true,
              exerciseInfoSpeechEnabled: false,
              exportSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
              updatedAt: stamp,
            },
          ],
          workoutTemplates: [
            { id: 'template-g', name: 'Beispiel-Mobility', steps: templateSteps, createdAt: stamp, updatedAt: stamp },
          ],
          workoutSessions: [
            {
              id: 'session-a',
              templateId: 'template-g',
              templateNameSnapshot: 'Beispiel-Mobility',
              resolvedProgramWeek: 1,
              startedAt: stamp,
              status: 'active',
              guided,
            },
          ],
        }),
      ),
    );

    // Zod striche alle drei Felder still, wenn sie im Schema fehlten.
    expect(parsed.appSettings[0].guidedGuidance).toBe(true);
    // Ein bewusstes Aus von „Übungsinfo vorlesen“ darf ein Backup nicht zu „an“ machen.
    expect(parsed.appSettings[0].exerciseInfoSpeechEnabled).toBe(false);
    expect(parsed.workoutTemplates[0].steps).toEqual(templateSteps);
    expect(parsed.workoutSessions[0].guided).toEqual(guided);

    await restoreDatabaseSnapshot(parsed);

    expect((await db.workoutTemplates.get('template-g'))?.steps).toEqual(templateSteps);
    expect((await db.workoutSessions.get('session-a'))?.guided).toEqual(guided);
  });

  it('trägt das Schritt-Protokoll einer geführten Session durch', async () => {
    const stamp = '2026-07-01T08:00:00.000Z';
    const guided = {
      steps: [{ name: 'Taube', seconds: 75, bothSides: true }],
      events: [{ type: 'start' as const, at: 1_790_000_000_000 }],
      protocol: [
        { stepIndex: 0, name: 'Taube', side: 'left' as const, status: 'extended' as const, plannedSeconds: 75, actualSeconds: 90 },
        { stepIndex: 0, name: 'Taube', side: 'right' as const, status: 'skipped' as const, plannedSeconds: 75, actualSeconds: 12 },
      ],
    };
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          workoutSessions: [
            {
              id: 'session-p',
              templateId: 'template-g',
              templateNameSnapshot: 'Yoga Abend',
              templateCategorySnapshot: 'yoga',
              resolvedProgramWeek: 1,
              startedAt: stamp,
              completedAt: stamp,
              status: 'completed',
              guided,
            },
          ],
        }),
      ),
    );

    // Ohne das Feld im Schema striche zod das Protokoll beim Restore still weg.
    expect(parsed.workoutSessions[0].guided).toEqual(guided);

    await restoreDatabaseSnapshot(parsed);

    expect((await db.workoutSessions.get('session-p'))?.guided?.protocol).toEqual(guided.protocol);
  });

  it('weist ein Protokoll mit unbekanntem Status ab', () => {
    const stamp = '2026-07-01T08:00:00.000Z';

    expect(() =>
      parseDatabaseSnapshot(
        JSON.stringify(
          createSnapshot({
            workoutSessions: [
              {
                id: 'session-p',
                templateId: 'template-g',
                templateNameSnapshot: 'Yoga Abend',
                resolvedProgramWeek: 1,
                startedAt: stamp,
                status: 'completed',
                guided: {
                  steps: [{ name: 'Taube', seconds: 75 }],
                  events: [],
                  protocol: [{ stepIndex: 0, name: 'Taube', status: 'nope', plannedSeconds: 75, actualSeconds: 1 }],
                },
              } as never,
            ],
          }),
        ),
      ),
    ).toThrow();
  });

  it('weist eine Session mit unbekanntem Ereignis ab', () => {
    const stamp = '2026-07-01T08:00:00.000Z';

    expect(() =>
      parseDatabaseSnapshot(
        JSON.stringify(
          createSnapshot({
            workoutSessions: [
              {
                id: 'session-g',
                templateId: 'template-g',
                templateNameSnapshot: 'Yoga Abend',
                resolvedProgramWeek: 1,
                startedAt: stamp,
                status: 'active',
                guided: { steps: [{ name: 'Taube', seconds: 75 }], events: [{ type: 'teleport', at: 1 }] },
              } as never,
            ],
          }),
        ),
      ),
    ).toThrow();
  });

  it('weist eine Schrittliste mit ungültigem Schritt ab', () => {
    const stamp = '2026-07-01T08:00:00.000Z';

    expect(() =>
      parseDatabaseSnapshot(
        JSON.stringify(
          createSnapshot({
            workoutTemplates: [
              {
                id: 'template-g',
                name: 'Yoga Abend',
                steps: [{ name: 'Taube', seconds: 0 }],
                createdAt: stamp,
                updatedAt: stamp,
              },
            ],
          }),
        ),
      ),
    ).toThrow();
  });

  it('sichert und stellt Läufe wieder her', async () => {
    const run = {
      id: 'run-1',
      date: '2026-10-04',
      distanceKm: 7.5,
      durationSeconds: 2400,
      elevationGainM: 80,
      averageHeartRate: 152,
      notes: 'zäh',
      createdAt: '2026-10-04T16:00:00.000Z',
      updatedAt: '2026-10-04T16:00:00.000Z',
    };
    const parsed = parseDatabaseSnapshot(JSON.stringify(createSnapshot({ runLogs: [run] })));

    await restoreDatabaseSnapshot(parsed);

    expect(await db.runLogs.get('run-1')).toEqual(run);
  });

  it('nimmt ein altes Backup ohne runLogs an', async () => {
    await db.runLogs.add({
      id: 'alt',
      date: '2026-10-01',
      distanceKm: 5,
      durationSeconds: 1500,
      createdAt: '2026-10-01T16:00:00.000Z',
      updatedAt: '2026-10-01T16:00:00.000Z',
    });
    const legacy = createSnapshot();
    delete (legacy as Partial<DatabaseSnapshot>).runLogs;
    const parsed = parseDatabaseSnapshot(JSON.stringify(legacy));

    expect(parsed.runLogs).toEqual([]);

    await restoreDatabaseSnapshot(parsed);

    expect(await db.runLogs.count()).toBe(0);
  });
  it('sichert und stellt Termine wieder her', async () => {
    const stamp = '2026-10-05T10:00:00.000Z';
    const entry = {
      id: 'p1',
      date: '2026-10-06',
      orderInDay: 1,
      kind: 'run' as const,
      title: 'Intervalle',
      targetDistanceKm: 8,
      targetPaceSecondsPerKm: 330,
      instructions: 'locker',
      createdAt: stamp,
      updatedAt: stamp,
    };
    const run = {
      id: 'run-1',
      date: '2026-10-06',
      distanceKm: 8,
      durationSeconds: 2640,
      planEntryId: 'p1',
      runPlanSnapshot: { title: 'Intervalle', date: '2026-10-06', targetDistanceKm: 8 },
      createdAt: stamp,
      updatedAt: stamp,
    };
    const session = {
      id: 'session-1',
      templateId: 'gone',
      templateNameSnapshot: 'Einheit A',
      resolvedProgramWeek: 1,
      startedAt: stamp,
      status: 'active' as const,
      planEntryId: 'p2',
      planDateSnapshot: '2026-10-05',
    };
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({ planEntries: [entry], runLogs: [run], workoutSessions: [session] }),
      ),
    );

    await restoreDatabaseSnapshot(parsed);

    expect(await db.planEntries.get('p1')).toEqual(entry);
    expect(await db.runLogs.get('run-1')).toEqual(run);
    expect(await db.workoutSessions.get('session-1')).toEqual(session);
  });

  it('altes Backup ohne planEntries', async () => {
    const stamp = '2026-10-05T10:00:00.000Z';
    await db.planEntries.add({
      id: 'alt',
      date: '2026-10-06',
      orderInDay: 1,
      kind: 'run',
      title: 'X',
      createdAt: stamp,
      updatedAt: stamp,
    });
    const legacy = createSnapshot();
    delete (legacy as Partial<DatabaseSnapshot>).planEntries;
    const parsed = parseDatabaseSnapshot(JSON.stringify(legacy));

    expect(parsed.planEntries).toEqual([]);

    await restoreDatabaseSnapshot(parsed);

    expect(await db.planEntries.count()).toBe(0);
  });

  it('stellt Einschränkungen und Snapshot-Felder wieder her', async () => {
    const stamp = '2026-12-02T10:00:00.000Z';
    const restriction = {
      id: 'r1',
      name: 'Beispiel A',
      reason: 'erfunden',
      from: '2026-12-01',
      until: '2026-12-14',
      pauses: [
        {
          exerciseId: 'e1',
          replacement: { exerciseId: 'e2', workSetCount: 3, targetReps: 8, restSeconds: 60 },
        },
        { stepName: 'Tiefe Hocke', templateId: 'g1' },
      ],
      adjustments: [
        { exerciseId: 'e1', templateId: 't1', targetWeight: 40, note: 'nur bis Parallel' },
        { exerciseId: 'e2', holdProgression: true },
        { stepName: 'Taubenpose', seconds: 30, note: 'langsam ausführen' },
      ],
      createdAt: stamp,
      updatedAt: stamp,
    };
    const exercise = (id: string, name: string) => ({
      id,
      name,
      trackingMode: 'reps_weight' as const,
      unilateral: false,
      createdAt: stamp,
      updatedAt: stamp,
    });
    const session = {
      id: 's1',
      templateId: 't1',
      templateNameSnapshot: 'Einheit A',
      resolvedProgramWeek: 1,
      startedAt: stamp,
      status: 'completed' as const,
      completedAt: stamp,
    };
    const base = {
      sessionId: 's1',
      exerciseNameSnapshot: 'Sprungkniebeuge',
      trackingMode: 'reps_weight' as const,
      unilateral: false,
      wasSkipped: false,
      addedInSession: false,
      workSetCount: 3,
    };
    const paused = {
      ...base,
      id: 'se1',
      exerciseId: 'e1',
      orderIndex: 1,
      pausedBy: ['Beispiel A'],
      pausedUntil: '2026-12-14',
      pauseOverriddenAt: stamp,
      adjustedBy: ['Beispiel A'],
      adjustmentNotes: [{ by: 'Beispiel A', note: 'nur bis Parallel' }],
      targetsBeforeAdjustment: { targetWeight: 45, targetReps: null as number | null },
      targetWeight: 40,
      excludedFromProgressAt: stamp,
    };
    const replacement = {
      ...base,
      id: 'se2',
      exerciseId: 'e2',
      exerciseNameSnapshot: 'Step-up',
      orderIndex: 2,
      progressionHeld: true,
      replacementFor: { sessionExerciseId: 'se1', restrictionName: 'Beispiel A' },
    };
    const guidedSession = {
      id: 's2',
      templateId: 'g1',
      templateNameSnapshot: 'Mobility',
      resolvedProgramWeek: 1,
      startedAt: stamp,
      status: 'completed' as const,
      completedAt: stamp,
      guided: {
        steps: [{ name: 'Taubenpose', seconds: 30, bothSides: true }],
        events: [{ type: 'start' as const, at: 0 }],
        pausedSteps: [
          {
            index: 0,
            step: { name: 'Tiefe Hocke', seconds: 60 },
            pausedBy: ['Beispiel A'],
            pausedUntil: '2026-12-14',
          },
        ],
        adjustedSteps: [
          {
            index: 0,
            adjustedBy: ['Beispiel A'],
            secondsBefore: 45,
            notes: [{ by: 'Beispiel A', note: 'langsam ausführen' }],
          },
        ],
        protocol: [
          {
            stepIndex: 0,
            name: 'Tiefe Hocke',
            status: 'paused' as const,
            plannedSeconds: 60,
            actualSeconds: 0,
            restrictedBy: ['Beispiel A'],
          },
        ],
      },
    };
    const importLog = {
      id: 'l1',
      importedAt: stamp,
      payloadHash: 'abc',
      createdExercises: 0,
      updatedExercises: 0,
      createdTemplates: 0,
      updatedTemplates: 0,
      createdAssignments: 0,
      updatedAssignments: 0,
      createdBandLevels: 0,
      updatedBandLevels: 0,
      createdRestrictions: 1,
      updatedRestrictions: 2,
      liftedRestrictions: 3,
      reactivatedRestrictions: 4,
    };
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          exercises: [exercise('e1', 'Sprungkniebeuge'), exercise('e2', 'Step-up')],
          workoutSessions: [session, guidedSession],
          workoutSessionExercises: [paused, replacement],
          libraryImports: [importLog],
          restrictions: [restriction],
        }),
      ),
    );

    await restoreDatabaseSnapshot(parsed);

    expect(await db.restrictions.toArray()).toEqual([restriction]);
    expect(await db.workoutSessionExercises.get('se1')).toEqual(paused);
    expect(await db.workoutSessionExercises.get('se2')).toEqual(replacement);
    expect(await db.workoutSessions.get('s2')).toEqual(guidedSession);
    expect(await db.libraryImports.get('l1')).toEqual(importLog);
  });

  it('nimmt ein Backup ohne restrictions an', async () => {
    await db.restrictions.add({
      id: 'alt',
      name: 'Alt',
      from: '2026-12-01',
      pauses: [],
      adjustments: [],
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    });
    const legacy = createSnapshot();
    delete (legacy as Partial<DatabaseSnapshot>).restrictions;

    await restoreDatabaseSnapshot(parseDatabaseSnapshot(JSON.stringify(legacy)));

    expect(await db.restrictions.count()).toBe(0);
  });

  it('Termin mit gelöschtem Workout wird nicht abgelehnt', () => {
    const stamp = '2026-10-05T10:00:00.000Z';
    const parsed = parseDatabaseSnapshot(
      JSON.stringify(
        createSnapshot({
          planEntries: [
            { id: 'p1', date: '2026-10-06', orderInDay: 1, kind: 'workout', templateId: 'weg', createdAt: stamp, updatedAt: stamp },
          ],
        }),
      ),
    );

    expect(parsed.planEntries).toHaveLength(1);
  });
});
