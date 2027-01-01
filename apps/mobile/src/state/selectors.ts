import { getGym, getLine, GYMS, QUALITIES } from '@fitheon/catalog';
import type { GymId, Quality } from '@fitheon/catalog';
import {
  DAILY_MINUTES_CAP,
  levelForXp,
  localDateOf,
  MIN_DURATION_S,
  planGoalChange,
  totalXpForLevel,
  weekStartOf,
  xpToNext,
} from '@fitheon/engine';
import type { ProcessedWorkout, WorkoutStatus } from '@fitheon/engine';
import { applyAction } from '@fitheon/game';

import type { AppState } from './appState';

export type HeaderView = {
  coins: number;
  level: number;
  /** XP earned inside the current level. */
  xpInto: number;
  /** XP the current level needs in total. */
  xpNeeded: number;
  /** Active days (days with a counted workout) in the current week. */
  goalDone: number;
  goal: number;
};

/** What the status header shows, as of `now` in `timeZone`. */
export function headerView(app: AppState, now: string, timeZone: string): HeaderView {
  const { coins, xp } = app.game;
  const level = levelForXp(xp);
  const week = weekStartOf(localDateOf(now, timeZone));

  const activeDays = new Set<string>();
  for (const w of app.workouts) {
    if (w.status === 'counted' && w.weekStart === week && w.localDate !== null) activeDays.add(w.localDate);
  }

  return {
    coins,
    level,
    xpInto: xp - totalXpForLevel(level),
    xpNeeded: xpToNext(level),
    goalDone: activeDays.size,
    goal: app.weekGoals[week] ?? app.defaultWeeklyGoal,
  };
}

export type GoalView = {
  /** The goal the current week counts against. */
  thisWeek: number;
  /** A changed goal that is waiting for the next Monday (`YYYY-MM-DD`); null when there is none. */
  next: { goal: number; monday: string } | null;
};

/** The weekly goal as of `now`, and the one that replaces it next Monday, if any. */
export function goalView(app: AppState, now: string, timeZone: string): GoalView {
  const week = weekStartOf(localDateOf(now, timeZone));
  const thisWeek = app.weekGoals[week] ?? app.defaultWeeklyGoal;
  if (app.defaultWeeklyGoal === thisWeek) return { thisWeek, next: null };
  const monday = new Date(Date.parse(`${week}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  return { thisWeek, next: { goal: app.defaultWeeklyGoal, monday } };
}

/** What `goalView` would show after changing the goal to `goal`, by the engine's own rule. */
export function goalPreview(app: AppState, goal: number, now: string, timeZone: string): GoalView {
  const { weeklyGoal, fixWeeks } = planGoalChange({
    newGoal: goal,
    currentGoal: app.defaultWeeklyGoal,
    currentWeekStart: weekStartOf(localDateOf(now, timeZone)),
    weekGoals: app.weekGoals,
    hasWorkouts: app.workouts.length > 0,
  });
  return goalView({ ...app, defaultWeeklyGoal: weeklyGoal, weekGoals: { ...app.weekGoals, ...fixWeeks } }, now, timeZone);
}

const dayCount = (days: number): string => `${days} ${days === 1 ? 'day' : 'days'}`;

/** The sentence under the goal, in Settings and in the picker. */
export function goalNote({ thisWeek, next }: GoalView): string {
  if (next === null) return `This week's goal is ${dayCount(thisWeek)}.`;
  const monday = new Date(`${next.monday}T12:00:00Z`)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${dayCount(next.goal)} from Monday ${monday}. This week stays at ${thisWeek}.`;
}

export type SlotRow = {
  slotId: string;
  /** 1-based, in catalog order: `garage.3` is slot 3. */
  slotNumber: number;
  /** The installed machine; null for an empty slot. Stored machines are not shown. */
  lineId: string | null;
  machineName: string | null;
  quality: Quality | null;
};

export type GymView = {
  gymId: GymId;
  name: string;
  qualityCapName: string;
  /** Slots with an installed machine. */
  filled: number;
  floorStyleId: string;
  wallStyleId: string;
  slots: SlotRow[];
};

/** The current gym, slots in catalog order. */
export function gymView(app: AppState): GymView {
  const gymId = app.game.currentGymId;
  const gym = getGym(gymId);
  if (!gym) throw new Error(`Unknown current gym ${gymId}`);

  const slots = gym.slots.map((slot, index): SlotRow => {
    const installed = app.game.machines.find(m => m.gymId === gymId && m.slotId === slot.id && m.installed);
    return {
      slotId: slot.id,
      slotNumber: index + 1,
      lineId: installed?.lineId ?? null,
      machineName: installed ? (getLine(installed.lineId)?.name ?? installed.lineId) : null,
      quality: installed?.quality ?? null,
    };
  });

  return {
    gymId,
    name: gym.name,
    qualityCapName: QUALITIES[gym.qualityCap].name,
    filled: slots.filter(s => s.lineId !== null).length,
    // The scene shows the default style for an id it does not know.
    floorStyleId: app.game.gyms[gymId]?.floorStyleId ?? '',
    wallStyleId: app.game.gyms[gymId]?.wallStyleId ?? '',
    slots,
  };
}

export type MoveBanner = {
  gymId: GymId;
  name: string;
  cost: number;
  canMove: boolean;
  /** Coins still needed; 0 when the player can move. */
  missingCoins: number;
  levelGate: number;
  slotCount: number;
  qualityCapName: string;
};

/**
 * The offer to move to the next gym, or null below its level gate and in the last gym. The rules
 * decide both which gym is next and whether the move is allowed: the first question is asked as
 * if coins were no obstacle.
 */
export function moveBanner(app: AppState): MoveBanner | null {
  const { game } = app;
  const unpriced = applyAction({ ...game, coins: Number.MAX_SAFE_INTEGER }, { type: 'move_gym' });
  if (!unpriced.ok) return null;
  const next = getGym(unpriced.state.currentGymId);
  if (!next) return null;
  return {
    gymId: next.id,
    name: next.name,
    cost: next.moveCost,
    canMove: applyAction(game, { type: 'move_gym' }).ok,
    missingCoins: Math.max(0, next.moveCost - game.coins),
    levelGate: next.levelGate,
    slotCount: next.slots.length,
    qualityCapName: QUALITIES[next.qualityCap].name,
  };
}

export type GymCard = {
  gymId: GymId;
  name: string;
  /** 'current' is the open gym, 'next' the one a move leads to. */
  state: 'current' | 'owned' | 'next' | 'locked';
  slotsFilled: number;
  slotsTotal: number;
  qualityCap: Quality;
  qualityCapName: string;
  levelGate: number;
  moveCost: number;
  /** Whether the next gym's requirements are met. True for owned gyms, false for locked ones. */
  levelMet: boolean;
  coinsMet: boolean;
};

const PLENTY = Number.MAX_SAFE_INTEGER;

/**
 * The chain of gyms in catalog order, with one 'next' unless all are owned. As in `moveBanner`
 * the rules decide: each requirement is met when the move is allowed with plenty of the other.
 */
export function gymsView(app: AppState): GymCard[] {
  const { game } = app;
  const moveWith = (coins: number, xp: number) => applyAction({ ...game, coins, xp }, { type: 'move_gym' });
  const unlimited = moveWith(PLENTY, PLENTY);
  const nextId = unlimited.ok ? unlimited.state.currentGymId : null;
  const levelMet = moveWith(PLENTY, game.xp).ok;
  const coinsMet = moveWith(game.coins, PLENTY).ok;

  return GYMS.map((gym): GymCard => {
    const owned = game.gyms[gym.id] !== undefined;
    const isNext = gym.id === nextId;
    return {
      gymId: gym.id,
      name: gym.name,
      state: gym.id === game.currentGymId ? 'current' : owned ? 'owned' : isNext ? 'next' : 'locked',
      slotsFilled: game.machines.filter(m => m.gymId === gym.id && m.installed).length,
      slotsTotal: gym.slots.length,
      qualityCap: gym.qualityCap,
      qualityCapName: QUALITIES[gym.qualityCap].name,
      levelGate: gym.levelGate,
      moveCost: gym.moveCost,
      levelMet: owned || (isNext && levelMet),
      coinsMet: owned || (isNext && coinsMet),
    };
  });
}

export type ActivityRow = {
  id: string;
  activityLabel: string;
  title: string | null;
  /** Duration in minutes, rounded to one decimal. */
  minutes: number;
  multiplier: number | null;
  coins: number;
  xp: number;
  status: WorkoutStatus;
  /** Why the workout earned nothing; null when it was counted. */
  reason: string | null;
  source: string;
};

/** One day of the activity list. `localDate` is null for the group of unreadable workouts. */
export type ActivityDay = { localDate: string | null; workouts: ActivityRow[] };

export const STATUS_REASON: Record<WorkoutStatus, string | null> = {
  counted: null,
  below_min: `Under ${MIN_DURATION_S / 60} min`,
  daily_cap: `Over ${DAILY_MINUTES_CAP} min for the day`,
  overlap: 'Overlaps a counted workout',
  user_entered: 'Entered by hand',
  invalid: 'Could not be read',
};

const SOURCE_NAMES: Record<string, string> = {
  'com.apple.health': 'Apple Watch',
  'com.strong.app': 'Strong',
  'com.fitheon.mock': 'Simulated',
};

/** 'TraditionalStrengthTraining' -> 'Traditional Strength Training'. */
export function activityLabel(activityType: string): string {
  return activityType.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
}

function sourceName(bundle: string | null): string {
  if (!bundle) return 'Unknown';
  return SOURCE_NAMES[bundle] ?? bundle;
}

function activityRow(w: ProcessedWorkout): ActivityRow {
  return {
    id: w.hkUuid,
    activityLabel: activityLabel(w.activityType),
    title: w.title,
    minutes: Math.round(w.durationS / 6) / 10,
    multiplier: w.multiplier,
    coins: w.coins,
    xp: w.xp,
    status: w.status,
    reason: STATUS_REASON[w.status],
    source: sourceName(w.sourceBundle),
  };
}

/** Start time in ms; unreadable start times sort first in their group. */
function startMs(w: ProcessedWorkout): number {
  const ms = Date.parse(w.startAt);
  return Number.isNaN(ms) ? -Infinity : ms;
}

/** Processed workouts by local day, newest day first; within a day by start time. Unreadable ones come last. */
export function activityDays(app: Pick<AppState, 'workouts'>): ActivityDay[] {
  const byDay = new Map<string | null, ProcessedWorkout[]>();
  for (const w of app.workouts) {
    const list = byDay.get(w.localDate);
    if (list) list.push(w);
    else byDay.set(w.localDate, [w]);
  }

  const dates = [...byDay.keys()].filter((d): d is string => d !== null).sort().reverse();
  const keys: (string | null)[] = byDay.has(null) ? [...dates, null] : dates;

  return keys.map(localDate => ({
    localDate,
    workouts: [...(byDay.get(localDate) ?? [])]
      .sort((a, b) => startMs(a) - startMs(b))
      .map(activityRow),
  }));
}
