"""Démo vivante, V4 : « Préparer une présentation » et la réserve d'Arnaud sur 6 mois.

Exigences de Loick : Arnaud a toujours au moins 2 factures à payer, dont 1 en retard, sur ses
compteurs de démonstration, par generate_bill, avec des dates crédibles ; relançable sans
limite, sans casser l'historique, sans jamais supprimer ni modifier une facture ; après 6 mois
simulés, toujours ≥ 2 à payer dont ≥ 1 en retard, et jamais plus de 6 factures ouvertes.
"""

from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.timezone import local_date
from app.modules.bills.models import Bill, BillStatus
from app.modules.households.models import Household
from app.modules.meters.models import Meter
from app.simulators.daily import run_daily_tick
from app.simulators.population import background_people, install_living_demo
from app.simulators.presentation import (
    RENTALS_NAME,
    prepare_presentation,
    presentation_account,
    presentation_state,
)
from app.simulators.seeder import seed_demo
from tests.conftest import transactional_session
from tests.factories import Billing
from tests.test_demo_activity import ARNAUD, simulate_day

TODAY = date(2026, 11, 12)
OPEN = (BillStatus.UNPAID, BillStatus.OVERDUE, BillStatus.PENDING_PAYMENT)


@pytest.fixture
def living(test_engine, test_settings):
    with transactional_session(test_engine) as session:
        seed_demo(session, today=TODAY, settings=Billing())
        install_living_demo(session, today=TODAY, settings=Billing(), people=background_people(1))
        settings = test_settings.model_copy(
            update={"demo_activity": True, "demo_protected_phones": [ARNAUD]}
        )
        yield session, settings


def arnaud_bills(session, statuses):
    arnaud = presentation_account(session)
    return session.scalars(
        select(Bill)
        .join(Meter, Meter.id == Bill.meter_id)
        .join(Household, Household.id == Meter.household_id)
        .where(Household.owner_id == arnaud.id, Bill.status.in_(statuses))
    ).all()


def pay_everything_by_hand(session, day):
    """Ce que fait Loick pendant une présentation : il paie toutes les factures d'Arnaud.
    (Mise en place du test seulement ; dans la démo, il paie depuis l'application.)"""
    for bill in arnaud_bills(session, (BillStatus.UNPAID, BillStatus.OVERDUE)):
        bill.status = BillStatus.PAID
        bill.paid_at = datetime.combine(day, datetime.min.time(), tzinfo=UTC)
    session.flush()


def snapshot(session):
    return {
        bill.id: (bill.reference, bill.amount_total, bill.issued_at, bill.due_date, bill.status)
        for bill in session.scalars(select(Bill))
    }


def test_nothing_is_created_when_arnaud_already_has_what_is_needed(living):
    session, settings = living
    prepare_presentation(session, today=TODAY, settings=settings)  # quoi qu'il ait au départ
    before = snapshot(session)
    report = prepare_presentation(session, today=TODAY, settings=settings)
    assert report.new_meter is None
    assert report.after.ready
    assert snapshot(session) == before  # rien créé, rien modifié


def test_a_new_rental_brings_one_overdue_and_one_to_pay_with_credible_dates(living):
    session, settings = living
    pay_everything_by_hand(session, TODAY)
    before = snapshot(session)
    report = prepare_presentation(session, today=TODAY, settings=settings)
    assert not report.before.ready
    assert report.new_meter == "Logement 1 (0600-0001)"
    assert report.after.ready
    assert (report.after.to_pay, report.after.overdue) == (2, 1)
    meter = session.scalar(select(Meter).where(Meter.reference == "0600-0001"))
    assert session.get(Household, meter.household_id).name == RENTALS_NAME
    bills = sorted(
        session.scalars(select(Bill).where(Bill.meter_id == meter.id)),
        key=lambda bill: bill.period_start,
    )
    assert len(bills) == 2  # exactement 2 factures, par generate_bill
    older, latest = bills
    issued_latest = local_date(latest.issued_at)
    assert TODAY - timedelta(days=11) <= issued_latest <= TODAY  # émise ces 10 derniers jours
    assert latest.due_date >= TODAY  # à payer, pas encore échue
    assert older.due_date < TODAY  # en retard
    assert latest.period_start == older.period_end + timedelta(days=1)  # périodes qui se suivent
    assert meter.installed_at == older.period_start
    for bill in bills:
        assert bill.months_count == 2
        assert bill.due_date == local_date(bill.issued_at) + timedelta(days=15)
        assert bill.reference.startswith(f"{local_date(bill.issued_at):%Y%m%d}")
    # L'historique n'a pas bougé.
    after = snapshot(session)
    assert {k: v for k, v in after.items() if k in before} == before


def test_it_can_be_run_again_and_again_without_limit(living):
    session, settings = living
    created = []
    for presentation in range(4):
        day = TODAY + timedelta(days=presentation * 3)
        first = prepare_presentation(session, today=day, settings=settings)
        second = prepare_presentation(session, today=day, settings=settings)  # deux fois de suite
        assert second.new_meter is None and second.after.ready
        created.append(first.new_meter)
        pay_everything_by_hand(session, day)  # la présentation : Loick paie tout
    assert [name for name in created if name] == [
        f"Logement {n} (0600-{n:04d})" for n in range(1, len([c for c in created if c]) + 1)
    ]
    references = session.scalars(select(Bill.reference)).all()
    assert len(references) == len(set(references))


def test_six_simulated_months_keep_arnaud_ready_without_piling_up(living):
    """Sans que Loick paie : tournées, activité simulée et réserve P1 pendant 6 mois."""
    session, settings = living
    prepare_presentation(session, today=TODAY, settings=settings)
    owner = presentation_account(session)
    worst_open = 0
    for offset in range(1, 183):
        day = TODAY + timedelta(days=offset)
        run_daily_tick(session, today=day, settings=settings)
        simulate_day(session, settings, day, hours=(14, 22))
        state = presentation_state(session, owner, day)
        open_bills = len(arnaud_bills(session, OPEN))
        worst_open = max(worst_open, open_bills)
        assert state.to_pay >= 2, day
        assert state.overdue >= 1, day
        assert open_bills <= 6, day
    assert worst_open >= 3  # la réserve a bien servi (des factures sont arrivées)
