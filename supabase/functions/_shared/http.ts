// Responses in the one envelope every function answers with (`Envelope` in @fitheon/contract).
import type { ApiError, Envelope } from '@fitheon/contract';
import type { ActionError } from '@fitheon/game';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json<T>(status: number, body: Envelope<T>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

export function ok<T>(data: T): Response {
  return json(200, { ok: true, data });
}

/** A rule refused the action. An expected game outcome, so HTTP 200 (decision D5). */
export function refused(error: ActionError): Response {
  return json(200, { ok: false, error });
}

/**
 * Thrown when the token is valid but its user no longer exists (a deleted account). Tokens are
 * checked against the signing keys without asking Auth, so they stay valid until they expire.
 */
export class UserGone extends Error {
  constructor() {
    super('the user of this token no longer exists');
  }
}

export function failure(status: 400 | 401 | 405 | 500, error: ApiError, message?: string): Response {
  return json(status, message === undefined ? { ok: false, error } : { ok: false, error, message });
}

/**
 * Wraps a handler: answers the CORS preflight, refuses anything but POST, answers `UserGone`
 * with 401, and turns any other thrown error into a logged 500 whose body carries no detail.
 */
export function handle(fn: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async req => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (req.method !== 'POST') return failure(405, 'method_not_allowed');
    try {
      return await fn(req);
    } catch (error) {
      if (error instanceof UserGone) return failure(401, 'unauthenticated');
      console.error('unhandled error', error);
      return failure(500, 'internal');
    }
  };
}

/** The largest body read. 200 workouts with ordinary titles are about 60 kB. */
export const MAX_BODY_BYTES = 262_144;

type Body = { ok: true; value: unknown } | { ok: false; message: string };

/** The body's text, or null when it is over MAX_BODY_BYTES. Stops reading there, whatever Content-Length says. */
async function bodyText(req: Request): Promise<string | null> {
  if (req.body === null) return '';
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for await (const chunk of req.body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_BODY_BYTES) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/** The request body as JSON. */
export async function jsonBody(req: Request): Promise<Body> {
  const text = await bodyText(req);
  if (text === null) return { ok: false, message: `body is over ${MAX_BODY_BYTES} bytes` };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, message: 'body is not JSON' };
  }
}
