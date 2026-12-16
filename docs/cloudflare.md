# Cloudflare — przygotowanie i uzgodnienia

## DNS rpv.pl

2026-10-11 utworzono strefę `rpv.pl` na planie Free. Status po przygotowaniu: pending; delegacja nadal wskazuje `ns1.domena.pl`, `ns2.domena.pl`, `ns3.domena.pl`.

Nowe serwery nazw przypisane przez Cloudflare:

- `alla.ns.cloudflare.com`
- `randy.ns.cloudflare.com`

Przeniesiono wszystkie 14 rekordów z pełnego zrzutu przekazanego przez właściciela. Wartości potwierdzono zapytaniami do publicznego DNS. Odczyt API po zapisie potwierdził zgodność 14/14 rekordów, TTL 3600 i DNS only (bez proxy). Bezpośredni odczyt nowego serwera potwierdził rekordy strony, MX, SPF, weryfikację Google, DKIM, DMARC i SRV. Publiczne zapytanie o DS nie zwróciło rekordu; ustawienie DNSSEC należy potwierdzić w panelu rejestratora przed zmianą delegacji.

Obecne rekordy strony i poczty zachowano. Nie zmieniono serwerów nazw u rejestratora ani konfiguracji `rpv.net.pl`. Następny krok właściciela: zastąpić dotychczasowe serwery nazw w panelu domena.pl powyższą parą. Następnie sprawdzić aktywację, stronę oraz pocztę.

Aktualizacja 2026-10-12: właściciel zmienił delegację; API potwierdza status `active`, publiczny DNS zwraca nową parę NS. Do Workera `rpv-api-production` przypisano Custom Domain `panel.rpv.pl` (identyfikator `587d57b26dbd6ef9c0070d9b825ca6c05e82e7e3`). Cloudflare utworzył własny rekord proxy AAAA; nie należy zastępować go ręcznym rekordem A. Publiczny resolver 1.1.1.1 i serwer autorytatywny zwracają adresy Cloudflare, HTTPS `/api/health` odpowiada 200. Lokalne resolvery mogą jeszcze przechowywać wcześniejszą odpowiedź NXDOMAIN. Strona główna i rekordy poczty pozostają na dotychczasowych usługach.

## Docelowy zakres

- Publiczna witryna docelowo na `rpv.pl`; na razie nowe Astro pozostaje na GitHub Pages. Przełączenie witryny jest późniejszym krokiem.
- Dashboard i API: `panel.rpv.pl`, po implementacji i wdrożeniu Workers.
- Workers: API; D1: dane; R2: prywatne załączniki i zasoby CMS.
- Jedno konto administratora.
- Własny prosty CMS: realizacje oraz teksty strony głównej, O nas, usług i dane kontaktowe. FAQ i poradnik później.
- Zamknięte sprawy serwisowe i kontaktowe usuwać po 24 godzinach wraz z plikami, notatkami i historią; ponowne otwarcie przed terminem anuluje usunięcie. Polityka wygasania kopii zapasowych pozostaje do dopracowania przed produkcją.
- Zdjęcia: kompresja i HEIC wyłącznie w przeglądarce, biblioteki ładowane przy wyborze pliku, obróbka pojedynczo. Backend niezależnie sprawdza pliki. Limit końcowy 5 MB na plik, 5 plików i 20 MB łącznie; PDF bez konwersji. Usunąć przetwarzanie serwerowe przy migracji.
- Zdjęcia publicznych realizacji optymalizować podczas budowania Astro. Szkice i załączniki zgłoszeń nie trafiają do publicznego buildu ani repozytorium.
- Mail jest osobnym przyszłym zadaniem. Przetargi pozostają placeholderem.

## Kolejność implementacji

1. Konfiguracja Workers/D1/R2 i środowisk; sama strefa DNS nie kończy tego zadania.
2. Migracja bazy do D1.
3. Migracja API i integracji adresowych do Workers.
4. Prywatne załączniki w R2.
5. Dostosowanie kompresji oraz limitów klienta.
6. Logowanie, sesje i działający panel.
7. Formularz kontaktowy oraz widok kontaktów.
8. Testy i wdrożenie formularzy.
9. CMS realizacji.
10. CMS tekstów.
11. Publikacja zatwierdzonej wersji przez GitHub Actions i Astro; wynik publikacji widoczny w panelu.
12. Automatyczne usuwanie po 24 h, kopie zapasowe z polityką wygasania, test odtwarzania i końcowe QA.

Każde zadanie implementacyjne sprawdzamy i kończymy osobnym commitem. Schemat D1 jest wdrożony; API i obsługa CMS pozostają kolejnymi taskami.

## Task 1 — środowiska Cloudflare

- [x] Aktualny Wrangler, konfiguracja lokalna/staging/production i generowane typy.
- [x] Dwie rzeczywiste bazy D1 w UE.
- [x] Lokalne D1/R2, endpoint health, smoke i dry runs, kontrole CI.
- [x] Aktywacja R2 przez właściciela i utworzenie prywatnych bucketów.
- [x] Wdrożenie i sprawdzenie zdalnych Workers po aktywacji R2.

Task 1 ukończony. Schemat aplikacji D1 wdrożono w tasku 2.

Konfiguracja: `cloudflare/wrangler.jsonc`. Domyślne środowisko jest lokalne (port 8788, bez połączeń do danych produkcyjnych). Środowiska `staging` i `production` mają osobne zasoby. Flaga `remote: false` dotyczy lokalnego developmentu; po wdrożeniu bindings wskazują rzeczywiste zasoby danego środowiska.

Utworzono dwie bazy D1 w jurysdykcji UE, bez replik odczytu:

| Środowisko | Baza D1 | Identyfikator |
| --- | --- | --- |
| staging | rpv-db-staging | 068eda7a-02a0-48cf-8df9-a5dfb41c19bc |
| production | rpv-db-production | b25888e0-07df-4f6d-babc-3c8c2579ae60 |

Bindings: `DB` (D1), `FILES` (R2), `ENVIRONMENT`. Identyfikatory zasobów nie są sekretami. Dane klientów i pliki nie trafiają do Git. Katalog `.wrangler/` i pliki `.dev.vars*` są ignorowane; wyjątkiem jest pusty szablon `.dev.vars.example`.

Właściciel aktywował R2. Utworzono prywatne buckety `rpv-files-staging` i `rpv-files-production` w klasie Standard, z lokalizacją WEUR (wskazówka lokalizacji, jurysdykcja default; nie jest to twarde ograniczenie do UE). Potwierdzono `enabled: false` dla publicznego r2.dev i brak domen publicznych. Nie włączać publicznego adresu r2.dev ani publicznej domeny dla załączników. Konfiguracja lokalna R2 działa niezależnie od aktywacji usługi.

W tasku 1 Worker oferował wyłącznie endpoint infrastrukturalny `/api/health`. Aktualne API opisano w tasku 3; CMS i logowanie pozostają do implementacji. Odpowiedź health nie potwierdza jeszcze gotowości aplikacji ani dostępności bazy/plików. Logi mają wyłączone automatyczne logowanie wywołań i śledzenie, a query string jest redagowany, aby przyszłe dane formularzy nie trafiały do logów.

### Lokalne polecenia

```sh
npm ci
npm run cf:panel:build
npm run cf:types
npm run cf:check
npm run cf:smoke
npm run cf:dev
```

Health: `http://127.0.0.1:8788/api/health`. Ten port nie koliduje z poprzednim API Node na 8787. Smoke używa lokalnych bindings dla wszystkich trzech konfiguracji, `persist: false` i `remoteBindings: false`: sprawdza zapis/odczyt D1, zapis/odczyt/usunięcie R2 oraz odpowiedzi 200/HEAD/405/404. Nie wykonuje zapytań do prawdziwego Google ani operacji na zdalnych danych.

Typy `cloudflare/worker-configuration.d.ts` generuje Wrangler; runtime types pochodzą z aktualnego `@cloudflare/workers-types`. Po zmianie bindings ponownie uruchomić `cf:types`. Kontrola zgodności w CI: `npm run cf:types -- --check`.

### Wdrożenie

```sh
npm run cf:dry-run:staging
npm run cf:dry-run:production
```

Te polecenia tylko kompilują i sprawdzają konfigurację; nie wdrażają ani nie tworzą usług. Wdrożenie CLI wymaga osobnego `npx wrangler login` — autoryzacja pluginu w Codex nie loguje automatycznie terminalowego Wranglera. Nie wyciągać tokenów z pluginu ani nie wpisywać sekretów w argumentach poleceń.

Worker wdrożono przez autoryzowany plugin Cloudflare: dokładny moduł wygenerowany podczas dry run Wrangler, z metadanymi zgodnymi z konfiguracją. Kolejne wdrożenia można wykonać przez zalogowany Wrangler:

```sh
npm run cf:deploy:staging
npm run cf:deploy:production
```

Docelowe tymczasowe adresy: `https://rpv-api-staging.jaciubekmateusz.workers.dev` i `https://rpv-api-production.jaciubekmateusz.workers.dev`. `panel.rpv.pl` podłączymy po aktywacji DNS i przygotowaniu panelu. Nie ustawiamy jeszcze `SERVICE_API_URL` w GitHub: wysyłka publiczna pozostaje wyłączona do taska 8.

GitHub Actions sprawdza binding types, TypeScript, lokalne D1/R2 i oba dry runs. Dotychczasowe API Node pozostaje dostępne lokalnie do porównania podczas migracji.

### Wyniki sprawdzenia przygotowania

- `cf:types -- --check` oraz `cf:check`: poprawne.
- `cf:smoke`: trzy konfiguracje, lokalny zapis/odczyt D1 i zapis/odczyt/usunięcie R2; health GET/HEAD, odrzucenie POST i nieistniejącego API zgłoszeń.
- Dry run staging oraz production: poprawne; moduł 1,08 KiB (0,57 KiB gzip).
- Rzeczywisty lokalny runtime Wrangler: `/api/health` zwraca 200 i `phase: infrastructure`.
- Dotychczasowe 24 testy backendu: poprawne. `api:check` oraz Astro check: brak błędów.
- CI commita `f5ae48b`: wszystkie zadania poprawne, w tym smoke Cloudflare, oba dry runs, testy przeglądarkowe i build obrazu dotychczasowego API.
- Zdalne Workers staging i production: `/api/health` zwraca HTTPS 200 i właściwe środowisko. Odczyt settings potwierdza osobne DB/FILES oraz ustawienia logów zgodne z repo. Zdalne D1: `SELECT 1` poprawne w obu środowiskach. Ten odczyt wykonano przed taskiem 2. Obecnie D1 zawiera schemat aplikacji; brak danych klientów.
- Prywatność R2: r2.dev wyłączone, brak custom domains. Testy zapisu i odczytu plików wykonano lokalnie; zdalny przepływ załączników będzie testowany w tasku 4.

## Kontrola kosztów — stan po tasku 4

Cloudflare budget alerts są informacyjne: nie zatrzymują ani nie ograniczają użycia. Nie ustawiono alertu na koncie. Limity aplikacyjne są wdrożone w tasku 4, opisanym poniżej.

Wdrożono limit miejsca łącznie 8 GB (0,5 GB staging + 7,5 GB production) oraz limity operacji dzienne/miesięczne. Przydział jest atomowy; do czasu potwierdzonego usunięcia wlicza także pliki tymczasowe i niepotwierdzone zapisy. Przyszłe zdjęcia CMS muszą korzystać z tego samego mechanizmu; kopie zapasowe i zasoby spoza aplikacji wymagają osobnego uwzględnienia. Alert kosztowy np. 5 USD w Billing > Billable Usage jest dodatkowym ostrzeżeniem, a nie gwarancją rachunku 0 USD.

Darmowy limit R2 Standard dotyczy całego konta: 10 GB-month, 1 mln operacji Class A i 10 mln Class B na okres rozliczeniowy. Nie jest oddzielny dla każdego bucketu. Inne projekty, działania z panelu/API i opóźnione metryki mogą ograniczyć skuteczność własnej kontroli kosztów. Przyszłe limity aplikacji nie gwarantują zerowych kosztów całego konta.

Źródła: [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/).


## Task 2 — schemat i migracje D1

Wdrożono `0001_application.sql` w staging i production. Obie bazy przed migracją były puste; nie importowano lokalnych testowych zgłoszeń, sesji ani plików. W tabeli `d1_migrations` zapisano nazwę migracji, zgodnie z formatem Wranglera. Kolejne migracje dopisywać jako nowe pliki SQL; nie zmieniać plików zastosowanych zdalnie.

- `cases`: serwis i kontakt, dane nadawcy, adres/instalacja w JSON, zgoda, status, opiekun, revision, hash klucza idempotencji i fingerprint. API w CF3 musi niezależnie walidować cały adres (ulica, numery, kod, miejscowość, gmina, powiat, województwo, kraj, TERYT/source). Nie zapisywać tymczasowego podpisu adresowego ani pełnych odpowiedzi Google.
- `case_events`: historia i notatki z relacją do sprawy. Usunięcie sprawy usuwa historię, notatki i powiązania załączników.
- `file_assets`, `case_attachments`: metadane plików z kluczami R2 bez danych osobowych. Baza ogranicza rozmiar do 5 MiB/plik, 5 plików i 20 MiB/sprawę oraz oddziela pliki prywatne od CMS. Backend nadal musi sprawdzać rzeczywistą zawartość i rozmiar. Limit DB nie zastępuje limitów streamu/uploadu.
- `file_deletion_jobs`: trwała kolejka usuwania obiektów R2; skasowanie załącznika usuwa jego metadane i kolejkuje klucz. Nie usuwać wpisu kolejki ani zwalniać zajętego miejsca przed potwierdzonym usunięciem obiektu. Wykonanie/retry w CF4/CF12; sama baza nie usuwa R2.
- `administrators`, `admin_sessions`: baza dopuszcza jedno konto, sesje przechowują hash tokenu i wersję autoryzacji. Konto nie zostało utworzone; hasło pozostaje sekretem Worker. Wygasanie i unieważnianie sesji będzie wymuszało API w CF6.
- `cms_entries`, `cms_versions`, `cms_version_assets`: edytowalny szkic, niezmienne zatwierdzone wersje i przypisane zdjęcia. `publication_jobs` oraz `publication_versions` wiążą build z zatwierdzonymi wersjami. Edycja szkicu nie zmienia poprzedniej wersji. W CF9–CF11 API ograniczy edytowalne pola i utworzy bezpieczny publiczny snapshot; sama poprawność JSON nie gwarantuje braku danych prywatnych.
- `counters`: numery referencyjne. `usage_budgets`, `usage_reservations`: okresy, pułapy, zużycie i zarezerwowane zasoby. `rate_limit_windows` używa hasha zakresu zamiast surowego IP; hashowanie z sekretnym kluczem, okna i wygasanie implementuje API.

Wszystkie daty aplikacji: UTC Unix milliseconds. Zmiana statusu na `closed` ustawia `closed_at` oraz `delete_after = closed_at + 24h`; kolejna edycja zamkniętej sprawy nie przesuwa terminu. Ponowne otwarcie zeruje obie daty; ponowne zamknięcie rozpoczyna nowe 24h. Usuwanie odbywać się będzie w CF12, po zdefiniowaniu retencji kopii zapasowych. Pełnotekstowe wyszukiwanie, dodatkowe pola CMS i obsługa przetargów nie są częścią tego taska.

Indeksy obejmują listy według modułu/statusu, retencję, historię sprawy, sesje, kolejkę usuwania i wygasające rezerwacje. Zapis kilku związanych rekordów wykonywać w `DB.batch()` — transakcje D1 rollbackują całą partię po błędzie. Przy zmianach panelu stosować `WHERE id = ? AND revision = ?` oraz kontrolować `meta.changes`. Przy rezerwacji używać warunkowego atomowego UPDATE: `consumed + reserved + amount <= ceiling`; nie wykonywać osobnego odczytu i bezwarunkowego zapisu. Rezerwację i wpis jej identyfikatora zapisywać w jednej transakcji. Dopiero CF3/CF4 podłączy te mechanizmy do rzeczywistych żądań.

**Stan po tasku 2:** przygotowano strukturę i atomowe operacje. Aktualne limity API opisano w tasku 4; alert na koncie nie jest skonfigurowany. W CF4 budżet staging + production musi mieścić się w łącznej puli (np. podział limitów na środowiska), uwzględniać CMS, pliki tymczasowe i operacje sprzątania. Osobne lokalne liczniki w dwóch D1 nie są wspólnym licznikiem konta Cloudflare.

### Polecenia i testy

```sh
npm run cf:db:migrate:local
npm run cf:db:test
# Zalogowany Wrangler; jawnie wybierz środowisko:
npm run cf:db:migrate:staging
npm run cf:db:migrate:production
```

`cf:db:test` używa tymczasowego lokalnego D1 w workerd i rzeczywistych migracji Wrangler, bez dostępu do produkcji. Testuje ponowne zastosowanie bez utraty danych, rollback batcha, jedno konto, hash/termin sesji, wymagany adres, statusy, blokowanie starej revision, retencję 24h/reopen, kaskadowe usuwanie i kolejkę R2, limity załączników, oddzielenie CMS/private, niezmienność zatwierdzonej wersji oraz 20 równoległych prób rezerwacji przy limicie 10. Plany zapytań potwierdzają wykorzystanie indeksów. Test jest częścią CI.

Migrację zdalną wykonano przez autoryzowany plugin Cloudflare, ponieważ CLI nie ma osobnego logowania. Zastosowano dokładny SQL z repo wraz z wpisem ledger jako batch; w obu bazach sprawdzono ledger, schemat, `PRAGMA foreign_key_check` i brak danych klientów. Po tasku 2 Worker oferował wyłącznie health. Aktualny zakres i stan wdrożenia opisano poniżej.

Źródła: [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/), [D1 batch transactions](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch).


## Task 3 — API serwisu i adresów na Workers

2026-10-12 wdrożono w obu środowiskach `0002_address_sessions.sql` i API Workers. Oba health zwracają `phase: service-api`; nie oznacza to uruchomienia publicznego przyjmowania zgłoszeń. `SUBMISSIONS_ENABLED=false` w staging/production, brak skonfigurowanych sekretów aplikacji/Google w tym tasku, brak przełączenia frontendu przez `SERVICE_API_URL` i brak podłączenia domeny `panel.rpv.pl`. Konto administratora/panel będzie uruchomione w CF6; DNS tej subdomeny podłączymy wraz z panelem. Mail nie jest częścią tej implementacji.

### Endpointy

| Endpoint | Działanie |
| --- | --- |
| GET/HEAD `/api/health` | Stan runtime i nazwa środowiska, bez sprawdzania dostępności integracji |
| GET `/api/config` | Czy wysyłka i Google są aktywne; tymczasowo `attachments=false`, `limits.count=0` |
| POST `/api/service` | Serwis: JSON albo multipart z jednym polem `payload`, bez plików w tym tasku |
| POST `/api/address/suggestions` | Autocomplete (New): min. 3 znaki, Polska, max. 5 podpowiedzi |
| POST `/api/address/details` | Jeden wybór z wcześniej zwróconych ID w tej samej sesji i dla tego samego właściciela |

Serwis używa wspólnej walidacji `src/lib/service-schema.ts`: pełny adres administracyjny, numer telefonu do E.164, e-mail, rodzaj instalacji i zgoda; blokuje honeypot. Wymaga `Idempotency-Key` będącego UUID v4. Zapis sprawy, numeru referencyjnego i historii jest jedną transakcją D1. Przy równoległej wysyłce tego samego formularza powstaje jedna sprawa; identyczne ponowienie zwraca ten sam numer, zmiana danych z tym samym kluczem zwraca 409. Hash treści nie zależy od tymczasowego podpisu adresowego ani wzbogacenia TERYT. Nie utrwala się honeypota ani podpisu, nie zwraca danych klientów w potwierdzeniu.

Czytanie JSON jest ograniczone do 32 KiB, multipart bez plików do 40 KiB, także przy braku/niepoprawnym Content-Length. Załączniki są odrzucane bez zapisu sprawy; obsługa strumieniowanego uploadu/R2 jest CF4. Nie podłączać jeszcze obecnego publicznego formularza do tego API, ponieważ dotychczasowy frontend pozwala wybierać pliki. Pełny przepływ i końcowe limity formularza zostaną połączone w CF4/CF5/CF8.

Wszystkie operacje POST wymagają jawnego Origin z `PUBLIC_ORIGINS`; preflight dopuszcza wyłącznie metodę danego endpointu i nagłówki Content-Type/Idempotency-Key. CORS nie zastępuje ochrony przed botami: dowolny klient HTTP może ustawić Origin. Domyślne trwałe limity D1: 120 żądań API/min/IP, 6 nowych prób serwisu/h/IP, 30 podpowiedzi/min/IP i 10 szczegółów/min/IP. Okna są stałe; ponowienie zapisanej sprawy nie zużywa limitu nowych wysyłek, ale nadal podlega ogólnemu limitowi. W bazie przechowuje się HMAC IP z APP_SECRET, nie surowy IP. Workers ufa ustawianemu przez Cloudflare CF-Connecting-IP; lokalny runtime nie służy do oceny odporności na sfałszowane nagłówki. Odpowiedzi mają no-store, nosniff i noindex, błędy nie ujawniają SQL, sekretów ani odpowiedzi dostawców.

### Google i GUGiK

Sesje oraz ID podpowiedzi są w D1 (`address_sessions`, `address_predictions`), a nie w pamięci instancji. Sesja trwa 10 min, maksymalnie 20 prób autocomplete, jedno pobranie details; liczba aktywnych sesji maksymalnie 1000. Limit i przejęcie details są atomowe. Wygasłe sesje są sprzątane małymi partiami przy kolejnych wyszukiwaniach; cykliczne sprzątanie pozostałych okien to CF12. Nie przechowuje się tekstu podpowiedzi, pełnych odpowiedzi Google ani współrzędnych. Poprawnie dobrana para autocomplete/details używa tego samego tokenu; nie zakładamy, że wszystkie zapytania w sesji są bezpłatne.

Minimalne maski: `suggestions.placePrediction.placeId,suggestions.placePrediction.text.text` oraz `addressComponents,location`. Parametry Google: languageCode=pl, includedRegionCodes=[pl]. Timeout Google 6 s, ograniczony rozmiar odpowiedzi 64 KiB; timeout GUGiK 4 s/4 KiB. Po wyborze adresu ULDK `GetCommuneByXY` uzupełnia gminę, powiat, województwo i TERYT na podstawie PRG. Gdy ULDK nie odpowie, użytkownik nadal może uzupełnić brakujące dane ręcznie.

Limit Google: 100 prób dziennie i 1000 miesięcznie **na środowisko**, liczone w UTC kalendarzowym i transakcyjnie w D1, zanim nastąpi wywołanie dostawcy. Wliczamy autocomplete, details oraz próby zakończone błędem/timeoutem; nie zwracamy zużycia przy awarii. Dzienny i miesięczny licznik zapisują się razem albo rollbackują razem. Obniżenie pułapu blokuje kolejne wywołania, gdy dotychczasowe zużycie przekracza nową wartość. Wyczerpanie budżetu nie blokuje ręcznego adresu. To ograniczenie prób aplikacji, nie limit rachunku Cloudflare ani limit całego konta Google; przed aktywacją klucza ustawić również quota/budget w Google Cloud.

TERYT z przeglądarki jest ignorowany. API details zwraca podpis HMAC wiążący TERYT z adresem i terminem ważności 1 h. Zmiana adresu lub wygasły/fałszywy podpis usuwa możliwość zapisu jako zweryfikowanego TERYT, lecz nie blokuje poprawnego adresu ręcznego. Weryfikacja używa Web Crypto verify zamiast porównywania podpisów zwykłym operatorem.

### Sekrety i uruchomienie lokalne

Utworzyć ignorowany `cloudflare/.dev.vars` na podstawie `.dev.vars.example`. APP_SECRET musi być losowy, co najmniej 32 znaki; wygenerować bez zapisywania w repo ani argumentach poleceń. Jest używany do HMAC i podpisów adresowych, nie jest hasłem administratora. GOOGLE_PLACES_API_KEY pozostaje opcjonalny. Samo ustawienie klucza Google nie aktywuje zdalnego przyjmowania zgłoszeń.

```sh
npm run cf:db:migrate:local
npm run cf:dev
npm run cf:api:test
```

Port lokalny 8788. Przy braku APP_SECRET `/api/config` bezpiecznie zwraca `submissions=false`, POST zwraca 503. Przy poprawnym lokalnym sekrecie można testować serwis bez Google (adres ręczny). Sekrety zdalne później ustawiać przez panel Cloudflare lub interaktywny Wrangler (`secret put` z jawnym `--env`), osobno dla staging/production; plugin nie loguje CLI. Nie wpisywać klucza do zmiennych PUBLIC_* ani do konfiguracji statycznego Astro.

### Walidacja i wdrożenie

- `cf:api:test`: walidacja, multipart, limity rzeczywistego strumienia, idempotencja po restarcie i przy równoległych żądaniach, konflikt treści, numer referencyjny, CORS, limity IP i brak dostępu do niezaimplementowanego admin API.
- Integracje z atrapami Google/ULDK: maski, token, właściciel, jedno details, PRG, podpis/zmiana adresu/wygasanie, brak klucza, awaria Google, awaria PRG i atomowe limity dzienne/miesięczne. Testy nie wykonują płatnych zapytań.
- Ten sam test kompiluje Worker i wykonuje prawdziwy handler HTTP w workerd/Miniflare z lokalnym D1 oraz syntetycznym APP_SECRET. Sprawdza zapis i idempotentne ponowienie. Miniflare jest przypięty do tej samej wersji, której używa obecny Wrangler; konfigurację adaptuje `convertV4MiniflareOptions`.
- `cf:db:test`, `cf:smoke`, `cf:types -- --check`, `cf:check`: poprawne; dotychczasowe 24 testy backendu poprawne.
- Dry run obu środowisk poprawny; moduł 280,84 KiB / 65,63 KiB gzip. To kod API na serwerze, nie dodatkowy JavaScript pobierany przez publiczną stronę.
- Publiczny punkt Warszawa w rzeczywistym ULDK: poprawny format PRG. Google nie sprawdzono z rzeczywistym kluczem, ponieważ klucz dodamy później.
- Zdalna migracja/ledger i FK check poprawne w obu D1, zero zgłoszeń. Moduły z obu dry runs mają identyczny SHA256; wdrożono dokładny moduł przez plugin z bindings zgodnymi z repo. Health HTTPS 200, config zwraca false dla publicznej wysyłki/Google/załączników. Staging POST potwierdza 503 bez tworzenia danych.

Źródła: [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/), [Google session tokens](https://developers.google.com/maps/documentation/places/web-service/using-session-tokens), [Places billing/field masks](https://developers.google.com/maps/documentation/places/web-service/usage-and-billing), [Dokumentacja ULDK](https://uldk.gugik.gov.pl/opis.html).


## Task 4 — prywatne pliki R2 i ochrona kosztów

Wdrożono `0003_r2_accounting.sql` i obsługę załączników w staging/production. `SUBMISSIONS_ENABLED=false` nadal blokuje publiczne przyjmowanie zgłoszeń. API config ma końcowe limity plików i `attachments=true` dopiero dla aktywnego środowiska; frontend podłączymy po CF5/CF6 w CF8. Nie uruchomiono maila ani konta administratora.

### Przepływ plików

Multipart musi zaczynać się od jednego pola `payload`, potem najwyżej 5 plików `attachments`. Parser `@mjackson/multipart-parser` czyta strumień i udostępnia kolejne części; aplikacja przygotowuje i zapisuje jeden plik naraz. Każda część pliku jest buforowana do 5 MiB w celu sprawdzenia typu, wymiarów i hasha; cały multipart nie jest czytany przez `request.formData()`. Limit załączników 20 MiB łącznie; limit całego strumienia 20 MiB + 64 KiB na dane i nagłówki, pole payload 32 KiB, nagłówek części 4 KiB. Na błąd parsera/anulowanie zamykany jest pozostały strumień. Dwie równoległe wysyłki multipart na środowisko; nadmiar i ponowienie trwającej wysyłki dostają 425, umożliwiający ponowienie tego samego formularza. Przetwarzanie kolejnej części po 120 s od rozpoczęcia jest odrzucane.

Akceptowane: JPEG, PNG, WebP i PDF. Rozmiar, rozszerzenie, deklarowany MIME i rozpoznana sygnatura muszą się zgadzać. Zdjęcia wymagają poprawnych wymiarów i maks. 40 mln pikseli; sprawdzane są zakończenie JPEG/PNG i rozmiar kontenera WebP. PDF wymaga nagłówka i zakończenia EOF. HEIC/HEIF nie trafia do R2 w oryginalnym formacie: konwersja będzie kończona po stronie przeglądarki w CF5. Jest to kontrola kontenera i nagłówków, bez pełnego dekodowania obrazu, rekonstrukcji PDF lub skanera antywirusowego. Serwer nie kompresuje zdjęć ani nie usuwa EXIF; kompresja/usuwanie metadanych i miniatury/prezentacja są po stronie klienta/panelu.

Każdy obiekt dostaje nowy nieprzewidywalny klucz `private/UUID`; imię, adres i oryginalna nazwa pliku nie trafiają do klucza ani metadanych R2. Typ MIME jest jedyną metadaną HTTP. Nazwa oryginalna jest w chronionej tabeli D1. Bucket Standard pozostaje bez publicznego r2.dev/domeny. Pierwszy zapis atomowo przydziela miejsce, rejestruje obiekt i konsumuje Class A zanim nastąpi `FILES.put`. Brak limitu lub przekroczenie pułapu blokuje wywołanie R2.

Po zapisaniu wszystkich plików transakcja D1 tworzy sprawę, podpina pliki i ustawia `ready`. Fingerprint obejmuje nazwy i SHA256 plików; identyczne ponowienie nie wykonuje kolejnych zapisów R2. Lease identyfikatora wysyłki zapobiega równoległym uploadom tej samej sprawy. Poprzednie potwierdzenia bez plików zachowują format fingerprinta z CF3.

### Odczyt po autoryzacji

GET `/api/admin/cases/:caseId/files/:assetId` sprawdza hash cookie `rpv_session`, termin sesji i wersję autoryzacji administratora, następnie przypisanie gotowego prywatnego pliku do konkretnej sprawy. Dopiero wtedy konsumuje Class B i pobiera R2. Brak/wygaśnięcie/unieważnienie sesji: 401; niepowiązany plik: 404; limit: 503 przed R2. Nie ma publicznych ani presigned URL-i.

Odpowiedź domyślnie jest pobraniem, ma private/no-store, nosniff i CSP sandbox. `?preview=1` pozwala wyświetlić obraz inline; PDF pozostaje pobieraniem. Nie ma serwerowych miniaturek ani cache publicznego. Rozmiar zwracanego obiektu musi być zgodny z ewidencją D1. Utworzenie prawdziwego konta, logowanie i użycie tych linków w UI to CF6.

### Limity aplikacyjne

Wszystkie liczby miejsca są w bajtach dziesiętnych; limity na plik używają MiB.

| Limit | staging | production |
| --- | --- | --- |
| Miejsce wraz z rezerwacjami | 500 000 000 B | 7 500 000 000 B |
| Class A / dzień UTC | 100 | 1000 |
| Class A / miesiąc UTC | 1000 | 10 000 |
| Class B / dzień UTC | 500 | 5000 |
| Class B / miesiąc UTC | 10 000 | 100 000 |
| Nowe próby serwisu / dzień, wszystkie IP | 10 | 50 |

Dodatkowo pozostają limity z CF3 na IP. Stałe okna UTC mogą obejmować inną granicę niż okres rozliczeniowy Cloudflare; pułapy dzienne oraz duży zapas operacji względem free tier ograniczają zużycie także przy takiej różnicy. Liczniki obu środowisk są niezależne, ale **pule sumują się do 8 GB**, a operacje są ustawione znacznie poniżej wspólnego free tier konta. Przy zmianie pułapów utrzymać sumę obu środowisk; zmniejszenie limitu nie resetuje zużycia. Podniesienie już utworzonego pułapu wymaga osobnego kontrolowanego działania, a nie bezwarunkowego wyzerowania liczników.

`r2_objects` utrzymuje zajęte bajty także po usunięciu danych klienta. Zapis odrzucony przez R2 wlicza się do prób Class A; również odczyt nieistniejącego pliku lub przerwany download wlicza się do Class B. Nie zwracać limitów operacji po błędzie. Rezerwacja miejsca zwalnia się dopiero po potwierdzonym `R2.delete` i transakcji ewidencji. Usuwanie działa mimo wyczerpania limitów A/B; R2 DeleteObject jest operacją darmową w Standard. Nie stosować ListObjects do publicznych requestów.

Ochrona obejmuje API tej aplikacji; zmiany z panelu Cloudflare/S3, inne projekty, kopie zapasowe lub pominięcie helperów kosztowych mogą ją ominąć. **Nie jest to limit rachunku całego konta Cloudflare.** Budget alert 5 USD pozostaje dodatkową propozycją; nie został ustawiony. Produkcja nie przyjmuje jeszcze publicznych zgłoszeń. Przed otwarciem formularzy w CF8 pozostaje ochrona przed automatycznym spamem (np. Turnstile) oraz końcowe sprawdzenie free planu/metryk.

### Sprzątanie

Pliki nieudanej wysyłki są usuwane przez trwałą kolejkę D1. `r2_objects.uploaded_at` rozróżnia potwierdzony put od niepewnego wyniku; przy niepewnym put miejsce pozostaje zablokowane i cleanup czeka co najmniej 1 h od przydziału. Przy awarii D1/R2 pozostają wpisy pozwalające ponowić, bez danych klienta w kolejce. Sprzątanie jest idempotentne i ponowne wykonanie nie zmniejsza licznika drugi raz. Nieudane delete stosuje rosnące opóźnienie retry.

Oba Workers mają cron `17 * * * *` (minuta 17 każdej godziny UTC): usuwa wygasłe pending assets/leases oraz przetwarza małe partie do 5 zadań usuwania. Przeterminowane pending pliki są identyfikowane po D1, bez kosztownego listowania całego R2. Harmonogram nie usuwa jeszcze zamkniętych spraw po 24 h — to CF12 wraz z częstotliwością obsługi zaległej kolejki i retencją kopii. Dłuższa kolejka może wymagać kilku uruchomień.

### QA i wdrożenie

- `cf:files:test`: JPEG/PNG/WebP/PDF, odrzucenie niezgodnego rozszerzenia/MIME, fałszywej sygnatury/HEIC, niekompletnego PDF i zbyt dużych wymiarów; prywatne odczyty z sesją i jej unieważnieniem, podgląd, brak przypisania do sprawy; zatrzymanie A/B przed R2.
- Ponowienie bez dodatkowego put; równoległe ponowienia z jedną wysyłką; niepełne/niepoprawne formularze, anulowanie dalszego strumienia; usuwanie pierwszego pliku po błędzie kolejnego; odmowa delete, niepewny put, retry; atomowy limit miejsca i zwalnianie go tylko raz; limit dwóch aktywnych uploadów.
- `cf:api:test`: dotychczasowe przepływy i rzeczywisty skompilowany upload multipart do prywatnego R2 w workerd/Miniflare. Google nadal korzysta z atrap; płatnych zapytań brak.
- `cf:db:test`, `cf:check` i generowane typy poprawne. Oba dry runs: 357,52 KiB / 82,12 KiB gzip, identyczny SHA256. To kod serwera i nie zwiększa skryptów ładowanych na publicznej stronie.
- Wdrożenie exact modułu przez plugin z vars/bindings zgodnymi z repo; migracja i ledger w obu D1, FK check bez błędów, zero zgłoszeń/obiektów w ewidencji. Schedules zapisane w obu Workers, publiczny r2.dev nadal wyłączony.
- Zdalne API obu środowisk: `/api/config` pokazuje wysyłkę/Google/załączniki wyłączone, limity 5 MiB/5 plików/20 MiB; anonimowe GET pliku zwraca 401. Pełny upload z prawdziwym kontem i danymi staging będzie sprawdzony po CF6 w CF8; obecne testy zapisu/odczytu/usuwania R2 były lokalne.

```sh
npm run cf:files:test
npm run cf:api:test
npm run cf:db:test
```

Źródła: [R2 pricing i darmowe operacje delete](https://developers.cloudflare.com/r2/pricing/), [Workers R2 binding](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/), [multipart parser](https://github.com/mjackson/multipart-parser).


## Task 5 — przygotowanie zdjęć w przeglądarce

Formularz serwisu rozróżnia oryginały i gotowe pliki. Oryginalne zdjęcie może zajmować do 20 MiB, PDF do 5 MiB; wybór partii oryginałów ograniczono do 40 MiB. Po przygotowaniu: maksymalnie 5 plików, 5 MiB każdy i 20 MiB łącznie. Zwalidowane wcześniej załączniki pozostają przy błędzie nowej partii. Komunikaty formularza i walidacja przed wysyłką opisują limity końcowe zgodne z R2.

Zdjęcia są przetwarzane pojedynczo: odczyt do 1 MiB nagłówka/wymiarów, odrzucenie nieczytelnego kontenera lub >40 mln pikseli, konwersja HEIC w razie potrzeby, JPEG do 2560 px i cel 1,5 MiB. Końcowy rozmiar/wymiary są sprawdzane niezależnie od deklarowanego wyniku biblioteki. Kompresja usuwa EXIF (`preserveExif=false`), zachowuje obsługę orientacji biblioteki. Nie ma fallbacku wysyłającego oryginalne HEIC lub za duży plik do serwera. PDF nie jest przetwarzany: kontrola nagłówka/EOF i rozmiaru, bez zmiany zawartości.

Odczyt nagłówka nie buforuje całego 20 MiB pliku na głównym wątku. Konwersja HEIC i kompresja działają po stronie urządzenia; kompresor używa Web Worker, a biblioteka może korzystać z natywnego fallbacku, gdy worker nie jest obsługiwany. Do listy powstają osobne miniatury maks. 128 px, aby pięć podglądów nie wymagało wyświetlania obrazów 2560 px. Błąd miniatury nie unieważnia przygotowanego zdjęcia. Blob URLs są zwalniane przy usunięciu pliku, resecie, błędzie/anulowaniu partii i opuszczeniu strony.

`service-prepare` i kompresor są ładowane po wyborze zdjęcia; HEIC tylko po wyborze HEIC/HEIF. Surowy konwerter heic2any i skrypt workera kompresji są zasobami tej samej witryny, bez CDN i wysyłania zdjęć do zewnętrznego konwertera. HEIC działa w krótkotrwałym ukrytym iframe o tym samym origin: izoluje globalny worker/canvas biblioteki. Worker jest kończony i iframe usuwany po wyniku, błędzie, anulowaniu lub timeout 30 s. Kolejne zdjęcie tworzy świeży konwerter. JPEG z zachowaną nazwą HEIC (np. po natywnej konwersji przez urządzenie) nie uruchamia konwertera ponownie. Nie gwarantujemy obsługi każdego wariantu/kodeka HEIC; nieobsługiwany plik ma komunikat o eksporcie JPG.

Anulowanie odblokowuje formularz także podczas oczekiwania na dynamiczny import. Sam import może dokończyć pobieranie do cache, ale nie rozpocznie po anulowaniu obróbki ani nie doda pliku. Partia jest atomowa: dopiero po powodzeniu całości jej pliki trafiają na listę; przy błędzie/anulowaniu wcześniejsza lista pozostaje. Podczas obróbki i wysyłki nie można modyfikować listy załączników. POST zawiera wyłącznie gotowe pliki. Zmiana tymczasowego podpisu adresu nie zmienia klucza idempotencji przy ponowieniu identycznej treści.

### QA

- Astro check bez błędów/warning/hint; backend i Workers TypeScript poprawne.
- 25 testów jednostkowych/backendu poprawnych, w tym rozdzielenie limitu oryginału, PDF i pliku końcowego oraz zgodność rozszerzenia/MIME.
- Pięć scenariuszy przeglądarkowych poprawnych w zainstalowanym Chrome: rozmiary 320/390/834/1440, wysyłka i prywatny panel dotychczasowego backendu, retry po utraconym potwierdzeniu, awaria walidatora, lazy loading, HEIC, atomowa partia, za duży PDF, anulowanie kompresora i konwertera.
- Rzeczywista konwersja syntetycznego HEIC 64×64, utworzonego narzędziem sips w macOS; fixture w `tests/fixtures/sample.heic`, bez danych/osób. Test obejmuje też JPEG nazwany HEIC.
- Sieć przy wejściu na stronę nie pobiera heic2any ani browser-image-compression. Miniatura dużego zdjęcia ≤128 px. Kontrola overflow obejmuje mobilne i desktopowe szerokości. Nie jest to test na fizycznym iPhonie/Androidzie; sprawdzenie urządzeń pozostaje częścią odbioru CF8.
- Build statyczny oraz GitHub Pages poprawny, bez aktywowania publicznego API. CI uruchamia nowe scenariusze w Playwright Chromium. Te testy nadal używają lokalnego backendu Node do sprawdzenia UI; pełny przepływ z logowaniem Workers/R2 będzie po CF6 w CF8.

Źródła: [Astro script processing](https://docs.astro.build/en/guides/client-side-scripts/#script-processing), [browser-image-compression](https://github.com/Donaldcwl/browser-image-compression), [heic2any](https://github.com/alexcorvi/heic2any).

## Task 6A — obsługa spraw i przygotowanie hostingu panelu

Task 6 jest w toku. Ukończona wspólna część, niezależna od wyboru sposobu logowania:

- Endpointy `/api/admin/me`, `/api/admin/cases`, `/api/admin/cases/:id`, PATCH szczegółu i POST `/api/admin/logout`; wspólna weryfikacja sesji D1 również dla prywatnych załączników. W bazie pozostaje wyłącznie hash tokena. Wygaśnięcie lub zmiana `auth_version` blokuje dostęp.
- Lista po 12 rekordów, filtrowanie po module/statusie/instalacji i wyszukiwanie; bez e-maila, telefonu, pełnego opisu, historii i całego adresu w odpowiedzi listy. Szczegół pobierany oddzielnie. Historia obejmuje ostatnie 100 zdarzeń.
- Status, przypisanie jedynemu administratorowi i notatki zapisują się w jednej transakcji z kontrolą rewizji. Dwa równoczesne zapisy dają jeden sukces i jeden konflikt 409, bez dodatkowego wpisu historii dla przegranej próby.
- Zamknięcie zachowuje termin 24 h, późniejsza notatka nie przedłuża retencji, ponowne otwarcie ją anuluje. Po terminie API blokuje odczyt sprawy i jej plików; fizyczne usuwanie pozostaje w tasku 12.
- Admin API odrzuca obce Origin; operacje modyfikujące wymagają dokładnego Origin panelu. Odpowiedzi z danymi nie są cache'owane.
- Frontend obsługuje stronicowanie serwera i zachowuje zgodność z lokalnym poprzednim backendem. Zdjęcia JPG/PNG/WebP otwierają się na żądanie; Worker nie generuje miniatur ani nie pobiera wszystkich oryginałów przy otwarciu szczegółu.
- `cf:panel:build` generuje osobny katalog `.panel-assets`: wyłącznie szkielet panelu oraz jego JS/fonty. Nie zawiera publicznych podstron, przykładowych spraw, danych klientów ani plików R2. Build nie nadpisuje publicznego `dist`. Zasoby są serwowane przez Workers Static Assets, bez obciążania R2. Panel ma noindex, CSP, zakaz osadzania i no-store dla HTML.
- Przed lokalnym Wranglerem lub wdrożeniem wykonać `npm run cf:panel:build`. W CI ten krok poprzedza sprawdzenie bindings i testy. Po zmianie konfiguracji uruchomić `cf:types`.

Testy lokalne: `cf:admin:test` (serwowanie szkieletu i zależności, sesje, prywatność listy, filtry, transakcje, konflikt, retencja, CSRF, wylogowanie), `cf:files:test`, `cf:api:test`, `cf:smoke`, TypeScript i Astro, produkcyjny dry run oraz 5 testów przeglądarkowych dotychczasowego formularza/panelu.

Pozostało przed ukończeniem tasku 6: wybór Cloudflare Access z jednym dozwolonym adresem e-mail albo własnego loginu/hasła, implementacja wejścia i sesji wybranego wariantu, testy tego logowania oraz zdalne wdrożenie panelu z zasobami. Cloudflare Access nie jest jeszcze włączony na koncie. Konfiguracja API zwraca `admin: false`; publiczne formularze nadal są wyłączone niezależnie od panelu. W tej części nie wdrożono nowego kodu Workera — zdalnie działa dotychczasowe API health; przypisanie domeny samo nie publikuje widoku panelu. Nie oznaczać tasku 6 jako zakończonego.

## Task 6B — Cloudflare Access i wdrożenie panelu

Task 6 ukończony: produkcyjny panel działa na `https://panel.rpv.pl/panel/` (wejście na `/` przekierowuje do panelu). Access wymaga kodu jednorazowego na jeden adres administratora przekazany przez właściciela. Adres jest w polityce Access i sekrecie Workera `ADMIN_EMAIL`, nie w publicznym repozytorium ani bundle przeglądarki.

- Organizacja Access: `shrill-haze-2285.cloudflareaccess.com`; globalna sesja `168h`.
- Aplikacja `RPV — panel administratora`: `3deffda8-d553-4680-ab07-fe695f9cc905`; aplikacja i jedyna polityka Allow mają sesje `168h`. Polityka dopuszcza dokładnie jeden e-mail i metodę One-time PIN. Nie dopuszcza całej domeny mailowej.
- Ochrona Access obejmuje tylko `panel.rpv.pl/panel` i `panel.rpv.pl/api/admin` wraz z podścieżkami. Nie zmienia dostępu do publicznej witryny, poczty ani API formularzy. Globalne `deny_unmatched_requests` pozostaje wyłączone.
- Worker niezależnie weryfikuje RS256 przez `jose`: podpis, issuer, audience, wygaśnięcie, maksymalny wiek 7 dni, typ aplikacyjny i dokładny e-mail. Publiczne JWKS są cache'owane, tożsamości i tokeny użytkowników nie są przechowywane globalnie. Awaria walidacji blokuje dostęp.
- Prywatne API działa tylko na skonfigurowanym `ADMIN_ORIGIN`. Bezpośredni produkcyjny adres `workers.dev` zwraca 401 dla admin API i przekierowuje wejście do panelu na własną domenę. Cookie poprzedniego backendu nie jest alternatywnym logowaniem w produkcji; sesje D1 są używane wyłącznie w lokalnych testach zgodności.
- Frontend rozpoznaje `auth: access` i wczytuje konto automatycznie po przejściu przez Access. Nie pokazuje własnego formularza hasła. Wygaśnięcie sesji daje ponowne logowanie kodem; żądania mają `X-Requested-With: XMLHttpRequest`, więc Access zwraca 401 zamiast HTML logowania jako odpowiedzi API.
- Wylogowanie czyści widok i przechodzi do `/cdn-cgi/access/logout`, który unieważnia sesję Access. Cloudflare propaguje unieważnienie tokenów w około 20–30 s. Zamknięcie karty nie wylogowuje; sesja pozostaje ważna do terminu, dopóki przeglądarka zachowa cookies.
- Produkcyjny Worker wdrożony wraz z 7 plikami Static Assets, nagłówkami CSP/noindex/no-store i bindingiem ASSETS. Administrator D1 ma id 1. Submissions pozostają `false`; mail biznesowy i formularz kontaktowy są kolejnymi zadaniami. Staging Access jest wyłączony; nie utworzono polityk Access dla adresów workers.dev.

Wdrożenie wykonano przez plugin Cloudflare: zarejestrowanie manifestu, upload zasobów krótkotrwałym JWT sesji uploadu (nie tokenem konta), następnie moduł z produkcyjnego dry run i konfiguracja `_headers`. Helper `scripts/cloudflare-assets-upload.mjs` przyjmuje sesję przez stdin; nie zapisuje jej ani nie używa tokena konta. Na przyszłość zalogowany Wrangler (`npm run cf:deploy:production`) buduje panel automatycznie i wdraża całość. Sekrety zachować przez `keep_bindings: secret_text` przy wdrożeniu API.

Sprawdzone lokalnie: `cf:access:test` (poprawny podpis oraz odrzucenie złego e-maila, issuer/audience/typu, wygasłych i uszkodzonych tokenów, obcego hosta i starego cookie), `cf:admin:test`, `cf:files:test`, `cf:api:test` z rzeczywistym runtime Workers, Astro/TypeScript, binding types i produkcyjny dry run. Przeglądarka: poprzedni pełny przepływ formularza/panelu oraz nowy scenariusz Access z odpowiedziami testowymi (automatyczne wejście, wygaśnięcie, ponowne wejście i przekierowanie wylogowania).

Sprawdzone zdalnie: HTTPS health/config 200; `admin: true`, `auth: access`, `submissions: false`; panel, alternatywna ścieżka HTML oraz admin API bez sesji przekierowują do Access; AJAX bez sesji daje 401; bezpośredni adres Workera nie udostępnia prywatnego API. Odczyt API potwierdza ustawienia trzech czasów sesji na 168h i jednego dozwolonego administratora. Dostarczenie kodu na rzeczywistą skrzynkę i pierwsze logowanie właściciela wymagają jego wejścia do panelu — testy nie wysyłały kodów ani nie korzystały z jego poczty.

Dokumentacja: https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/ oraz https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/.

## Task 7 — kontakt i obsługa wiadomości

Task 7 ukończony. Publiczna aktywacja formularzy pozostaje w tasku 8; na tym etapie `SUBMISSIONS_ENABLED=false` i zmienna GitHub `SERVICE_API_URL` pozostaje niewłączona.

- Formularz kontaktowy: imię i nazwisko, e-mail, opcjonalny telefon, temat z listy i wiadomość. Standardowe `autocomplete=name/email/tel` oraz klawiatury `tel/email`; bez przechowywania treści w localStorage. Potwierdzenie informacji o przetwarzaniu danych i honeypot.
- Wspólna walidacja klienta i Workera: typy, limity długości, poprawność e-maila i telefonu, dozwolony temat, wymagane pola i potwierdzenie. Numer telefonu normalizowany do E.164; pusty numer jest prawidłowy. Walidator z metadanymi telefonów ładowany dopiero przy walidacji, a nie przy wejściu na stronę. Kontakt nie ładuje Google Places ani bibliotek konwersji zdjęć.
- `POST /api/contact`: wyłącznie JSON, limit faktycznego body 32 KiB, kontrola Origin i UUID wysyłki, limity 6 nowych wiadomości/IP/h oraz 50/dobę (10 na staging). Ponowienie zapisanego żądania z tym samym kluczem i danymi zwraca ten sam numer, również po osiągnięciu limitu nowych wysyłek. Inne dane z tym samym kluczem dają konflikt 409. Równoległa wysyłka zapisuje jeden rekord i jedno zdarzenie.
- Wiadomości zapisują się w istniejącym schemacie D1 jako `module=kontakt`, z numeracją `KON-YYYY-NNNNNN`, tematem, danymi kontaktowymi, treścią i czasem potwierdzenia. Bez adresu instalacji i załączników. Klucze idempotencji są rozdzielone między moduły kontaktu i serwisu; migracja schematu nie była potrzebna.
- Utrata odpowiedzi lub błąd połączenia pozostawia dane w formularzu i zachowuje klucz ponowienia. Wysyłka blokuje edycję i kolejną równoczesną wysyłkę. Sukces pokazuje numer z rzeczywistej odpowiedzi API i czyści formularz.
- Panel: zakładka Kontakt, prywatna lista z paginacją, wyszukiwanie klienta/numeru/tematu, licznik nowych wiadomości, szczegół z tematem i treścią. Widok ukrywa adres, instalację, pliki i filtr instalacji. Statusy: nowe, w trakcie i zamknięte; opiekun i notatki, historia i kontrola rewizji jak w serwisie. Kontakt nie akceptuje serwisowego statusu `waiting`. Nawigacja powrotna zachowuje wybrany moduł.
- Zamknięcie kontaktu ustawia termin 24 h w tym samym mechanizmie retencji. Fizyczne usuwanie i kopie pozostają w tasku 12. Mail biznesowy jest nadal osobnym przyszłym zadaniem; testy nie wysyłały maili.

Testy: `cf:contact:test` obejmuje rzeczywiste lokalne D1, walidację i limity body, pochodzenie żądania, wyłączoną bramkę, opcjonalny telefon, ponowienia/konflikty/równoległy zapis, limity, oddzielenie modułów, prywatny szczegół, status/notatkę i retencję. `cf:api:test` oraz `cf:admin:test` przeszły. Wszystkie 25 dotychczasowych testów Node i 8 scenariuszy Playwright przeszły; nowe scenariusze formularza kontaktowego i widoku panelu korzystają z kontrolowanych odpowiedzi API, a rzeczywisty zapis D1 jest sprawdzany oddzielnie. Build publiczny/root i GitHub Pages, izolowany build panelu, Astro/TypeScript i produkcyjny dry run poprawne. Przy rozszerzeniu testów poprawiono limiter poprzedniego lokalnego backendu Node: obejmuje API, a nie pobieranie HTML/JS/fontów; limity API nie zostały podniesione.

Backend kontaktowy i nowe zasoby panelu wdrożono do `rpv-api-production`, zachowując sekret administratora i konfigurację Access. Zdalna weryfikacja: GET kontaktu 405, OPTIONS dla dozwolonej witryny 204, POST 503 przy wyłączonej bramce; config `contact=false`, `submissions=false`, `admin=true`. Dane klientów nie zostały zapisane w produkcji podczas testów. Pełny przepływ produkcyjny i uruchomienie publicznych formularzy są częścią taska 8.

## Task 8 — Turnstile i aktywacja formularzy

Backend produkcyjny przyjmuje kontakt i serwis dopiero po weryfikacji Turnstile. GitHub Pages buduje formularze z `SERVICE_API_URL=https://panel.rpv.pl` oraz publicznym `TURNSTILE_SITEKEY`. Domena główna i poczta pozostają na dotychczasowym hostingu; nową stronę uruchamiamy obecnie na Pages.

- Widget managed, bez pre-clearance; domeny rpv.pl, www.rpv.pl, devmatthes.github.io oraz localhost/127.0.0.1 do lokalnego sprawdzenia widgetu. Sitekey jest publiczny. `TURNSTILE_SECRET` i losowy `APP_SECRET` przechowywane wyłącznie jako sekrety Workera, bez plików/argumentów CLI i repozytorium.
- Skrypt dostawcy pobierany bezpośrednio z challenges.cloudflare.com po pierwszej interakcji z formularzem. Nie ładuje się na stronie głównej. Weryfikacja wykonywana przy wysyłce, dzięki czemu długie wypełnianie formularza nie zużywa ważności tokena. Widget może pokazać interakcję; próba ma limit 60 s, ładowanie skryptu 15 s. Nieudana próba odblokowuje formularz i zachowuje dane/pliki.
- Token przesyłany w nagłówku `X-Turnstile-Token`, oddzielnie od treści oraz fingerprintu idempotencji. Worker przed odczytem formularza/zapisem D1/R2 sprawdza Siteverify, dosłowne success=true, dokładny hostname z wcześniej dozwolonego Origin i akcję contact/service. Limit tokena 2048 znaków, timeout dostawcy 10 s, ograniczony rozmiar odpowiedzi, żadnego logowania tokenów/sekretów.
- Token jest jednorazowy. Każda próba dostaje nowy token; ponowienie tych samych danych i UUID zwraca ten sam numer sprawy. Nie używamy providerowego idempotency_key, który mógłby przy ponownym użyciu tokena zwrócić zachowany sukces. CORS dopuszcza nowy nagłówek tylko dla dozwolonych Origin.
- Produkcja i staging nie aktywują zgłoszeń bez obu wymaganych sekretów. Pominięcie CAPTCHA możliwe wyłącznie w jawnie lokalnym środowisku bez sekretu; frontend bez sitekey dopuszcza tylko lokalną stronę z lokalnym API, aby zachować lokalne testy poprzedniego backendu. Brak sitekey przy zdalnym API zatrzymuje wysyłkę.
- Produkcyjne SUBMISSIONS_ENABLED=true. Staging pozostaje wyłączony. Google Places nadal wymaga osobnego klucza; ręczne podanie pełnego adresu działa. Powiadomienia e-mail nie są wdrożone.

Walidacja: 27 testów Node; lokalne D1 potwierdza brak zapisu po odrzuceniu CAPTCHA, odrzucenie ponownego tokena i jedno zgłoszenie po ponowieniu z nowym tokenem; rzeczywisty runtime Workers sprawdza serwis z plikami R2. Dotychczasowe 8 scenariuszy przeglądarkowych i nowy scenariusz z kontrolowanym API Turnstile przeszły. Astro, TypeScript, typy bindings i produkcyjny dry run poprawne. Zdalnie config potwierdza aktywne kontakt/serwis/załączniki; oba endpointy odrzucają brak/błędny token 403. Automatyczne scenariusze korzystają z odpowiedzi testowych dostawcy, więc nie potwierdzają przejścia rzeczywistego wyzwania przez człowieka ani pierwszego logowania administratora.

Dokumentacja: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/ i https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/.

## Task 9 — CMS realizacji

W panelu na `https://panel.rpv.pl/panel/realizacje/` działa zakładka Realizacje. Edycja nie zmienia publicznej strony: task 11 będzie budował witrynę z zatwierdzonego snapshotu. Nie zaimportowano do produkcyjnego CMS przykładowych danych realizacji z Figmy; panel rozpoczyna od pustej listy.

- Lista realizacji z wyszukiwaniem, paginacją po 12 i stanem szkicu/zatwierdzonej rewizji. Edytor obejmuje tytuł, slug, kategorię, krótki opis, wprowadzenie, miejscowość, moc/pojemność, typ budynku, datę, założenia, zakres, potwierdzone rezultaty i specyfikację. Teksty są zwykłym tekstem, podgląd nie interpretuje HTML. Adres po pierwszym zatwierdzeniu pozostaje stały.
- Dodawanie i edycja szkiców, archiwizacja jako przygotowanie wycofania ze strony, prywatny podgląd treści i zdjęć. Przycisk zatwierdzenia wymaga wcześniejszego zapisu. Rewizje chronią przed utratą równoległych zmian; konflikt nie usuwa danych w edytorze. Ostrzeżenie przed opuszczeniem niezapisanego formularza. Limit 500 wpisów, galeria do 12 zdjęć, pierwsze zdjęcie jest okładką; każdy obraz wymaga opisu alternatywnego i ma przyciski zmiany kolejności/usunięcia ze szkicu.
- JPG/PNG/WebP i konwersja HEIC/HEIF w przeglądarce, oryginał do 20 MiB/40 MP, wynik do 5 MiB. Narzędzia pobierane dopiero po wyborze pliku. Zdjęcia zapisywane kolejno; API ogranicza upload do 30/h i dwóch jednoczesnych transferów wspólnie z serwisem. Stream ma limit faktycznych bajtów i deadline 120 s. Serwer sprawdza format, nagłówki, wymiary i zgodność nazwy/MIME; PDF, SVG i prywatne pliki serwisowe nie są dopuszczone do galerii.
- Zdjęcia CMS w prywatnym R2 z osobnym prefiksem `cms/` oraz `visibility=cms`. Wszystkie operacje R2 korzystają z istniejącego budżetu przed wykonaniem operacji. Podgląd tylko po sesji admina, na żądanie; lista nie pobiera zdjęć. R2 nie dostał publicznej domeny ani r2.dev.
- Niezapisany upload ma godzinę na przypisanie do szkicu, potem istniejący cron usuwa osierocony plik. Zapis przypisuje obrazy w tej samej transakcji i zmienia ich stan na ready. Usunięcie ze szkicu kasuje wyłącznie pliki bez odwołań w innych szkicach/zatwierdzonych wersjach; outbox usuwa obiekt R2 i zwalnia zajęte bajty po potwierdzeniu. Zatwierdzone wersje oraz ich zdjęcia są zachowane do publikacji/odtworzenia.
- Zatwierdzenie tworzy niezmienną wersję D1 wraz z referencjami zdjęć w jednym batchu. Powtórne zatwierdzenie tej samej rewizji jest bezpieczne. Zwykła realizacja wymaga zdjęcia, opisu, wprowadzenia i zakresu; archiwalna wersja może zatwierdzić wycofanie bez galerii. Pole write_token jest wewnętrzną bramką transakcji, aby przegrana równoległa edycja nie zmieniała referencji plików.
- Wszystkie endpointy `/api/admin/projects`, szczegół/PATCH, `/approve`, upload i podgląd `/assets` wymagają istniejącej sesji Access oraz kanonicznego hosta panelu; zapis wymaga dokładnego Origin. Wygaśnięcie sesji usuwa treści z widoku i zwalnia blob URL. Publiczna witryna nie dostała przycisku admina. Pozostałe teksty pozostają taskiem 10; wdrożenie publicznego snapshotu taskiem 11.
- Migracja `0004_cms_projects.sql`: przypisania zdjęć szkicu, ograniczenia pochodzenia/ilości, limit projektów i token transakcji. Zastosowana w staging i produkcji; publiczne formularze oraz ich Turnstile pozostały aktywne.
- Build panelu zawiera teraz dwa szkielety HTML oraz komplet ich zależności, w tym lazy chunks przygotowania zdjęć. Obsługuje importy zapisane również jako template literal. CSP dopuszcza worker-src self/blob wyłącznie dla lokalnego przygotowania zdjęć; logowanie, frame-ancestors, noindex i no-store nadal działają.

Walidacja lokalna: CMS z rzeczywistym D1/R2 obejmuje autoryzację/CSRF, walidację, konflikty slugów, równoległe zapisy, brak zmian zatwierdzonego snapshotu, ponowne zatwierdzenie, archiwizację, odrzucenie prywatnych zdjęć, sprzątanie osieroconych uploadów i limit równoległych transferów. Test mobilnego edytora obejmuje zapis/zatwierdzenie, konieczność zapisania zmian, literalny podgląd potencjalnego HTML, kompresję zdjęcia, upload, opis i podgląd. Regresje D1, prywatnych R2 i admin API oraz Astro/TypeScript przeszły. CI uruchamia `cf:cms:test` i rozszerzony zestaw przeglądarkowy. Zdalnie: panel CMS bez sesji wymaga Access, API AJAX oraz bezpośredni adres Workera nie udostępniają CMS. Testy nie tworzyły przykładowych rekordów w produkcji ani nie korzystały z poczty administratora.

## Task 10 — edycja tekstów strony

Zakładka `Teksty strony` działa pod `https://panel.rpv.pl/panel/teksty/`. Pięć zamkniętych grup: strona główna, O nas, kontakt, serwis oraz wspólne dane kontaktowe/stopka. Zapis i zatwierdzenie przygotowują wersję do taska 11, bez natychmiastowej zmiany publicznej witryny.

- Główna: dwie osobne linie hero i jego opis, opisy odbiorców/usług, nagłówek/opis banera, teksty i potwierdzone wartości sekcji doświadczenia. O nas: wprowadzenie, sposób pracy, trzy kroki, odbiorcy, realizacje i serwis. Kontakt/serwis: nagłówki, opisy strony, kontaktu bezpośredniego i formularza. Wspólne: publiczny telefon/e-mail, opis firmy i nagłówek kontaktu w stopce oraz teksty zaproszenia do kontaktu.
- Domyślne wartości odpowiadają obecnym tekstom repozytorium. GET zwraca wartości wyjściowe z rewizją 0, jeżeli grupa nie była edytowana; nie inicjalizuje ani nie nadpisuje D1. Dopiero jawny zapis szkicu tworzy wpis `text:slug` w istniejącym cms_entries (kind=page, a dla grupy shared kind=contact). Nie zatwierdzono automatycznie treści marketingowych ani danych kontaktowych.
- Każda grupa ma określony zestaw pól, limity długości, wymagane wartości, normalizację tekstu, sprawdzenie telefonu z prefiksem i publicznego e-maila. Pola jednoliniowe nie przyjmują znaków nowej linii. Limit danych grupy 28 KiB oraz rzeczywistego body 32 KiB. Nie można edytować adresów podstron, HTML, logiki/formularzowych zasad walidacji, zgód, ustawień Access ani sekretów przez CMS.
- Edytor ma grupy sekcji, liczniki znaków, podgląd zwykłego tekstu, komunikaty po polsku i ostrzeżenie przed utratą niezapisanego szkicu. Publiczny numer lub adres kontaktowy nie zmieniają adresu administratora, istniejącego konta pocztowego, DNS ani przyszłej konfiguracji wysyłki maili.
- PATCH wymaga aktualnej rewizji. Równoczesne różne zmiany kończą się jednym zapisem i konfliktem 409; utrata odpowiedzi pozwala ponowić identyczny zapis bez drugiego zwiększenia rewizji. Konflikt/awaria zachowują teksty w edytorze. Zatwierdzenie wymaga zapisu i tworzy niezmienną wersję w jednym batchu z kontrolą rewizji; powtórzenie zatwierdzenia nie tworzy duplikatu. Późniejszy szkic nie zmienia wcześniejszej zatwierdzonej wersji.
- `/api/admin/content`, `/content/:slug` oraz `/approve` korzystają z dotychczasowego Access, dokładnego hosta/Origin, rate limitu CMS i no-store. Wygaśnięcie sesji usuwa teksty z widoku. R2 nie jest używane do tekstów. Brak nowej migracji: task wykorzystuje schemat z etapów 1/9.
- Build izolowanego panelu kopiuje trzy szkielety HTML (zgłoszenia, realizacje, teksty) i komplet ich zasobów. Nie dodaje odnośnika administratora do publicznego menu ani zapytań CMS podczas przeglądania publicznej witryny. Dane nadal będą trafiać do statycznego buildu w tasku 11.

Walidacja: 30 testów Node, nowe testy tekstów na rzeczywistym lokalnym D1 (domyślne dane bez zapisów, autoryzacja/CSRF, schema, ponowienia/konflikty, zatwierdzenia i niezmienność wersji, dane publicznego kontaktu, brak zmian klientów/R2), regresje CMS realizacji i admin API, Astro/TypeScript oraz produkcyjny dry run. Nowy scenariusz mobile sprawdza zachowanie danych po utracie odpowiedzi, ponowienie, zapis i zatwierdzenie, konieczność zapisu po edycji, brak wykonania HTML w podglądzie i brak poziomego przewijania. CI uruchamia `cf:texts:test` oraz rozszerzony zestaw przeglądarkowy. Produkcyjna weryfikacja nie zapisuje przykładowych treści w bazie i nie korzysta z poczty administratora.

## Task 11 — publikacja zatwierdzonego CMS

Panel ma zakładkę `Publikacja` pod `https://panel.rpv.pl/panel/publikacja/`. Zatwierdzenie szkicu przygotowuje wersję; dopiero publikacja wybiera niezmienny zestaw ostatnich zatwierdzonych wersji. Nowe szkice i zatwierdzenia nie zmieniają już przygotowanego zestawu.

- Snapshot przechowuje referencje niezmiennych cms_versions w publication_versions. Utworzenie zestawu jest jedną transakcją i ma UUID ponowienia oraz token właściciela zapisu. Równoczesne ponowienie nie dopisuje nowszych wersji do istniejącego zestawu. Jednocześnie może być jedna publikacja queued/building. Wycofanie realizacji następuje po zatwierdzeniu jej wersji archiwalnej i publikacji.
- Gdy żadna realizacja CMS nie była jeszcze zatwierdzona, zestaw zachowuje dotychczasowy szablon realizacji. Po pierwszym zatwierdzeniu realizacji lista i adresy są generowane z CMS; zatwierdzone archiwalne wersje są wyłączone z publicznych stron. Niezatwierdzone grupy tekstów zachowują dotychczasowe wartości. Kodowe push'e przebudowują ostatni opublikowany zestaw, bez automatycznego udostępniania świeżych zatwierdzeń.
- Publiczna witryna pozostaje statycznym Astro. Treści trafiają do HTML przy budowaniu; odwiedzający nie pobierają CMS/D1/R2. Mapped treści: home (hero, odbiorcy, banery/usługi/doświadczenie), O nas, kontakt/serwis (również nagłówki formularzy), wspólne CTA, stopka i publiczne kontakty. Aktualizacja numeru/e-maila obejmuje linki tel/mailto, noscript oraz komunikaty awaryjne formularzy. Tytuł strony głównej odpowiada hero. Ustawienia poczty i adres administratora pozostają odrębne.
- Realizacje CMS otrzymują stałe adresy, kategorię, parametry, opis/zakres/rezultaty/specyfikację i galerię z okładką oraz natywnym dialogiem podglądu. Treści są escapowane; placeholdery techniczne występują wyłącznie w dawnym szablonie. Obrazy mają rozmiary intrinsic, responsive srcset, lazy loading poza pierwszym obrazem i nazwy zależne od gotowych bajtów obrazu.
- GitHub Actions pobiera dane przez krótkotrwały OIDC: issuer token.actions.githubusercontent.com, audience rpv-publication, RS256/exp/iat, dokładny repository, repository_id=1413260902, owner_id=45334318, ref main, workflow_ref pages.yml@main oraz dozwolone eventy push/workflow_dispatch. Ref fork/PR/inny workflow nie przechodzi. Tokeny są maskowane, nie trafiają do plików/artefaktu; przy długim pobieraniu są odnawiane. Ręczne publikacje claimują lease na 1 h, przypisany do run_id/run_attempt. Callback dopuszcza ponowienie joba tego samego run_id; inny build nie może oznaczyć publikacji jako zakończonej.
- OIDC otwiera tylko API publikacji i zdjęcia aktywnych realizacji przypisanych do tego zestawu. Nie otwiera admin API, zgłoszeń ani prywatnych załączników. Podglądy admina nadal korzystają z dotychczasowego Access/Origin. R2 pozostaje prywatne; GitHub pobiera zdjęcia przez Workera z istniejącymi licznikami Class B.
- Node/Sharp sprawdza SHA-256, MIME/limity i generuje WebP 480/960/1600/do 2000 px bez powiększania, po obróceniu orientacji i usunięciu metadata. Oryginały nie są kopiowane na stronę. Build ogranicza manifest do 8 MiB, media do 512 zdjęć i 200 MiB oryginałów, wynikowe zdjęcia do 200 MiB oraz cały dist do 256 MiB. Tymczasowe dane `.publication/` i `public/cms/` są ignorowane w Git, czyszczone przed przygotowaniem zestawu i nie zawierają sekretów.
- Workflow serializuje wdrożenia, nie anuluje wcześniejszego deploymentu przez kolejny push. Deploy następuje dopiero po testach, buildzie i sprawdzeniu routów/obrazów. Potwierdzenie wysyłane po deploy; błąd budowania oznacza snapshot jako failed i pozostawia poprzedni published. Callback jest ponawiany przy błędzie przejściowym. Gdy sam callback pozostaje niedostępny po udanym deploy, należy ponowić failed deployment job tego samego workflow, aby zsynchronizować status.
- Panel pokazuje queued/building/published/failed i link do runu. Bez sekretu dispatch podaje identyfikator i link do ręcznego workflow. Z sekretem uruchamia workflow_dispatch na main z publication_id; limit 6 prób/h i blokada duplikatu przez 5 min. Awaria dispatch zachowuje snapshot i pozwala uruchomić go ręcznie.
- Migracje 0005/0006: lease, token tworzenia, niezmienność snapshot_json, indeks przypisania zdjęć oraz timestamp dispatch. Obie zastosowane w staging i production. Build prywatnego panelu wymusza zewnętrzne skrypty, aby mały skrypt publikacji nie został automatycznie inline'owany wbrew CSP; publiczny build zachowuje własne optymalizacje.

### Uruchamianie publikacji

1. Zapisz i zatwierdź wybrane teksty/realizacje.
2. Otwórz Publikacja i kliknij „Publikuj zatwierdzone treści”.
3. W wariancie ręcznym otwórz podany workflow GitHub Pages, wybierz Run workflow/main i wpisz publication_id z panelu. Puste publication_id przebudowuje bieżącą witrynę, bez nowej publikacji CMS.
4. Odśwież status w panelu po zakończeniu runu. Publikacja jest na dotychczasowym GitHub Pages; przełączenie rpv.pl pozostaje osobnym wdrożeniem domeny.

### Opcjonalny bezpośredni przycisk

Utwórz fine-grained token GitHub tylko dla devMatthes/RPV-website2.0, z uprawnieniem repozytorium Actions: write (Metadata: read jest standardowe). Dodaj go w Cloudflare do rpv-api-production jako sekret `GITHUB_DISPATCH_TOKEN`. Nie dodawaj do zmiennych PUBLIC_*, GitHub Variables, pliku, repozytorium ani rozmowy. Kontroluj wygaśnięcie tokena i odnawiaj go w tym samym sekrecie. Nie używaj ogólnego tokena całego konta. Bez tego sekretu ręczna publikacja nadal działa przez OIDC i nie potrzebuje stałego sekretu do pobrania CMS.

Walidacja lokalna: D1/R2 potwierdza zatwierdzony snapshot zamiast szkicu, niezmienność po późniejszym zatwierdzeniu, ponowienia/konflikty, ograniczony OIDC, pozytywny odczyt wybranego CMS image i odmowę prywatnego pliku, lease i callbacki oraz zachowanie poprzedniego published po failed. Pełny test static build obejmuje bezpieczne pobranie, checksum, metadata-free WebP, teksty/publiczny kontakt, nowe routy i media oraz brak żądań CMS od odwiedzających. Test mobile panelu obejmuje ręczny workflow i statusy. Regresje admina/migracji, 30 testów Node i Astro/TypeScript poprawne; CI uruchamia oba nowe testy publikacji i rozszerzony zestaw przeglądarkowy.

Dokumentacja tożsamości: https://docs.github.com/en/actions/reference/security/oidc. Dispatch: https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event.


## Task 12 — retencja i odtwarzanie

Wdrożono migrację 0007 oraz harmonogram `*/15 * * * *` w staging/production. Sprawy i załączniki stają się niedostępne dokładnie po 24 h od zamknięcia; fizyczne sprzątanie jest wykonywane co 15 minut, w ograniczonych partiach i z ponawianiem błędów. Dotyczy serwisu i kontaktu, bez usuwania realizacji CMS. D1 Time Travel zapewnia automatyczną 7-dniową historię bazy na obecnym planie Free. Nie powstają dodatkowe kopie plików klientów ani dumpy bazy w publicznym GitHub.

Przed fizycznym usunięciem powstaje prywatny rejestr R2 zawierający wyłącznie UUID spraw i terminy, bez nazwisk, adresów, wiadomości czy zdjęć. Wygasa po 8 dniach, punkt kontrolny odtwarzania po 1 dniu. Reguły lifecycle są ograniczone do `retention/` i `recovery/`; nie dotyczą `cms/` ani `private/`. Sprzątanie aplikacji zwalnia liczniki miejsca dopiero po potwierdzeniu R2.delete; niepewne błędy pozostawiają kolejkę. Nowe uploady mają 1 MiB rezerwy miejsca na rejestr retencji, w obrębie dotychczasowego globalnego limitu.

Odtwarzanie odbywa się w jawnym trybie `RECOVERY_MODE=true`. Publiczne formularze, odczyt danych i publikowanie CMS są wtedy zablokowane. Endpoint `/api/admin/maintenance/recovery` wymaga administratora/Access, właściwego hosta i Origin. Punkt kontrolny zachowuje liczniki kosztów i bieżące statusy/terminy, odtworzona baza jest oczyszczana według niezależnego rejestru R2, a miejsce jest przeliczane z całego rzeczywistego R2. Tryb nie wyłącza się automatycznie; operator sprawdza wynik i brakujące pliki. Baza nie odtwarza fizycznie usuniętego R2 — szczegóły i ograniczenia w [retention.md](retention.md).

QA: nowy `cf:retention:test` używa rzeczywistych lokalnych D1/R2, eksportuje SQL przez Wrangler i importuje go do drugiej, odizolowanej bazy. Sprawdza granicę 24 h, reopen, brak przedłużania retencji, kaskady, zapis rejestru przed purge, awarie put/delete, limity, partię 50 z 51 plików, blokadę równoległych prac, wygasanie danych technicznych, CSRF/autoryzację, kwarantannę oraz odtworzenie aktywnej wersji bez wskrzeszenia usuniętej sprawy. Potwierdza zachowanie statusu otwartej ponownie sprawy, nienaruszony termin innej zamkniętej sprawy, niewycofanie liczników kosztów i dokładne miejsce R2 po recovery. Wygasanie rejestru działa także dla obiektów nowszych od przywróconego D1. Regresje migracji i prywatnych plików oraz TypeScript przechodzą. Pełne CI zawiera nowy test i dotychczasowe testy API/CMS/publikacji/przeglądarkowe. Produkcja nie była cofana ani wypełniana syntetycznymi zgłoszeniami; dostępność Time Travel została sprawdzona przez pobranie bookmarków obu baz.

## Produkcyjny build Cloudflare Pages (`rpv.pl`)

Publiczna witryna wspiera dwa niezależne tryby budowania, dzięki czemu podgląd na GitHub Pages może działać równolegle aż do przełączenia domeny `rpv.pl`:

- **Podgląd GitHub Pages (`GITHUB_PAGES=true`)**: `site: 'https://devmatthes.github.io'`, `base: '/RPV-website2.0'`, zachowuje `<meta name="robots" content="noindex, nofollow" />` na wszystkich stronach.
- **Produkcja Cloudflare Pages (`PRODUCTION_SITE=true`)**: `site: 'https://rpv.pl'`, `base: '/'`. Tryb produkcyjny wyklucza się z `GITHUB_PAGES=true` oraz `PANEL_BUILD=true`.

Polecenia lokalne:

```sh
npm run build:prod
npm run prod:check
```

### Co robi tryb `PRODUCTION_SITE=true`

- **SEO i kanoniczne URL**: na stronach publicznych pomija `<meta name="robots" content="noindex, nofollow" />` i emituje `<link rel="canonical" href="https://rpv.pl/..." />`. Strona błędu `404.html` oraz szablony panelu (`AdminLayout.astro`, `LiveAdminLayout.astro`) zachowują `noindex`.
- **Wykluczenie tras niepublicznych**: po zakończeniu `astro build` integracja w `astro.config.mjs` usuwa z `dist/` katalog `panel/` (wersje demonstracyjne `/panel/serwis/`, `/panel/kontakt/`, `/panel/live/`) oraz statyczne makiety podglądu `/kontakt/potwierdzenie/`, `/kontakt/blad/` i `/serwis/potwierdzenie/`, a także odłączone paczki JS panelu w `dist/_astro/`. Nie wpływa to na izolowany build panelu (`npm run cf:panel:build` / `PANEL_BUILD=true`) ani na lokalny serwer testów Playwright.
- **Pliki produkcyjne Cloudflare Pages**: generuje `dist/sitemap.xml` dla wszystkich publicznych stron indeksowanych (z wykluczeniem `404.html`), `dist/robots.txt` (`User-agent: *`, `Allow: /`, `Sitemap: https://rpv.pl/sitemap.xml`) oraz `dist/_headers` z nagłówkami bezpieczeństwa (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, `Strict-Transport-Security`) i niezmiennym cache (`Cache-Control: public, max-age=31536000, immutable`) dla `/_astro/*` i `/cms/*`.
- **Weryfikacja w CI**: `scripts/production-check.mjs` (wywoływane także automatycznie przez `scripts/publication-check.mjs` przy `PRODUCTION_SITE=true`) potwierdza brak `dist/panel/` i makiet podglądu, brak `noindex` na stronach publicznych, obecność `noindex` na `404.html`, kanoniczne URL `https://rpv.pl`, obecność stron prawnych (`/polityka-prywatnosci/`, `/polityka-cookies/`, `/regulamin/`), kompletność `sitemap.xml`, `robots.txt` i `_headers`, brak pozostałości `/RPV-website2.0/` lub `/api/admin/` oraz limit rozmiaru 256 MiB.

### Zmienne i sekrety GitHub Actions dla `.github/workflows/pages.yml`

Workflow `.github/workflows/pages.yml` zachowuje spójny przepływ publikacji CMS przez OIDC (`publication-fetch.mjs` → build Astro → deploy → `publication-notify.mjs`) zarówno dla podglądu GitHub Pages, jak i dla produkcji Cloudflare Pages. Obie ścieżki są sterowane niezależnymi zmiennymi repozytorium:

| Typ | Nazwa | Opis |
| --- | --- | --- |
| Variable | `PAGES_ENABLED` | Ustaw `true`, aby utrzymać publikację podglądu na GitHub Pages (ustaw `false` po przełączeniu produkcji na `rpv.pl`, jeśli podgląd nie jest już potrzebny). |
| Variable | `CLOUDFLARE_PAGES_ENABLED` | Ustaw `true`, aby włączyć build `PRODUCTION_SITE=true` i wdrożenie `wrangler pages deploy dist` do Cloudflare Pages. |
| Variable | `CLOUDFLARE_PAGES_PROJECT` | Nazwa projektu Cloudflare Pages docelowej witryny (np. `rpv-website`). |
| Variable lub Secret | `CLOUDFLARE_ACCOUNT_ID` | Identyfikator konta Cloudflare używany przez Wrangler podczas wdrożenia Pages (workflow czyta sekret, a przy jego braku zmienną repozytorium). |
| Secret | `CLOUDFLARE_API_TOKEN` | Token API Cloudflare o minimalnych uprawnieniach **Account → Cloudflare Pages → Edit** przeznaczony wyłącznie do wdrożeń statycznej witryny z GitHub Actions. |
| Variable | `SERVICE_API_URL` | Publiczny adres API formularzy (np. `https://panel.rpv.pl`) używany przez build witryny i pobieranie snapshotu CMS przez OIDC. |
| Variable | `TURNSTILE_SITEKEY` | Publiczny klucz sitekey widgetu Cloudflare Turnstile dla formularzy kontaktowego i serwisowego. |

Token `CLOUDFLARE_API_TOKEN` przechowuj wyłącznie w GitHub Actions Secrets — nigdy w kodzie, zmiennych `PUBLIC_*`, zmiennych repozytorium ani logach. Przed włączeniem `CLOUDFLARE_PAGES_ENABLED=true` utwórz projekt Cloudflare Pages (Direct Upload) i podepnij domeny `rpv.pl` oraz `www.rpv.pl` zgodnie z planem przełączenia DNS.

## Powiadomienia e-mail administratora (Resend)

Worker `rpv-api-production` może wysyłać powiadomienia e-mail do administratora po utworzeniu nowego zgłoszenia serwisowego (`POST /api/service`) lub nowej wiadomości kontaktowej (`POST /api/contact`).

### Minimalny zakres danych (RODO)

Wiadomość e-mail ma charakter wyłącznie powiadamiający i nie zawiera żadnych danych osobowych klienta (imienia, nazwiska, adresu e-mail, telefonu, adresu instalacji ani treści zgłoszenia). Treść zawiera wyłącznie:

- typ formularza (`Serwis` lub `Kontakt`),
- numer zgłoszenia (`SRV-...` lub `KON-...`),
- datę i godzinę przyjęcia w strefie `Europe/Warsaw`,
- bezpośredni link do zgłoszenia w panelu administratora (`https://panel.rpv.pl/panel/?module=serwis&id=<uuid>` lub `?module=kontakt&id=<uuid>`).

Wysyłka wykonywana jest asynchronicznie przez `ctx.waitUntil(...)` z limitem czasu 8 s oraz nagłówkiem `Idempotency-Key: admin-alert-<numer>`. Ponowienia idempotentne (`created: false`), odrzucenia Turnstile, błędy walidacji i limity nie generują powiadomienia. Awaria API Resend lub brak konfiguracji nigdy nie blokuje odpowiedzi `201` dla użytkownika; w logach zapisywany jest wyłącznie minimalny zdarzeniowy wpis JSON bez sekretów, adresów odbiorców i danych klienta.

### Konfiguracja zmiennych i sekretów Workera

| Typ | Nazwa | Opis |
| --- | --- | --- |
| Secret | `RESEND_API_KEY` | Klucz API Resend z uprawnieniem wyłącznie do wysyłki (`Sending access`) dla subdomeny `notify.rpv.pl`. Przechowywany wyłącznie jako sekret Workera (`wrangler secret put RESEND_API_KEY --config cloudflare/wrangler.jsonc --env production`). |
| Secret | `ALERT_EMAIL_TO` | Docelowy adres (lub lista adresów rozdzielonych przecinkiem, np. `alerts@example.com`) odbiorcy powiadomień. Przechowywany wyłącznie jako sekret Workera — nigdy w repozytorium, `wrangler.jsonc`, testach ani dokumentacji. |
| Var | `ALERT_EMAIL_FROM` | Adres nadawcy w subdomenie wysyłkowej. W `cloudflare/wrangler.jsonc` dla `production` ustawiono `RPV Panel <powiadomienia@notify.rpv.pl>`, a dla `local` i `staging` pustą wartość `""` (bezpieczne wyłączenie wysyłki). |

Jeżeli brakuje dowolnego z pól (`RESEND_API_KEY`, `ALERT_EMAIL_TO` lub `ALERT_EMAIL_FROM`), wysyłka powiadomień jest czystym no-op i nie wykonuje żadnych żądań wychodzących.

### Konfiguracja DNS dla subdomeny `notify.rpv.pl`

Domena wysyłkowa w Resend powinna zostać dodana jako osobna subdomena `notify.rpv.pl`, a nie domena główna `rpv.pl`:

- **Rekord MX domeny głównej `rpv.pl` (`mx01.agnat.pl`) oraz dotychczasowe rekordy SPF/DKIM/DMARC dla `rpv.pl` muszą pozostać całkowicie nienaruszone**, aby nie zakłócić bieżącej poczty firmowej.
- W strefie DNS Cloudflare dodaj wyłącznie rekordy wskazane przez Resend dla subdomeny `notify.rpv.pl` (DKIM TXT `resend._domainkey.notify.rpv.pl` oraz rekordy SPF/MX dla `send.notify.rpv.pl` z ustawieniem DNS only, bez proxy).
- Po zweryfikowaniu subdomeny w Resend skonfiguruj sekrety `RESEND_API_KEY` oraz `ALERT_EMAIL_TO` na Workerze `rpv-api-production` (pamiętając o zachowaniu istniejących sekretów przy wdrożeniu).


