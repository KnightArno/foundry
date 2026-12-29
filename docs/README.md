# Witcher Expanded 0.11.0

## Instalacja i aktualizacja

W Setup → Add-on Modules zaktualizuj Witcher Expanded. Przy pierwszej instalacji wklej manifest w Install Module.

https://raw.githubusercontent.com/KnightArno/foundry/main/module.json

W świecie włącz moduł i przeładuj stronę. Przed aktualizacją zachowaj własne zmiany w kompendiach świata. Istniejące postacie pozostają bez zmian.

## Kreator postaci

1. Otwórz Kompendia → Witcher • Makra • Kreator postaci. Przeciągnij makro Kreator postaci na pasek i kliknij je. Gracz potrzebuje uprawnień do makr skryptowych i tworzenia postaci.
2. Podaj imię, wybierz profesję, rasę i ojczyznę. Rozwiń opis zdolności definiującej. Wybierz opcje profesji. Podstawka i A Tome of Chaos oferują dwa różne drzewka kapłana. Druid ma własną profesję. Przy wyborze wiedźmina ustal z MG szkołę i przebieg szkolenia lub wylosuj szkolenie i Próbę Traw.
3. Wybierz pulę cech albo rzut dziewięcioma kośćmi. Rozdziel wartości przed premiami. Wskaż, czy stosujesz średnią gotówkę czy rzut. Dla druida przyjęto stawkę kapłana.
4. Dopasuj wstępny podział 44 punktów i rozdziel punkty dodatkowe. Trudne umiejętności kosztują podwójnie. Język ojczysty otrzymuje bezpłatnie poziom 8. Premie rasowe działają poprzez efekty i modyfikatory.
5. Zaznacz sprzęt, ewentualne towary, składniki, magię lub receptury. Niewykorzystany limit zakupów nie przechodzi na gotówkę.
6. Sprawdź podsumowanie i potwierdź utworzenie nowej karty. Wyposażenie załóż na karcie. Szczegóły linii życia, relacje z przyjaciółmi i wrogami oraz warunkowe efekty szkół rozlicz z MG. Opcjonalne wpisy historii trafiają do notatek. Premia Gryfa zwiększa Vigor.

Podstawa zasad obejmuje podręcznik główny s. 21–25, 37–49, 71 i 238–239, Lords and Lands s. 9–11, A Book of Tales s. 167–170 i A Tome of Chaos s. 49–50 oraz 67–68. To kreator startowych kart, bez pełnego generatora wszystkich tabel życia i wariantów kampanijnych.

## Podręczniki i bestiariusz

W Kompendiach znajdziesz pięć dzienników z prefiksem „Witcher •”. Numery wpisów odpowiadają numerom stron w pliku PDF, łącznie z okładką. Każda strona ma podgląd układu i odsyłacze do sąsiednich stron. Pod obrazem widnieje tekst, jeśli był dostępny. W razie problemów z odczytem tabel w tekście korzystaj z obrazu. Do czytania wystarczy sam Witcher Expanded.

W karcie broni rozwiń Description. W bestiariuszu pola wiedzy i progi zależą od konkretnego wpisu. Przykładowo Arachas ma Commoner Superstition 15 i Witcher Knowledge 16. System nazywa test Witcher Training z podstawki Monster Lore. Aby zobaczyć nowe dane, otwórz kartę z kompendium. Wcześniejsze kopie w świecie i w ekwipunku pozostają bez zmian.

## Karty i makra

Opisy EN, dzienniki i odnośniki do stron są w tej samej paczce. Używaj kart w kompendiach, a po skopiowaniu do świata także na postaciach. Makra działają na zaznaczonym tokenie lub przypisanej postaci. W kompendium kreatora znajduje się osobne makro MG do odblokowania kompendiów. Makro rasy pozwala ustawić status społeczny w regionie. Makra wytwarzania korzystają z okna systemu. Dla specjalnych schematów rozliczenie materiałów wykonuje MG dopiero po udanym teście.

## Testy

Po npm ci uruchom node build.mjs. Użyj wypisanej ścieżki jako argumentu dla node verify-release.mjs oraz node verify-magic.mjs. Test node tests/creator.cjs z tą samą ścieżką wymaga Playwright i Chromium. Test wykorzystuje dane z gotowej paczki i symuluje API Foundry.


Do ponownego wygenerowania stron i pól wiedzy z własnych PDF-ów użyj Pythona z PyMuPDF 1.26.6. Skrypty `tools/render-books.py` i `tools/extract-lore.py` uruchamiaj z katalogu projektu. Każdemu przekaż pięć ścieżek w kolejności Lords and Lands, A Witcher’s Journal, A Book of Tales, A Tome of Chaos, The Witcher TRPG v1.3. Zwykła budowa korzysta z gotowych danych.
