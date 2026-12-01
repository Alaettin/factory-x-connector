# Legt .env aus .env.example an (falls nicht vorhanden) und füllt nur leere Werte:
# Zufallsschlüssel (hex), Participant-Context-ID (UUID) und ED25519-Schlüsselpaar der Data Plane.
# Vorhandene Werte bleiben unverändert. Aufruf: powershell -File scripts\einrichten.ps1 [-Datei .env.sliplane]
param([string]$Datei = '.env')
$ErrorActionPreference = 'Stop'
$wurzel = Split-Path -Parent $PSScriptRoot
$envDatei = Join-Path $wurzel $Datei
$vorlage = Join-Path $wurzel '.env.example'
$utf8 = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path $envDatei)) {
    Copy-Item $vorlage $envDatei
    Write-Host "$Datei aus .env.example angelegt"
}

$zeilen = [System.IO.File]::ReadAllLines($envDatei, $utf8)

function Get-Zufall([int]$bytes) {
    $b = New-Object byte[] $bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    return -join ($b | ForEach-Object { $_.ToString('x2') })
}

function Get-Wert([string]$name) {
    foreach ($z in $script:zeilen) { if ($z -match "^$name=(.*)$") { return $Matches[1] } }
    return $null
}

function Set-Wert([string]$name, [string]$wert) {
    for ($i = 0; $i -lt $script:zeilen.Length; $i++) {
        if ($script:zeilen[$i] -match "^$name=") { $script:zeilen[$i] = "$name=$wert"; return }
    }
    $script:zeilen += "$name=$wert"
}

$gefuellt = @()
foreach ($name in 'POSTGRES_PASSWORD', 'VAULT_TOKEN', 'MANAGEMENT_API_KEY', 'CATALOG_API_KEY', 'DP_PROXY_API_KEY') {
    if (-not (Get-Wert $name)) { Set-Wert $name (Get-Zufall 32); $gefuellt += $name }
}
if (-not (Get-Wert 'PARTICIPANT_CONTEXT_ID')) {
    Set-Wert 'PARTICIPANT_CONTEXT_ID' ([guid]::NewGuid().ToString()); $gefuellt += 'PARTICIPANT_CONTEXT_ID'
}

if (-not (Get-Wert 'DP_PRIVATE_KEY_B64') -or -not (Get-Wert 'DP_PUBLIC_KEY_B64')) {
    $privat = (docker run --rm alpine/openssl genpkey -algorithm ed25519) -join "`n"
    if ($LASTEXITCODE -ne 0 -or $privat -notmatch 'BEGIN PRIVATE KEY') { throw 'Schluesselerzeugung fehlgeschlagen' }
    $oeffentlich = ($privat | docker run --rm -i alpine/openssl pkey -pubout) -join "`n"
    if ($LASTEXITCODE -ne 0 -or $oeffentlich -notmatch 'BEGIN PUBLIC KEY') { throw 'Ableiten des oeffentlichen Schluessels fehlgeschlagen' }
    Set-Wert 'DP_PRIVATE_KEY_B64' ([Convert]::ToBase64String($utf8.GetBytes("$privat`n")))
    Set-Wert 'DP_PUBLIC_KEY_B64' ([Convert]::ToBase64String($utf8.GetBytes("$oeffentlich`n")))
    $gefuellt += 'DP_PRIVATE_KEY_B64', 'DP_PUBLIC_KEY_B64'
}

# Login fuer das Dashboard: Passwort zufaellig, nginx braucht den apr1-Hash.
# Der Hash enthaelt $, deshalb in einfachen Anfuehrungszeichen (Compose liest das woertlich).
if (-not (Get-Wert 'DASHBOARD_USER')) { Set-Wert 'DASHBOARD_USER' 'admin'; $gefuellt += 'DASHBOARD_USER' }
if (-not (Get-Wert 'DASHBOARD_PASSWORD')) { Set-Wert 'DASHBOARD_PASSWORD' (Get-Zufall 12); $gefuellt += 'DASHBOARD_PASSWORD' }
if (-not (Get-Wert 'DASHBOARD_HTPASSWD')) {
    # Als Argument, nicht per Pipe: PowerShell 5.1 haengt beim Pipen \r\n an, das landet sonst im Hash
    $hash = (docker run --rm alpine/openssl passwd -apr1 (Get-Wert 'DASHBOARD_PASSWORD')) -join ''
    if ($LASTEXITCODE -ne 0 -or $hash -notmatch '^\$apr1\$') { throw 'Hash fuer das Dashboard-Passwort fehlgeschlagen' }
    Set-Wert 'DASHBOARD_HTPASSWD' ("'" + (Get-Wert 'DASHBOARD_USER') + ':' + $hash.Trim() + "'")
    $gefuellt += 'DASHBOARD_HTPASSWD'
}

[System.IO.File]::WriteAllText($envDatei, (($zeilen -join "`n") + "`n"), $utf8)
if ($gefuellt.Count) { Write-Host ('Gefuellt: ' + ($gefuellt -join ', ')) } else { Write-Host 'Nichts zu fuellen' }
