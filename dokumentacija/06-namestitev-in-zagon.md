# Namestitev in zagon

Dokument opisuje, kaj je potrebno za zagon aplikacije Fitheon, kako se
nastavi in kako se zažene z gostovanim ali lokalnim zaledjem. Ukazi so bili
preverjeni na svežem klonu repozitorija.

Zgradba sistema je opisana v [04-arhitektura.md](04-arhitektura.md), testi pa v
[07-testiranje-in-cicd.md](07-testiranje-in-cicd.md).

## 1. Katera pot je prava

| Kaj želite | Potrebujete | Poglavje |
|---|---|---|
| Samo preizkusiti aplikacijo na Androidu | Telefon ali emulator z Androidom 8.0 ali novejšim | [2](#2-namestitev-na-android-apk) |
| Zagnati aplikacijo iz izvorne kode | Node 22, telefon z aplikacijo Expo Go | [3](#3-zagon-iz-izvorne-kode) |
| Razvijati ali preizkusiti tudi zaledje | Še Docker Desktop | [4](#4-lokalno-zaledje) |

Paketa za iPhone ni: brez računalnika Mac in plačljivega računa Apple
Developer ga ni mogoče zgraditi, zato se aplikacija na iPhonu zažene v Expo Go.

## 2. Namestitev na Android (APK)

1. Prenesite APK:
   - iz [zadnje izdaje](https://github.com/gubicnino/Fitheon/releases/latest) ali
   - iz zadnjega uspešnega zagona poteka
     [Build Android](https://github.com/gubicnino/Fitheon/actions/workflows/build-android.yml)
     (artefakt `fitheon-android-apk`, potrebna je prijava v GitHub). Ta je
     zgrajen iz trenutne veje `main`; izdaja je lahko starejša.
2. Datoteko odprite na telefonu in dovolite namestitev iz neznanih virov.
3. Ob prvem uvozu aplikacija zaprosi za dostop do treningov v Health Connect.
   Od Androida 14 je Health Connect del sistema, na starejših različicah se
   namesti iz trgovine Play. Brez dovoljenja igra deluje, le treningov ni.

APK se poveže z gostovanim zaledjem; dodatne nastavitve niso potrebne.

## 3. Zagon iz izvorne kode

### 3.1 Prenos in odvisnosti

Potreben je [Node 22](https://nodejs.org/). Odvisnosti se namestijo samo v
korenu repozitorija, nikoli v posameznem paketu.

```sh
git clone https://github.com/gubicnino/Fitheon.git
cd Fitheon
npm install
```

### 3.2 Nastavitev povezave z zaledjem

Aplikacija potrebuje dve spremenljivki v datoteki `apps/mobile/.env.local`, ki
je git ne shranjuje. Predloga je [.env.example](../.env.example):

```sh
cp .env.example apps/mobile/.env.local
```

| Spremenljivka | Lokalno zaledje | Gostovani projekt |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | `http://<IP računalnika>:54321` za telefon, `http://127.0.0.1:54321` za brskalnik | `https://<projekt>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | `PUBLISHABLE_KEY`, ki ga izpiše `npm run db:start` (je že v predlogi) | »Publishable key« v nadzorni plošči Supabase, Project Settings |

Oba podatka sta javna, saj podatke varuje varnost na ravni vrstic (RLS).
Skrivnega ključa (`secret` ali `service_role`) v to datoteko nikoli ne vpišite.
Brez spremenljivk aplikacija pokaže zaslon z napako.

### 3.3 Zagon v Expo Go

```sh
cd apps/mobile
npx expo start
```

QR kodo skenirajte s kamero iPhona ali z aplikacijo Expo Go na Androidu. Telefon
in računalnik morata biti v istem omrežju. Po spremembi datoteke `.env.local` je
treba Expo zagnati znova.

Expo Go ne more brati zdravstvenih podatkov, zato aplikacija v njem uporablja
testne treninge: ob prvem zagonu je pripravljen teden resničnih treningov iz
novembra 2026, prestavljen na zadnje dni.

## 4. Lokalno zaledje

Zaledje teče v Dockerju; gostovani projekt ni potreben. Docker Desktop mora biti
zagnan. Supabase CLI je razvojna odvisnost in ga `npm install` že namesti.

```sh
npm run db:start          # zažene lokalni Supabase in izpiše naslove ter ključe
npm run functions:serve   # v drugem terminalu: zažene strežniške funkcije
```

Prvi zagon prenese slike Docker in traja nekaj minut. Ob koncu:

```sh
npm run db:stop           # ustavi zaledje, podatki ostanejo
npm run db:reset          # znova ustvari bazo iz migracij in IZBRIŠE lokalne podatke
```

| Naslov | Kaj je |
|---|---|
| http://127.0.0.1:54321 | API |
| http://127.0.0.1:54321/functions/v1 | Strežniške funkcije |
| http://127.0.0.1:54323 | Nadzorna plošča (Studio) |

`functions:serve` prebere nastavitve iz
[supabase/functions/.env.example](../supabase/functions/.env.example):

| Nastavitev | Pomen |
|---|---|
| `FITHEON_DEV_CLOCK=1` | Strežnik upošteva simulirani datum iz aplikacije |
| `FITHEON_DEV_GRANT=1` | Dovoli funkcijo `dev-grant`, ki doda kovance in ravni |

Nobena od njiju ne sodi v okolje s pravimi uporabniki. Podrobnosti o zaledju so
v [supabase/README.md](../supabase/README.md).

## 5. Razvojni gumbi

Na dnu zaslona Settings so gumbi za preizkušanje. Nastali so, ker Expo Go ne more
brati zdravstvenih podatkov in ker bi bilo sicer treba na nov dan ali teden čakati.

| Gumb | Kaj naredi |
|---|---|
| Record a workout | Doda en trening v testno shrambo, na Androidu (APK) v Health Connect. Nagrado prinese šele sinhronizacija |
| Record the November week | Doda teden treningov iz novembra 2026 na zadnje dni |
| Next day | Premakne simulirani datum za en dan. Strežnik ga upošteva le s `FITHEON_DEV_CLOCK=1` |
| Coins and max level | Doda 1.000.000 kovancev in raven, ki odklene vse. Deluje le s `FITHEON_DEV_GRANT=1` |
| New player | Začne igro znova kot nov igralec, s testnimi treningi ali brez njih |

## 6. Pogoste težave

| Težava | Rešitev |
|---|---|
| Telefon se ne poveže z Expo | Preverite, da sta napravi v istem omrežju in da požarni zid dovoli Node |
| Aplikacija na telefonu ne doseže lokalnega zaledja | V `.env.local` mora biti IP računalnika, ne `127.0.0.1` |
| `npm run typecheck` v `apps/mobile` ne najde `@/global.css` | Na svežem klonu enkrat zaženite `npx expo customize tsconfig.json` |
| Windows: Vitest javi »failed to find the current suite« ali Expo ne najde `@fitheon/*` | Mapo odprite z veliko črko pogona (`C:\...`, ne `c:\...`) |
