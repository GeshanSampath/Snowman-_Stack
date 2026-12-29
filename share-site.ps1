# Share the snowman game through a temporary public link (Cloudflare Quick Tunnel, no account needed).
# Usage (from the project root):  .\share-site.ps1
# Builds the game, serves the built copy on port 4173 and opens a tunnel to it. /api is forwarded to the backend.
# The link is printed and copied to the clipboard; it changes on every run.
# Stop sharing: press Ctrl+C here. If this script opened a backend window, close it when done.

$ErrorActionPreference = 'Stop'
$frontend = Join-Path $PSScriptRoot 'frontend'
$backend = Join-Path $PSScriptRoot 'backend'
$port = 4173
$site = "http://127.0.0.1:$port"
$log = Join-Path $env:TEMP 'snowman-tunnel.log'
$siteLog = Join-Path $env:TEMP 'snowman-site.log'
$siteProcess = $null
$tunnel = $null

function Stop-WithMessage([string]$message) {
  Write-Host $message -ForegroundColor Red
  exit 1
}

function Test-Port([int]$p) {
  [bool](Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue)
}

# An empty login is rejected with 400 by this game's backend, before it touches the database
function Test-Backend([string]$url) {
  try { Invoke-WebRequest $url -Method Post -Body '{}' -ContentType 'application/json' -UseBasicParsing -TimeoutSec 5 | Out-Null; return $false }
  catch { return ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 400) }
}

# Returns @{ Process; Url }, or $null when it did not connect within 45s
function Start-Tunnel([string[]]$extra) {
  Remove-Item $log, "$log.out" -ErrorAction SilentlyContinue
  $p = Start-Process cloudflared -ArgumentList (@('tunnel', '--url', $site) + $extra) -NoNewWindow -PassThru -RedirectStandardError $log -RedirectStandardOutput "$log.out"
  $connected = $false
  try {
    $until = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $until -and -not $p.HasExited) {
      Start-Sleep -Milliseconds 500
      $text = Get-Content $log -Raw -ErrorAction SilentlyContinue
      if ($text -match 'Registered tunnel connection' -and $text -match 'https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com') {
        $connected = $true
        return @{ Process = $p; Url = $Matches[0] }
      }
    }
  }
  finally {
    if (-not $connected -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  }
  Get-Content $log -Tail 8 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $_" }
  return $null
}

# Asks Cloudflare directly over HTTPS. Asking this computer's DNS too early can make it remember "not found".
function Wait-PublicDns([string]$name, [int]$seconds) {
  $until = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $until) {
    try {
      $reply = Invoke-RestMethod "https://1.1.1.1/dns-query?name=$name&type=A" -Headers @{ accept = 'application/dns-json' } -TimeoutSec 5
      if ($reply.Answer) { return $true }
    } catch { }
    Start-Sleep -Seconds 3
  }
  return $false
}

function Test-LocalDns([string]$name) {
  try { Resolve-DnsName $name -Type A -DnsOnly -ErrorAction Stop | Out-Null; return $true } catch { return $false }
}

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  Stop-WithMessage 'cloudflared is not installed. Run: winget install --id Cloudflare.cloudflared  (then open a new terminal)'
}
foreach ($dir in $frontend, $backend) {
  if (-not (Test-Path (Join-Path $dir 'node_modules'))) { Stop-WithMessage "Packages are missing. Run 'npm ci' in $dir first." }
}
if (Test-Port $port) { Stop-WithMessage "Port $port is in use. Is this script already running in another window?" }

if (-not (Test-Port 3000)) {
  Write-Host 'Starting the backend (port 3000) in its own window...'
  Start-Process powershell -WorkingDirectory $backend -ArgumentList '-NoExit', '-Command', 'npm run start:dev' | Out-Null
  $until = (Get-Date).AddSeconds(90)
  while (-not (Test-Port 3000) -and (Get-Date) -lt $until) { Start-Sleep -Seconds 1 }
}
if (-not (Test-Backend 'http://127.0.0.1:3000/api/user/login')) {
  Stop-WithMessage "This game's backend is not answering on port 3000. Check that MySQL is running and no other project is using the port."
}

Write-Host 'Building the game...'
Push-Location $frontend
try { cmd /c 'npm run build --silent' } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'The build failed; see the errors above.' }

try {
  $siteProcess = Start-Process node -WorkingDirectory $frontend -NoNewWindow -PassThru -RedirectStandardOutput $siteLog -RedirectStandardError "$siteLog.err" `
    -ArgumentList 'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', $port, '--strictPort'
  $until = (Get-Date).AddSeconds(20)
  while (-not (Test-Port $port) -and -not $siteProcess.HasExited -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 300 }
  if (-not (Test-Backend "$site/api/user/login")) { Stop-WithMessage "The game could not be served. See $siteLog.err" }

  Write-Host 'Opening the public link...'
  $tunnel = Start-Tunnel @()
  if (-not $tunnel) {
    Write-Host 'No connection. Trying again with http2...' -ForegroundColor Yellow
    $tunnel = Start-Tunnel @('--protocol', 'http2')
  }
  if (-not $tunnel) { Stop-WithMessage 'The link could not be opened. Check your internet connection and try again.' }

  Write-Host 'Waiting for the link to go live...'
  $linkHost = ([uri]$tunnel.Url).Host
  $live = Wait-PublicDns $linkHost 60
  if ($live) { Start-Sleep -Seconds 5 }

  Write-Host ''
  Write-Host "  $($tunnel.Url)" -ForegroundColor Green
  Write-Host ''
  try { Set-Clipboard -Value $tunnel.Url; Write-Host 'Copied to the clipboard.' } catch { Write-Host 'Copy the link above.' }
  Write-Host 'Anyone with this link can play. Press Ctrl+C to stop sharing.' -ForegroundColor Cyan

  if (-not $live) {
    Write-Host 'The link may not be live yet. Wait a minute before opening it.' -ForegroundColor Yellow
  }
  elseif (-not (Test-LocalDns $linkHost)) {
    Write-Host "The link is live, but this network's DNS cannot find it yet, so it may not open on this computer." -ForegroundColor Yellow
    Write-Host 'In Chrome: Settings > Privacy and security > Security > Use secure DNS > Cloudflare (1.1.1.1).' -ForegroundColor Yellow
  }

  while (-not $tunnel.Process.HasExited -and -not $siteProcess.HasExited) { Start-Sleep -Seconds 1 }
  Write-Host 'Sharing stopped. Run the script again for a new link.' -ForegroundColor Yellow
}
finally {
  foreach ($p in @($tunnel.Process, $siteProcess)) {
    if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  }
}
