// The one Supabase client of the app. It holds only the project URL and the publishable key;
// row-level security decides what it may read, and it never writes a table (spec 7.1).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { ensureSessionWith, forgetDeletedPlayerWith, forgetSessionWith, logOutWith, startNewPlayerWith } from './session';
import type { SessionResult } from './session';

// Expo inlines EXPO_PUBLIC_ variables only when they are read with dot access like this.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const ENV_NAMES = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'] as const;

/** Both variables are present. Without them there is no client and the app shows an error screen. */
export const isConfigured: boolean = url !== '' && publishableKey !== '';

/**
 * A second client for logging in to an account that already exists (email login). It keeps its
 * session in memory only and never refreshes it, so the app's own session is untouched until the
 * player has chosen a gym; dropping the client forgets the login. Null when not configured.
 */
export function createAccountClient(): SupabaseClient | null {
  if (!isConfigured) return null;
  return createClient(url, publishableKey, {
    auth: {
      storageKey: 'fitheon-account-login',
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

/** Null when not configured, so importing this module never crashes. */
export const supabase: SupabaseClient | null = isConfigured
  ? createClient(url, publishableKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

// Refresh the token only while the app is in the foreground, as the Supabase React Native guide does.
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', state => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** The stored session, or one anonymous sign-in. Never creates a second user while a session exists. */
export async function ensureSession(): Promise<SessionResult> {
  if (!supabase) return { ok: false, error: 'auth' };
  return ensureSessionWith(supabase.auth);
}

/** Signs out and back in as a new anonymous player (Developer: "New player", Task 12). */
export async function startNewPlayer(): Promise<void> {
  if (!supabase) return;
  await startNewPlayerWith(supabase.auth);
  await ensureSessionWith(supabase.auth);
}

/** Forgets the session of a deleted account on this phone. The next `ensureSession` is a new player. */
export async function forgetSession(): Promise<void> {
  if (!supabase) return;
  await forgetSessionWith(supabase.auth);
}

/** Logs out on this phone only; the gym stays in the account. The next `ensureSession` is a new player. */
export async function logOut(): Promise<void> {
  if (!supabase) return;
  await logOutWith(supabase.auth);
}

/** Forgets a stored session whose player no longer exists on the server. True when it did. */
export async function forgetDeletedPlayer(): Promise<boolean> {
  if (!supabase) return false;
  return forgetDeletedPlayerWith(supabase.auth);
}
