$ErrorActionPreference = 'Stop'
$siteUrl = 'https://burkutgyo.gemnative.com'
$bridgeData = Join-Path (Split-Path -Parent $PSScriptRoot) 'data/whatsapp-live-bridge'
$connectionsDirectory = Join-Path $bridgeData 'connections'

Write-Host 'Bürküt GYO - WhatsApp köprüsü 2'
Write-Host '4. Firma anahtarıyla başlat (ilk bağlantıda QR oluşturur)'
Write-Host '5. Firma anahtarıyla yeniden eşleştir (yeni QR)'
Write-Host '2. Eski cPanel bağlantı anahtarıyla başlat'
Write-Host '3. Eski cPanel anahtarıyla yeniden eşleştir'
$choice = Read-Host 'Seçim (normal başlangıç: 4)'
if ([string]::IsNullOrWhiteSpace($choice)) { $choice = '4' }
if ($choice -notin '2', '3', '4', '5') { return }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js kurulu değil. Node.js 24 LTS kurup tekrar açın.' }
$nodeMajor = & node -p 'process.versions.node.split(".")[0]'
if ($LASTEXITCODE -ne 0 -or [int]$nodeMajor -lt 24) { throw 'Node.js 24 veya üzeri gerekiyor.' }

$prompt = if ($choice -in '4', '5') { 'Uygulamadaki firma bağlantı anahtarını yapıştır' } else { 'cPanel INGEST_TOKEN değerini yapıştır' }
$prompt += ' (kayıtlı bağlantı için Enter)'
$secureToken = Read-Host $prompt -AsSecureString
$savedConnection = $null
if ($secureToken.Length -eq 0) {
    $saved = @()
    if (Test-Path -LiteralPath $connectionsDirectory) {
        foreach ($file in Get-ChildItem -LiteralPath $connectionsDirectory -Filter '*.json' -File) {
            try {
                $entry = Get-Content -LiteralPath $file.FullName -Encoding UTF8 -Raw | ConvertFrom-Json
                if ($entry.siteUrl -eq $siteUrl -and [bool]$entry.isFirm -eq ($choice -in '4', '5')) { $saved += $entry }
            } catch { Write-Warning 'Bir kayıtlı bağlantı okunamadı.' }
        }
    }
    if (-not $saved.Count) { throw 'Kayıtlı bağlantı bulunamadı. Uygulamadaki güncel anahtarı yapıştırarak tekrar başlatın.' }
    $selected = 0
    if ($saved.Count -gt 1) {
        for ($i = 0; $i -lt $saved.Count; $i++) { Write-Host "$($i + 1). $($saved[$i].displayName)" }
        $number = Read-Host 'Firma numarası'
        $selectionNumber = 0
        if (-not [int]::TryParse($number, [ref]$selectionNumber) -or $selectionNumber -lt 1 -or $selectionNumber -gt $saved.Count) { throw 'Firma seçimi geçersiz.' }
        $selected = $selectionNumber - 1
    }
    $savedConnection = $saved[$selected]
    try { $secureToken = ConvertTo-SecureString $savedConnection.encryptedKey }
    catch { throw 'Bu bağlantı başka bir Windows kullanıcısına ait. Firma anahtarını yeniden yapıştırın.' }
    Write-Host "Kayıtlı firma: $($savedConnection.displayName)"
}
$secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try { $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer).Trim() }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer) }
if ([string]::IsNullOrWhiteSpace($token)) { throw 'Bağlantı anahtarı boş.' }
$workspaceId = 'istanbul'
if ($choice -in '4', '5') {
    if ($token -cmatch '^bgyo1\.([a-z0-9-]{1,100})\.[A-Za-z0-9_-]{43}$') { $workspaceId = $Matches[1] }
    else { throw 'Uygulamada bu firma için oluşturulan bağlantı anahtarını kullanın.' }
}

try {
    Invoke-RestMethod -Uri "$siteUrl/api/whatsapp/check?workspaceId=$workspaceId" -Method Post -TimeoutSec 20 -Headers @{ Authorization = "Bearer $token" } | Out-Null
} catch {
    $statusCode = $_.Exception.Response.StatusCode
    if ($statusCode -eq 401) { throw 'Firma anahtarı kabul edilmedi. Uygulamadaki güncel anahtarı kullanın.' }
    if ($statusCode -eq 403) { throw 'Firma üyeliğinin süresi dolmuş. Üyeliği yenileyin.' }
    throw 'Uygulama sunucusuna ulaşılamadı. İnternet bağlantısını ve siteyi kontrol edin.'
}

$installedPackage = Join-Path $PSScriptRoot 'node_modules/baileys/package.json'
$requiredVersion = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json).dependencies.baileys
$installedVersion = if (Test-Path -LiteralPath $installedPackage) { (Get-Content -LiteralPath $installedPackage -Raw | ConvertFrom-Json).version } else { '' }
if ($installedVersion -ne $requiredVersion) {
    Write-Host 'Güncel köprü paketleri kuruluyor...'
    Push-Location $PSScriptRoot
    try {
        & npm.cmd ci --omit=optional --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'Paket kurulumu tamamlanamadı.' }
    } finally { Pop-Location }
}

# Windows DPAPI encrypts this key for the current Windows user. The plaintext
# key is passed only in the child process environment, never command arguments.
try {
    New-Item -ItemType Directory -Path $connectionsDirectory -Force | Out-Null
    $connectionPath = Join-Path $connectionsDirectory (([Uri]$siteUrl).DnsSafeHost + '-' + $workspaceId + '.json')
    $displayName = if ($savedConnection) { $savedConnection.displayName } else { $workspaceId }
    $connection = @{ siteUrl = $siteUrl; workspaceId = $workspaceId; displayName = $displayName; isFirm = $token.StartsWith('bgyo1.'); encryptedKey = (ConvertFrom-SecureString $secureToken) }
    $json = $connection | ConvertTo-Json
    [IO.File]::WriteAllText($connectionPath, $json, [Text.UTF8Encoding]::new($false))
} catch { Write-Warning 'Bağlantı anahtarı bu bilgisayara kaydedilemedi. Köprü bu çalıştırmada devam edecek.' }

$names = @('INGEST_TOKEN', 'INGEST_URL', 'WORKSPACE_ID', 'BRIDGE_DATA_DIR', 'BRIDGE_RESET_AUTH')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
try {
    $env:INGEST_TOKEN = $token
    $env:INGEST_URL = $siteUrl
    $env:WORKSPACE_ID = $workspaceId
    $env:BRIDGE_DATA_DIR = $bridgeData
    $env:BRIDGE_RESET_AUTH = if ($choice -in '3', '5') { '1' } else { '0' }
    Write-Host 'Uygulamada WhatsApp kaynak akışını açın. QR hazır olduğunda telefonunuzla okutun.'
    & node (Join-Path $PSScriptRoot 'index.mjs')
    if ($LASTEXITCODE -ne 0) { Write-Host 'Köprü durdu. Yukarıdaki hata açıklamasını kontrol edin.' }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    $token = $null
}
