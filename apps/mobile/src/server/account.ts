// The player's account (email login) for the screens: who is signed in, and the steps of a login
// to an account that already exists. The flow's rules are in login.ts and state/login.ts.
import type { ResolveLoginResponse, Snapshot } from '@fitheon/contract';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';

import { callResolveLogin } from './api';
import type { CallResult } from './api';
import { invokerFor } from './hooks';
import { loadSnapshot } from './snapshot';
import { supabase } from './supabase';

export type AccountView = {
  /** The confirmed email, or null for an anonymous player. */
  email: string | null;
  isAnonymous: boolean;
  /** The stored session has been read; before that the other fields are placeholders. */
  ready: boolean;
};

function viewOf(user: User | null | undefined): AccountView {
  if (!user) return { email: null, isAnonymous: true, ready: true };
  const email = user.email ? user.email : null;
  return { email, isAnonymous: user.is_anonymous ?? email === null, ready: true };
}

/** Follows the app's session: an email attached, a login, a log-out. */
export function useAccount(): AccountView {
  const [view, setView] = useState<AccountView>({ email: null, isAnonymous: true, ready: false });
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (live) setView(viewOf(data.session?.user));
      })
      .catch((error: unknown) => console.warn('Fitheon: reading the session failed', error));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setView(viewOf(session?.user)));
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return view;
}

export type GameRead = { ok: true; snapshot: Snapshot | null } | { ok: false; error: 'network' | 'internal' };

/** Reads a game with a client's own session; a snapshot of null means that player has no game. */
export async function readGame(client: SupabaseClient): Promise<GameRead> {
  const result = await loadSnapshot(client);
  if (result.kind === 'ready') return { ok: true, snapshot: result.snapshot };
  if (result.kind === 'no_profile') return { ok: true, snapshot: null };
  return { ok: false, error: result.error };
}

/** Makes the account client's session the app's own; the phone's previous session is dropped. */
export async function switchToAccount(account: SupabaseClient): Promise<void> {
  if (!supabase) throw new Error('no Supabase client');
  const { data } = await account.auth.getSession();
  if (!data.session) throw new Error('the account client has no session');
  const { error } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (error) throw error;
}

/**
 * Carries out the choice for a known email: `resolve-login` first, then the switch to the
 * account's session. In the other order a closed app would lose the choice; in this order it leaves
 * the phone with a removed player, which the next load notices (`forgetDeletedPlayer`).
 */
export async function finishLogin(
  account: SupabaseClient,
  keep: 'phone' | 'account',
): Promise<CallResult<ResolveLoginResponse>> {
  if (!supabase) return { ok: false, error: 'internal' };
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { ok: false, error: 'unauthenticated' };
  const result = await callResolveLogin(invokerFor(account), { phoneToken: data.session.access_token, keep });
  if (!result.ok) return result;
  try {
    await switchToAccount(account);
  } catch (error) {
    console.warn('Fitheon: switching to the account failed', error);
    return { ok: false, error: 'network' };
  }
  return result;
}
