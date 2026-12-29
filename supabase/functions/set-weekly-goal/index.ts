// POST /functions/v1/set-weekly-goal: changes the player's weekly goal (`SetWeeklyGoalRequest`).
// The engine decides which weeks keep the old goal; this stores them and the new goal in one
// transaction. On a player's first call it also creates the profile, as every function does.
import type { SetWeeklyGoalRequest, SetWeeklyGoalResponse } from '@fitheon/contract';
import { localDateOf, planGoalChange, weekStartOf } from '@fitheon/engine';
import { userIdOf } from '../_shared/auth.ts';
import { pickNow } from '../_shared/clock.ts';
import type { Tx } from '../_shared/db.ts';
import { failure, handle, jsonBody, ok } from '../_shared/http.ts';
import { withPlayer } from '../_shared/player.ts';
import type { Player } from '../_shared/player.ts';
import { parseBody, setWeeklyGoalRequestSchema } from '../_shared/validate.ts';

async function setGoal(
  tx: Tx, userId: string, player: Player, request: SetWeeklyGoalRequest, now: string,
): Promise<SetWeeklyGoalResponse> {
  const weeks = await tx<{ week: string; goal: number }[]>`
    select week_start::text as week, goal from public.weekly_progress where user_id = ${userId}`;
  const [{ found } = { found: false }] = await tx<{ found: boolean }[]>`
    select exists (select 1 from public.workouts where user_id = ${userId}) as found`;

  const { weeklyGoal, fixWeeks } = planGoalChange({
    newGoal: request.goal,
    currentGoal: player.profile.weekly_goal,
    currentWeekStart: weekStartOf(localDateOf(now, request.timeZone)),
    weekGoals: Object.fromEntries(weeks.map(w => [w.week, w.goal])),
    hasWorkouts: found,
  });

  // A week that already has a row keeps it. A new row has no active days: a sync stores a row for
  // every week a workout falls in.
  for (const [week, goal] of Object.entries(fixWeeks)) {
    await tx`insert into public.weekly_progress (user_id, week_start, goal)
      values (${userId}, ${week}::date, ${goal})
      on conflict (user_id, week_start) do nothing`;
  }
  await tx`update public.profiles set weekly_goal = ${weeklyGoal} where id = ${userId}`;
  return { weeklyGoal };
}

Deno.serve(handle(async req => {
  const userId = await userIdOf(req);
  if (!userId) return failure(401, 'unauthenticated');

  const parsed = parseBody(setWeeklyGoalRequestSchema, await jsonBody(req));
  if (!parsed.ok) return failure(400, 'bad_request', parsed.message);

  const request = parsed.value;
  const now = pickNow(new Date(), request.devNow, Deno.env.get('FITHEON_DEV_CLOCK'));
  return ok(await withPlayer(userId, (tx, player) => setGoal(tx, userId, player, request, now)));
}));
