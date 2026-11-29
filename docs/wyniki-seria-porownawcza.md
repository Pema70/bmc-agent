# Wyniki serii porównawczej SINGLE vs MULTI (krok 11)

Wyniki małej serii opisanej w `docs/plan-seria-porownawcza.md`. Reguła interpretacji (sekcja 9 planu, R1 do R5) była zamrożona przed pomiarem; tu jest tylko jej zastosowanie. Dokument nie zmienia kodu.

- **Commit serii:** `428e1cb8` (ten sam przez cały pomiar; stałość `.env` potwierdza właściciel, `.env` nie był czytany).
- **Serie:** `K11-L35-A` (lite, single), `K11-L35-B` (lite, multi), `K11-M38-A` (3.8 low, single), `K11-M38-B` (3.8 low, multi). BUILD-01 (19 faktów) i BUILD-03 (23 fakty), po 3 powtórzenia, z sędzią. **24/24 przebiegi `OK`, wszystkie `ALL_BLOCKS` 9/9.**
- **Ocena M8:** ślepa, automatyczna (model), oryginalna wersja zasad z `docs/pilot-10g-fakty.md` (bez „v2”); ręczna kontrola właściciela na 4 przebiegach (po jednym z serii).
- Dane źródłowe (`eval-wyniki/`, poza repozytorium): `seria-wyniki.txt` (zapytania S1 do S7), `seria-m8-auto.csv`, `seria-m8-auto-fakty.csv`, `seria-m8-kontrola.csv`, `seria-klucz.csv` (klucz kodów, u właściciela).

## 1. Wynik w skrócie

| Model | R1 kompletność M8 | Odporność | Wyraźność | Wniosek |
|---|---|---|---|---|
| `gemini-3.5-flash-lite` | **multi lepszy** (Δ = +6,56 pp) | odporna (po usunięciu najsłabszego przebiegu single Δ = +6,00 pp) | nie (zakresy się nakładają) | multi uzasadniony kosztowo (R4) |
| `gemini-3.8-flash`, `low` | **bez rozstrzygalnej różnicy** (Δ = +1,39 pp < T) | nie dotyczy | nie dotyczy | kompromis bez rekomendacji (R4) |

**Wniosek ogólny: zależny od modelu.** Ta sama klasyfikacja nie wyszła dla obu modeli, więc nie ma podstaw, by mówić o przewadze multi ogólnie. Na słabszym modelu (lite) architektura wieloagentowa podnosi kompletność o ok. 6 pp (głównie dzięki 2,3 razy większej liczbie wpisów) przy kosztach wyższych o 13%. Na mocniejszym (3.8 low) single jest już blisko sufitu, multi nie daje rozstrzygalnej poprawy kompletności, za to pogarsza wierność (R2) i kosztuje 2,2 razy więcej.

Próg szumu: **T = 2,83 pp** (sekcja 2).

## 2. Zgodność oceny automatycznej i ręcznej (4 przebiegi kontrolne)

Wybór deterministyczny z ziarna `K11-2026-11-29`, po jednym przebiegu z każdej serii; właściciel ocenił je ślepo, przed zobaczeniem ocen automatycznych. Oceny ręczne są ostateczne (bez poprawek po zobaczeniu ocen automatycznych). Kody w pliku ręcznym były początkowo zamienione w dwóch parach (przy przepisywaniu); właściciel potwierdził i poprawił plik, a parowanie po liczbie wpisów okazało się prawidłowe.

| Miara | Wartość |
|---|---|
| Fakty | 84 (19 + 23 + 23 + 19) |
| Zgodność fakt po fakcie | 80/84 (95,2%) |
| κ Cohena (P/C/B) | 0,321 (przy skrajnie niezrównoważonych kategoriach: prawie wszystko to P) |
| Średnia bezwzględna różnica kompletności | 2,83 pp (ze znakiem, auto − ręczna: −2,82 pp) |
| **T = max(2,72 pp; 2,83 pp)** | **2,83 pp** |
| Wierność | ta sama liczba wpisów wymyślonych na wszystkich 4 przebiegach |

Macierz (wiersze: auto, kolumny: ręczna): P → P 79; C → P 3, C 1; B → P 1.

Rozbieżności (wszystkie w jednym kierunku: ocena automatyczna surowsza, ręcznie P):
1. `K11-L35-B`, BUILD-01, fakt 9 (wypieki w przychodach): auto C, ręcznie P.
2. `K11-M38-B`, BUILD-03, fakt 5 („z myślą o telefonie” w propozycji wartości): auto C, ręcznie P.
3. `K11-L35-A`, BUILD-03, fakt 2 (reklamodawcy): auto B, ręcznie P.
4. `K11-L35-A`, BUILD-03, fakt 16 (znani twórcy bez umów): auto C, ręcznie P.

Różnice kompletności (auto − ręczna): `K11-L35-B` BUILD-01 −2,6 pp; `K11-M38-B` BUILD-03 −2,2 pp; `K11-L35-A` BUILD-03 −6,5 pp; `K11-M38-A` BUILD-01 ±0 pp.

**Uwaga o wierności.** Zgodna liczba wpisów wymyślonych na `K11-M38-B` BUILD-03 (4 i 4) dotyczy częściowo różnych wpisów: właściciel wskazał reklamodawców w segmentach, wartości i relacjach oraz chmurę/CDN u partnerów, a ocena automatyczna sklepy z aplikacjami (2 wpisy), wsparcie B2B/programmatic i chmurę/CDN. Zgodność wierności jest tam więc przypadkowa; zgodność wierności na pozostałych 3 przebiegach (0, 1 i 1 wpis) nie była weryfikowana na poziomie wpisów.

Wniosek: ocena automatyczna jest systematycznie surowsza od ręcznej (średnio o 2,8 pp na przebieg), a błąd jest zbliżony w obu architekturach, więc nie podważa porównania, ale ogranicza jego rozdzielczość do ok. 3 pp.

## 3. Kompletność M8 (R1)

Kompletność = (P + 0,5·C) / liczba faktów, wyniki oryginalnej oceny automatycznej, w %. Przebiegi (powtórzenia 1, 2, 3):

| Seria | BUILD-01 | BUILD-03 | Średnia | Mediana | Zakres |
|---|---|---|---|---|---|
| `K11-L35-A` (lite single) | 89,47 / 89,47 / 92,11 | 91,30 / 97,83 / 93,48 | **92,28** | 91,70 | 89,47 do 97,83 |
| `K11-L35-B` (lite multi) | 100 / 100 / 97,37 | 100 / 97,83 / 97,83 | **98,84** | 98,91 | 97,37 do 100 |
| `K11-M38-A` (3.8 low single) | 94,74 / 97,37 / 97,37 | 97,83 / 95,65 / 100 | **97,16** | 97,37 | 94,74 do 100 |
| `K11-M38-B` (3.8 low multi) | 100 / 100 / 100 | 95,65 / 97,83 / 97,83 | **98,55** | 98,91 | 95,65 do 100 |

Zastosowanie R1 (Δ = średnia multi − średnia single, T = 2,83 pp):

| | lite | 3.8 low |
|---|---|---|
| Δ | **+6,56 pp** | **+1,39 pp** |
| (a) \|Δ\| > T | tak | **nie** |
| (b) mediana tego samego znaku | tak (+7,21) | tak (+1,54) |
| (c) żaden przypadek przeciwny o więcej niż T | tak (BUILD-01 +8,77; BUILD-03 +4,35) | tak (BUILD-01 +3,51; BUILD-03 −0,72) |
| Odporność (bez najsłabszego przebiegu słabszego ramienia) | **odporna** (Δ = +6,00 pp > T) | Δ = +0,91 pp, nie spełnia |
| Wyraźność (rozłączne zakresy) | nie (min multi 97,37 < max single 97,83) | nie |
| **Klasyfikacja** | **multi lepszy, odporny, niewyraźny** | **bez rozstrzygalnej różnicy** |

Uwaga interpretacyjna: przewaga lite wynika z liczby wpisów (single 9 do 10, multi 21 do 25), czyli pokrywa więcej faktów, ale kosztem wierności (R2). Ślepy eksport nie ukrywa tej różnicy (rozmiar wpisów zdradza architekturę), por. ograniczenia.

## 4. Wierność (R2)

Wierność = 1 − wymyślone / wpisów (oryginalna ocena automatyczna).

| Seria | Wierność średnia | Przebiegi z wymyślonymi | Wymyślone / wpisów (suma) |
|---|---|---|---|
| `K11-L35-A` | 98,33% | 1 z 6 | 1 / 57 |
| `K11-L35-B` | 97,62% | 3 z 6 | 3 / 133 |
| `K11-M38-A` | 99,12% | 1 z 6 | 1 / 75 |
| `K11-M38-B` | 87,59% | **6 z 6** | 23 / 184 |

Flagi: lite: różnica −0,71 pp (< T), ale wymyślone wpisy w 3 przebiegach multi i w 1 single. **3.8 low: różnica −11,53 pp (> T), wymyślone wpisy w każdym przebiegu multi.** Typowe wymyślone wpisy w multi: segmenty bez podstawy w rozmowie (freelancerzy, koneserzy), usługi techniczne (chmura/CDN), sklepy z aplikacjami. Nie wchodzi do R1; jest wprost przeciwwagą przewagi kompletności.

## 5. Stabilność (R3, opisowo)

| Miara | lite single | lite multi | 3.8 single | 3.8 multi |
|---|---|---|---|---|
| `ALL_BLOCKS` 9/9 | 6/6 | 6/6 | 6/6 | 6/6 |
| Tury (średnia, zakres) | 10,3 (6 do 14) | 6,0 (6) | 7,3 (6 do 10) | 6,0 (6) |
| Wpisy (średnia, zakres) | 9,5 (9 do 10) | 22,2 (21 do 25) | 12,5 (9 do 19) | 30,7 (28 do 35) |
| Propozycje na turę | 0,92 | 3,94 | 1,80 | 5,83 |
| Wywołania agentów (średnia na przebieg) | 0 | 20,5 | 0 | 23,2 |

- Różnica `ALL_BLOCKS`: brak (6/6 we wszystkich).
- Różnica średniej liczby tur ≥ 1: **tak** w obu modelach (multi zawsze 6 tur; single 10,3 i 7,3).
- **Dwumodalność 3.8 low single w BUILD-03 powtórzyła się:** 10, 19 i 19 wpisów (w pilocie 9 albo ok. 20). Multi jej nie ma (29 do 31 wpisów). Multi daje bardziej przewidywalny wynik, ale 2,5 do 3,5 razy większy.
- Odrzucone propozycje (S6): tylko w `K11-M38-B`: 8 razy limit oczekujących, 2 razy „inne”; w pozostałych seriach 0.

## 6. Koszt i czas (R4)

Koszt generatora (bez sędziego), średnia na przebieg; czas ścienny z `EvalRun` (obejmuje sędziego jednakowo w obu architekturach):

| Seria | Koszt generatora [USD] | Z sędzią, seria 6 przebiegów [USD] | Czas ścienny [min] | Czas modelu [min] |
|---|---|---|---|---|
| `K11-L35-A` | 0,0367 | 0,234 | 0,48 | 0,2 |
| `K11-L35-B` | 0,0415 | 0,265 | 0,58 | 0,6 |
| `K11-M38-A` | 0,0628 | 0,392 | 1,03 | 0,8 |
| `K11-M38-B` | 0,1404 | 0,859 | 2,32 | 3,9 |

Łącznie 1,75 USD (szacunek planu: ok. 2,4 USD, zakres 2,0 do 3,5).

| | lite | 3.8 low |
|---|---|---|
| Stosunek kosztu multi/single | **1,13×** | **2,24×** |
| Stosunek czasu ściennego | 1,2× | 2,3× |
| Koszt na +1 pp kompletności | 0,0007 USD | (Δ < T; formalnie 0,056 USD) |
| Czas przebiegu multi ≤ 15 min | tak (maks. 0,6) | tak (maks. 3,9) |
| Rozstrzygnięcie R4 | **multi uzasadniony kosztowo** (R1 = multi lepszy i odporna, koszt ≤ 3×, czas ≤ 15 min) | brak różnicy w R1, koszt 2,24× (< 3×): **opisujemy kompromis bez rekomendacji** |

Bramki operacyjne: **spełnione** we wszystkich 24 przebiegach (ucięcia 0; koszt generatora maks. 0,153 USD ≤ 0,35; czas maks. 3,9 min ≤ 15; największe wyjście czatu/orkiestratora 1974 tokenów ≤ 50% limitu 16 000). Myślenie: w 3.8 low single `reasoningTokens` = 0; w multi 37,6% wyjścia orkiestratora (63% i 68% w dwóch przebiegach BUILD-01), agenci blokowi 0. Błędy agentów: 2 wywołania 429 w `K11-M38-B` BUILD-01 p3 (bez wpływu na przebieg).

## 7. Ważność serii i dryf (R5)

- **Commit i `.env`:** commit `428e1cb8` przez cały pomiar, bez zmian kodu; stałość `.env` potwierdza właściciel.
- **Przerwania infrastruktury:** `K11-M38-A` BUILD-01 p3 powtórzony jako próba 2 po 429; wszystkie 6 przebiegów `K11-M38-B` to próba 2 po jednym zdarzeniu 402 (płatność u dostawcy), po którym powtórka przeszła bez błędów. Reguła dopuszcza ≤ 1 przerwany przebieg na serię bez powtórki; tu przerwane przebiegi **powtórzono i zakończyły się poprawnie**, więc serie uznajemy za ważne, z adnotacją (powtórka próby 2 wszystkich przebiegów `K11-M38-B` zmienia czas startu względem reszty serii, co może mieć wpływ na dryf modelu w ciągu dnia). Błąd sędziego w `K11-L35-B` przebiegu nie unieważnia (zgodnie z regułą).
- **Kontrola dryfu (3.8 low single, `K11-M38-A`) względem pilota:** kompletność 97,16% vs 93,7% w pilocie (różnica +3,46 pp > T) → **adnotacja „dryf modelu lub dnia”**. Pozostałe kryteria w normie: `ALL_BLOCKS` 6/6; tury średnio 7,3 (zakres pilota 6 do 9; jeden przebieg z 10 turami, próba 2); koszt z sędzią 0,065 USD (pilot ok. 0,105). Różnica kompletności może wynikać także z innej oceny (pilot: ocena nieślepa i z korektą zasad po fakcie; seria: ślepa, bez korekty). Wynik R1 się nie zmienia.

## 8. Ograniczenia

- N = 3 na przypadek (6 na serię), bez testów statystycznych; klasyfikacja opiera się na regule R1, nie na istotności.
- Ocena automatyczna jednego oceniającego (model), surowsza od ręcznej o ok. 2,8 pp; kontrola tylko na 4 przebiegach (84 fakty), po jednym na serię; κ = 0,32 przy skrajnie niezrównoważonych kategoriach; zgodność wierności na poziomie wpisów niepotwierdzona (cd938b: różne wpisy przy tej samej liczbie).
- **Ślepota niepełna:** liczba i styl wpisów zdradzają architekturę (single 9 do 10 wpisów, multi 21 do 35), więc ocena automatyczna mogła być (nieświadomie) różna dla ramion; właściciel zna mapowanie serii A/B.
- Kompletność rośnie z liczbą wpisów, a wierność maleje; M8 mierzy je osobno, a R1 nie uwzględnia wierności.
- Seria `K11-M38-B` uruchomiona w całości jako próba 2 (po 402), `K11-M38-A` p3 po 429; seria jednodniowa, jedna lista cen, dryf 3.8 low zaznaczony w sekcji 7.
- Wyniki dotyczą dwóch modeli Gemini i zadania BUILD (2 przypadki), nie wszystkich zadań agenta. Multi nie ma ablacji (wybór „wszyscy agenci”, tańszy model agentów, druga runda korekt poza zakresem).
- Szacunek kosztu z planu był niezmierzony (±50%); faktyczny koszt 1,75 USD jest poniżej środka szacunku.

## 9. Co nie jest zrobione

Wnioski do rozdziału pracy (np. analiza jakościowa wpisów wymyślonych w multi, wpływ limitu `MULTI_AGENT_MAX_PROPOSALS` na wierność) i ewentualne dodatkowe serie (inny przypadek, powtórzenia). Dane pomiarowe pozostają w `eval-wyniki/` poza repozytorium.
