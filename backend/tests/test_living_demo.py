"""Démo vivante, V2 : population de fond, tournées des compteurs existants, 3e compteur d'Arnaud.

Ajoutés à une base de démo EXISTANTE, sans reset_db, sans supprimer ni modifier de facture.
"""

from collections import Counter
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.core.security import verify_password
from app.core.timezone import local_date
from app.core.validation import normalize_congo_phone
from app.modules.bills.models import Bill
from app.modules.households.models import Household
from app.modules.meters.models import Meter
from app.modules.receipts.models import Receipt
from app.modules.users.models import User
from app.simulators.demo_dataset import CLIENTS, DEMO_PASSWORD, TEAM
from app.simulators.population import (
    ARNAUD_THIRD_HOUSEHOLD,
    POPULATION_SIZE,
    background_people,
    install_living_demo,
)
from app.simulators.seeder import SeedError, seed_demo
from tests.conftest import transactional_session
from tests.factories import Billing

TODAY = date(2026, 11, 12)
DELAYS = {1: 3, 2: 10, 3: 17, 4: 24, 5: 3, 6: 10, 7: 17, 8: 24}

# --- Le jeu de données (pur) ----------------------------------------------------------------


def all_meters(people):
    return [m for p in people for h in p.households for m in h.meters]


def test_about_250_people_and_300_meters_spread_evenly_over_the_8_routes():
    people = background_people()
    meters = all_meters(people)
    assert len(people) == POPULATION_SIZE == 250
    assert len(meters) == 300
    per_route = Counter(meter.route for meter in meters)
    assert set(per_route) == set(range(1, 9))
    assert set(per_route.values()) <= {37, 38}


def test_only_fictitious_identities_never_a_test_number_nor_a_demo_one():
    people = background_people()
    phones = [person.phone for person in people]
    assert len(set(phones)) == len(phones)
    assert all(normalize_congo_phone(phone) == phone for phone in phones)
    # Numéros de test du prestataire simulé : « … 00 00 0N » → jamais.
    assert not [phone for phone in phones if phone[-5:-1] == "0000"]
    assert not set(phones) & {person.phone for person in (*CLIENTS, *TEAM)}
    assert all(person.email is None for person in people)
    references = [meter.reference for meter in all_meters(people)]
    assert len(set(references)) == len(references)
    assert all(reference.startswith("5") for reference in references)
    keys = {person.key for person in people}
    delegates = [key for p in people for h in p.households for key, _ in h.members]
    assert delegates and set(delegates) <= keys


def test_cities_and_profiles_follow_the_plan():
    people = background_people()
    cities = Counter(h.city for p in people for h in p.households)
    total = sum(cities.values())
    assert 0.45 <= cities["Pointe-Noire"] / total <= 0.55
    assert 0.35 <= cities["Brazzaville"] / total <= 0.45
    assert 0.07 <= cities["Dolisie"] / total <= 0.13


def test_the_dataset_is_deterministic():
    assert background_people(30) == background_people(30)


# --- Installation sur une base de démo existante ----------------------------------------------


@pytest.fixture(scope="module")
def living(test_engine):
    with transactional_session(test_engine) as session:
        seed_demo(session, today=TODAY, settings=Billing())
        bills_before = {
            bill.id: (bill.reference, bill.amount_total, bill.status, bill.issued_at)
            for bill in session.scalars(select(Bill))
        }
        people = background_people(24)
        first = install_living_demo(session, today=TODAY, settings=Billing(), people=people)
        yield session, people, first, bills_before


def test_existing_meters_get_cycle_a_routes_and_keep_their_bills(living):
    session, people, first, bills_before = living
    population_phones = {p.phone for p in people}
    persona_meters = session.scalars(
        select(Meter)
        .join(Household, Household.id == Meter.household_id)
        .join(User, User.id == Household.owner_id)
        .where(User.phone.not_in(population_phones), Meter.reference != "0466-3017")
    ).all()
    assert len(persona_meters) == 16
    assert {meter.billing_route for meter in persona_meters} == {1, 2, 3, 4}
    assert first.counts["routes_assigned"] == 16
    # Aucune facture existante supprimée ni modifiée.
    for bill_id, before in bills_before.items():
        bill = session.get(Bill, bill_id)
        assert (bill.reference, bill.amount_total, bill.status, bill.issued_at) == before


def test_background_bills_follow_their_route(living):
    session, people, _, _ = living
    phones = [p.phone for p in people]
    users = session.scalars(select(User).where(User.phone.in_(phones))).all()
    assert len(users) == 24
    assert all(not verify_password(DEMO_PASSWORD, user.password_hash) for user in users[:2])
    rows = session.execute(
        select(Bill, Meter.billing_route)
        .join(Meter, Meter.id == Bill.meter_id)
        .join(Household, Household.id == Meter.household_id)
        .where(Household.owner_id.in_([user.id for user in users]))
    ).all()
    assert rows, "des factures d'historique pour la population"
    for bill, route in rows:
        assert route in DELAYS
        assert local_date(bill.issued_at) == bill.period_end + timedelta(days=DELAYS[route])
        assert bill.due_date == local_date(bill.issued_at) + timedelta(days=15)
        cycle_b = route > 4
        assert (bill.period_start.month % 2 == 0) is cycle_b  # B : févr., avril… ; A : janv., mars…
        assert bill.months_count == 2


def test_receipts_keep_unique_numbers(living):
    session, _, _, _ = living
    numbers = session.scalars(select(Receipt.number)).all()
    assert len(numbers) == len(set(numbers))


def test_arnaud_gets_a_third_meter_in_cycle_b(living):
    session, _, first, _ = living
    meter = session.scalar(select(Meter).where(Meter.reference == "0466-3017"))
    household = session.get(Household, meter.household_id)
    arnaud = session.scalar(select(User).where(User.phone == "+242060000101"))
    assert household.owner_id == arnaud.id
    assert household.name == ARNAUD_THIRD_HOUSEHOLD.name
    assert meter.billing_route == 5
    assert session.scalar(select(func.count()).select_from(Bill).where(Bill.meter_id == meter.id))
    assert first.counts["arnaud_third_meter"] == 1


def test_running_it_again_creates_nothing(living):
    session, people, _, _ = living
    bills = session.scalar(select(func.count()).select_from(Bill))
    users = session.scalar(select(func.count()).select_from(User))
    again = install_living_demo(session, today=TODAY, settings=Billing(), people=people)
    assert session.scalar(select(func.count()).select_from(Bill)) == bills
    assert session.scalar(select(func.count()).select_from(User)) == users
    assert again.counts["routes_assigned"] == 0
    assert any("Population déjà installée" in reason for reason in again.skipped)
    assert any("3e compteur d'Arnaud déjà ajouté" in reason for reason in again.skipped)


def test_refuses_a_database_without_the_demo_dataset(db_session):
    with pytest.raises(SeedError, match="jeu de démo"):
        install_living_demo(db_session, today=TODAY, settings=Billing())
