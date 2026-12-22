import type { RawWorkout } from '@fitheon/engine';
import { NOVEMBER_2026 } from '@fitheon/engine/fixtures/november2026';
import { expect, test } from 'vitest';

import {
  IMPORT_DAYS,
  IMPORT_DAYS_FIRST,
  initialMockHealth,
  withRecorded,
  workoutsSince,
} from '../src/health/mockHealth';

const NOW = '2026-12-22T09:00:00Z';
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60_000;

const ago = (ms: number): string => new Date(Date.parse(NOW) - ms).toISOString();

function workout(id: string, startAt: string, minutes: number): RawWorkout {
  return {
    hkUuid: id,
    activityType: 'Running',
    startAt,
    endAt: new Date(Date.parse(startAt) + minutes * MINUTE_MS).toISOString(),
    durationS: minutes * 60,
    mets: 9,
    sourceBundle: 'com.fitheon.mock',
    title: null,
    userEntered: false,
  };
}

test('a new mock Health holds the November week on recent dates', () => {
  const health = initialMockHealth(NOW);

  expect(health).toHaveLength(12);
  expect(health.map(w => w.hkUuid)).toEqual(NOVEMBER_2026.map(w => w.hkUuid));
  for (const w of health) {
    expect(Date.parse(w.startAt)).toBeGreaterThan(Date.parse(ago(IMPORT_DAYS * DAY_MS)));
    expect(Date.parse(w.endAt)).toBeLessThanOrEqual(Date.parse(NOW));
  }
  // The last workout ended within the last day, so the first import gets most of the week
  // (which workouts fall just outside seven days depends on the time of day of `now`).
  expect(Date.parse(health[11]!.endAt)).toBeGreaterThan(Date.parse(ago(DAY_MS)));
  expect(workoutsSince(health, NOW, IMPORT_DAYS_FIRST).length).toBeGreaterThanOrEqual(10);
});

test('the first import takes only the last seven days', () => {
  const recent = workout('recent', ago(6 * DAY_MS), 30);
  const old = workout('old', ago(8 * DAY_MS), 30);

  expect(workoutsSince([old, recent], NOW, IMPORT_DAYS_FIRST)).toEqual([recent]);
  expect(workoutsSince([old, recent], NOW, IMPORT_DAYS)).toEqual([old, recent]);
});

test('a workout that has not ended is not fetched', () => {
  const running = workout('running', ago(10 * MINUTE_MS), 30);
  const done = workout('done', ago(40 * MINUTE_MS), 30);

  expect(workoutsSince([done, running], NOW, IMPORT_DAYS)).toEqual([done]);
});

test('recording a workout with a known id replaces it instead of adding a copy', () => {
  const first = workout('a', ago(DAY_MS), 30);
  const again = workout('a', ago(DAY_MS), 45);
  const other = workout('b', ago(2 * DAY_MS), 30);

  expect(withRecorded([first], [other, again])).toEqual([again, other]);
});
