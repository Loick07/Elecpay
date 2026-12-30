"""Mise en ligne de démonstration par ngrok (M1.2) : modèle de configuration et garde-fou du script.

- `deploy/ngrok.env.example` : aucun secret, l'adresse ngrok de Loick, et une fois les secrets tirés
  par `public.ps1 -Step preparer`, une configuration de PRODUCTION acceptée par l'API ;
- `deploy/public.ps1 -Step config` : refuse toute autre base que `elecpay_public` de ce PC, une
  configuration qui n'est pas de production, ou un secret vide (sans rien toucher) ;
- `deploy/public.ps1 -Step utilisateur-mysql` (nouveau PC) : jouée avec un FAUX docker.
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from app.core.config import BACKEND_DIR, Settings

DEPLOY = BACKEND_DIR / "deploy"
DOMAIN = "https://omnivore-pardon-sixth.ngrok-free.dev"
SECRET_KEYS = ("JWT_SECRET", "TWO_FACTOR_KEY", "PAYMENT_WEBHOOK_SECRET", "DEMO_SEED_PASSWORD")
PUBLIC_DB = "mysql+pymysql://elecpay_public:motdepasse-de-test@127.0.0.1:3307/elecpay_public?charset=utf8mb4"


def read_env(path: Path) -> dict[str, str]:
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        text = line.strip()
        if text and not text.startswith("#") and "=" in text:
            key, value = text.split("=", 1)
            values[key.strip()] = value.strip()
    return values


def filled_example() -> dict[str, str]:
    """Le modèle tel que `preparer` le remplit (ici avec des secrets de test)."""
    values = read_env(DEPLOY / "ngrok.env.example")
    values["DATABASE_URL"] = PUBLIC_DB
    for index, key in enumerate(SECRET_KEYS):
        values[key] = f"secret-de-test-{index}-" + "s" * 40
    values["DEMO_SEED_PASSWORD"] = "ElecPay-test-2026"
    return values


def test_the_example_holds_no_secret():
    values = read_env(DEPLOY / "ngrok.env.example")
    for key in (*SECRET_KEYS, "DATABASE_URL", "PROXY_SECRET"):
        assert values[key] == "", f"{key} doit rester vide dans le modèle (tiré sur le PC)"


def test_the_example_points_at_the_ngrok_domain():
    values = read_env(DEPLOY / "ngrok.env.example")
    assert values["RECEIPT_VERIFY_URL"] == f"{DOMAIN}/api/v1/receipts/verify"
    assert values["CORS_ORIGINS"] == DOMAIN
    assert values["TRUSTED_PROXIES"] == "127.0.0.1/32,::1/128"  # l'agent ngrok, sur ce PC
    assert (values["APP_ENV"], values["DEMO_MODE"]) == ("production", "true")


def test_once_filled_it_is_a_valid_production_configuration():
    values = filled_example()
    settings = Settings(_env_file=None, **{key.lower(): value for key, value in values.items()})
    assert settings.is_production
    assert settings.receipt_verify_url == f"{DOMAIN}/api/v1/receipts/verify"
    assert settings.cors_origins == [DOMAIN]
    assert [str(network) for network in settings.trusted_networks] == ["127.0.0.1/32", "::1/128"]
    assert settings.auth_cookie_secure and settings.team_2fa_required


def test_the_real_configuration_file_is_ignored_by_git():
    git = shutil.which("git")
    assert git, "git introuvable"
    ignored = subprocess.run(  # noqa: S603 (git du système, chemins fixes du projet)
        [git, "check-ignore", "deploy/ngrok.env", "deploy/sauvegardes/x.sql"],
        capture_output=True,
        text=True,
        cwd=BACKEND_DIR,
        check=False,
    )
    # Code 0 dès qu'UN chemin est ignoré : on vérifie les deux, un par un.
    assert ignored.returncode == 0
    assert ignored.stdout.split() == ["deploy/ngrok.env", "deploy/sauvegardes/x.sql"]


# --- Garde-fou de public.ps1 (lancé pour de vrai, étape « config » : rien n'est modifié) -------


def find_powershell() -> str | None:
    for exe in ("powershell", "pwsh"):
        if found := shutil.which(exe):
            return found
    return None


SHELL = find_powershell()
needs_powershell = pytest.mark.skipif(SHELL is None, reason="PowerShell introuvable")


def run_config(tmp_path: Path, values: dict[str, str] | None) -> subprocess.CompletedProcess:
    env_file = tmp_path / "ngrok.env"
    if values is not None:
        env_file.write_text("\n".join(f"{k}={v}" for k, v in values.items()), encoding="utf-8")
    return subprocess.run(  # noqa: S603 (PowerShell du système, script du projet)
        [
            SHELL,
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(DEPLOY / "public.ps1"),
            "-Step",
            "config",
            "-EnvFile",
            str(env_file),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


@needs_powershell
@pytest.mark.parametrize(
    ("change", "why"),
    [
        ({"DATABASE_URL": PUBLIC_DB.replace("/elecpay_public?", "/elecpay?")}, "base de démo"),
        ({"DATABASE_URL": PUBLIC_DB.replace("/elecpay_public?", "/elecpay_e2e?")}, "base e2e"),
        ({"DATABASE_URL": PUBLIC_DB.replace("127.0.0.1", "10.0.0.5")}, "autre machine"),
        ({"DATABASE_URL": PUBLIC_DB + "/../elecpay"}, "chemin après le nom"),
        ({"APP_ENV": "development"}, "pas en production"),
        ({"DEMO_MODE": "false"}, "sans mode démo"),
        ({"DEMO_SEED_PASSWORD": ""}, "mot de passe vide"),
        ({"JWT_SECRET": ""}, "secret vide"),
    ],
)
def test_public_script_refuses(tmp_path, change, why):
    result = run_config(tmp_path, {**filled_example(), **change})
    assert result.returncode != 0, why
    assert "Refus" in result.stdout + result.stderr, why


@needs_powershell
def test_public_script_refuses_without_configuration(tmp_path):
    result = run_config(tmp_path, None)
    assert result.returncode != 0
    assert "preparer" in result.stdout + result.stderr


@needs_powershell
def test_public_script_accepts_the_filled_example(tmp_path):
    result = run_config(tmp_path, filled_example())
    assert result.returncode == 0, result.stdout + result.stderr
    assert "Configuration valide" in result.stdout
    assert DOMAIN in result.stdout
    for key in SECRET_KEYS:  # aucun secret affiché
        assert filled_example()[key] not in result.stdout + result.stderr


# --- Secret du relais signé (A11, DA11.1) : tiré une fois, jamais affiché ---------------------


def run_step(
    tmp_path: Path, step: str, *extra: str, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess:
    return subprocess.run(  # noqa: S603 (PowerShell du système, script du projet)
        [
            SHELL,
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(DEPLOY / "public.ps1"),
            "-Step",
            step,
            "-EnvFile",
            str(tmp_path / "ngrok.env"),
            *extra,
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
        env=env,
    )


def write_env(tmp_path: Path, values: dict[str, str]) -> Path:
    env_file = tmp_path / "ngrok.env"
    env_file.write_text("\n".join(f"{k}={v}" for k, v in values.items()), encoding="utf-8")
    return env_file


@needs_powershell
def test_relay_secret_is_drawn_once_and_never_shown(tmp_path):
    env_file = write_env(tmp_path, filled_example())
    first = run_step(tmp_path, "secret-relais", "-SansPressePapiers")
    assert first.returncode == 0, first.stdout + first.stderr
    secret = read_env(env_file)["PROXY_SECRET"]
    assert len(secret) >= 32
    assert secret not in first.stdout + first.stderr  # jamais affiché
    assert "(non affiché)" in first.stdout  # accents corrects (sortie en UTF-8)
    # Les autres valeurs ne bougent pas.
    after = read_env(env_file)
    assert {k: v for k, v in after.items() if k != "PROXY_SECRET"} == {
        k: v for k, v in filled_example().items() if k != "PROXY_SECRET"
    }
    # Deuxième passage : le même secret (Vercel n'a pas à être modifié), toujours pas affiché.
    second = run_step(tmp_path, "secret-relais", "-SansPressePapiers")
    assert second.returncode == 0, second.stdout + second.stderr
    assert read_env(env_file)["PROXY_SECRET"] == secret
    assert "existe déjà" in second.stdout
    assert secret not in second.stdout + second.stderr
    # La configuration reste acceptée en production, et l'étape « config » ne l'affiche pas.
    settings = Settings(_env_file=None, **{k.lower(): v for k, v in after.items()})
    assert settings.proxy_secret.get_secret_value() == secret
    checked = run_config(tmp_path, after)
    assert checked.returncode == 0, checked.stdout + checked.stderr
    assert "secret du relais : True" in checked.stdout
    assert secret not in checked.stdout + checked.stderr


@needs_powershell
def test_relay_secret_refuses_a_configuration_that_is_not_the_public_one(tmp_path):
    values = {
        **filled_example(),
        "DATABASE_URL": PUBLIC_DB.replace("/elecpay_public?", "/elecpay?"),
    }
    env_file = write_env(tmp_path, values)
    before = env_file.read_text(encoding="utf-8")
    result = run_step(tmp_path, "secret-relais", "-SansPressePapiers")
    assert result.returncode != 0
    assert "Refus" in result.stdout + result.stderr
    assert env_file.read_text(encoding="utf-8") == before  # rien n'est écrit


def test_the_script_never_prints_the_relay_secret():
    script = (DEPLOY / "public.ps1").read_text(encoding="utf-8-sig")
    shown = [
        line
        for line in script.splitlines()
        if "$secret" in line and ("Write-Host" in line or "Write-Output" in line)
    ]
    assert shown == []


# --- Démo vivante (V6) : étapes demo-vivante et presentation, activité, sauvegarde --------------


def public_code() -> str:
    text = (DEPLOY / "public.ps1").read_text(encoding="utf-8-sig")
    return "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))


def step_block(step: str) -> str:
    code = public_code()
    start = code.index(f"    '{step}' {{")
    end = code.index("\n    '", start + 1)
    return code[start:end]


def test_the_example_allows_the_living_demo():
    values = read_env(DEPLOY / "ngrok.env.example")
    assert values["DEMO_ACTIVITY"] == "true"
    assert values["DEMO_PROTECTED_PHONES"] == "+242060000101"
    settings = Settings(
        _env_file=None, **{key.lower(): value for key, value in filled_example().items()}
    )
    assert settings.demo_activity
    assert settings.demo_protected_phones == ["+242060000101"]


def test_living_demo_and_presentation_steps():
    living = step_block("demo-vivante")
    assert "Assert-PublicConfig" in living  # base elecpay_public seulement
    assert "scripts.install_living_demo" in living
    assert "DEMO_ACTIVITY=true" in living
    assert "reset_db" not in public_code()
    presentation = step_block("presentation")
    assert "Use-PublicConfig" in presentation
    assert "scripts.prepare_presentation" in presentation


def test_the_tasks_run_the_simulated_activity_every_minute():
    tasks = step_block("taches")
    assert "'demo_activity', 'check_pending_payments'" in tasks  # l'activité, puis sa confirmation


@needs_powershell
def test_living_demo_step_allows_the_activity_without_showing_anything(tmp_path):
    values = {k: v for k, v in filled_example().items() if k != "DEMO_ACTIVITY"}
    env_file = write_env(tmp_path, values)
    result = run_step(tmp_path, "demo-vivante")
    # La base de test elecpay_public n'existe pas ici : la commande Python échoue ensuite, mais
    # l'activité a bien été permise, et aucun secret n'a été affiché.
    assert read_env(env_file)["DEMO_ACTIVITY"] == "true"
    for key in SECRET_KEYS:
        assert values[key] not in result.stdout + result.stderr


@needs_powershell
def test_living_demo_step_refuses_another_database(tmp_path):
    values = {
        **filled_example(),
        "DATABASE_URL": PUBLIC_DB.replace("/elecpay_public?", "/elecpay?"),
    }
    env_file = write_env(tmp_path, values)
    before = env_file.read_text(encoding="utf-8")
    result = run_step(tmp_path, "demo-vivante")
    assert result.returncode != 0
    assert "Refus" in result.stdout + result.stderr
    assert env_file.read_text(encoding="utf-8") == before


def test_the_backup_goes_to_an_ignored_folder_and_is_never_shown():
    """Exigence de Loick : la sauvegarde est écrite dans un dossier ignoré par git
    (deploy/sauvegardes, testé plus haut avec git check-ignore), jamais affichée."""
    code = public_code()
    assert "$backups = Join-Path $deploy 'sauvegardes'" in code
    backup = step_block("sauvegarde")
    assert "--result-file=" in backup  # mysqldump écrit dans un fichier, pas à l'écran
    assert "Join-Path $backups $name" in backup
    shown = [line.strip() for line in backup.splitlines() if "Write-Host" in line]
    assert shown == ['Write-Host "Sauvegarde : $(Join-Path $backups $name)"']  # le chemin seulement
    for leak in ("Get-Content", "Write-Output", "cat ", "type "):
        assert leak not in backup, leak
    assert "Select-Object -Skip 14" in backup  # 14 sauvegardes gardées


def test_accents_are_shown_correctly():
    """« dÚmo », « tÔches » vus par Loick le 06/12/2026 : Python et PowerShell en UTF-8."""
    code = public_code()
    assert "$env:PYTHONIOENCODING = 'utf-8'" in code
    assert "[Console]::OutputEncoding = [Text.Encoding]::UTF8" in code


# --- Nouveau PC (7.9) : utilisateur MySQL de la démo, après l'import -----------------------------
#
# JAMAIS le vrai docker ici : sur le PC de Loick, l'étape remplacerait le mot de passe de la vraie
# base par celui du test. Le faux docker est SEUL dans le PATH (le vrai est donc introuvable) ; il
# note ses arguments et la requête reçue, et recopie la requête dans ses erreurs, comme MySQL.
# Selon la console, PowerShell 5.1 ajoute une marque d'ordre (BOM) : mysql l'ignore, lui aussi.

PASSWORD = "motdepasse-de-test"  # celui de PUBLIC_DB
FAKE_DOCKER = """\
import json, pathlib, sys
here = pathlib.Path(__file__).parent
sql = sys.stdin.buffer.read().decode("utf-8-sig")
with (here / "calls.jsonl").open("a", encoding="utf-8") as calls:
    calls.write(json.dumps({"args": sys.argv[1:], "sql": sql}) + "\\n")
if "information_schema" in sql:
    if (here / "imported").exists():
        print("SCHEMA_NAME\\nelecpay_public")
elif (here / "broken").exists():
    sys.exit("ERROR 1064 (42000) at line 1: syntax error near " + sql)
"""


class FakeDocker:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        folder.mkdir()
        script = folder / "fake_docker.py"
        script.write_text(FAKE_DOCKER, encoding="utf-8")
        if os.name == "nt":
            launcher = folder / "docker.cmd"
            launcher.write_text(f'@"{sys.executable}" "{script}" %*\n', encoding="utf-8")
        else:
            launcher = folder / "docker"
            launcher.write_text(
                f'#!/bin/sh\nexec "{sys.executable}" "{script}" "$@"\n', encoding="utf-8"
            )
            launcher.chmod(0o755)
        self.env = {**os.environ, "PATH": str(folder)}

    def set(self, state: str) -> None:
        """`imported` : la base est là ; `broken` : MySQL refuse la requête."""
        (self.folder / state).touch()

    def calls(self) -> list[dict]:
        log = self.folder / "calls.jsonl"
        if not log.exists():
            return []
        return [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()]

    def user_requests(self) -> list[list[str]]:
        """Requêtes envoyées, sans la lecture « la base existe-t-elle ? »."""
        return [
            call["sql"].splitlines()
            for call in self.calls()
            if "information_schema" not in call["sql"]
        ]


@pytest.fixture
def fake_docker(tmp_path) -> FakeDocker:
    return FakeDocker(tmp_path / "bin")


def user_sql(password: str) -> list[str]:
    return [
        f"CREATE USER IF NOT EXISTS 'elecpay_public'@'%' IDENTIFIED BY '{password}';",
        f"ALTER USER 'elecpay_public'@'%' IDENTIFIED BY '{password}';",
        "GRANT ALL PRIVILEGES ON elecpay_public.* TO 'elecpay_public'@'%';",
        "FLUSH PRIVILEGES;",
    ]


@needs_powershell
def test_the_mysql_user_is_created_again_and_the_step_can_be_repeated(tmp_path, fake_docker):
    env_file = write_env(tmp_path, filled_example())
    before = env_file.read_bytes()
    fake_docker.set("imported")
    for _ in range(2):  # la deuxième fois, l'utilisateur existe : mot de passe et droits à jour
        result = run_step(tmp_path, "utilisateur-mysql", env=fake_docker.env)
        assert result.returncode == 0, result.stdout + result.stderr
        assert "Utilisateur MySQL elecpay_public prêt" in result.stdout
        assert PASSWORD not in result.stdout + result.stderr  # jamais affiché
    assert fake_docker.user_requests() == [user_sql(PASSWORD), user_sql(PASSWORD)]
    # Le mot de passe ne passe que par l'entrée standard : jamais dans une ligne de commande.
    for call in fake_docker.calls():
        assert call["args"] == ["exec", "-i", "elecpay-mysql", "mysql", "-uroot", "-proot"]
    assert env_file.read_bytes() == before  # ngrok.env n'est que lu


@needs_powershell
def test_the_mysql_password_is_read_like_the_api_does_and_quoted(tmp_path, fake_docker):
    """Dans une adresse, « ' » s'écrit %27 et « \\ » %5C ; dans une chaîne SQL, '' et \\\\."""
    url = PUBLIC_DB.replace(PASSWORD, "l%27ap%5Cos:trophe")
    write_env(tmp_path, {**filled_example(), "DATABASE_URL": url})
    fake_docker.set("imported")
    result = run_step(tmp_path, "utilisateur-mysql", env=fake_docker.env)
    assert result.returncode == 0, result.stdout + result.stderr
    assert fake_docker.user_requests() == [user_sql("l''ap\\\\os:trophe")]


@needs_powershell
def test_no_mysql_user_before_the_import(tmp_path, fake_docker):
    write_env(tmp_path, filled_example())
    result = run_step(tmp_path, "utilisateur-mysql", env=fake_docker.env)
    assert result.returncode != 0
    assert "Refus" in result.stdout + result.stderr
    assert len(fake_docker.calls()) == 1  # la base a été cherchée…
    assert fake_docker.user_requests() == []  # …et rien n'a été créé à la place


@needs_powershell
@pytest.mark.parametrize(
    "change",
    [
        {"DATABASE_URL": PUBLIC_DB.replace("/elecpay_public?", "/elecpay?")},
        {"DATABASE_URL": PUBLIC_DB.replace("//elecpay_public:", "//root:")},
        {"APP_ENV": "development"},
    ],
    ids=["autre base", "autre utilisateur", "pas en production"],
)
def test_the_mysql_user_step_refuses_another_configuration(tmp_path, fake_docker, change):
    write_env(tmp_path, {**filled_example(), **change})
    fake_docker.set("imported")
    result = run_step(tmp_path, "utilisateur-mysql", env=fake_docker.env)
    assert result.returncode != 0
    assert "Refus" in result.stdout + result.stderr
    assert PASSWORD not in result.stdout + result.stderr
    assert fake_docker.calls() == []  # MySQL n'est même pas contacté


@needs_powershell
def test_a_mysql_error_never_shows_the_password(tmp_path, fake_docker):
    write_env(tmp_path, filled_example())
    fake_docker.set("imported")
    fake_docker.set("broken")  # l'erreur de MySQL recopie la requête, donc le mot de passe
    result = run_step(tmp_path, "utilisateur-mysql", env=fake_docker.env)
    assert result.returncode != 0
    assert fake_docker.user_requests() == [user_sql(PASSWORD)]
    assert "Utilisateur MySQL elecpay_public prêt" not in result.stdout
    assert PASSWORD not in result.stdout + result.stderr


def test_the_mysql_user_step_writes_the_password_nowhere():
    step = step_block("utilisateur-mysql")
    assert "Assert-PublicConfig" in step  # base elecpay_public seulement
    # Use-PublicConfig laisserait DATABASE_URL dans la fenêtre PowerShell de Loick.
    for elsewhere in ("Use-PublicConfig", "env:", "WriteAll", "Set-Content", "Add-Content"):
        assert elsewhere not in step, elsewhere
    for elsewhere in ("Out-File", "Tee-Object", "Set-Clipboard", "Start-Transcript"):
        assert elsewhere not in step, elsewhere
    shown = [line for line in step.splitlines() if "Write-" in line]
    assert len(shown) == 2
    assert not any("$password" in line or "$values" in line for line in shown)
    for forbidden in ("CREATE DATABASE", "DROP ", "New-Secret", "reset_db"):
        assert forbidden not in step, forbidden


def test_the_exported_databases_are_ignored_by_git():
    """`transfert/` (exports pour changer de PC) contient les comptes : jamais dans le dépôt."""
    git = shutil.which("git")
    assert git, "git introuvable"
    ignored = subprocess.run(  # noqa: S603 (git du système, chemin fixe du projet)
        [git, "check-ignore", "../transfert/elecpay_public.sql"],
        capture_output=True,
        text=True,
        cwd=BACKEND_DIR,
        check=False,
    )
    assert ignored.returncode == 0
    assert ignored.stdout.split() == ["../transfert/elecpay_public.sql"]
