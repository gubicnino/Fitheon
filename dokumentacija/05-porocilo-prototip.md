 # Poročilo o stanju projekta: delujoči prototip

Stanje na dan 16. 12. 2026, za pregled 18. 12. 2026.

**Fitheon** treninge spremeni v igro: trening prinese kovance in XP, z njimi pa igralec opremlja svoj fitnes.

## Kaj je narejeno

| Zahteva | Stanje |
|---|---|
| Struktura in navigacija | Zavihki Gym, Gyms, Activity in Settings ter zaslon posameznega mesta |
| Funkcionalnosti | Nagrade za trening, ravni, nakup, nadgradnja in menjava naprav, selitev med štirimi fitnesi, 3D-izrisane slike |
| Baza in spletna komunikacija | Supabase: anonimna prijava, Postgres z zaščito vrstic, vsa pisanja prek strežniških funkcij |
| Testi | 338 avtomatiziranih testov (284 za pravila in aplikacijo, 54 za zaledje), vsi uspešni |
| GitHub Actions | Preverjanje tipov, lint in testi ob vsakem pull requestu in pushu na `main` |
| Gradnja | Samodejna gradnja Android APK, izdaja v0.1.0 |
| Sledljivost | 117 commitov, 24 združenih pull requestov, Issues razporejeni po mejnikih |

## Kaj še ni narejeno

- **Branje iz Apple Health:** aplikacija zdaj uporablja testne treninge.
- **Prijava z e-pošto** za shranjevanje napredka.
- **Uvajanje novega uporabnika, nastavitve in izbris računa.**
- **Manjše funkcije:** prenos naprav v nov fitnes, izbira tal in sten, nastavitev tedenskega cilja, povzetek ob vrnitvi.
- **Zaključek:** uravnoteženje ekonomije, pregled napak, preverjanje slik na telefonu in končna dokumentacija.

## Težave

- **Apple Health:** Expo Go ga ne more brati. Za lastno različico aplikacije na iPhonu je potreben plačljiv račun Apple Developer, ki ga še ni.
- **Razvoj brez računalnika Mac:** lokalna gradnja za iPhone ni mogoča, zato se aplikacija preizkuša v Expo Go, samodejno pa se gradi za Android.
- **Ekonomija igre:** kdor trenira vsak dan, zasluži približno štirikrat več kovancev kot običajen uporabnik, zato bo treba nagrade še uravnotežiti.

## Naslednji koraki

Najprej prenos naprav med fitnesi, nastavitve in uvajanje, nato prijava z e-pošto. Povezava z Apple Health sledi, ko bo na voljo račun Apple Developer.
