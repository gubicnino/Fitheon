import { FUNCTIONS } from '@fitheon/contract';
import type { SyncSummary } from '@fitheon/contract';
import type { Action } from '@fitheon/game';
import { expect, test } from 'vitest';

import {
  CLIENT_ERRORS,
  callAction,
  callDeleteAccount,
  callDevGrant,
  callResolveLogin,
  callFirstImport,
  callSetWeeklyGoal,
  callSync,
  errorMessage,
  isActionError,
  requestFor,
} from '../src/server/api';
import type { Invoker } from '../src/server/api';

type Call = { fn: string; body: unknown };

/** An invoker that answers every call with `answer` and records what it was asked. */
function fakeInvoker(answer: Awaited<ReturnType<Invoker>>): Invoker & { calls: Call[] } {
  const calls: Call[] = [];
  const invoke = async (fn: string, body: Record<string, unknown>) => {
    calls.push({ fn, body });
    return answer;
  };
  return Object.assign(invoke, { calls });
}

const install: Action = { type: 'install', gymId: 'garage', slotId: 'g1', lineId: 'bike' };

test('an install becomes a call to install-machine with the slot and line', () => {
  expect(requestFor(install)).toEqual({
    fn: FUNCTIONS.install,
    body: { gymId: 'garage', slotId: 'g1', lineId: 'bike' },
  });
});

test('an upgrade and a swap go to their own functions', () => {
  expect(requestFor({ type: 'upgrade', gymId: 'garage', slotId: 'g1' })).toEqual({
    fn: FUNCTIONS.upgrade,
    body: { gymId: 'garage', slotId: 'g1' },
  });
  expect(requestFor({ type: 'swap', gymId: 'garage', slotId: 'g1', lineId: 'bike' })).toEqual({
    fn: FUNCTIONS.swap,
    body: { gymId: 'garage', slotId: 'g1', lineId: 'bike' },
  });
});

test('a move becomes a call to move-gym', () => {
  expect(requestFor({ type: 'move_gym' })).toEqual({ fn: FUNCTIONS.moveGym, body: {} });
});

test('opening a gym becomes a call to set-current-gym', () => {
  expect(requestFor({ type: 'set_current_gym', gymId: 'garage' })).toEqual({
    fn: FUNCTIONS.setCurrentGym,
    body: { gymId: 'garage' },
  });
});

test('a bring-over becomes a call to install-machine with the source slot', () => {
  expect(requestFor({ type: 'bring_over', gymId: 'neighbourhood', slotId: 'n1', fromSlotId: 'g2' })).toEqual({
    fn: FUNCTIONS.install,
    body: { gymId: 'neighbourhood', slotId: 'n1', fromSlotId: 'g2' },
  });
});

test('actions without a function yet give null', () => {
  const unsupported: Action[] = [
    { type: 'buy_style', gymId: 'garage', styleId: 's' },
    { type: 'set_style', gymId: 'garage', styleId: 's' },
  ];
  for (const action of unsupported) expect(requestFor(action)).toBeNull();
});

test('an unsupported action is not sent at all', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: true, data: { coinsDelta: 0 } } });
  expect(await callAction(invoke, { type: 'set_style', gymId: 'garage', styleId: 's' })).toEqual({ ok: false, error: 'bad_request' });
  expect(invoke.calls).toEqual([]);
});

test('a success comes back with its data', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: true, data: { coinsDelta: -100 } } });
  expect(await callAction(invoke, install)).toEqual({ ok: true, data: { coinsDelta: -100 } });
  expect(invoke.calls).toEqual([{ fn: FUNCTIONS.install, body: { gymId: 'garage', slotId: 'g1', lineId: 'bike' } }]);
});

test('a refusal from the server comes back as its typed error', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: false, error: 'insufficient_coins' } });
  expect(await callAction(invoke, install)).toEqual({ ok: false, error: 'insufficient_coins' });
});

test('a network failure comes back as network', async () => {
  expect(await callAction(fakeInvoker('network'), install)).toEqual({ ok: false, error: 'network' });
});

test('a response that is not the envelope comes back as internal', async () => {
  for (const json of ['<html>', {}, null, { ok: true }, { ok: true, data: { coinsDelta: 'x' } }]) {
    expect(await callAction(fakeInvoker({ status: 200, json }), install)).toEqual({ ok: false, error: 'internal' });
  }
});

test('an error the app does not know comes back as internal', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: false, error: 'something_new' } });
  expect(await callAction(invoke, install)).toEqual({ ok: false, error: 'internal' });
});

test('a server cannot claim the request never left the phone', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: false, error: 'network' } });
  expect(await callAction(invoke, install)).toEqual({ ok: false, error: 'internal' });
});

test('a 401 comes back as unauthenticated', async () => {
  // The gateway's own 401 is not the envelope; the status decides.
  const invoke = fakeInvoker({ status: 401, json: { code: 401, message: 'Invalid JWT' } });
  expect(await callAction(invoke, install)).toEqual({ ok: false, error: 'unauthenticated' });
});

test('a 400 and a 500 keep the error the envelope names, or fall back on the status', async () => {
  expect(await callAction(fakeInvoker({ status: 400, json: { ok: false, error: 'bad_request', message: 'x' } }), install))
    .toEqual({ ok: false, error: 'bad_request' });
  expect(await callAction(fakeInvoker({ status: 400, json: 'Bad Request' }), install))
    .toEqual({ ok: false, error: 'bad_request' });
  expect(await callAction(fakeInvoker({ status: 502, json: '<html>' }), install))
    .toEqual({ ok: false, error: 'internal' });
});

const summary: SyncSummary = {
  workouts: [], duplicates: 0, coins: 0, xp: 0, weeklyBonuses: [], levelBefore: 1, levelAfter: 1,
};

test('a sync sends the request to sync-workouts and returns the summary', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: true, data: summary } });
  const request = { workouts: [], timeZone: 'Europe/Ljubljana', devNow: '2026-12-12T10:00:00.000Z' };
  expect(await callSync(invoke, request)).toEqual({ ok: true, data: summary });
  expect(invoke.calls).toEqual([{ fn: FUNCTIONS.sync, body: request }]);
});

test('a sync answer without a summary comes back as internal', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: true, data: { coins: 5 } } });
  expect(await callSync(invoke, { workouts: [], timeZone: 'UTC' })).toEqual({ ok: false, error: 'internal' });
});

test('a goal goes to set-weekly-goal and only its answer confirms it', async () => {
  const request = { goal: 5, timeZone: 'UTC' };
  const invoke = fakeInvoker({ status: 200, json: { ok: true, data: { weeklyGoal: 5 } } });
  expect(await callSetWeeklyGoal(invoke, request)).toEqual({ ok: true, data: { weeklyGoal: 5 } });
  expect(invoke.calls).toEqual([{ fn: 'set-weekly-goal', body: request }]);
  const other = fakeInvoker({ status: 200, json: { ok: true, data: {} } });
  expect(await callSetWeeklyGoal(other, request)).toEqual({ ok: false, error: 'internal' });
});

test('the first import saves the goal, then syncs', async () => {
  const fns: string[] = [];
  const invoke: Invoker = async fn => {
    fns.push(fn);
    return { status: 200, json: { ok: true, data: fn === 'sync-workouts' ? summary : { weeklyGoal: 4 } } };
  };
  const goal = { goal: 4, timeZone: 'UTC' };
  expect(await callFirstImport(invoke, goal, { workouts: [], timeZone: 'UTC' })).toEqual({ ok: true, data: summary });
  expect(fns).toEqual(['set-weekly-goal', 'sync-workouts']);
});

test('the first import stops when the goal was not saved', async () => {
  const invoke = fakeInvoker('network');
  const result = await callFirstImport(invoke, { goal: 4, timeZone: 'UTC' }, { workouts: [], timeZone: 'UTC' });
  expect(result).toEqual({ ok: false, error: 'network' });
  expect(invoke.calls).toHaveLength(1);
});

test('every client error has a sentence', () => {
  for (const error of CLIENT_ERRORS) {
    const sentence = errorMessage(error);
    expect(sentence.length, error).toBeGreaterThan(0);
    expect(sentence.endsWith('.'), error).toBe(true);
  }
  expect(errorMessage('network')).toBe('No connection. Nothing was changed.');
  expect(errorMessage('unauthenticated')).toBe('Your session ended. Close and reopen the app.');
});

test('only rule refusals count as action errors', () => {
  expect(isActionError('insufficient_coins')).toBe(true);
  expect(isActionError('line_locked')).toBe(true);
  for (const error of ['network', 'unauthenticated', 'bad_request', 'method_not_allowed', 'internal'] as const) {
    expect(isActionError(error), error).toBe(false);
  }
});

test('the testing grant is sent to its function, and a server that has it off is an error', async () => {
  const sent: unknown[] = [];
  const granted = await callDevGrant(async (fn, body) => {
    sent.push([fn, body]);
    return { status: 200, json: { ok: true, data: { coinsDelta: 5 } } };
  });
  expect(sent).toEqual([['dev-grant', {}]]);
  expect(granted).toEqual({ ok: true, data: { coinsDelta: 5 } });

  const off = { status: 400, json: { ok: false, error: 'bad_request', message: 'dev-grant is off' } };
  expect(await callDevGrant(async () => off)).toEqual({ ok: false, error: 'bad_request' });
});

test('deleting the account is sent to delete-account with an empty body', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: true, data: { deleted: true } } });

  expect(await callDeleteAccount(invoke)).toEqual({ ok: true, data: { deleted: true } });
  expect(invoke.calls).toEqual([{ fn: FUNCTIONS.deleteAccount, body: {} }]);
});

test('a deletion is confirmed only by the answer that says so', async () => {
  const other = fakeInvoker({ status: 200, json: { ok: true, data: { coinsDelta: 0 } } });
  expect(await callDeleteAccount(other)).toEqual({ ok: false, error: 'internal' });
  expect(await callDeleteAccount(fakeInvoker('network'))).toEqual({ ok: false, error: 'network' });
  const gone = fakeInvoker({ status: 401, json: { ok: false, error: 'unauthenticated' } });
  expect(await callDeleteAccount(gone)).toEqual({ ok: false, error: 'unauthenticated' });
});

test('a login choice goes to resolve-login with the phone token', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: true, data: { changed: true } } });

  expect(await callResolveLogin(invoke, { phoneToken: 'phone-jwt', keep: 'phone' })).toEqual({ ok: true, data: { changed: true } });
  expect(invoke.calls).toEqual([{ fn: FUNCTIONS.resolveLogin, body: { phoneToken: 'phone-jwt', keep: 'phone' } }]);
});

test('a repeated login choice is a success that changed nothing', async () => {
  const invoke = fakeInvoker({ status: 200, json: { ok: true, data: { changed: false } } });

  expect(await callResolveLogin(invoke, { phoneToken: 'phone-jwt', keep: 'account' })).toEqual({ ok: true, data: { changed: false } });
});

test('a login choice is confirmed only by the answer that says so', async () => {
  const request = { phoneToken: 'phone-jwt', keep: 'phone' } as const;
  expect(await callResolveLogin(fakeInvoker({ status: 200, json: { ok: true, data: { deleted: true } } }), request))
    .toEqual({ ok: false, error: 'internal' });
  expect(await callResolveLogin(fakeInvoker('network'), request)).toEqual({ ok: false, error: 'network' });
  expect(await callResolveLogin(fakeInvoker({ status: 400, json: { ok: false, error: 'bad_request', message: 'x' } }), request))
    .toEqual({ ok: false, error: 'bad_request' });
});
