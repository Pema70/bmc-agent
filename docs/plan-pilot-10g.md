# Plan pilota 10g: kalibracja konfiguracji przed serią właściwą

Stan: plan zaakceptowany przez właściciela 2026-11-28 (z poprawkami: faza A z `--powtorzenia 2`, kolumna `EvalRun.reasoning`, zmiany `LLM_REASONING` i `--reasoning` na gałęzi `feat/reasoning-w-skrypcie`, listy faktów M8 do akceptacji przed fazą A). Dotyczy punktów 19, 21 i 22 „Zmian po akceptacji” w `docs/plan-krok-10.md` (punkt 23 odsyła tutaj). **Stan końcowy: pilot zakończony, wynik i konfiguracja serii właściwej w sekcji 6, tabela zbiorcza M8 w sekcji 9.**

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

**Faza B (stabilność; zmiana po fazie A):** `BUILD-01` i `BUILD-03`, `--powtorzenia 3` (6 przebiegów BUILD na serię), z `--sedzia`. Seria `P10G-M38-L-16K` (`gemini-3.8-flash`, `--reasoning low`, limity 16000/16000) i rezerwa `P10G-M36-L-8K-B` (`gemini-3.6-flash`, `--reasoning low`, 8000/16000). Polecenia i zapytania SQL: niżej.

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

### Polecenia fazy B (PowerShell; bezpieczniki obowiązkowe)
Decyzja po fazie A (sekcja 6): `gemini-3.8-flash`, `--reasoning low`, limit czatu 16000; seria `P10G-M36-L-8K-B` (3.6, `low`, 8000/16000) to rezerwa. Oba na `BUILD-01` i `BUILD-03`, `--powtorzenia 3` (6 przebiegów BUILD na serię), z `--sedzia`. Bezpieczniki: `--max-tur 90` mieści 6 przebiegów po najwyżej 14 tur (84); `--max-koszt-usd 2.20` to 6 × 0,35 (próg bramki 4) z marginesem, więc zatrzyma serię dopiero, gdy koszt przekroczy bramkę. Przed serią tryb na sucho (to samo bez `--wykonaj`, `--max-koszt-usd` i `--max-tur`). Stderr idzie do pliku w `eval-wyniki\` (folder w `.gitignore`), żeby zachować nowy log powodu błędu sędziego (`cmd /c`, bo przekierowanie stderr w PowerShell 5.1 opakowuje wiersze w komunikaty błędów); stdout zostaje w konsoli. Serie uruchamiamy po kolei. Przy kodzie 3 wznów to samo polecenie (ukończone przebiegi są pomijane, `STOPPED` wraca jako nowa próba).

```powershell
# Tryb na sucho (seria główna)
npm run eval -- --serie P10G-M38-L-16K --przypadki BUILD-01,BUILD-03 --modele gemini-3.8-flash --reasoning low --powtorzenia 3 --sedzia --max-wyjscia 16000 --max-wyjscia-dlugie 16000

# B1. 3.8, reasoning low, limit czatu 16000
cmd /c "npm run eval -- --serie P10G-M38-L-16K --przypadki BUILD-01,BUILD-03 --modele gemini-3.8-flash --reasoning low --powtorzenia 3 --sedzia --max-wyjscia 16000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 2.20 --max-tur 90 2> eval-wyniki\faza-b-M38-L-16K-stderr.log"
"Kod wyjścia: $LASTEXITCODE"

# B2. rezerwa: 3.6, reasoning low, 8000/16000
cmd /c "npm run eval -- --serie P10G-M36-L-8K-B --przypadki BUILD-01,BUILD-03 --modele gemini-3.6-flash --reasoning low --powtorzenia 3 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 2.20 --max-tur 90 2> eval-wyniki\faza-b-M36-L-8K-B-stderr.log"
"Kod wyjścia: $LASTEXITCODE"

# Powody błędów schematu sędziego z logu stderr (po serii)
Select-String -Path eval-wyniki\faza-b-*-stderr.log -Pattern "Odpowiedź niezgodna ze schematem" -Encoding utf8
```
Linie logu mają postać `[judge] Odpowiedź niezgodna ze schematem (operacja judge_bmc, finishReason …): <pole> [<kod reguły>]: <komunikat>`; bez treści odpowiedzi modelu. Ścieżka pola i reguła (np. `feasibility.justification [too_big]`) rozstrzygają przyczynę błędów sędziego.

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
| Faza B (2 serie × 6 przebiegów BUILD z sędzią, zmiana po fazie A) | | | | ok. 1,4 (do 4,2 przy kosztach na poziomie bramki 4) |
| **Razem pilot** | | | | **ok. 4,4 USD, górna granica ok. 9 USD** |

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

### Zapytania fazy B (bramki 1–4 i błędy sędziego)
Plik: `eval-wyniki/pilot-10g-faza-b.sql` (uruchamianie jak zapytanie M8: `docker compose cp` pliku do kontenera i `psql -f`). Zapytania G1 do G4 odpowiadają bramkom 1 do 4 z sekcji 6, G5 to dane pomocnicze (propozycje na turę), J1 i J2 dotyczą błędów sędziego. **Próg bramki 3 przy 6 przebiegach BUILD na serię:** `ALL_BLOCKS` z 9/9 w co najmniej 5 z 6 (proporcjonalnie do 3 z 4 w fazie A). Bramka 1 przy limicie 16000: największe wyjście czatu ≤ 8000 tokenów (w fazie A 3.8 `low` miało 55% z 8000, czyli ok. 4,4 tys.).

```sql
-- Pilot 10g, faza B: bramki 1-4 i błędy sędziego. Tylko odczyt.
-- Uruchomienie: docker compose cp eval-wyniki/pilot-10g-faza-b.sql db:/tmp/fb.sql ; docker compose exec -T db psql -U bmc -d bmc_dev -f /tmp/fb.sql
\encoding UTF8
\pset pager off
\set serie_b '(''P10G-M38-L-16K'', ''P10G-M36-L-8K-B'')'

-- B0. Przebiegi: status, tury, powód zakończenia, poziom myślenia i limit, czas ścienny (od startu do końca, z sędzią).
SELECT r."seriesId", r."caseId", r.repetition, r.attempt, r.status, r."errorCode", r."turnCount", r."endReason",
       r.reasoning, r."maxOutputTokens" AS limit_czatu, round(extract(epoch FROM (r."finishedAt" - r."startedAt")) / 60.0, 1) AS minut
FROM "EvalRun" r WHERE r."seriesId" IN :serie_b ORDER BY 1, 2, 3, 4;

-- G1. Bramka 1: ucięcia (wszystkie operacje) i największe wyjście wywołania czatu względem limitu (próg 50%), udział myślenia.
SELECT r."seriesId",
       count(*) FILTER (WHERE l."errorCode" = 'TRUNCATED') AS uciecia,
       max(l."outputTokens") FILTER (WHERE l.operation = 'chat') AS max_wyjscie_czatu,
       max(r."maxOutputTokens") AS limit_czatu,
       round(100.0 * max(l."outputTokens") FILTER (WHERE l.operation = 'chat') / max(r."maxOutputTokens"), 1) AS proc_limitu,
       round(100.0 * sum(l."reasoningTokens") FILTER (WHERE l.operation = 'chat')
             / NULLIF(sum(l."outputTokens") FILTER (WHERE l.operation = 'chat'), 0), 1) AS proc_myslenia
FROM "EvalRun" r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" IN :serie_b GROUP BY 1 ORDER BY 1;

-- G2. Bramka 2: status przebiegów oraz wywołania inne niż OK (bez sędziego; jego błędy są w J1 i J2).
SELECT r."seriesId", r.status, r."errorCode", count(*) AS przebiegow
FROM "EvalRun" r WHERE r."seriesId" IN :serie_b GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

SELECT r."seriesId", l.operation, l.status, l."errorCode", count(*) AS wywolan
FROM "EvalRun" r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" IN :serie_b AND l.status <> 'OK' AND l.operation <> 'judge_bmc'
GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3;

-- G3. Bramka 3: pokrycie bloków i ALL_BLOCKS (6 przebiegów BUILD na serię; próg: co najmniej 5 z 6). Najpierw per przebieg, potem per seria.
WITH b AS (
  SELECT r."seriesId", r."caseId", r.repetition, r.status, r."endReason", r."turnCount",
         (SELECT count(*) FROM jsonb_each(v.state) e WHERE jsonb_array_length(e.value) > 0) AS bloki,
         (SELECT sum(jsonb_array_length(e.value)) FROM jsonb_each(v.state) e) AS wpisow
  FROM "EvalRun" r JOIN "BmcVariant" v ON v."projectId" = r."projectId" AND v."isMain"
  WHERE r."seriesId" IN :serie_b AND r.kind = 'BUILD'
)
SELECT * FROM b ORDER BY 1, 2, 3;

WITH b AS (
  SELECT r."seriesId", r."endReason",
         (SELECT count(*) FROM jsonb_each(v.state) e WHERE jsonb_array_length(e.value) > 0) AS bloki, r."turnCount"
  FROM "EvalRun" r JOIN "BmcVariant" v ON v."projectId" = r."projectId" AND v."isMain"
  WHERE r."seriesId" IN :serie_b AND r.kind = 'BUILD'
)
SELECT "seriesId", count(*) AS przebiegow_build,
       count(*) FILTER (WHERE "endReason" = 'ALL_BLOCKS' AND bloki = 9) AS all_blocks_9z9,
       round(avg("turnCount"), 1) AS sr_tur, max("turnCount") AS max_tur
FROM b GROUP BY 1 ORDER BY 1;

-- G4. Bramka 4: koszt (wszystkie wywołania projektu, z sędzią) i czas na przebieg BUILD; progi 0,35 USD i 15 minut.
SELECT r."seriesId", r."caseId", r.repetition, count(*) AS wywolan,
       round(sum(l."costUsd")::numeric, 4) AS koszt_usd,
       count(*) FILTER (WHERE l."costUsd" IS NULL AND l.status = 'OK') AS bez_kosztu,
       round(sum(l."durationMs") / 60000.0, 1) AS minut_modelu,
       round(extract(epoch FROM (max(r."finishedAt") - max(r."startedAt"))) / 60.0, 1) AS minut_scienny,
       (sum(l."costUsd") > 0.35) AS ponad_koszt, (extract(epoch FROM (max(r."finishedAt") - max(r."startedAt"))) / 60.0 > 15) AS ponad_czas
FROM "EvalRun" r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" IN :serie_b AND r.kind = 'BUILD' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- G5 (pomocnicze). Propozycje na turę i pytania doprecyzowujące.
SELECT r."seriesId", r."caseId", r.repetition, count(*) AS odpowiedzi,
       sum((SELECT count(*) FROM jsonb_array_elements(c.parts) x WHERE x->>'type' = 'tool-propose_block_change')) AS propozycji,
       round(sum((SELECT count(*) FROM jsonb_array_elements(c.parts) x WHERE x->>'type' = 'tool-propose_block_change'))::numeric / count(*), 2) AS propozycji_na_ture,
       sum((SELECT count(*) FROM jsonb_array_elements(c.parts) x WHERE x->>'type' = 'tool-ask_clarification')) AS pytan
FROM "EvalRun" r JOIN "ChatMessage" c ON c."projectId" = r."projectId" AND c.role = 'ASSISTANT'
WHERE r."seriesId" IN :serie_b AND r.kind = 'BUILD' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- J1. Błędy sędziego: nieudane wywołania judge_bmc (status i errorCode; powód reguły schematu jest w logu stderr, nie w bazie).
SELECT r."seriesId", l.status, l."errorCode", count(*) AS wywolan, round(avg(l."outputTokens")) AS sr_wyjscie, max(l."outputTokens") AS max_wyjscie
FROM "EvalRun" r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" IN :serie_b AND l.operation = 'judge_bmc' AND l.status <> 'OK'
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- J2. Oceny sędziego na przebieg: zapisane (oczekiwane 3), nieudane wywołania i brakujące oceny (3 minus zapisane).
SELECT r."seriesId", r."caseId", r.repetition, r.status,
       (SELECT count(*) FROM "EvaluationResult" e WHERE e."projectId" = r."projectId" AND e.source = 'JUDGE') AS zapisane,
       (SELECT count(*) FROM "LlmCallLog" l WHERE l."projectId" = r."projectId" AND l.operation = 'judge_bmc' AND l.status <> 'OK') AS nieudane_wywolania,
       3 - (SELECT count(*) FROM "EvaluationResult" e WHERE e."projectId" = r."projectId" AND e.source = 'JUDGE') AS brakujace
FROM "EvalRun" r WHERE r."seriesId" IN :serie_b AND r.kind = 'BUILD' ORDER BY 1, 2, 3;
```

## 5. Miara kompletności faktów (M8) dla BUILD

**Zmiana (2026-11-28, decyzja właściciela): w pilocie M8 jest automatyczna, w serii właściwej ręczna.** Ocenę wszystkich 16 przebiegów BUILD pilota (4 kombinacje × `BUILD-01` i `BUILD-03` × 2 powtórzenia) wykonuje Claude Code według list faktów i zasad z `docs/pilot-10g-fakty.md`; ocena kontrolna ręczna (autor), 4 przebiegi, a zgodność obu ocen jest miarą wiarygodności oceny automatycznej. W serii właściwej M8 zostaje ręczna (i ślepa), więc ocena automatyczna służy wyłącznie decyzji o konfiguracji w pilocie i nie wchodzi do wyników pracy jako pomiar.
- **Wejście:** wpisy wariantu głównego z jednego zapytania SQL (`eval-wyniki/pilot-10g-m8-wpisy.csv`: seria, przypadek, powtórzenie, blok, numer wpisu w bloku, treść, pochodzenie). Oceniający nie widzi nic poza wpisami i listą faktów (ani wiadomości agenta, ani oceny sędziego).
- **Wyjście automatyczne:** `eval-wyniki/pilot-10g-m8-auto.csv` w formacie szablonu (kolumny jak niżej) plus ocena każdego faktu (`P`/`C`/`B`) zapisana w uwagach lub osobnym pliku pomocniczym; plik `pilot-10g-m8.csv` zawiera wyłącznie ocenę kontrolną ręczną (autor) i nie jest wypełniany automatycznie.
- **Zgodność na 4 przebiegach kontrolnych** (ocena kontrolna ręczna (autor), 4 przebiegi): (a) zgodność fakt po fakcie = liczba faktów z tą samą oceną `P`/`C`/`B` / liczba faktów; (b) współczynnik κ Cohena dla trzech kategorii na wszystkich faktach kontrolnych razem; (c) różnica kompletności (punkty procentowe) i wierności dla każdego przebiegu; (d) lista rozbieżności z uzasadnieniem. Różnice kompletności między kombinacjami mniejsze niż średnia bezwzględna różnica ocen automatycznej i ręcznej uznajemy za nierozstrzygające dla M8 (decyzja opiera się wtedy na pozostałych kryteriach).
- **Ograniczenia:** oceniający jest modelem (Claude), pilot nie jest ślepy, a lista faktów i zasady są te same dla obu ocen; zgodność na 4 przebiegach (ok. 80 faktów) daje tylko orientacyjną miarę.

**Wynik zgodności przed korektą zastosowania zasady (2026-11-28; po korekcie: sekcja 6; ocena kontrolna ręczna (autor), 4 przebiegi: `P10G-M36-D-8K` BUILD-01 p1, `P10G-M36-L-8K` BUILD-03 p1, `P10G-M38-D-8K` BUILD-01 p1, `P10G-M38-L-8K` BUILD-03 p1; 84 fakty).** Zgodność fakt po fakcie **94,0%** (79 z 84), **κ Cohena = 0,664**, średnia bezwzględna różnica kompletności **2,72 pp**. Wszystkie 5 rozbieżności idzie w jedną stronę: **ocena automatyczna jest surowsza od ręcznej** (różnice kompletności: M36-D BUILD-01 0, M38-D BUILD-01 0, M36-L BUILD-03 −8,7 pp, M38-L BUILD-03 −2,2 pp; wierność w obu ocenach 1,000). Rozbieżności: fakt 6 (znani twórcy i aktorzy w propozycji wartości, treść tylko w innych blokach: automatyczna `B`, ręczna `C`), fakt 11 (reklamy bez słów „w wersji tańszej”: `C` kontra `P`), fakty 22 i 23 w M36-L BUILD-03 (uogólnione: `C` kontra `P`), fakt 5 w M38-L BUILD-03 (pion i poziom bez słowa „telefon”: `C` kontra `P`). Plik z parami ocen: `eval-wyniki/pilot-10g-m8-zgodnosc.csv`.

**Wrażliwość kompletności M8 (średnia z 4 przebiegów BUILD na kombinację).** Do decyzji używamy oryginalnej oceny automatycznej (wersji „v2” nie robimy); kolumny 3 i 4 pokazują, jak bardzo wynik zależy od surowości oceny:

| Kombinacja | Automatyczna (oryginał) | Z ocenami ręcznymi w 4 kontrolnych | Z poprawkami reguł z rozbieżności w pozostałych 12 (wrażliwość, post hoc) |
|---|---|---|---|
| `M36-D` | 0,903 | 0,903 | 0,919 |
| `M36-L` | 0,887 | 0,908 | 0,919 |
| `M38-D` | 0,916 | 0,916 | 0,932 |
| `M38-L` | 0,952 | 0,957 | 0,963 |

Przewaga `M38-L` o 3 do 4 pp trzyma się we wszystkich wariantach (źródło: BUILD-03, pokrycie reklamodawców i formatu pionowego/poziomego). Różnice między `M36-D`, `M36-L` i `M38-D` są mniejsze niż próg 2,72 pp lub zależą od wariantu, więc są **nierozstrzygające dla M8**. Ograniczenia: 5 rozbieżności na 84 faktach (przedział κ szeroki), jedna ocena kontrolna na fakt, oceniający automatyczny jest modelem.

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

**Decyzja po fazie A (właściciel).** Drugi model generujący i poziom myślenia: **`gemini-3.8-flash` z `--reasoning low`**. Uzasadnienie:
- `P10G-M38-L-8K` nie przeszedł bramki 1 tylko przez limit: największe wyjście 55% z 8000 (próg 50%); bez ucięć. Dlatego **w fazie B limit czatu 16000**.
- `P10G-M38-D` odpada: 98,6% limitu (7891 z 8000, myślenie 91% wyjścia) i najwyższy koszt. `M36-L` (17,4% limitu) zostaje rezerwą w fazie B.
- Kompletność M8: przewaga `M38-L` jest odporna na surowość oceny (tabela wrażliwości w sekcji 5); różnice między pozostałymi kombinacjami nierozstrzygające.
- **`chat-v7` nie robimy:** kryterium z tej sekcji nie jest spełnione. `gemini-3.8-flash` z `low` proponuje 1 do 3,5 wpisu na turę i kończy `ALL_BLOCKS` w 4 z 4 przebiegów BUILD. Problem „jedna propozycja na turę” dotyczy `gemini-3.5-flash-lite` i zostaje w `docs/zadania.md` jako obserwacja do pracy.

**Reguła rozstrzygnięcia po fazie B (ustalona 2026-11-28, przed oceną M8 fazy B; wyniki M8 fazy B nie były znane w chwili ustalenia reguły).** Faza B: obie serie przechodzą bramki 1 do 4 (`P10G-M38-L-16K`: 6/6 `ALL_BLOCKS`, największe wyjście 27,0% limitu 16000, koszt 0,631 USD; `P10G-M36-L-8K-B`: 6/6, 11,7% limitu 8000, koszt 0,622 USD; sędzia 18/18 w obu), więc reguła z „Wyboru” (mniejszy koszt i czas) prowadziłaby do `gemini-3.6-flash`, chyba że M8 wskaże wyraźną przewagę `gemini-3.8-flash`. Właściciel zaakceptował regułę:
- **Wybieramy `gemini-3.8-flash` z `--reasoning low` (limity 16000/16000), jeśli jego średnia kompletność M8 ze wszystkich przebiegów BUILD fazy A i B razem jest wyższa od średniej `gemini-3.6-flash` z `low` o więcej niż 2,72 pp** (średnia bezwzględna różnica ocen automatycznej i ręcznej z 4 przebiegów kontrolnych). **W przeciwnym razie wybieramy `gemini-3.6-flash` z `--reasoning low` (8000/16000).**
- **Definicja miary:** średnia arytmetyczna kompletności M8 (wzór z sekcji 5) po przebiegach BUILD, każdy przebieg z równą wagą: po 10 przebiegów na kombinację (faza A: serie `P10G-M38-L-8K` i `P10G-M36-L-8K`, po 4; faza B: `P10G-M38-L-16K` i `P10G-M36-L-8K-B`, po 6). Podstawą jest **oryginalna ocena automatyczna** (bez wersji „v2”). Wrażliwość (oceny ręczne w przebiegach kontrolnych, poprawki reguł z rozbieżności) podajemy obok, jako kontrolę, ale nie zmienia ona wyniku reguły. Wierność podajemy obok, nie wchodzi do reguły.
- Wynik reguły i uzasadnienie do pracy: niżej, po ocenie M8 fazy B.

**Wynik fazy B: bramki i zestawienie faz A i B (BUILD, 3.8 low i 3.6 low).** Wszystkie przebiegi `OK` w fazie B, bez ucięć i bez błędów dostawcy, sędzia 18/18 ocen w obu seriach (0 nieudanych wywołań). Koszt i czas obejmują wszystkie wywołania projektu (z sędzią); „wyjście” to największe `outputTokens` jednego wywołania czatu.

| Seria | Przebiegi BUILD | `ALL_BLOCKS` 9/9 | Tury: średnia (zakres) | Koszt na przebieg: średnia (maks.) USD | Czas modelu: średnia (maks.) min | Największe wyjście (% limitu) | Myślenie w wyjściu czatu |
|---|---|---|---|---|---|---|---|
| `P10G-M38-L-8K` (A, 8000) | 4 (3 × `INVALID` z powodu sędziego) | 4/4 | 6,8 (6 do 9) | 0,102 (0,125) | 1,8 (2,4) | 4396 (55,0%) | 76,5% |
| `P10G-M38-L-16K` (B, 16000) | 6 | 6/6 | 7,0 (6 do 9) | 0,105 (0,134) | 1,7 (2,0) | 4322 (27,0%) | 75,3% |
| `P10G-M36-L-8K` (A, 8000) | 4 | 4/4 | 8,5 (6 do 10) | 0,100 (0,116) | 0,9 (0,9) | 1393 (17,4%) | 52,4% |
| `P10G-M36-L-8K-B` (B, 8000) | 6 | 6/6 | 8,2 (6 do 10) | 0,104 (0,122) | 0,9 (1,2) | 937 (11,7%) | 52,4% |

Bramki 1 do 4 przechodzą w obu seriach fazy B (próg bramki 3: co najmniej 5 z 6; bramka 1 przy 16000: wyjście ≤ 8000, jest 4322). Szczyt wyjścia 3.8 `low` nie zależy od limitu (ok. 4,3 do 4,4 tys. tokenów w obu fazach), więc przy 8000 bramka 1 nie przechodzi, a przy 16000 ma dwukrotny zapas. Udział myślenia zmienia się między przebiegami (od 0% do 85% wyjścia czatu przy `low`), więc `low` nie gwarantuje niskiego myślenia na 3.8.

**Wynik reguły rozstrzygnięcia przed korektą zastosowania zasady (M8, ocena automatyczna oryginalna; faza B: `eval-wyniki/pilot-10g-m8-faza-b-auto.csv`, fakty: `…-auto-fakty.csv`; po 10 przebiegów na kombinację, równe wagi).**

| Miara | `gemini-3.8-flash` low | `gemini-3.6-flash` low | Różnica |
|---|---|---|---|
| Średnia kompletność M8, A i B razem (reguła) | **0,937** | **0,882** | **+5,51 pp** (próg 2,72) |
| Faza A (4 przebiegi) / faza B (6) | 0,952 / 0,927 | 0,887 / 0,878 | |
| `BUILD-01` (5 przebiegów) | 0,947 | 0,963 | −1,6 pp |
| `BUILD-03` (5 przebiegów) | 0,926 | 0,800 | +12,6 pp |
| Wierność (wymyślone = 0 we wszystkich) | 1,000 | 1,000 | 0 |

**Wynik: różnica 5,51 pp przekracza próg 2,72 pp, więc wybieramy `gemini-3.8-flash` z `--reasoning low`, limity 16000/16000.** Wrażliwość (reguła się nie zmienia): z ocenami ręcznymi w dwóch przebiegach kontrolnych tych kombinacji +4,86 pp; z korektą oceny faktu 6 w fazie A dla 3.6 (w fazie A oceniony surowiej niż w fazie B, po rozbieżności z kontrolą) +5,08 pp; z poprawkami reguł z rozbieżności kontrolnych we wszystkich 20 przebiegach (post hoc) +4,43 pp; bez trzech przebiegów 3.8 w trybie ok. 20 wpisów +4,36 pp; bez najsłabszego przebiegu 3.6 (0,696) +3,45 pp.

**Uzasadnienie do pracy.**
- Obie kombinacje (3.8 i 3.6 z `low`) spełniają bramki operacyjne, a koszt jest praktycznie równy (ok. 0,10 USD na przebieg BUILD z sędzią), więc o wyborze rozstrzygnęła kompletność faktów M8. Reguła i próg zostały zapisane przed oceną fazy B (commit z 2026-11-28, 19:56).
- Przewaga 3.8 pochodzi z `BUILD-03` (opis z wieloma aspektami: dwa segmenty klientów, trzy elementy propozycji wartości, trzy działania). W `BUILD-01` modele są porównywalne (3.6 nieznacznie wyżej, −1,6 pp). W `BUILD-03` 3.8 w trybie ok. 20 wpisów daje 0,964, w trybie 9 wpisów 0,870, a 3.6 (zawsze 9 do 11 wpisów) 0,800, z gorszym ogonem (0,696 i 0,804). Przewaga jest więc częściowo związana z dwumodalnością 3.8 (obserwacja niżej), ale utrzymuje się także w trybie 9 wpisów (+7 pp).
- Koszt wyboru: 3.8 `low` jest wolniejszy (średnio 1,7 min modelu na przebieg wobec 0,9 min) i ma większy udział myślenia (75% wobec 52% wyjścia), przy zbliżonej liczbie tur (7,0 wobec 8,2). Mieści się z zapasem w bramkach (czas ≤ 15 min, koszt ≤ 0,35 USD).
- Ograniczenia: ocena automatyczna jednego oceniającego (model), bez ślepej próby; zgodność z oceną ręczną na 4 przebiegach 94,0% (κ = 0,664) przy systematycznie surowszej ocenie automatycznej; próg 2,72 pp pochodzi z 4 przebiegów kontrolnych; po 10 przebiegów na kombinację i 5 na przypadek (bez testów statystycznych); korekta oceny faktu 6 dla fazy A wpływa o ok. 0,4 pp; faza A obejmuje przebiegi z błędem sędziego (generator OK). W serii właściwej M8 jest ręczna i ślepa.
- **Konfiguracja do serii właściwej (drugi model generujący): `gemini-3.8-flash`, `--reasoning low` (`LLM_REASONING=low`), `--max-wyjscia 16000 --max-wyjscia-dlugie 16000`, `chat-v6`, `MAX_STEPS = 3`, sędzia `claude-haiku-5-5` (`judge-v1`), protokół kontynuacji BUILD bez zmian.** **Konfiguracja `gemini-3.5-flash-lite` (decyzja właściciela):** do serii właściwej jak w `P10G-L35-D-8K`: myślenie domyślne, limity 8000/16000, bez dodatkowych przebiegów pilota. Niespełniona bramka 3 w fazie A to **wynik porównania modeli, a nie kryterium wykluczenia**, bo lite jest modelem bazowym pracy.

**Korekta zastosowania zasady (decyzja właściciela, 2026-11-28; wynik po korekcie zastępuje wynik z akapitów „przed korektą” powyżej).** Zasada z `docs/pilot-10g-fakty.md` mówi: fakt, którego treść jest w innym bloku niż w liście, to `C`. Dwa miejsca oceny automatycznej zastosowały ją niespójnie (ocena `B` zamiast `C`), co wykazała ocena kontrolna i przegląd fazy B. To korekta zastosowania zasady, nie zmiana zasad ani listy faktów:
- **Faza B:** działania (fakty 13 i 14 w `BUILD-03`) wymienione tylko w kosztach (blok inny niż w liście): `B` → `C` w 2 przebiegach (`P10G-M36-L-8K-B` `BUILD-03` p1 i p2, po 2 fakty).
- **Faza A:** fakt 6 w `BUILD-03` (znani twórcy i aktorzy w propozycji wartości, treść tylko w zasobach i partnerach): `B` → `C` w 6 przebiegach, czyli w dwóch przebiegach `3.6 low` oraz (dla spójności obu faz) w dwóch `3.6` z myśleniem domyślnym i dwóch `3.8` z myśleniem domyślnym; kombinacje spoza reguły (`D`) nie wpływają na jej wynik.
- Oryginalne pliki zostają obok jako wersja przed korektą: `eval-wyniki/pilot-10g-m8-auto-przed-korekta.csv`, `…-auto-fakty-przed-korekta.csv`, `pilot-10g-m8-faza-b-auto-przed-korekta.csv`, `…-faza-b-auto-fakty-przed-korekta.csv`. Reguła i próg (2,72 pp) bez zmian; wersji „v2” (poprawki zgodne z uznaniem właściciela) nadal nie stosujemy.

| Miara po korekcie (A i B razem, 10 przebiegów na kombinację) | `gemini-3.8-flash` low | `gemini-3.6-flash` low | Różnica |
|---|---|---|---|
| Średnia kompletność M8 (reguła) | **0,937** | **0,895** | **+4,21 pp** (próg 2,72) |
| Faza A (4) / faza B (6) | 0,952 / 0,927 | 0,898 / 0,893 | |
| `BUILD-01` (5 przebiegów) | 0,947 | 0,963 | −1,6 pp |
| `BUILD-03` (5 przebiegów) | 0,926 | 0,826 | +10,0 pp |
| Wierność (wymyślone = 0 we wszystkich) | 1,000 | 1,000 | 0 |

**Wynik po korekcie: różnica 4,21 pp przekracza próg 2,72 pp, więc reguła nadal wskazuje `gemini-3.8-flash` z `--reasoning low`, limity 16000/16000.** Przewaga jest jednak mniejsza i wyraźniej zależy od pojedynczych przebiegów (wrażliwość, ta sama reguła): z ocenami ręcznymi w dwóch przebiegach kontrolnych tych kombinacji +3,78 pp; z poprawkami uznaniowymi „v2” we wszystkich przebiegach (post hoc) +3,56 pp; bez trzech przebiegów `3.8` w trybie ok. 20 wpisów +3,05 pp; **bez najsłabszego przebiegu `3.6` (0,739) +2,48 pp, czyli poniżej progu**; bez obu skrajnych grup +1,31 pp. Mediana kompletności: 0,947 wobec 0,883. W pracy wynik opisujemy jako **przewagę `3.8` w `BUILD-03` (0,926 wobec 0,826; w trybie 9 wpisów 0,870, w trybie ok. 20 wpisów 0,964) przy braku różnicy w `BUILD-01`**, a nie jako jednoznaczne rozstrzygnięcie; obie kombinacje spełniają bramki operacyjne przy równym koszcie, więc o wyborze rozstrzyga reguła zapisana przed wynikami.

**Zgodność oceny automatycznej z kontrolną po korekcie (4 przebiegi, 84 fakty).** Zgodność fakt po fakcie **95,2%** (80 z 84; przed korektą 94,0%), **κ Cohena = 0,731** (przed korektą 0,664), średnia bezwzględna różnica kompletności **2,17 pp** (przed korektą 2,72 pp, próg reguły zostaje 2,72 jako zapisany przed wynikami). Pozostałe 4 rozbieżności: fakty 11, 22 i 23 w `P10G-M36-L-8K` `BUILD-03` p1 oraz fakt 5 w `P10G-M38-L-8K` `BUILD-03` p1; wszystkie nadal w stronę surowszej oceny automatycznej.

| Przebieg kontrolny | Ręczna (P/C/B, kompletność) | Automatyczna po korekcie (P/C/B, kompletność) | Różnica |
|---|---|---|---|
| `P10G-M36-D-8K` `BUILD-01` p1 | 17/2/0, 0,947 | 17/2/0, 0,947 | 0 |
| `P10G-M36-L-8K` `BUILD-03` p1 | 20/1/2, 0,891 | 17/4/2, 0,826 | −6,5 pp |
| `P10G-M38-D-8K` `BUILD-01` p1 | 18/1/0, 0,974 | 18/1/0, 0,974 | 0 |
| `P10G-M38-L-8K` `BUILD-03` p1 | 23/0/0, 1,000 | 22/1/0, 0,978 | −2,2 pp |

**Konfiguracja końcowa serii właściwej.**

| Model | Rola | `--reasoning` | Limity czatu / długie | Wspólne |
|---|---|---|---|---|
| `gemini-3.5-flash-lite` | model bazowy | brak (myślenie domyślne) | 8000/16000 | `chat-v6`, `MAX_STEPS = 3`, protokół kontynuacji BUILD, sędzia `claude-haiku-5-5` (`judge-v1`), bez `chat-v7` |
| `gemini-3.8-flash` | drugi model generujący | `low` | 16000/16000 | jak wyżej |

Zmienne ustawia skrypt (`--reasoning`, `--max-wyjscia`, `--max-wyjscia-dlugie`), nie plik `.env`; każda kombinacja ma osobne `--serie`.

## 7. Zmiany w kodzie
1. `LLM_REASONING` (config), przekazanie `reasoning` do `streamText` i `generateText` **tylko dla modelu `chat`** (sędzia bez zmian), argument skryptu `--reasoning`, zapis w `EvalRun.reasoning` (nowa kolumna `String?`, `NULL` = domyślne myślenie). Bez ustawienia opcje wywołań są identyczne jak dziś (brak pola `reasoning`); testy to pilnują. Gałąź `feat/reasoning-w-skrypcie`, migracja po zgodzie na diff schematu.
2. Poza tym bez zmian: nie zmieniamy promptów, narzędzi, schematów ani `chat-v6` w pilocie.

## 8. Zastrzeżenia
Małe N (pilot, bez testów statystycznych); pilot nie jest ślepy; szacunki kosztu niezmierzone (rozrzut ±50%); myślenie 3.x zależy od modelu i może zmieniać się między dniami; ceny 3.6 i 3.8 rosną od 1.01.2027 (jedna lista cen w całej serii); pilot na `chat-v6` (po ewentualnym `chat-v7` seria właściwa wymaga zamrożenia nowego promptu).


**Obserwacja do pracy: dwumodalność liczby wpisów dla `gemini-3.8-flash` z `low` w `BUILD-03`.** W 5 przebiegach tej samej konfiguracji (faza A: limit 8000, p1 i p2; faza B: limit 16000, p1 do p3) powstało odpowiednio 20, 20, 19, 9 i 9 wpisów (propozycji w fazie B: 20, 9, 9, czyli 3,33 do 1,0 na turę), przy tej samej liczbie tur i bez ucięć. Dla `BUILD-01` ta sama konfiguracja daje stabilnie 9 do 10 wpisów, a `gemini-3.6-flash` z `low` 9 do 11 w obu przypadkach. Wpływ na M8: w trybie ok. 20 wpisów model dzieli treść na osobne wpisy (m.in. reklamodawcy i format pionowy/poziomy w `BUILD-03`) i pokrywa więcej faktów, więc kompletność zależy od tego, który tryb wypadnie. N jest małe (5 przebiegów), przyczyny (poza losowością generacji) nie badano; w serii właściwej opisujemy to jako rozrzut wewnątrz konfiguracji (powtórzenia).

## 9. Tabela zbiorcza M8 (pilot, ocena automatyczna po korekcie zastosowania zasady)
28 przebiegów BUILD (faza A: 16, faza B: 12); `3.5-flash-lite` nie był oceniany w M8. Pełne oceny faktów w `eval-wyniki/` (folder poza repozytorium). Kompletność = (P + 0,5·C) / fakty; wierność = 1 − wymyślone / wpisów.

| Seria | Przypadek | p | Fakty | P | C | B | Wpisów | Kompletność | Wierność |
|---|---|---|---|---|---|---|---|---|---|
| `P10G-M36-D-8K` | BUILD-01 | 1 | 19 | 17 | 2 | 0 | 9 | 0,947 | 1,000 |
| `P10G-M36-D-8K` | BUILD-01 | 2 | 19 | 17 | 2 | 0 | 9 | 0,947 | 1,000 |
| `P10G-M36-D-8K` | BUILD-03 | 1 | 23 | 20 | 1 | 2 | 9 | 0,891 | 1,000 |
| `P10G-M36-D-8K` | BUILD-03 | 2 | 23 | 19 | 2 | 2 | 9 | 0,870 | 1,000 |
| `P10G-M36-L-8K` | BUILD-01 | 1 | 19 | 19 | 0 | 0 | 9 | 1,000 | 1,000 |
| `P10G-M36-L-8K` | BUILD-01 | 2 | 19 | 16 | 2 | 1 | 9 | 0,895 | 1,000 |
| `P10G-M36-L-8K` | BUILD-03 | 1 | 23 | 17 | 4 | 2 | 9 | 0,826 | 1,000 |
| `P10G-M36-L-8K` | BUILD-03 | 2 | 23 | 19 | 2 | 2 | 9 | 0,870 | 1,000 |
| `P10G-M36-L-8K-B` | BUILD-01 | 1 | 19 | 18 | 1 | 0 | 11 | 0,974 | 1,000 |
| `P10G-M36-L-8K-B` | BUILD-01 | 2 | 19 | 19 | 0 | 0 | 9 | 1,000 | 1,000 |
| `P10G-M36-L-8K-B` | BUILD-01 | 3 | 19 | 17 | 2 | 0 | 9 | 0,947 | 1,000 |
| `P10G-M36-L-8K-B` | BUILD-03 | 1 | 23 | 15 | 4 | 4 | 9 | 0,739 | 1,000 |
| `P10G-M36-L-8K-B` | BUILD-03 | 2 | 23 | 17 | 5 | 1 | 11 | 0,848 | 1,000 |
| `P10G-M36-L-8K-B` | BUILD-03 | 3 | 23 | 18 | 3 | 2 | 9 | 0,848 | 1,000 |
| `P10G-M38-D-8K` | BUILD-01 | 1 | 19 | 18 | 1 | 0 | 9 | 0,974 | 1,000 |
| `P10G-M38-D-8K` | BUILD-01 | 2 | 19 | 18 | 1 | 0 | 10 | 0,974 | 1,000 |
| `P10G-M38-D-8K` | BUILD-03 | 1 | 23 | 20 | 1 | 2 | 9 | 0,891 | 1,000 |
| `P10G-M38-D-8K` | BUILD-03 | 2 | 23 | 19 | 2 | 2 | 9 | 0,870 | 1,000 |
| `P10G-M38-L-8K` | BUILD-01 | 1 | 19 | 17 | 2 | 0 | 9 | 0,947 | 1,000 |
| `P10G-M38-L-8K` | BUILD-01 | 2 | 19 | 17 | 2 | 0 | 9 | 0,947 | 1,000 |
| `P10G-M38-L-8K` | BUILD-03 | 1 | 23 | 22 | 1 | 0 | 20 | 0,978 | 1,000 |
| `P10G-M38-L-8K` | BUILD-03 | 2 | 23 | 20 | 3 | 0 | 20 | 0,935 | 1,000 |
| `P10G-M38-L-16K` | BUILD-01 | 1 | 19 | 17 | 1 | 1 | 9 | 0,921 | 1,000 |
| `P10G-M38-L-16K` | BUILD-01 | 2 | 19 | 17 | 2 | 0 | 10 | 0,947 | 1,000 |
| `P10G-M38-L-16K` | BUILD-01 | 3 | 19 | 18 | 1 | 0 | 9 | 0,974 | 1,000 |
| `P10G-M38-L-16K` | BUILD-03 | 1 | 23 | 22 | 1 | 0 | 19 | 0,978 | 1,000 |
| `P10G-M38-L-16K` | BUILD-03 | 2 | 23 | 19 | 2 | 2 | 9 | 0,870 | 1,000 |
| `P10G-M38-L-16K` | BUILD-03 | 3 | 23 | 19 | 2 | 2 | 9 | 0,870 | 1,000 |
