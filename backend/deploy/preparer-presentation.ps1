# « Préparer une présentation » (démo vivante ; docs/DEPLOIEMENT.md, section 7.8).
# Raccourci « ElecPay — Préparer une présentation », à lancer avant chaque présentation, ou
# depuis backend/ :
#   .\deploy\preparer-presentation.ps1
# Garantit qu'Arnaud Mavoungou a au moins 2 factures à payer, dont 1 en retard (un nouveau
# logement seulement s'il en manque). Relançable sans limite ; jamais une facture supprimée ni
# modifiée. La démo (Docker et MySQL) doit être lancée. Les tâches de la démo sont mises en
# pause le temps de la préparation ; si elles écrivent depuis plus de 2 minutes, rien n'est fait.
param(
    # Lancé par le raccourci : attend Entrée avant de fermer la fenêtre du résumé.
    [switch]$Pause
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$public = Join-Path $PSScriptRoot 'public.ps1'
$cause = $null
Write-Host 'Préparation de la présentation (compte d''Arnaud Mavoungou)...'
Write-Host ''
try {
    & $public -Step presentation | ForEach-Object { Write-Host $_ }
} catch {
    $cause = $_.Exception.Message
}

Write-Host ''
if ($cause) {
    Write-Host '❌ Présentation non préparée.' -ForegroundColor Red
    Write-Host "   Cause : $cause"
    Write-Host '   Vérifiez que la démo est lancée (raccourci « ElecPay — Démarrer la démo »), puis relancez.'
} else {
    Write-Host '✅ Présentation prête : Arnaud a des factures à payer, dont une en retard.' -ForegroundColor Green
}
if ($Pause) { Read-Host "`nAppuyez sur Entrée pour fermer cette fenêtre" | Out-Null }
if ($cause) { exit 1 }
exit 0
