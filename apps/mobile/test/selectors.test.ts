import type { RawWorkout } from '@fitheon/engine';
import { NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { expect, test } from 'vitest';

import { act, initialAppState, sync } from './localGame';
import type { AppState } from '../src/state/appState';
import { activityDays, activityLabel, goalNote, goalPreview, goalView, gymsView, gymView, headerView, moveBanner, STATUS_REASON } from '../src/state/selectors';

const afterNovember = (): AppState => sync(initialAppState(), NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ).app;

test('a new game shows level 1 with 0 of 20 XP and no active days', () => {
  expect(headerView(initialAppState(), NOVEMBER_NOW, NOVEMBER_TZ)).toEqual({
    coins: 0,
    level: 1,
    xpInto: 0,
    xpNeeded: 20,
    goalDone: 0,
    goal: 3,
  });
});

test('after the November week the header shows level 5 with 50 of 60 XP', () => {
  expect(headerView(afterNovember(), '2026-11-08T20:00:00Z', NOVEMBER_TZ)).toEqual({
    coins: 1438,
    level: 5,
    xpInto: 50,
    xpNeeded: 60,
    goalDone: 6,
    goal: 3,
  });
});

test('a new week starts the active-day count again', () => {
  expect(headerView(afterNovember(), '2026-11-09T08:00:00Z', NOVEMBER_TZ).goalDone).toBe(0);
});

const MONDAY = '2026-11-09T08:00:00Z';
const NEXT_MONDAY = '2026-11-16T08:00:00Z';

test('without a change nothing is waiting for Monday', () => {
  const view = goalView(afterNovember(), MONDAY, NOVEMBER_TZ);
  expect(view).toEqual({ thisWeek: 3, next: null });
  expect(goalNote(view)).toBe("This week's goal is 3 days.");
});

test('a changed goal waits for Monday, then becomes the goal of the week', () => {
  const app: AppState = { ...afterNovember(), defaultWeeklyGoal: 5, weekGoals: { '2026-11-09': 3 } };
  const view = goalView(app, MONDAY, NOVEMBER_TZ);
  expect(view).toEqual({ thisWeek: 3, next: { goal: 5, monday: '2026-11-16' } });
  expect(goalNote(view)).toBe('5 days from Monday 16 Nov. This week stays at 3.');
  expect(headerView(app, MONDAY, NOVEMBER_TZ).goal).toBe(3);
  expect(goalView(app, NEXT_MONDAY, NOVEMBER_TZ)).toEqual({ thisWeek: 5, next: null });
});

test('the picker previews a change, and going back to the old goal cancels it', () => {
  const app = afterNovember();
  expect(goalPreview(app, 1, MONDAY, NOVEMBER_TZ)).toEqual({ thisWeek: 3, next: { goal: 1, monday: '2026-11-16' } });
  const changed: AppState = { ...app, defaultWeeklyGoal: 5, weekGoals: { '2026-11-09': 3 } };
  expect(goalPreview(changed, 3, MONDAY, NOVEMBER_TZ)).toEqual({ thisWeek: 3, next: null });
});

test('without workouts a new goal counts at once', () => {
  const view = goalPreview(initialAppState(), 1, MONDAY, NOVEMBER_TZ);
  expect(view).toEqual({ thisWeek: 1, next: null });
  expect(goalNote(view)).toBe("This week's goal is 1 day.");
});

test('uncounted workouts do not make a day active', () => {
  const short: RawWorkout = {
    hkUuid: 'short-walk',
    activityType: 'Walking',
    startAt: '2026-11-09T07:00:00Z',
    endAt: '2026-11-09T07:05:00Z',
    durationS: 300,
    mets: null,
    sourceBundle: 'com.apple.health',
    title: null,
    userEntered: false,
  };
  const { app, summary } = sync(initialAppState(), [short], NOVEMBER_NOW, NOVEMBER_TZ);

  expect(summary.workouts[0]?.status).toBe('below_min');
  expect(headerView(app, NOVEMBER_NOW, NOVEMBER_TZ).goalDone).toBe(0);
});

test('the Garage lists five numbered slots with the starter in the first', () => {
  const view = gymView(initialAppState());

  expect(view).toMatchObject({ gymId: 'garage', name: 'Garage', qualityCapName: 'Basic', filled: 1 });
  expect(view.slots).toHaveLength(5);
  expect(view.slots[0]).toEqual({
    slotId: 'garage.1',
    slotNumber: 1,
    lineId: 'dumbbell_rack',
    machineName: 'Dumbbell rack',
    quality: 1,
  });
  expect(view.slots.map(s => [s.slotId, s.slotNumber])).toEqual([
    ['garage.1', 1], ['garage.2', 2], ['garage.3', 3], ['garage.4', 4], ['garage.5', 5],
  ]);
  for (const row of view.slots.slice(1)) {
    expect(row).toMatchObject({ lineId: null, machineName: null, quality: null });
  }
});

test("a stored machine is not shown as the slot's machine", () => {
  const { app, result } = act(afterNovember(), {
    type: 'install',
    gymId: 'garage',
    slotId: 'garage.1',
    lineId: 'adjustable_bench',
  });
  expect(result.ok).toBe(true);

  const view = gymView(app);
  expect(view.slots[0]).toMatchObject({ lineId: 'adjustable_bench', machineName: 'Adjustable bench', quality: 1 });
  expect(view.filled).toBe(1);
});

/** A new game with the coins and XP set; level 6, the first gate, is 200 XP. */
const gameWith = (coins: number, xp: number): AppState => {
  const app = initialAppState();
  return { ...app, game: { ...app.game, coins, xp } };
};

/** Moves on as many times as given, with plenty of coins and XP for every gate. */
function afterMoves(count: number): AppState {
  let app = gameWith(100_000, 100_000);
  for (let i = 0; i < count; i++) {
    const moved = act(app, { type: 'move_gym' });
    expect(moved.result.ok).toBe(true);
    app = moved.app;
  }
  return app;
}

test('no banner before the level gate', () => {
  expect(moveBanner(afterNovember())).toBeNull();
});

test('at the gate without the coins the banner says how many are missing', () => {
  expect(moveBanner(gameWith(420, 200))).toMatchObject({ gymId: 'neighbourhood', canMove: false, missingCoins: 80 });
});

test('at the gate with the coins the banner offers the move', () => {
  expect(moveBanner(gameWith(600, 200))).toEqual({
    gymId: 'neighbourhood',
    name: 'Neighbourhood gym',
    cost: 500,
    canMove: true,
    missingCoins: 0,
    levelGate: 6,
    slotCount: 9,
    qualityCapName: 'Standard',
  });
  expect(moveBanner(gameWith(500, 200))).toMatchObject({ canMove: true, missingCoins: 0 });
});

test('the banner offers the gym after the newest one, also while an older gym is open', () => {
  const app = afterMoves(1);
  expect(moveBanner(app)?.gymId).toBe('commercial');
  const back = act(app, { type: 'set_current_gym', gymId: 'garage' });
  expect(moveBanner(back.app)?.gymId).toBe('commercial');
});

test('no banner in the last gym', () => {
  expect(moveBanner(afterMoves(3))).toBeNull();
});

test('after a move the view shows the new gym with nine empty slots', () => {
  const view = gymView(afterMoves(1));
  expect(view).toMatchObject({ gymId: 'neighbourhood', name: 'Neighbourhood gym', qualityCapName: 'Standard', filled: 0 });
  expect(view.slots.map(s => s.slotNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('a new player sees the Garage as current, the Neighbourhood gym as next, the rest locked', () => {
  const cards = gymsView(initialAppState());

  expect(cards.map(c => [c.gymId, c.state])).toEqual([
    ['garage', 'current'],
    ['neighbourhood', 'next'],
    ['commercial', 'locked'],
    ['elite', 'locked'],
  ]);
  expect(cards[0]).toMatchObject({ name: 'Garage', slotsFilled: 1, slotsTotal: 5, qualityCapName: 'Basic' });
  expect(cards[1]).toEqual({
    gymId: 'neighbourhood',
    name: 'Neighbourhood gym',
    state: 'next',
    slotsFilled: 0,
    slotsTotal: 9,
    qualityCap: 2,
    qualityCapName: 'Standard',
    levelGate: 6,
    moveCost: 500,
    levelMet: false,
    coinsMet: false,
  });
});

test('after moving, the Garage is owned and still shows its filled slots', () => {
  const app = afterMoves(1);
  const [garage, neighbourhood, commercial] = gymsView(app);
  expect(garage).toMatchObject({ state: 'owned', slotsFilled: 1, slotsTotal: 5 });
  expect(neighbourhood).toMatchObject({ state: 'current', slotsFilled: 0, slotsTotal: 9 });
  expect(commercial?.state).toBe('next');

  const back = act(app, { type: 'set_current_gym', gymId: 'garage' });
  expect(gymsView(back.app).map(c => c.state)).toEqual(['current', 'owned', 'next', 'locked']);
});

test('a stored machine does not count as a filled slot', () => {
  const { app } = act(afterNovember(), { type: 'install', gymId: 'garage', slotId: 'garage.1', lineId: 'adjustable_bench' });
  expect(app.game.machines).toHaveLength(2);
  expect(gymsView(app)[0]?.slotsFilled).toBe(1);
});

test('the next gym shows which requirement is met', () => {
  const next = (coins: number, xp: number) => gymsView(gameWith(coins, xp)).find(c => c.state === 'next');
  expect(next(100, 200)).toMatchObject({ levelMet: true, coinsMet: false });
  expect(next(500, 199)).toMatchObject({ levelMet: false, coinsMet: true });
  expect(next(500, 200)).toMatchObject({ levelMet: true, coinsMet: true });
});

test('with every gym owned there is no next gym', () => {
  expect(gymsView(afterMoves(3)).map(c => c.state)).toEqual(['owned', 'owned', 'owned', 'current']);
});

test('no workouts gives no days', () => {
  expect(activityDays(initialAppState())).toEqual([]);
});

test('the November week is grouped into seven days, newest first', () => {
  const days = activityDays(afterNovember());

  expect(days).toHaveLength(7);
  expect(days[0]?.localDate).toBe('2026-11-08');
  expect(days[0]?.workouts).toHaveLength(2);
  expect(days[0]?.workouts.map(w => w.id)).toEqual(['nov-11', 'nov-12']);
  expect(days[6]?.localDate).toBe('2026-11-01');
  expect(days[6]?.workouts).toHaveLength(1);
});

test('an uncounted workout carries its reason', () => {
  const day = activityDays(afterNovember()).find(d => d.localDate === '2026-11-02');
  const cycle = day?.workouts.find(w => w.activityLabel === 'Cycling');

  expect(cycle).toMatchObject({ minutes: 7.6, status: 'below_min', reason: 'Under 10 min', coins: 0, multiplier: null });
});

test('a counted workout shows its multiplier and rewards', () => {
  const day = activityDays(afterNovember()).find(d => d.localDate === '2026-11-01');

  expect(day?.workouts[0]).toEqual({
    id: 'nov-01',
    activityLabel: 'Traditional Strength Training',
    title: 'Chest Triceps Rame',
    minutes: 74.6,
    multiplier: 1.25,
    coins: 187,
    xp: 20,
    status: 'counted',
    reason: null,
    source: 'Strong',
  });
});

test('every status has a reason or is counted', () => {
  expect(STATUS_REASON).toEqual({
    counted: null,
    below_min: 'Under 10 min',
    daily_cap: 'Over 120 min for the day',
    overlap: 'Overlaps a counted workout',
    user_entered: 'Entered by hand',
    invalid: 'Could not be read',
  });
});

test('an invalid workout is listed last, not dropped', () => {
  const broken: RawWorkout = {
    hkUuid: 'broken',
    activityType: 'Running',
    startAt: 'not a date',
    endAt: 'not a date',
    durationS: 1800,
    mets: null,
    sourceBundle: null,
    title: null,
    userEntered: false,
  };
  const { app } = sync(afterNovember(), [broken], NOVEMBER_NOW, NOVEMBER_TZ);
  const days = activityDays(app);

  expect(days).toHaveLength(8);
  expect(days[7]).toEqual({
    localDate: null,
    workouts: [expect.objectContaining({ id: 'broken', status: 'invalid', reason: 'Could not be read', source: 'Unknown' })],
  });
});

test('activity types are split into words', () => {
  expect(activityLabel('TraditionalStrengthTraining')).toBe('Traditional Strength Training');
  expect(activityLabel('Walking')).toBe('Walking');
});
