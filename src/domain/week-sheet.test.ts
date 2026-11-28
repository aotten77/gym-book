import { describe, expect, it } from 'vitest';
import type { PlanEntry, WorkoutTemplate } from '@/domain/models';
import type { PlanEntryLink } from '@/domain/plan';
import type { WeekPlanBlock, WeekPlanEntry } from '@/domain/program-plan';
import { buildCalendarWeeks, type CalendarSession } from '@/domain/training-calendar';
import type { WeekVolume } from '@/domain/weekly-volume';
import {
  buildWeekSheetTiles,
  selectWeekSheetBlocks,
  splitWeekPlanEntries,
} from '@/domain/week-sheet';

const TODAY_KEY = '2026-11-18';

const templates: Pick<WorkoutTemplate, 'id' | 'name' | 'category'>[] = [
  { id: 'a', name: 'Einheit A', category: undefined },
  { id: 'b', name: 'Einheit B', category: undefined },
  { id: 'm', name: 'Mobility', category: 'mobility' },
  { id: 'y', name: 'Yoga', category: 'yoga' },
  { id: 'f', name: 'Faszien', category: 'faszien' },
  { id: 'd', name: 'Beispiel-Dehnen', category: 'dehnen' },
  { id: 's', name: 'Beispiel-Stairmaster', category: 'stairmaster' },
];

function entry(overrides: Partial<PlanEntry>): PlanEntry {
  return {
    id: 'e',
    date: '2026-11-16',
    orderInDay: 1,
    kind: 'workout',
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
    ...overrides,
  };
}

function shiftDays(entries: PlanEntry[], days: number): PlanEntry[] {
  return entries.map((item) => {
    const [year, month, day] = item.date.split('-').map(Number);
    const moved = new Date(year, month - 1, day + days);

    return {
      ...item,
      date: `${moved.getFullYear()}-${String(moved.getMonth() + 1).padStart(2, '0')}-${String(moved.getDate()).padStart(2, '0')}`,
    };
  });
}

// Screen 4: Woche 16.-22.11.2026, heute Mittwoch der 18. (der 19. wäre ein Donnerstag).
const entries: PlanEntry[] = [
  entry({ id: 'eb', date: '2026-11-16', templateId: 'b' }),
  entry({ id: 'ea', date: '2026-11-18', templateId: 'a' }),
  entry({ id: 'em', date: '2026-11-21', templateId: 'm' }),
  entry({ id: 'er', date: '2026-11-19', kind: 'run', title: 'Intervalle', targetDistanceKm: 8 }),
];

const links: Record<string, PlanEntryLink> = {
  eb: { planEntryId: 'eb', source: 'session', sourceId: 's1', done: true, doneAt: '2026-11-16T07:00:00.000Z' },
};

const sessions: CalendarSession[] = [
  {
    id: 's1',
    templateId: 'b',
    templateName: 'Einheit B',
    startedAt: new Date(2026, 10, 16, 7, 0).toISOString(),
    completedAt: new Date(2026, 10, 16, 8, 0).toISOString(),
    planEntryId: 'eb',
  },
  {
    id: 's2',
    templateId: 'm',
    templateName: 'Mobility',
    startedAt: new Date(2026, 10, 17, 7, 0).toISOString(),
    completedAt: new Date(2026, 10, 17, 7, 9).toISOString(),
    templateCategorySnapshot: 'mobility',
  },
];

function weekOf(planEntries: PlanEntry[], firstMonday: Date) {
  return buildCalendarWeeks({
    firstMonday,
    weeks: 1,
    today: new Date(2026, 10, 18),
    programWeeks: [],
    planEntries,
    planLinks: links,
    templates,
    completedSessions: sessions,
    runs: [],
    tests: [],
  })[0];
}

const volume: WeekVolume = {
  weekStart: new Date(2026, 10, 16),
  strength: { sessions: 1, durationSeconds: 3600, volumeKg: 4180, workSets: 12 },
  mobility: { sessions: 1, durationSeconds: 540 },
  stairmaster: { sessions: 0, durationSeconds: 0 },
  running: { runs: 0, distanceKm: 0, elevationGainM: 0, elevationIncomplete: false, durationSeconds: 0 },
};

describe('buildWeekSheetTiles', () => {
  it('zählt erledigt gegen geplant und nennt Volumen und Kilometer', () => {
    const tiles = buildWeekSheetTiles({
      week: weekOf(entries, new Date(2026, 10, 16)),
      entries,
      templates,
      volume,
      todayKey: TODAY_KEY,
    });

    expect(tiles).toEqual([
      { kind: 'strength', title: 'Kraft', count: '1 / 2', detail: '4.180 kg', done: true, planned: false },
      { kind: 'mobility', title: 'Mobility', count: '1 / 1', detail: '0:09 h', done: true, planned: false },
      { kind: 'run', title: 'Laufen', count: '0 / 1', detail: '0 / 8 km', done: false, planned: false },
      { kind: 'stairmaster', title: 'Stairmaster', count: '0 / 0', done: false, planned: false },
    ]);
  });

  it('zählt Yoga und Faszien in der Kachel Mobility, geplant wie erledigt', () => {
    const yogaEntries = [
      entry({ id: 'ey', date: '2026-11-16', templateId: 'y' }),
      entry({ id: 'ef', date: '2026-11-21', templateId: 'f' }),
    ];
    const yogaSessions: CalendarSession[] = [
      {
        id: 'sy',
        templateId: 'y',
        templateName: 'Yoga',
        startedAt: new Date(2026, 10, 16, 7, 0).toISOString(),
        completedAt: new Date(2026, 10, 16, 7, 30).toISOString(),
        templateCategorySnapshot: 'yoga',
        planEntryId: 'ey',
      },
    ];
    const week = buildCalendarWeeks({
      firstMonday: new Date(2026, 10, 16),
      weeks: 1,
      today: new Date(2026, 10, 18),
      programWeeks: [],
      planEntries: yogaEntries,
      planLinks: {
        ey: { planEntryId: 'ey', source: 'session', sourceId: 'sy', done: true, doneAt: '2026-11-16T07:30:00.000Z' },
      },
      templates,
      completedSessions: yogaSessions,
      runs: [],
      tests: [],
    })[0];

    const tiles = buildWeekSheetTiles({
      week,
      entries: yogaEntries,
      templates,
      volume: { ...volume, mobility: { sessions: 1, durationSeconds: 1800 } },
      todayKey: TODAY_KEY,
    });

    expect(tiles[0]).toMatchObject({ kind: 'strength', count: '0 / 0' });
    expect(tiles[1]).toEqual({
      kind: 'mobility',
      title: 'Mobility',
      count: '1 / 2',
      detail: '0:30 h',
      done: true,
      planned: false,
    });
  });

  it('nennt in einer künftigen Woche nur die Zahl der Termine', () => {
    const later = shiftDays(entries, 7);
    const tiles = buildWeekSheetTiles({
      week: weekOf(later, new Date(2026, 10, 23)),
      entries: later,
      templates,
      todayKey: TODAY_KEY,
    });

    expect(tiles).toEqual([
      { kind: 'strength', title: 'Kraft', count: '2 geplant', done: false, planned: true },
      { kind: 'mobility', title: 'Mobility', count: '1 geplant', done: false, planned: true },
      { kind: 'run', title: 'Laufen', count: '1 geplant', detail: '8 km', done: false, planned: true },
      { kind: 'stairmaster', title: 'Stairmaster', count: '0 geplant', done: false, planned: true },
    ]);
  });

  it('lässt Details ohne Volumen und ohne Kilometer weg', () => {
    const tiles = buildWeekSheetTiles({
      week: weekOf([], new Date(2026, 10, 16)),
      entries: [],
      templates,
      todayKey: TODAY_KEY,
    });

    expect(tiles.map((tile) => tile.detail)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('zählt Dehnen im Kasten Mobility und Stairmaster im eigenen Kasten', () => {
    const ownEntries = [
      entry({ id: 'ed', date: '2026-11-17', templateId: 'd' }),
      entry({ id: 'es', date: '2026-11-16', templateId: 's' }),
    ];
    const ownSessions: CalendarSession[] = [
      {
        id: 'ss',
        templateId: 's',
        templateName: 'Beispiel-Stairmaster',
        startedAt: new Date(2026, 10, 16, 7, 0).toISOString(),
        completedAt: new Date(2026, 10, 16, 7, 30).toISOString(),
        templateCategorySnapshot: 'stairmaster',
        planEntryId: 'es',
      },
    ];
    const week = buildCalendarWeeks({
      firstMonday: new Date(2026, 10, 16),
      weeks: 1,
      today: new Date(2026, 10, 18),
      programWeeks: [],
      planEntries: ownEntries,
      planLinks: {
        es: { planEntryId: 'es', source: 'session', sourceId: 'ss', done: true, doneAt: '2026-11-16T07:30:00.000Z' },
      },
      templates,
      completedSessions: ownSessions,
      runs: [],
      tests: [],
    })[0];

    const tiles = buildWeekSheetTiles({
      week,
      entries: ownEntries,
      templates,
      volume: {
        ...volume,
        strength: { sessions: 0, durationSeconds: 0, volumeKg: 0, workSets: 0 },
        mobility: { sessions: 0, durationSeconds: 0 },
        stairmaster: { sessions: 1, durationSeconds: 1800 },
      },
      todayKey: TODAY_KEY,
    });

    expect(tiles.map((tile) => tile.kind)).toEqual(['strength', 'mobility', 'run', 'stairmaster']);
    expect(tiles[0]).toMatchObject({ count: '0 / 0' });
    expect(tiles[1]).toMatchObject({ count: '0 / 1', done: false });
    expect(tiles[3]).toEqual({
      kind: 'stairmaster',
      title: 'Stairmaster',
      count: '1 / 1',
      detail: '0:30 h',
      done: true,
      planned: false,
    });
  });

  it('nennt Stairmaster in einer künftigen Woche nur als geplant', () => {
    const later = [
      entry({ id: 'es1', date: '2026-11-24', templateId: 's' }),
      entry({ id: 'es2', date: '2026-11-26', templateId: 's' }),
    ];
    const tiles = buildWeekSheetTiles({
      week: weekOf(later, new Date(2026, 10, 23)),
      entries: later,
      templates,
      todayKey: TODAY_KEY,
    });

    expect(tiles[3]).toEqual({ kind: 'stairmaster', title: 'Stairmaster', count: '2 geplant', done: false, planned: true });
  });

  it('zählt den Termin eines gelöschten Workouts im Kasten Kraft', () => {
    const later = [entry({ id: 'eg', date: '2026-11-24', templateId: 'geloescht' })];
    const tiles = buildWeekSheetTiles({
      week: weekOf(later, new Date(2026, 10, 23)),
      entries: later,
      templates,
      todayKey: TODAY_KEY,
    });

    expect(tiles.map((tile) => [tile.kind, tile.count])).toEqual([
      ['strength', '1 geplant'],
      ['mobility', '0 geplant'],
      ['run', '0 geplant'],
      ['stairmaster', '0 geplant'],
    ]);
  });
});

function planEntry(id: string, exerciseName: string, overriddenFields: WeekPlanEntry['overriddenFields']) {
  return { templateExerciseId: id, exerciseName, overriddenFields } as WeekPlanEntry;
}

describe('selectWeekSheetBlocks', () => {
  const blocks: WeekPlanBlock[] = [
    { templateId: 'a', templateName: 'Einheit A', entries: [] },
    { templateId: 'b', templateName: 'Einheit B', entries: [] },
    { templateId: 'c', templateName: 'Einheit C', entries: [] },
  ];

  it('zeigt nur Workouts mit Termin, nach frühestem Termin sortiert', () => {
    const result = selectWeekSheetBlocks({ blocks, entries, links, todayKey: TODAY_KEY });

    expect(result.map((item) => [item.block.templateName, item.days])).toEqual([
      ['Einheit B', 'Mo · erledigt'],
      ['Einheit A', 'Mi · heute'],
    ]);
  });

  it('zeigt ohne Workout-Termine alle Blöcke ohne Tage', () => {
    const result = selectWeekSheetBlocks({
      blocks,
      entries: entries.filter((item) => item.kind === 'run'),
      links,
      todayKey: TODAY_KEY,
    });

    expect(result.map((item) => [item.block.templateName, item.days])).toEqual([
      ['Einheit A', ''],
      ['Einheit B', ''],
      ['Einheit C', ''],
    ]);
  });
});

describe('splitWeekPlanEntries', () => {
  it('zeigt die überschriebenen und versteckt die übrigen', () => {
    const list = [
      planEntry('1', 'Kniebeuge', []),
      planEntry('2', 'Bankdrücken', ['targetWeight']),
      planEntry('3', 'Rudern', []),
    ];
    const { shown, hidden } = splitWeekPlanEntries(list);

    expect(shown).toEqual([list[1]]);
    expect(hidden).toEqual([list[0], list[2]]);
  });
});
