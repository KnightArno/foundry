Do instalacji przez manifest na lokalnym Windows użyj [instrukcji i programu Start.bat](../Manifest/README.md). Poniżej opisano instalację alternatywną.

# Witcher Expanded 0.8.0 + Biblioteka 1.0

Pobierz Code → Download ZIP po zalogowaniu do GitHuba. Rozpakuj całość poza Foundry Data. Zamknij Foundry. Uruchom Windows/Install.bat i potwierdź wpisując TAK. Instalator odkłada poprzednie foldery obu modułów w WitcherExpanded-backups/local-* obok Data. Własne pliki z tych folderów pozostaną w kopii. Polityka Windows musi zezwalać na uruchamianie lokalnych skryptów PowerShell. Alternatywnie po zabezpieczeniu poprzednich folderów skopiuj oba katalogi witcher-* z Windows do Data/modules przy wyłączonym Foundry.

Aktywuj Witcher Expanded i Witcher • Biblioteka prywatna w Manage Modules testowego świata. Wybierz własną postać, kompendium i wpis w panelu Witcher Expanded. Kliknij Dodaj do wybranej postaci. Można też przeciągać wpisy na kartę. Indeks podręczników znajdziesz w pięciu kompendiach Biblioteka. Numer odpowiada stronie PDF. Szukaj angielskich fraz. 909 obrazów stron, tekst na 902 stronach. Ekstrakcja może rozdzielać słowa i kolumny. W razie wątpliwości sprawdź obraz.

## Aktualizacja z poziomu serwera

W Setup → Add-on Modules użyj aktualizacji Witcher Expanded. Jeżeli serwer korzysta ze starego adresu, w Install Module wklej manifest https://raw.githubusercontent.com/KnightArno/foundry/main/module.json i sprawdź wersję 0.8.0. Serwer musi mieć dostęp do manifestu i archiwum. Zwykły link do prywatnego GitHuba nie zapewnia tego dostępu. W świecie włącz moduł i otwórz panel ⚔ Witcher Expanded. Nie trzeba instalować Biblioteki ponownie.

## Wersja 0.8.0 • opisy i uprawnienia

1. W Setup → Add-on Modules zaktualizuj Witcher Expanded. W świecie zaloguj się jako MG. Sam dostęp do Setup nie wystarcza do zarządzania kompendiami świata.
2. Otwórz ⚔ Witcher Expanded → MG • Kompendia i opisy EN. Kliknij **Odblokuj kompendia modułu**. Potwierdź zmianę. Nie zmienia to uprawnień graczy, systemu ani Biblioteki. Nie edytuj jednocześnie paczek z kilku klientów.
3. Jeżeli używasz Biblioteki prywatnej 1.0.1, włącz ją i kliknij **Wczytaj opisy z Biblioteki**. Alternatywnie użyj **Wczytaj prywatny plik EN** i wybierz Witcher-EN.json. Wybierz jedno źródło. Przed potwierdzeniem wykonaj kopię serwera. Narzędzie zleca przeglądarce pobranie kopii zmienianych pól w JSON. Nie jest to pełna kopia świata ani automatyczny mechanizm wycofania zmian.
4. Odczekaj do końca zapisu. Przy przerwaniu importu uruchom go ponownie. Import obejmuje 1186 wpisów typu Item i 78 aktorów. Identyczne pola pozostają bez zmian. Karty już skopiowane do świata lub na postać nie są podmieniane. Edycje kompendiów modułu mogą zniknąć przy następnej aktualizacji. Własne materiały trzymaj w kompendiach świata.

Opis pochodzi z angielskiej warstwy tekstowej PDF. Dla przedmiotów opisanych wyłącznie w tabelach wyświetlane są wartości z tabel lub właściwości, dla schematów także opis produktu. Część wpisów bestiariusza zawiera wybrane fragmenty opisów i zdolności. Możliwe są błędy odczytu ligatur, kolumn i podziału stron. Zachowaj bibliotekę do porównań. Oryginalnych opisów nie wysyłaj na publiczny serwer. Po imporcie gracze mający wgląd w kompendium zobaczą treść kart.

## Makra i regiony

Siedem kompendiów makr zawiera 1648 wpisów. Przeciągnij makro na pasek i zaznacz jeden token z właściwą kartą. Przy braku tokenu makro korzysta z postaci przypisanej do użytkownika. Wymagane są odpowiednie uprawnienia do wykonywania makr skryptowych. Wpisy z makrami MG dotyczą bestiariusza.

- **Rasy** — wybierz postać z przypisaną rasą i kliknij Ustaw region postaci. Status można też ustawić makrem rasy. Aktualizacja pola socialStanding wpływa na testy społeczne systemu. Potwierdź zmianę przy podróży. Dla maga lub kapłana dostępne są wyjątki profesji.
- **Profesje** — ustaw poziom na karcie. Makra wykonują test profesji, pokazują zasady lub pozwalają zastosować wybrane premie. Po zmianie poziomu uruchom makro ponownie. Przy Armored Buffer sprawdź wynik testu na czacie przed potwierdzeniem ablacji. Nie usuwaj rany, jeśli nie udało się obronić.
- **Magia, broń, wytwarzanie** — makra korzystają z funkcji systemu. Przedmiot musi być na karcie. Brakujący przedmiot otwiera wpis kompendium. Nie wszystkie zdolności mają samodzielny test lub automatycznie przypisują skutek. Rzuty pomocnicze nie obsługują całej sekwencji walki.
- **Oleje i mutageny** — po potwierdzeniu olej zużywa dawkę i dodaje czasowy efekt do broni. Po 30 minutach czasu gry sprawdź wygaśnięcie. Dla mutagenu sprawdź wymagania i wykonaj test przed dodaniem premii. Zużycie mutagenu, skutki uboczne i limity kontroluje MG. Powtórne uruchomienie umożliwia usunięcie premii.

## Bestiariusz i dodatkowe rzuty w 0.7.0

Jako MG otwórz Kompendia → Witcher Expanded • Bestiariusz. Przeciągnij aktora do katalogu aktorów świata. W panelu wybierz jego kartę i rozwiń Zdolności i dodatkowe rzuty. W kompendium jest 78 aktorów, 130 ataków i 242 wpisy zdolności, w tym 42 z pomocniczymi rzutami. To zestaw z podręcznika podstawowego, A Witcher’s Journal, A Book of Tales i A Tome of Chaos. Warianty Warg i Nekker Chieftain używają tabel ataków wspólnych ze swoimi grupami. W przypadku The Maiden Surrounded by Butterflies osobno rozlicz 8 pasm po 15 HP i 12 SP. Karta przedstawia 1 HP pozostające po ich zniszczeniu. Przy Living Armor ustaw ochronę według wybranej zbroi.

Przy magii wybierz znaną zdolność. Jeśli jej opis podaje kości, w sekcji dodatkowych rzutów znajdziesz przyciski. Nie powtarzaj rzutu wykonanego przez system. Przycisk dla Cenlly Graig pozwala podać przewagę i rzuca osobno za trafienia do limitu 10. Pomocnicze rzuty nie modyfikują celu i nie rozliczają kosztu użycia. MG ocenia warunki i skutki. Nazwa zdolności bez rzutu służy za przypomnienie. Pełne strony źródłowe wymagają Biblioteki.

## Karty i automatyzacja

25 kompendiów Item zawiera 1186 kart, w tym 77 broni i naturalnych ataków, 44 pancerze i tarcze, 17 reliktów, 192 składniki, 66 preparatów, 30 mutagenów, 8 ras i 10 profesji. Nazwy wyszukuj po angielsku w obrębie wybranej kategorii. Stałe premie rasowe są efektami na karcie rasy. Przed dodaniem sprawdź, czy dana premia nie była już wpisana ręcznie. Zmiana wersji modułu nie aktualizuje kopii na kartach postaci.

Wybierz postać i otwórz Receptury → Swallow albo Schematy → Steel. Panel pokazuje ilość posiadaną, wymaganą i braki. Dodaj wpis do postaci i kliknij Otwórz test wytwarzania. W oknie systemu wybierz rzeczywiste wytwarzanie tylko gdy chcesz zużyć składniki. Bez tej opcji to sam test. Przycisk wykorzystuje metody karty TheWitcherTRPG 13.0.1. Na innej wersji użyj zakładki wytwarzania na karcie.

173 schematy i 66 receptur mają powiązane produkty. 17 schematów wymaga gotowych przedmiotów innych niż składniki, a medalion wymaga dodatkowych warunków. Po udanym teście dla tych 17 schematów MG może użyć przycisku rozliczenia. Sprawdź listę przed potwierdzeniem. Zużyte karty pozostają z ilością 0. Medalion rozlicz oddzielnie. Cerebral Elixir wymaga testu alchemii DC 22 z konkretnych materiałów. Centerpiece jest indywidualną pracą artystyczną. Dodawanie miejsc na ulepszenia to usługa. Ceny i masa niepodane w tabelach mogą wyświetlać się jako zero. Efekty warunkowe, toksyczność, część premii, rozliczanie czasu i szczególne właściwości nadal wymagają kontroli MG. Konwersja nie obejmuje pełnego bestiariusza ani wszystkich reguł przygód.

Tylko do użytku prywatnego. Nie upubliczniaj repozytorium ani serwera z tymi plikami. Obrazy w Data/modules mogą być dostępne przez bezpośredni adres niezależnie od uprawnień kompendium. Prywatny GitHub wymaga logowania, więc do aktualizacji użyj ponownie ZIP i instalatora.

## Magia w wersji 0.5.0

Sześć kompendiów dodaje 123 zaklęcia, 61 inwokacji, 12 znaków, 34 rytuały, 12 klątw i 14 darów magicznych. Źródła to Core v1.3, A Tome of Chaos i A Book of Tales. Wybierz na panelu posiadaną postać, kategorię i wpis. Kliknij Dodaj do wybranej postaci. Wybierz zdolność z listy Magia na karcie i kliknij Użyj magii z karty. Wywołanie trafia do useItem systemu TheWitcherTRPG. Biblioteka jest opcjonalna i służy do sprawdzania pełnych opisów.

Karty zawierają skróty. Nie wszystkie reguły są automatyczne. MG rozlicza wymagania, koszty dodatkowe, podtrzymywanie, skutki zależne od warunków, przywołania, zdejmowanie klątw i działania wieloetapowe. Dla 5 rytuałów o stałym koszcie zero przycisk wywołuje test umiejętności tworzenia rytuałów bez obciążania STA. MG porównuje wynik z DC. Biblioteka pozostaje w oddzielnym module. Nie ma potrzeby ponownej instalacji biblioteki.
