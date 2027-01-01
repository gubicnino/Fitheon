# Fitheon — Product & Technical Specification (v2)

> Written 2026-11-12. Replaces `Fitheon-Specification-v1.md`.
> Updated 2026-11-16: the machine list, slots without categories, and the art
> pipeline (sections 4 and 9, issue #57).
>
> **[Decided]** = agreed explicitly in discussion.
> **[Proposed]** = a default chosen while writing this spec; change freely.
> All numbers (prices, thresholds, level gates) are starting values for
> balancing, not final.

---

## 1. Intent

Fitheon turns real-world training into a gym-building game. Workouts are read
automatically from Apple Health. Each workout earns **coins** and **XP**.
Coins buy and upgrade machines; XP raises the player's **level**, which
unlocks machines, quality tiers and, eventually, the next, bigger gym.

The workout is the gameplay. The app is a fast reward dispenser: open it after
training, see what you earned, spend it in under a minute, and see your gym
visibly improve.

### Goals

- Every workout affords something: there is always a next thing to buy.
- No extra work for the user: no manual logging.
- Usable without an Apple Watch (any app that writes workouts to Apple Health).
- Buildable and maintainable by one developer, on Windows, without a Mac.

### Non-goals (v1)

- Social features, leaderboards, friends.
- An Android store release. The Android build is a test build: it is installed
  from an APK and reads real workouts from Health Connect (7.2).
- Premium currency or monetisation.
- Free-form gym building (grid, drag and drop). This was the v1 design and was
  dropped deliberately; see section 12.
- Strong anti-cheat. Rewards are bounded, not verified.

### Anti-goals

- Punishing the user: no streaks to lose, no penalties, nothing is ever taken
  away.
- Asking the user to spend long sessions in the app.
- Rewarding workout-splitting or junk sessions over real training.

---

## 2. Core loop

```
Train (any app or device that writes workouts to Apple Health)
  -> Fitheon syncs new workouts (in background, or when opened)
  -> Server calculates coins + XP
  -> Notification / welcome-back summary
  -> Spend coins: fill a slot, upgrade a machine, restyle the gym
  -> Level up: new machines and quality tiers unlock
  -> Reach the level gate + pay coins: move into the next gym
```

---

## 3. Economy

### 3.1 Qualifying workout rules

| Rule | Value | Status |
|---|---|---|
| Minimum duration | 10 min | Decided |
| Counted minutes per local day | max 120, across all workouts | Decided |
| Manually entered workouts (HealthKit "user entered" flag) | rejected | Decided |
| Overlap | a workout overlapping an already-counted one by more than 50% of the shorter earns nothing; within one sync batch the longer wins | Proposed |
| Sanity checks | end time not in the future; duration ≤ end − start; start not older than 14 days at sync time | Proposed |
| Rewards are final | a late-arriving or deleted workout never claws back earlier rewards | Decided |
| Local day / week | from the device time zone reported at sync; week is Monday–Sunday | Proposed |

Workouts are processed in start-time order. If a workout would exceed the
daily 120 minutes, only the remaining minutes are counted.

### 3.2 Coins

```
coins = round(counted_minutes × multiplier × BASE_RATE)      BASE_RATE = 2
multiplier = max(type_base, intensity_band)                  [Decided]
```

Intensity can only add, never subtract. Users without heart-rate data simply
get the type base.

**Type base**

| Workout types | Base |
|---|---|
| Traditional / functional strength, core, HIIT, cross training | 1.25 |
| Running, rowing, swimming | 1.25 |
| Cycling, hiking, elliptical, sports, anything unlisted | 1.0 |
| Walking, yoga, pilates, flexibility, mind & body | 0.75 |

**Intensity band** (only when METs are available)

| METs | Band |
|---|---|
| < 3 | 0.75 |
| 3–6 | 1.0 |
| 6–8 | 1.25 |
| ≥ 8 | 1.5 |

METs come from `HKAverageMETs` only. If it is absent there is no band and the
type base applies. METs are **not** derived from energy burned: in the real
exports, energy divided by time and body mass does not reproduce the recorded
METs (the implied body mass ranges from 51 to 94 kg across four workouts), so
a derived value would be noise. This also means Fitheon never reads body
mass. [Proposed]

### 3.3 XP and the weekly goal [Decided]

| Source | XP |
|---|---|
| First counted workout of a local day | +20 [value Proposed] |
| Weekly goal reached | +50, once per week, awarded instantly |

- The weekly goal is a number of **active days** per week, 1–7, chosen in
  onboarding (default 3).
- Changing the goal applies from the next Monday. The current week and the two
  weeks before it, for which workouts can still arrive (3.1), keep the goal
  they had, so a lower goal never pays a bonus early. A player without any
  workouts gets the new goal at once; this is how the onboarding choice counts
  for the first week.
- XP is never spent or lost. Missing a week has no penalty. No streaks.

XP rewards consistency (narrow range: about 110 per week for a typical user,
190 for someone training daily). Coins reward volume (wide range).

### 3.4 Levels [Proposed]

XP needed to go from level *n* to *n+1* is `10 + 10n`, capped at 110.

| Level | Total XP | | Level | Total XP |
|---|---|---|---|---|
| 2 | 20 | | 7 | 270 |
| 3 | 50 | | 8 | 350 |
| 4 | 90 | | 9 | 440 |
| 5 | 140 | | 10 | 540 |
| 6 | 200 | | 10 + k | 540 + 110k |

The first workout always gives a level-up. A typical user gains several levels
in the first two weeks and about one per week after level 10.

### 3.5 First install [Decided]

- Workouts from the last 7 days are imported and rewarded normally.
- Starter state: Garage gym, default floor and wall, a free Dumbbell rack
  already installed in the first slot (`garage.1`).

### 3.6 Worked example (real data, 1–8 Nov 2026)

This is the reward-engine test fixture.

| Date | Activity | Min | METs | Mult | Coins | XP | Status |
|---|---|---|---|---|---|---|---|
| 11-01 | Traditional Strength | 74.6 | 3.76 | 1.25 | 187 | 20 | counted |
| 11-02 | Walking | 32.8 | 4.28 | 1.0 | 66 | 20 | counted |
| 11-02 | Traditional Strength | 70.7 | 3.88 | 1.25 | 177 | 0 | counted |
| 11-02 | Cycling | 7.6 | 9.82 | — | 0 | 0 | below minimum |
| 11-03 | Traditional Strength | 62.5 | 5.62 | 1.25 | 156 | 20 | counted |
| 11-04 | Traditional Strength | 76.5 | 4.77 | 1.25 | 191 | 20 | counted |
| 11-04 | Cycling | 8.3 | 10.46 | — | 0 | 0 | below minimum |
| 11-05 | Functional Strength | 79.2 | 5.88 | 1.25 | 198 | 20 | counted |
| 11-06 | Traditional Strength | 74.2 | 4.04 | 1.25 | 186 | 20 | counted |
| 11-06 | Walking | 12.7 | 8.77 | 1.5 | 38 | 0 | counted |
| 11-08 | Traditional Strength | 72.5 | 2.88 | 1.25 | 181 | 20 | counted |
| 11-08 | Walking | 29.2 | 4.20 | 1.0 | 58 | 0 | counted |

Totals: **1,438 coins**, 140 XP from 7 active days, +50 weekly bonus =
**190 XP**. This is a heavy week. A typical user (three 50-minute strength
sessions) earns about 375 coins and 110 XP.

---

## 4. Gyms, slots and machines

### 4.1 Structure [Decided]

- The player progresses through a series of separate gyms, each bigger.
- Each gym has **fixed slots**. The layout is preset. Slots have no
  categories and there are no zones. [Decided]
- The player **chooses** which machine goes in each slot: any machine and any
  decor item can go in any slot. [Decided]
- **Duplicates are allowed:** the same machine can stand in several slots of
  one gym. Each copy is bought and upgraded on its own. [Decided]
- Machines are **upgraded** with coins through quality tiers.
- Each gym **caps** machine quality. Higher tiers exist only in later gyms.
- Machines and quality tiers are also **locked behind player levels**.
- Moving to the next gym needs a player level and a coin payment. A fully
  upgraded current gym is not required.
- On arrival in a new gym, machines from the previous gym can be **brought
  over as copies**, keeping their quality, for free. The previous gym stays
  exactly as it was.
- Each gym has its own purchasable floor and wall styles.

### 4.2 Gyms [Proposed]

| # | Gym | Level gate | Move-in cost | Quality cap | Slots |
|---|---|---|---|---|---|
| 1 | Garage | 1 | free | Basic | 5 |
| 2 | Neighbourhood gym | 6 | 500 | Standard | 9 |
| 3 | Commercial gym | 16 | 2,000 | Commercial | 15 |
| 4 | Elite club | 30 | 5,000 | Elite | 22 |

Expected arrival for a typical user: Neighbourhood about week 2, Commercial
about week 11, Elite about week 25. More gyms can be appended later without
changing the model.

**Slots** [Decided]: each gym has the number of slots in the table above, and
every slot accepts every machine and decor item. Slot ids are the gym id and a
number from 1:

| Gym | Slots | Slot ids |
|---|---|---|
| Garage | 5 | `garage.1` … `garage.5` (the starter is in `garage.1`) |
| Neighbourhood | 9 | `neighbourhood.1` … `neighbourhood.9` |
| Commercial | 15 | `commercial.1` … `commercial.15` |
| Elite | 22 | `elite.1` … `elite.22` |

### 4.3 Quality tiers [Proposed]

| Tier | Name | Gym cap from | Player level | Upgrade step price |
|---|---|---|---|---|
| Q1 | Basic | Garage | 1 | 100 |
| Q2 | Standard | Neighbourhood | 7 | 300 |
| Q3 | Commercial | Commercial gym | 18 | 800 |
| Q4 | Elite | Elite club | 32 | 1,500 |

- A tier is available when both the gym cap and the player level allow it.
- Step price is multiplied by the machine's size class (×0.5, ×1, ×1.5).
- Installing a new machine costs the step price of its starting tier.
- A quality tier normally changes the colour and the base under the machine
  (section 9). A few machines also change model [Decided]:
  - Bench press: a lay-down chest press machine at Elite.
  - Dumbbell rack: holds more dumbbells at every tier.
  - Calisthenics bar: a single bar at Basic and Standard, a station with more
    bars at Commercial, a full cube rig at Elite.
- Tiers must look clearly different at phone size: bold colour and material
  changes rather than fine detail.

### 4.4 Machine lines [Decided]

Seventeen machines, in the order they are offered. Each starts at the tier
shown and can be upgraded up to Elite, within each gym's cap. The list was
decided with the art (section 9, `art/README.md`); the unlock levels and size
classes are starting values that the balance pass may move.

| Line | Starts at | Unlock level | Size class |
|---|---|---|---|
| Dumbbell rack (free starter) | Q1 | 1 | ×1 |
| Adjustable bench | Q1 | 1 | ×0.5 |
| Bench press | Q1 | 1 | ×1 |
| Exercise bike | Q1 | 2 | ×1 |
| Squat rack | Q1 | 3 | ×1 |
| Calisthenics bar | Q1 | 4 | ×1 |
| Treadmill | Q2 | 7 | ×1.5 |
| Leg extension | Q2 | 8 | ×1 |
| Leg curl | Q2 | 9 | ×1 |
| Pec deck | Q2 | 10 | ×1.5 |
| Rowing machine | Q2 | 11 | ×1 |
| Cable machine | Q2 | 12 | ×1.5 |
| Leg press | Q2 | 13 | ×1.5 |
| Smith machine | Q2 | 14 | ×1.5 |
| Hack squat | Q2 | 15 | ×1.5 |
| Stair master | Q3 | 18 | ×1.5 |
| Pendulum squat | Q3 | 20 | ×1.5 |

No machine unlocks before its starting tier's player level (section 4.3).

**Decor** (single quality, flat price, unlocks at level 6, fits any slot):
Plant 150, Wall TV 400, Sofa 500, Lockers 600, Reception desk 800.

**Floor and wall styles:** three of each per gym. One is the default; the
other two cost coins (roughly 300–1,500, rising with the gym). Owned styles
switch freely.

### 4.5 Slot rules

- **Choose** [Decided]: an empty slot lists every machine and decor item the
  player has unlocked, including ones that already stand in other slots; the
  locked ones show the level they need. Buying one installs it. The same
  machine cannot be bought twice for one slot.
- **Bring over** [Decided]: in a new gym, an empty slot also lists every
  machine installed in the previous gym that has not been brought over yet.
  Bringing one is free and keeps its quality. Each previous-gym machine (one
  per slot it stands in) can be brought over once, into one slot.
- **Upgrade:** pay the step price to raise the installed machine one tier.
- **Swap** [Proposed]: replacing a machine never loses it. The old machine is
  stored for that slot at its quality, and swapping back is free. There is no
  selling and no inventory screen.
- **Old gyms** [Proposed]: remain visitable and remain editable, so players
  can go back and finish them. They are never altered by moving on.

### 4.6 Balance approach

Balancing is deferred until the game is playable. [Decided] Heavy trainers
earn about four times the coins of typical users but only
about 1.7 times the XP. Typical users will be coin-limited; heavy users will
be level-limited. A small **economy simulator** (a script that replays weeks
of typical and heavy training against the catalog) is part of the project and
is how prices and gates get tuned.

---

## 5. Screens

| Screen | Content |
|---|---|
| Onboarding | Welcome → Apple Health permission (phase 2) → weekly goal picker → 7-day import summary → gym |
| Setup guide | Shown when the first import finds no workouts: how to enable writing to Apple Health in Strong, Hevy, Strava and similar apps [Decided] |
| Gym (home) | The current gym as a fixed isometric picture. Header: coins, level and XP bar, weekly goal progress. Empty slots are visibly marked. A highlighted "Move to next gym" action when the gate is reached |
| Slot sheet | Opens on tapping a slot: choose, bring over, upgrade, swap. Locked options show the level they need |
| Style sheet | Floor and wall styles for the current gym |
| Gyms | The chain of all gyms: the ones owned, the next one with its requirements, and the later ones with their level and price |
| Welcome-back summary | Shown when new rewards exist: workouts, coins, XP, level-ups, new unlocks |
| Activity | Synced workouts with title (when the source app provides one), duration, multiplier, coins, XP. Uncounted ones are greyed with the reason |
| Settings | Weekly goal (applies next Monday), sync now, account, delete account |

There is no edit mode, no inventory and no separate shop.

---

## 6. Notifications [Decided]

- HealthKit background delivery wakes the app when a workout is saved. The
  app syncs and posts a local notification, worded as already earned:
  "Strength, 74 min: +187 coins".
- iOS controls the timing and delivers nothing while the phone is locked.
  Sync on app open remains the fallback.
- Notification permission is requested after the first reward, not during
  onboarding.
- Requires a custom build, so this is phase 2 (section 10).

---

## 7. Architecture

```
┌──────────── iPhone ─────────────┐        ┌────────── Supabase ───────────┐
│ Expo app (React Native, TS)     │        │ Auth (anonymous, later Apple) │
│  - HealthSource interface       │ HTTPS  │ Postgres (+ RLS, read-only    │
│      mock | HealthKit           │ ─────► │   for the client)             │
│  - Layered-image gym view       │        │ Edge Functions (all writes)   │
│  - Supabase JS client (reads)   │        │                               │
└─────────────────────────────────┘        └───────────────────────────────┘
        shared TypeScript packages: reward engine, catalog
```

| Layer | Choice | Status |
|---|---|---|
| Mobile | Expo (React Native, TypeScript), Expo Router | Decided |
| Backend | Supabase: Auth, Postgres, Edge Functions | Decided |
| Health | Behind a `HealthSource` interface. Mock implementation first; HealthKit via `@kingstinct/react-native-healthkit`, to be confirmed by research during planning. The Android build reads Health Connect via `react-native-health-connect` 5.x | Decided |
| Gym rendering | Pre-rendered images layered in fixed order (floor, walls, slots back to front) with tappable slot areas. No game engine, no Skia | Proposed |
| State | TanStack Query for server state; minimal local state (only the developer clock offset) | Decided |
| Reward engine | Pure TypeScript package, used by Edge Functions, tests and the simulator | Decided |
| Catalog | Gyms, slots, machines, prices and level gates as a shared TypeScript package, not database tables | Proposed |
| Contract | `packages/contract`: the database row shapes, the mapping between rows and the game state, and the request and response types of the Edge Functions, shared by the app and the functions. No rules | Decided |

### 7.1 Write rule [Decided]

The app reads its own rows directly (row-level security, select only). It
never writes tables. Every change goes through an Edge Function.

Edge Functions run each operation in a single database transaction over a
direct Postgres connection, locking the user's profile row first so that
concurrent calls for one user are serialised. [Decided: postgres.js on the
direct connection `SUPABASE_DB_URL`, not the transaction pooler, whose mode
does not support postgres.js pipelining. Details in `supabase/README.md`]

| Function | Purpose |
|---|---|
| `sync-workouts` | Ingest workouts, apply rules, award coins and XP, weekly bonus, level-ups. Idempotent: safe to call twice |
| `install-machine` | Buy or bring over a machine into a slot |
| `upgrade-machine` | Raise the installed machine one tier |
| `swap-machine` | Switch a slot to another owned or new machine |
| `buy-style` / `set-style` | Buy or switch a floor or wall style |
| `move-gym` | Check level and coins, unlock the next gym |
| `set-current-gym` | Switch to a gym the player already owns |
| `set-weekly-goal` | Change the weekly goal from next Monday: fix the goal of the weeks still open in `weekly_progress`, then store the new one in `profiles.weekly_goal` |
| `delete-account` | Remove the user and all data |
| `resolve-login` | End a login to an account that already has a gym: keep the phone's gym or the account's (7.3) |

### 7.2 Sync [Decided]

- The client uses HealthKit **anchored queries**, so workouts that reach the
  phone late are still picked up. The anchor is stored on the device.
- The same endpoint serves background and foreground sync.
- The client sends only what the engine needs: HealthKit UUID, activity type,
  start, end, duration, `HKAverageMETs` if present, source app identifier,
  the user-entered flag, the device time zone, and the workout title
  (`HKWorkoutBrandName`, e.g. Strong's "Chest Triceps Rame") for display.
- `HKTimeZone` is not reliable: Apple Watch workouts carry it, Strong
  workouts do not. The device time zone at sync is used for all workouts.
- Health data contains only a summary per workout. Exercises, sets, reps and
  weights are not available, so rewards can never depend on them.
- The server judges every sync at its own time, never the client's. For
  development only, a server started with `FITHEON_DEV_CLOCK=1` accepts a
  `devNow` from the client instead, so mock days can be skipped; it is off
  wherever real Apple Health data arrives.

**Android build (Health Connect).** It reads the exercise sessions of the
import window on every foreground sync; there are no anchored queries and no
background sync. The Health Connect record id takes the place of the HealthKit
UUID, exercise types are mapped to the HealthKit names of section 3, and a
session recorded as a manual entry counts as user entered. Health Connect has
no METs, so the type base always applies, and no time without pauses, so the
duration is the whole span. Without permission the player can still play; the
setup guide and "Sync now" ask again.

### 7.3 Sign-in

- **Start:** Supabase anonymous sign-in, created silently on first launch. No
  login is ever needed to play.
- **Email account (optional) [Decided]:** the player can save their gym to an
  account with an email and a 6-digit code sent to it. There are no
  passwords. Settings always offers "Save your progress / Log in"; with an
  account it shows the email and "Log out". Logging out ends the session on
  this phone only and returns to a first launch; the gym stays in the account.
  - A new email is attached to the current anonymous player, so the player id
    and the gym stay the same.
  - A known email logs in to its account. The phone's own session is untouched
    until the player has chosen, so closing the app midway loses nothing.
  - A popup on the gym screen suggests saving 3 days after the profile was
    created (by the app's clock); "Not now" hides it for 7 days. It never shows
    to a player with an account.
  - Emails go out over SMTP configured in the Supabase dashboard; the password
    is never in the repository or the app.
- **Two gyms on one login [Decided]:** when a known email logs in on a phone
  whose anonymous player also has progress, the player sees both gyms (gym,
  level, coins, machines, counted workouts, last workout) and keeps one; the
  other is deleted for good, after a second confirmation that names it. If one
  side has nothing to lose (no game, or only the starter state), there is no
  question and that side is dropped. Gyms and coins are never merged, so
  logging in cannot earn anything. `resolve-login` carries out the choice in
  one transaction; it needs a valid session of both players, the account must
  be a saved account and the phone's player anonymous, and a repeated call
  changes nothing.
- **Later:** Sign in with Apple, linked to the same account. It needs the paid
  developer account. Google sign-in and changing an account's email are not
  planned.

### 7.4 Operations

- Supabase free projects pause after about a week without activity. A
  scheduled ping (GitHub Actions cron, every 6 hours) calls the database
  function `ping()` to keep the project awake. [Decided]

---

## 8. Data model (Postgres)

```sql
profiles (
  id uuid pk references auth.users,
  coins int not null default 0,          -- cached; ledger is the source of truth
  xp int not null default 0,             -- cached
  level int not null default 1,          -- cached
  weekly_goal int not null check (weekly_goal between 1 and 7),
  pending_weekly_goal int,               -- unused: a goal is pending when weekly_goal
                                         -- differs from this week's fixed goal
  current_gym text not null default 'garage',
  last_summary_seen_at timestamptz,
  created_at timestamptz default now()
)

workouts (
  id uuid pk,
  user_id uuid references profiles,
  hk_uuid text not null,
  activity_type text, source_bundle text,
  title text,                            -- HKWorkoutBrandName, if any
  start_at timestamptz, end_at timestamptz,
  duration_s numeric,
  mets numeric,                          -- HKAverageMETs, null if absent
  user_entered bool not null default false,
  local_date date, week_start date,      -- null only when status is invalid
  counted_minutes numeric default 0,
  multiplier numeric,
  status text,          -- counted | below_min | daily_cap | overlap | user_entered | invalid
  coins_awarded int default 0,
  xp_awarded int default 0,
  unique (user_id, hk_uuid)
)

ledger (                -- append-only
  id bigserial pk,
  user_id uuid references profiles,
  kind text,            -- workout | weekly_bonus | install | upgrade | style | move_gym | starter
  coins_delta int default 0,
  xp_delta int default 0,
  ref text,
  created_at timestamptz default now()
)

weekly_progress (
  user_id uuid, week_start date,
  goal int, active_days int default 0,
  bonus_awarded_at timestamptz,
  primary key (user_id, week_start)
)

user_gyms (
  user_id uuid, gym_id text,
  floor_style text, wall_style text,
  unlocked_at timestamptz default now(),
  primary key (user_id, gym_id)
)

user_machines (         -- every machine owned in a slot, installed or stored
  id uuid pk,
  user_id uuid, gym_id text, slot_id text,
  machine_id text, quality int,
  installed bool not null,
  brought_from uuid,    -- source machine in the previous gym, if copied
  unique (user_id, gym_id, slot_id, machine_id)
)                       -- plus: at most one installed row per (user, gym, slot)

user_styles (
  user_id uuid, gym_id text, style_id text,
  primary key (user_id, gym_id, style_id)
)
```

The database also enforces what must never happen: coins and XP below zero,
a quality outside 1 to 4, a goal outside 1 to 7, an unknown workout status or
ledger kind. Every table cascades from `profiles`. The client role may only
`select` its own rows (RLS); there are no write policies.

Health data is stored at the minimum needed: no energy, body mass or heart
rate is kept on the server.

---

## 9. Art pipeline

- **Source** [Decided]: the free "VNB Low Poly Gym Set" (3D, FBX), licensed
  CC BY 4.0: commercial use is allowed, credit is required (the README credits
  VNB), reselling or republishing the models is forbidden. The pack is
  committed in `art/pack/`.
- **Our own models** [Decided]: the machines the pack lacks (leg extension,
  leg curl, hack squat, leg press, stair master, pendulum squat), the Elite
  models (lay-down chest press, calisthenics cube rig) and the four dumbbell
  racks were built for the project by script, in the pack's style
  (`art/README.md`).
- **Sprites:** a Blender script renders each machine at each quality from one
  fixed camera, with transparent background. The camera is true isometric and
  orthographic [Decided]. Sprites are rendered at 150 pixels per metre, rooms
  1300 pixels wide.
- **Quality tiers** [Decided]: the pack colours every model from a small
  palette image. The tiers use four palettes of the project's own (the pack's
  palettes differ only in the pad colour) and a base under the machine: Basic
  bare grey steel, no base; Standard dark frame, blue pads, rubber mat;
  Commercial light frame, orange, raised platform; Elite matte black and
  purple, lit platform. A few machines also change model (section 4.3).
- **Gyms:** each gym is a Blender scene defining slot positions. Floors and
  walls are simple textured surfaces made for the project and rendered as
  separate layers per style.
- Many pack models ship in parts and are assembled by script. Preview sheets
  of every machine in every tier are in `art/version1/previews/`.

---

## 10. Development phases

Constraints: Windows only, no Mac, an iPhone for testing, no paid Apple
Developer account yet.

**Phase 1 — Expo Go, no cost**
- Repository, shared packages, reward engine with the fixture, simulator.
- Supabase schema, Edge Functions, anonymous sign-in, optional email account
  (7.3).
- The full game: gyms, slots, upgrades, styles, levels, summary, activity.
- Workouts come from the mock `HealthSource` (the November fixture plus
  generated weeks).
- Art pipeline and assets.

**Phase 2 — after buying the Apple Developer account**
- Custom build through Expo's cloud build service.
- Real HealthKit reading with anchored queries.
- Background delivery and notifications.
- Sign in with Apple, linked to the anonymous account.
- Setup guide verified against what Strong and similar apps really write.

Accepted risk: the HealthKit integration is tested last. Buying the account
earlier removes that risk.

---

## 11. Testing

- **Reward engine unit tests:** minimum duration, daily minute cap and partial
  counting, overlap, type base and intensity bands, XP once per day, weekly
  bonus timing, level thresholds. The section 3.6 table is a fixture with
  expected totals.
- **Catalog validation tests:** slot ids are the gym id and a number from 1;
  every gym has a machine to buy at its gate level; no machine unlocks before
  its starting tier is available; prices and gates are consistent.
- **Economy simulator:** weeks-to-reach figures for typical and heavy users.
- **Edge Function tests** against a local Supabase instance (Docker).
- **CI:** type check, lint and tests on every push.

---

## 12. Future ideas (not in v1)

- **Mirror gym:** zones grow from the matching kind of training.
- **Delivery crates:** each workout delivers a random item, with a
  collection book.
- **Built-in workout timer** for users with no logging app (runs in real
  time, writes to Apple Health).
- Friends, visiting gyms, leaderboards; with them, App Attest and
  source-based reward weighting.
- More gyms and machine lines.
- Free-placement sandbox mode.
- A full Android release (store, background sync, intensity from heart rate).

---

## 13. Open questions for planning

1. Confirm `@kingstinct/react-native-healthkit`: maintenance, anchored
   queries, background delivery, Expo support.
2. What do Strong, Hevy and Strava write to Apple Health **without a Watch**?
   The real Strong export was recorded through Strong's Apple Watch app, so
   it includes METs and energy. Per Strong's described behaviour, phone-only
   logging writes workout type, start, end, duration and an estimated active
   energy, which is everything the type-base formula needs; no METs are
   expected, so no intensity band. Confirm on a device in phase 2, and check
   Hevy and Strava the same way.
3. Can the iPhone Fitness app record workouts without a Watch?
4. Linking a Supabase anonymous account to Sign in with Apple.
5. Direct Postgres transactions from Edge Functions: connection approach and
   limits.
6. Current Supabase free-tier limits.
