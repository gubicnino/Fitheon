import { expect, test } from 'vitest';

import { generateWorkout, WORKOUT_TEMPLATES } from '../src/health/healthSource';
import { IMPORT_DAYS, IMPORT_DAYS_FIRST, syncDays } from '../src/health/mockHealth';
import { nothingNew, rewardView } from '../src/state/rewardSummary';
import { mergeSummaries, MIN_SYNC_INTERVAL_MS, shouldSyncOnOpen } from '../src/state/welcomeBack';
import { initialAppState, sync } from './localGame';

const DAY_MS = 24 * 60 * 60 * 1000;
const T = Date.parse('2026-12-14T08:00:00Z');
const at = (ms: number): string => new Date(ms).toISOString();
const NOW = at(T);
const TZ = 'Europe/Ljubljana';
const pick = (minutes: number): number =>
  WORKOUT_TEMPLATES.findIndex(t => t.minutes === minutes) / WORKOUT_TEMPLATES.length;

test('the first open syncs', () => {
  expect(shouldSyncOnOpen(null, T, false)).toBe(true);
});

test('returning within a minute does not sync again', () => {
  expect(shouldSyncOnOpen(T, T + MIN_SYNC_INTERVAL_MS - 1, false)).toBe(false);
  expect(shouldSyncOnOpen(T, T + MIN_SYNC_INTERVAL_MS, false)).toBe(true);
});

test('a phone clock moved back does not stop syncing', () => {
  expect(shouldSyncOnOpen(T, T - DAY_MS, false)).toBe(true);
});

test('a sync already running is not started twice', () => {
  expect(shouldSyncOnOpen(null, T, true)).toBe(false);
});

test('a sync of only duplicates is not news', () => {
  const workout = generateWorkout(NOW, pick(60));
  const first = sync(initialAppState(), [workout], NOW, TZ);
  expect(nothingNew(sync(first.app, [workout], NOW, TZ).summary)).toBe(true);
});

test('one uncounted workout is still news, and old workouts sent again are not its reason', () => {
  const old = generateWorkout(at(T - DAY_MS), pick(60));
  const first = sync(initialAppState(), [old], NOW, TZ);
  const { summary } = sync(first.app, [old, generateWorkout(NOW, pick(7))], NOW, TZ);
  expect(summary.duplicates).toBe(1);
  expect(nothingNew(summary)).toBe(false);
  expect(rewardView(summary).reason).toBe('Under 10 min');
});

test('two syncs before the summary was seen become one summary', () => {
  const first = sync(initialAppState(), [generateWorkout(at(T - DAY_MS), pick(60))], NOW, TZ);
  const second = sync(first.app, [generateWorkout(NOW, pick(45))], NOW, TZ);
  const merged = mergeSummaries(first.summary, second.summary);
  expect(merged.workouts).toHaveLength(2);
  expect(merged.coins).toBe(first.summary.coins + second.summary.coins);
  expect(merged.xp).toBe(40);
  expect(merged.levelBefore).toBe(first.summary.levelBefore);
  expect(merged.levelAfter).toBe(second.summary.levelAfter);
});

test('a new player\'s later syncs do not reach past the 7-day first import', () => {
  expect(syncDays(NOW, NOW)).toBe(IMPORT_DAYS_FIRST);
  expect(syncDays(NOW, at(T - 3 * DAY_MS))).toBe(IMPORT_DAYS_FIRST + 3);
  expect(syncDays(NOW, at(T - 30 * DAY_MS))).toBe(IMPORT_DAYS);
});

test('an unreadable start date falls back to the normal window', () => {
  expect(syncDays(NOW, 'nonsense')).toBe(IMPORT_DAYS);
});
