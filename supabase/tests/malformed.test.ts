import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { SyncSummary } from '@fitheon/contract';
import { admin, closeAdmin, newPlayer, rawCall } from './helpers';
import type { Player } from './helpers';

// Every function against requests that are not what it asks for: refused with a clear error in the
// envelope, and nothing written. The inputs table in supabase/README.md lists the same limits.

const MAX_BODY_BYTES = 262_144;
const TIME_ZONE = 'Europe/Ljubljana';
const LONG = 'x'.repeat(10_000);

const WORKOUT = {
  hkUuid: 'malformed-1', activityType: 'Running', startAt: '2026-11-02T10:00:00Z', endAt: '2026-11-02T10:45:00Z',
  durationS: 2700, mets: 9, sourceBundle: null, title: null, userEntered: false,
};
const sync = (workout: object) => ({ timeZone: TIME_ZONE, workouts: [{ ...WORKOUT, ...workout }] });
const slot = { gymId: 'garage', slotId: 'garage.2' };
const goal = { goal: 4, timeZone: TIME_ZONE };

// Per function, bodies that are JSON objects with a wrong field.
const WRONG_FIELDS: Record<string, [name: string, body: object][]> = {
  [FUNCTIONS.sync]: [
    ['no fields', {}],
    ['workouts null', { workouts: null, timeZone: TIME_ZONE }],
    ['a workout that is null', { workouts: [null], timeZone: TIME_ZONE }],
    ['201 workouts', { workouts: Array.from({ length: 201 }, () => WORKOUT), timeZone: TIME_ZONE }],
    ['an unknown time zone', { workouts: [], timeZone: 'Moon/Base' }],
    ['a time zone that is a number', { workouts: [], timeZone: 1 }],
    ['devNow that is a number', { workouts: [], timeZone: TIME_ZONE, devNow: 5 }],
    ['durationS as text', sync({ durationS: '60' })],
    ['durationS null', sync({ durationS: null })],
    ['mets as text', sync({ mets: 'high' })],
    ['a title of 10,000 characters', sync({ title: LONG })],
    ['an id of 10,000 characters', sync({ hkUuid: LONG })],
    ['a NUL character', sync({ title: 'a\u0000b' })],
    ['userEntered as text', sync({ userEntered: 'no' })],
    ['startAt missing', sync({ startAt: undefined })],
  ],
  [FUNCTIONS.install]: [
    ['no fields', {}],
    ['gymId a number', { ...slot, gymId: 3, lineId: 'bench_press' }],
    ['an inherited name as the gym', { ...slot, gymId: 'constructor', lineId: 'bench_press' }],
    ['a slotId of 500 characters', { ...slot, slotId: 'x'.repeat(500), lineId: 'bench_press' }],
    ['lineId null', { ...slot, lineId: null }],
    ['fromSlotId an object', { ...slot, fromSlotId: {} }],
  ],
  [FUNCTIONS.upgrade]: [['no fields', {}], ['slotId an array', { ...slot, slotId: ['garage.1'] }]],
  [FUNCTIONS.swap]: [['no fields', {}], ['lineId a number', { ...slot, lineId: 1 }]],
  [FUNCTIONS.moveGym]: [],
  [FUNCTIONS.setCurrentGym]: [['no fields', {}], ['gymId null', { gymId: null }]],
  [FUNCTIONS.buyStyle]: [['no fields', {}], ['styleId too long', { gymId: 'garage', styleId: LONG }]],
  [FUNCTIONS.setStyle]: [['no fields', {}], ['styleId false', { gymId: 'garage', styleId: false }]],
  [FUNCTIONS.setWeeklyGoal]: [
    ['no fields', {}],
    ['a goal as text', { ...goal, goal: '3' }],
    ['a goal of 3.5', { ...goal, goal: 3.5 }],
    ['a goal of null', { ...goal, goal: null }],
    ['a goal of 8', { ...goal, goal: 8 }],
    ['no time zone', { goal: 4 }],
  ],
  [FUNCTIONS.deleteAccount]: [],
  [FUNCTIONS.resolveLogin]: [
    ['no fields', {}],
    ['keep something else', { phoneToken: 'x', keep: 'both' }],
    ['an empty token', { phoneToken: '', keep: 'phone' }],
    ['a token that is a number', { phoneToken: 7, keep: 'phone' }],
  ],
  [FUNCTIONS.devGrant]: [],
};

const TABLES = ['workouts', 'ledger', 'weekly_progress', 'user_gyms', 'user_machines', 'user_styles'] as const;

/** The player's profile and how many rows they have in every table. */
async function stateOf(userId: string) {
  const sql = admin();
  const [profile] = await sql`select * from public.profiles where id = ${userId}`;
  const counts = await Promise.all(TABLES.map(async table => {
    const [row] = await sql<{ n: number }[]>`select count(*)::int as n from ${sql('public.' + table)} where user_id = ${userId}`;
    return [table, row?.n] as const;
  }));
  return { profile, ...Object.fromEntries(counts) };
}

/** A refusal is the envelope and nothing else: no stack trace, no SQL. */
function expectBadRequest(reply: { status: number; body: unknown }): void {
  expect(reply).toEqual({ status: 400, body: { ok: false, error: 'bad_request', message: expect.any(String) } });
  expect(JSON.stringify(reply.body)).not.toMatch(/ at |select |insert |postgres/i);
}

let player: Player;
let before: Awaited<ReturnType<typeof stateOf>>;

beforeAll(async () => {
  player = await newPlayer();
  const res = await player.call<SyncSummary>(FUNCTIONS.sync, { workouts: [], timeZone: TIME_ZONE });
  if (!res.body.ok) throw new Error(`empty sync failed: ${res.body.error}`);
  before = await stateOf(player.userId);
});

afterAll(closeAdmin);

test('every function is covered here', () => {
  expect(Object.keys(WRONG_FIELDS).sort()).toEqual(Object.values(FUNCTIONS).sort());
});

describe.each(Object.keys(WRONG_FIELDS))('%s', fn => {
  const send = (body: string) =>
    rawCall(fn, { headers: { Authorization: `Bearer ${player.token}`, 'Content-Type': 'application/json' }, body });

  test('refuses malformed requests and writes nothing', async () => {
    const bodies: [string, string][] = [
      ['not JSON', '{"gymId":'],
      ['empty', ''],
      ['an array', '[]'],
      ['a string', '"garage"'],
      ['null', 'null'],
      ['too large', JSON.stringify({ padding: 'x'.repeat(MAX_BODY_BYTES) })],
      ...WRONG_FIELDS[fn]!.map(([name, body]): [string, string] => [name, JSON.stringify(body)]),
    ];
    for (const [name, body] of bodies) {
      const reply = await send(body);
      expect(reply.status, `${name}: ${JSON.stringify(reply.body).slice(0, 200)}`).toBe(400);
      expectBadRequest(reply);
    }
    expect(await stateOf(player.userId)).toEqual(before);
  });

  test('refuses a GET and a call without a session', async () => {
    const get = await rawCall(fn, { method: 'GET', headers: { Authorization: `Bearer ${player.token}` } });
    expect(get).toEqual({ status: 405, body: { ok: false, error: 'method_not_allowed' } });
    const anonymous = await rawCall(fn, { body: '{}' });
    expect(anonymous).toEqual({ status: 401, body: { ok: false, error: 'unauthenticated' } });
  });
});

// Well-typed values that make no sense are a bad workout, not a malformed request: the engine marks
// the workout invalid and the rest of the sync goes on.
test('nonsense in a workout makes that workout invalid and never fails the sync', async () => {
  const other = await newPlayer();
  const bad: [string, object][] = [
    ['a negative duration', { durationS: -5 }],
    ['a huge duration', { durationS: 1e300 }],
    ['huge METs', { mets: 1e300, durationS: -1 }],
    ['a start that is not a time', { startAt: 'yesterday' }],
    ['the year 0', { startAt: '0000-01-01T00:00:00Z', endAt: '0000-01-01T01:00:00Z' }],
    ['a year before 1 through its zone', { startAt: '0001-01-01T00:00:00+10:00', endAt: '0001-01-01T01:00:00+10:00' }],
    ['a year after 9999 through its zone', { startAt: '9999-12-31T22:00:00-10:00', endAt: '9999-12-31T23:00:00-10:00' }],
    ['the year 1', { startAt: '0001-06-01T00:00:00Z', endAt: '0001-06-01T01:00:00Z' }],
    ['an impossible zone', { startAt: '2026-11-02T10:00:00+23:30', endAt: '2026-11-02T10:45:00+23:30', durationS: -1 }],
    ['30 February', { startAt: '2026-02-30T10:00:00Z', endAt: '2026-02-30T10:45:00Z' }],
    ['an empty id', { hkUuid: '', durationS: -1 }],
    ['an id with quotes and braces', { hkUuid: '{"a",\\\\,NULL}', durationS: -1 }],
    ['half a surrogate pair', { title: '\ud800', durationS: -1 }],
  ];
  for (const [i, [name, fields]] of bad.entries()) {
    const workout = { ...WORKOUT, hkUuid: `nonsense-${i}`, ...fields };
    const reply = await other.call<SyncSummary>(FUNCTIONS.sync, { workouts: [workout], timeZone: TIME_ZONE });
    expect(reply.status, name).toBe(200);
    expect(reply.body, name).toMatchObject({ ok: true, data: { coins: 0, xp: 0, workouts: [{ status: 'invalid' }] } });
  }
});

test('a developer clock at the edge of time never fails the request', async () => {
  const other = await newPlayer();
  for (const devNow of ['0000-01-01T00:00:00Z', '0001-01-01T00:00:00Z', '9999-12-31T23:59:59Z', '9999-12-31T23:59:59-12:00', 'soon']) {
    const synced = await other.call(FUNCTIONS.sync, { workouts: [], timeZone: TIME_ZONE, devNow });
    expect(synced.status, `sync at ${devNow}`).toBe(200);
    const changed = await other.call(FUNCTIONS.setWeeklyGoal, { ...goal, devNow });
    expect(changed.status, `goal at ${devNow}`).toBe(200);
  }
});

test('names every object has are unknown slots, lines and styles', async () => {
  for (const name of ['constructor', '__proto__', 'toString', '']) {
    expect(await player.call(FUNCTIONS.install, { ...slot, lineId: name })).toEqual({ status: 200, body: { ok: false, error: 'unknown_line' } });
    expect(await player.call(FUNCTIONS.upgrade, { ...slot, slotId: name })).toEqual({ status: 200, body: { ok: false, error: 'unknown_slot' } });
    expect(await player.call(FUNCTIONS.setStyle, { gymId: 'garage', styleId: name })).toEqual({ status: 200, body: { ok: false, error: 'unknown_style' } });
  }
  expect(await stateOf(player.userId)).toEqual(before);
});
