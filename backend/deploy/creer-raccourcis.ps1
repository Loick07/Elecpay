# Crée trois raccourcis sur le Bureau (à lancer UNE fois, par Loick ; docs/DEPLOIEMENT.md, 7.6) :
#   « ElecPay — Démarrer la démo »  -> demarrer-demo.ps1
#   « ElecPay — Arrêter la démo »   -> arreter-demo.ps1
#   « ElecPay — Préparer une présentation » -> preparer-presentation.ps1 (démo vivante, 7.8)
# Depuis backend/ :
#   .\deploy\creer-raccourcis.ps1
# Un double-clic ouvre une fenêtre qui montre chaque étape, puis le résumé ✅ ou ❌ ; elle attend
# Entrée avant de se fermer. Rien n'est ajouté au démarrage de Windows.
param(
    # Dossier des raccourcis (par défaut le Bureau ; un autre dossier sert aux essais).
    [string]$Dossier = [Environment]::GetFolderPath('Desktop')
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$deploy = $PSScriptRoot
$backend = Split-Path $deploy -Parent
$powershell = Join-Path $PSHOME 'powershell.exe'
$shell = New-Object -ComObject WScript.Shell

$shortcuts = @(
    @{ Name = 'ElecPay — Démarrer la démo'; Script = 'demarrer-demo.ps1'
       Text = 'Lance la démo publique ElecPay (Docker, API, tâches, ngrok) et la vérifie.' },
    @{ Name = 'ElecPay — Arrêter la démo'; Script = 'arreter-demo.ps1'
       Text = 'Arrête la démo publique ElecPay et rétablit la mise en veille normale.' },
    @{ Name = 'ElecPay — Préparer une présentation'; Script = 'preparer-presentation.ps1'
       Text = 'Avant une présentation : Arnaud a au moins 2 factures à payer, dont 1 en retard.' }
)
foreach ($item in $shortcuts) {
    $path = Join-Path $Dossier "$($item.Name).lnk"
    $link = $shell.CreateShortcut($path)
    $link.TargetPath = $powershell
    $link.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $deploy $item.Script)`" -Pause"
    $link.WorkingDirectory = $backend
    $link.Description = $item.Text
    $link.Save()
    Write-Host "Raccourci créé : $path"
}
Write-Host ''
Write-Host '✅ Les trois raccourcis sont prêts : double-cliquez dessus.'
