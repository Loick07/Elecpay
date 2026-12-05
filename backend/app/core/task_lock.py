"""Verrou commun des tâches de la démo (démo vivante, V3).

Les tâches planifiées de la démo publique (paiements en attente, e-mails, annonces, relevé
quotidien, alertes, activité simulée) et les préparations lancées par Loick (`-Step
demo-vivante`, `-Step presentation`) écrivent dans la même base. Pour qu'elles ne se
marchent jamais dessus, elles prennent toutes le même verrou MySQL nommé (`GET_LOCK`) :

- une tâche l'attend au plus quelques secondes ; s'il est tenu (une préparation tourne),
  elle saute son tour (« en pause ») sans toucher la base, et repassera la minute suivante ;
- une préparation l'attend au plus 2 minutes (le temps qu'une tâche en cours finisse) ;
  sinon elle refuse de tourner, avec un message clair.

Le verrou tient sur une connexion à part, gardée tout le temps du travail ; il est rendu à la
fin, même en cas d'erreur (et par MySQL lui-même si le processus s'arrête).
"""

from collections.abc import Callable, Iterator
from contextlib import contextmanager

from sqlalchemy import Engine, text

DEMO_TASKS_LOCK = "elecpay.demo.taches"
TASK_WAIT_SECONDS = 5
PREPARATION_WAIT_SECONDS = 120
PAUSED_MESSAGE = (
    "Tâche en pause : une préparation de la démo (démo vivante ou présentation) écrit dans la "
    "base. Elle repassera au prochain tour."
)
BUSY_MESSAGE = (
    "Refusé : les tâches de la démo écrivent dans la base depuis plus de 2 minutes. "
    "Réessayez dans quelques minutes (rien n'a été modifié)."
)


@contextmanager
def demo_tasks_lock(engine: Engine, *, wait_seconds: int) -> Iterator[bool]:
    """Prend le verrou commun (attente au plus `wait_seconds`) ; donne vrai s'il est tenu."""
    with engine.connect() as connection:
        held = (
            connection.scalar(
                text("SELECT GET_LOCK(:name, :wait)"),
                {"name": DEMO_TASKS_LOCK, "wait": wait_seconds},
            )
            == 1
        )
        try:
            yield held
        finally:
            if held:
                connection.scalar(text("SELECT RELEASE_LOCK(:name)"), {"name": DEMO_TASKS_LOCK})


def run_task(body: Callable[[], int], engine: Engine) -> int:
    """Lance une tâche planifiée sous le verrou commun ; saute son tour s'il est tenu."""
    with demo_tasks_lock(engine, wait_seconds=TASK_WAIT_SECONDS) as held:
        if not held:
            print(PAUSED_MESSAGE)
            return 0
        return body()
