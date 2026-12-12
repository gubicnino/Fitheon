import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { expect, test } from 'vitest';

import { ensureSessionWith, startNewPlayerWith } from '../src/server/session';
import type { SessionAuth } from '../src/server/session';

type Fake = SessionAuth & { signIns: number; signOuts: number };

function fakeAuth(options: {
  stored?: string | null;
  getSessionError?: Error;
  signInError?: Error;
  signInDelayMs?: number;
} = {}): Fake {
  let stored = options.stored ?? null;
  let next = 1;
  const fake: Fake = {
    signIns: 0,
    signOuts: 0,
    async getSession() {
      if (options.getSessionError) return { data: { session: null }, error: options.getSessionError };
      return { data: { session: stored === null ? null : { user: { id: stored } } }, error: null };
    },
    async signInAnonymously() {
      fake.signIns += 1;
      if (options.signInDelayMs) await new Promise(r => setTimeout(r, options.signInDelayMs));
      if (options.signInError) return { data: { user: null }, error: options.signInError };
      stored = `user-${next++}`;
      return { data: { user: { id: stored } }, error: null };
    },
    async signOut() {
      fake.signOuts += 1;
      stored = null;
      return { error: null };
    },
  };
  return fake;
}

test('a stored session is used and no new user is created', async () => {
  const auth = fakeAuth({ stored: 'existing' });

  expect(await ensureSessionWith(auth)).toEqual({ ok: true, userId: 'existing' });
  expect(auth.signIns).toBe(0);
});

test('without a session the player is signed in anonymously once', async () => {
  const auth = fakeAuth();

  expect(await ensureSessionWith(auth)).toEqual({ ok: true, userId: 'user-1' });
  expect(await ensureSessionWith(auth)).toEqual({ ok: true, userId: 'user-1' });
  expect(auth.signIns).toBe(1);
});

test('two calls at the same moment create one user', async () => {
  const auth = fakeAuth({ signInDelayMs: 5 });

  const [a, b] = await Promise.all([ensureSessionWith(auth), ensureSessionWith(auth)]);

  expect(a).toEqual({ ok: true, userId: 'user-1' });
  expect(b).toEqual({ ok: true, userId: 'user-1' });
  expect(auth.signIns).toBe(1);
});

test('a stored session that cannot be refreshed offline is a network error, not a new player', async () => {
  const auth = fakeAuth({ getSessionError: new AuthRetryableFetchError('offline', 0) });

  expect(await ensureSessionWith(auth)).toEqual({ ok: false, error: 'network' });
  expect(auth.signIns).toBe(0);
});

test('signing in without a connection is a network error', async () => {
  const auth = fakeAuth({ signInError: new AuthRetryableFetchError('offline', 0) });

  expect(await ensureSessionWith(auth)).toEqual({ ok: false, error: 'network' });
});

test('a refused sign-in is an auth error', async () => {
  const auth = fakeAuth({ signInError: new AuthApiError('Anonymous sign-ins are disabled', 422, undefined) });

  expect(await ensureSessionWith(auth)).toEqual({ ok: false, error: 'auth' });
});

test('a new player signs out and gets a different user', async () => {
  const auth = fakeAuth({ stored: 'old' });

  await startNewPlayerWith(auth);

  expect(auth.signOuts).toBe(1);
  expect(await ensureSessionWith(auth)).toEqual({ ok: true, userId: 'user-1' });
});
