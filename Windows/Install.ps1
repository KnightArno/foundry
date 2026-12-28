param([string]$UserData="$env:LOCALAPPDATA/FoundryVTT",[switch]$DryRun)
$ErrorActionPreference='Stop'
if (!(Test-Path -LiteralPath "$UserData/Data/modules")) { $UserData=Read-Host 'Folder Foundry User Data zawierajacy Data' }
$root=(Get-Item -LiteralPath $UserData).FullName
$modules="$root/Data/modules"
if (!(Test-Path -LiteralPath "$root/Data/systems/TheWitcherTRPG/system.json")) { throw 'Brak systemu TheWitcherTRPG' }
if (!(Test-Path -LiteralPath $modules)) { throw 'Brak Data/modules' }
if (Get-Process | Where-Object ProcessName -Match 'foundry') { throw 'Zamknij Foundry' }
if ($env:OS -eq 'Windows_NT') {
 foreach ($p in Get-CimInstance Win32_Process -Filter "Name='node.exe'") {
  if (!$p.CommandLine -or $p.CommandLine -match 'foundry|resources[\\/]app[\\/]main') { throw 'Zamknij serwer Foundry' }
 }
}
$ids='witcher-expanded','witcher-library'
$run="$root/WitcherExpanded-backups/local-$([guid]::NewGuid())"
foreach ($id in $ids) {
 $source="$PSScriptRoot/$id"
 $target="$modules/$id"
 if ((Get-Content -LiteralPath "$source/module.json" -Raw -Encoding UTF8|ConvertFrom-Json).id -ne $id) { throw $id }
 if (Test-Path -LiteralPath $target) {
  if ((Get-Content -LiteralPath "$target/module.json" -Raw -Encoding UTF8|ConvertFrom-Json).id -ne $id) { throw "Nieznany folder $target" }
  Write-Host "Poprzednia wersja trafi do $run/$id"
 }
 Write-Host "Instalacja $target"
}
if ($DryRun) { return }
if ((Read-Host 'Tylko do uzytku lokalnego. Serwer zamkniety? Wpisz TAK aby zainstalowac oba moduly') -cne 'TAK') { throw 'Anulowano' }
[void][IO.Directory]::CreateDirectory($run)
$placed=@()
$moved=@()
try {
 foreach ($id in $ids) {
  $source="$PSScriptRoot/$id"
  $stage="$run/new-$id"
  Copy-Item -LiteralPath $source -Destination $stage -Force -Recurse
  foreach ($file in Get-ChildItem -LiteralPath $source -File -Recurse -Force) {
   $relative=$file.FullName.Substring($source.Length)
   if ((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath "$stage$relative").Hash) { throw "Blad kopii $relative" }
  }
  $target="$modules/$id"
  if (Test-Path -LiteralPath $target) {
   [IO.Directory]::Move($target,"$run/$id")
   $moved+=$id
  }
  [IO.Directory]::Move($stage,$target)
  $placed+=$id
 }
} catch {
 foreach ($id in $placed) { [IO.Directory]::Move("$modules/$id","$run/new-$id") }
 foreach ($id in $moved) { [IO.Directory]::Move("$run/$id","$modules/$id") }
 throw
}
Write-Host 'OK. Aktywuj oba moduly w Manage Modules.'
