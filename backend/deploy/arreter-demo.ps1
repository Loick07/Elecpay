# Arrête la démo publique lancée par demarrer-demo.ps1 (docs/DEPLOIEMENT.md, section 7.6).
# Raccourci « ElecPay — Arrêter la démo », ou depuis backend/ :
#   .\deploy\arreter-demo.ps1
# Ferme les trois fenêtres « ElecPay — API », « ElecPay — Tâches », « ElecPay — ngrok » et ce
# qu'elles ont lancé (l'API, les tâches, ngrok). La mise en veille redevient normale : elle n'était
# empêchée QUE par ces fenêtres. Ne touche ni à Docker ni à MySQL, ni à un programme lancé à la main.
param(
    # Lancé par le raccourci : attend Entrée avant de fermer la fenêtre du résumé.
    [switch]$Pause
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$deploy = $PSScriptRoot
$stateFile = Join-Path $deploy '.etat-demo.json'
$titles = 'ElecPay — API', 'ElecPay — Tâches', 'ElecPay — ngrok'

# Les fenêtres de la démo : celles notées au démarrage, plus celles qui portent un des trois titres.
$ids = @()
if (Test-Path $stateFile) {
    $state = Get-Content -Raw -Encoding UTF8 $stateFile | ConvertFrom-Json
    $ids += @($state.fenetres | ForEach-Object { [int]$_.pid })
}
$ids += @(Get-Process -Name powershell -ErrorAction SilentlyContinue |
    Where-Object { $titles -contains $_.MainWindowTitle } | ForEach-Object { $_.Id })
$windows = @($ids | Sort-Object -Unique | ForEach-Object {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$_" -ErrorAction SilentlyContinue
    # Seulement une fenêtre PowerShell qui fait tourner fenetre-demo.ps1 (jamais un autre programme
    # qui aurait repris le même numéro de processus).
    if ($process -and $process.Name -eq 'powershell.exe' -and "$($process.CommandLine)" -like '*fenetre-demo.ps1*') {
        $process
    }
})

function Get-Descendants([int]$parent) {
    $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$parent" -ErrorAction SilentlyContinue)
    foreach ($child in $children) {
        Get-Descendants $child.ProcessId
        $child
    }
}

$cause = $null
try {
    if ($windows.Count -eq 0) {
        Write-Host "Aucune fenêtre de la démo n'est ouverte : rien à arrêter."
    } else {
        foreach ($window in $windows) {
            # D'abord ce que la fenêtre a lancé (API, tâches, ngrok), du plus profond au plus proche,
            # puis la fenêtre elle-même.
            $tree = @(Get-Descendants $window.ProcessId) + $window
            foreach ($process in $tree) {
                Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
            }
            Write-Host "Fermé : fenêtre $($window.ProcessId) et $($tree.Count - 1) programme(s) lancé(s) par elle."
        }
    }
    if (Test-Path $stateFile) { Remove-Item $stateFile }

    # Vérifications : plus rien de la démo ne tourne.
    Start-Sleep -Seconds 2
    $left = @($windows | Where-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue })
    if ($left.Count -gt 0) {
        throw "$($left.Count) fenêtre(s) de la démo ne se sont pas fermées : fermez-les à la main."
    }
    $listener = Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($listener) {
        $owner = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
        $name = if ($owner) { $owner.ProcessName } else { 'programme inconnu' }
        throw "Le port 8000 reste pris par $name (PID $($listener.OwningProcess)) : ce programme n'a pas été lancé par ces scripts, il n'a pas été touché."
    }
} catch {
    $cause = $_.Exception.Message
}

Write-Host ''
if ($cause) {
    Write-Host '❌ Arrêt incomplet.' -ForegroundColor Red
    Write-Host "   Cause : $cause"
} else {
    Write-Host '✅ La démo est arrêtée.' -ForegroundColor Green
    Write-Host '   Mise en veille du PC : de nouveau normale. Docker et MySQL restent lancés.'
}
if ($Pause) { Read-Host "`nAppuyez sur Entrée pour fermer cette fenêtre" | Out-Null }
if ($cause) { exit 1 }
exit 0
