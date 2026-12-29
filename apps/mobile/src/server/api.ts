// The typed client for the Edge Functions. Pure: the HTTP call itself is an `Invoker` passed in,
// so tests use a fake and the app passes one built on supabase-js (hooks.ts).
import { FUNCTIONS } from '@fitheon/contract';
import type {
  ActionResponse,
  ApiError,
  DeleteAccountRequest,
  DeleteAccountResponse,
  DevGrantRequest,
  InstallRequest,
  MoveGymRequest,
  ResolveLoginRequest,
  ResolveLoginResponse,
  SetCurrentGymRequest,
  SetWeeklyGoalRequest,
  SetWeeklyGoalResponse,
  StyleRequest,
  SwapRequest,
  SyncRequest,
  SyncSummary,
  UpgradeRequest,
} from '@fitheon/contract';
import type { Action, ActionError } from '@fitheon/game';

export type ClientError = ApiError | ActionError | 'network';
export type CallResult<T> = { ok: true; data: T } | { ok: false; error: ClientError };

/** One HTTP call to a function: its status and parsed body, or 'network' when no answer arrived. */
export type Invoker = (
  fn: string,
  body: Record<string, unknown>,
) => Promise<{ status: number; json: unknown } | 'network'>;

const GENERIC = 'Something went wrong. Try again.';

// One sentence per error. The slot sheet words a refusal with more context (`failureReason`);
// these are for everywhere else. The keys double as the list of errors the app recognises.
const MESSAGES: Record<ClientError, string> = {
  network: 'No connection. Nothing was changed.',
  unauthenticated: 'Your session ended. Close and reopen the app.',
  bad_request: GENERIC,
  method_not_allowed: GENERIC,
  internal: GENERIC,
  insufficient_coins: 'Not enough coins.',
  level_too_low: 'Your level is too low for that.',
  line_locked: 'That machine is not unlocked yet.',
  quality_locked: 'This gym does not allow that quality.',
  max_quality: 'This machine is already at its best quality.',
  not_upgradable: 'This machine cannot be upgraded here.',
  slot_empty: 'This slot is empty.',
  already_owned: 'You already have that machine in this slot.',
  not_owned: 'That machine is not stored in this slot.',
  gym_locked: 'That gym is not unlocked yet.',
  unknown_slot: 'That slot does not exist.',
  unknown_line: 'That machine does not exist.',
  unknown_style: 'That style does not exist.',
  already_brought: 'That machine was already brought over.',
  nothing_to_bring: 'There is nothing to bring over.',
  no_next_gym: 'There is no next gym.',
};

export const CLIENT_ERRORS = Object.keys(MESSAGES) as ClientError[];

const NOT_RULES: readonly ClientError[] = ['network', 'unauthenticated', 'bad_request', 'method_not_allowed', 'internal'];

/** A refusal by a game rule, which the slot sheet can word with the slot's context. */
export function isActionError(error: ClientError): error is ActionError {
  return !NOT_RULES.includes(error);
}

export function errorMessage(error: ClientError): string {
  return MESSAGES[error];
}

/** The function and body for an action. */
export function requestFor(action: Action): { fn: string; body: Record<string, unknown> } {
  switch (action.type) {
    case 'install': {
      const body: InstallRequest = { gymId: action.gymId, slotId: action.slotId, lineId: action.lineId };
      return { fn: FUNCTIONS.install, body };
    }
    case 'bring_over': {
      const body: InstallRequest = { gymId: action.gymId, slotId: action.slotId, fromSlotId: action.fromSlotId };
      return { fn: FUNCTIONS.install, body };
    }
    case 'upgrade': {
      const body: UpgradeRequest = { gymId: action.gymId, slotId: action.slotId };
      return { fn: FUNCTIONS.upgrade, body };
    }
    case 'swap': {
      const body: SwapRequest = { gymId: action.gymId, slotId: action.slotId, lineId: action.lineId };
      return { fn: FUNCTIONS.swap, body };
    }
    case 'move_gym': {
      const body: MoveGymRequest = {};
      return { fn: FUNCTIONS.moveGym, body };
    }
    case 'set_current_gym': {
      const body: SetCurrentGymRequest = { gymId: action.gymId };
      return { fn: FUNCTIONS.setCurrentGym, body };
    }
    case 'buy_style':
    case 'set_style': {
      const body: StyleRequest = { gymId: action.gymId, styleId: action.styleId };
      return { fn: action.type === 'buy_style' ? FUNCTIONS.buyStyle : FUNCTIONS.setStyle, body };
    }
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** An error the server may name. 'network' is the client's own: a server never sends it. */
function isServerError(v: unknown): v is Exclude<ClientError, 'network'> {
  return typeof v === 'string' && v !== 'network' && Object.hasOwn(MESSAGES, v);
}

function fromStatus(status: number): ClientError {
  if (status === 401) return 'unauthenticated';
  if (status === 400) return 'bad_request';
  return 'internal';
}

async function call<T>(
  invoke: Invoker,
  fn: string,
  body: Record<string, unknown>,
  isData: (data: unknown) => data is T,
): Promise<CallResult<T>> {
  const answer = await invoke(fn, body);
  if (answer === 'network') return { ok: false, error: 'network' };
  const { status, json } = answer;
  // The gateway answers an expired or missing token itself, without the envelope.
  if (status === 401) return { ok: false, error: 'unauthenticated' };
  if (isRecord(json)) {
    if (json.ok === true && status < 300 && isData(json.data)) return { ok: true, data: json.data };
    if (json.ok === false && isServerError(json.error)) return { ok: false, error: json.error };
  }
  return { ok: false, error: status < 300 ? 'internal' : fromStatus(status) };
}

const isActionResponse = (d: unknown): d is ActionResponse => isRecord(d) && typeof d.coinsDelta === 'number';

const isSyncSummary = (d: unknown): d is SyncSummary =>
  isRecord(d) &&
  Array.isArray(d.workouts) &&
  Array.isArray(d.weeklyBonuses) &&
  ['duplicates', 'coins', 'xp', 'levelBefore', 'levelAfter'].every(k => typeof d[k] === 'number');

/** Sends an action to its function. */
export async function callAction(invoke: Invoker, action: Action): Promise<CallResult<ActionResponse>> {
  const { fn, body } = requestFor(action);
  return call(invoke, fn, body, isActionResponse);
}

const isDeleted = (d: unknown): d is DeleteAccountResponse => isRecord(d) && d.deleted === true;

/** Deletes the player's account on the server. Only `ok: true` means it is gone. */
export async function callDeleteAccount(invoke: Invoker): Promise<CallResult<DeleteAccountResponse>> {
  const body: DeleteAccountRequest = {};
  return call(invoke, FUNCTIONS.deleteAccount, body, isDeleted);
}

/** Asks for testing coins and levels. Refused by a server that does not allow it. */
export async function callDevGrant(invoke: Invoker): Promise<CallResult<ActionResponse>> {
  const body: DevGrantRequest = {};
  return call(invoke, FUNCTIONS.devGrant, body, isActionResponse);
}

const isResolved = (d: unknown): d is ResolveLoginResponse => isRecord(d) && typeof d.changed === 'boolean';

/**
 * Carries out the choice between the phone's gym and the account's. `invoke` must call with the
 * account's session; `request.phoneToken` is the phone's access token. Safe to send again.
 */
export async function callResolveLogin(
  invoke: Invoker,
  request: ResolveLoginRequest,
): Promise<CallResult<ResolveLoginResponse>> {
  return call(invoke, FUNCTIONS.resolveLogin, request, isResolved);
}

const isGoalResponse = (d: unknown): d is SetWeeklyGoalResponse => isRecord(d) && typeof d.weeklyGoal === 'number';

/** Changes the weekly goal; the server decides from which week it counts. */
export async function callSetWeeklyGoal(
  invoke: Invoker,
  request: SetWeeklyGoalRequest,
): Promise<CallResult<SetWeeklyGoalResponse>> {
  return call(invoke, FUNCTIONS.setWeeklyGoal, request, isGoalResponse);
}

/**
 * Starts a new player: the goal first, which creates the profile and so counts for the imported
 * workouts too, then the first import. A goal that was not saved stops it.
 */
export async function callFirstImport(
  invoke: Invoker,
  goal: SetWeeklyGoalRequest,
  sync: SyncRequest,
): Promise<CallResult<SyncSummary>> {
  const saved = await callSetWeeklyGoal(invoke, goal);
  return saved.ok ? callSync(invoke, sync) : saved;
}

export async function callSync(invoke: Invoker, request: SyncRequest): Promise<CallResult<SyncSummary>> {
  return call(invoke, FUNCTIONS.sync, request, isSyncSummary);
}
