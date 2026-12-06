"""Démo vivante : tournées, population de fond et 3e compteur d'Arnaud, sur une base EXISTANTE.

Usage, depuis backend/ :
    python -m scripts.install_living_demo

Lancée une fois par `deploy/public.ps1 -Step demo-vivante` (base elecpay_public). Sans reset_db,
sans supprimer ni modifier une facture, idempotente (voir app/simulators/population.py).
Seulement en mode démo. Les tâches de la démo sont en pause pendant l'installation (verrou
commun) ; si une tâche écrit depuis plus de 2 minutes, la commande refuse sans rien toucher.
"""

import sys
import time

import app.db.models  # noqa: F401 — enregistre TOUTES les tables (clés étrangères des insertions)
from app.core.config import get_settings
from app.core.task_lock import BUSY_MESSAGE, PREPARATION_WAIT_SECONDS, demo_tasks_lock
from app.core.timezone import local_date
from app.db.base import utcnow
from app.db.session import get_engine, get_sessionmaker
from app.simulators.population import install_living_demo

NOT_DEMO = "Refusé : seulement en mode démo (DEMO_MODE=true)."
SHOWN = (
    ("routes_assigned", "compteurs existants répartis sur les tournées A1 à A4"),
    ("background_people", "abonnés de fond ajoutés"),
    ("meters", "compteurs ajoutés"),
    ("arnaud_third_meter", "3e compteur d'Arnaud (tournée B1)"),
    ("receipts", "reçus d'historique"),
)


def main() -> int:
    settings = get_settings()
    if not settings.demo_mode:
        print(NOT_DEMO, file=sys.stderr)
        return 1
    started = time.perf_counter()
    with demo_tasks_lock(get_engine(), wait_seconds=PREPARATION_WAIT_SECONDS) as held:
        if not held:
            print(BUSY_MESSAGE, file=sys.stderr)
            return 1
        print("Tâches de la démo en pause pendant l'installation…")
        with get_sessionmaker()() as session:
            report = install_living_demo(session, today=local_date(utcnow()), settings=settings)
            session.commit()
    for key, label in SHOWN:
        print(f"  {report.counts[key]:>6}  {label}")
    for reason in report.skipped:
        print(f"  déjà fait : {reason}")
    print(f"Démo vivante installée en {time.perf_counter() - started:.0f} s.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
