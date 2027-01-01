// The server's time, with an optional developer clock (decision D2). Pure, so the tests can
// import it from Node.

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

// A developer clock outside these years is a mistake, and dates at the edge of time break the calendar.
const FIRST_DEV_MS = Date.UTC(2000, 0, 1);
const LAST_DEV_MS = Date.UTC(2100, 0, 1);

/**
 * The instant a request is judged at. The client's `devNow` is used only when the environment
 * sets FITHEON_DEV_CLOCK to '1' and `devNow` is an ISO instant with a zone, from 2000 to 2099; otherwise a client
 * could move time forward to farm XP.
 */
export function pickNow(serverNow: Date, devNow: string | undefined, flag: string | undefined): string {
  if (flag === '1' && devNow !== undefined && ISO_INSTANT.test(devNow)) {
    const ms = Date.parse(devNow);
    if (ms >= FIRST_DEV_MS && ms < LAST_DEV_MS) return new Date(ms).toISOString();
  }
  return serverNow.toISOString();
}
