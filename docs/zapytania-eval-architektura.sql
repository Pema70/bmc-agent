-- Zapytania do porównania architektur single i multi (plan kroku 11, sekcja 7, PR 11-4). Tylko odczyt.
-- Uruchamia właściciel na bazie lokalnej, np. `docker compose exec db psql -U <użytkownik> -d <baza>`. Bez zapisu i bez zmian schematu.
-- Powiązanie z przebiegiem: LlmCallLog.projectId = EvalRun.projectId (koszt tury tylko w przybliżeniu, bez turnId).
-- Seria dla każdej architektury jest osobna (--serie), więc podstaw identyfikatory serii poniżej.

-- 1. Przebieg po przebiegu: architektura, status, tury, czas ścienny, wywołania, tokeny i koszt.
SELECT r."seriesId", r."architecture", r."caseId", r."model", r."repetition", r."attempt", r."status", r."turnCount",
       round(extract(epoch FROM (r."finishedAt" - r."startedAt"))::numeric, 1) AS czas_sciany_s,
       count(l.*) AS wiersze_llm,
       count(l.*) FILTER (WHERE l."operation" LIKE 'multi_block_%') AS wywolania_agentow,
       count(l.*) FILTER (WHERE l."status" <> 'OK') AS bledy,
       sum(l."inputTokens") AS tok_we, sum(l."outputTokens") AS tok_wy, sum(l."reasoningTokens") AS tok_myslenia,
       round(sum(l."costUsd")::numeric, 5) AS koszt_usd,
       round(sum(l."durationMs") / 1000.0, 1) AS suma_czasu_modelu_s
FROM "EvalRun" r
LEFT JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" IN ('<SERIA_SINGLE>', '<SERIA_MULTI>')
GROUP BY r."id"
ORDER BY r."seriesId", r."caseId", r."model", r."repetition", r."attempt";

-- 2. Rozbicie po operacji (chat | multi_orchestrator | multi_block_<blok> | evaluate_bmc | judge_bmc ...) w obrębie architektury.
SELECT r."architecture", l."operation",
       count(*) AS wywolania,
       count(*) FILTER (WHERE l."status" <> 'OK') AS bledy,
       sum(l."inputTokens") AS tok_we, sum(l."outputTokens") AS tok_wy, sum(l."reasoningTokens") AS tok_myslenia,
       round(sum(l."costUsd")::numeric, 5) AS koszt_usd,
       round(sum(l."durationMs") / 1000.0, 1) AS suma_czasu_s
FROM "EvalRun" r
JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
WHERE r."seriesId" IN ('<SERIA_SINGLE>', '<SERIA_MULTI>')
GROUP BY r."architecture", l."operation"
ORDER BY r."architecture", l."operation";

-- 3. Porównanie architektur (sumy i średnie na przebieg), tylko przebiegi zakończone statusem OK.
WITH przebiegi AS (
  SELECT r."id", r."architecture", r."turnCount",
         extract(epoch FROM (r."finishedAt" - r."startedAt")) AS czas_sciany_s,
         count(l.*) AS wiersze_llm,
         count(l.*) FILTER (WHERE l."operation" LIKE 'multi_block_%') AS wywolania_agentow,
         coalesce(sum(l."inputTokens"), 0) + coalesce(sum(l."outputTokens"), 0) AS tokeny, -- outputTokens zawiera już tokeny myślenia
         coalesce(sum(l."costUsd"), 0) AS koszt_usd
  FROM "EvalRun" r
  LEFT JOIN "LlmCallLog" l ON l."projectId" = r."projectId"
  WHERE r."seriesId" IN ('<SERIA_SINGLE>', '<SERIA_MULTI>') AND r."status" = 'OK'
  GROUP BY r."id"
)
SELECT "architecture",
       count(*) AS przebiegi,
       round(avg("turnCount"), 1) AS tury_sr,
       round(avg(czas_sciany_s)::numeric, 1) AS czas_sciany_sr_s,
       round(avg(wiersze_llm), 1) AS wiersze_sr,
       round(avg(wywolania_agentow), 1) AS agenci_sr,
       round(avg(tokeny)::numeric, 0) AS tokeny_sr,
       round(avg(koszt_usd)::numeric, 5) AS koszt_sr_usd,
       round(sum(koszt_usd)::numeric, 5) AS koszt_razem_usd
FROM przebiegi
GROUP BY "architecture"
ORDER BY "architecture";
