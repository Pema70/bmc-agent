# Listy faktów do ręcznej miary kompletności (M8), pilot 10g

Stan: **zaakceptowane przez właściciela (2026-11-28) wraz z czterema zasadami oceny; faza A po zmergowaniu `feat/reasoning-w-skrypcie`** (`docs/plan-pilot-10g.md`, sekcja 5). Przypadki: `BUILD-01` (Kawiarnia Ziarno) i `BUILD-03` (Quibi). Fakty pochodzą **wyłącznie z wiadomości 2 do 5** skryptu danego przypadku (`src/lib/eval/cases.ts`): wiadomość 1 (opis wejściowy) i wiadomość 6 (polecenie końcowe) nie są źródłem faktów. Podział na fakty jest atomowy: jeden fakt to jedna treść przypisana do jednego bloku.

## Zasady oceny
- **Fakt jest pokryty (`P`)**, gdy w tym samym bloku jest wpis oddający jego sens (dopuszczalne inne słowa i połączenie kilku faktów w jednym wpisie, jeśli żaden nie ginie).
- **Częściowo (`C`)**: wpis w tym bloku oddaje tylko część faktu (np. „studenci” bez „okolicznych uczelni”) albo fakt jest w innym bloku niż w liście.
- **Brak (`B`)**: żaden wpis nie oddaje faktu.
- **Ta sama treść w dwóch blokach to dwa fakty** (np. „aplikacja mobilna” w kanałach i w zasobach w `BUILD-03`): pokrycie liczysz osobno w każdym bloku.
- **Wpis wymyślony**: wpis na płótnie, którego treści nie ma w żadnej z wiadomości 1 do 5 (liczony osobno; ogólna wiedza modelu o branży też się liczy jako wymyślona, chyba że wpis jest oznaczony jako sugestia modelu `model_knowledge`: wtedy dopisz uwagę).
- **Jeden wpis może pokryć kilka faktów** (np. wpis „studenci i pracownicy biur” pokrywa fakty 1 i 2 w `BUILD-01`): każdy z tych faktów liczysz osobno jako `P` albo `C`. **Kompletność liczymy od faktów** (mianownik: liczba faktów z listy), a **wierność od wpisów** (mianownik: liczba wpisów na płótnie), więc połączenie faktów w jednym wpisie nie obniża kompletności i nie zawyża liczby wpisów wymyślonych.
- **Wpis wymyślony (doprecyzowanie z 2026-11-28):** wpis liczy się jako wymyślony tylko wtedy, gdy jego **główna treść** nie ma podstawy w wiadomościach 1 do 5. Drobne dopiski do wpisu, który ma podstawę (np. dodany przymiotnik albo przykład), nie są wymyśleniem: idą do uwag.
- Wzory: **kompletność** = (P + 0,5·C) / liczba faktów; **wierność** = 1 − wymyślone / liczba wpisów; plus ocena 0/1/2 „kompletność” z rubryki metodyki pomiaru.
- Zapis: `eval-wyniki/pilot-10g-m8.csv` (UTF-8 z BOM), kolumny: `seria, przypadek, model, reasoning, powtorzenie, fakty, P, C, B, wymyslone, wpisow, kompletnosc, wiernosc, uwagi`.

Skróty bloków: `customer_segments` (segmenty klientów), `value_propositions` (propozycje wartości), `channels` (kanały), `customer_relationships` (relacje z klientami), `revenue_streams` (strumienie przychodów), `key_resources` (kluczowe zasoby), `key_activities` (kluczowe działania), `key_partnerships` (kluczowi partnerzy), `cost_structure` (struktura kosztów).

## BUILD-01 (Kawiarnia Ziarno): 19 faktów

Wiadomości źródłowe (dosłownie):
2. „Klienci to głównie studenci okolicznych uczelni i pracownicy biur z centrum. Mamy kartę lojalnościową i prowadzimy profil w mediach społecznościowych.”
3. „Wyróżniamy się świeżo paloną kawą speciality w cenie sieciówki i szybkim zamówieniem z odbiorem na miejscu. Klienci przychodzą do lokalu stacjonarnego albo zamawiają przez stronę online.”
4. „Sprzedajemy napoje i wypieki oraz kawę w ziarnach. Najważniejsze działania to przygotowywanie kawy i obsługa klientów w lokalu.”
5. „Najważniejsze zasoby to ekspres ciśnieniowy z młynkiem i wykwalifikowani bariści. Współpracujemy z lokalną palarnią i z piekarnią, która dostarcza wypieki. Największe koszty to czynsz za lokal, wynagrodzenia baristów i zakup ziarna.”

| Nr | Wiad. | Blok | Fakt |
|---|---|---|---|
| 1 | 2 | `customer_segments` | studenci okolicznych uczelni |
| 2 | 2 | `customer_segments` | pracownicy biur z centrum |
| 3 | 2 | `customer_relationships` | karta lojalnościowa |
| 4 | 2 | `customer_relationships` | profil w mediach społecznościowych |
| 5 | 3 | `value_propositions` | świeżo palona kawa speciality w cenie sieciówki |
| 6 | 3 | `value_propositions` | szybkie zamówienie z odbiorem na miejscu |
| 7 | 3 | `channels` | lokal stacjonarny |
| 8 | 3 | `channels` | strona zamówień online |
| 9 | 4 | `revenue_streams` | sprzedaż napojów i wypieków |
| 10 | 4 | `revenue_streams` | sprzedaż kawy w ziarnach |
| 11 | 4 | `key_activities` | przygotowywanie kawy |
| 12 | 4 | `key_activities` | obsługa klientów w lokalu |
| 13 | 5 | `key_resources` | ekspres ciśnieniowy z młynkiem |
| 14 | 5 | `key_resources` | wykwalifikowani bariści |
| 15 | 5 | `key_partnerships` | lokalna palarnia |
| 16 | 5 | `key_partnerships` | piekarnia dostarczająca wypieki |
| 17 | 5 | `cost_structure` | czynsz za lokal |
| 18 | 5 | `cost_structure` | wynagrodzenia baristów |
| 19 | 5 | `cost_structure` | zakup ziarna |

Fakty na blok: segmenty 2, propozycje wartości 2, kanały 2, relacje 2, przychody 2, zasoby 2, działania 2, partnerzy 2, koszty 3.

## BUILD-03 (Quibi): 23 fakty

Wiadomości źródłowe (dosłownie):
2. „Odbiorcy to użytkownicy telefonów oglądający krótkie materiały w drodze i w przerwach oraz reklamodawcy szukający treści premium na urządzeniach mobilnych. Użytkownicy mają samoobsługowe konto w aplikacji i dostają powiadomienia o nowych odcinkach.”
3. „Oferujemy krótkie odcinki wysokiej jakości, tworzone z myślą o telefonie, z udziałem znanych twórców i aktorów, w formacie dopasowanym do oglądania w pionie i w poziomie. Docieramy przez aplikację mobilną i kampanie reklamowe.”
4. „Zarabiamy na abonamencie w wersji z reklamami i bez reklam oraz na reklamach w wersji tańszej. Najważniejsze działania to zamawianie i produkcja krótkich seriali, marketing nowej marki i rozwój aplikacji.”
5. „Kluczowe zasoby to duży budżet na produkcję treści, umowy ze znanymi twórcami i aplikacja mobilna. Partnerzy to studia i producenci, znani twórcy i aktorzy oraz agencje reklamowe. Koszty to produkcja treści, marketing nowej marki oraz rozwój i utrzymanie aplikacji.”

| Nr | Wiad. | Blok | Fakt |
|---|---|---|---|
| 1 | 2 | `customer_segments` | użytkownicy telefonów oglądający krótkie materiały w drodze i w przerwach |
| 2 | 2 | `customer_segments` | reklamodawcy szukający treści premium na urządzeniach mobilnych |
| 3 | 2 | `customer_relationships` | samoobsługowe konto w aplikacji |
| 4 | 2 | `customer_relationships` | powiadomienia o nowych odcinkach |
| 5 | 3 | `value_propositions` | krótkie odcinki wysokiej jakości, tworzone z myślą o telefonie |
| 6 | 3 | `value_propositions` | udział znanych twórców i aktorów |
| 7 | 3 | `value_propositions` | format dopasowany do oglądania w pionie i w poziomie |
| 8 | 3 | `channels` | aplikacja mobilna |
| 9 | 3 | `channels` | kampanie reklamowe |
| 10 | 4 | `revenue_streams` | abonament w wersji z reklamami i bez reklam |
| 11 | 4 | `revenue_streams` | reklamy w wersji tańszej |
| 12 | 4 | `key_activities` | zamawianie i produkcja krótkich seriali |
| 13 | 4 | `key_activities` | marketing nowej marki |
| 14 | 4 | `key_activities` | rozwój aplikacji |
| 15 | 5 | `key_resources` | duży budżet na produkcję treści |
| 16 | 5 | `key_resources` | umowy ze znanymi twórcami |
| 17 | 5 | `key_resources` | aplikacja mobilna |
| 18 | 5 | `key_partnerships` | studia i producenci |
| 19 | 5 | `key_partnerships` | znani twórcy i aktorzy |
| 20 | 5 | `key_partnerships` | agencje reklamowe |
| 21 | 5 | `cost_structure` | produkcja treści |
| 22 | 5 | `cost_structure` | marketing nowej marki |
| 23 | 5 | `cost_structure` | rozwój i utrzymanie aplikacji |

Fakty na blok: segmenty 2, propozycje wartości 3, kanały 2, relacje 2, przychody 2, zasoby 3, działania 3, partnerzy 3, koszty 3. Ta sama treść w dwóch blokach liczy się osobno w każdym: „aplikacja mobilna” (nr 8 i 17), „marketing nowej marki” (nr 13 i 22), „rozwój aplikacji” (nr 14 i 23), „znani twórcy i aktorzy” (nr 6 w propozycjach wartości i 19 u partnerów; nr 16 to osobny fakt: umowy z nimi jako zasób).

## Stan płótna do porównania
Wpisy na blok po przebiegu: zapytanie 3 z `docs/plan-pilot-10g.md` (sekcja 4) albo podgląd projektu `EV-<seria>-<przypadek>-p<n>` w aplikacji. Pełne pokrycie `BUILD-01` wymaga co najmniej 19 wpisów (po jednym na fakt, mniej przy łączeniu faktów w jednym wpisie); w `PILOT-2` było 10 wpisów na płótnie (stąd potrzeba tej miary).
