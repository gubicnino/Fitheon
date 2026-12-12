// The server's time, with an optional developer clock (decision D2). Pure, so the tests can
// import it from Node.

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

/**
 * The instant a request is judged at. The client's `devNow` is used only when the environment
 * sets FITHEON_DEV_CLOCK to '1' and `devNow` is an ISO instant with a zone; otherwise a client
 * could move time forward to farm XP.
 */
export function pickNow(serverNow: Date, devNow: string | undefined, flag: string | undefined): string {
  if (flag === '1' && devNow !== undefined && ISO_INSTANT.test(devNow)) {
    const ms = Date.parse(devNow);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return serverNow.toISOString();
}
