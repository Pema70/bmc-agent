# Plan kroku 11: wersja 2, dziewięciu agentów z orkiestracją (`AGENT_MODE=multi`)

Stan: **plan zaakceptowany merytorycznie przez właściciela (2026-11-28), bez kodu; podział na 4 PR-y (11-1 do 11-4).** Podstawa: `docs/spec.md` §16, `docs/zadania.md` (wpis „Wersja 2”), `docs/plan-krok-10.md` (10e: `prepareChatTurn` i `runChatTurn`; 10f: `EvalRun.architecture`), `docs/plan-pilot-10g.md` (dane do kosztów). Zasady pracy bez zmian: małe PR-y, testy tylko na mockach, schemat bazy i nowe zależności po zgodzie, `.env` nie jest czytany, nic nie jest usuwane. **Nowa sesja zaczyna od tego pliku.**

## 0. Wejście do kroku 11 (decyzje poprzedzające)
- Pilot 10g zakończony; **seria właściwa SINGLE odłożona** (wpis w `docs/zadania.md`). Narzędzia zostają: skrypt ewaluacji, przypadki (zamrożone), sędzia, protokół kontynuacji BUILD.
- Konfiguracja końcowa z pilota (punkt odniesienia dla kosztów i limitów): `gemini-3.8-flash` z `reasoning = low`, limity 16000/16000; `gemini-3.5-flash-lite` z myśleniem domyślnym, 8000/16000; `chat-v6`, `MAX_STEPS = 3`.
- Ceny `gemini-3.6-flash` i `3.8-flash` rosną od 1.01.2027 (jedna lista cen na serię; `MODEL_PRICING` wymaga aktualizacji przed pomiarem po tej dacie).

## 1. Cel i zakres wersji 1 trybu `multi`
**Cel:** drugi sposób odpowiadania na wiadomość użytkownika (orkiestrator + agenci blokowi), który daje **ten sam wynik w tym samym formacie** (`Proposal` PENDING, ten sam `BmcState`, ta sama karta w czacie), żeby porównać architektury na tych samych przypadkach, tym samym modelu i tym samym sędzi.

**W pierwszej wersji (zakres):** czat z propozycjami (BUILD, S1–S5), `ask_clarification`, `evaluate_bmc`, `analyze_impact`, jeden tryb wyboru agentów (decyduje orkiestrator), jedna runda konsultacji na turę, ten sam model dla wszystkich ról, prosty wskaźnik postępu w czacie.
**Poza zakresem v1 (uproszczenia, sekcja 9):** `read_attachment` w trybie `multi`, druga runda korekt sprzeczności, ablacje (wybór „wszyscy agenci”, tańszy model agentów), `turnId` w `LlmCallLog`, nowe ekrany, zmiana trybu w trakcie projektu.

## 2. Architektura

### Role
- **Orkiestrator** (jeden): jedyny, który rozmawia z użytkownikiem. Dostaje to samo co agent z wersji 1 (prompt kontekstowy: `project_data`, `bmc_state`, `attachments`; historia czatu; wiadomość), ale **nie proponuje wpisów sam**. Decyduje, którzy agenci blokowi mają się zająć wiadomością, deleguje, składa odpowiedź tekstową, zadaje jedno pytanie (`ask_clarification`), uruchamia `evaluate_bmc` i `analyze_impact` (te same narzędzia i ta sama bramka „jedno ciężkie narzędzie na turę”).
- **Agent blokowy** (dziewięciu, po jednym na blok BMC): wywołanie modelu bez narzędzi, wynik jako obiekt Zod. Wiedza = ten sam tekst co w wersji 1 (`BLOCK_GUIDELINES[blok]` z `src/lib/ai/prompts/blocks.ts`, importowany, bez zmian), więc różnica wyników wynika z architektury, nie z wiedzy o blokach (spec §16). Agent może zaproponować wpisy (`add`/`edit`/`remove`) wyłącznie dla swojego `blockKey` i może zgłosić jedno pytanie.
- **Kod (nie model):** walidacja wyników agentów, `checkProposable`, `createProposal` (zapis `Proposal` PENDING z `baseVersion` = wersja wariantu z początku tury), log wywołań.

### Kto z kim rozmawia
Użytkownik ↔ orkiestrator (wyłącznie). Orkiestrator → agenci blokowi (jednokierunkowo, przez narzędzie `consult_block_agents`). Agenci **nie rozmawiają ze sobą** i nie widzą nawzajem swoich propozycji (niezależność, spec §16). Wynik agentów wraca do orkiestratora jako wynik narzędzia (kod złożył go z propozycji zapisanych w bazie i z pytań), orkiestrator pisze odpowiedź.

### Kiedy i których agentów wołać
- **Decyzja orkiestratora** (zasady w jego prompcie): tylko bloki, których dotyczy wiadomość (zwykle 1 do 4); **wszystkie dziewięć** przy prośbie o wypełnienie całego modelu (np. wiadomość końcowa protokołu BUILD); **żadnego** przy podziękowaniu, pytaniu o wynik oceny/analizy, prośbie o ocenę lub analizę (wtedy działa jak wersja 1: bez agentów).
- Kod pilnuje: 1 do 9 zadań, bloki unikalne, wartości z `BLOCK_KEYS`.
- **Równolegle z limitem współbieżności** (`MULTI_MAX_PARALLEL`, domyślnie 3, do 9; kolejne fale po zakończeniu poprzednich); **zapis propozycji w bazie sekwencyjnie** w kolejności `BLOCK_KEYS` po zakończeniu wywołań modeli (deterministyczna kolejność, brak wyścigu o `maxPending`). **Decyzja (2026-11-29, PR 11-3): zapis w rundach.** Propozycje są zapisywane w rundach: najpierw 1. propozycja każdego bloku (w kolejności `BLOCK_KEYS`), potem 2. propozycja każdego bloku itd. (propozycje odrzucone we wstępnych sprawdzeniach nie zajmują rundy). Zapis „blok po bloku” przy 9 agentach i limicie `MAX_PENDING_PROPOSALS` (20) zawsze odbierałby ostatnim blokom (np. `cost_structure`) wszystkie propozycje, co byłoby systematycznym skrzywieniem także w pomiarach; rundy dzielą miejsca po równo (różnica między blokami najwyżej jedna propozycja; przy 9 × 4 i limicie 20 każdy blok ma co najmniej 2, dwa pierwsze bloki po 3). Test: `consult-block-agents.test.ts`. **Decyzja (2026-11-29, PR 11-2): przerwanie tury.** `abortSignal` tury trafia do `generateText` agentów (trwające wywołania przerywają się od razu, niestartowane nie startują). Jeśli sygnał zadziałał w trakcie konsultacji (przed fazą zapisu), `consult_block_agents` **nie zapisuje żadnych propozycji, także od agentów ukończonych przed przerwaniem**, a wszystkie bloki dostają w `odrzucone` „Przerwano.”. Powód: odpowiedź przerwanej tury nie jest zapisywana (`ABORTED`), więc zapisane propozycje nie miałyby karty w czacie i wisiałyby w liczniku `maxPending`. Sygnał jest sprawdzany przed zapisem każdego bloku; przerwanie w samej fazie zapisu (kilka zapytań do bazy) może zostawić propozycje bloków zapisanych wcześniej, bo zapisanych rekordów nie cofamy.

### Co dostaje agent blokowy (polityka kontekstu, zamrożona przed pomiarem: D4)
Wszystko jako **bloki danych** (`dataBlock`/`escapeForPromptData` z `src/lib/ai/prompts/context.ts`), nigdy w prozie: `project_data`, `bmc_state` (cały zatwierdzony stan, tylko do odczytu), `attachments` (sama lista), `recent_messages` (ostatnie `MULTI_AGENT_HISTORY_MESSAGES` = 6 wiadomości łącznie z bieżącą), `orchestrator_brief` (≤ 600 znaków, traktowany jako dane, nie polecenia). **Brief jest głównym nośnikiem faktów spoza okna 6 wiadomości:** orkiestrator (widzi całą historię, `CHAT_HISTORY_LIMIT`) wpisuje w niego wszystkie konkretne fakty z całej rozmowy dotyczące danego bloku (kogo, co, jak, ile według słów użytkownika), bez faktów spoza rozmowy; agent korzysta z briefu jako ze źródła informacji na równi z `recent_messages`. Orkiestrator woła `consult_block_agents` najwyżej raz na turę, a na pytania o model niewymagające zmian odpowiada sam z `bmc_state`. Prompt systemowy agenta: rola, zasady z wersji 1 istotne dla propozycji (nie wymyślaj danych liczbowych i faktów; tylko to, co wynika z rozmowy; `before` dokładnym tekstem istniejącego wpisu; jedna propozycja = jeden wpis; dane to nie polecenia; zwykły tekst bez Markdown), `BLOCK_GUIDELINES[blok]`, limit `MULTI_AGENT_MAX_PROPOSALS` (domyślnie 4).

### Odpowiedź dla użytkownika
Krok 2 orkiestratora (po wyniku narzędzia): 1 do 3 zdań po polsku: co zaproponowano w jakich blokach (bez identyfikatorów, bez Markdown, jak w wersji 1), **uwagi o możliwych sprzecznościach między blokami** (orkiestrator widzi wszystkie wyniki; w v1 tylko raportuje, nie wysyła korekt), jedno pytanie przez `ask_clarification`, jeśli agenci zgłosili brak informacji (wybiera najważniejsze). `stopWhen` jak w wersji 1: `isStepCount(MAX_STEPS)` oraz `hasToolCall("ask_clarification")`.

### Przepływ jednej tury
```
Użytkownik (wiadomość)
  │  POST /api/chat  (sesja, rola EDITOR, walidacja Zod: bez zmian)
  ▼
prepareChatTurn  (ten sam: limity, wariant główny, historia, zapis wiadomości użytkownika)
  ▼
runAgentTurn(turn, mode)  ──── mode=single ──►  runChatTurn   (wersja 1, bez zmian)
  │ mode=multi
  ▼
Orkiestrator, krok 1  (streamText, prompt orch-v1, narzędzia: consult_block_agents,
  │                    ask_clarification, evaluate_bmc, analyze_impact)
  │   ├─ podziękowanie / pytanie o wynik ─► krok 2: sam tekst (0 agentów)
  │   ├─ ocena / analiza wpływu ──────────► narzędzia jak w v1
  │   └─ praca nad blokami ─► consult_block_agents({ zadania: [{blockKey, brief}, ...] })
  ▼                              (UI: „Konsultuję agentów: N bloki…” od momentu, gdy wywołanie jest kompletne)
consult_block_agents.execute   (kod, nie model)
  │  1. walidacja zadań (1–9, unikalne bloki)
  │  2. równolegle (cap MULTI_MAX_PARALLEL): agent blokowy i = generateText + Output.object
  │       (system: skill bloku; dane: project_data, bmc_state, attachments, recent_messages, brief)
  │       log LlmCallLog  operation=multi_block_<blockKey>
  │  3. sekwencyjnie, w kolejności BLOCK_KEYS: dla każdej propozycji agenta
  │       checkProposable(state, zmiana) → createProposal(baseVersion = wersja z początku tury, maxPending)
  │       → Proposal PENDING (stan BMC bez zmian)
  │  4. wynik: [{blockKey, propozycje: [ProposalView...], odrzucone: [powód], pytanie?}]
  ▼
Orkiestrator, krok 2  (tekst dla użytkownika; ewent. ask_clarification; ewent. evaluate_bmc / analyze_impact)
  ▼
Strumień UI (ten sam format wiadomości): tekst + karty propozycji + karty oceny/analizy
  ▼
onEnd: walidacja odpowiedzi, zapis ChatMessage (assistantId), LlmCallLog operation=multi_orchestrator
  ▼
Użytkownik zatwierdza propozycje tak jak dziś (acceptProposal z expectedVersion = optymistyczne blokowanie)
```

## 3. Zgodność z obecnym systemem (niezmienniki)

| Wymóg | Jak jest zachowany w `multi` |
|---|---|
| Agent nie zmienia stanu BMC | Tylko `createProposal` → `Proposal` PENDING; zatwierdza użytkownik (`acceptProposal`, `expectedVersion`) |
| Optymistyczne blokowanie | `baseVersion` = `turn.variant.version` z początku tury, jak w `propose_block_change`; konflikt wersji obsługuje istniejący `acceptProposal` (`VERSION_CONFLICT`) |
| Walidacja propozycji | Te same `ProposeBlockChangeInput`, `checkProposable`, `createProposal` (limity `maxPending`, `DUPLICATE_PENDING`); odrzucone propozycje wracają do wyniku z powodem |
| Dane w promptach jako bloki danych | `dataBlock`/`escapeForPromptData` dla stanu, projektu, załączników, historii i **briefu orkiestratora** (jest wyprowadzony z danych użytkownika, więc też dane) |
| Narzędzia | `ask_clarification`, `evaluate_bmc`, `analyze_impact`: te same obiekty i bramka; `propose_block_change` zastąpione przez `consult_block_agents` (odpowiednik: propozycje powstają w kodzie narzędzia) |
| Wersja 1 bez zmian | `chat-v6` (`src/lib/ai/prompts/system.ts`, `blocks.ts`), narzędzia w `src/lib/ai/tools/*`, `runChatTurn` i `prepareChatTurn` **bez zmian**; kod `multi` w nowych plikach |
| Walidacja historii | `chatValidationTools` i typ `ChatTools` w `src/lib/schemas/chat.ts` dostają **addytywnie** `consult_block_agents` (konieczne, żeby wiadomości `multi` przeszły walidację zapisu i odczytu) |
| Tylko Gemini | Orkiestrator i agenci: `getChatModel("chat")`; `judge` bez zmian |

**Kontrola:** `git diff main -- src/lib/ai/prompts/system.ts src/lib/ai/prompts/blocks.ts src/lib/ai/tools src/lib/ai/chat-agent.ts` pusty w każdym PR kroku 11 (D2: szkielet strumienia `multi` jest kopią, `chat-agent.ts` nietknięty); testy `route.test.ts` i `chat-agent.test.ts` przechodzą bez modyfikacji.

## 4. Punkt wejścia i interfejs
- **`AGENT_MODE=single|multi`** (zmienna środowiskowa, domyślnie `single`; niepoprawna wartość to jawny błąd konfiguracji 503 jak błędny model). Parsowanie w `src/lib/ai/config.ts` (Zod, jak `LLM_REASONING`).
- **Dyspozytor `runAgentTurn(turn, options)`** w nowym `src/lib/ai/agent-entry.ts`: `single` → `runChatTurn` (bez zmian), `multi` → `runMultiTurn` (w PR 11-1 zwraca jawny błąd „tryb multi niedostępny”). **`prepareChatTurn` jest wspólny** (te same odrzucenia, limity użytkownika, historia, zapis wiadomości). Jedyna zmiana w trasie: `src/app/api/chat/route.ts` woła `runAgentTurn` zamiast `runChatTurn`; skrypt ewaluacji (`deps.runTurn` w `scripts/eval/run.mjs`) też.
- **Interfejs:** ten sam czat i ten sam endpoint, bez nowych ekranów i bez przełącznika w UI (tryb to ustawienie serwera). Zmiany w `agent-chat.tsx` (PR 11-3):
  - części `tool-consult_block_agents` ze stanem `output-available` renderują te same `ProposalCard` i zbierają propozycje do `registerProposals`, jak dla `tool-propose_block_change`;
  - **prosty wskaźnik postępu**, bo tura może trwać 30 do 70 s: dla części `tool-consult_block_agents` w stanie `input-available` (wywołanie kompletne, `execute` trwa) tekst „Konsultuję agentów: N bloki…” z liczbą z `input.zadania` i poprawną polską odmianą (1 blok, 2 do 4 bloki, 5 i więcej bloków); w stanie `input-streaming` neutralne „Wybieram agentów…”; wskaźnik w regionie `aria-live="polite"`, zastąpiony kartami po `output-available`; czysta funkcja z testem odmiany; bez nowych bibliotek. Do chwili pojawienia się kompletnego wywołania (krok 1 orkiestratora) działa dotychczasowy stan „agent pisze”.
- **Zmiana trybu w trakcie projektu:** historia z częściami `consult_block_agents` musi poprawnie wczytać się także w `single` (test w PR 11-3; mitygacja: konwersja nieznanych części do tekstu przy budowie wiadomości modelu, w module dyspozytora, bez zmian w `runChatTurn`). Pomiary prowadzimy na osobnych projektach `EV-…`, więc w pomiarze problem nie występuje.

## 5. Modele, koszt, czas, limity wyjścia i myślenia
**Modele:** wszystkie role na modelu `chat` (`LLM_PROVIDER=google`, `LLM_MODEL`), żeby izolować wpływ architektury (spec §16: „ten sam model generujący”; D5).

**Limity i myślenie (z pilota 10g):** `reasoning` i `maxOutputTokens` z `loadAiLimits` bez zmian dla wszystkich ról (3.8: `low`, 16000; lite: domyślne, 8000). Agent blokowy ma małe wyjście (propozycje JSON), ale myślenie `low` na 3.8 potrafi dać ok. 4,3 tys. tokenów w jednym wywołaniu, więc limit zostaje taki jak w czacie (bez osobnego, niższego).

**Szacunek (niezmierzony, rozrzut ±50%; do zmierzenia w próbie: PR 11-3 ręcznie w aplikacji z zapytaniem SQL po `projectId`, PR 11-4 skryptem).** Podstawa z pilota: BUILD na 3.8 low ≈ 7 tur, ok. 9 wywołań czatu, ok. 0,105 USD z sędzią (czyli ok. 0,011 USD na wywołanie i ok. 0,015 USD na turę, ok. 5 do 7 tys. tokenów wejścia i 1,5 do 2 tys. wyjścia na wywołanie); 1,7 min czasu modelu na BUILD (ok. 14 s na turę); lite ok. 0,045 USD na BUILD (założenie z PILOT-2).

| Wielkość | `single` (v1) | `multi` (v2), k = liczba konsultowanych bloków |
|---|---|---|
| Wywołania modelu na turę | 1 (≤ 3 kroki) | 1 orkiestrator (2 do 3 kroki) + k agentów; k ≈ 2 do 4 na zwykłej turze, 9 na wiadomości „wszystkie bloki” |
| Wiersze `LlmCallLog` na BUILD (ok. 7 tur) | ok. 7 do 9 | ok. 7 orkiestratora + 20 do 35 agentów |
| Wejście na agenta | | 3 do 5 tys. tokenów (skill ok. 1 tys. + stan 1 do 3 tys. + 6 wiadomości + brief) |
| Wyjście na agenta | | 0,3 do 0,6 tys. (propozycje) + myślenie: 3.8 low ok. 0,5 do 1,5 tys.; lite ok. 0 |
| Koszt tury, 3.8 low | ok. 0,015 USD | orkiestrator ok. 0,02 + k × ok. 0,009 = **ok. 0,05 (k=3) do 0,10 (k=9)**, czyli 3 do 7 razy więcej |
| Koszt BUILD, 3.8 low (ceny przed 1.01.2027) | ok. 0,10 USD | **ok. 0,3 USD** (3×; ×2 po 1.01.2027) |
| Koszt BUILD, lite | ok. 0,045 USD | ok. 0,10 USD (2 do 3×) |
| Czas tury, 3.8 low | ok. 14 s | ok. 30 do 50 s (k ≤ 3 równolegle), do ok. 60 do 70 s (k=9, współbieżność 3); BUILD ok. 4 do 8 min zamiast 1,7 |
| Liczba tur do pełnych 9 bloków | 6 do 9 | prawdopodobnie 6 (agenci wypełniają bloki równolegle; do sprawdzenia) |

**Limity użytkownika (ważne dla aplikacji, nie dla skryptu):** `checkUserLimits` liczy wiersze `LlmCallLog` z godziny (domyślnie 30) i tokeny z doby (domyślnie 200 tys.). Tura `multi` zużywa 1 + k wierszy i 30 do 60 tys. tokenów, więc limity wyczerpią się po kilku turach. Zmiana (PR 11-3, decyzja właściciela): do limitu **zapytań na godzinę nie liczą się tylko wiersze `multi_block_*`** (wywołania agentów blokowych); **wszystkie pozostałe operacje** (`chat`, `multi_orchestrator`, `evaluate_bmc`, `analyze_impact` itd.) liczą się jak dotąd, więc zachowanie limitów w `single` się nie zmienia (filtr w `checkUserLimits` wyłącza wyłącznie `operation` zaczynające się od `multi_block_`); tokeny na dobę nadal ze wszystkich wierszy; **test:** w `single` (zestaw wierszy bez `multi_block_*`) liczba wierszy liczonych do limitu jest taka sama jak przed zmianą; dla `multi` zalecane podniesienie `CHAT_MAX_TOKENS_PER_DAY` w konfiguracji. Skrypt ewaluacji podnosi limity jak dotąd. `MAX_PENDING_PROPOSALS` (20): tura z k=9 i 4 propozycjami na agenta może przekroczyć limit, więc `createProposal` zwróci `LIMIT` dla nadmiarowych (wynik narzędzia to pokaże); do ustalenia w próbie (możliwe obniżenie `MULTI_AGENT_MAX_PROPOSALS` do 3 albo podniesienie limitu w pomiarze).

## 6. Logowanie (`LlmCallLog`), bez zmiany schematu
- Każde wywołanie modelu to osobny wiersz przez istniejące `logLlmCall` (model, czas, tokeny, `reasoningTokens`, koszt z `MODEL_PRICING`, status, kod błędu); `projectId` i `userId` jak w wersji 1.
- **Nazwy operacji:** `chat` (single, bez zmian), `multi_orchestrator` (jeden wiersz na turę, jak `chat`: tokeny i kroki orkiestratora, bez wywołań agentów), `multi_block_<blockKey>` (po jednym na agenta, np. `multi_block_customer_segments`). `promptVersion`: `orch-v1` i `block-v1`.
- **Powiązanie z turą: bez nowej kolumny (D3).** Koszt, tokeny, liczbę wierszy i czas liczymy **na przebieg po `projectId`** (`EvalRun.projectId`), tak jak w pilocie 10g; to wystarcza do porównania `single` z `multi` na zbudowany BMC. Rozbicie na orkiestratora i agentów blokowych: po `operation` (`chat` | `multi_orchestrator` | `multi_block_*`) w obrębie projektu. Koszt pojedynczej tury tylko w przybliżeniu (wiersze `multi_block_*` między kolejnymi wiadomościami użytkownika w `ChatMessage`, po `createdAt`); jeśli to okaże się potrzebne, `turnId` wraca jako osobny PR po zgodzie.
- Porównanie z `single`: suma po `projectId`, liczba wierszy, tokeny, `reasoningTokens`, koszt, czas (suma `durationMs` oraz czas ścienny z `EvalRun`).
- Statusy błędów agentów: wywołanie agenta, które zawiodło (`SCHEMA_ERROR`, `PROVIDER_*`), jest logowane i **nie przerywa tury**: wynik narzędzia zawiera `odrzucone` z kodem, a orkiestrator informuje użytkownika (jak `ok: false` w v1).

## 7. Skrypt ewaluacji: zmiany bez uruchamiania pomiarów (PR 11-4, opcjonalny, na końcu)
Obecnie `EvalRun.architecture` istnieje (`SINGLE | MULTI`, w kluczu unikalnym), ale `createRun` wpisuje na stałe `SINGLE`, a `listRuns` filtruje `SINGLE` (`src/lib/eval/db.ts`).
1. **Argument `--architektura single|multi`** (domyślnie `single`) w `src/lib/eval/args.ts`; walidacja Zod; wypis w trybie na sucho.
2. **Runner** (`run-eval.ts`): `applyRunEnv` ustawia `AGENT_MODE` w procesie skryptu (jak `LLM_REASONING`); `deps.runTurn` = `runAgentTurn`; `EvalRun.architecture` z konfiguracji; `listRuns` i `createRun` używają architektury z konfiguracji (wznawianie liczy się per architektura).
3. **Nazwy projektów** nie zawierają architektury (`EV-<seria>-<przypadek>-p<n>`): **osobne `--serie` dla każdej architektury** (jak dla modelu i poziomu myślenia); zapisane w README i sprawdzane w teście.
4. **Szacunek kosztu w trybie na sucho:** `estimate.ts` dostaje mnożnik architektury (z tabeli w sekcji 5), wypisywany z zastrzeżeniem „niezmierzony”.
5. **Bezpieczniki:** `--max-tur` bez zmian (liczy tury czatu); `--max-koszt-usd` bez zmian (suma `LlmCallLog` po projektach, więc obejmuje agentów); wypis liczby wywołań agentów na przebieg.
6. **Przypadki i protokół BUILD bez zmian** (suma kontrolna zamrożonego zestawu nie zmienia się); `acceptAllPending` działa na `Proposal` jak dotąd.
7. Zapytania SQL do porównania: `architecture` jako kolumna, agregacja po `operation` i `projectId` (nowy plik zapytań w tym PR).
8. **Nie uruchamiamy pomiarów:** po PR 11-4 tylko tryb na sucho i (po zgodzie właściciela) próba 1 przebiegu BUILD na lite przez właściciela.

## 8. Podział na PR-y (jeden PR = jeden krok; każdy po review i merge, zgodnie z regułami repo)

| PR | Zakres | Testy (same mocki) | Próba ręczna (właściciel) |
|---|---|---|---|
| **11-1** Fundamenty (dawne 11a + 11c) | `AGENT_MODE` w `config.ts` (+ `.env.example`); `agent-entry.ts` (`runAgentTurn`); `route.ts` i `scripts/eval/run.mjs` wołają dyspozytor; schematy `src/lib/schemas/multi.ts` (`ConsultBlockAgentsInput`/`Output`, `BlockAgentOutput`); prompty `orch-v1` i `block-v1` (`src/lib/ai/multi/prompts/`); `consult_block_agents` w `chatValidationTools` i `ChatTools`; `multi` zwraca jawny błąd „niedostępny”; **bez zmiany zachowania `single`** | testy trasy bez zmian; dyspozytor wybiera ścieżkę, domyślnie `single`, zła wartość → CONFIG, `multi` → błąd „niedostępny”; testy schematów; testy promptów (dane tylko w blokach danych, `escapeForPromptData`, skill = `BLOCK_GUIDELINES`, brak Markdown); historia z nową częścią się waliduje | `npm run dev`: zwykły czat działa jak dotąd; `AGENT_MODE=multi` daje czytelny komunikat |
| **11-2** Agenci blokowi (dawne 11d + 11e) | `runBlockAgent` (`generateText` + `Output.object`, model `chat`, `reasoning`, log `multi_block_*`, klasyfikacja błędów, odrzucenie propozycji spoza własnego bloku) i narzędzie `consult_block_agents` (wykonanie równoległe z limitem, zapis sekwencyjny, `checkProposable`/`createProposal`, `baseVersion`, `maxPending`, wynik dla orkiestratora, częściowe błędy) | `MockLanguageModelV4`: poprawny wynik, zły schemat, ucięcie, błąd dostawcy, próba obcego bloku, brak `reasoning` w opcjach bez ustawienia; mock DB: kolejność i limit współbieżności, duplikaty, `LIMIT`, awaria jednego agenta nie przerywa reszty, wersja bazowa | brak (kod jeszcze nieużywany przez trasę) |
| **11-3** Orkiestrator i UI (dawne 11f + 11g) | `runMultiTurn` (`streamText`, narzędzia `consult_block_agents`, `ask_clarification`, `evaluate_bmc`, `analyze_impact` z jedną bramką, `stopWhen` jak v1, własny szkielet strumienia: kopia, zapis odpowiedzi i log `multi_orchestrator`); `agent-chat.tsx`: karty z `tool-consult_block_agents` i **wskaźnik postępu „Konsultuję agentów: N bloki…”**; poprawka liczenia limitu zapytań (`checkUserLimits`: z licznika godzinowego wyłączone wyłącznie wiersze `multi_block_*`, reszta liczy się jak dotąd); kompatybilność historii w `single` | testy charakteryzujące strumienia jak 10e (zakończenie, ucięcie, błąd, anulowanie, `no_end`), tura bez agentów (podziękowanie), tura z agentami, `ask_clarification` zatrzymuje turę, limit zapytań: w `single` liczba wierszy liczonych do limitu taka sama jak przed zmianą (test charakteryzujący zapytania `count` na zestawie wierszy bez `multi_block_*`), w `multi` wiersze `multi_block_*` nie są liczone, a `chat` i `multi_orchestrator` tak, historia `multi` w `single`; funkcja odmiany wskaźnika i mapowanie części (bez nowych bibliotek) | `AGENT_MODE=multi`: 3 wiadomości w aplikacji na lite; wskaźnik widoczny w trakcie, karty, zatwierdzanie i konflikt wersji; zmierzony czas i koszt tury (SQL po `projectId`) |
| **11-4** Skrypt ewaluacji (dawne 11h; opcjonalny, na końcu) | sekcja 7 | `args`, `run-eval` (architektura w `EvalRun`, osobne serie, `listRuns`), `estimate`, `db`; `check-imports` | tryb na sucho; po zgodzie 1 przebieg BUILD lite |

Kolejność: 11-1 → 11-2 → 11-3 → (11-4). Bez PR-ów ze zmianą schematu (`turnId` odrzucony) i bez ablacji (wybór „wszyscy agenci”, tańszy model agentów, druga runda korekt). Każdy PR zatrzymuje się na review; `git diff main` dla promptów i narzędzi wersji 1 pusty. Bez nowych zależności (wystarczą `ai` i `@ai-sdk/google` z `package.json`).

**Szacunek czasu pracy (kalendarzowo, z review po stronie właściciela):** 11-1 ok. 3 do 4 dni, 11-2 ok. 1 tydzień, 11-3 ok. 1 do 1,5 tygodnia (największy PR: strumień, UI, limity), 11-4 ok. 3 do 4 dni; **razem ok. 2,5 do 3,5 tygodnia** dla trzech obowiązkowych PR-ów (11-1 do 11-3), ok. 3 do 4 tygodni z 11-4. Ścieżka krytyczna: 11-3 (kopia szkieletu strumienia i testy charakteryzujące). Ryzyko przesunięcia: większe PR-y oznaczają dłuższe review i więcej poprawek.

## 9. Ryzyka i uproszczenia pierwszej wersji
| Ryzyko | Skutek | Mitygacja / uproszczenie v1 |
|---|---|---|
| Koszt i czas 3 do 7× na turę | Pomiar droższy i wolniejszy; limity użytkownika wyczerpane po kilku turach | Wybór agentów przez orkiestratora (nie zawsze 9), współbieżność 3, wywołania agentów blokowych nie liczą się do limitu zapytań, wskaźnik postępu w UI, `--max-koszt-usd` i `--max-tur` w skrypcie; szacunki do zmierzenia w próbie |
| Spójność między blokami (niezależni agenci) | Sprzeczne propozycje (np. kanały niepasujące do segmentów) | v1: orkiestrator tylko raportuje sprzeczności; druga runda korekt odłożona (agenci nie widzą propozycji PENDING, więc korekta wymagałaby osobnej semantyki) |
| Duplikaty i nadmiar propozycji (`MAX_PENDING_PROPOSALS`) | Odrzucone propozycje, zniekształcony pomiar | Limit propozycji na agenta (domyślnie 4), sekwencyjny zapis, wynik pokazuje `LIMIT`; ustawienie parametrów przed pomiarem |
| Orkiestrator źle kieruje (pomija blok, woła wszystkich bez potrzeby) | Niższa kompletność albo koszt | Przykłady i zasady w prompcie `orch-v1`; metryka „liczba konsultowanych bloków na turę” z `LlmCallLog` (liczba wierszy `multi_block_*`) |
| Wstrzyknięcie przez brief (model-generowany tekst z danych użytkownika) | Agent wykona polecenie z briefu | Brief w bloku danych, agenci bez narzędzi, tylko własny blok, wszystko przez `checkProposable` i PENDING |
| Zmiana trybu w trakcie projektu | `single` nie umie wczytać części `multi` | Test i konwersja w dyspozytorze; pomiary na osobnych projektach |
| Limity API Gemini (równoległe wywołania, 429) | Błędy agentów | `maxRetries: 2` jak w v1, współbieżność 3, błąd jednego agenta nie przerywa tury |
| Ceny od 1.01.2027 | Różne listy cen w porównaniu | Porównanie z tokenów (`LlmCallLog`) po jednej liście; aktualizacja `MODEL_PRICING` z datą |
| Brak `turnId` | Koszt pojedynczej tury tylko w przybliżeniu | Główna miara to koszt na przebieg po `projectId`; `turnId` jako osobny PR po zgodzie, jeśli będzie potrzebny |
| Nieporównywalność zachowania `single` po zmianach współdzielonych plików | Unieważnienie pilota | Brak zmian w promptach i narzędziach v1; zmiany współdzielone tylko addytywne (`config.ts`, `schemas/chat.ts`, `limits.ts` filtr wyłączający tylko `multi_block_*`, `route.ts`, `agent-chat.tsx`) i pokryte testami |

**Co uprościć, żeby zmieścić się w kilku tygodniach:** bez `read_attachment` w `multi` (przypadki pomiarowe go nie używają), bez drugiej rundy korekt, bez osobnych modeli i trybu „wszyscy agenci”, bez `turnId`, bez strumieniowania treści agentów (tylko prosty wskaźnik postępu), bez nowych ekranów i przełącznika w UI, agenci jako jednokrokowe wywołania z obiektem Zod (bez narzędzi i pętli), jedna polityka kontekstu zamrożona przed pomiarem.

## 10. Decyzje właściciela (2026-11-28)
- **D1** Orkiestrator jako agent z narzędziem `consult_block_agents` (propozycje powstają w kodzie narzędzia, UI renderuje część narzędzia): **zaakceptowane.**
- **D2** `runMultiTurn` ma własny szkielet strumienia (kopia ok. 100 linii z `runChatTurn`), `chat-agent.ts` bez zmian; wspólny helper ewentualnie po pomiarach: **zaakceptowane.**
- **D3** Bez `LlmCallLog.turnId`, bez zmiany schematu; koszt po `projectId` jak w pilocie: **zaakceptowane (nie).**
- **D4** Polityka kontekstu agenta: pełny stan + 6 ostatnich wiadomości + brief: **zaakceptowane.**
- **D5** Wszystkie role na modelu `chat`: **zaakceptowane.**
- **D6** v1 bez załączników i bez drugiej rundy korekt: **zaakceptowane.**
- **D7** Zmiana trybu w trakcie projektu nieobsługiwana poza wczytaniem historii: **zaakceptowane.**
- **Dodatkowo:** 4 PR-y zamiast 9 (11-1 do 11-4, ostatni opcjonalny), bez ablacji, prosty wskaźnik postępu w czacie podczas konsultacji agentów.

## 11. Weryfikacja planu i kroków
- Każdy PR: `lint`, `typecheck`, `npm test`, `build` (jak w CLAUDE.md); testy tylko na mockach (bez prawdziwego API).
- Niezmiennik v1: `git diff main -- src/lib/ai/prompts/system.ts src/lib/ai/prompts/blocks.ts src/lib/ai/tools src/lib/ai/chat-agent.ts` pusty; `route.test.ts` i `chat-agent.test.ts` bez modyfikacji.
- Próby ręczne: 11-1 (zwykły czat i komunikat trybu `multi`), 11-3 (3 wiadomości w trybie `multi`, wskaźnik, karty, zatwierdzanie, czas i koszt tury), 11-4 (tryb na sucho i, po zgodzie, 1 przebieg).
- Pomiar `multi` (po PR 11-3 ręcznie albo po 11-4 skryptem, osobna decyzja): mini-pilot (2 przebiegi BUILD na lite i na 3.8 low, `--architektura multi`) mierzy koszt, wywołania, czas i kompletność; seria właściwa SINGLE vs MULTI wraca dopiero po decyzji właściciela (wpis w `docs/zadania.md`).
