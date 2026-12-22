// React bindings for the server state: one TanStack query holds the player's snapshot.
import type { ActionResponse, DeleteAccountResponse, Snapshot, SyncSummary } from '@fitheon/contract';
import type { RawWorkout } from '@fitheon/engine';
import type { Action } from '@fitheon/game';
import { FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';

import type { AppState } from '@/state/appState';
import { clockNow, devClockOffset, resetDevClock, useDevClock } from '@/state/devClock';

import { callAction, callDeleteAccount, callDevGrant, callSync } from './api';
import type { CallResult, ClientError, Invoker } from './api';
import { LoadError, shouldRetry } from './loadError';
import { appStateFrom, fetchSnapshot } from './snapshot';
import { ENV_NAMES, ensureSession, forgetSession, isConfigured, supabase } from './supabase';

export const SNAPSHOT_KEY = ['snapshot'] as const;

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

// A call with no answer after this long counts as a lost connection. The screen is refetched
// afterwards, so a call that landed anyway still shows.
const CALL_TIMEOUT_MS = 15_000;
// A call that timed out may still be committing when the first re-read runs; read once more later.
const LATE_REFETCH_MS = 5_000;

/** The real `Invoker`: one function call through supabase-js with the player's session. */
const invokeFunction: Invoker = async (fn, body) => {
  if (!supabase) return { status: 500, json: null };
  const { data, error } = await supabase.functions.invoke<unknown>(fn, { body, timeout: CALL_TIMEOUT_MS });
  if (!error) return { status: 200, json: data };
  if (error instanceof FunctionsHttpError || error instanceof FunctionsRelayError) {
    const response = error.context as Response;
    const json: unknown = await response.json().catch(() => null);
    return { status: response.status, json };
  }
  // FunctionsFetchError: the request failed or timed out before an answer arrived.
  return 'network';
};

/** An empty sync: the server creates the profile and the starter rows on a player's first call (D4). */
async function createProfile(): Promise<CallResult<SyncSummary>> {
  return callSync(invokeFunction, { workouts: [], timeZone: deviceTimeZone() });
}

function profileFailed(error: ClientError): LoadError {
  console.warn('Fitheon: creating the profile failed', error);
  return new LoadError(error === 'network' ? MESSAGE.network : MESSAGE.server);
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
  let result = await createProfile();
  if (!result.ok && result.error === 'unauthenticated') {
    // No rows and a session the server refuses: the account was deleted, but the answer that
    // confirmed it never reached the phone. Start as a new player once instead of failing forever.
    await forgetSession();
    const fresh = await ensureSession();
    if (!fresh.ok) throw new LoadError(MESSAGE[fresh.error]);
    result = await createProfile();
  }
  if (!result.ok) throw profileFailed(result.error);
  const created = await read();
  if (!created) throw new LoadError(MESSAGE.server);
  return created;
}

export type AppStateResult = {
  status: 'loading' | 'error' | 'ready';
  app: AppState | null;
  /** A sentence for the player when status is 'error'. */
  message: string | null;
  /** A read of the server is running (the first load, a Retry, or a refresh). */
  refreshing: boolean;
  /** The shown state is the last good one: the latest read of the server failed. */
  refreshFailed: boolean;
  refetch(): void;
};

/**
 * The game as the server has it. A failed refetch keeps showing the last good state; only a
 * first load that fails is an error.
 */
export function useAppState(): AppStateResult {
  const query = useQuery({ queryKey: SNAPSHOT_KEY, queryFn: loadSnapshot, retry: shouldRetry });
  const { offsetMs } = useDevClock();
  const app = useMemo(() => (query.data ? appStateFrom(query.data, offsetMs) : null), [query.data, offsetMs]);

  const refetch = () => {
    void query.refetch();
  };
  const refreshing = query.isFetching;
  if (app) return { status: 'ready', app, message: null, refreshing, refreshFailed: query.isRefetchError, refetch };
  if (query.isError) {
    const message = query.error instanceof LoadError ? query.error.message : MESSAGE.server;
    return { status: 'error', app: null, message, refreshing, refreshFailed: false, refetch };
  }
  return { status: 'loading', app: null, message: null, refreshing, refreshFailed: false, refetch };
}

type ServerCall<A, T> = { run(arg: A): Promise<CallResult<T>>; pending: boolean };

/**
 * Runs one write at a time. A second tap while one runs gets the first call's result instead of
 * sending again. Whatever the outcome the game is read again before this resolves: a success
 * changed it, a lost connection or a server error may have landed anyway, and a refusal means the
 * phone's picture was out of date.
 */
function useServerCall<A, T>(send: (arg: A) => Promise<CallResult<T>>): ServerCall<A, T> {
  const queryClient = useQueryClient();
  const inFlight = useRef<Promise<CallResult<T>> | null>(null);
  const [pending, setPending] = useState(false);

  const run = useCallback(
    (arg: A): Promise<CallResult<T>> => {
      if (inFlight.current) return inFlight.current;
      const call = (async (): Promise<CallResult<T>> => {
        setPending(true);
        try {
          const result = await send(arg).catch((error: unknown): CallResult<T> => {
            console.warn('Fitheon: a server call failed', error);
            return { ok: false, error: 'internal' };
          });
          await queryClient.invalidateQueries({ queryKey: SNAPSHOT_KEY });
          if (!result.ok && (result.error === 'network' || result.error === 'internal')) {
            setTimeout(() => void queryClient.invalidateQueries({ queryKey: SNAPSHOT_KEY }), LATE_REFETCH_MS);
          }
          return result;
        } finally {
          inFlight.current = null;
          setPending(false);
        }
      })();
      inFlight.current = call;
      return call;
    },
    [queryClient, send],
  );
  return { run, pending };
}

const sendAction = (action: Action): Promise<CallResult<ActionResponse>> => callAction(invokeFunction, action);

/** Sends the workouts with the developer clock's time when it is set (honoured only under D2). */
const sendWorkouts = (workouts: RawWorkout[]): Promise<CallResult<SyncSummary>> => {
  const offsetMs = devClockOffset();
  const devNow = offsetMs === 0 ? undefined : clockNow(offsetMs);
  return callSync(invokeFunction, { workouts, timeZone: deviceTimeZone(), ...(devNow ? { devNow } : {}) });
};

/** Buys, upgrades, swaps, moves on or switches gym through the Edge Functions. */
export function useGameAction(): ServerCall<Action, ActionResponse> {
  return useServerCall(sendAction);
}

/** Sends workouts to sync-workouts. */
export function useSync(): ServerCall<RawWorkout[], SyncSummary> {
  return useServerCall(sendWorkouts);
}

const sendDevGrant = (): Promise<CallResult<ActionResponse>> => callDevGrant(invokeFunction);

/** Gives the player coins and levels for testing; only a local server allows it. */
export function useDevGrant(): ServerCall<void, ActionResponse> {
  return useServerCall(sendDevGrant);
}

export type DeleteAccount = { run(): Promise<CallResult<DeleteAccountResponse>>; pending: boolean };

/**
 * Deletes the account on the server. Only after the server confirmed it does the phone forget the
 * session, the developer clock and the cached game; the screens then load a first launch, which
 * signs in as a new player. On any failure nothing on the phone changes.
 */
export function useDeleteAccount(): DeleteAccount {
  const queryClient = useQueryClient();
  const inFlight = useRef<Promise<CallResult<DeleteAccountResponse>> | null>(null);
  const [pending, setPending] = useState(false);

  const run = useCallback((): Promise<CallResult<DeleteAccountResponse>> => {
    if (inFlight.current) return inFlight.current;
    const call = (async (): Promise<CallResult<DeleteAccountResponse>> => {
      setPending(true);
      try {
        const result = await callDeleteAccount(invokeFunction).catch((error: unknown) => {
          console.warn('Fitheon: deleting the account failed', error);
          return { ok: false, error: 'internal' } as const;
        });
        if (result.ok) {
          await forgetSession();
          resetDevClock();
          // Drops the deleted player's game; the screens load the new one, creating its profile.
          await queryClient.resetQueries({ queryKey: SNAPSHOT_KEY });
        }
        return result;
      } finally {
        inFlight.current = null;
        setPending(false);
      }
    })();
    inFlight.current = call;
    return call;
  }, [queryClient]);

  return { run, pending };
}

/** Reads the cached game when called, for code that runs after an await and needs the latest. */
export function useReadAppState(): () => AppState | null {
  const queryClient = useQueryClient();
  return useCallback(() => {
    const snapshot = queryClient.getQueryData<Snapshot>(SNAPSHOT_KEY);
    return snapshot ? appStateFrom(snapshot, devClockOffset()) : null;
  }, [queryClient]);
}

export type { CallResult, ClientError };
