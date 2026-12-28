param([switch]$Offline)
$ErrorActionPreference='Stop'
$base='http://127.0.0.1:38764'
$repo='https://github.com/KnightArno/foundry.git'
$cache=Join-Path $env:LOCALAPPDATA 'WitcherExpanded/manifest-v1'
$gitDir=Join-Path $cache 'repo.git'
[void][IO.Directory]::CreateDirectory($cache)
if (!(Get-Command git.exe -ErrorAction SilentlyContinue) -and !(Get-Command git -ErrorAction SilentlyContinue)) {
    throw 'Zainstaluj Git for Windows z Git Credential Manager: https://git-scm.com/download/win'
}
function RunGit {
    & git "--git-dir=$gitDir" @args
    if ($LASTEXITCODE) { throw 'Blad Git. Sprawdz dostep do KnightArno/foundry. Tryb offline wymaga wczesniejszego pobrania.' }
}
if (!(Test-Path -LiteralPath "$gitDir/HEAD")) { RunGit init --bare }
if (!$Offline) {
    Write-Host 'Pobieranie z prywatnego GitHub. W razie potrzeby zaloguj sie w przegladarce.'
    RunGit fetch --depth=1 --no-tags $repo '+refs/heads/main:refs/remotes/origin/main'
    $commit=RunGit rev-parse --verify refs/remotes/origin/main
} else {
    $commit=RunGit rev-parse --verify refs/witcher/ready
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$files=@{}
foreach ($id in 'witcher-expanded','witcher-library') {
    $tree=RunGit rev-parse --verify "${commit}:Windows/$id"
    $dir=Join-Path $cache "$tree/$id"
    [void][IO.Directory]::CreateDirectory($dir)
    $zip=Join-Path $dir 'module.zip'
    $json=Join-Path $dir 'module.json'
    if (!(Test-Path -LiteralPath $zip)) {
        $part="$zip.$([guid]::NewGuid()).tmp"
        RunGit archive --format=zip -0 "--output=$part" "${commit}:Windows/$id"
        [IO.File]::Move($part,$zip)
    }
    $archive=[IO.Compression.ZipFile]::OpenRead($zip)
    try {
        $entry=$archive.GetEntry('module.json')
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$json,$true)
        $m=Get-Content -LiteralPath $json -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($m.id -cne $id -or $m.manifest -cne "$base/$id/module.json" -or $m.download -cne "$base/$id/module.zip") { throw "Nieprawidlowy manifest $id" }
        foreach ($pack in $m.packs) {
            if (!$archive.GetEntry("$($pack.path)/CURRENT")) { throw "Brak kompendium $($pack.name)" }
        }
    } finally { $archive.Dispose() }
    $files["/$id/module.zip"]=$zip
    $files["/$id/module.json"]=$json
}
if (!$Offline) { RunGit update-ref refs/witcher/ready $commit }
$listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,38764)
$listener.ExclusiveAddressUse=$true
$listener.Start()
try {
    Write-Host "GOTOWE. Foundry -> Add-on Modules -> Install Module -> Manifest URL"
    Write-Host "$base/witcher-expanded/module.json"
    Write-Host "$base/witcher-library/module.json"
    Write-Host 'Zostaw okno otwarte do zakonczenia instalacji lub aktualizacji.'
    while ($true) {
        $client=$listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout=5000
            $client.SendTimeout=30000
            $stream=$client.GetStream()
            $reader=[IO.StreamReader]::new($stream,[Text.Encoding]::ASCII)
            $line=$reader.ReadLine()
            if ($line -notmatch '^(GET|HEAD) (/[^? ]+)(?:\?[^ ]*)? HTTP/1\.[01]$') { continue }
            $method=$Matches[1]
            $path=$Matches[2]
            $validHost=$false
            while ($header=$reader.ReadLine()) {
                if ($header -match '^Host:\s*127\.0\.0\.1:38764\s*$') { $validHost=$true }
                if ($header -match '^Origin:') { throw 'Odrzucono zapytanie przegladarki' }
            }
            $file=$files[$path]
            $status='404 Not Found'
            $length=0
            $mime='application/json'
            if ($validHost -and $file) {
                $status='200 OK'
                $length=(Get-Item -LiteralPath $file).Length
                if ($path.EndsWith('.zip')) { $mime='application/zip' }
            }
            $head=[Text.Encoding]::ASCII.GetBytes("HTTP/1.1 $status`r`nContent-Type: $mime`r`nContent-Length: $length`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n")
            $stream.Write($head,0,$head.Length)
            if ($method -eq 'GET' -and $length) {
                $inputFile=[IO.File]::OpenRead($file)
                try { $inputFile.CopyTo($stream) } finally { $inputFile.Dispose() }
            }
            Write-Host "$method $path $status"
        } catch { Write-Warning $_.Exception.Message }
        finally { $client.Dispose() }
    }
} finally { $listener.Stop() }
