"""Démo publique en un double-clic (docs/DEPLOIEMENT.md, section 7.6) : scripts de `deploy/`.

- syntaxe : chaque script PowerShell est lu sans erreur par l'analyseur de PowerShell ;
- encodage : UTF-8 AVEC marque d'ordre (Windows PowerShell 5.1 lit sinon les accents et le tiret
  « — » des titres de fenêtres comme du texte ANSI), et aucune apostrophe ni guillemet
  typographique (PowerShell les prend pour des fins de chaîne : défaut trouvé le 29/11/2026) ;
- le fichier d'état de la démo (numéros des fenêtres) est ignoré par git ;
- règles de Loick : aucun secret lu ni affiché, aucune autre base que `elecpay_public`, aucun
  démarrage automatique avec Windows.
Les scripts eux-mêmes ont été joués pour de vrai sur le PC de Loick (rapport du 29/11/2026).
"""

import shutil
import subprocess

import pytest

from app.core.config import BACKEND_DIR

DEPLOY = BACKEND_DIR / "deploy"
DEMO_SCRIPTS = (
    "demarrer-demo.ps1",
    "arreter-demo.ps1",
    "fenetre-demo.ps1",
    "creer-raccourcis.ps1",
    "preparer-presentation.ps1",
)
ALL_SCRIPTS = sorted(path.name for path in DEPLOY.glob("*.ps1"))
BOM = b"\xef\xbb\xbf"
TYPOGRAPHIC_QUOTES = "‘’“”"


def code_lines(name: str) -> list[str]:
    """Lignes de code d'un script, sans les commentaires de ligne."""
    text = (DEPLOY / name).read_text(encoding="utf-8-sig")
    return [line for line in text.splitlines() if not line.lstrip().startswith("#")]


def test_the_demo_scripts_are_all_there():
    assert set(DEMO_SCRIPTS) <= set(ALL_SCRIPTS)


@pytest.mark.parametrize("name", ALL_SCRIPTS)
def test_utf8_with_byte_order_mark(name):
    data = (DEPLOY / name).read_bytes()
    assert data.startswith(BOM), f"{name} : UTF-8 avec marque d'ordre obligatoire (PowerShell 5.1)"
    data[len(BOM) :].decode("utf-8")  # lève une erreur si ce n'est pas de l'UTF-8


@pytest.mark.parametrize("name", ALL_SCRIPTS)
def test_no_typographic_quote(name):
    text = (DEPLOY / name).read_text(encoding="utf-8-sig")
    found = [
        f"ligne {number}"
        for number, line in enumerate(text.splitlines(), start=1)
        if any(char in line for char in TYPOGRAPHIC_QUOTES)
    ]
    assert found == [], f"{name} : apostrophe ou guillemet typographique ({', '.join(found)})"


def test_the_demo_state_file_is_ignored_by_git():
    git = shutil.which("git")
    assert git, "git introuvable"
    ignored = subprocess.run(  # noqa: S603 (git du système, chemin fixe du projet)
        [git, "check-ignore", "deploy/.etat-demo.json"],
        capture_output=True,
        text=True,
        cwd=BACKEND_DIR,
        check=False,
    )
    assert ignored.returncode == 0
    assert ignored.stdout.split() == ["deploy/.etat-demo.json"]


@pytest.mark.parametrize("name", DEMO_SCRIPTS)
def test_no_secret_read_and_no_other_database(name):
    code = "\n".join(code_lines(name))
    # La configuration secrète n'est lue que par public.ps1, qui ne l'affiche jamais.
    assert "ngrok.env" not in code
    # L'authtoken reste dans la configuration de ngrok : aucun script ne la lit ni ne l'affiche.
    assert "ngrok config" not in code
    assert "ngrok.yml" not in code
    for other in ("elecpay_e2e", "elecpay_test", "elecpay_admin", "reset_db", "DROP DATABASE"):
        assert other not in code, f"{name} : {other}"


@pytest.mark.parametrize("name", DEMO_SCRIPTS)
def test_no_automatic_start_with_windows(name):
    code = "\n".join(code_lines(name)).lower()
    for autostart in (
        "shell:startup",
        "\\startup",
        "register-scheduledtask",
        "schtasks",
        "currentversion\\run",
    ):
        assert autostart not in code, f"{name} : {autostart}"


def test_the_shortcuts_go_to_the_desktop_by_default():
    code = "\n".join(code_lines("creer-raccourcis.ps1"))
    assert "GetFolderPath('Desktop')" in code
    assert "ElecPay — Démarrer la démo" in code
    assert "ElecPay — Arrêter la démo" in code
    assert "ElecPay — Préparer une présentation" in code  # démo vivante (V6)
    assert "preparer-presentation.ps1" in code


def test_preparing_a_presentation_goes_through_the_public_script():
    code = "\n".join(code_lines("preparer-presentation.ps1"))
    assert "-Step presentation" in code  # garde-fous de public.ps1 (base elecpay_public seulement)
    assert "-Pause" in code or "$Pause" in code


def find_powershell() -> str | None:
    for exe in ("powershell", "pwsh"):
        if found := shutil.which(exe):
            return found
    return None


SHELL = find_powershell()


@pytest.mark.skipif(SHELL is None, reason="PowerShell introuvable")
@pytest.mark.parametrize("name", ALL_SCRIPTS)
def test_powershell_parses_the_script(name):
    command = (
        "$tokens = $null; $errors = $null; "
        "[void][System.Management.Automation.Language.Parser]::ParseFile("
        f"'{DEPLOY / name}', [ref]$tokens, [ref]$errors); "
        'foreach ($e in $errors) { "ligne $($e.Extent.StartLineNumber) : $($e.Message)" }; '
        "exit $errors.Count"
    )
    result = subprocess.run(  # noqa: S603 (PowerShell du système, analyse seulement)
        [SHELL, "-NoProfile", "-NonInteractive", "-Command", command],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    assert result.returncode == 0, f"{name} : {result.stdout}{result.stderr}"
