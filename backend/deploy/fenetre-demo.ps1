# Une fenêtre de la démo publique, ouverte par demarrer-demo.ps1 (ne pas lancer à la main) :
#   -Role api      « ElecPay — API »     : .\deploy\public.ps1 -Step api
#   -Role taches   « ElecPay — Tâches »  : .\deploy\public.ps1 -Step taches
#   -Role ngrok    « ElecPay — ngrok »   : ngrok http 8000 --url=omnivore-pardon-sixth.ngrok-free.dev
#
# Tant que la fenêtre est ouverte, elle EMPÊCHE LA MISE EN VEILLE du PC (SetThreadExecutionState,
# ES_SYSTEM_REQUIRED | ES_CONTINUOUS) : Windows rend la veille normale dès que la fenêtre se ferme,
# même si elle est fermée brutalement. L'écran, lui, peut toujours s'éteindre.
# Aucun secret n'est affiché : public.ps1 lit deploy\ngrok.env sans l'écrire à l'écran, et ngrok
# garde son authtoken dans sa propre configuration.
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('api', 'taches', 'ngrok')]
    [string]$Role
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$titles = @{ api = 'ElecPay — API'; taches = 'ElecPay — Tâches'; ngrok = 'ElecPay — ngrok' }
$Host.UI.RawUI.WindowTitle = $titles[$Role]
$deploy = $PSScriptRoot
$backend = Split-Path $deploy -Parent
$public = Join-Path $deploy 'public.ps1'
$domain = 'omnivore-pardon-sixth.ngrok-free.dev'

Add-Type -Namespace ElecPayDemo -Name Veille -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll")]
public static extern uint SetThreadExecutionState(uint flags);
'@
$ES_CONTINUOUS = [uint32]2147483648      # 0x80000000
$ES_SYSTEM_REQUIRED = [uint32]1          # 0x00000001

Set-Location $backend
try {
    [void][ElecPayDemo.Veille]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED)
    Write-Host "$($titles[$Role]) · mise en veille du PC empêchée tant que cette fenêtre est ouverte."
    Write-Host 'Pour tout arrêter : « ElecPay — Arrêter la démo » (ou .\deploy\arreter-demo.ps1).'
    Write-Host ''
    switch ($Role) {
        'api' { & $public -Step api }
        'taches' { & $public -Step taches }
        'ngrok' { & ngrok http 8000 "--url=$domain" }
    }
    Write-Host ''
    Write-Host "$($titles[$Role]) s'est arrêté(e)."
} catch {
    Write-Host ''
    Write-Host "ERREUR : $($_.Exception.Message)" -ForegroundColor Red
} finally {
    [void][ElecPayDemo.Veille]::SetThreadExecutionState($ES_CONTINUOUS)
}
# La fenêtre reste ouverte pour lire ce qui s'est passé (fermée par arreter-demo.ps1).
Read-Host 'Appuyez sur Entrée pour fermer cette fenêtre' | Out-Null
