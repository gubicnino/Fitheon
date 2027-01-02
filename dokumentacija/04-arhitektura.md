# Arhitektura

Dokument opisuje zgradbo sistema Fitheon, podatkovni model in uporabljene
tehnologije.

Vir: [Fitheon-Specification-v2.md](Fitheon-Specification-v2.md), poglavji 7
in 8. Dokument opisuje stanje januarja 2027; kar še ni izvedeno, je posebej
označeno.

## 1. Arhitekturni diagram

```mermaid
flowchart LR
    AH["Apple Health<br/>(še ni povezan)"]
    HC["Health Connect<br/>(treningi, Android)"]
    MH["Testni treningi<br/>(Expo Go)"]
    APP["Mobilna aplikacija<br/>Expo / React Native"]
    EF["Edge Functions<br/>(vsa pisanja)"]
    DB[("Postgres<br/>baza podatkov")]

    AH -.->|načrtovano| APP
    HC -->|branje treningov| APP
    MH --> APP
    APP -->|zahteve za spremembe| EF
    EF -->|transakcije| DB
    DB -->|branje lastnih podatkov| APP

    subgraph SB["Supabase"]
        EF
        DB
    end
```

Sistem ima tri dele:

- **Vir treningov** je zdravstvena shramba telefona, v katero pišejo ura in
  aplikacije, kot so Strong, Hevy in Strava. Zasloni jo berejo prek enega
  vmesnika, `PhoneHealth`, ki ima dve izvedbi:
  - v različici za Android (APK) **Health Connect**, iz katerega pridejo pravi
    treningi;
  - v Expo Go, torej tudi na iPhonu, **testni treningi**, shranjeni na napravi.
    Expo Go do zdravstvenih podatkov ne more dostopati. Branje iz Apple Health še
    ni izvedeno, ker zahteva plačljiv račun Apple Developer.
- **Mobilna aplikacija** ob odprtju prebere nove treninge, jih pošlje strežniku
  in prikazuje fitnes.
- **Supabase** je zaledje: avtentikacija, baza Postgres in funkcije Edge
  Functions, ki izvajajo pravila igre.

### Pravilo pisanja

Aplikacija svoje podatke iz baze **bere neposredno**, vendar jih **nikoli ne
piše**. Vsaka sprememba (sinhronizacija treningov, nakup, nadgradnja, selitev)
gre skozi funkcijo Edge Function, ki pravila preveri na strežniku in spremembo
izvede v eni transakciji. Tako uporabnik ne more sam spremeniti stanja
kovancev ali ravni. Varnost na ravni vrstic (RLS) zagotavlja, da vsak
uporabnik vidi le svoje podatke.

### Skupna pravila igre

Pravila za nagrade ter katalog fitnesov, naprav in cen so v skupnih paketih
TypeScript. Ista koda teče v funkcijah Edge Functions, v aplikaciji, v testih
in v simulatorju ekonomije, zato se izračun nagrad nikjer ne podvaja. Paketi
se uporabljajo kot izvorna koda TypeScript, brez koraka gradnje; funkcije jih
uvozijo prek uvozne mape `supabase/functions/deno.json`.

```
engine   <-  game  <-  contract  <-  apps/mobile, supabase/functions
catalog  <-  game
engine, game  <-  tools/sim
```

| Paket | Namen |
|---|---|
| `packages/engine` | Pretvori treninge v kovance in XP |
| `packages/catalog` | Fitnesi, mesta, naprave, slogi in cene |
| `packages/game` | Stanje igre in dejanja igralca |
| `packages/contract` | Oblike vrstic v bazi, pretvorba med vrsticami in stanjem igre ter zahteve in odgovori funkcij. Brez pravil; uporabljata ga aplikacija in funkcije |
| `tools/art` | Preverjanje izrisanih slik in njihova povezava z aplikacijo |
| `tools/sim` | Simulator ekonomije in orodje za ukazno vrstico |
| `apps/mobile` | Mobilna aplikacija (Expo). Pravila uporablja le za prikaz (npr. kaj je na mestu mogoče kupiti); vsako spremembo pošlje funkciji |
| `supabase` | Migracije s shemo in RLS, strežniške funkcije in njihovi testi |

### Strežniške funkcije

| Funkcija | Namen | Stanje |
|---|---|---|
| `sync-workouts` | Sprejme treninge, uporabi pravila, dodeli kovance, XP, tedenski bonus in ravni. Ponovni klic istega treninga ne nagradi dvakrat. | Izvedeno |
| `install-machine` | Nakup naprave za mesto; naprava, ki je bila tam, se shrani | Izvedeno |
| `upgrade-machine` | Dvig postavljene naprave za eno kakovostno stopnjo | Izvedeno |
| `swap-machine` | Postavi napravo, ki je na mestu že shranjena, in shrani prejšnjo. Brezplačno | Izvedeno |
| `buy-style` / `set-style` | Nakup ali preklop sloga tal oziroma sten. Nakup slog takoj uporabi, preklop med kupljenimi je brezplačen | Izvedeno |
| `move-gym` | Preveri raven in kovance ter odklene naslednji fitnes | Izvedeno |
| `set-current-gym` | Preklopi na fitnes, ki ga igralec že ima. Brezplačno | Izvedeno |
| `dev-grant` | Samo za testiranje: doda kovance in ravni. Deluje le, če je v okolju funkcij `FITHEON_DEV_GRANT=1` | Izvedeno |
| `set-weekly-goal` | Shrani tedenski cilj, ki začne veljati naslednji ponedeljek; tekoči teden obdrži starega. Igralcu brez treningov velja takoj | Izvedeno |
| `delete-account` | Izbriše uporabnika in vse njegove podatke | Izvedeno |
| `resolve-login` | Zaključi prijavo v račun, ki že ima fitnes: obdrži fitnes s telefona ali iz računa, drugega izbriše. Potrebuje veljavno sejo obeh igralcev; ponovljen klic ničesar ne spremeni | Izvedeno |

Vsaka funkcija sama preveri žeton prijavljenega uporabnika in iz njega vzame
njegov id; samo javni ključ ne zadošča. Klic teče v eni transakciji, v kateri je
uporabnikova vrstica v `profiles` zaklenjena (`select … for update`), zato se
hkratni klici istega uporabnika izvedejo zaporedno in ne morejo porabiti več
kovancev, kot jih ima. Ob prvem klicu funkcija ustvari profil in začetno stanje.

Vsaka funkcija odgovori v enotni ovojnici: `{ ok: true, data }` ali
`{ ok: false, error, message? }`. Če pravilo dejanje zavrne (npr. premalo
kovancev), je odgovor HTTP 200 z `ok: false` in nič se ne zapiše; 400, 401, 405
in 500 pomenijo napačno zahtevo, manjkajočo prijavo, napačno metodo in napako
strežnika. Vsaka funkcija vsebino zahteve preveri, preden se dotakne baze, in
zavrne vse, kar je večje od 256 KB. Omejitve posameznih polj so v
[supabase/README.md](../supabase/README.md#inputs).

### Pot enega nakupa

Primer: igralec na praznem mestu kupi bench press za 100 kovancev.

```mermaid
sequenceDiagram
    actor U as Igralec
    participant A as Aplikacija
    participant F as install-machine
    participant B as Postgres

    U->>A: tapne ceno na listu mesta
    Note over A: slotView je že pokazal,<br/>kaj je mogoče kupiti
    A->>F: POST { gymId, slotId, lineId } z žetonom seje
    F->>F: preveri žeton in obliko zahteve
    F->>B: začne transakcijo, zaklene vrstico v profiles
    B-->>F: stanje igralca
    F->>F: applyAction preveri raven in kovance
    alt dejanje je dovoljeno
        F->>B: profiles, user_machines in ledger, commit
        F-->>A: { ok: true, data: { coinsDelta: -100 } }
    else dejanje ni dovoljeno
        F-->>A: { ok: false, error: "insufficient_coins" }
    end
    A->>B: znova prebere svoje vrstice
    B-->>A: novo stanje
    A-->>U: naprava stoji v fitnesu ali pa se izpiše razlog
```

1. List mesta možnosti prikaže s funkcijo `slotView` iz `packages/game`. Ta
   uporablja ista pravila kot strežnik, zato vnaprej ve, kaj je zaklenjeno.
2. Aplikacija pošlje le, **kaj** igralec želi kupiti. Cene ne pošlje, ker jo
   strežnik vzame iz kataloga.
3. Strežnik v eni transakciji zaklene igralca, prebere njegovo stanje in pokliče
   `applyAction`. Če je nakup dovoljen, zapiše novo stanje in vrstico v `ledger`.
4. Aplikacija stanja ne popravi sama, ampak ga po vsakem odgovoru znova prebere.
   Če odgovora ni v 15 sekundah, pokaže napako povezave in stanje vseeno prebere,
   saj je nakup lahko uspel.

**Razvojna ura.** Strežnik vsako sinhronizacijo presodi po svojem času. Le če je
v okolju funkcij `FITHEON_DEV_CLOCK=1`, `sync-workouts` upošteva čas `devNow`, ki
ga pošlje aplikacija, da gumb »Next day« v nastavitvah in testi z novembrskim tednom
delujejo. Kjer prihajajo pravi podatki iz Apple Health, je izklopljena.

## 2. Podatkovni model

Baza Postgres ima sedem tabel. Katalog (fitnesi, mesta, naprave, cene) ni v
bazi, ampak v kodi; tabele hranijo le stanje posameznega uporabnika.

Vsaka tabela ima tuji ključ na `profiles` z `on delete cascade`, zato izbris
uporabnika izbriše vse njegove vrstice. `user_machines.brought_from` kaže na
napravo v prejšnjem fitnesu, iz katere je bila prenesena kopija. Fitnes,
mesto, naprava in slog so v bazi navadno besedilo, ker je katalog v kodi.

```mermaid
erDiagram
    profiles ||--o{ workouts : "ima"
    profiles ||--o{ ledger : "ima"
    profiles ||--o{ weekly_progress : "ima"
    profiles ||--o{ user_gyms : "ima"
    profiles ||--o{ user_machines : "ima"
    profiles ||--o{ user_styles : "ima"
    user_machines |o--o{ user_machines : "prenesena iz"

    profiles {
        uuid id PK
        int coins
        int xp
        int level
        int weekly_goal
        int pending_weekly_goal "se ne uporablja"
        text current_gym
        timestamptz last_summary_seen_at
        timestamptz created_at
    }
    workouts {
        uuid id PK
        uuid user_id FK
        text hk_uuid
        text activity_type
        text source_bundle
        text title
        timestamptz start_at
        timestamptz end_at
        numeric duration_s
        numeric mets
        bool user_entered
        date local_date
        date week_start
        numeric counted_minutes
        numeric multiplier
        text status
        int coins_awarded
        int xp_awarded
    }
    ledger {
        bigint id PK
        uuid user_id FK
        text kind
        int coins_delta
        int xp_delta
        text ref
        timestamptz created_at
    }
    weekly_progress {
        uuid user_id PK
        date week_start PK
        int goal
        int active_days
        timestamptz bonus_awarded_at
    }
    user_gyms {
        uuid user_id PK
        text gym_id PK
        text floor_style
        text wall_style
        timestamptz unlocked_at
    }
    user_machines {
        uuid id PK
        uuid user_id FK
        text gym_id
        text slot_id
        text machine_id
        int quality
        bool installed
        uuid brought_from FK
    }
    user_styles {
        uuid user_id PK
        text gym_id PK
        text style_id PK
    }
```

| Tabela | Vsebina |
|---|---|
| `profiles` | En zapis na uporabnika: kovanci, XP, raven, tedenski cilj in trenutni fitnes. Kovanci, XP in raven so predpomnjene vrednosti; vir resnice je `ledger`. |
| `workouts` | Vsak sinhroniziran trening z izračunano nagrado in statusom (`counted`, `below_min`, `daily_cap`, `overlap`, `user_entered`, `invalid`). `user_entered` hrani, ali je bil trening vnesen ročno (takšen ne šteje). Par (`user_id`, `hk_uuid`) je unikaten, zato se trening ne more zabeležiti dvakrat. |
| `ledger` | Knjiga vseh sprememb kovancev in XP, v katero se zapisi samo dodajajo: nagrade za treninge, tedenski bonusi, nakupi, nadgradnje, slogi, selitve, začetna naprava. Zamenjava naprave je brezplačna in nima zapisa. |
| `weekly_progress` | Napredek tedenskega cilja: cilj, število aktivnih dni in čas dodelitve bonusa za posamezen teden. |
| `user_gyms` | Fitnesi, ki jih je uporabnik odklenil, z izbranim slogom tal in sten. |
| `user_machines` | Vse naprave uporabnika po mestih, postavljene ali shranjene, z njihovo kakovostjo. Na enem mestu je lahko postavljena le ena. Vrstice se ne brišejo, dokler uporabnik obstaja, zato `brought_from` ostane veljaven. |
| `user_styles` | Slogi tal in sten, ki jih je uporabnik kupil. |

Baza sama zagotavlja, česar koda ne sme nikoli dopustiti: kovanci in XP ne
morejo pasti pod nič, kakovost je od 1 do 4, status treninga je eden od šestih
znanih, tedenski cilj je od 1 do 7 in na enem mestu je lahko postavljena
največ ena naprava.

**Dostop.** Vloga `authenticated` ima na vseh tabelah samo pravico `select`,
vloga `anon` nobene. Varnost na ravni vrstic (RLS) je vklopljena povsod, z enim
pravilom `select`, ki dovoli le lastne vrstice. Pravil za `insert`, `update` in
`delete` ni, zato aplikacija ne more pisati. Funkcije se z bazo povežejo
neposredno in vsako poizvedbo omejijo na id klicatelja.

Zdravstveni podatki se hranijo v najmanjšem potrebnem obsegu: porabljena
energija, telesna masa in srčni utrip se na strežniku ne shranjujejo.

## 3. Tehnologije

| Področje | Tehnologija | Zakaj |
|---|---|---|
| Mobilna aplikacija | Expo SDK 58 (React Native), TypeScript, Expo Router | Razvoj za iPhone na sistemu Windows, brez računalnika Mac; ista koda se zgradi tudi za Android |
| Zaledje | Supabase: Auth, Postgres, Edge Functions | Avtentikacija, baza in strežniške funkcije v eni storitvi z brezplačnim paketom |
| Podatki o treningih | Health Connect (`react-native-health-connect`) v različici za Android, testni treningi v Expo Go; Apple Health (HealthKit) je načrtovan | Skupni vmesnik `PhoneHealth` omogoča, da se vir zamenja brez sprememb na zaslonih |
| Prijava | Anonimna prijava Supabase; neobvezen račun z e-pošto in 6-mestno kodo (brez gesla); pozneje Sign in with Apple | Uporabnik začne brez registracije, fitnes pa lahko shrani in ga dobi nazaj na drugem telefonu |
| Pravila igre | Skupni paketi TypeScript (`engine`, `catalog`, `game`) | Ista koda v aplikaciji, na strežniku in v testih |
| Oblikovanje vmesnika | NativeWind (Tailwind za React Native), ikone Lucide | Prenos oblikovalskega prototipa, ki je narejen v Tailwindu |
| Prikaz fitnesa | Vnaprej izrisane slike (`expo-image`) s pritisnimi mesti | Ni potrebe po igralnem pogonu. Tla, stene in naprave so ločene plasti, zato se vsaka zamenja posebej |
| Stanje v aplikaciji | TanStack Query za podatke s strežnika, Zustand in AsyncStorage za stanje na napravi (razvojna ura, testni treningi) | Aplikacija stanja igre ne hrani sama: po vsakem klicu funkcije ga znova prebere |
| Strežniške funkcije | Deno (Supabase Edge Runtime), zod za preverjanje zahtev, postgres.js za transakcije na neposredni povezavi | Zahteve se preverijo, preden se dotaknejo baze; vsa sprememba je ena transakcija |
| Grafika | Blender, brezplačen paket 3D-modelov »VNB Low Poly Gym Set« | Izris fitnesov in naprav iz ene izometrične kamere |
| Testiranje | Vitest: enotski testi paketov in aplikacije; testi zaledja proti lokalnemu Supabase v Dockerju | Pravila, pretvorba vrstic, RLS, funkcije in hkratni nakupi so preverjeni avtomatsko |
| CI/CD | GitHub Actions | Preverjanje kode in testi, gradnja APK za Android in redni klic gostovane baze ([07-testiranje-in-cicd.md](07-testiranje-in-cicd.md)) |
| Razvojno okolje | Node 22, npm workspaces, tsx, Supabase CLI (razvojna odvisnost) | Monorepo s skupnimi paketi; vsi uporabljajo isto različico CLI |

