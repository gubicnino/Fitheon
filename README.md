# Fitheon

[![CI](https://github.com/gubicnino/Fitheon/actions/workflows/ci.yml/badge.svg)](https://github.com/gubicnino/Fitheon/actions/workflows/ci.yml)
[![Build Android](https://github.com/gubicnino/Fitheon/actions/workflows/build-android.yml/badge.svg)](https://github.com/gubicnino/Fitheon/actions/workflows/build-android.yml)

Aplikacija za iPhone, ki resnične treninge spremeni v igro gradnje fitnesa.

Fitheon prebere treninge, ki jih že beležite v Apple Health (iz aplikacij Strong, Hevy, Strava, z uro Apple Watch ali iz katerekoli aplikacije, ki shranjuje tja). Vsak trening prinese kovance in XP. Z njimi kupujete naprave, opremite svojo garažo in napredujete skozi štiri fitnese do elitnega kluba. Ročnega beleženja ni, nizov ni in nič, kar ste zaslužili, se vam nikoli ne odvzame.

## Mockupi

Glavni zasloni interaktivnega oblikovalskega prototipa:

<p>
  <img src="dokumentacija/mockups/06-gym.png" width="200" alt="Garaža z enim praznim mestom">
  <img src="dokumentacija/mockups/08-slot-choose.png" width="200" alt="Izbira naprave za prazno kardio mesto">
  <img src="dokumentacija/mockups/05-welcome-back.png" width="200" alt="Nagrade, zaslužene od zadnjega obiska">
  <img src="dokumentacija/mockups/12-gyms.png" width="200" alt="Seznam štirih fitnesov in zahteve za naslednjega">
</p>

1. **Fitnes:** domači zaslon z ravnjo, kovanci, tedenskim ciljem in mesti
2. **Prazno mesto:** izbira naprave za nakup
3. **Povzetek ob vrnitvi:** kaj ste zaslužili od zadnjega odprtja aplikacije
4. **Fitnesi:** štirje fitnesi in zahteve za naslednjega

Vseh 14 zaslonov in navigacijska karta so v [dokumentacija/03-mockupi.md](dokumentacija/03-mockupi.md).

## Kako igra deluje

- **Kovanci** izhajajo iz minut treninga: `round(upoštevane_minute × množitelj × 2)`. Množitelj je odvisen od vrste treninga in njegove intenzivnosti. Treningi, krajši od 10 minut, ne štejejo, na dan pa se upošteva največ 120 minut.
- **XP** izhaja iz rednosti: 20 XP za prvi upoštevani trening v dnevu in 50 XP za dosežen tedenski cilj.
- **Fitnesi:** Garaža, Sosedski fitnes, Komercialni fitnes in Elitni klub. Vsak ima vnaprej določena mesta. Za vsako mesto izberete napravo in jo nadgrajujete skozi štiri kakovostne stopnje (Osnovna, Standardna, Komercialna, Elitna). Vsak fitnes omejuje najvišjo kakovost, ki jo lahko v njem dosežete.
- **Selitev naprej** zahteva raven in kovance, ne pa dokončanega fitnesa. Prejšnji fitnesi ostanejo takšni, kot ste jih pustili.

## Repozitorij

| Pot | Kaj je |
|---|---|
| `apps/mobile` | Aplikacija za iPhone (Expo, React Native) |
| `packages/engine` | Pretvori treninge v kovance in XP |
| `packages/catalog` | Fitnesi, mesta, naprave, slogi in cene |
| `packages/game` | Stanje igre in dejanja, ki jih lahko izvede igralec |
| `packages/contract` | Oblike vrstic v bazi in zahteve ter odgovori strežniških funkcij, skupni aplikaciji in strežniku |
| `supabase` | Zaledje: shema baze, varnost na ravni vrstic, funkcije Edge Functions in njihovi testi |
| `tools/art` | Preverjanje izrisanih slik in njihova povezava z aplikacijo |
| `tools/sim` | Simulator ekonomije in orodje za ukazno vrstico |
| `dokumentacija` | Projektna dokumentacija in zaslonske slike |

Vsa pravila so v skupnih paketih TypeScript, tako da aplikacija, strežnik in testi uporabljajo isto kodo.

## Začetek

Potreben je Node 22. Odvisnosti namestite samo v korenu repozitorija, nikoli v posameznem paketu.

```sh
npm install
npm test            # zažene teste paketov in aplikacije (brez Dockerja)
npm run typecheck   # preveri tipe v paketih
npm run november    # oceni resničen teden treningov (testni primer)
npm run simulate    # simulira ekonomijo; z `-- 12` nastavite število tednov
```

## Zaledje (Supabase)

Zaledje teče lokalno v Dockerju; za razvoj in teste gostovani projekt ni potreben. Potrebujete zagnan Docker Desktop. Supabase CLI je razvojna odvisnost, zato ga `npm install` že namesti.

```sh
npm run db:start          # zažene lokalno zaledje in izpiše naslove ter ključe (prvič traja nekaj minut)
npm run functions:serve   # v drugem terminalu: zažene funkcije Edge Functions z razvojno uro
npm run test:backend      # testi zaledja: RLS, sinhronizacija, nakupi, hkratni klici
npm run db:stop           # ustavi lokalno zaledje; podatki ostanejo
npm run db:reset          # znova ustvari bazo iz migracij in izbriše vse lokalne podatke
```

`npm run functions:serve` naloži nastavitve iz [supabase/functions/.env.example](supabase/functions/.env.example). Ta vklopi razvojno uro (`FITHEON_DEV_CLOCK=1`), ki jo potrebujejo testi z novembrskim tednom in gumb »Next day« v aplikaciji. Testi zaledja potrebujejo zagnana oba prejšnja ukaza.

Funkcije, shemo, pravila dostopa in odločitve opisuje [supabase/README.md](supabase/README.md).

## Aplikacija

Aplikacija se preizkuša v Expo Go na iPhonu. Pred prvim zagonom ustvarite datoteko `apps/mobile/.env.local` (git je ne shranjuje) z naslovom projekta Supabase in njegovim javnim ključem:

```sh
EXPO_PUBLIC_SUPABASE_URL=https://<projekt>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
```

Za gostovani projekt sta obe vrednosti v nadzorni plošči Supabase (Project Settings; ključ je »publishable key«). Za lokalno zaledje uporabite ključ `PUBLISHABLE_KEY`, ki ga izpiše `npm run db:start`, in naslov `http://<IP računalnika v lokalnem omrežju>:54321`, ker telefon naslova `127.0.0.1` ne doseže. Nato:

```sh
cd apps/mobile
npx expo start      # QR kodo skenirajte s kamero iPhona
npm run lint
npm run typecheck
```

Brez teh dveh spremenljivk aplikacija pokaže zaslon z napako. Ker Expo Go ne more brati zdravstvenih podatkov, aplikacija v njem uporablja lažne treninge (novembrski teden). Različica za Android (APK) bere prave treninge iz Health Connect.

Tipi, ki jih ustvari Expo (`expo-env.d.ts`, `.expo/types`), niso v repozitoriju. Na novem klonu zato pred prvim `npm run typecheck` enkrat zaženite `npx expo customize tsconfig.json` (ali `npx expo start`), sicer preverjanje tipov ne najde `@/global.css` in tipov poti.

## Namestitev (Android)

Namestitveni paket za Android (APK) je priložen [zadnji izdaji](https://github.com/gubicnino/Fitheon/releases/latest). Prenesite ga na telefon ali emulator Android in ga odprite; namestitev iz neznanih virov mora biti dovoljena. Aplikacija se poveže z gostovanim projektom Supabase. Treninge bere iz Health Connect, ki je od Androida 14 del sistema, na starejših pa se namesti iz trgovine Play; ob prvem uvozu prosi za dovoljenje.

Paket za iPhone ni na voljo: brez računalnika Mac in plačljivega računa Apple Developer ga ni mogoče zgraditi ali namestiti, zato se aplikacija na iPhonu preizkuša v Expo Go.

## CI

[GitHub Actions](.github/workflows/ci.yml) ob vsakem pull requestu in pushu na `main` zažene dve opravili:

- **Typecheck and test:** tipi paketov, `npm test`, lint in tipi aplikacije ter izvoz aplikacije za iOS.
- **Backend tests:** lint in tipi funkcij (Deno), zagon lokalnega Supabase, klic vsake funkcije in `npm run test:backend`.

Ločen potek [Build Android](.github/workflows/build-android.yml) zgradi APK z Expo prebuild in Gradle. Zažene se samodejno, ko sprememba aplikacije ali paketov pride v `main`, pa tudi ročno, ob oznaki različice (`v*`) in ob pull requestu, ki ta potek spremeni. Vsak zagon APK naloži kot artefakt `fitheon-android-apk`; zagon ob oznaki ustvari še izdajo (GitHub Release) s priloženim APK. Naslov in javni ključ Supabase vzame iz spremenljivk repozitorija `EXPO_PUBLIC_SUPABASE_URL` in `EXPO_PUBLIC_SUPABASE_ANON_KEY`; če katera manjka, se ustavi z napako.

Potek [Keep Supabase awake](.github/workflows/keep-awake.yml) vsakih 6 ur pokliče funkcijo `ping()` v gostovani bazi, ker Supabase brezplačne projekte ob premajhni aktivnosti zaustavi.

## Tehnologije

- **Aplikacija:** React Native z Expo (SDK 58) in Expo Router, samo za iPhone. Oblikovanje z NativeWind, podatki s strežnika s TanStack Query.
- **Zaledje:** Supabase (anonimna prijava in neobvezen račun z e-pošto, Postgres, Edge Functions). Aplikacija bere svoje vrstice; vsako pisanje gre skozi funkcijo Edge Function, ki uporablja skupne pakete s pravili.
- **Podatki o treningih:** Apple Health (HealthKit) za vmesnikom `HealthSource`; do faze HealthKit lažni treningi. Na Androidu Health Connect.
- **Testi:** Vitest za pakete, aplikacijo in zaledje.

## Dokumentacija

Projektna dokumentacija je v mapi [dokumentacija/](dokumentacija/).

| Dokument | Kaj pokriva |
|---|---|
| [01-opis-projekta.md](dokumentacija/01-opis-projekta.md) | Problem, ciljna skupina, glavne funkcionalnosti in kaj je izven obsega |
| [02-primeri-uporabe.md](dokumentacija/02-primeri-uporabe.md) | Diagram primerov uporabe in pet uporabniških scenarijev |
| [03-mockupi.md](dokumentacija/03-mockupi.md) | Mockupi, zasloni aplikacije in navigacijska karta |
| [04-arhitektura.md](dokumentacija/04-arhitektura.md) | Arhitekturni diagram, strežniške funkcije, podatkovni model in tehnologije |
| [05-porocilo-prototip.md](dokumentacija/05-porocilo-prototip.md) | Poročilo o stanju prototipa, december 2026 |
| [06-namestitev-in-zagon.md](dokumentacija/06-namestitev-in-zagon.md) | Namestitev, nastavitev in zagon aplikacije ter zaledja |
| [07-testiranje-in-cicd.md](dokumentacija/07-testiranje-in-cicd.md) | Kaj je testirano, kako se testi zaženejo in poteki GitHub Actions |
| [08-razvojni-proces.md](dokumentacija/08-razvojni-proces.md) | Mejniki, delo z GitHubom in prispevki |
| [Fitheon-Specification-v2.md](dokumentacija/Fitheon-Specification-v2.md) | Celotna produktna in tehnična specifikacija (v angleščini) |

## Zasluge

3D-modeli fitnes naprav v mapi [art/pack/](art/pack/) so iz paketa [Low Poly Gym Set](https://vnbp.itch.io/low-poly-gym-set), avtor VNB (Leo), pod licenco [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Nekatere modele smo sestavili iz delov paketa in jim zamenjali barve; modeli v [art/version1/fbx/](art/version1/fbx/) so naše delo. Podrobnosti so v [art/README.md](art/README.md).
