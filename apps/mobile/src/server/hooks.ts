// React bindings for the server state: one TanStack query holds the player's snapshot.
import { FUNCTIONS } from '@fitheon/contract';
import type { Envelope, Snapshot, SyncRequest, SyncSummary } from '@fitheon/contract';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { AppState } from '@/state/appState';
import { clockNow, useDevClock } from '@/state/devClock';

import { appStateFrom, fetchSnapshot } from './snapshot';
import { ENV_NAMES, ensureSession, isConfigured, supabase } from './supabase';

export const SNAPSHOT_KEY = ['snapshot'] as const;

/** An error whose message is meant for the player. */
class LoadError extends Error {}

const MESSAGE = {
  config: `This build has no server configured. Set ${ENV_NAMES.join(' and ')} in apps/mobile/.env.local and restart Expo.`,
  network: 'No connection. Check your network and try again.',
  auth: 'Signing in failed. Try again in a moment.',
  server: 'The server could not be reached. Try again in a moment.',
} as const;

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The current time as the game sees it, including the developer clock offset. */
export function now(app: AppState): string {
  return clockNow(app.clockOffsetMs);
}

/** An empty sync: the server creates the profile and the starter rows on a player's first call (D4). */
async function createProfile(): Promise<void> {
  if (!supabase) throw new LoadError(MESSAGE.config);
  const body: SyncRequest = { workouts: [], timeZone: deviceTimeZone() };
  const { data, error } = await supabase.functions.invoke<Envelope<SyncSummary>>(FUNCTIONS.sync, { body });
  if (error || !data?.ok) {
    console.warn('Fitheon: creating the profile failed', error ?? data);
    throw new LoadError(MESSAGE.server);
  }
}

/** Signs in if needed, creates the profile on the first launch, then reads the rows. */
async function loadSnapshot(): Promise<Snapshot> {
  if (!isConfigured || !supabase) throw new LoadError(MESSAGE.config);
  const client = supabase;
  const session = await ensureSession();
  if (!session.ok) throw new LoadError(MESSAGE[session.error]);

  const read = async (): Promise<Snapshot | null> => {
    try {
      return await fetchSnapshot(client);
    } catch (error) {
      console.warn('Fitheon: reading the game failed', error);
      throw new LoadError(MESSAGE.server);
    }
  };

  const existing = await read();
  if (existing) return existing;
  await createProfile();
  const created = await read();
  if (!created) throw new LoadError(MESSAGE.server);
  return created;
}

export type AppStateResult = {
  status: 'loading' | 'error' | 'ready';
  app: AppState | null;
  /** A sentence for the player when status is 'error'. */
  message: string | null;
  refetch(): void;
};

/**
 * The game as the server has it. A failed refetch keeps showing the last good state; only a
 * first load that fails is an error.
 */
export function useAppState(): AppStateResult {
  const query = useQuery({ queryKey: SNAPSHOT_KEY, queryFn: loadSnapshot, retry: isConfigured ? 1 : false });
  const { offsetMs } = useDevClock();
  const app = useMemo(() => (query.data ? appStateFrom(query.data, offsetMs) : null), [query.data, offsetMs]);

  const refetch = () => {
    void query.refetch();
  };
  if (app) return { status: 'ready', app, message: null, refetch };
  if (query.isError) {
    const message = query.error instanceof LoadError ? query.error.message : MESSAGE.server;
    return { status: 'error', app: null, message, refetch };
  }
  return { status: 'loading', app: null, message: null, refetch };
}
