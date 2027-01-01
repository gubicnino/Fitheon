import { typeBase } from '@fitheon/engine';
import { NOVEMBER_2026 } from '@fitheon/engine/fixtures/november2026';
import { expect, test } from 'vitest';

import { activityTypeOf, exerciseTypeOf, MANUAL_ENTRY, workoutFromSession } from '../src/health/healthConnect';
import { WORKOUT_TEMPLATES } from '../src/health/healthSource';

const session = {
  startTime: '2027-01-01T09:00:00Z',
  endTime: '2027-01-01T10:00:00Z',
  exerciseType: 70,
  title: 'Push day',
  metadata: { id: 'hc-1', dataOrigin: 'com.hevy', recordingMethod: 1 },
};

test('a session becomes a workout the engine takes', () => {
  expect(workoutFromSession(session)).toEqual({
    hkUuid: 'hc-1',
    activityType: 'TraditionalStrengthTraining',
    startAt: '2027-01-01T09:00:00.000Z',
    endAt: '2027-01-01T10:00:00.000Z',
    durationS: 3600,
    mets: null,
    sourceBundle: 'com.hevy',
    title: 'Push day',
    userEntered: false,
  });
});

test('only a manual entry counts as entered by hand', () => {
  const by = (recordingMethod: number) =>
    workoutFromSession({ ...session, metadata: { ...session.metadata, recordingMethod } })?.userEntered;
  expect(by(MANUAL_ENTRY)).toBe(true);
  expect([0, 1, 2].map(by)).toEqual([false, false, false]);
});

test('a session without an id or with an unreadable time is left out', () => {
  expect(workoutFromSession({ ...session, metadata: {} })).toBeNull();
  expect(workoutFromSession({ ...session, endTime: 'never' })).toBeNull();
});

test('a missing title is null and a long one is cut to what the server takes', () => {
  expect(workoutFromSession({ ...session, title: '' })?.title).toBeNull();
  expect(workoutFromSession({ ...session, title: 'x'.repeat(300) })?.title).toHaveLength(200);
});

test('exercise types get the names the engine has a type base for', () => {
  expect(typeBase(activityTypeOf(81))).toBe(1.25); // weightlifting
  expect(typeBase(activityTypeOf(57))).toBe(1.25); // treadmill
  expect(typeBase(activityTypeOf(79))).toBe(0.75); // walking
  expect(activityTypeOf(0)).toBe('Other');
  expect(activityTypeOf(999)).toBe('Other');
});

test('the developer workouts keep their activity type through Health Connect', () => {
  for (const { activityType } of [...WORKOUT_TEMPLATES, ...NOVEMBER_2026]) {
    expect(activityTypeOf(exerciseTypeOf(activityType))).toBe(activityType);
  }
});
