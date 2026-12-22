// The anonymous session, written against the few auth calls it needs so tests can pass a fake.
import { isAuthRetryableFetchError } from '@supabase/supabase-js';

export type SessionResult = { ok: true; userId: string } | { ok: false; error: 'network' | 'auth' };

type UserLike = { id: string };

/** The part of `supabase.auth` the session needs. */
export type SessionAuth = {
  getSession(): Promise<{ data: { session: { user: UserLike } | null }; error: Error | null }>;
  signInAnonymously(): Promise<{ data: { user: UserLike | null }; error: Error | null }>;
  signOut(options?: { scope?: 'global' | 'local' | 'others' }): Promise<{ error: Error | null }>;
};

function failure(error: unknown): SessionResult {
  return { ok: false, error: isAuthRetryableFetchError(error) ? 'network' : 'auth' };
}

async function resolve(auth: SessionAuth): Promise<SessionResult> {
  const stored = await auth.getSession();
  if (stored.data.session) return { ok: true, userId: stored.data.session.user.id };
  // A stored session that could not be refreshed: signing in again would start a new player.
  if (stored.error) return failure(stored.error);

  const signedIn = await auth.signInAnonymously();
  if (signedIn.error || !signedIn.data.user) return failure(signedIn.error);
  return { ok: true, userId: signedIn.data.user.id };
}

// One call at a time per auth client, so two screens asking at once cannot create two users.
const inFlight = new WeakMap<SessionAuth, Promise<SessionResult>>();

/** The stored session, or one anonymous sign-in when there is none. Never throws. */
export function ensureSessionWith(auth: SessionAuth): Promise<SessionResult> {
  const running = inFlight.get(auth);
  if (running) return running;
  const call = resolve(auth)
    .catch(failure)
    .finally(() => inFlight.delete(auth));
  inFlight.set(auth, call);
  return call;
}

/** Forgets the current player; the next `ensureSessionWith` signs in as a new one. */
export async function startNewPlayerWith(auth: SessionAuth): Promise<void> {
  const { error } = await auth.signOut();
  if (error) throw error;
}

/**
 * Drops the stored session on this phone, for after the account was deleted on the server.
 * supabase-js removes a `local` session before it asks the server to revoke it, so an error
 * (the user is gone, or no connection) still leaves the phone signed out. Never throws.
 */
export async function forgetSessionWith(auth: SessionAuth): Promise<void> {
  const { error } = await auth.signOut({ scope: 'local' }).catch((e: unknown) => ({ error: e }));
  if (error) console.warn('Fitheon: revoking the deleted session failed', error);
}
