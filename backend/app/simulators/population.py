"""Démo vivante (V2) : population de fond et tournées, ajoutées à une base de démo EXISTANTE.

Sans `reset_db` (refusé en production) et sans jamais supprimer ni modifier une facture :
1. les compteurs déjà en base sans tournée sont répartis sur les tournées A1 à A4 (cycle A :
   leurs périodes ne changent pas, seule la date d'émission des PROCHAINES factures change) ;
2. ~250 abonnés FICTIFS et ~300 compteurs sont ajoutés, répartis à parts égales sur les
   8 tournées, avec 18 mois d'historique (relevés, factures par `generate_bill`, paiements
   passés) : la même mécanique que le jeu de démo (`seeder.py`) ;
3. Arnaud Mavoungou (compte de présentation) reçoit un 3e compteur, en cycle B (tournée B1).

Aucune donnée réelle : noms inventés, numéros +242 06 000 2xxx / +242 05 000 2xxx (jamais un
numéro de test du prestataire simulé, qui finissent par « 00 00 0N »), aucune adresse e-mail,
références de compteur 5xxx-xxxx. Les abonnés de fond ne peuvent pas se connecter (mot de
passe tiré au hasard, connu de personne).

Idempotent : relancé, il ne refait rien (population déjà là, compteurs déjà en tournée,
3e compteur déjà ajouté). Déterministe : même date + même graine → mêmes données.
Ne valide pas la transaction (pas de commit) : c'est à l'appelant de le faire.
"""

import secrets
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.audit.models import AuditLog
from app.modules.bills.periods import BillingSettings
from app.modules.households.models import Household, MemberRole
from app.modules.meters.models import Meter
from app.modules.notifications.service import insert_notifications
from app.modules.tariffs.models import Tariff
from app.modules.users.models import User
from app.simulators.demo_dataset import (
    CLIENTS,
    DemoHousehold,
    DemoMeter,
    DemoPerson,
)
from app.simulators.readings import ProfileName
from app.simulators.seeder import SeedError, _Seeder

POPULATION_SEED = 4_040
POPULATION_SIZE = 250
PRESENTATION_KEY = "arnaud"  # compte de présentation (le client que Loick fait payer en direct)
ARNAUD_THIRD_ROUTE = 5  # tournée B1 : émission le 3 du mois qui suit les périodes du cycle B

FIRST_NAMES = (
    "Aimé", "Albertine", "Alphonse", "Armelle", "Bienvenu", "Blandine", "Brice", "Carine",
    "Christian", "Clarisse", "Daniel", "Destinée", "Dieudonné", "Edwige", "Fabrice", "Flore",
    "Gildas", "Gisèle", "Hervé", "Huguette", "Jean-Pierre", "Joëlle", "Juste", "Laure",
    "Léandre", "Mireille", "Noël", "Odette", "Patrick", "Prisca", "Rodrigue", "Rosine",
    "Serge", "Sylvie", "Thierry", "Tatiana", "Ulrich", "Vanessa", "Wilfrid", "Yolande",
)  # fmt: skip
LAST_NAMES = (
    "Bakala", "Banzouzi", "Bassoumba", "Bikindou", "Bouanga", "Diafouka", "Dzaba", "Ebata",
    "Elenga", "Gakosso", "Ibara", "Kaya", "Kimbembe", "Kouka", "Loemba", "Mabiala",
    "Makaya", "Malonga", "Massamba", "Matondo", "Mbemba", "Miakassissa", "Milandou",
    "Missamou", "Moukoko", "Moussavou", "Mpassi", "Ngakosso", "Ngoulou", "Nkounkou",
    "Nsonde", "Okemba", "Ondongo", "Opa", "Samba", "Tchicaya", "Tsiba", "Yoka", "Zinga",
    "Kibangou",
)  # fmt: skip
DISTRICTS = {
    "Pointe-Noire": (
        "Mpita", "Tié-Tié", "Loandjili", "Mvoumvou", "Lumumba", "Ngoyo", "Tchimbamba",
        "Mongo-Mpoukou",
    ),
    "Brazzaville": (
        "Bacongo", "Poto-Poto", "Moungali", "Ouenzé", "Talangaï", "Makélékélé", "Mfilou",
        "Djiri",
    ),
    "Dolisie": ("Tsila", "Mbaka", "Lissanga"),
}  # fmt: skip
STREETS = ("Rue Mboukou", "Avenue de la Paix", "Rue des Manguiers", "Avenue Marien Ngouabi",
           "Rue Mfoa", "Rue de la Gare", "Avenue des Écoles", "Rue Kouilou")  # fmt: skip

ARNAUD_THIRD_HOUSEHOLD = DemoHousehold(
    "Appartement Loandjili",
    "Loandjili",
    "Pointe-Noire",
    "Rue des Manguiers, n° 7",
    (
        DemoMeter(
            "0466-3017",
            "Appartement",
            ProfileName.SMALL_HOUSEHOLD,
            3_000,
            "4663017H",
            "4663017K",
            ARNAUD_THIRD_ROUTE,
        ),
    ),
)


def _city(index: int) -> str:
    """Pointe-Noire 50 %, Brazzaville 40 %, Dolisie 10 %."""
    slot = index % 10
    return "Pointe-Noire" if slot < 5 else "Brazzaville" if slot < 9 else "Dolisie"


def _profile(index: int) -> tuple[ProfileName, int, str]:
    """Familles 50 %, petits logements 30 %, commerces 20 % (profil, puissance, libellé)."""
    slot = index % 10
    if slot < 5:
        return ProfileName.FAMILY, 6_000 if index % 2 else 4_400, "Maison"
    if slot < 8:
        return ProfileName.SMALL_HOUSEHOLD, 3_000 if index % 2 else 2_200, "Studio"
    return ProfileName.SHOP, 9_000 if index % 2 else 6_000, "Boutique"


def background_phone(index: int) -> str:
    """+242 06 000 2iii (MTN, 70 %) ou +242 05 000 2iii (Airtel, 30 %)."""
    prefix = "06" if index % 10 < 7 else "05"
    return f"+242{prefix}0002{index:03d}"


def background_people(count: int = POPULATION_SIZE) -> tuple[DemoPerson, ...]:
    """Les abonnés de fond : une personne par indice, 1 compteur (2 pour un sur cinq).

    Tournées : le n-ième compteur créé va dans la tournée (n mod 8) + 1, pour une
    répartition égale. Un foyer sur sept a un payeur délégué (l'abonné suivant).
    """
    if not 0 < count <= 999:
        raise ValueError("Population de 1 à 999 abonnés")
    people = []
    meter_count = 0
    for index in range(count):
        city = _city(index)
        districts = DISTRICTS[city]
        households = []
        for extra in range(2 if index % 5 == 0 else 1):
            district = districts[(index * 3 + extra) % len(districts)]
            profile, power, label = _profile(index + extra * 8)
            number = 50_000_000 + index * 10 + extra
            meter = DemoMeter(
                f"5{index:03d}-{extra}{(index * 37) % 1000:03d}",
                label,
                profile,
                power,
                f"{number:08d}H",
                f"{number:08d}K",
                meter_count % 8 + 1,
            )
            meter_count += 1
            members = ()
            if index % 7 == 3 and count > 1:
                members = ((f"fond{(index + 1) % count:03d}", MemberRole.PAYER),)
            households.append(
                DemoHousehold(
                    f"{label} {district}",
                    district,
                    city,
                    f"{STREETS[(index + extra) % len(STREETS)]}, n° {index % 90 + 1}",
                    (meter,),
                    members,
                )
            )
        first = FIRST_NAMES[index % len(FIRST_NAMES)]
        last = LAST_NAMES[(index * 7 + index // len(FIRST_NAMES)) % len(LAST_NAMES)]
        people.append(
            DemoPerson(
                f"fond{index:03d}",
                f"{first} {last}",
                background_phone(index),
                households=tuple(households),
            )
        )
    return tuple(people)


@dataclass
class LivingDemoReport:
    counts: Counter = field(default_factory=Counter)
    skipped: list[str] = field(default_factory=list)


class _LivingDemo(_Seeder):
    """Ajoute à une base de démo existante (le seeder, lui, exige une base vide)."""

    def __init__(self, session: Session, today: date, settings: BillingSettings, people):
        # Mot de passe des abonnés de fond : tiré au hasard, connu de personne.
        super().__init__(session, today, settings, POPULATION_SEED, secrets.token_urlsafe(32))
        self.people = people
        self.living = LivingDemoReport()

    def run_living(self) -> LivingDemoReport:
        self.tariff = self._existing_tariff()
        self._routes_for_existing_meters()
        self._population()
        self._arnaud_third_meter()
        self._receipts()
        self.report.counts["notifications"] += self._flush_notifications()
        self.living.counts.update(self.report.counts)
        self._audit_living()
        return self.living

    # --- 1. Tournées des compteurs déjà en base -------------------------------------------

    def _routes_for_existing_meters(self) -> None:
        meters = self.session.scalars(
            select(Meter).where(Meter.billing_route.is_(None)).order_by(Meter.id)
        ).all()
        for position, meter in enumerate(meters):
            meter.billing_route = position % 4 + 1  # cycle A : A1 à A4
        self.living.counts["routes_assigned"] += len(meters)
        self.session.flush()

    # --- 2. Population de fond --------------------------------------------------------------

    def _population(self) -> None:
        phones = [person.phone for person in self.people]
        present = self.session.scalar(
            select(func.count()).select_from(User).where(User.phone.in_(phones))
        )
        if present:
            self.living.skipped.append(f"Population déjà installée ({present} abonnés)")
            return
        for person in self.people:
            self._user(person)
        number = 0
        for person in self.people:
            for demo_household in person.households:
                household = self._household(person, demo_household)
                delegate = self._members(household, demo_household)
                for demo_meter in demo_household.meters:
                    number += 1
                    self._meter_history(person, household, demo_meter, delegate, number)
        self.living.counts["background_people"] += len(self.people)

    # --- 3. Troisième compteur d'Arnaud (cycle B) -------------------------------------------

    def _arnaud_third_meter(self) -> None:
        arnaud_phone = next(p.phone for p in CLIENTS if p.key == PRESENTATION_KEY)
        arnaud = self.session.scalar(select(User).where(User.phone == arnaud_phone))
        if arnaud is None:
            self.living.skipped.append("Compte d'Arnaud absent : pas de 3e compteur")
            return
        reference = ARNAUD_THIRD_HOUSEHOLD.meters[0].reference
        if self.session.scalar(select(Meter.id).where(Meter.reference == reference)):
            self.living.skipped.append("3e compteur d'Arnaud déjà ajouté")
            return
        person = next(p for p in CLIENTS if p.key == PRESENTATION_KEY)
        self.users[PRESENTATION_KEY] = arnaud
        household = self._household(person, ARNAUD_THIRD_HOUSEHOLD)
        self._meter_history(person, household, ARNAUD_THIRD_HOUSEHOLD.meters[0], None, 999)
        self.living.counts["arnaud_third_meter"] += 1

    # --- Outils -------------------------------------------------------------------------------

    def _existing_tariff(self) -> Tariff:
        tariff = self.session.scalars(select(Tariff).order_by(Tariff.valid_from)).first()
        if tariff is None:
            raise SeedError("Aucun tarif en base : lancez d'abord le jeu de démo (scripts.seed).")
        # L'historique ne commence pas avant le tarif (sinon aucune facture possible).
        self.first_day = max(self.first_day, tariff.valid_from)
        self.report.first_day = self.first_day
        return tariff

    def _flush_notifications(self) -> int:
        return insert_notifications(self.session, self.notifications)

    def _audit_living(self) -> None:
        self.session.add(
            AuditLog(
                actor_id=None,
                action="demo.living",
                entity_type="database",
                after_json=dict(sorted(self.living.counts.items())),
                created_at=datetime.now(UTC),
            )
        )
        self.session.flush()


def install_living_demo(
    session: Session,
    *,
    today: date,
    settings: BillingSettings,
    people: tuple[DemoPerson, ...] | None = None,
) -> LivingDemoReport:
    """Tournées, population de fond et 3e compteur d'Arnaud (voir le module). Idempotent."""
    if not session.scalar(select(func.count()).select_from(Household)):
        raise SeedError("Base sans jeu de démo : lancez d'abord scripts.seed.")
    return _LivingDemo(session, today, settings, people or background_people()).run_living()
