# Plan serii porównawczej SINGLE vs MULTI (po kroku 11)

Stan: **zaakceptowany przez właściciela (2026-11-29)**. Dokument zawiera plan, polecenia, zapytania SQL i **regułę interpretacji zapisaną przed uruchomieniem pomiarów** (sekcja 9). Po zmergowaniu tego dokumentu reguły i ziarna kontroli nie zmieniamy; zmiana wymaga osobnego wpisu z datą i powodem, zrobionego przed oceną M8.

Źródła: `docs/plan-pilot-10g.md` (macierz, bramki, M8, reguła rozstrzygnięcia), `docs/pilot-10g-fakty.md` (listy faktów i zasady P/C/B), `docs/plan-krok-11.md` (architektura multi, koszt), `docs/zapytania-eval-architektura.sql`, `scripts/eval/README.md`. Kod: PR 11-4 (`--architektura`).

## 1. Zakres i macierz

Przypadki `BUILD-01` (Kawiarnia Ziarno, 19 faktów) i `BUILD-03` (Quibi, 23 fakty), `--powtorzenia 3`, `--sedzia` → **6 przebiegów BUILD na serię, 24 razem**. Każda kombinacja to osobna seria (limity i architektura nie są w kluczu unikalności). Nazwy serii nie zawierają słowa „multi” ani „single” (nazwa projektu jest widoczna dla czatu); **litera A = single, B = multi**.

| Seria | Model | Architektura | Myślenie | Limity czatu / długie |
|---|---|---|---|---|
| `K11-L35-A` | `gemini-3.5-flash-lite` | single | domyślne | 8000 / 16000 |
| `K11-L35-B` | `gemini-3.5-flash-lite` | multi | domyślne | 8000 / 16000 |
| `K11-M38-A` | `gemini-3.8-flash` | single | `--reasoning low` | 16000 / 16000 |
| `K11-M38-B` | `gemini-3.8-flash` | multi | `--reasoning low` | 16000 / 16000 |

Konfiguracja końcowa modeli jak w `docs/plan-pilot-10g.md` (sekcja 6, „Konfiguracja końcowa serii właściwej”). Wcześniejszy ręczny przebieg `M11-L35-B` (BUILD-01 multi, 0,031 USD) **nie wchodzi do analizy** (jedna próba, bez sędziego, inna seria); służy tylko do szacunku kosztu.

### Single od nowa, w tym samym czasie co multi (a nie dane z fazy B pilota)
- **Te same warunki i dzień:** myślenie 3.x zmienia się między dniami; przebiegi z różnych dni mieszałyby architekturę z dryfem modelu.
- **M8 ślepa i wspólna:** pilotowe oceny były nieślepe i automatyczne, z korektą zasady po fakcie; do wspólnego ślepego eksportu muszą trafić wszystkie 24 przebiegi.
- **Lite nie ma M8 w pilocie:** dla lite i tak brak odniesienia single.
- **Kod:** pilot to stan sprzed kroku 11; nowy single idzie tą samą ścieżką (`runAgentTurn`) co multi.
- **Jedyny sensowny powód, by jednak użyć danych z fazy B:** mała próba i dwumodalność 3.8 low w `BUILD-03` (9 albo ok. 20 wpisów); 3 przebiegi na przypadek słabo ją uśredniają, a 6 dodatkowych przebiegów zmniejszyłoby szum (kosztem ok. 0,63 USD i mieszania warunków). **Decyzja: dane pilota służą tylko jako punkt odniesienia dla dryfu (R5), bez łączenia z serią.**

## 2. Zamrożenie warunków (przed serią)

| Element | Wartość |
|---|---|
| Commit `main` dla wszystkich 4 serii | `<hash wpisuje właściciel przed serią 1>` (bez zmian kodu do końca serii) |
| Prompty i modele | `chat-v6` (single), `orch-v1` i `block-v1` (multi), `judge-v1`, sędzia `claude-haiku-5-5` |
| `MAX_STEPS` | 3 (domyślne), potwierdzone przez właściciela |
| `MULTI_MAX_PARALLEL` | 3 (domyślne), potwierdzone przez właściciela |
| `MULTI_AGENT_MAX_PROPOSALS` | 4 (domyślne), potwierdzone przez właściciela |
| Przypadki, protokół BUILD | bez zmian (suma kontrolna zamrożonego zestawu) |
| Ceny | jedna lista cen, **wszystkie serie przed 1.01.2027** |
| **Ziarno kontroli ręcznej** | `K11-2026-11-29` (zapisane przed serią) |
| Sól kodów ślepego eksportu | tajna, u właściciela, poza repozytorium; nie trafia do Claude |

`.env` nie jest czytany przez Claude; wartości powyżej podał właściciel. `AGENT_MODE` z `.env` nie ma wpływu na skrypt (architekturę ustawia `--architektura`).

## 3. Koszt (niezmierzony, rozrzut ±50%) i bezpieczniki

Podstawy: single lite ok. 0,045 USD/BUILD (PILOT-2: 0,0398 USD, 11 tur); multi lite **0,031 USD** (zmierzone: BUILD-01, 6 tur, 11 wywołań agentów; na turę ×1,4 względem single); single 3.8 low **ok. 0,105 USD** (faza B: 0,631 USD / 6 przebiegów, z sędzią); multi 3.8 low **0,15 do 0,30 USD** (od ekstrapolacji ×1,4 na turę do górnej granicy 3× z planu kroku 11, bo myślenie `low` mnoży się przez agentów). Sędzia ok. 0,002 USD na przebieg.

| Seria | Szacunek (6 BUILD + sędzia) | `--max-koszt-usd` | `--max-tur` |
|---|---|---|---|
| `K11-L35-A` | ok. 0,28 | 0,60 | 90 |
| `K11-L35-B` | 0,20 do 0,50 (środek 0,30) | 0,80 | 90 |
| `K11-M38-A` | ok. 0,64 | 1,20 | 90 |
| `K11-M38-B` | 0,9 do 1,8 (środek 1,2) | 2,50 | 90 |
| **Razem** | **ok. 2,4 USD (zakres 2,0 do 3,5)** | suma limitów 5,10 | |

`--max-tur 90` = 6 przebiegów × najwyżej 14 tur (84), jak w fazie B. Limity kosztu nie zatrzymują serii przy typowym wyniku, a przy ok. 2× szacunku tak. Czas (szacunek): single ok. 1 do 2 min na przebieg, multi lite kilka minut, multi 3.8 low 4 do 8 min (bramka 15 min). Przy kodzie wyjścia 3 wznawiamy to samo polecenie (ukończone przebiegi są pomijane, `STOPPED` wraca jako nowa próba).

## 4. Kolejność serii i polecenia (PowerShell 5.1, bez `cmd`)

Najpierw **tryb na sucho dla wszystkich czterech** (bez zapisu i bez wywołań modelu; sprawdź wypisane: architekturę, limity, szacunek i brak ostrzeżeń). Potem po jednym modelu na sesję, w parze single → multi (najmniejszy odstęp czasu między architekturami): **`K11-L35-A` → `K11-L35-B` → `K11-M38-A` → `K11-M38-B`**. Dziennik konsoli (stdout i stderr, także powody błędów sędziego) zapisuje `Start-Transcript` (bez przekierowania stderr, które w PowerShell 5.1 psuje wiersze); folder `eval-wyniki\` jest w `.gitignore`. Kod wyjścia: 0 = zakończono, 2 = odmowa startu (np. seria ma przebiegi innej architektury), 3 = bezpiecznik kosztu lub tur (wznów to samo polecenie), 4 = błąd krytyczny.

```powershell
# --- Tryb na sucho (wszystkie cztery) ---
npm run eval -- --serie K11-L35-A --przypadki BUILD-01,BUILD-03 --modele gemini-3.5-flash-lite --architektura single --powtorzenia 3 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000
npm run eval -- --serie K11-L35-B --przypadki BUILD-01,BUILD-03 --modele gemini-3.5-flash-lite --architektura multi --powtorzenia 3 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000
npm run eval -- --serie K11-M38-A --przypadki BUILD-01,BUILD-03 --modele gemini-3.8-flash --reasoning low --architektura single --powtorzenia 3 --sedzia --max-wyjscia 16000 --max-wyjscia-dlugie 16000
npm run eval -- --serie K11-M38-B --przypadki BUILD-01,BUILD-03 --modele gemini-3.8-flash --reasoning low --architektura multi --powtorzenia 3 --sedzia --max-wyjscia 16000 --max-wyjscia-dlugie 16000

# --- Sesja 1: lite ---
# 1. lite, single
Start-Transcript -Path eval-wyniki\K11-L35-A.log
npm run eval -- --serie K11-L35-A --przypadki BUILD-01,BUILD-03 --modele gemini-3.5-flash-lite --architektura single --powtorzenia 3 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 0.60 --max-tur 90
"Kod wyjścia: $LASTEXITCODE"
Stop-Transcript

# 2. lite, multi
Start-Transcript -Path eval-wyniki\K11-L35-B.log
npm run eval -- --serie K11-L35-B --przypadki BUILD-01,BUILD-03 --modele gemini-3.5-flash-lite --architektura multi --powtorzenia 3 --sedzia --max-wyjscia 8000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 0.80 --max-tur 90
"Kod wyjścia: $LASTEXITCODE"
Stop-Transcript

# --- Sesja 2: gemini-3.8-flash, reasoning low ---
# 3. 3.8 low, single
Start-Transcript -Path eval-wyniki\K11-M38-A.log
npm run eval -- --serie K11-M38-A --przypadki BUILD-01,BUILD-03 --modele gemini-3.8-flash --reasoning low --architektura single --powtorzenia 3 --sedzia --max-wyjscia 16000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 1.20 --max-tur 90
"Kod wyjścia: $LASTEXITCODE"
Stop-Transcript

# 4. 3.8 low, multi
Start-Transcript -Path eval-wyniki\K11-M38-B.log
npm run eval -- --serie K11-M38-B --przypadki BUILD-01,BUILD-03 --modele gemini-3.8-flash --reasoning low --architektura multi --powtorzenia 3 --sedzia --max-wyjscia 16000 --max-wyjscia-dlugie 16000 --wykonaj --max-koszt-usd 2.50 --max-tur 90
"Kod wyjścia: $LASTEXITCODE"
Stop-Transcript
```

Uwagi: nie uruchamiaj dwóch procesów na tej samej serii naraz; przy kodzie 3 wznowienie to to samo polecenie; przy `--powtorz-niewazne` dopiero po sprawdzeniu, że `INVALID` wynika z infrastruktury (sekcja 9, R5). W trakcie serii żadnych zmian kodu ani `.env` (ten sam commit).

## 5. Metryki

Tury (`turnCount`) i powód zakończenia (`endReason`); pokrycie bloków (9/9) i liczba wpisów; propozycje na turę; liczba wywołań agentów (`multi_block_*`) i ich błędy; koszt generatora (bez `judge_bmc`) i z sędzią; czas (suma `durationMs` i ścienny z `EvalRun`; ścienny obejmuje sędziego jednakowo w obu architekturach); udział myślenia (`reasoningTokens` / `outputTokens`); odrzucone propozycje wg powodu (LIMIT, duplikaty itd.); kompletność i wierność M8 (sekcja 7).

## 6. Zapytania SQL (tylko odczyt)

Uruchamianie jak w pilocie: zapisz blok jako plik w `eval-wyniki\`, skopiuj do kontenera i uruchom:
```powershell
docker compose cp eval-wyniki\seria-s.sql db:/tmp/seria-s.sql
docker compose exec -T db psql -U bmc -d bmc_dev -f /tmp/seria-s.sql
```
Wspólny nagłówek (`ostatnie` to **tymczasowy widok sesji** z ostatnią próbą każdego przebiegu BUILD; nic nie jest zapisywane w bazie). Wklej go na początku każdego pliku S1 do S7:

```sql
\encoding UTF8
\pset pager off
\set serie '(''K11-L35-A'', ''K11-L35-B'', ''K11-M38-A'', ''K11-M38-B'')'

CREATE TEMP VIEW ostatnie AS
SELECT DISTINCT ON ("seriesId", "caseId", repetition) *
FROM "EvalRun"
WHERE "seriesId" IN :serie AND kind = 'BUILD'
ORDER BY "seriesId", "caseId", repetition, attempt DESC;
```

### S1. Przebiegi: status, tury, powód zakończenia, czas ścienny
```sql
SELECT r."seriesId", r.architecture, r.model, r."caseId", r.repetition, r.attempt, r.status, r."errorCode",
       r."turnCount", r."endReason",
       round(extract(epoch FROM (r."finishedAt" - r."startedAt")) / 60.0, 1) AS minut_scienny
FROM ostatnie r ORDER BY 1, 4, 5;
```

### S2. Pokrycie bloków i liczba wpisów
```sql
-- per przebieg
SELECT r."seriesId", r."caseId", r.repetition, r."endReason", r."turnCount",
       (SELECT count(*) FROM jsonb_each(v.state) e WHERE jsonb_array_length(e.value) > 0) AS bloki_z_9,
       (SELECT sum(jsonb_array_length(e.value)) FROM jsonb_each(v.state) e) AS wpisow
FROM ostatnie r JOIN "BmcVariant" v ON v."projectId" = r."projectId" AND v."isMain"
ORDER BY 1, 2, 3;

-- per seria: ALL_BLOCKS 9/9
WITH b AS (
  SELECT r."seriesId", r."endReason", r."turnCount",
         (SELECT count(*) FROM jsonb_each(v.state) e WHERE jsonb_array_length(e.value) > 0) AS bloki
  FROM ostatnie r JOIN "BmcVariant" v ON v."projectId" = r."projectId" AND v."isMain"
)
SELECT "seriesId", count(*) AS przebiegi,
       count(*) FILTER (WHERE "endReason" = 'ALL_BLOCKS' AND bloki = 9) AS all_blocks_9z9,
       round(avg("turnCount"), 1) AS sr_tur, min("turnCount") AS min_tur, max("turnCount") AS max_tur
FROM b GROUP BY 1 ORDER BY 1;
```

### S3. Propozycje na turę (tabela `Proposal`, jednakowo dla obu architektur)
```sql
SELECT r."seriesId", r."caseId", r.repetition, r."turnCount",
       count(p.id) AS propozycji,
       count(p.id) FILTER (WHERE p.status = 'ACCEPTED') AS zaakceptowane,
       count(p.id) FILTER (WHERE p.status = 'REJECTED') AS odrzucone_przez_uzytkownika,
       count(p.id) FILTER (WHERE p.status = 'PENDING') AS oczekujace,
       round(count(p.id)::numeric / NULLIF(r."turnCount", 0), 2) AS propozycji_na_ture
FROM ostatnie r
JOIN "BmcVariant" v ON v."projectId" = r."projectId" AND v."isMain"
LEFT JOIN "Proposal" p ON p."variantId" = v.id
GROUP BY r."seriesId", r."caseId", r.repetition, r."turnCount"
ORDER BY 1, 2, 3;
```

### S4. Agenci blokowi: wywołania i błędy
```sql
-- liczba wierszy LlmCallLog wg operacji na przebieg
SELECT r."seriesId", r."caseId", r.repetition,
       count(*) FILTER (WHERE l.operation = 'chat') AS wiersze_chat,
       count(*) FILTER (WHERE l.operation = 'multi_orchestrator') AS wiersze_orkiestratora,
       count(*) FILTER (WHERE l.operation LIKE 'multi_block_%') AS wywolania_agentow,
       count(*) FILTER (WHERE l.operation LIKE 'multi_block_%' AND l.status <> 'OK') AS bledy_agentow
FROM ostatnie r LEFT JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- wszystkie wywołania inne niż OK (bez sędziego): operacja, status, kod
SELECT r."seriesId", l.operation, l.status, l."errorCode", count(*) AS wywolan
FROM ostatnie r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE l.status <> 'OK' AND l.operation <> 'judge_bmc'
GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3;
```

### S5. Koszt, czas, myślenie, bramki (per przebieg i per seria)
```sql
-- per przebieg (bramka 1: ucięcia i największe wyjście wywołania czatu/orkiestratora; bramka 4: koszt generatora i czas)
SELECT r."seriesId", r."caseId", r.repetition,
       round(sum(l."costUsd") FILTER (WHERE l.operation <> 'judge_bmc')::numeric, 4) AS koszt_generatora_usd,
       round(sum(l."costUsd")::numeric, 4) AS koszt_z_sedzia_usd,
       count(*) FILTER (WHERE l."costUsd" IS NULL AND l.status = 'OK') AS bez_kosztu,
       round(sum(l."durationMs") FILTER (WHERE l.operation <> 'judge_bmc') / 60000.0, 1) AS minut_modelu_generatora,
       round(extract(epoch FROM (max(r."finishedAt") - max(r."startedAt"))) / 60.0, 1) AS minut_scienny,
       count(*) FILTER (WHERE l."errorCode" = 'TRUNCATED') AS uciecia,
       max(l."outputTokens") FILTER (WHERE l.operation IN ('chat', 'multi_orchestrator')) AS max_wyjscie_czatu,
       max(r."maxOutputTokens") AS limit_czatu,
       round(100.0 * sum(l."reasoningTokens") FILTER (WHERE l.operation IN ('chat', 'multi_orchestrator'))
             / NULLIF(sum(l."outputTokens") FILTER (WHERE l.operation IN ('chat', 'multi_orchestrator')), 0), 1) AS proc_myslenia_czat,
       round(100.0 * sum(l."reasoningTokens") FILTER (WHERE l.operation LIKE 'multi_block_%')
             / NULLIF(sum(l."outputTokens") FILTER (WHERE l.operation LIKE 'multi_block_%'), 0), 1) AS proc_myslenia_agenci,
       (sum(l."costUsd") FILTER (WHERE l.operation <> 'judge_bmc') > 0.35) AS ponad_koszt,
       (extract(epoch FROM (max(r."finishedAt") - max(r."startedAt"))) / 60.0 > 15) AS ponad_czas
FROM ostatnie r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
GROUP BY r."seriesId", r."caseId", r.repetition ORDER BY 1, 2, 3;

-- per seria: udział myślenia i tokeny wg grupy operacji
SELECT r."seriesId",
       CASE WHEN l.operation LIKE 'multi_block_%' THEN 'agenci' WHEN l.operation = 'judge_bmc' THEN 'sedzia' ELSE 'czat/orkiestrator' END AS grupa,
       count(*) AS wywolan, sum(l."inputTokens") AS tok_we, sum(l."outputTokens") AS tok_wy, sum(l."reasoningTokens") AS tok_myslenia,
       round(100.0 * sum(l."reasoningTokens") / NULLIF(sum(l."outputTokens"), 0), 1) AS proc_myslenia,
       round(sum(l."costUsd")::numeric, 4) AS koszt_usd
FROM ostatnie r JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
GROUP BY 1, 2 ORDER BY 1, 2;
```

### S6. Odrzucone propozycje wg powodu (z `ChatMessage.parts`)
multi: `tool-consult_block_agents` → `output.wyniki[].odrzucone[]`; single: `tool-propose_block_change` z `output.ok = false` → `output.reason`. Powody mają w obu architekturach różne teksty, więc klasyfikacja idzie po początku tekstu. **Kontrola poprawności:** dla serii `B` (multi) wynik nie może być pusty, jeśli S3 pokazuje propozycje, a S4 wywołania agentów; w przeciwnym razie sprawdź, czy części narzędzi mają zapisane `output`.
```sql
WITH odpowiedzi AS (
  SELECT r."seriesId", r.architecture, c.parts
  FROM ostatnie r JOIN "ChatMessage" c ON c."projectId" = r."projectId" AND c.role = 'ASSISTANT'
),
multi AS (
  SELECT o."seriesId", o.architecture, jsonb_array_elements_text(w -> 'odrzucone') AS powod
  FROM odpowiedzi o
  CROSS JOIN LATERAL jsonb_array_elements(o.parts) x
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(x -> 'output' -> 'wyniki') = 'array' THEN x -> 'output' -> 'wyniki' ELSE '[]'::jsonb END) w
  WHERE x ->> 'type' = 'tool-consult_block_agents'
),
single AS (
  SELECT o."seriesId", o.architecture, x -> 'output' ->> 'reason' AS powod
  FROM odpowiedzi o
  CROSS JOIN LATERAL jsonb_array_elements(o.parts) x
  WHERE x ->> 'type' = 'tool-propose_block_change' AND x -> 'output' ->> 'ok' = 'false'
),
wszystkie AS (SELECT * FROM multi UNION ALL SELECT * FROM single)
SELECT "seriesId", architecture,
       CASE
         WHEN powod LIKE 'Czeka już%' THEN 'LIMIT oczekujących'
         WHEN powod LIKE 'Taka propozycja już czeka%' THEN 'duplikat'
         WHEN powod LIKE 'Przekroczono limit propozycji jednego agenta%' THEN 'limit na agenta (multi)'
         WHEN powod LIKE 'Propozycja dotyczy innego bloku%' THEN 'obcy blok (multi)'
         WHEN powod LIKE 'Niepoprawn%' THEN 'niepoprawna propozycja'
         WHEN powod LIKE 'Przerwano%' THEN 'przerwano'
         ELSE 'inne'
       END AS klasa,
       count(*) AS liczba
FROM wszystkie GROUP BY 1, 2, 3 ORDER BY 1, 3;
```

### S7. Zestawienie architektur (na model i architekturę oraz na przypadek)
```sql
WITH przebieg AS (
  SELECT r.model, r.architecture, r."caseId", r."turnCount", r."endReason",
         (SELECT count(*) FROM jsonb_each(v.state) e WHERE jsonb_array_length(e.value) > 0) AS bloki,
         (SELECT sum(jsonb_array_length(e.value)) FROM jsonb_each(v.state) e) AS wpisow,
         (SELECT count(*) FROM "Proposal" p WHERE p."variantId" = v.id) AS propozycji,
         (SELECT count(*) FROM "LlmCallLog" l WHERE l."projectId" = r."projectId" AND l.operation LIKE 'multi_block_%') AS agenci,
         (SELECT sum(l."costUsd") FROM "LlmCallLog" l WHERE l."projectId" = r."projectId" AND l.operation <> 'judge_bmc') AS koszt_generatora,
         (SELECT sum(l."durationMs") FROM "LlmCallLog" l WHERE l."projectId" = r."projectId" AND l.operation <> 'judge_bmc') / 60000.0 AS minut_modelu
  FROM ostatnie r JOIN "BmcVariant" v ON v."projectId" = r."projectId" AND v."isMain"
)
SELECT model, architecture, "caseId",
       count(*) AS przebiegi,
       count(*) FILTER (WHERE "endReason" = 'ALL_BLOCKS' AND bloki = 9) AS all_blocks_9z9,
       round(avg("turnCount"), 1) AS tury_sr, min("turnCount") AS tury_min, max("turnCount") AS tury_max,
       round(avg(wpisow), 1) AS wpisow_sr, min(wpisow) AS wpisow_min, max(wpisow) AS wpisow_max,
       round(sum(propozycji)::numeric / NULLIF(sum("turnCount"), 0), 2) AS propozycji_na_ture,
       round(avg(agenci), 1) AS agenci_sr,
       round(avg(koszt_generatora)::numeric, 4) AS koszt_generatora_sr_usd,
       round(avg(minut_modelu)::numeric, 1) AS minut_modelu_sr
FROM przebieg
GROUP BY GROUPING SETS ((model, architecture, "caseId"), (model, architecture))
ORDER BY model, architecture, "caseId" NULLS LAST;
```

## 7. M8: ślepy eksport, ocena automatyczna i ręczna kontrola

**Zakres:** końcowy stan wszystkich BUILD (ostatnia próba każdego przebiegu, także `FAILED`; powtarzane są tylko przebiegi przerwane przez infrastrukturę, zob. R5). Listy faktów i zasady P/C/B bez zmian: `docs/pilot-10g-fakty.md` (BUILD-01: 19, BUILD-03: 23). Wzory jak w pilocie: kompletność = (P + 0,5·C) / liczba faktów; wierność = 1 − wymyślone / liczba wpisów.

### Procedura
1. **Przed serią 1:** ziarno kontroli (`K11-2026-11-29`) jest zapisane w tym dokumencie (sekcja 2); sól kodów ustawia właściciel poza repozytorium (nie trafia do Claude).
2. **Po wszystkich czterech seriach** właściciel uruchamia eksport (poniżej). Powstają **dwa pliki**: klucz (`seria-klucz.csv`, **zostaje u właściciela**) i ślepe wpisy (`seria-wpisy-slepe.csv`, **ten plik dostaje Claude**; bez serii, modelu, architektury i pochodzenia wpisu).
3. **Ocena automatyczna (Claude):** dostaje tylko ślepy plik i listy faktów; zapisuje `seria-m8-auto.csv` (kolumny jak w pilocie, kluczem jest `kod`) oraz oceny faktów. Wersji „v2” nie stosujemy; do reguły wchodzi oryginał.
4. **Ręczna ślepa kontrola (właściciel), 4 przebiegi, po 1 z każdej serii** (losowo w serii, wybór deterministyczny z ziarna, zapytanie poniżej). Właściciel ocenia te 4 kody ze ślepego pliku **zanim zobaczy oceny Claude**; oceny automatyczne dostaje po złożeniu własnych.
5. **Zgodność** jak w pilocie: zgodność fakt po fakcie, κ Cohena (trzy kategorie, wszystkie fakty kontrolne razem), różnica kompletności i wierności na przebieg, lista rozbieżności z uzasadnieniem. **Próg szumu T = max(2,72 pp; średnia bezwzględna różnica kompletności auto–ręczna z tych 4 przebiegów).**
6. **Odślepienie** dopiero po obu ocenach: właściciel łączy `seria-klucz.csv` z wynikami.

**Ograniczenia ślepoty:** styl i liczba wpisów mogą zdradzić architekturę (np. podział na wpisy po agentach blokowych); oceniający automatyczny jest modelem; 4 przebiegi kontrolne (ok. 80 faktów) dają tylko orientacyjną miarę zgodności; nazwa serii nie zdradza architektury, ale właściciel zna mapowanie A/B. Opisujemy to w pracy.

### Eksport klucza i ślepych wpisów
Sól kodów podaje właściciel jako zmienną sesji (nie zapisuje jej w plikach ani w repozytorium); ziarno jest stałe. Zapisz jako `eval-wyniki\seria-eksport.sql`:

```sql
\encoding UTF8
\pset pager off
\set serie '(''K11-L35-A'', ''K11-L35-B'', ''K11-M38-A'', ''K11-M38-B'')'

CREATE TEMP VIEW ostatnie AS
SELECT DISTINCT ON ("seriesId", "caseId", repetition) *
FROM "EvalRun"
WHERE "seriesId" IN :serie AND kind = 'BUILD'
ORDER BY "seriesId", "caseId", repetition, attempt DESC;

-- Kontrola: oczekiwane 24 przebiegi i 24 różne kody (przy kolizji zmień sól).
SELECT count(*) AS przebiegi, count(DISTINCT substr(md5(id || :'sol'), 1, 6)) AS unikalne_kody FROM ostatnie;

\pset format csv
\pset tuples_only off

-- 1. Klucz (zostaje u właściciela): kod, seria, przypadek, powtórzenie, id przebiegu
\o /tmp/seria-klucz.csv
SELECT substr(md5(id || :'sol'), 1, 6) AS kod, "seriesId", "caseId", repetition, id AS "runId"
FROM ostatnie ORDER BY kod;

-- 2. Ślepe wpisy (dla Claude): bloki w kolejności BLOCK_KEYS; pusty blok = wiersz z pustym wpisem
\o /tmp/seria-wpisy-slepe.csv
SELECT substr(md5(r.id || :'sol'), 1, 6) AS kod, r."caseId" AS przypadek, b.blok, o.nr, o.wpis
FROM ostatnie r
JOIN "BmcVariant" v ON v."projectId" = r."projectId" AND v."isMain"
CROSS JOIN LATERAL unnest(ARRAY['customer_segments', 'value_propositions', 'channels', 'customer_relationships',
                                'revenue_streams', 'key_resources', 'key_activities', 'key_partnerships',
                                'cost_structure']) WITH ORDINALITY AS b(blok, lp)
LEFT JOIN LATERAL jsonb_array_elements_text(v.state -> b.blok) WITH ORDINALITY AS o(wpis, nr) ON true
ORDER BY kod, b.lp, o.nr;
\o
```

```powershell
# $env:SOL ustawiasz tylko w tej sesji PowerShell (nie zapisuj go w plikach); sól nie jest przekazywana Claude
$env:SOL = '<wpisz własną sól>'
docker compose cp eval-wyniki\seria-eksport.sql db:/tmp/seria-eksport.sql
docker compose exec -T db psql -U bmc -d bmc_dev -v "sol=$env:SOL" -f /tmp/seria-eksport.sql
docker compose cp db:/tmp/seria-klucz.csv eval-wyniki\seria-klucz.csv
docker compose cp db:/tmp/seria-wpisy-slepe.csv eval-wyniki\seria-wpisy-slepe.csv
```
Zmienna `$env:SOL` żyje tylko w tej sesji PowerShell: po eksporcie zamknij okno. Pliki w kontenerze (`/tmp/seria-*.csv`) zostają do ręcznego sprzątnięcia po decyzji właściciela. **Do Claude trafia wyłącznie `seria-wpisy-slepe.csv`** (oraz listy faktów z repozytorium).

### Wybór 4 przebiegów do ręcznej kontroli (stratyfikowany, z ziarna)
Wybór zależy od id przebiegu i ziarna `K11-2026-11-29` (nie od soli), więc jest powtarzalny. Wynik to tylko kody. Zapisz jako `eval-wyniki\seria-kontrola.sql`:

```sql
\encoding UTF8
\pset pager off
\set serie '(''K11-L35-A'', ''K11-L35-B'', ''K11-M38-A'', ''K11-M38-B'')'
\set ziarno 'K11-2026-11-29'

CREATE TEMP VIEW ostatnie AS
SELECT DISTINCT ON ("seriesId", "caseId", repetition) *
FROM "EvalRun"
WHERE "seriesId" IN :serie AND kind = 'BUILD'
ORDER BY "seriesId", "caseId", repetition, attempt DESC;

WITH los AS (
  SELECT o.*, row_number() OVER (PARTITION BY o."seriesId" ORDER BY md5(o.id || :'ziarno')) AS nr
  FROM ostatnie o)
SELECT substr(md5(id || :'sol'), 1, 6) AS kod
FROM los WHERE nr = 1 ORDER BY kod;
```
```powershell
$env:SOL = '<ta sama sól co w eksporcie>'
docker compose cp eval-wyniki\seria-kontrola.sql db:/tmp/seria-kontrola.sql
docker compose exec -T db psql -U bmc -d bmc_dev -v "sol=$env:SOL" -f /tmp/seria-kontrola.sql
```

## 8. Harmonogram (przed 1.01.2027)
Dokument zmergowany (z ziarnem) → hash commitu i wartości `.env` wpisane → sesja lite (A, B) → sesja 3.8 (A, B) → eksport i M8 (automatyczna + ręczna kontrola) → wyniki do ok. 20.12; zapas do końca grudnia.

## 9. Reguła interpretacji (zamrożona przed uruchomieniem)

Dla każdego modelu osobno, na kompletności M8 (oryginalna ocena automatyczna, równe wagi przebiegów: 6 na serię, po 3 na przypadek). **Δ = średnia(multi) − średnia(single)**, w punktach procentowych; T jak w sekcji 7, punkt 5.

**R1. M8 (kompletność)**
- **„multi lepszy”** (symetrycznie „single lepszy”), gdy łącznie: (a) |Δ| > T; (b) mediana różnicy ma ten sam znak; (c) żaden z dwóch przypadków (BUILD-01, BUILD-03) nie ma przeciwnego znaku o więcej niż T.
- **odporna** tylko wtedy, gdy Δ > T także po usunięciu najsłabszego przebiegu słabszego ramienia (w pilocie wynik 4,21 pp spadał do 2,48 pp po usunięciu jednego przebiegu, więc byłby „krucha”); **krucha** = opisujemy jako nierozstrzygającą.
- **wyraźna** dodatkowo, gdy najgorszy przebieg lepszego ramienia jest lepszy niż najlepszy przebieg gorszego (rozłączne zakresy).
- w pozostałych przypadkach: **„bez rozstrzygalnej różnicy”**.
- Wniosek jest **„ogólny”** tylko, gdy ta sama klasyfikacja wychodzi dla lite i dla 3.8; inaczej **„zależny od modelu”**.

**R2. Wierność:** wierność = 1 − wymyślone / wpisów. Flagujemy różnicę > T oraz każdy przebieg z wpisami wymyślonymi. Nie wchodzi do R1.

**R3. Stabilność (opisowo, bez rozstrzygnięcia):** różnica `ALL_BLOCKS 9/9` o co najmniej 2 przebiegi z 6; różnica średniej liczby tur co najmniej 1; rozrzut liczby wpisów (dwumodalność 9 i ok. 20 wpisów w `BUILD-03` na 3.8 low).

**R4. Koszt i czas:** podajemy stosunek kosztu generatora i czasu multi/single oraz koszt na +1 pp kompletności. **„Multi uzasadniony kosztowo”** tylko, gdy R1 = „multi lepszy” i odporna, koszt ≤ 3× single i czas przebiegu ≤ 15 min; w przeciwnym razie opisujemy kompromis bez rekomendacji. Brak różnicy w R1 przy koszcie ≥ 3× = „multi nieuzasadniony w tej konfiguracji”. Bramki operacyjne jak w pilocie: koszt generatora ≤ 0,35 USD, czas ≤ 15 min, brak ucięć, największe wyjście ≤ 50% limitu; ich naruszenie opisujemy osobno.

**R5. Ważność serii i dryf**
- Seria jest ważna, gdy: ten sam commit przez cały pomiar i brak zmian `.env`; co najwyżej 1 przebieg na serię przerwany przez infrastrukturę (429, 503, awaria procesu, Ctrl+C); w przeciwnym razie takie przebiegi powtarzamy jako kolejną próbę, a gdy to nie pomaga, serię uznajemy za nieważną i zapisujemy powód. Błąd sędziego (`judge_bmc`) przebiegu nie unieważnia (jak w pilocie).
- **Kontrola dryfu (3.8 low single):** porównujemy `K11-M38-A` z pilotem (fazy A i B, 3.8 low, 10 przebiegów M8: średnia kompletność 0,937; faza B: 6/6 `ALL_BLOCKS`, tury 6 do 9, średnio 7,0, koszt z sędzią ok. 0,105, maks. 0,134). Wynik poza tym zakresem (kompletność różniąca się od 0,937 o więcej niż T, tury poza 6 do 9, `ALL_BLOCKS` poniżej 5 z 6) dostaje adnotację „dryf modelu lub dnia”; wyniku R1 nie zmienia, ale opisujemy go w pracy.

**Zastrzeżenia (do pracy):** N = 3 na przypadek, bez testów statystycznych; ocena automatyczna jednego oceniającego (model), z kontrolą na 4 przebiegach; jedna lista cen; ślepota niepełna; szacunek kosztu niezmierzony (±50%); wyniki dotyczą dwóch modeli Gemini i zadania BUILD, nie wszystkich zadań agenta; multi nie ma ablacji (wybór „wszyscy agenci”, tańszy model agentów, druga runda korekt poza zakresem).

## 10. Co nie jest zrobione
Pomiary, eksport, M8 i interpretacja (po decyzji właściciela). Do uzupełnienia przed serią 1: hash commitu (sekcja 2). Opcjonalnie później: test parsujący `scripts/eval/run.mjs` w `eval:importy` (obecnie wystarczy `node --check`).
