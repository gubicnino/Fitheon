// Request shapes. Only the shape is checked here: whether a workout counts is the engine's call,
// and bad workout data comes back from it as `invalid`, not as a refused request.
import { z } from 'zod';
import type { ZodType } from 'zod';
import { MAX_WORKOUTS_PER_SYNC } from '@fitheon/contract';
import type {
  DeleteAccountRequest, DevGrantRequest, InstallRequest, MoveGymRequest, ResolveLoginRequest, SetCurrentGymRequest,
  SetWeeklyGoalRequest, StyleRequest, SwapRequest, SyncRequest, UpgradeRequest,
} from '@fitheon/contract';
import { getGym } from '@fitheon/catalog';
import type { GymId } from '@fitheon/catalog';
import { isValidWeeklyGoal } from '@fitheon/engine';
import { jsonBody } from './http.ts';

/** Postgres text cannot hold NUL, so a string with one would fail the insert. */
const text = (max: number) => z.string().max(max).refine(s => !s.includes('\u0000'), 'contains NUL');

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const timeZone = text(64).refine(isTimeZone, 'unknown time zone');

const rawWorkout = z.object({
  hkUuid: text(200),
  activityType: text(100),
  startAt: text(64),
  endAt: text(64),
  durationS: z.number(),
  mets: z.number().nullable(),
  sourceBundle: text(200).nullable(),
  title: text(200).nullable(),
  userEntered: z.boolean(),
});

// Unknown keys (a `userId`, for example) are dropped: the user comes from the session only.
export const syncRequestSchema: ZodType<SyncRequest> = z.object({
  workouts: z.array(rawWorkout).max(MAX_WORKOUTS_PER_SYNC),
  timeZone,
  devNow: text(64).optional(),
});

export const setWeeklyGoalRequestSchema: ZodType<SetWeeklyGoalRequest> = z.object({
  goal: z.custom<number>(isValidWeeklyGoal, 'not a weekly goal'),
  timeZone,
  devNow: text(64).optional(),
});

// Only the gym must be known here, because `GymId` is a closed type; an unknown slot, line or
// style is the rules' call and comes back as `unknown_slot`, `unknown_line` or `unknown_style`.
const gymId = z.custom<GymId>(value => typeof value === 'string' && getGym(value) !== undefined, 'unknown gym');
const slotId = text(64);
const lineId = text(64);

// A purchase names a line, a bring-over names the source slot; a body with both or neither is refused.
export const installRequestSchema: ZodType<InstallRequest> = z
  .object({ gymId, slotId, lineId: lineId.optional(), fromSlotId: slotId.optional() })
  .refine(b => (b.lineId === undefined) !== (b.fromSlotId === undefined), 'give either lineId or fromSlotId')
  .transform((b): InstallRequest => b.fromSlotId !== undefined
    ? { gymId: b.gymId, slotId: b.slotId, fromSlotId: b.fromSlotId }
    : { gymId: b.gymId, slotId: b.slotId, lineId: b.lineId ?? '' });
export const upgradeRequestSchema: ZodType<UpgradeRequest> = z.object({ gymId, slotId });
export const swapRequestSchema: ZodType<SwapRequest> = z.object({ gymId, slotId, lineId });
// Nothing to choose, but still an object: a broken request must not delete an account.
export const emptyRequestSchema: ZodType<MoveGymRequest & DeleteAccountRequest & DevGrantRequest> = z.object({});
export const setCurrentGymRequestSchema: ZodType<SetCurrentGymRequest> = z.object({ gymId });
export const styleRequestSchema: ZodType<StyleRequest> = z.object({ gymId, styleId: text(64) });
// An access token is a JWT of well under 4 kB; whether it is valid is checked by `userIdFromToken`.
export const resolveLoginRequestSchema: ZodType<ResolveLoginRequest> = z.object({
  phoneToken: text(8192).min(1),
  keep: z.enum(['phone', 'account']),
});

/** Reads the body and checks its shape. `message` names the fields that are wrong, never their values. */
export async function parseRequest<T>(
  req: Request, schema: ZodType<T>,
): Promise<{ ok: true; value: T } | { ok: false; message: string }> {
  const body = await jsonBody(req);
  if (!body.ok) return body;
  const result = schema.safeParse(body.value);
  if (result.success) return { ok: true, value: result.data };
  const message = result.error.issues
    .slice(0, 5)
    .map(issue => `${issue.path.join('.') || 'body'}: ${issue.message}`)
    .join('; ');
  return { ok: false, message };
}
