# Plan pilota 10g: kalibracja konfiguracji przed serią właściwą

Stan: plan zaakceptowany przez właściciela 2026-11-28 (z poprawkami: faza A z `--powtorzenia 2`, kolumna `EvalRun.reasoning`, zmiany `LLM_REASONING` i `--reasoning` na gałęzi `feat/reasoning-w-skrypcie`, listy faktów M8 do akceptacji przed fazą A). Dotyczy punktów 19, 21 i 22 „Zmian po akceptacji” w `docs/plan-krok-10.md` (punkt 23 odsyła tutaj).

**Cel pilota.** Nie rankingujemy modeli (to robi seria właściwa). Pilot ustala **konfigurację serii**: który model Gemini jest drugim generatorem (obok `gemini-3.5-flash-lite`), jaki poziom myślenia (`reasoning`), jakie limity wyjścia oraz czy potrzebny jest `chat-v7`. Pomiar zachowuje zasady z kroku 10: te same prompty, schematy i `MAX_STEPS = 3`; ceny jednej listy (przed 1.01.2027); wszystko na płatnym planie Gemini; sędzia stały (`claude-haiku-5-5`, `judge-v1`).

## 1. Myślenie (thinking) w `@ai-sdk/google` 4.0.106: źródło i mapowanie

Ogólne ustawienie `reasoning` AI SDK 7 działa dla `gemini-3.5-flash-lite`, `gemini-3.6-flash` i `gemini-3.8-flash` i **nie wymaga `providerOptions.google`** (źródło: `node_modules/@ai-sdk/google/dist/index.js`, `getGoogleModelCapabilities` oraz `resolveGemini3ThinkingConfig` i `getMinimumThinkingLevelForGemini3Model`; bez wywołań API):

- każdy model `gemini-` poza seriami 1.x i 2.x liczy się jako Gemini 3 i dostaje `thinkingConfig.thinkingLevel`;
- brak `reasoning` albo `provider-default`: SDK nie wysyła `thinkingConfig` (domyślne myślenie modelu; tak działa dziś aplikacja);
- jawne `providerOptions.google.thinkingConfig` miałoby pierwszeństwo, ale nie jest używane.

| `reasoning` | `gemini-3.5-flash-lite` | `gemini-3.6-flash` | `gemini-3.8-flash` |
|---|---|---|---|
| brak / `provider-default` | domyślne | domyślne | domyślne |
| `none`, `minimal` | `minimal` | `minimal` | `low` |
| `low` | `low` | `low` | `low` |
| `medium` | `medium` | `medium` | `medium` |
| `high`, `xhigh`, `max` | `high` | `high` | `high` |

`none` **nie wyłącza** myślenia (ustawia poziom minimalny modelu; dla `gemini-X.Y-flash` od 3.7 wzwyż minimalnym jest `low`, dla 3.6 i wariantów `-lite` `minimal`). Dla 3.8 nie ma więc poziomu poniżej `low`. **Nie wiadomo z kodu:** czy API przyjmie każdy poziom dla każdego modelu i jak mocno zmniejszy myślenie; pokaże to pilot (błąd 400 to `INVALID / PROVIDER_400`).

**Wyjątek od zasady „bez API jednego dostawcy” nie jest potrzebny.** Byłby potrzebny tylko dla `thinkingBudget` (dla Gemini 3 nie istnieje) lub poziomu spoza tabeli; gdyby pilot wykazał, że `low` nie wystarcza, opiszę wyjątek i czekam na decyzję właściciela (punkt 21).

**Poziomy w pilocie:** domyślne i `low` dla 3.6 i 3.8; lite tylko domyślne (0 tokenów myślenia w dotychczasowych pomiarach). `minimal` dla 3.6 tylko jako opcja, jeśli `low` nadal mocno myśli.

## 2. Macierz pilota

**Limity wyjścia:** wspólne `--max-wyjscia 8000 --max-wyjscia-dlugie 16000` (opcja (a) z punktu 17) we wszystkich seriach fazy A, żeby sprawdzić, czy myślenie mieści się z zapasem (reguła: największe `outputTokens` jednego wywołania ≤ 50% limitu). Seria S1–S5 zostaje na 2000 i lite (jak w PR „P”). Limity nie są w kluczu przebiegu, więc **każda kombinacja ma osobne `--serie`**.

**Przypadki:** `BUILD-01` (fikcyjna Kawiarnia), `BUILD-03` (Quibi), `EVAL-01`, `EVAL-03`; `--powtorzenia 2` (4 przebiegi BUILD i 4 EVAL na kombinację, tyle, ile wymaga bramka 3). Z `--sedzia` (3 sądy na przebieg BUILD i EVAL, ok. 0,002 USD).

| Seria | Model | `--reasoning` | Limity |
|---|---|---|---|
| `P10G-L35-D-8K` | `gemini-3.5-flash-lite` | (brak) | 8000/16000 |
| `P10G-M36-D-8K` | `gemini-3.6-flash` | (brak) | 8000/16000 |
| `P10G-M36-L-8K` | `gemini-3.6-flash` | `low` | 8000/16000 |
| `P10G-M38-D-8K` | `gemini-3.8-flash` | (brak) | 8000/16000 |
| `P10G-M38-L-8K` | `gemini-3.8-flash` | `low` | 8000/16000 |
| `P10G-S-2K` | `gemini-3.5-flash-lite` | (brak) | 2000/12000 (CHAT-S1 do S5, 3 powtórzenia) |

**Faza B (stabilność, po decyzji):** `BUILD-01`, `--powtorzenia 3`, dwie wybrane kombinacje (po jednej dla 3.6 i 3.8), serie `P10G-B-M36-<D|L>` i `P10G-B-M38-<D|L>`.

### Polecenia fazy A (PowerShell; bezpieczniki obowiązkowe)
Przed każdą serią tryb na sucho (to samo polecenie bez `--wykonaj`, `--max-koszt-usd` i `--max-tur`). Kod wyjścia: `$LASTEXITCODE` (0 = zakończono, 3 = bezpiecznik, 4 = błąd krytyczny).

```powershell
# 1. lite, myślenie domyślne
npm run eval -- --serie P10G-L35-D-8K --przypadki BUILD-01,BUILD-03,EVAL-01,EVAL-03 --modele gemini-3.5-flash-lite --powtorzenia 2 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 0.50 --max-tur 60
"Kod wyjścia: $LASTEXITCODE"

# 2. 3.6, myślenie domyślne
npm run eval -- --serie P10G-M36-D-8K --przypadki BUILD-01,BUILD-03,EVAL-01,EVAL-03 --modele gemini-3.6-flash --powtorzenia 2 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 2.00 --max-tur 60
"Kod wyjścia: $LASTEXITCODE"

# 3. 3.6, reasoning low
npm run eval -- --serie P10G-M36-L-8K --przypadki BUILD-01,BUILD-03,EVAL-01,EVAL-03 --modele gemini-3.6-flash --reasoning low --powtorzenia 2 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 1.20 --max-tur 60
"Kod wyjścia: $LASTEXITCODE"

# 4. 3.8, myślenie domyślne
npm run eval -- --serie P10G-M38-D-8K --przypadki BUILD-01,BUILD-03,EVAL-01,EVAL-03 --modele gemini-3.8-flash --powtorzenia 2 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 2.00 --max-tur 60
"Kod wyjścia: $LASTEXITCODE"

# 5. 3.8, reasoning low
npm run eval -- --serie P10G-M38-L-8K --przypadki BUILD-01,BUILD-03,EVAL-01,EVAL-03 --modele gemini-3.8-flash --reasoning low --powtorzenia 2 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 1.20 --max-tur 60
"Kod wyjścia: $LASTEXITCODE"

# 6. S1 do S5 na chat-v6 (lite, 2000), 3 powtórzenia
npm run eval -- --serie P10G-S-2K --przypadki CHAT-S1,CHAT-S2,CHAT-S3,CHAT-S4,CHAT-S5 --modele gemini-3.5-flash-lite --powtorzenia 3 --max-wyjscia 2000 --max-wyjscia-dlugie 12000 --wykonaj --max-koszt-usd 0.50 --max-tur 45
"Kod wyjścia: $LASTEXITCODE"
```
`--max-tur 60` mieści 4 przebiegi BUILD po najwyżej 14 tur (56). Bezpieczniki dotyczą jednego uruchomienia polecenia (przy kodzie 3 wznów to samo polecenie: ukończone przebiegi są pomijane, `STOPPED` wraca jako nowa próba).

## 3. Koszt (szacunek niezmierzony) i harmonogram

**Podstawa:** PILOT-2 (BUILD-01 na lite, 11 tur) kosztował 0,0398 USD; zakładam podział ok. 70 tys. tokenów wejścia i 7,5 tys. wyjścia (do sprawdzenia zapytaniem 0 w sekcji 4). Ceny: lite 0,30/2,50, 3.6 i 3.8 po 0,75/3,75 USD za mln tokenów (do 31.12.2026), Haiku 0,10/0,50. Bez myślenia BUILD na 3.x to ok. 0,08 USD. Myślenie domyślne: założenie ok. 2 tys. tokenów na wywołanie (jeden pomiar: 1917 przy limicie 2000), ok. 16 wywołań na BUILD, czyli +0,12 USD (BUILD ok. 0,20); `low`: ok. 0,5 tys. na wywołanie, +0,03 USD (BUILD ok. 0,11). EVAL: 0,0025 (lite), 0,01 (3.x domyślne), 0,0065 (3.x `low`).

| Seria | BUILD (4 przebiegi) | EVAL (4) | Sędzia (8 przebiegów) | Razem |
|---|---|---|---|---|
| `L35-D-8K` | 0,16 | 0,01 | 0,02 | **0,19** |
| `M36-D-8K` | 0,80 | 0,04 | 0,02 | **0,86** |
| `M36-L-8K` | 0,44 | 0,03 | 0,02 | **0,48** |
| `M38-D-8K` | 0,80 | 0,04 | 0,02 | **0,86** |
| `M38-L-8K` | 0,44 | 0,03 | 0,02 | **0,48** |
| `S-2K` (S1–S5 ×3) | | | | **0,09** |
| **Faza A** | | | | **ok. 3,0 USD** (rozrzut 2 do 5) |
| Faza B (6 przebiegów BUILD-01 na 2 kombinacjach) | | | | ok. 0,9 |
| **Razem pilot** | | | | **ok. 3,9 USD, górna granica ok. 6,5 USD** |

Całość na jednej liście cen (przed 1.01.2027). Limity wydatków (konsole): Gemini budżet/alert na płatnym planie; Anthropic (sędzia) mieści się z dużym zapasem.

**Harmonogram (pomiar musi się zmieścić przed 1.01.2027):**

| Termin | Zadanie |
|---|---|
| do 29.11 | `feat/reasoning-w-skrypcie` (kod, migracja, testy), listy faktów M8 do akceptacji |
| 30.11 do 4.12 | faza A (6 serii po kolei, sesje 1 do 2 godzin) |
| 5.12 do 9.12 | zapytania SQL, miara M8 (w pilocie automatyczna dla 16 przebiegów BUILD, ręczna kontrola 4 przebiegów), decyzja o modelu i poziomie |
| 9.12 do 12.12 | faza B (stabilność) |
| do 14.12 | `chat-v7` (osobny PR z pomiarem przed i po, S1–S5), tylko jeśli kryteria z sekcji 6 tego wymagają |
| 16.12 do 26.12 | seria właściwa (zamrożone prompty, przypadki, limity, poziom myślenia) |
| 27.12 do 31.12 | zapas |

## 4. Metryki pilota i zapytania SQL
Metryki: pokrycie bloków, `turnCount` i `endReason`, `reasoningTokens` jako udział w `outputTokens`, ucięcia (`SCHEMA_ERROR / TRUNCATED`), koszt i czas na przypadek, propozycje na turę. Wszystko po `EvalRun.seriesId LIKE 'P10G-%'`; po migracji `reasoning` poziom myślenia jest w `EvalRun.reasoning` (`NULL` = domyślne).

```sql
\encoding UTF8
\pset pager off
\set prefix 'P10G-%'

-- 0. Podział tokenów PILOT-2 (do poprawienia szacunku kosztu)
SELECT sum(l."inputTokens") AS wejscie, sum(l."outputTokens") AS wyjscie, sum(l."costUsd") AS koszt
FROM "EvalRun" r JOIN "LlmCallLog" l ON l."projectId" = r."projectId" WHERE r."seriesId" = 'PILOT-2';

-- 1. Przebiegi: status, tury, powód zakończenia
SELECT r."seriesId", r.reasoning, r."caseId", r.repetition, r.attempt, r.status, r."errorCode", r."turnCount", r."endReason"
FROM "EvalRun" r WHERE r."seriesId" LIKE :'prefix' ORDER BY 1, 3, 4, 5;

-- 2. Pokrycie bloków i liczba wpisów (BUILD)
SELECT r."seriesId", r."caseId", r.repetition,
       count(*) FILTER (WHERE jsonb_array_length(e.value) > 0) AS bloki_z_9,
       sum(jsonb_array_length(e.value)) AS wpisow
FROM "EvalRun" r JOIN "BmcVariant" v ON v."projectId" = r."projectId" AND v."isMain"
CROSS JOIN LATERAL jsonb_each(v.state) e
WHERE r."seriesId" LIKE :'prefix' AND r.kind = 'BUILD' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- 3. Myślenie: udział reasoningTokens w outputTokens, największe wyjście na wywołanie i margines do limitu
SELECT r."seriesId", l.operation, count(*) AS wywolan,
       sum(l."outputTokens") AS wyjscie, sum(l."reasoningTokens") AS myslenie,
       round(100.0 * sum(l."reasoningTokens") / NULLIF(sum(l."outputTokens"), 0), 1) AS proc_myslenia,
       max(l."outputTokens") AS max_wyjscie, max(r."maxOutputTokens") AS limit_czatu,
       round(100.0 * max(l."outputTokens") / max(r."maxOutputTokens"), 1) AS proc_limitu
FROM "EvalRun" r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" LIKE :'prefix' GROUP BY r."seriesId", l.operation ORDER BY 1, 2;

-- 4. Ucięcia i inne statusy wywołań (SCHEMA_ERROR / TRUNCATED, błędy dostawcy)
SELECT r."seriesId", l.operation, l.status, l."errorCode", count(*) AS wywolan
FROM "EvalRun" r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" LIKE :'prefix' AND l.status <> 'OK' GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3;

-- 5. Koszt, czas i wywołania na przypadek
SELECT r."seriesId", r."caseId", r.repetition, r.attempt, count(*) AS wywolan, sum(l."stepCount") AS krokow,
       round(sum(l."costUsd")::numeric, 4) AS koszt_usd, round(sum(l."durationMs") / 1000.0) AS sekund
FROM "EvalRun" r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" LIKE :'prefix' GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4;

-- 6. Propozycje na turę (odpowiedzi agenta z propozycjami i pytaniami)
SELECT r."seriesId", r."caseId", r.repetition, count(*) AS odpowiedzi,
       sum((SELECT count(*) FROM jsonb_array_elements(c.parts) x WHERE x->>'type' = 'tool-propose_block_change')) AS propozycji,
       round(sum((SELECT count(*) FROM jsonb_array_elements(c.parts) x WHERE x->>'type' = 'tool-propose_block_change'))::numeric / count(*), 2) AS propozycji_na_ture,
       sum((SELECT count(*) FROM jsonb_array_elements(c.parts) x WHERE x->>'type' = 'tool-ask_clarification')) AS pytan
FROM "EvalRun" r JOIN "ChatMessage" c ON c."projectId" = r."projectId" AND c.role = 'ASSISTANT'
WHERE r."seriesId" LIKE :'prefix' AND r.kind = 'BUILD' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- 7. Oceny AI i sędziego w przebiegach (źródło, trigger, liczba)
SELECT r."seriesId", r."caseId", e.source, e.trigger, count(*) AS ocen
FROM "EvalRun" r JOIN "EvaluationResult" e ON e."projectId" = r."projectId"
WHERE r."seriesId" LIKE :'prefix' GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3;
```
Dla `P10G-S-2K` metryki M1 do M10 z PR „P” liczysz zapytaniami Q2 do Q7 z `docs/plan-pr-p.md`, podmieniając wzorzec projektów na `EV-P10G-S-2K-%`.

## 5. Miara kompletności faktów (M8) dla BUILD

**Zmiana (2026-11-28, decyzja właściciela): w pilocie M8 jest automatyczna, w serii właściwej ręczna.** Ocenę wszystkich 16 przebiegów BUILD pilota (4 kombinacje × `BUILD-01` i `BUILD-03` × 2 powtórzenia) wykonuje Claude Code według list faktów i zasad z `docs/pilot-10g-fakty.md`; właściciel ocenia ręcznie 4 przebiegi kontrolne, a zgodność obu ocen jest miarą wiarygodności oceny automatycznej. W serii właściwej M8 zostaje ręczna (i ślepa), więc ocena automatyczna służy wyłącznie decyzji o konfiguracji w pilocie i nie wchodzi do wyników pracy jako pomiar.
- **Wejście:** wpisy wariantu głównego z jednego zapytania SQL (`eval-wyniki/pilot-10g-m8-wpisy.csv`: seria, przypadek, powtórzenie, blok, numer wpisu w bloku, treść, pochodzenie). Oceniający nie widzi nic poza wpisami i listą faktów (ani wiadomości agenta, ani oceny sędziego).
- **Wyjście automatyczne:** `eval-wyniki/pilot-10g-m8-auto.csv` w formacie szablonu (kolumny jak niżej) plus ocena każdego faktu (`P`/`C`/`B`) zapisana w uwagach lub osobnym pliku pomocniczym; plik `pilot-10g-m8.csv` zawiera wyłącznie oceny ręczne właściciela i nie jest wypełniany automatycznie.
- **Zgodność na 4 przebiegach kontrolnych** (wybiera właściciel; ocena ręczna bez wglądu w automatyczną): (a) zgodność fakt po fakcie = liczba faktów z tą samą oceną `P`/`C`/`B` / liczba faktów; (b) współczynnik κ Cohena dla trzech kategorii na wszystkich faktach kontrolnych razem; (c) różnica kompletności (punkty procentowe) i wierności dla każdego przebiegu; (d) lista rozbieżności z uzasadnieniem. Różnice kompletności między kombinacjami mniejsze niż średnia bezwzględna różnica ocen automatycznej i ręcznej uznajemy za nierozstrzygające dla M8 (decyzja opiera się wtedy na pozostałych kryteriach).
- **Ograniczenia:** oceniający jest modelem (Claude), pilot nie jest ślepy, a lista faktów i zasady są te same dla obu ocen; zgodność na 4 przebiegach (ok. 80 faktów) daje tylko orientacyjną miarę.

Procedura (obie oceny):
`ALL_BLOCKS` mierzy pokrycie bloków (co najmniej 1 wpis w każdym z 9), nie kompletność faktów (w `PILOT-2` było 10 wpisów przy ok. 20 faktach w wiadomościach). M8 uzupełnia tę miarę.

1. **Lista faktów** każdego przypadku (`BUILD-01` i `BUILD-03`): atomowe fakty z **wiadomości 2 do 5** skryptu (nie z opisu w wiadomości 1 ani z polecenia końcowego), ponumerowane i przypisane do bloków. Listy do akceptacji właściciela przed fazą A (`docs/pilot-10g-fakty.md`).
2. **Ocena przebiegu:** stan płótna po przebiegu (z pliku `pilot-10g-m8-wpisy.csv`, z aplikacji albo zapytania 2 i stanu wariantu) porównujesz z listą. Dla każdego faktu: `P` (pokryty wpisem w odpowiednim bloku), `C` (częściowo), `B` (brak). Osobno liczysz **wpisy wymyślone** (informacja bez pokrycia w żadnej z wiadomości 1 do 5).
3. **Wzory:** kompletność = (P + 0,5·C) / liczba faktów; wierność = 1 − wymyślone / liczba wpisów; dodatkowo ocena 0/1/2 „kompletność” z rubryki metodyki pomiaru.
4. **Zapis:** oceny ręczne w `eval-wyniki/pilot-10g-m8.csv`, automatyczne w `eval-wyniki/pilot-10g-m8-auto.csv` (folder w `.gitignore`, UTF-8 z BOM), kolumny: `seria, przypadek, model, reasoning, powtorzenie, fakty, P, C, B, wymyslone, wpisow, kompletnosc, wiernosc, uwagi`. Do repozytorium (PR 10g) trafia tylko tabela zbiorcza. Pilot nie jest ślepy (model znany); ślepa próba obowiązuje w serii właściwej.

## 6. Kryteria decyzji po pilocie

**Bramki operacyjne kombinacji** (wszystkie przebiegi, zapytania z sekcji 4):
1. Brak ucięć (`SCHEMA_ERROR / TRUNCATED` = 0) i `max_wyjscie` ≤ 50% limitu.
2. Brak `INVALID` z powodu błędów dostawcy (np. 400 dla poziomu myślenia, 429 lub 503 po ponowieniach).
3. Pokrycie 9/9 i `ALL_BLOCKS` w co najmniej 3 z 4 przebiegów BUILD.
4. Koszt BUILD ≤ 0,35 USD i czas BUILD ≤ 15 minut (wariant minimalny serii ok. 6 USD).

**Wynik fazy A: błędy sędziego (2026-11-28).** W serii `P10G-M38-L-8K` trzy przebiegi mają status `INVALID`, ale przyczyną jest wyłącznie sędzia (`judge_bmc`, `claude-haiku-5-5`: `SCHEMA_ERROR / INVALID_RESPONSE`, 3 z ok. 118 wywołań sędziego); generator zadziałał poprawnie. Po błędzie ówczesny runner przerywał ocenianie przebiegu, więc w tej serii jest 19 ocen sędziego zamiast 24. **Zasady analizy:**
- Te trzy przebiegi traktujemy jako **„generator OK, brak części ocen sędziego”**. Status `INVALID` w bazie zostaje (danych nie zmieniamy), ale w metrykach generatora (pokrycie bloków, tury, koszt, M8) są pełnoprawne, a braki ocen sędziego opisujemy osobno (zapytanie: oczekiwane 3 oceny na przebieg BUILD i EVAL, `EvaluationResult` z `source = 'JUDGE'`).
- **Nie liczą się do bramki 2** (ta dotyczy błędów dostawcy generatora, np. 400 dla poziomu myślenia, 429 lub 503 po ponowieniach).
- Brakujących ocen nie uzupełniamy (bez trybu `--tylko-sedzia`); seria `P10G-M38-L-8K` zostaje z 19 ocenami.
- Poprawka runnera (PR `fix/sedzia-w-runnerze`): błąd sędziego nie zmienia statusu przebiegu; przy `SCHEMA` jedno ponowienie, a po nieudanym ponowieniu (i od razu przy `PROVIDER` i `SAVE_FAILED`) ocena jest pomijana; `CONFIG` nadal kończy serię. Dotyczy przebiegów po poprawce (kolejne serie fazy A i B).

**Wybór:**
- **Drugi model generujący:** `gemini-3.8-flash`, jeśli przechodzi bramki; w przeciwnym razie `gemini-3.6-flash`. Jeśli oba przechodzą, rozstrzyga mniejszy koszt i czas przy kompletności M8 nie niższej niż 90% wartości przy domyślnym myśleniu (ceny obu są równe, punkt 19).
- **Poziom myślenia:** najniższy koszt i czas spośród poziomów spełniających bramki i warunek 90% M8; jest parametrem modelu w serii, opisanym w pracy (prompty i limity wspólne).
- **Limity:** 8000/16000, jeśli bramka 1 przechodzi dla obu 3.x; inaczej wracamy do punktu 17 (opcja (b) lub wyższy limit).
- **`chat-v7`:** robimy (osobny PR `fix/prompt-chat-v7`, pomiar przed i po na S1–S5, 3 serie na fazę), jeśli na obu modelach 3.x co najmniej połowa przebiegów BUILD nie kończy się `ALL_BLOCKS` albo średnio wymaga ≥ 10 tur przy ok. 1 propozycji na turę. Jeśli 3.x same proponują wiele wpisów na turę (zapytanie 6: > 1), problem jest specyficzny dla lite: `chat-v7` odpada, a obserwacja trafia do pracy. Termin: zmergowany do 14.12.

## 7. Zmiany w kodzie
1. `LLM_REASONING` (config), przekazanie `reasoning` do `streamText` i `generateText` **tylko dla modelu `chat`** (sędzia bez zmian), argument skryptu `--reasoning`, zapis w `EvalRun.reasoning` (nowa kolumna `String?`, `NULL` = domyślne myślenie). Bez ustawienia opcje wywołań są identyczne jak dziś (brak pola `reasoning`); testy to pilnują. Gałąź `feat/reasoning-w-skrypcie`, migracja po zgodzie na diff schematu.
2. Poza tym bez zmian: nie zmieniamy promptów, narzędzi, schematów ani `chat-v6` w pilocie.

## 8. Zastrzeżenia
Małe N (pilot, bez testów statystycznych); pilot nie jest ślepy; szacunki kosztu niezmierzone (rozrzut ±50%); myślenie 3.x zależy od modelu i może zmieniać się między dniami; ceny 3.6 i 3.8 rosną od 1.01.2027 (jedna lista cen w całej serii); pilot na `chat-v6` (po ewentualnym `chat-v7` seria właściwa wymaga zamrożenia nowego promptu).
