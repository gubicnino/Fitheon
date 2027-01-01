# Backend (Supabase)

The database schema, the Edge Functions and their tests. Development and tests
run against a local Supabase stack in Docker; nothing here needs the hosted
project.

## Prerequisites

- Docker Desktop, running
- Node 22 and `npm install` in the repository root. The Supabase CLI is a dev
  dependency, so everyone uses the version in `package-lock.json`.

## Scripts

Run them from the repository root.

| Script | What it does |
|---|---|
| `npm run db:start` | Starts the local stack and prints its URLs and keys. The first run downloads the Docker images and takes a few minutes |
| `npm run db:stop` | Stops the stack. The data is kept for the next start |
| `npm run db:reset` | Recreates the local database from the migrations. **Deletes all local data** |
| `npm run functions:serve` | Serves the Edge Functions locally and reloads them on change, with the settings in `functions/.env.example` (the developer clock is on). The backend tests need it running |
| `npm run test:backend` | Runs the backend tests in `supabase/tests` against the running local stack. `npm test` does not run them, so it never needs Docker |

`npx supabase status` shows whether the stack is running and prints the URLs and
keys again.

## Where things run

| What | Address |
|---|---|
| API | http://127.0.0.1:54321 |
| Edge Functions | http://127.0.0.1:54321/functions/v1 |
| Database | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Dashboard (Studio) | http://127.0.0.1:54323 |

The local keys are the CLI's defaults and the same on every machine. The keys of
the hosted project are not in this repository.

## Configuration

`config.jsonc` configures the local stack. It is the CLI's default with these
changes:

- Anonymous sign-ins are on, because the app signs players in anonymously.
- `analytics` is off. On Windows its log collector needs Docker's TCP port
  without authentication, which should not be opened, and restarts forever
  without it. The log pages of the local dashboard are empty because of this;
  `npm run functions:serve` and `docker logs` show the logs instead.
- `functions` names the import map of each function (see "Decisions").
- `auth.rate_limit.anonymous_users` is 2000 instead of 30 sign-ins per hour,
  because every backend test signs in new players. Only the local stack.
- Email login (specification 7.3): `enable_manual_linking` and
  `auth.email.enable_confirmations` are on, so an anonymous player can attach an
  email and it counts only after the code is entered. The "Change email address"
  (`email_change`) and "Magic link" (`magic_link`) emails use
  `templates/email_change.html` and `templates/magic_link.html`, which show the
  6-digit code and no link. `sign_in_sign_ups` and `token_verifications` are
  2000 instead of 30, because the backend tests log in with codes. Only the
  local stack.

### Email

Locally every email lands in the stack's Mailpit (http://127.0.0.1:54324); the
backend tests read the codes from its API, so CI starts the stack with Mailpit.

The hosted project sends through a separate Gmail account over SMTP
(Authentication → SMTP: `smtp.gmail.com`, port 587, the Gmail address as user and
sender, an app password, sender name `Fitheon`). The password is entered only in
the dashboard, never in this repository, the app or a log. Its copies of the two
templates (subject `Your Fitheon code`) and the provider settings (Email on,
"Confirm email" on, "Allow manual linking" on, code length 6) are made by hand in
the dashboard; change both places together.

After changing it, run `npm run db:stop` and `npm run db:start`.

The same settings of the hosted project are changed in its dashboard.

## Schema and access

`migrations/` holds the tables of spec section 8: `profiles`, `workouts`,
`ledger`, `weekly_progress`, `user_gyms`, `user_machines` and `user_styles`.
Every row belongs to a player and is deleted with them. Catalog ids are plain
text; the database does not know the catalog. It does enforce what must never
happen whatever the code does: coins and XP below zero, a quality outside 1 to
4, a workout status the engine does not know, and two installed machines in one
slot.

The app reaches the tables through the Data API with the publishable key and the
player's session:

- Grants: only the `authenticated` role, and only `select`. `anon` and
  `service_role` get nothing. The grants are written out because whether new
  tables are exposed automatically is a project setting.
- Row-level security is on in every table, with one `select` policy that
  matches the player's own rows. There are no insert, update or delete
  policies, so the app cannot write (spec 7.1).
- The one thing `anon` may call is the function `ping()`, which returns the
  database time and reads no table. The "Keep Supabase awake" workflow uses it.

The Edge Functions connect to Postgres directly and are not limited by either;
they filter every query by the caller's id. `tests/rls.test.ts` checks all of
this against the local stack.

The row shapes and the mapping between rows and the game state are in
`packages/contract`.

## Functions

| Function | What it does |
|---|---|
| `sync-workouts` | Takes the phone's workouts (`SyncRequest`), runs `processWorkouts` over them with the stored history, stores the workouts, the ledger rows and `weekly_progress`, and adds the coins and XP. Answers a `SyncSummary`. Sending the same workouts again is safe: they are duplicates and earn nothing |
| `install-machine` | Buys a machine line for a slot (`InstallRequest`: `gymId`, `slotId`, `lineId`), or brings the machine in `fromSlotId` of the previous gym over as a free copy (`gymId`, `slotId`, `fromSlotId`; a body with both or neither is a `bad_request`). The machine already installed there is stored, not sold. A purchase adds an `install` ledger row; a bring-over adds none, sets `brought_from` and leaves the previous gym unchanged. Answers `{ coinsDelta }` |
| `upgrade-machine` | Raises the machine installed in a slot one quality tier (`UpgradeRequest`: `gymId`, `slotId`). Adds an `upgrade` ledger row. Answers `{ coinsDelta }` |
| `swap-machine` | Installs a machine already stored in the slot and stores the one that was there (`SwapRequest`: `gymId`, `slotId`, `lineId`). Free, so no ledger row. Answers `{ coinsDelta: 0 }` |
| `move-gym` | Opens the next gym with its default styles and makes it the current one (`MoveGymRequest`: an empty body; the gym and its price come from the rules). The old gym stays as it was. Adds a `move_gym` ledger row with the new gym's id. Answers `{ coinsDelta }` |
| `set-current-gym` | Opens a gym the player has unlocked (`SetCurrentGymRequest`: `gymId`); a locked one is refused with `gym_locked`. Free, so no ledger row. Answers `{ coinsDelta: 0 }` |
| `buy-style` | Buys a floor or wall style of an unlocked gym and applies it (`StyleRequest`: `gymId`, `styleId`). The style that was there stays owned. Adds a `style` ledger row with the style's id. Answers `{ coinsDelta }` |
| `set-style` | Switches to a style the player owns, the gym's default ones included (`StyleRequest`); another is refused with `not_owned`. Free, so no ledger row. Answers `{ coinsDelta: 0 }` |
| `set-weekly-goal` | Changes the weekly goal from the next Monday (`SetWeeklyGoalRequest`: `goal` 1 to 7, `timeZone`, `devNow`). Stores what `planGoalChange` of the engine returns: the current week and the two before it are fixed at their old goal in `weekly_progress` (a week that has a row keeps it), then `profiles.weekly_goal` takes the new one. A player without workouts gets it at once; on a first call it also creates the player, which is how the onboarding uses it. `pending_weekly_goal` is unused. Answers `{ weeklyGoal }` |
| `delete-account` | Deletes the caller's account (`DeleteAccountRequest`: an empty body) with the Auth admin API and the project's secret key; the `on delete cascade` keys remove the profile and every row of it. It does not run in `withPlayer`, which would hold the profile lock that Auth's cascade waits for. A second call with the same token is 401. Answers `{ deleted: true }` |
| `resolve-login` | Ends a login to an account that already exists, from a phone with an anonymous player (`ResolveLoginRequest`: `phoneToken`, `keep`). The `Authorization` header carries the account's token, `phoneToken` the phone player's; both are verified, so nobody can move or delete a game they are not signed in to. In one transaction it locks both auth users and both profiles. Whether each is anonymous is read from `auth.users`, not from the tokens, which stay valid for an hour: the account must not be anonymous, the phone player must be. `keep: 'phone'` replaces the account's game with the phone's (every row moves, row ids unchanged); `keep: 'account'` keeps the account's. Either way the phone's auth user is then deleted. Answers `{ changed }`; when the phone player is already gone (a repeated call whose first answer was lost) it answers `{ changed: false }` and touches nothing |
| `dev-grant` | For testing, and only with `FITHEON_DEV_GRANT=1` in the functions' environment (`functions/.env.example` sets it); otherwise 400. Tops the player up to 1,000,000 coins and the level that unlocks everything (`DevGrantRequest`: an empty body). Adds a `starter` ledger row with the ref `dev_grant`. Answers `{ coinsDelta }`. Never set the variable on the hosted project |

Every function answers with the envelope from `@fitheon/contract`: `{ ok: true, data }`, or
`{ ok: false, error, message? }`. A rule refusing an action is HTTP 200 with `ok: false`;
400, 401, 405 and 500 are for a bad request, no user session, a method other than POST and
a failure of ours.

### Inputs

`_shared/validate.ts` holds the shape of every request and `parseRequest`, which reads the body
and checks it. A malformed request is 400 `bad_request` with a message naming the wrong fields,
never their values, and writes nothing. `tests/malformed.test.ts` sends such requests to every
function.

| Function | Field | Type and limits |
|---|---|---|
| all | body | a JSON object of at most 262,144 bytes (`MAX_BODY_BYTES`); unknown fields are ignored, so a user id in the body has no effect |
| `sync-workouts` | `workouts` | a list of at most 200 (`MAX_WORKOUTS_PER_SYNC`) |
| | `workouts[].hkUuid`, `sourceBundle`, `title` | text up to 200 characters; the last two may be null |
| | `workouts[].activityType` | text up to 100 characters |
| | `workouts[].startAt`, `endAt` | text up to 64 characters |
| | `workouts[].durationS`, `mets` | a finite number; `mets` may be null |
| | `workouts[].userEntered` | true or false |
| `sync-workouts`, `set-weekly-goal` | `timeZone` | an IANA zone the runtime knows |
| | `devNow` | optional text up to 64 characters; ignored unless the developer clock is on and it is an instant from 2000 to 2099 |
| `set-weekly-goal` | `goal` | a whole number from 1 to 7 |
| `install-machine`, `upgrade-machine`, `swap-machine` | `gymId`, `slotId` | a gym of the catalog; text up to 64 characters |
| `install-machine` | `lineId` or `fromSlotId` | text up to 64 characters, exactly one of them |
| `swap-machine` | `lineId` | text up to 64 characters |
| `set-current-gym` | `gymId` | a gym of the catalog |
| `buy-style`, `set-style` | `gymId`, `styleId` | a gym of the catalog; text up to 64 characters |
| `resolve-login` | `phoneToken`, `keep` | text of 1 to 8192 characters; `phone` or `account` |
| `move-gym`, `delete-account`, `dev-grant` | none | an empty object; anything that is not an object is refused |

No text may contain a NUL character, which Postgres cannot store.

Two kinds of wrong input are not malformed requests:

- **A bad workout.** Well-typed values that make no sense (a negative duration, a start that is not
  a time, a date outside 1970 to 9998) come back from the engine as a workout with the status
  `invalid`, and the rest of the sync goes on.
- **An unknown slot, machine or style.** That is a rule's answer: HTTP 200 with `unknown_slot`,
  `unknown_line` or `unknown_style`.

There is no rate limit per user. A flood of calls cannot earn more, because the rewards are bounded
by the engine's daily cap and by `MAX_WORKOUTS_PER_SYNC`.

`functions/_shared/` holds what all functions use: `withPlayer` (`player.ts`) runs a call in
one transaction with the player's `profiles` row locked (`select … for update`), so two calls
for one player run one after the other. On the player's first call it creates the profile
and the starter state from `initialState()`.

The slot, style and gym functions are one handler, `actionHandler` (`_shared/action.ts`): it checks
the request's shape, calls `applyAction` on the locked player's game and stores the result. A
refusal (`insufficient_coins`, `level_too_low`, `line_locked`, `quality_locked`, `not_owned` and the rest of
`ActionError`) writes nothing. Because the profile row is locked, purchases sent in parallel
run one after the other, so they can never spend more coins than the player has; the
`coins >= 0` check on `profiles` is the backstop.

### The developer clock

The server judges a sync at its own time, so a client cannot move its clock forward to farm
XP. With `FITHEON_DEV_CLOCK=1` in the functions' environment, `sync-workouts` and `set-weekly-goal` use the
request's `devNow` instead: the app's "Next day" button and the backend tests with the
November week need it. `functions/.env.example` sets it, and `npm run functions:serve`
loads that file. On the hosted project it is a secret set with `npx supabase secrets set`;
it must be off before real Apple Health data arrives.

## CLI version 3

The commands work on the local stack unless they are told otherwise. A command
that should reach the hosted project needs `--remote` (for example
`npx supabase db push --remote`) and asks for confirmation first.

## Decisions

Checked on 2026-11-25 with the function `rules-check`, which runs `processWorkouts`
over the November week and a transaction that is rolled back. It answered
`{"coins":1438,"xp":190,"counted":10,"startGym":"garage","tx":"ok"}` on the local
stack (CLI 3.4.0, edge runtime 1.79.5, Deno 2.1.4) and deployed to the hosted
project.

`rules-check` was removed once `sync-workouts` did both; it is in the history of
pull request #80.

### Functions import the rule packages through an import map

Functions import the TypeScript source by name
(`import { processWorkouts } from '@fitheon/engine'`). There is no build step.
One file, `functions/deno.json`, maps the names for all functions. It has two kinds
of entries:

```json
{
  "imports": {
    "postgres": "npm:postgres@3.4.9",
    "@fitheon/engine": "../../packages/engine/src/index.ts",
    "../../packages/engine/src/constants": "../../packages/engine/src/constants.ts"
  }
}
```

The second kind is needed because the packages import each other's files without an
extension (`from './constants'`), which Deno does not resolve. Every function also
needs an entry in `config.jsonc`:

```jsonc
"functions": {
  "sync-workouts": { "import_map": "./functions/deno.json" }
}
```

Both parts are required. The CLI reads the `import_map` setting to know which files
outside `functions/` to mount and upload; without it the worker fails to boot. The
runtime finds the map by its name: the same map in a file called `import_map.json`
was ignored. The deploy command prints "Specifying import_map through flags is no
longer supported" and works anyway.

**When a file is added to a rule package, add it to `functions/deno.json`.** A
missing entry makes every function that reaches the file fail to boot with
`Module not found`.

Rejected:

- `"unstable": ["sloppy-imports"]` with whole folders mapped. The module graph
  builds, but the runtime fails to load the files ("Module not found").
- A `deno.json` in each function's folder, as the Supabase guide recommends. It
  works locally, but repeats the file list in every function.
- Bundling the packages with esbuild. It needs a generated file in the repository
  and a check that it is current. Not tried, because the import map works.
- Writing the extensions in the packages' imports. That changes the rule packages
  for the sake of one consumer.

The runtime strips types without checking them, and the root `npm run typecheck`
does not cover `supabase/`. To type-check a function:

```sh
npx -y deno@2 check --no-lock --config supabase/functions/deno.json supabase/functions/sync-workouts/index.ts
```

### Transactions use postgres.js on a direct connection

```ts
import postgres from 'postgres';

// Created once per worker and reused by its requests.
const sql = postgres(Deno.env.get('SUPABASE_DB_URL') ?? '', { prepare: false, max: 1 });

const result = await sql.begin(async tx => {
  const [row] = await tx`select coins from profiles where id = ${userId} for update`;
  // ... run the rules, write the result
});
```

`SUPABASE_DB_URL` is set by the platform, locally and hosted. `sql.begin` commits
when the callback returns and rolls back when it throws. On the hosted project
`pg_stat_activity` showed the session as `postgres.js`, not as the pooler, so it is a
direct connection. This matters because postgres.js pipelines queries, which the
Supabase docs say does not work with the transaction-mode pooler. Do not point the
functions at port 6543. `prepare: false` follows the Supabase example and is not
required on a direct connection.

The connection uses a database role that bypasses row-level security, so every query
must filter by the user id.

### `verify_jwt` does not prove that a user is signed in

`verify_jwt` is on by default, but the platform also lets a request through when it
carries only the publishable key: on the hosted project `rules-check` answered 200
with the key in `apikey` and no user token. Without any credentials, or with a wrong
token, it answered 401. Each function that acts for a player therefore has to verify
the token itself and take the user id from it: `functions/_shared/auth.ts` does it with
`auth.getClaims` and accepts only a token whose role is `authenticated`.

### A deleted user's token stays valid until it expires

`getClaims` checks a token against the project's signing keys without asking Auth, so
after `delete-account` the old access token still passes it for up to an hour. The first
query of `withPlayer` then fails on the `profiles.id` foreign key to `auth.users`;
`_shared/player.ts` turns that into `UserGone`, which `handle` answers with 401
`unauthenticated` instead of 500. Nothing is created for the deleted user.

### Limits (spec section 13, question 5)

| What | Value | Source |
|---|---|---|
| Database connections | 60, of which 3 reserved for superusers; shared with Auth, the Data API and others | hosted project |
| Connections per worker | 1 (`max: 1`), closed when the worker ends | our setting |
| Worker lifetime | 150 s on the free plan; a worker serves many requests | docs |
| CPU time | 2 s per worker | docs |
| Memory | 256 MB | docs |
| Function size | 20 MB bundled by the CLI, 5 MB bundled on the server | docs |
| Size of `rules-check` | 66 kB | deploy output |
| First call, hosted | 1.4 s | one measurement over a home connection to `eu-west-1` |
| Warm call, hosted | 0.27 s, including the transaction | four measurements |
| First call and warm call, local | 0.2 to 0.35 s and 0.02 s | |

A direct connection is enough while the number of concurrent workers stays well under
the 60 connections. If that stops being true, the next step is a pooler in session
mode or a client without pipelining, not the transaction pooler with postgres.js.

### Free plan (spec section 13, question 6)

| What | Free plan |
|---|---|
| Projects | 2 |
| Database size | 500 MB per project |
| Monthly active users | 50,000 |
| Edge Function calls | 500,000 per month |
| Functions per project | 100 |
| Egress | 5 GB per month |
| Pausing | After 7 days with too little database activity |

The quotas other than projects and database size are shared by the whole
organization. Source: the Supabase docs, "Billing", "Edge Functions limits" and
"Free project pausing", read on 2026-11-25 (pausing again on 2026-12-15).

The docs say "a few user requests to the database each day" are typically enough to
keep a project from being paused; they give no exact number. The workflow
`.github/workflows/keep-awake.yml` calls `ping()` every 6 hours. Supabase emails a
warning about a week before it pauses a project, and GitHub turns the schedule off
after 60 days without activity in the repository.
