/** A loading failure whose message is meant for the player (no connection, sign-in refused, no config). */
export class LoadError extends Error {
  /** The phone got no answer at all, as in flight mode. */
  readonly offline: boolean;

  constructor(message: string, offline = false) {
    super(message);
    this.offline = offline;
  }
}

/** The read failed because the phone got no answer, rather than because the server refused. */
export function isOffline(error: unknown): boolean {
  return error instanceof LoadError && error.offline;
}

/**
 * TanStack Query's retry policy for the snapshot. A LoadError is already explained to the player;
 * retrying it only keeps the screen waiting longer (supabase-js already retries a token refresh).
 * Anything unexpected gets one more try.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  return !(error instanceof LoadError) && failureCount < 1;
}
