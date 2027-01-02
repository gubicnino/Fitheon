# Testiranje in CI/CD

Dokument opisuje, kaj je avtomatsko preverjeno, kako se testi zaženejo in kaj
naredijo poteki GitHub Actions. Število testov je iz zagona 1. 1. 2027.

## 1. Pregled

| Sklop | Ukaz | Obseg | Docker |
|---|---|---|---|
| Pravila, aplikacija in orodja | `npm test` | 381 testov v 32 datotekah | Ne |
| Zaledje | `npm run test:backend` | 133 testov v 16 datotekah | Da |

Testno orodje je v obeh primerih Vitest.

## 2. Kaj preverjajo testi

### Pravila, aplikacija in orodja

| Mapa | Kaj je preverjeno |
|---|---|
| `packages/engine/test` | Množitelji, ravni, lokalni datumi in tedni, tedenski cilj, upoštevanje in zavračanje treningov. Resničen teden iz novembra 2026 mora prinesti natanko 1438 kovancev in 190 XP |
| `packages/catalog/test` | Skladnost kataloga: fitnesi, mesta, naprave, slogi in cene |
| `packages/game/test` | Vsa dejanja igralca in prikaz možnosti na mestu |
| `packages/contract/test` | Pretvorba med vrsticami v bazi in stanjem igre |
| `apps/mobile/test` | Odjemalec strežnika in sporočila o napakah, prijava, uvodni zasloni, povzetki, postavitev fitnesa, preslikava iz Health Connect |
| `tools/sim/test`, `tools/art/test` | Simulator ekonomije in preverjanje izrisanih slik |

Uporabniški vmesnik nima avtomatskih testov izrisa. Zasloni so preizkušeni ročno
v Expo Go, v brskalniku in v različici za Android.

### Zaledje

Testi v `supabase/tests` kličejo prave strežniške funkcije proti lokalnemu
Supabase. Preverjajo:

- **dostop:** uporabnik vidi le svoje vrstice in ne more pisati v nobeno tabelo;
- **sinhronizacijo:** nagrade, tedenski bonus in to, da ponovljen klic istega
  treninga ne nagradi dvakrat;
- **nakupe, nadgradnje, prenose, sloge in selitve,** tudi hkratne klice, ki ne
  smejo porabiti več kovancev, kot jih igralec ima;
- **prijavo z e-pošto:** kode se preberejo iz testnega poštnega strežnika;
- **napačne zahteve:** vsaka funkcija zavrne zahtevo brez prijave, z napačno
  metodo, neveljavnim JSON ali preveliko vsebino, in pri tem ničesar ne zapiše;
- **izbris računa** in vseh njegovih podatkov.

## 3. Zagon

```sh
npm test                                                     # vsi testi brez Dockerja
npx vitest run packages/game/test/applyAction.test.ts        # ena datoteka
npx vitest run -t "ime testa"                                # en test
npm run typecheck                                            # tipi v paketih in orodjih
```

Za teste zaledja morata teči lokalni Supabase in strežniške funkcije
([06-namestitev-in-zagon.md](06-namestitev-in-zagon.md#4-lokalno-zaledje)):

```sh
npm run db:start
npm run functions:serve   # v drugem terminalu
npm run test:backend
```

Aplikacija ima svoja preverjanja, ki se zaženejo v `apps/mobile`:

```sh
npx expo customize tsconfig.json   # enkrat na svežem klonu
npm run lint
npm run typecheck
```

Ekonomijo igre preverjata še dve orodji. `npm run november` izpiše izračun za
resničen teden treningov, `npm run simulate -- 12` pa napredek treh vrst igralcev
v 12 tednih.

## 4. GitHub Actions

| Potek | Kdaj se zažene | Kaj naredi |
|---|---|---|
| [CI](../.github/workflows/ci.yml) | Ob vsakem pull requestu in pushu na `main` | Preveri kodo in zažene vse teste (spodaj) |
| [Build Android](../.github/workflows/build-android.yml) | Ko sprememba aplikacije ali paketov pride v `main`, ob oznaki `v*`, ročno in ob pull requestu, ki spremeni ta potek | Zgradi APK |
| [Keep Supabase awake](../.github/workflows/keep-awake.yml) | Vsakih 6 ur, ročno in ob pull requestu, ki spremeni ta potek | Pokliče funkcijo `ping()` v gostovani bazi, ker Supabase nedejavne brezplačne projekte zaustavi |

### CI

Opravili tečeta vzporedno:

- **Typecheck and test:** tipi paketov, `npm test`, lint in tipi aplikacije ter
  izvoz aplikacije za iOS. Izvoz potrdi, da se aplikacija za iPhone prevede,
  čeprav se tam ne zgradi namestitveni paket.
- **Backend tests:** lint in tipi funkcij (Deno), zagon lokalnega Supabase, klic
  vsake funkcije brez prijave (vsaka mora odgovoriti s svojo napako 401) in
  `npm run test:backend`.

### Namestitveni paket

Build Android ustvari projekt za Android z `expo prebuild` in ga zgradi z Gradle.
APK se vedno naloži kot artefakt `fitheon-android-apk` na strani zagona. Če zagon
sproži oznaka različice, nastane tudi
[izdaja](https://github.com/gubicnino/Fitheon/releases) s priloženim APK:

```sh
git tag vX.Y.Z
git push origin vX.Y.Z
```

Naslov in javni ključ Supabase sta spremenljivki repozitorija
`EXPO_PUBLIC_SUPABASE_URL` in `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Če katera manjka,
se potek ustavi z napako.

Strežniške funkcije se na gostovani projekt objavijo ročno, z ukazom
`npx supabase functions deploy`.
