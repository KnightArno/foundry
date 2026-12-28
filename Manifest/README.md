# Prywatne manifesty na Windows

Uruchom Start.bat na tym samym komputerze co serwer Foundry. Potrzebny jest Git for Windows z Git Credential Manager oraz możliwość uruchamiania lokalnych skryptów PowerShell. Jeśli Git poprosi, zaloguj się w przeglądarce na konto z dostępem do KnightArno/foundry. Nie wklejaj poświadczeń do Foundry. Zaczekaj na GOTOWE.

W Add-on Modules → Install Module wklej manifest modułu, a potem biblioteki, jeśli nie została już zainstalowana jako zalecana zależność.

    http://127.0.0.1:38764/witcher-expanded/module.json
    http://127.0.0.1:38764/witcher-library/module.json

Po instalacji zamknij okno skryptu. W świecie włącz oba moduły. Przy kolejnych aktualizacjach uruchom Start.bat i kliknij Update w Foundry. Przy przejściu ze starych adresów GitHuba użyj Install Module z nowymi adresami. Jeśli instalacja przez lokalny HTTP jest zablokowana lub Foundry odrzuca zainstalowany identyfikator, zachowaj zabezpieczenia i użyj Windows/Install.bat z aktualnego ZIP repozytorium po zamknięciu Foundry.

Offline.bat korzysta z ostatniego pobrania. Pliki zostają w %LOCALAPPDATA%\WitcherExpanded\manifest-v1. Przygotuj co najmniej 1 GB miejsca. Skrypt nie uruchamia się automatycznie. Podczas pracy pliki może pobrać każdy proces lokalny, więc używaj tylko na zaufanym komputerze. Nie przekierowuj portu na zewnątrz. Zdalny serwer Foundry nie widzi adresów lokalnych Twojego komputera.
