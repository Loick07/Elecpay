"""« Préparer une présentation » : Arnaud a au moins 2 factures à payer, dont 1 en retard.

Usage, depuis backend/ :
    python -m scripts.prepare_presentation

Lancée par le raccourci « ElecPay — Préparer une présentation » (deploy/public.ps1 -Step
presentation). Relançable sans limite : rien n'est créé si Arnaud a déjà ce qu'il faut. Jamais
une facture supprimée ni modifiée (voir app/simulators/presentation.py). Seulement en mode démo.
Les tâches de la démo sont mises en pause le temps de la préparation (verrou commun).
"""

import sys

import app.db.models  # noqa: F401 — enregistre TOUTES les tables (clés étrangères des insertions)
from app.core.config import get_settings
from app.core.money import format_fcfa
from app.core.task_lock import BUSY_MESSAGE, PREPARATION_WAIT_SECONDS, demo_tasks_lock
from app.core.timezone import local_date
from app.db.base import utcnow
from app.db.session import get_engine, get_sessionmaker
from app.simulators.presentation import prepare_presentation

NOT_DEMO = "Refusé : seulement en mode démo (DEMO_MODE=true)."


def main() -> int:
    settings = get_settings()
    if not settings.demo_mode:
        print(NOT_DEMO, file=sys.stderr)
        return 1
    with demo_tasks_lock(get_engine(), wait_seconds=PREPARATION_WAIT_SECONDS) as held:
        if not held:
            print(BUSY_MESSAGE, file=sys.stderr)
            return 1
        with get_sessionmaker()() as session:
            report = prepare_presentation(session, today=local_date(utcnow()), settings=settings)
            session.commit()
    if report.new_meter:
        print(f"Nouveau logement pour Arnaud : {report.new_meter} (2 factures émises).")
    else:
        print("Rien à créer : Arnaud avait déjà ce qu'il faut.")
    after = report.after
    print(
        f"Prêt : Arnaud a {after.to_pay} factures à payer, dont {after.overdue} en retard "
        f"({format_fcfa(after.amount)})."
    )
    return 0 if after.ready else 1


if __name__ == "__main__":
    sys.exit(main())
