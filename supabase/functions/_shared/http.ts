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

export function failure(status: 400 | 401 | 405 | 500, error: ApiError, message?: string): Response {
  return json(status, message === undefined ? { ok: false, error } : { ok: false, error, message });
}

/**
 * Wraps a handler: answers the CORS preflight, refuses anything but POST, and turns a thrown
 * error into a logged 500 whose body carries no detail.
 */
export function handle(fn: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async req => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (req.method !== 'POST') return failure(405, 'method_not_allowed');
    try {
      return await fn(req);
    } catch (error) {
      console.error('unhandled error', error);
      return failure(500, 'internal');
    }
  };
}

/** The request body as JSON, or undefined when it is not JSON. */
export async function jsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}
