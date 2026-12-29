// React bindings for the server state: one TanStack query holds the player's snapshot.
import type { ActionResponse, DeleteAccountResponse, SetWeeklyGoalResponse, Snapshot, SyncSummary } from '@fitheon/contract';
import type { RawWorkout } from '@fitheon/engine';
import type { Action } from '@fitheon/game';
import { FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';

import type { AppState } from '@/state/appState';
import { clockNow, devClockOffset, resetDevClock, useDevClock } from '@/state/devClock';

import { callAction, callDeleteAccount, callDevGrant, callFirstImport, callSetWeeklyGoal, callSync } from './api';
import type { CallResult, ClientError, Invoker } from './api';
import { isOffline, LoadError, shouldRetry } from './loadError';
import { appStateFrom, loadSnapshot } from './snapshot';
import { ENV_NAMES, ensureSession, forgetDeletedPlayer, forgetSession, isConfigured, supabase } from './supabase';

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

/** The real `Invoker` for a client: one function call through supabase-js with that client's session. */
export function invokerFor(client: SupabaseClient): Invoker {
  return async (fn, body) => {
    const { data, error } = await client.functions.invoke<unknown>(fn, { body, timeout: CALL_TIMEOUT_MS });
    if (!error) return { status: 200, json: data };
    if (error instanceof FunctionsHttpError || error instanceof FunctionsRelayError) {
      const response = error.context as Response;
      const json: unknown = await response.json().catch(() => null);
      return { status: response.status, json };
    }
    // FunctionsFetchError: the request failed or timed out before an answer arrived.
    return 'network';
  };
}

/** The app's own `Invoker`, with the player's session. */
const invokeFunction: Invoker = async (fn, body) => {
  if (!supabase) return { status: 500, json: null };
  return invokerFor(supabase)(fn, body);
};

/**
 * Signs in if needed, then reads the rows. Null when the server has no profile for the session: a
 * first launch, which shows the onboarding (decision E6). A failed read throws, so a player who is
 * offline sees an error and Retry, never the onboarding.
 */
async function loadGame(): Promise<Snapshot | null> {
  if (!isConfigured || !supabase) throw new LoadError(MESSAGE.config);
  const session = await ensureSession();
  if (!session.ok) throw new LoadError(MESSAGE[session.error], session.error === 'network');

  let result = await loadSnapshot(supabase);
  // No profile can also mean the session's player was removed on the server (a login that kept
  // another gym, or a deletion) before the phone heard of it: start as a new player once.
  if (result.kind === 'no_profile' && (await forgetDeletedPlayer())) {
    const fresh = await ensureSession();
    if (!fresh.ok) throw new LoadError(MESSAGE[fresh.error], fresh.error === 'network');
    result = await loadSnapshot(supabase);
  }
  if (result.kind === 'ready') return result.snapshot;
  if (result.kind === 'no_profile') return null;
  if (result.error === 'network') throw new LoadError(MESSAGE.network, true);
  throw new LoadError(MESSAGE.server);
}

export type AppStateResult = {
  /** 'onboarding': the server has no profile for this session yet. */
  status: 'loading' | 'error' | 'onboarding' | 'ready';
  app: AppState | null;
  /** A sentence for the player when status is 'error'. */
  message: string | null;
  /** A read of the server is running (the first load, a Retry, or a refresh). */
  refreshing: boolean;
  /** The shown state is the last good one: the latest read of the server failed. */
  refreshFailed: boolean;
  /** The latest read failed because the phone got no answer (flight mode, no signal). */
  offline: boolean;
  refetch(): void;
};

/**
 * The game as the server has it. A failed refetch keeps showing the last good answer, a game or
 * no profile; only a first load that fails is an error.
 */
export function useAppState(): AppStateResult {
  const query = useQuery({ queryKey: SNAPSHOT_KEY, queryFn: loadGame, retry: shouldRetry });
  const { offsetMs } = useDevClock();
  const app = useMemo(() => (query.data ? appStateFrom(query.data, offsetMs) : null), [query.data, offsetMs]);

  const refetch = () => {
    void query.refetch();
  };
  const refreshing = query.isFetching;
  const offline = query.isError && isOffline(query.error);
  const refreshFailed = query.isRefetchError;
  if (app) return { status: 'ready', app, message: null, refreshing, refreshFailed, offline, refetch };
  if (query.data === null) {
    return { status: 'onboarding', app: null, message: null, refreshing, refreshFailed, offline, refetch };
  }
  if (query.isError) {
    const message = query.error instanceof LoadError ? query.error.message : MESSAGE.server;
    return { status: 'error', app: null, message, refreshing, refreshFailed: false, offline, refetch };
  }
  return { status: 'loading', app: null, message: null, refreshing, refreshFailed: false, offline: false, refetch };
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

/** The time zone, and the developer clock's time when it is set (honoured only under D2). */
function clockFields(): { timeZone: string; devNow?: string } {
  const offsetMs = devClockOffset();
  return { timeZone: deviceTimeZone(), ...(offsetMs === 0 ? {} : { devNow: clockNow(offsetMs) }) };
}

const sendWorkouts = (workouts: RawWorkout[]): Promise<CallResult<SyncSummary>> =>
  callSync(invokeFunction, { workouts, ...clockFields() });

const sendGoal = (goal: number): Promise<CallResult<SetWeeklyGoalResponse>> =>
  callSetWeeklyGoal(invokeFunction, { goal, ...clockFields() });

/** Buys, upgrades, swaps, moves on or switches gym through the Edge Functions. */
export function useGameAction(): ServerCall<Action, ActionResponse> {
  return useServerCall(sendAction);
}

/** Sends workouts to sync-workouts. */
export function useSync(): ServerCall<RawWorkout[], SyncSummary> {
  return useServerCall(sendWorkouts);
}

/** Changes the weekly goal through set-weekly-goal. */
export function useSetWeeklyGoal(): ServerCall<number, SetWeeklyGoalResponse> {
  return useServerCall(sendGoal);
}

export type FirstImport = { goal: number; workouts: RawWorkout[] };

/**
 * The chosen goal and the first import of the onboarding. The server creates the profile and the
 * starter rows on a player's first call (D4). A session the server refuses while there are no rows belongs to an
 * account that was deleted when the answer confirming it never reached the phone: start as a new
 * player once and send again.
 */
const sendFirstImport = async ({ goal, workouts }: FirstImport): Promise<CallResult<SyncSummary>> => {
  const send = () => callFirstImport(invokeFunction, { goal, ...clockFields() }, { workouts, ...clockFields() });
  const result = await send();
  if (result.ok || result.error !== 'unauthenticated') return result;
  await forgetSession();
  const fresh = await ensureSession();
  if (!fresh.ok) return { ok: false, error: fresh.error === 'network' ? 'network' : 'unauthenticated' };
  return send();
};

export function useFirstImport(): ServerCall<FirstImport, SyncSummary> {
  return useServerCall(sendFirstImport);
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
 * signs in as a new player and shows the onboarding. On any failure nothing on the phone changes.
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
          // Drops the deleted player's game; the screens load a first launch, the onboarding.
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
