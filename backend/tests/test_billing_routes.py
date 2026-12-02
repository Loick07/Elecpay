"""Tournées de facturation (démo vivante, V1) : 8 tournées = 2 cycles × 4 jours d'émission.

Cycle A (tournées 1 à 4) : janvier-février, mars-avril… ; cycle B (5 à 8) : février-mars…
décembre-janvier. Émission le 3, 10, 17 ou 24 du mois qui suit la période, échéance 15 jours
après. Sans tournée : exactement comme avant. PC éteint le jour d'une tournée : la facture est
émise au passage suivant du relevé quotidien, avec sa date d'émission et son échéance PRÉVUES.
"""

from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.core.timezone import local_date
from app.modules.bills.errors import BillingPeriodNotClosedError, InvalidBillingPeriodError
from app.modules.bills.models import Bill
from app.modules.bills.periods import (
    BillingSchedule,
    billing_period,
    billing_periods,
    is_period_start,
    route_label,
    schedule_for,
)
from app.modules.bills.queries import bill_period_label
from app.modules.bills.service import generate_bill
from app.modules.notifications.models import Notification, NotificationType
from app.simulators.daily import run_daily_tick
from app.simulators.persistence import insert_readings
from app.simulators.readings import PROFILES, ProfileName, generate_readings
from tests.factories import Billing, make_household, make_meter, make_tariff, make_user

# --- Calendriers (fonctions pures) ----------------------------------------------------------


def test_without_route_the_schedule_is_the_settings_one():
    assert schedule_for(None, Billing()) == BillingSchedule(2, 3, 15, 0)
    assert route_label(None) is None


@pytest.mark.parametrize(
    ("route", "label", "delay", "offset"),
    [
        (1, "A1", 3, 0),
        (2, "A2", 10, 0),
        (3, "A3", 17, 0),
        (4, "A4", 24, 0),
        (5, "B1", 3, 1),
        (6, "B2", 10, 1),
        (7, "B3", 17, 1),
        (8, "B4", 24, 1),
    ],
)
def test_the_eight_routes(route, label, delay, offset):
    schedule = schedule_for(route, Billing())
    assert route_label(route) == label
    assert (schedule.bill_issue_delay_days, schedule.period_offset_months) == (delay, offset)
    assert schedule.bill_due_delay_days == 15  # échéance : toujours émission + 15 jours
    assert schedule.billing_period_months == 2  # toujours bimestrielle


@pytest.mark.parametrize("route", [0, 9, -1])
def test_unknown_route_is_refused(route):
    with pytest.raises(ValueError, match="Tournée invalide"):
        schedule_for(route, Billing())


def test_cycle_b_periods_are_shifted_by_one_month_and_cross_the_year():
    periods = billing_periods(date(2026, 1, 1), date(2027, 1, 31), 2, offset=1)
    assert [(p.start, p.end) for p in periods] == [
        (date(2026, 2, 1), date(2026, 3, 31)),
        (date(2026, 4, 1), date(2026, 5, 31)),
        (date(2026, 6, 1), date(2026, 7, 31)),
        (date(2026, 8, 1), date(2026, 9, 30)),
        (date(2026, 10, 1), date(2026, 11, 30)),
        (date(2026, 12, 1), date(2027, 1, 31)),
    ]
    assert bill_period_label(date(2026, 12, 1), date(2027, 1, 31)) == "Déc.-Janv. 2027"
    assert is_period_start(date(2026, 2, 1), 2, 1)
    assert not is_period_start(date(2026, 3, 1), 2, 1)
    with pytest.raises(ValueError, match="début de période"):
        billing_period(date(2026, 1, 1), 2, 1)


def test_cycle_a_periods_are_unchanged():
    assert billing_periods(date(2026, 1, 15), date(2026, 8, 31), 2) == billing_periods(
        date(2026, 1, 15), date(2026, 8, 31), 2, offset=0
    )
    assert [p.start for p in billing_periods(date(2026, 1, 15), date(2026, 8, 31), 2)] == [
        date(2026, 3, 1),
        date(2026, 5, 1),
        date(2026, 7, 1),
    ]


# --- Émission par generate_bill ----------------------------------------------------------


def meter_with_readings(session, route, first, last):
    owner = make_user(session)
    meter = make_meter(session, make_household(session, owner), billing_route=route)
    make_tariff(session, code="BT_DOMESTIQUE", valid_from=date(2025, 1, 1))
    readings = generate_readings(
        PROFILES[ProfileName.FAMILY], first, last, start_index_wh=10_000_000, seed=7
    )
    insert_readings(session, meter.id, readings)
    session.flush()
    return owner, meter


def test_a_route_bill_is_issued_on_its_day_with_its_due_date(db_session):
    _, meter = meter_with_readings(db_session, 2, date(2026, 9, 1), date(2026, 11, 15))  # A2
    with pytest.raises(BillingPeriodNotClosedError):
        generate_bill(
            db_session, meter, date(2026, 9, 1), today=date(2026, 11, 9), settings=Billing()
        )
    bill = generate_bill(
        db_session, meter, date(2026, 9, 1), today=date(2026, 11, 10), settings=Billing()
    ).bill
    assert (bill.period_start, bill.period_end) == (date(2026, 9, 1), date(2026, 10, 31))
    assert bill.reference.startswith("20261110")
    assert local_date(bill.issued_at) == date(2026, 11, 10)
    assert bill.due_date == date(2026, 11, 25)
    assert bill.months_count == 2


def test_a_cycle_b_bill_covers_october_november(db_session):
    _, meter = meter_with_readings(db_session, 7, date(2026, 10, 1), date(2026, 12, 20))  # B3
    with pytest.raises(InvalidBillingPeriodError):  # septembre-octobre : pas une période du cycle B
        generate_bill(
            db_session, meter, date(2026, 9, 1), today=date(2026, 12, 20), settings=Billing()
        )
    bill = generate_bill(
        db_session, meter, date(2026, 10, 1), today=date(2026, 12, 17), settings=Billing()
    ).bill
    assert (bill.period_start, bill.period_end) == (date(2026, 10, 1), date(2026, 11, 30))
    assert local_date(bill.issued_at) == date(2026, 12, 17)
    assert bill.due_date == date(2027, 1, 1)
    assert bill_period_label(bill.period_start, bill.period_end) == "Oct.-Nov. 2026"


# --- PC éteint : aucune facture de tournée sautée ----------------------------------------------


def bills_of(session, meter):
    return session.scalars(select(Bill).where(Bill.meter_id == meter.id)).all()


def test_no_route_bill_is_skipped_when_the_pc_was_off_on_its_day(db_session):
    owner, meter = meter_with_readings(db_session, 2, date(2026, 9, 1), date(2026, 11, 7))  # A2
    run_daily_tick(db_session, today=date(2026, 11, 9), settings=Billing())
    assert bills_of(db_session, meter) == []  # tournée du 10 : pas encore
    # PC éteint les 10, 11 et 12 novembre : aucun passage. Passage suivant le 13.
    report = run_daily_tick(db_session, today=date(2026, 11, 13), settings=Billing())
    (bill,) = bills_of(db_session, meter)
    assert report.counts["bills"] == 1
    assert local_date(bill.issued_at) == date(2026, 11, 10)  # date d'émission PRÉVUE
    assert bill.reference.startswith("20261110")
    assert bill.due_date == date(2026, 11, 25)  # échéance prévue
    # Le client est prévenu au passage réel ; relancer ne crée rien en double.
    run_daily_tick(db_session, today=date(2026, 11, 13), settings=Billing())
    assert len(bills_of(db_session, meter)) == 1
    issued = db_session.scalars(
        select(Notification).where(
            Notification.user_id == owner.id, Notification.type == NotificationType.BILL_ISSUED
        )
    ).all()
    assert len(issued) == 1


def test_a_long_outage_catches_up_every_missed_route_bill(db_session):
    """PC éteint plus de 2 mois : les deux tournées manquées sont émises au retour, chacune à
    sa date prévue, sans en sauter une."""
    _, meter = meter_with_readings(db_session, 8, date(2026, 8, 1), date(2026, 8, 31))  # B4
    run_daily_tick(db_session, today=date(2026, 9, 1), settings=Billing())
    run_daily_tick(db_session, today=date(2027, 2, 5), settings=Billing())  # au retour
    bills = sorted(bills_of(db_session, meter), key=lambda bill: bill.period_start)
    assert [(b.period_start, local_date(b.issued_at), b.due_date) for b in bills] == [
        (date(2026, 8, 1), date(2026, 10, 24), date(2026, 11, 8)),
        (date(2026, 10, 1), date(2026, 12, 24), date(2027, 1, 8)),
    ]
    # Décembre-janvier : sa tournée (24 février) n'est pas encore passée.
    assert date(2026, 12, 1) not in {bill.period_start for bill in bills}


def test_a_meter_without_route_is_billed_as_before(db_session):
    _, meter = meter_with_readings(db_session, None, date(2026, 9, 1), date(2026, 11, 7))
    run_daily_tick(db_session, today=date(2026, 11, 3), settings=Billing())
    (bill,) = bills_of(db_session, meter)
    assert local_date(bill.issued_at) == date(2026, 11, 3)
    assert bill.due_date == date(2026, 11, 3) + timedelta(days=15)
