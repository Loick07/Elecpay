"""Relais signé du back-office (A11, décision DA11.1, accord de Loick du 01/12/2026).

Chemin en ligne : navigateur → Vercel (relais du back-office) → ngrok → API. Sans relais signé,
l'API prendrait l'adresse de Vercel pour celle de chaque membre de l'équipe (journal faussé,
limites partagées). Le relais envoie l'IP du navigateur dans `X-ElecPay-Client-IP` avec le secret
partagé dans `X-ElecPay-Relay-Secret` ; l'API ne la croit qu'avec le bon secret.
"""

import json
import logging

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from sqlalchemy import select

from app.core.config import Settings
from app.core.request_context import RELAY_IP_HEADER, RELAY_SECRET_HEADER, relayed_client_ip
from app.core.security import hash_password
from app.db.session import get_db
from app.main import create_app
from app.modules.audit.models import AuditLog
from app.modules.auth.models import RefreshToken
from app.modules.users.models import UserRole
from tests.factories import make_user

SECRET = "secret-du-relais-de-test-" + "r" * 40
WRONG = "mauvais-secret-du-relais-" + "w" * 40
VERCEL = "76.76.21.21"  # l'adresse que l'API verrait sans relais signé
BROWSER = "41.202.1.1"  # le vrai navigateur, à Brazzaville
BILLS = "/api/v1/bills"


def make_client(test_settings, db_session, **overrides) -> TestClient:
    """Comme en ligne : la requête arrive de l'agent ngrok (127.0.0.1, proxy de confiance) avec
    l'adresse de Vercel dans X-Forwarded-For."""
    settings = test_settings.model_copy(
        update={"trusted_proxies": ["127.0.0.1/32"], "proxy_secret": SecretStr(SECRET)} | overrides
    )
    app = create_app(settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, raise_server_exceptions=False, client=("127.0.0.1", 50000))


def relayed(secret: str | None = SECRET, ip: str = BROWSER) -> dict[str, str]:
    headers = {"X-Forwarded-For": VERCEL, RELAY_IP_HEADER: ip}
    if secret is not None:
        headers[RELAY_SECRET_HEADER] = secret
    return headers


# --- Règle ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("ip", "presented", "expected", "result"),
    [
        (BROWSER, SECRET, SECRET, BROWSER),  # bon secret : l'IP du navigateur
        (" 2001:db8::7 ", SECRET, SECRET, "2001:db8::7"),
        (BROWSER, WRONG, SECRET, None),  # mauvais secret : ignoré
        (BROWSER, None, SECRET, None),  # secret absent : ignoré
        (BROWSER, SECRET[:-1], SECRET, None),  # presque le bon : ignoré
        (BROWSER, SECRET, "", None),  # aucun secret configuré : ignoré
        (BROWSER, "", "", None),
        ("pas-une-ip", SECRET, SECRET, None),  # adresse invalide : ignorée
        ("41.202.1.1, 10.0.0.1", SECRET, SECRET, None),  # une seule adresse
        (None, SECRET, SECRET, None),
        (BROWSER, "sécrét-non-ascii", SECRET, None),  # jamais d'erreur sur un en-tête bizarre
    ],
)
def test_relayed_ip_is_believed_only_with_the_right_secret(ip, presented, expected, result):
    assert relayed_client_ip(ip, presented, expected) == result


def test_the_secret_must_be_long_and_is_never_shown_in_errors(test_settings, monkeypatch):
    base = {"database_url": "mysql+pymysql://u:p@127.0.0.1:3307/x", "jwt_secret": "j" * 40}
    short = "trop-court-" + "c" * 10
    with pytest.raises(ValidationError, match="PROXY_SECRET doit faire au moins 32") as error:
        Settings(_env_file=None, **base, proxy_secret=short)
    assert short not in str(error.value)  # la valeur saisie n'est pas recopiée
    # Cas général : un réglage manquant ne recopie aucune autre valeur (secrets compris).
    jwt = "jwt-secret-qui-ne-doit-pas-s-afficher-" + "x" * 20
    monkeypatch.delenv("DATABASE_URL", raising=False)  # défini dans l'environnement de la CI
    with pytest.raises(ValidationError, match="database_url") as missing:
        Settings(_env_file=None, jwt_secret=jwt, proxy_secret=SECRET)
    assert jwt not in str(missing.value)
    assert SECRET not in str(missing.value)
    configured = Settings(_env_file=None, **base, proxy_secret=SECRET)
    assert SECRET not in repr(configured)  # SecretStr : affiché « ********** »
    assert SECRET not in str(configured.model_dump())
    assert test_settings.model_copy().proxy_secret.get_secret_value() == ""  # facultatif


# --- Journal d'activité et limites ----------------------------------------------------------


def deactivate(client, auth_headers, db_session, headers) -> AuditLog:
    admin = make_user(db_session, role=UserRole.ADMIN)
    target = make_user(db_session)
    response = client.post(
        f"/api/v1/admin/users/{target.id}/deactivate",
        json={"reason": "Demande du titulaire"},
        headers=auth_headers(admin) | headers,
    )
    assert response.status_code == 200, response.text
    return db_session.scalars(
        select(AuditLog).where(
            AuditLog.action == "user.deactivate", AuditLog.entity_id == target.id
        )
    ).one()


def test_the_journal_records_the_browser_ip(test_settings, db_session, auth_headers):
    with make_client(test_settings, db_session) as client:
        assert deactivate(client, auth_headers, db_session, relayed()).ip == BROWSER


@pytest.mark.parametrize(
    ("headers", "why"),
    [
        (relayed(WRONG), "mauvais secret"),
        (relayed(None), "secret absent"),
        (relayed(ip="pas-une-ip"), "adresse invalide"),
    ],
)
def test_without_the_right_secret_the_relay_header_is_ignored(
    test_settings, db_session, auth_headers, headers, why
):
    with make_client(test_settings, db_session) as client:
        log = deactivate(client, auth_headers, db_session, headers)
    assert log.ip == VERCEL, why  # comme avant : l'adresse vue par le proxy de confiance


def test_without_a_configured_secret_the_header_is_ignored(test_settings, db_session, auth_headers):
    with make_client(test_settings, db_session, proxy_secret=SecretStr("")) as client:
        assert deactivate(client, auth_headers, db_session, relayed()).ip == VERCEL


def test_each_browser_has_its_own_limit(test_settings, db_session):
    with make_client(test_settings, db_session, rate_limit_per_minute=1) as client:
        first = client.get(BILLS, headers=relayed(ip="41.202.1.1"))
        other = client.get(BILLS, headers=relayed(ip="41.202.1.2"))
        again = client.get(BILLS, headers=relayed(ip="41.202.1.1"))
    assert (first.status_code, other.status_code, again.status_code) == (401, 401, 429)


def test_counter_test_without_the_secret_the_whole_team_shares_vercel_limit(
    test_settings, db_session
):
    """Contre-essai : avec un mauvais secret, deux navigateurs différents comptent comme un seul
    (l'adresse de Vercel) : le second est bloqué. C'est ce que le relais signé évite."""
    with make_client(test_settings, db_session, rate_limit_per_minute=1) as client:
        first = client.get(BILLS, headers=relayed(WRONG, ip="41.202.1.1"))
        other = client.get(BILLS, headers=relayed(WRONG, ip="41.202.1.2"))
    assert (first.status_code, other.status_code) == (401, 429)


# --- Le secret n'est jamais écrit -----------------------------------------------------------


def test_the_secret_never_appears_in_the_api_logs_nor_in_the_activity_journal(
    test_settings, db_session, auth_headers, caplog, capsys
):
    password = "Correct2026!"
    member = make_user(db_session, password_hash=hash_password(password))
    with (
        caplog.at_level(logging.DEBUG),
        make_client(test_settings, db_session, log_level="DEBUG", log_format="json") as client,
    ):
        # Bon secret, mauvais secret, connexion réussie, connexion refusée, action d'un admin,
        # route inconnue : tout ce qui peut écrire dans les journaux.
        ok = client.post(
            "/api/v1/auth/login",
            json={"phone": member.phone, "password": password},
            headers=relayed(),
        )
        refused = client.post(
            "/api/v1/auth/login",
            json={"phone": member.phone, "password": "Mauvais2026!"},
            headers=relayed(WRONG),
        )
        client.get("/api/v1/route-inconnue", headers=relayed())
        deactivate(client, auth_headers, db_session, relayed())
    assert ok.status_code == 200, ok.text
    assert refused.status_code == 401

    written = capsys.readouterr()
    logs = written.out + written.err
    records = "\n".join(
        f"{record.getMessage()} {json.dumps(record.__dict__, default=str)}"
        for record in caplog.records
    )
    assert "elecpay.http" in records  # les journaux ont bien été capturés
    for secret in (SECRET, WRONG):
        assert secret not in logs
        assert secret not in records

    journal = db_session.scalars(select(AuditLog)).all()
    assert journal, "des actions ont été inscrites au journal d'activité"
    sessions = db_session.scalars(select(RefreshToken)).all()
    stored = json.dumps(
        [[log.action, log.ip, log.user_agent, log.before_json, log.after_json] for log in journal]
        + [[session.family_id, session.user_agent] for session in sessions],
        default=str,
    )
    for secret in (SECRET, WRONG):
        assert secret not in stored
    assert BROWSER in stored  # la vraie IP, elle, est bien inscrite
