// The direct Postgres connection (see "Transactions use postgres.js" in supabase/README.md).
// It bypasses row-level security, so every query filters by the caller's id.
import postgres from 'postgres';

// Created once per worker and reused by its requests.
export const sql = postgres(Deno.env.get('SUPABASE_DB_URL') ?? '', { prepare: false, max: 1 });

export type Tx = postgres.TransactionSql;

/** postgres.js returns timestamptz as a Date; the rule packages want ISO strings. */
export function isoInstant(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

/** postgres.js returns a `date` as a Date at UTC midnight; the rule packages want `YYYY-MM-DD`. */
export function isoDate(value: Date | string): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}
