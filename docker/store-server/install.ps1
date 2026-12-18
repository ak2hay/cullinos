<#
.SYNOPSIS
  Installs or updates the Cullinos store server on this Windows PC.

.DESCRIPTION
  Needs Docker Desktop running. Asks for the store server token from
  Admin > Settings > Devices > Offline store servers, checks it with the cloud,
  writes .env with fresh local secrets (kept on re-runs), and starts the services.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File install.ps1
  powershell -ExecutionPolicy Bypass -File install.ps1 -Token css_... -Address http://192.168.1.10
#>
param(
  [string]$Token,
  [string]$Address,
  [string]$CloudUrl = "https://api.cullinos.com"
)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
$envFile = Join-Path $PSScriptRoot ".env"

function New-Secret([int]$bytes = 48) {
  $buf = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
  return ([Convert]::ToBase64String($buf) -replace '[+/=]', '')
}

function Read-EnvFile([string]$path) {
  $values = [ordered]@{}
  if (Test-Path $path) {
    foreach ($line in Get-Content $path) {
      if ($line -match '^\s*([A-Z0-9_]+)=(.*)$') { $values[$Matches[1]] = $Matches[2] }
    }
  }
  return $values
}

# 1. Docker
try { docker version --format '{{.Server.Version}}' | Out-Null }
catch { throw "Docker Desktop is not running. Start it, wait until it says 'Engine running', then run this again." }

$existing = Read-EnvFile $envFile

# 2. Token, checked against the cloud
if (-not $Token) { $Token = $existing["EDGE_DEVICE_TOKEN"] }
if (-not $Token) { $Token = Read-Host "Paste the store server token (starts with css_)" }
$Token = $Token.Trim()
if ($Token -notmatch '^css_[A-Za-z0-9_-]{20,}$') { throw "That does not look like a store server token." }
$CloudUrl = $CloudUrl.TrimEnd('/')
try {
  $me = Invoke-RestMethod -Uri "$CloudUrl/api/v1/edge-sync/whoami" -Headers @{ "x-store-token" = $Token } -TimeoutSec 30
} catch {
  throw "The cloud did not accept this token ($($_.Exception.Message)). Create a new one in Admin and try again."
}
Write-Host "Token OK: store server '$($me.name)' for $($me.outletIds.Count) outlet(s)."

# 3. Address staff will open
if (-not $Address) { $Address = $existing["CORS_ORIGINS"] }
if (-not $Address -or $Address -eq "http://localhost") {
  $ip = (Get-NetIPAddress -AddressFamily IPv4 -PrefixOrigin Dhcp, Manual -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '169.254*' } | Select-Object -First 1).IPAddress
  $suggested = if ($ip) { "http://$ip" } else { "http://localhost" }
  $answer = Read-Host "Address staff devices will open [$suggested]"
  $Address = if ($answer) { $answer.Trim() } else { $suggested }
}

# 4. .env: keep existing secrets so a re-run never locks out the local database
$values = $existing
$values["EDGE_DEVICE_TOKEN"] = $Token
$values["EDGE_ORG_ID"] = $me.organizationId
$values["CLOUD_API_URL"] = $CloudUrl
$values["CORS_ORIGINS"] = $Address.TrimEnd('/')
foreach ($key in "POSTGRES_PASSWORD", "JWT_SECRET", "JWT_REFRESH_SECRET", "SUPER_ADMIN_JWT_SECRET", "INTERNAL_API_KEY", "ENCRYPTION_KEY") {
  if (-not $values[$key]) { $values[$key] = New-Secret }
}
$lines = foreach ($k in $values.Keys) { "$k=$($values[$k])" }
Set-Content -Path $envFile -Value $lines -Encoding ascii
# Only this Windows user (and admins) may read the secrets.
icacls $envFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" /grant:r "Administrators:F" | Out-Null

# 5. Start (or update) the services
New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot "backups") | Out-Null
if ($values["CULLINOS_API_IMAGE"] -and $values["CULLINOS_STORE_WEB_IMAGE"]) {
  docker compose pull api web
  docker compose up -d
} else {
  Write-Host "Building images from source (first build takes several minutes)..."
  docker compose up -d --build
}
if ($LASTEXITCODE -ne 0) { throw "docker compose failed; see the output above." }

# 6. Wait for the API, which copies the restaurant's data from the cloud on first start
Write-Host "Waiting for the store server to start..."
$deadline = (Get-Date).AddMinutes(5)
do {
  Start-Sleep -Seconds 5
  try { $ok = (Invoke-WebRequest -Uri "http://localhost:$(if ($values['STORE_HTTP_PORT']) { $values['STORE_HTTP_PORT'] } else { 80 })/api/v1/health" -UseBasicParsing -TimeoutSec 5).StatusCode -eq 200 }
  catch { $ok = $false }
} until ($ok -or (Get-Date) -gt $deadline)
if (-not $ok) { throw "The store server did not come up. Check: docker compose logs api" }

Write-Host ""
Write-Host "Store server is running." -ForegroundColor Green
Write-Host "  Admin: $Address/"
Write-Host "  POS:   $Address/pos/"
Write-Host "  KDS:   $Address/kds/"
Write-Host "Allow port 80 through Windows Firewall for the restaurant network if devices cannot connect."
