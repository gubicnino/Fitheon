import { randomUUID } from 'node:crypto';
import { afterAll, expect, test } from 'vitest';
import { FUNCTIONS } from '@fitheon/contract';
import type { Envelope, ResolveLoginRequest, ResolveLoginResponse, SyncSummary } from '@fitheon/contract';
import { NOVEMBER_2026, NOVEMBER_NOW, NOVEMBER_TZ } from '@fitheon/engine/fixtures/november2026';
import { admin, closeAdmin, codeFor, loginWithEmail, newPlayer, playerWithEmail, rawCall, stack } from './helpers';
import type { Player } from './helpers';

// resolve-login against the local stack. The `Authorization` header carries the account's token,
// `phoneToken` the anonymous phone player's. `keep` says whose gym survives.

afterAll(closeAdmin);

const TABLES = ['profiles', 'workouts', 'ledger', 'weekly_progress', 'user_gyms', 'user_machines', 'user_styles'] as const;
type Table = typeof TABLES[number];
type Game = Record<Table, Record<string, unknown>[]>;

const ORDER: Record<Table, string> = {
  profiles: 'id', workouts: 'id', ledger: 'id', weekly_progress: 'week_start', user_gyms: 'gym_id',
  user_machines: 'id', user_styles: 'gym_id, style_id',
};

/** Every row of a player, without the column that names the player, so two players' games compare. */
async function gameOf(userId: string): Promise<Game> {
  const game = {} as Game;
  for (const table of TABLES) {
    const column = table === 'profiles' ? 'id' : 'user_id';
    const rows = await admin()<Record<string, unknown>[]>`
      select * from ${admin()('public.' + table)} where ${admin()(column)} = ${userId}
      order by ${admin().unsafe(ORDER[table])}`;
    game[table] = rows.map(row => {
      const { [column]: _owner, ...rest } = row;
      return rest;
    });
  }
  return game;
}

const EMPTY: Game = Object.fromEntries(TABLES.map(t => [t, []])) as unknown as Game;

async function authUser(userId: string): Promise<{ is_anonymous: boolean } | undefined> {
  const [row] = await admin()<{ is_anonymous: boolean }[]>`select is_anonymous from auth.users where id = ${userId}`;
  return row;
}

/** Gives a player a row in every table: the November week synced, a machine bought, a style owned. */
async function play(player: Player, coins: number): Promise<void> {
  const synced = await player.call<SyncSummary>(FUNCTIONS.sync, {
    workouts: NOVEMBER_2026, timeZone: NOVEMBER_TZ, devNow: NOVEMBER_NOW,
  });
  if (!synced.body.ok) throw new Error(`sync failed: ${synced.body.error}`);
  const bought = await player.call(FUNCTIONS.install, { gymId: 'garage', slotId: 'garage.2', lineId: 'dumbbell_rack' });
  if (!bought.body.ok) throw new Error(`install failed: ${bought.body.error}`);
  await admin()`insert into public.user_styles (user_id, gym_id, style_id)
    values (${player.userId}, 'garage', 'garage.floor.rubber_mat')`;
  await admin()`update public.profiles set coins = ${coins} where id = ${player.userId}`;
}

type Scene = { email: string; account: Player; phone: Player; login: Player };

/**
 * A saved account (played unless `accountPlays` is false), and an anonymous player on another
 * phone (played unless `phonePlays` is false) who then logs in to that account on a second client.
 */
async function scene(options: { accountPlays?: boolean; phonePlays?: boolean } = {}): Promise<Scene> {
  const email = `p-${randomUUID()}@example.com`;
  const account = await playerWithEmail(email);
  if (options.accountPlays !== false) await play(account, 1150);
  const phone = await newPlayer();
  if (options.phonePlays !== false) await play(phone, 240);
  const login = await loginWithEmail(email);
  return { email, account, phone, login };
}

type Reply = { status: number; body: Envelope<ResolveLoginResponse> };

async function resolve(accountToken: string | null, body: unknown): Promise<Reply> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (accountToken !== null) headers.Authorization = `Bearer ${accountToken}`;
  const res = await rawCall(FUNCTIONS.resolveLogin, { headers, body: JSON.stringify(body) });
  return res as Reply;
}

const choose = (s: Scene, keep: ResolveLoginRequest['keep']) =>
  resolve(s.login.token, { phoneToken: s.phone.token, keep } satisfies ResolveLoginRequest);

const BAD_REQUEST = { status: 400, body: expect.objectContaining({ ok: false, error: 'bad_request' }) };
const UNAUTHENTICATED = { status: 401, body: { ok: false, error: 'unauthenticated' } };

test('keeping the phone gym moves every table to the account', async () => {
  const s = await scene();
  const phoneGame = await gameOf(s.phone.userId);
  for (const table of TABLES) expect(phoneGame[table].length, table).toBeGreaterThan(0);
  expect(await gameOf(s.account.userId)).not.toEqual(phoneGame);

  expect(await choose(s, 'phone')).toEqual({ status: 200, body: { ok: true, data: { changed: true } } });

  expect(await gameOf(s.account.userId)).toEqual(phoneGame);
  expect(await gameOf(s.phone.userId)).toEqual(EMPTY);
  expect(await authUser(s.phone.userId)).toBeUndefined();
  expect(await authUser(s.account.userId)).toEqual({ is_anonymous: false });
});

test('keeping the account gym removes only the phone player', async () => {
  const s = await scene();
  const accountGame = await gameOf(s.account.userId);

  expect(await choose(s, 'account')).toEqual({ status: 200, body: { ok: true, data: { changed: true } } });

  expect(await gameOf(s.account.userId)).toEqual(accountGame);
  expect(await gameOf(s.phone.userId)).toEqual(EMPTY);
  expect(await authUser(s.phone.userId)).toBeUndefined();
});

test('brought_from survives the move', async () => {
  const s = await scene({ accountPlays: false });
  // A copy in the Neighbourhood gym that was brought over from garage.2.
  await admin()`insert into public.user_gyms (user_id, gym_id, floor_style, wall_style)
    values (${s.phone.userId}, 'neighbourhood', 'neighbourhood.floor.rubber', 'neighbourhood.wall.white')`;
  const [source] = await admin()<{ id: string }[]>`select id from public.user_machines
    where user_id = ${s.phone.userId} and slot_id = 'garage.2'`;
  await admin()`insert into public.user_machines (user_id, gym_id, slot_id, machine_id, quality, installed, brought_from)
    values (${s.phone.userId}, 'neighbourhood', 'neighbourhood.1', 'dumbbell_rack', 1, true, ${source!.id})`;

  expect((await choose(s, 'phone')).body).toEqual({ ok: true, data: { changed: true } });

  const [copy] = await admin()<{ brought_from: string | null; source_owner: string }[]>`
    select copy.brought_from, source.user_id as source_owner
    from public.user_machines copy join public.user_machines source on source.id = copy.brought_from
    where copy.user_id = ${s.account.userId} and copy.slot_id = 'neighbourhood.1'`;
  expect(copy).toEqual({ brought_from: source!.id, source_owner: s.account.userId });
});

test('a phone player without a profile never replaces the account gym', async () => {
  const s = await scene({ phonePlays: false });
  const accountGame = await gameOf(s.account.userId);

  expect((await choose(s, 'phone')).body).toEqual({ ok: true, data: { changed: true } });

  expect(await gameOf(s.account.userId)).toEqual(accountGame);
  expect(await authUser(s.phone.userId)).toBeUndefined();
});

test('an account without a game takes the phone gym', async () => {
  const s = await scene({ accountPlays: false });
  const phoneGame = await gameOf(s.phone.userId);
  expect(await gameOf(s.account.userId)).toEqual(EMPTY);

  expect((await choose(s, 'phone')).body).toEqual({ ok: true, data: { changed: true } });

  expect(await gameOf(s.account.userId)).toEqual(phoneGame);
});

test('a repeated call changes nothing', async () => {
  const s = await scene();
  expect((await choose(s, 'phone')).body).toEqual({ ok: true, data: { changed: true } });
  const kept = await gameOf(s.account.userId);

  expect(await choose(s, 'phone')).toEqual({ status: 200, body: { ok: true, data: { changed: false } } });
  expect(await choose(s, 'account')).toEqual({ status: 200, body: { ok: true, data: { changed: false } } });

  expect(await gameOf(s.account.userId)).toEqual(kept);
});

test('a phone player who now has an email is refused, even with an old token', async () => {
  const s = await scene();
  const otherEmail = `p-${randomUUID()}@example.com`;
  await s.phone.client.auth.updateUser({ email: otherEmail });
  const { error } = await s.phone.client.auth.verifyOtp({ email: otherEmail, token: await codeFor(otherEmail), type: 'email_change' });
  expect(error).toBeNull();
  const [accountGame, phoneGame] = [await gameOf(s.account.userId), await gameOf(s.phone.userId)];

  // s.phone.token was issued while the player was still anonymous.
  expect(await choose(s, 'phone')).toEqual(BAD_REQUEST);
  expect(await choose(s, 'account')).toEqual(BAD_REQUEST);

  expect(await gameOf(s.account.userId)).toEqual(accountGame);
  expect(await gameOf(s.phone.userId)).toEqual(phoneGame);
  expect(await authUser(s.phone.userId)).toEqual({ is_anonymous: false });
});

test('two accounts, two anonymous players, or the same player twice are refused', async () => {
  const s = await scene();
  const other = await playerWithEmail(`p-${randomUUID()}@example.com`);
  const anonymous = await newPlayer();
  const before = await gameOf(s.account.userId);

  expect(await resolve(s.login.token, { phoneToken: other.token, keep: 'phone' })).toEqual(BAD_REQUEST);
  expect(await resolve(anonymous.token, { phoneToken: s.phone.token, keep: 'phone' })).toEqual(BAD_REQUEST);
  expect(await resolve(s.login.token, { phoneToken: s.login.token, keep: 'account' })).toEqual(BAD_REQUEST);
  expect(await resolve(s.phone.token, { phoneToken: s.phone.token, keep: 'phone' })).toEqual(BAD_REQUEST);

  expect(await gameOf(s.account.userId)).toEqual(before);
  expect(await authUser(s.phone.userId)).toEqual({ is_anonymous: true });
  expect(await authUser(other.userId)).toEqual({ is_anonymous: false });
  expect(await authUser(anonymous.userId)).toEqual({ is_anonymous: true });
});

test('a bad body is refused', async () => {
  const s = await scene({ accountPlays: false, phonePlays: false });

  expect(await resolve(s.login.token, { phoneToken: s.phone.token, keep: 'both' })).toEqual(BAD_REQUEST);
  expect(await resolve(s.login.token, { keep: 'phone' })).toEqual(BAD_REQUEST);

  expect(await authUser(s.phone.userId)).toEqual({ is_anonymous: true });
});

test('a missing, invalid or publishable-key token is refused', async () => {
  const s = await scene({ accountPlays: false });
  const { publishableKey, anonKey } = stack();
  const phoneGame = await gameOf(s.phone.userId);
  const bad = ['not-a-token', publishableKey, s.phone.token.slice(0, -4) + 'AAAA', ...(anonKey ? [anonKey] : [])];

  expect(await resolve(null, { phoneToken: s.phone.token, keep: 'phone' })).toEqual(UNAUTHENTICATED);
  for (const token of bad) {
    // A malformed token in the header is refused by the platform's gateway with its own body.
    expect((await resolve(token, { phoneToken: s.phone.token, keep: 'phone' })).status, `account ${token}`).toBe(401);
    expect(await resolve(s.login.token, { phoneToken: token, keep: 'phone' }), `phone ${token}`).toEqual(UNAUTHENTICATED);
  }

  expect(await gameOf(s.phone.userId)).toEqual(phoneGame);
  expect(await authUser(s.phone.userId)).toEqual({ is_anonymous: true });
});

test('a third player is untouched', async () => {
  const third = await newPlayer();
  await play(third, 77);
  const before = await gameOf(third.userId);
  const s = await scene();

  expect((await choose(s, 'phone')).body).toEqual({ ok: true, data: { changed: true } });

  expect(await gameOf(third.userId)).toEqual(before);
  expect(await authUser(third.userId)).toEqual({ is_anonymous: true });
});

test('a failure in the middle changes nothing', async () => {
  const s = await scene();
  const [accountGame, phoneGame] = [await gameOf(s.account.userId), await gameOf(s.phone.userId)];
  const fn = `fail_resolve_login_${randomUUID().replaceAll('-', '')}`;
  await admin().unsafe(`create function public.${fn}() returns trigger language plpgsql as
    $$ begin if new.user_id = '${s.account.userId}' then raise exception 'test failure'; end if; return new; end $$`);
  await admin().unsafe(`create trigger ${fn} before update on public.user_styles for each row execute function public.${fn}()`);
  try {
    const res = await choose(s, 'phone');
    expect(res).toEqual({ status: 500, body: { ok: false, error: 'internal' } });
  } finally {
    await admin().unsafe(`drop trigger ${fn} on public.user_styles`);
    await admin().unsafe(`drop function public.${fn}()`);
  }

  expect(await gameOf(s.account.userId)).toEqual(accountGame);
  expect(await gameOf(s.phone.userId)).toEqual(phoneGame);
  expect(await authUser(s.phone.userId)).toEqual({ is_anonymous: true });
});

test('the account can sync and buy after the move', async () => {
  const s = await scene();
  expect((await choose(s, 'phone')).body).toEqual({ ok: true, data: { changed: true } });

  const synced = await s.login.call<SyncSummary>(FUNCTIONS.sync, { workouts: [], timeZone: NOVEMBER_TZ });
  expect(synced.status).toBe(200);
  expect(synced.body.ok).toBe(true);
  const bought = await s.login.call(FUNCTIONS.install, { gymId: 'garage', slotId: 'garage.3', lineId: 'adjustable_bench' });
  expect(bought.body).toEqual({ ok: true, data: { coinsDelta: expect.any(Number) } });
});

test('the old phone session cannot call anything afterwards', async () => {
  const s = await scene();
  expect((await choose(s, 'phone')).body).toEqual({ ok: true, data: { changed: true } });

  const sync = await s.phone.call(FUNCTIONS.sync, { workouts: [], timeZone: NOVEMBER_TZ });

  expect(sync).toEqual(UNAUTHENTICATED);
  expect(await gameOf(s.phone.userId)).toEqual(EMPTY);
});
