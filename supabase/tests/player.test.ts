import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { SyncSummary } from '@fitheon/contract';
import { initialState } from '@fitheon/game';
import { admin, closeAdmin, newPlayer, rawCall, stack } from './helpers';

// The plumbing every function shares (supabase/functions/_shared), exercised through
// sync-workouts with an empty list.

const EMPTY = { workouts: [], timeZone: 'Europe/Ljubljana' };
const JSON_HEADERS = { 'Content-Type': 'application/json' };

afterAll(closeAdmin);

async function countOf(table: string, userId: string): Promise<number> {
  const sql = admin();
  const owner = table === 'profiles' ? 'id' : 'user_id';
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from ${sql('public.' + table)} where ${sql(owner)} = ${userId}`;
  return row?.n ?? 0;
}

test('a call with only the publishable key is refused with 401 unauthenticated', async () => {
  // The platform lets this through (verify_jwt does not stop it), so the function must.
  const res = await rawCall(FUNCTIONS.sync, { body: JSON.stringify(EMPTY), headers: JSON_HEADERS });
  expect(res.status).toBe(401);
  expect(res.body).toEqual({ ok: false, error: 'unauthenticated' });
});

test('the legacy anon key as the token is refused with 401 unauthenticated', async ({ skip }) => {
  // A valid JWT, so the platform passes it on, but it carries no user.
  const { anonKey } = stack();
  if (!anonKey) skip();
  const res = await rawCall(FUNCTIONS.sync, {
    body: JSON.stringify(EMPTY),
    headers: { ...JSON_HEADERS, Authorization: `Bearer ${anonKey}` },
  });
  expect(res.status).toBe(401);
  expect(res.body).toEqual({ ok: false, error: 'unauthenticated' });
});

test('a call with the publishable key instead of a user token is refused with 401', async () => {
  const res = await rawCall(FUNCTIONS.sync, {
    body: JSON.stringify(EMPTY),
    headers: { ...JSON_HEADERS, Authorization: `Bearer ${stack().publishableKey}` },
  });
  expect(res.status).toBe(401);
});

test('a GET is refused with 405', async () => {
  const player = await newPlayer();
  const { data } = await player.client.auth.getSession();
  const res = await rawCall(FUNCTIONS.sync, {
    method: 'GET',
    headers: { Authorization: `Bearer ${data.session?.access_token}` },
  });
  expect(res.status).toBe(405);
  expect(res.body).toEqual({ ok: false, error: 'method_not_allowed' });
});

test('the first call creates the profile and the starter state', async () => {
  const player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, EMPTY);
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ ok: true, data: { coins: 0, xp: 0, duplicates: 0, workouts: [] } });

  const sql = admin();
  const start = initialState();
  const [profile] = await sql`select * from public.profiles where id = ${player.userId}`;
  expect(profile).toMatchObject({ coins: 0, xp: 0, level: 1, weekly_goal: 3, current_gym: start.currentGymId });

  const gyms = await sql`select gym_id, floor_style, wall_style from public.user_gyms where user_id = ${player.userId}`;
  const garage = start.gyms[start.currentGymId];
  expect([...gyms]).toEqual([{ gym_id: start.currentGymId, floor_style: garage?.floorStyleId, wall_style: garage?.wallStyleId }]);

  const machines = await sql`select gym_id, slot_id, machine_id, quality, installed
    from public.user_machines where user_id = ${player.userId}`;
  const [starter] = start.machines;
  expect([...machines]).toEqual([{
    gym_id: starter?.gymId, slot_id: starter?.slotId, machine_id: starter?.lineId, quality: starter?.quality, installed: true,
  }]);

  const ledger = await sql`select kind, coins_delta, xp_delta from public.ledger where user_id = ${player.userId}`;
  expect([...ledger]).toEqual([{ kind: 'starter', coins_delta: 0, xp_delta: 0 }]);
});

test('a second call does not create the starter state again', async () => {
  const player = await newPlayer();
  await player.call(FUNCTIONS.sync, EMPTY);
  await player.call(FUNCTIONS.sync, EMPTY);
  expect(await countOf('user_machines', player.userId)).toBe(1);
  expect(await countOf('ledger', player.userId)).toBe(1);
});

test('two first calls at the same moment create one profile', async () => {
  const player = await newPlayer();
  const results = await Promise.all([player.call(FUNCTIONS.sync, EMPTY), player.call(FUNCTIONS.sync, EMPTY)]);
  expect(results.map(r => r.status)).toEqual([200, 200]);
  expect(await countOf('profiles', player.userId)).toBe(1);
  expect(await countOf('user_gyms', player.userId)).toBe(1);
  expect(await countOf('user_machines', player.userId)).toBe(1);
  expect(await countOf('ledger', player.userId)).toBe(1);
});
