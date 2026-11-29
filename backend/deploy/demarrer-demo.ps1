# Démarre la démo publique d'ElecPay sur CE PC, sans rien taper (docs/DEPLOIEMENT.md, section 7.6).
# Raccourci « ElecPay — Démarrer la démo » (creer-raccourcis.ps1), ou depuis backend/ :
#   .\deploy\demarrer-demo.ps1
# Dans l'ordre :
#   1. Docker Desktop lancé s'il ne tourne pas, puis attente de MySQL (limite de temps) ;
#   2. .\deploy\public.ps1 -Step migrer (base elecpay_public SEULEMENT, garde-fou de public.ps1) ;
#   3. refus si le port 8000 est déjà pris (la démo tourne déjà, ou un autre programme) ;
#   4. trois fenêtres titrées : « ElecPay — API », « ElecPay — Tâches », « ElecPay — ngrok » ;
#   5. mise en veille du PC empêchée tant que ces fenêtres sont ouvertes (fenetre-demo.ps1) ;
#   6. attente de l'API, .\deploy\public.ps1 -Step verifier, puis un résumé ✅ ou ❌ avec la cause.
# Aucun secret affiché (ni deploy\ngrok.env, ni l'authtoken de ngrok). Pas de démarrage automatique
# avec Windows : voir la section 7.6, « Option ».
param(
    # Lancé par le raccourci : attend Entrée avant de fermer la fenêtre du résumé.
    [switch]$Pause
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$deploy = $PSScriptRoot
$backend = Split-Path $deploy -Parent
$public = Join-Path $deploy 'public.ps1'
$window = Join-Path $deploy 'fenetre-demo.ps1'
$stateFile = Join-Path $deploy '.etat-demo.json'
$container = 'elecpay-mysql'
$domain = 'https://omnivore-pardon-sixth.ngrok-free.dev'
$dockerLimit = 180   # secondes pour Docker Desktop
$mysqlLimit = 120    # secondes pour MySQL
$apiLimit = 180      # secondes pour l'API (lente juste après l'allumage du PC : vu le 29/11/2026)
$ngrokLimit = 60     # secondes pour la vérification par ngrok

function Write-Step([int]$number, [string]$text) {
    Write-Host ''
    Write-Host "[$number/6] $text" -ForegroundColor Cyan
}

function Test-Docker {
    $ErrorActionPreference = 'Continue'
    docker info --format '{{.ServerVersion}}' *> $null
    return $LASTEXITCODE -eq 0
}

function Find-DockerDesktop {
    $candidates = @()
    $cli = (Get-Command docker -ErrorAction SilentlyContinue).Source
    if ($cli) {
        # ...\DockerDesktop\resources\bin\docker.exe -> ...\DockerDesktop\Docker Desktop.exe
        $candidates += Join-Path (Split-Path (Split-Path (Split-Path $cli))) 'Docker Desktop.exe'
    }
    $candidates += Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'
    $candidates += Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    return $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}

function Wait-Until([int]$seconds, [scriptblock]$condition) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        if (& $condition) { return $true }
        Start-Sleep -Seconds 3
    }
    return [bool](& $condition)
}

function Get-MySqlHealth {
    $ErrorActionPreference = 'Continue'
    $health = docker inspect -f '{{.State.Health.Status}}' $container 2>$null
    if ($LASTEXITCODE -ne 0) { return 'absent' }
    return "$health".Trim()
}

function Test-Api {
    try {
        $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/v1/health' -TimeoutSec 3
        return $health.status -eq 'ok'
    } catch { return $false }
}

function Get-DemoWindows {
    if (-not (Test-Path $stateFile)) { return @() }
    $state = Get-Content -Raw -Encoding UTF8 $stateFile | ConvertFrom-Json
    return @($state.fenetres | Where-Object { Get-Process -Id $_.pid -ErrorAction SilentlyContinue })
}

$cause = $null
$started = $false
$alreadyRunning = $false
try {
    # 1. Docker Desktop et MySQL
    Write-Step 1 'Docker Desktop et MySQL'
    if (Test-Docker) {
        Write-Host 'Docker Desktop tourne.'
    } else {
        $desktop = Find-DockerDesktop
        if (-not $desktop) {
            throw 'Docker Desktop est introuvable sur ce PC : lancez-le à la main, puis recommencez.'
        }
        Write-Host "Docker Desktop ne tourne pas : lancement (jusqu'à $dockerLimit s)…"
        Start-Process -FilePath $desktop | Out-Null
        if (-not (Wait-Until $dockerLimit { Test-Docker })) {
            throw "Docker Desktop n'a pas démarré en $dockerLimit s. Ouvrez-le, attendez « Engine running », puis recommencez."
        }
        Write-Host 'Docker Desktop est prêt.'
    }
    if ((Get-MySqlHealth) -eq 'absent') {
        throw "Le conteneur $container n'existe pas. Depuis le dossier ElecPay : docker compose up -d"
    }
    if ((Get-MySqlHealth) -ne 'healthy') {
        $ErrorActionPreference = 'Continue'
        docker start $container *> $null
        $ErrorActionPreference = 'Stop'
        Write-Host "Attente de MySQL (jusqu'à $mysqlLimit s)…"
        if (-not (Wait-Until $mysqlLimit { (Get-MySqlHealth) -eq 'healthy' })) {
            throw "MySQL ($container) ne répond pas après $mysqlLimit s. Regardez le conteneur dans Docker Desktop."
        }
    }
    Write-Host 'MySQL est prêt.'

    # 2. Migrations (elecpay_public seulement : public.ps1 refuse toute autre base)
    Write-Step 2 'Base elecpay_public à jour (.\deploy\public.ps1 -Step migrer)'
    try {
        & $public -Step migrer | Out-Null   # public.ps1 écrit lui-même « Base … à jour. »
    } catch {
        throw "Migrations impossibles : $($_.Exception.Message)"
    }

    # 3. Port 8000 libre
    Write-Step 3 'Port 8000 libre'
    if ((Get-DemoWindows).Count -gt 0) {
        $alreadyRunning = $true
        throw 'ses fenêtres sont ouvertes'
    }
    $listener = Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($listener) {
        $owner = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
        $name = if ($owner) { $owner.ProcessName } else { 'programme inconnu' }
        throw "Le port 8000 est déjà pris par $name (PID $($listener.OwningProcess)). Une API lancée à la main tourne peut-être encore : arrêtez-la (Ctrl+C dans sa fenêtre), puis recommencez. Rien n'a été lancé."
    }
    Write-Host 'Le port 8000 est libre.'

    # 4 et 5. Les trois fenêtres (chacune empêche la mise en veille tant qu'elle est ouverte)
    Write-Step 4 'Trois fenêtres : « ElecPay — API », « ElecPay — Tâches », « ElecPay — ngrok »'
    if (-not (Get-Command ngrok -ErrorAction SilentlyContinue)) {
        throw 'ngrok est introuvable sur ce PC (section 7.2 de DEPLOIEMENT.md).'
    }
    $powershell = Join-Path $PSHOME 'powershell.exe'
    $windows = foreach ($role in 'api', 'taches', 'ngrok') {
        $process = Start-Process -FilePath $powershell -WorkingDirectory $backend -PassThru -ArgumentList @(
            '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$window`"", '-Role', $role
        )
        [pscustomobject]@{ role = $role; pid = $process.Id }
    }
    $started = $true
    $state = [pscustomobject]@{ demarree = (Get-Date).ToString('s'); fenetres = @($windows) }
    [IO.File]::WriteAllText($stateFile, ($state | ConvertTo-Json -Depth 3), (New-Object Text.UTF8Encoding $false))
    Write-Host 'Fenêtres ouvertes.'
    Write-Step 5 'Mise en veille du PC'
    Write-Host 'Empêchée tant que les fenêtres de la démo sont ouvertes (rétablie à leur fermeture).'

    # 6. Vérification : l'API en local, puis public.ps1 -Step verifier (local et par ngrok)
    Write-Step 6 "Vérification (.\deploy\public.ps1 -Step verifier)"
    $apiWindow = $windows | Where-Object { $_.role -eq 'api' }
    $apiUp = Wait-Until $apiLimit {
        if (-not (Get-Process -Id $apiWindow.pid -ErrorAction SilentlyContinue)) { return $true }
        Test-Api
    }
    if (-not (Get-Process -Id $apiWindow.pid -ErrorAction SilentlyContinue)) {
        throw "La fenêtre « ElecPay — API » s'est fermée : l'API n'a pas démarré."
    }
    if (-not $apiUp) {
        throw "L'API ne répond pas sur ce PC après $apiLimit s : lisez la fenêtre « ElecPay — API ». Juste après l'allumage du PC, elle peut être lente : attendez une minute, puis relancez « Démarrer » (il dira si la démo tourne déjà)."
    }
    Write-Host "L'API répond sur ce PC."
    $deadline = (Get-Date).AddSeconds($ngrokLimit)
    $verified = $false
    $lastError = $null
    while (-not $verified -and (Get-Date) -lt $deadline) {
        try {
            & $public -Step verifier | ForEach-Object { Write-Host $_ }
            $verified = $true
        } catch {
            $lastError = $_.Exception.Message
            Start-Sleep -Seconds 5
        }
    }
    if (-not $verified) {
        throw "L'API répond sur ce PC, mais pas par ngrok ($domain) après $ngrokLimit s : lisez la fenêtre « ElecPay — ngrok » (connexion Internet, authtoken, domaine). Détail : $lastError"
    }
} catch {
    $cause = $_.Exception.Message
}

Write-Host ''
if ($alreadyRunning) {
    Write-Host "✅ La démo tourne déjà : rien n'a été relancé." -ForegroundColor Green
    Write-Host "   Adresse publique : $domain"
    Write-Host '   Pour la relancer : « ElecPay — Arrêter la démo », puis « Démarrer ».'
    $cause = $null
} elseif ($cause) {
    Write-Host '❌ La démo ne tourne pas.' -ForegroundColor Red
    Write-Host "   Cause : $cause"
    if ($started) {
        Write-Host "   Les fenêtres ouvertes restent visibles pour lire l'erreur ;"
        Write-Host '   « ElecPay — Arrêter la démo » les ferme.'
    }
} else {
    Write-Host '✅ La démo tourne.' -ForegroundColor Green
    Write-Host "   Adresse publique : $domain"
    Write-Host '   API sur ce PC : http://127.0.0.1:8000 (fenêtres « ElecPay — API », « Tâches », « ngrok »)'
    Write-Host '   Mise en veille du PC : empêchée tant que la démo tourne.'
    Write-Host '   Pour arrêter : « ElecPay — Arrêter la démo ».'
}
if ($Pause) { Read-Host "`nAppuyez sur Entrée pour fermer cette fenêtre" | Out-Null }
if ($cause) { exit 1 }
exit 0
