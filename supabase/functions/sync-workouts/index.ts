// POST /functions/v1/sync-workouts: takes the phone's workouts, runs the engine over them and
// stores the result, all in one transaction with the player's profile locked. Sending the same
// workouts again is safe: they come back as duplicates and earn nothing.
import { processedFromRow, rowFromProcessed, weekInputsFromRows } from '@fitheon/contract';
import type { SyncRequest, SyncSummary, WeeklyProgressRow, WorkoutRow } from '@fitheon/contract';
import { levelForXp, parseInstant, processWorkouts } from '@fitheon/engine';
import type { ProcessResult, ProcessedWorkout } from '@fitheon/engine';
import { addRewards } from '@fitheon/game';
import { pickNow } from '../_shared/clock.ts';
import { isoDate, isoInstant } from '../_shared/db.ts';
import type { Tx } from '../_shared/db.ts';
import { userIdOf } from '../_shared/auth.ts';
import { failure, handle, ok } from '../_shared/http.ts';
import { addLedger, saveGame, withPlayer } from '../_shared/player.ts';
import type { LedgerEntry, Player } from '../_shared/player.ts';
import { parseRequest, syncRequestSchema } from '../_shared/validate.ts';

/** Stored workouts this far back are history for the engine (its age limit is 14 days, plus a week). */
const HISTORY_DAYS = 22;
/** Weeks this far back give the engine their goal and whether the bonus was paid. */
const WEEKS_DAYS = 28;
const MS_PER_DAY = 86_400_000;

/** The engine's errors for a bad `now` or time zone: the caller's mistake, not ours. */
class BadInput extends Error {}

type StoredWorkout = Omit<WorkoutRow, 'start_at' | 'end_at' | 'local_date' | 'week_start'> & {
  start_at: Date; end_at: Date; local_date: Date | null; week_start: Date | null;
};
type StoredWeek = Omit<WeeklyProgressRow, 'week_start'> & { week_start: Date };

function workoutRow(r: StoredWorkout): WorkoutRow {
  return {
    ...r,
    start_at: isoInstant(r.start_at), end_at: isoInstant(r.end_at),
    local_date: r.local_date === null ? null : isoDate(r.local_date),
    week_start: r.week_start === null ? null : isoDate(r.week_start),
  };
}

function daysBefore(now: string, days: number): string {
  return new Date(Date.parse(now) - days * MS_PER_DAY).toISOString();
}

/** What the engine needs from the database: recent history plus any incoming id already stored. */
async function loadInputs(tx: Tx, userId: string, ids: string[], now: string) {
  const stored = await tx<StoredWorkout[]>`select * from public.workouts
    where user_id = ${userId}
      and (start_at >= ${daysBefore(now, HISTORY_DAYS)}::timestamptz or hk_uuid = any(${ids}::text[]))`;
  const weeks = await tx<StoredWeek[]>`select * from public.weekly_progress
    where user_id = ${userId} and week_start >= ${daysBefore(now, WEEKS_DAYS).slice(0, 10)}::date`;
  return {
    history: stored.map(r => processedFromRow(workoutRow(r))),
    weeks: weeks.map(w => ({ ...w, week_start: isoDate(w.week_start) })),
  };
}

/**
 * The workout's row, or null when its times are not instants: those cannot go in a timestamptz
 * column, and it earns nothing anyway. The times are written out again from the parsed instant,
 * because Postgres refuses some texts that JavaScript reads (30 February, a zone of +23:30).
 */
function storableRow(w: ProcessedWorkout) {
  const start = parseInstant(w.startAt), end = parseInstant(w.endAt);
  if (w.hkUuid === '' || start === null || end === null) return null;
  return { ...rowFromProcessed(w), start_at: new Date(start).toISOString(), end_at: new Date(end).toISOString() };
}

/** Inserts the processed workouts in one statement and returns the ids actually inserted. */
async function storeWorkouts(tx: Tx, userId: string, workouts: ProcessedWorkout[]): Promise<Set<string>> {
  const rows = workouts.flatMap(w => {
    const row = storableRow(w);
    return row === null ? [] : [{ user_id: userId, ...row }];
  });
  if (rows.length === 0) return new Set();
  // At most MAX_WORKOUTS_PER_SYNC rows, far below the 65,534 parameters a statement can have.
  const inserted = await tx<{ hk_uuid: string }[]>`insert into public.workouts ${tx(rows)}
    on conflict (user_id, hk_uuid) do nothing returning hk_uuid`;
  return new Set(inserted.map(r => r.hk_uuid));
}

/** One row per week a workout fell in: its goal (set once), active days, and when the bonus was paid. */
async function storeWeeks(
  tx: Tx, userId: string, result: ProcessResult, goalOf: (week: string) => number, now: string,
): Promise<void> {
  const weeks = [...new Set(result.workouts.flatMap(w => (w.weekStart === null ? [] : [w.weekStart])))];
  if (weeks.length === 0) return;
  const bonusWeeks = new Set(result.weeklyBonuses.map(b => b.weekStart));
  const counted = await tx<{ week: string; days: number }[]>`
    select week_start::text as week, count(distinct local_date)::int as days from public.workouts
    where user_id = ${userId} and week_start = any(${weeks}::text[]::date[]) and status = 'counted'
    group by week_start`;
  const daysOf = new Map(counted.map(c => [c.week, c.days]));
  const rows = weeks.map(week => ({
    user_id: userId, week_start: week, goal: goalOf(week), active_days: daysOf.get(week) ?? 0,
    bonus_awarded_at: bonusWeeks.has(week) ? now : null,   // the instant the sync was judged at
  }));
  await tx`insert into public.weekly_progress ${tx(rows)}
    on conflict (user_id, week_start) do update
      set active_days = excluded.active_days,
          bonus_awarded_at = coalesce(weekly_progress.bonus_awarded_at, excluded.bonus_awarded_at)`;
}

async function sync(tx: Tx, userId: string, player: Player, request: SyncRequest, now: string): Promise<SyncSummary> {
  const ids = request.workouts.map(w => w.hkUuid);
  const { history, weeks } = await loadInputs(tx, userId, ids, now);
  const { weekGoals, bonusAwardedWeeks } = weekInputsFromRows(weeks);
  const defaultWeeklyGoal = player.profile.weekly_goal;

  let result: ProcessResult;
  try {
    result = processWorkouts({
      now, timeZone: request.timeZone, history, incoming: request.workouts,
      defaultWeeklyGoal, weekGoals, bonusAwardedWeeks,
    });
  } catch (error) {
    if (error instanceof Error && (error.message === 'invalid_time_zone' || error.message === 'invalid_date')) {
      throw new BadInput(error.message);
    }
    throw error;
  }

  const inserted = await storeWorkouts(tx, userId, result.workouts);
  const earned = result.workouts.filter(w => inserted.has(w.hkUuid) && (w.coins > 0 || w.xp > 0));
  await addLedger(tx, userId,
    ...earned.map((w): LedgerEntry => ({ kind: 'workout', coinsDelta: w.coins, xpDelta: w.xp, ref: w.hkUuid })),
    ...result.weeklyBonuses.map((b): LedgerEntry => ({ kind: 'weekly_bonus', coinsDelta: 0, xpDelta: b.xp, ref: b.weekStart })));
  await storeWeeks(tx, userId, result, week => weekGoals[week] ?? defaultWeeklyGoal, now);

  const game = addRewards(player.game, result.coins, result.xp);
  await saveGame(tx, userId, player.game, game);

  return {
    workouts: result.workouts,
    duplicates: result.duplicates.length,
    coins: result.coins,
    xp: result.xp,
    weeklyBonuses: result.weeklyBonuses,
    levelBefore: levelForXp(player.game.xp),
    levelAfter: levelForXp(game.xp),
  };
}

Deno.serve(handle(async req => {
  const userId = await userIdOf(req);
  if (!userId) return failure(401, 'unauthenticated');

  const parsed = await parseRequest(req, syncRequestSchema);
  if (!parsed.ok) return failure(400, 'bad_request', parsed.message);

  const request = parsed.value;
  const now = pickNow(new Date(), request.devNow, Deno.env.get('FITHEON_DEV_CLOCK'));
  try {
    return ok(await withPlayer(userId, (tx, player) => sync(tx, userId, player, request, now)));
  } catch (error) {
    if (error instanceof BadInput) return failure(400, 'bad_request', error.message);
    throw error;
  }
}));
