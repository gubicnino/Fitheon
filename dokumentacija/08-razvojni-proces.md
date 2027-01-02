# Razvojni proces

Dokument opisuje, kako je projekt potekal: mejnike, delo z GitHubom in
prispevke. Stanje na dan 1. 1. 2027.

## 1. Mejniki

Projekt je razdeljen na faze. Vsaka ima na GitHubu svoj
[mejnik](https://github.com/gubicnino/Fitheon/milestones?state=all), naloge v njem
pa so opisane kot issues s pogoji, kdaj je naloga končana.

| Mejnik | Nalog | Rezultat |
|---|---|---|
| [0 · Planning and documentation](https://github.com/gubicnino/Fitheon/milestone/1) | 6 | Opis projekta, primeri uporabe, mockupi, arhitektura in prvi CI |
| [1 · Core rules](https://github.com/gubicnino/Fitheon/milestone/2) | 8 | Paketi s pravili igre, testni teden in simulator ekonomije |
| [2 · Playable prototype](https://github.com/gubicnino/Fitheon/milestone/3) | 13 | Aplikacija z lokalnim stanjem: fitnes, nakupi, aktivnost |
| [3 · Backend](https://github.com/gubicnino/Fitheon/milestone/4) | 12 | Supabase: baza, RLS, strežniške funkcije, APK za Android |
| [4 · Full game flow](https://github.com/gubicnino/Fitheon/milestone/5) | 11 | Uvod, selitve, prenos naprav, slogi, prijava z e-pošto, nastavitve |
| [5 · Art](https://github.com/gubicnino/Fitheon/milestone/6) | 9 | 3D-izrisani fitnesi in naprave |
| [6 · Release](https://github.com/gubicnino/Fitheon/milestone/7) | 5 | Pregled napak, uravnoteženje, dokumentacija in predstavitev (v teku) |

Skupaj je nalog 64.

## 2. Potek dela

1. Naloga je zapisana kot [issue](https://github.com/gubicnino/Fitheon/issues?q=is%3Aissue)
   in uvrščena v mejnik.
2. Delo poteka na ločeni veji, praviloma poimenovani po številki naloge
   (npr. `60-validation-review`).
3. Spremembe gredo v `main` prek
   [pull requesta](https://github.com/gubicnino/Fitheon/pulls?q=is%3Apr+is%3Amerged),
   ki opiše, kaj je spremenjeno in kako je bilo preverjeno. Vrstica `Closes #…`
   ob združitvi zapre nalogo.
4. CI ob vsakem pull requestu preveri tipe, lint in vse teste
   ([07-testiranje-in-cicd.md](07-testiranje-in-cicd.md)).

Sporočila commitov uporabljajo predpone `feat:`, `fix:`, `docs:`, `ci:` in
podobne. Do 1. 1. 2027 je bilo združenih 36 pull requestov, v veji `main` pa je
172 commitov.

Primer sledljivosti: naloga
[#60](https://github.com/gubicnino/Fitheon/issues/60) je bila rešena v pull requestu
[#105](https://github.com/gubicnino/Fitheon/pull/105), ki vsebuje popravke, teste
in posodobljen opis zaledja.

Odločitve o pravilih igre so zapisane v
[specifikaciji](Fitheon-Specification-v2.md), ki se spreminja skupaj s kodo.

## 3. Prispevki

Projekt je samostojno delo enega avtorja,
[gubicnino](https://github.com/gubicnino). Vsi commiti v repozitoriju pripadajo temu
avtorju; v zgodovini so zapisani pod več oblikami istega imena, ker so bili nekateri
narejeni v spletnem vmesniku GitHub, drugi pa na računalniku.

Kar ni avtorjevo delo, je navedeno posebej: 3D-modeli večine naprav so iz paketa
Low Poly Gym Set (VNB, CC BY 4.0). Podrobnosti so v
[art/README.md](../art/README.md).

### Uporaba orodij umetne inteligence

Pri razvoju je bil uporabljen pomočnik za programiranje Claude Code. Navodila, po
katerih je delal v tem repozitoriju, so v datoteki [CLAUDE.md](../CLAUDE.md). Za
vsebino projekta odgovarja avtor.
