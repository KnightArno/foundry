# Witcher Expanded 0.12.0

## Instalacja i aktualizacja

W Setup → Add-on Modules zaktualizuj Witcher Expanded. Przy pierwszej instalacji wklej manifest w Install Module.

https://raw.githubusercontent.com/KnightArno/foundry/main/module.json

W świecie włącz moduł i przeładuj stronę. Przed aktualizacją zachowaj własne zmiany w kompendiach świata. Istniejące postacie pozostają bez zmian.

## Kreator postaci

1. Otwórz Kompendia → Witcher • Makra • Kreator postaci. Przeciągnij makro Kreator postaci na pasek i kliknij je. Gracz potrzebuje uprawnień do makr skryptowych i tworzenia postaci.
2. Podaj imię, wybierz profesję, rasę i ojczyznę. Rozwiń opis zdolności definiującej. Wybierz opcje profesji. Podstawka i A Tome of Chaos oferują dwa różne drzewka kapłana. Druid ma własną profesję. Przy wyborze wiedźmina ustal z MG szkołę i przebieg szkolenia lub wylosuj szkolenie i Próbę Traw.
3. W kroku **Ścieżka życia** wybierz „Rzuć całą ścieżkę” albo za zgodą MG wybierz wyniki ręcznie. Rozwiń sekcję, aby zmienić pojedynczy wynik, przerzucić grupę lub dopisać imię i opis kontaktu. Zmiana wieku lub pochodzenia po wygenerowaniu historii wymaga potwierdzenia jej zastąpienia.
4. Wybierz pulę cech albo rzut dziewięcioma kośćmi. Rozdziel wartości przed premiami. Wskaż, czy stosujesz średnią gotówkę czy rzut. Dla druida przyjęto stawkę kapłana.
5. Dopasuj wstępny podział 44 punktów i rozdziel punkty dodatkowe. Trudne umiejętności kosztują podwójnie. Język ojczysty otrzymuje bezpłatnie poziom 8.
6. Zaznacz sprzęt, towary, składniki, magię lub receptury. Rozstrzygnij dodatkowe wybory wynikające z historii. Przy powtórzeniu unikalnej nagrody wróć do odpowiedniej dekady i przerzuć wynik. Niewykorzystany limit zakupów nie przechodzi na gotówkę.
7. Sprawdź podsumowanie i potwierdź utworzenie karty. Wyposażenie załóż na karcie.

### Zasady ścieżki życia

- Podstawka, s. 25–36. Jeden rzut za każde pełne 10 lat, w tym dzieciństwo. Przy wieku 35 lat będą trzy wydarzenia. Losowanie obejmuje rodzinę, rodzeństwo, ważną osobę, wygląd, wartości, szczęście i nieszczęścia, relacje oraz romanse.
- Wiedźmin, s. 238–245. Opcjonalna rodzina sprzed przyjęcia nie daje premii. Po szkoleniu i Próbie Traw określ najważniejsze wydarzenie i aktualne zajęcie. Od 30 lat wybieraj ryzyko w każdej pełnej dekadzie na Szlaku. Domyślna postawa jest ostrożna. Osobno rozstrzygane są niebezpieczeństwa i wyniki dekady.
- Mag, A Tome of Chaos, s. 18–31. Można wybrać także zasady podstawki. W ścieżce magów wybierz akademię. Dwie dekady nauki poprzedzają dalsze wydarzenia. Od 30 lat można zmieniać zajęcie i ryzyko osobno na każdą dekadę. Gweison Haul i Imperial Magic Academy korzystają z tej samej tabeli.
- Wszystkie postacie mogą mieć dodatkowych sojuszników, wrogów i własne relacje. Kontakty znajdziesz w notatkach. System ma 20 pól dekad, późniejsze wydarzenia zapisują się w tle postaci i notatkach. Historia nie tworzy osobnych aktorów BN.
- W kreatorze widać automatyczne modyfikatory. Efekty warunkowe, długi, przekleństwa, regionalne zmiany reputacji, szczegóły kontaktów i nagrody wymagające interpretacji rozlicz z MG na podstawie zapisanych wyników. Teksty tabel są po angielsku.

## Podręczniki i bestiariusz

W Kompendiach znajdziesz pięć dzienników z prefiksem „Witcher •”. Numery wpisów odpowiadają numerom stron w pliku PDF, łącznie z okładką. Każda strona ma podgląd układu i odsyłacze do sąsiednich stron. Pod obrazem widnieje tekst, jeśli był dostępny. W razie problemów z odczytem tabel w tekście korzystaj z obrazu. Do czytania wystarczy sam Witcher Expanded.

W karcie broni rozwiń Description. W bestiariuszu pola wiedzy i progi zależą od konkretnego wpisu. Przykładowo Arachas ma Commoner Superstition 15 i Witcher Knowledge 16. System nazywa test Witcher Training z podstawki Monster Lore. Aby zobaczyć nowe dane, otwórz kartę z kompendium. Wcześniejsze kopie w świecie i w ekwipunku pozostają bez zmian.

## Karty i makra

Opisy EN, dzienniki i odnośniki do stron są w tej samej paczce. Używaj kart w kompendiach, a po skopiowaniu do świata także na postaciach. Makra działają na zaznaczonym tokenie lub przypisanej postaci. W kompendium kreatora znajduje się osobne makro MG do odblokowania kompendiów. Makro rasy pozwala ustawić status społeczny w regionie. Makra wytwarzania korzystają z okna systemu. Dla specjalnych schematów rozliczenie materiałów wykonuje MG dopiero po udanym teście.

## Testy

Po npm ci uruchom node build.mjs. Użyj wypisanej ścieżki jako argumentu dla node verify-release.mjs oraz node verify-magic.mjs. Test `node tests/lifepath.mjs` sprawdza rzuty i odtwarzanie wyników z paczki. Test node tests/creator.cjs z tą samą ścieżką wymaga Playwright i Chromium. Test wykorzystuje dane z gotowej paczki i symuluje API Foundry.


Do ponownego wygenerowania stron i pól wiedzy z własnych PDF-ów użyj Pythona z PyMuPDF 1.26.6. Skrypty `tools/render-books.py` i `tools/extract-lore.py` uruchamiaj z katalogu projektu. Każdemu przekaż pięć ścieżek w kolejności Lords and Lands, A Witcher’s Journal, A Book of Tales, A Tome of Chaos, The Witcher TRPG v1.3. Zwykła budowa korzysta z gotowych danych.
