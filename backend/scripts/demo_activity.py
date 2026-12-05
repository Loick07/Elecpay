"""Activité de paiement simulée de la démo vivante (voir app/simulators/activity.py).

Usage, depuis backend/ :
    python -m scripts.demo_activity

Lancée chaque minute par les tâches de la démo publique (deploy/public.ps1 -Step taches).
Ne fait rien sans DEMO_MODE=true ET DEMO_ACTIVITY=true. Idempotente. Sous le verrou commun des
tâches : en pause pendant une préparation (démo vivante, présentation).
Les paiements commencés ici sont confirmés par `scripts.check_pending_payments`.
"""

import sys

import app.db.models  # noqa: F401 — enregistre TOUTES les tables (clés étrangères des insertions)
from app.core.config import get_settings
from app.core.task_lock import run_task
from app.db.base import utcnow
from app.db.session import get_engine, get_sessionmaker
from app.integrations.payment_providers.factory import get_payment_provider
from app.simulators.activity import run_activity

DISABLED = "Activité simulée désactivée (DEMO_MODE et DEMO_ACTIVITY doivent valoir true)."


def _run() -> int:
    settings = get_settings()
    if not (settings.demo_mode and settings.demo_activity):
        print(DISABLED)
        return 0
    with get_sessionmaker()() as session:
        counts = run_activity(
            session, provider=get_payment_provider(settings), settings=settings, now=utcnow()
        )
        session.commit()
    started = {kind: count for kind, count in counts.items() if kind.startswith("started_")}
    if started:
        print("Activité simulée : " + ", ".join(f"{k} {v}" for k, v in sorted(started.items())))
    return 0


def main() -> int:
    """Sous le verrou commun des tâches de la démo : en pause pendant une préparation."""
    return run_task(_run, get_engine())


if __name__ == "__main__":
    sys.exit(main())
