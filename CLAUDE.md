# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Fitheon is an iPhone app that turns real workouts (read from Apple Health) into a gym-building game: workouts earn coins and XP, which buy and upgrade machines across four gyms. It is a solo project built in phases; each phase is accepted by the owner before the next is planned.

Read `docs/superpowers/HANDOFF.md` first if it exists. It is git-ignored and local, and holds the current status, the decisions with their reasons, and the next action. The product and technical spec is `dokumentacija/Fitheon-Specification-v2.md` (English). The README and the other files in `dokumentacija/` are in Slovenian; code, comments and commit messages are in English.

## Commands

Node 22, npm workspaces. Install from the repo root only (`npm install`), never inside a workspace.

From the repo root:

```sh
npm test                 # Vitest suites in packages/*, tools/* and apps/mobile/test (no Docker)
npm run typecheck        # tsc over packages/* and tools/* (does NOT cover apps/mobile or supabase/)
npm run november         # scores the real November 2026 week fixture
npm run simulate -- 12   # economy simulation for N weeks (default 52)

npm run art:map          # check apps/mobile/assets/sprites and regenerate src/gym/art.generated.ts; run after every render

npm run db:start         # local Supabase stack in Docker (Docker Desktop must run)
npm run functions:serve  # serve the Edge Functions with supabase/functions/.env.example (dev clock on)
npm run test:backend     # supabase/tests against the running stack; needs both commands above (login codes come from the stack's Mailpit)
npm run db:stop          # stop the stack, data kept
npm run db:reset         # recreate the local database from migrations (deletes local data)

npx vitest run packages/game/test/applyAction.test.ts   # one file
npx vitest run -t "name of the test"                    # one test by name
```

From `apps/mobile`:

```sh
npx expo start      # dev server; the app is tested in Expo Go on an iPhone
npm run lint        # expo lint
npm run typecheck   # tsc for the app; on a fresh clone run `npx expo customize tsconfig.json` once first (generates the git-ignored Expo types)
```

The app reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (the publishable key) from `apps/mobile/.env.local`, which is git-ignored; without them it shows an error screen.

The functions are Deno code; to type-check one: `npx -y deno@2 check --no-lock --config supabase/functions/deno.json supabase/functions/sync-workouts/index.ts`.

CI (`.github/workflows/ci.yml`) has two jobs. "Typecheck and test": root typecheck, `npm test`, then lint, typecheck and an iOS export of the app. "Backend tests": `deno lint` and `deno check` of the functions, a local Supabase stack, a call to every function expecting its own 401 envelope, and `npm run test:backend`.

**Vitest quirk on this machine:** Vitest fails with "failed to find the current suite" when the shell's working directory has a lowercase drive letter (`c:\Code\Fitheon`). Re-enter the folder with an uppercase letter (`cd C:\Code\Fitheon`) and run again.

## Architecture

All game rules live in three shared TypeScript packages so that the app, the Edge Functions and the tests run the same code. Rules never belong in `apps/mobile`.

```
engine   <-  game  <-  contract  <-  apps/mobile, supabase/functions
catalog  <-  game
engine, game  <-  tools/sim
```

- **`packages/engine`**: turns workouts into coins and XP. The entry point is `processWorkouts(input)`, a pure function: it takes `now`, a time zone, the already-processed `history` and the `incoming` raw workouts, and returns every incoming workout with a status (`counted`, `below_min`, `daily_cap`, `overlap`, `user_entered`, `invalid`), coins, XP and any weekly bonuses. Bad workout data never throws, it comes back as `invalid`; only a bad `now` or time zone throws. Tunable numbers are in `constants.ts`; levels are derived from XP in `levels.ts`. The real-data fixture is exported as `@fitheon/engine/fixtures/november2026`.
- **`packages/catalog`**: static data and prices: the four gyms with their slots and styles, the machine lines, the four quality tiers, and the pricing functions. No state.
- **`packages/game`**: the player's `GameState` and `applyAction(state, action)`, a pure reducer that returns `{ ok: true, state, coinsDelta }` or `{ ok: false, error }` with a typed `ActionError`. `slotView` computes what a slot screen shows (what can be bought, upgraded or brought over, and why something is blocked) from the same helpers, so UI and rules cannot disagree.
- **`packages/contract`**: the database row shapes, the mapping between rows and `GameState` (`brought_from uuid` maps through `broughtFromKey`), and the request and response types and envelope of the Edge Functions. No rules.
- **`tools/sim`**: runs simulated player profiles through engine and game to check the economy (`npm run simulate`) and scores the November fixture (`npm run november`).

The packages are consumed as TypeScript source: each `package.json` `exports` points at `./src/index.ts`, there is no build step and no `dist`. Cross-package imports use the `@fitheon/*` names, never relative paths. Type checking is strict with `noUncheckedIndexedAccess`.

**`apps/mobile`** is an Expo SDK 58 app using Expo Router (routes in `src/app/`, `@/` maps to `src/`), styled with NativeWind. The player's state comes from the server: `src/server/` signs in anonymously, reads the rows into one TanStack Query snapshot and calls the Edge Functions; after every call the snapshot is refetched, the app never changes it itself. It uses the rule packages only to show things (`slotView`, selectors). The gym view stacks rendered layers and sprites from `assets/sprites/` (made in Blender, see `art/README.md`): `tools/art` checks them and writes `src/gym/art.generated.ts`, and the pure `src/gym/sceneLayers.ts` places them. Workouts come from `phoneHealth` (`src/health/`): the mock everywhere except the Android build, where Metro picks `phoneHealth.android.ts`, which reads Health Connect (in Expo Go on Android it falls back to the mock). `react-native-health-connect` stays on 5.x until the Expo SDK has React Native 0.89. `src/server/OpenSync.tsx` syncs them when the app opens or returns to the foreground, and opens `/welcome-back` once for what was new. Email login (an optional account with a 6-digit code, spec 7.3) is `src/server/login.ts` and `account.ts` with the `/account` screen; a known email logs in on a second, in-memory client until the player has chosen a gym. The developer clock offset is device-local (Zustand + AsyncStorage). `apps/mobile/AGENTS.md` has the Expo rules; the important ones: check the versioned Expo docs before using any Expo API, add packages with `npx expo install`, and never create `ios/` or `android/` by hand.

**`supabase/`** is the backend; `supabase/README.md` documents it and its decisions. `migrations/` holds the schema and RLS: the `authenticated` role may only `select` its own rows, so the app cannot write. `functions/` holds `sync-workouts`, `install-machine`, `upgrade-machine`, `swap-machine`, `move-gym`, `set-current-gym`, `buy-style`, `set-style`, `set-weekly-goal`, `delete-account`, `resolve-login` and `dev-grant` (testing only, needs `FITHEON_DEV_GRANT=1`); the seven slot, gym and style actions share `actionHandler` in `_shared/action.ts`, and every game call runs in `withPlayer` (one postgres.js transaction with the player's `profiles` row locked); `delete-account` and `resolve-login` (email login: keeps the phone's or the account's gym, verifying a token for each) do not. Functions import the rule packages through the one import map `functions/deno.json`: **every new file in a rule package needs an entry there**, and every new function an entry in `config.jsonc` and in the CI "Call every function" step. `tests/` are the backend tests. The developer clock (`devNow`) is honoured only when the functions run with `FITHEON_DEV_CLOCK=1`.

## Constraints that shape the work

- Development is on Windows with no Mac, and there is no paid Apple Developer account yet. That rules out local iOS builds and development builds, so the app must keep working in Expo Go.
- Expo Go cannot read Apple Health or Health Connect. Until the HealthKit phase, the app uses mock workouts on the iPhone; only the Android APK reads real ones.
- Changes to rules or to earlier design decisions are discussed with the owner before they are made, and the spec is updated with them.
