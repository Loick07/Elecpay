"""Démo vivante, V3 : activité de paiement simulée et verrou commun des tâches."""

import inspect
import re
from collections import Counter
from datetime import UTC, date, datetime, time, timedelta

import pytest
from sqlalchemy import func, select

from app.core.config import Settings
from app.core.task_lock import demo_tasks_lock, run_task
from app.core.timezone import CONGO_TZ
from app.integrations.payment_providers.simulated import (
    Scenario,
    SimulatedPaymentProvider,
    scenario_for,
)
from app.modules.bills.models import Bill, BillStatus
from app.modules.households.models import Household
from app.modules.meters.models import Meter
from app.modules.payments.models import PaymentTransaction, TransactionStatus
from app.modules.payments.tracking import pending_transaction_ids, refresh_transaction
from app.modules.receipts.models import Receipt
from app.modules.users.models import User
from app.simulators import activity
from app.simulators.activity import (
    Failure,
    failure_number,
    plan_for,
    protected_reserve,
    run_activity,
)
from app.simulators.demo_dataset import TEAM
from app.simulators.seeder import seed_demo
from tests.conftest import transactional_session
from tests.factories import Billing

ARNAUD = "+242060000101"

# --- Plans (fonctions pures) ----------------------------------------------------------------


def plans(count=6_000):
    issue = date(2026, 11, 10)
    due = issue + timedelta(days=15)
    return [(plan_for(f"2026111000{n:04d}", issue, due), issue, due) for n in range(count)]


def test_payment_delays_follow_the_agreed_proportions():
    shares = Counter()
    for plan, _, due in plans():
        late = (plan.pay_day - due).days
        if late <= 0:
            shares["on_time"] += 1
        elif late <= 20:
            shares["1_20"] += 1
        elif late <= 60:
            shares["21_60"] += 1
        else:
            shares["61_90"] += 1
        assert late <= 90  # aucune facture laissée impayée indéfiniment
    total = sum(shares.values())
    expected = {"on_time": 0.50, "1_20": 0.25, "21_60": 0.15, "61_90": 0.10}
    for key, share in expected.items():
        assert abs(shares[key] / total - share) < 0.03, key


def test_failures_delegates_and_hours():
    all_plans = [plan for plan, _, _ in plans()]
    failures = [plan for plan in all_plans if plan.failure]
    assert abs(len(failures) / len(all_plans) - 0.25) < 0.03
    kinds = Counter(plan.failure for plan in failures)
    for kind, share in {
        Failure.INSUFFICIENT_FUNDS: 0.60,
        Failure.REFUSED: 0.25,
        Failure.NO_PIN: 0.15,
    }.items():
        assert abs(kinds[kind] / len(failures) - share) < 0.05, kind
    assert abs(sum(plan.by_delegate for plan in all_plans) / len(all_plans) - 0.30) < 0.03
    for plan in all_plans:
        assert time(7) <= plan.pay_time < time(21)
        if plan.failure:
            assert plan.failure_day <= plan.pay_day
            assert (plan.pay_day - plan.failure_day).days <= 2
            if plan.failure_day == plan.pay_day:  # l'échec d'abord, le succès 30 min après
                gap = datetime.combine(plan.pay_day, plan.pay_time) - datetime.combine(
                    plan.pay_day, plan.failure_time
                )
                assert gap >= timedelta(minutes=30)


def test_a_bill_always_gets_the_same_plan():
    assert plan_for("20261110000123", date(2026, 11, 10), date(2026, 11, 25)) == plan_for(
        "20261110000123", date(2026, 11, 10), date(2026, 11, 25)
    )


def test_failures_use_the_simulated_provider_test_numbers_never_an_account():
    team = {person.phone for person in TEAM}
    for payer in ("+242061234567", "+242051234567"):
        for kind, scenario in {
            Failure.INSUFFICIENT_FUNDS: Scenario.INSUFFICIENT_FUNDS,
            Failure.REFUSED: Scenario.REFUSED,
            Failure.NO_PIN: Scenario.NO_PIN,
        }.items():
            number = failure_number(payer, kind)
            assert scenario_for(number) is scenario
            assert number[:6] == payer[:6]  # même opérateur que le payeur
            assert number not in team


def test_presentation_reserve():
    today = date(2026, 12, 6)

    def bill(day, due):
        made = Bill(id=day, due_date=due)
        made.issued_at = datetime(2026, 1, 1, tzinfo=UTC) + timedelta(days=day)
        return made

    bills = [
        bill(10, date(2026, 6, 1)),  # en retard, ancienne
        bill(20, date(2026, 9, 1)),  # en retard, la plus récente en retard
        bill(30, date(2026, 12, 20)),  # récente
        bill(40, date(2026, 12, 25)),  # la plus récente
    ]
    assert protected_reserve(bills, today) == {40, 30, 20}
    assert protected_reserve(bills[:1], today) == {10}


def test_the_module_never_marks_anything_paid_itself():
    """Seul `apply_provider_update` (via check_pending_payments) passe un paiement à
    « réussie » et une facture à « payée » ; l'activité ne fait que commencer des paiements."""
    source = inspect.getsource(activity).split('"""', 2)[2]  # le code, sans l'en-tête explicatif
    for forbidden in (
        "BillStatus.PAID",
        "TransactionStatus.SUCCEEDED",
        "apply_provider_update",
        "paid_at",
    ):
        assert forbidden not in source, forbidden
    assert not re.search(r"\.status\s*=(?!=)", source)  # aucune affectation de statut
    assert "service.initiate" in source


# --- Sur une base de démo : le vrai chemin du paiement -----------------------------------------

TODAY = date(2026, 11, 12)


def at(day: date, clock: time) -> datetime:
    return datetime.combine(day, clock, tzinfo=CONGO_TZ).astimezone(UTC)


@pytest.fixture
def demo(test_engine, test_settings):
    with transactional_session(test_engine) as session:
        seed_demo(session, today=TODAY, settings=Billing())
        settings = test_settings.model_copy(
            update={"demo_activity": True, "demo_protected_phones": [ARNAUD]}
        )
        yield session, settings


def simulate_day(session, settings: Settings, day: date, hours=(10, 14, 18, 22)):
    """Une journée : 4 passages (les tâches passent chaque minute ; chaque passage fait tout ce
    dont l'heure est passée), chacun suivi du point sur les paiements en attente
    (scripts.check_pending_payments)."""
    created = Counter()
    for hour in hours:
        now = at(day, time(hour, 59))
        provider = SimulatedPaymentProvider("secret-webhooks-test", now=lambda now=now: now)
        before = set(session.scalars(select(PaymentTransaction.id)))
        created += run_activity(session, provider=provider, settings=settings, now=now)
        new = session.scalars(
            select(PaymentTransaction).where(PaymentTransaction.id.not_in(before or {0}))
        ).all()
        # Ce que l'activité crée est TOUJOURS « en attente » : jamais réussi directement.
        assert all(tx.status is TransactionStatus.PENDING for tx in new)
        later = now + timedelta(minutes=11)
        checker = SimulatedPaymentProvider("secret-webhooks-test", now=lambda later=later: later)
        for transaction_id in pending_transaction_ids(session):
            refresh_transaction(session, checker, transaction_id, now=later)
        session.commit()
    return created


def arnaud_open_bills(session):
    arnaud = session.scalar(select(User).where(User.phone == ARNAUD))
    return session.scalars(
        select(Bill)
        .join(Meter, Meter.id == Bill.meter_id)
        .join(Household, Household.id == Meter.household_id)
        .where(
            Household.owner_id == arnaud.id,
            Bill.status.in_((BillStatus.UNPAID, BillStatus.OVERDUE, BillStatus.PENDING_PAYMENT)),
        )
    ).all()


def test_bills_get_paid_through_the_provider_with_a_receipt(demo):
    session, settings = demo
    open_before = session.scalar(
        select(func.count()).select_from(Bill).where(Bill.status.in_(activity.PAYABLE))
    )
    receipts_before = session.scalar(select(func.count()).select_from(Receipt))
    reserve = {bill.id for bill in arnaud_open_bills(session)}
    reserve = protected_reserve([b for b in arnaud_open_bills(session) if b.id in reserve], TODAY)
    started = Counter()
    for offset in range(0, 120):
        started += simulate_day(session, settings, TODAY + timedelta(days=offset))
        # La réserve d'Arnaud n'est jamais touchée par le simulateur.
        for bill_id in reserve:
            assert session.get(Bill, bill_id).status is not BillStatus.PAID
    assert started["started_paiement"] + started["started_rattrapage"] > 0
    paid_now = session.scalars(
        select(Bill).where(Bill.status == BillStatus.PAID, Bill.paid_at >= at(TODAY, time(0)))
    ).all()
    assert paid_now, "des factures payées par l'activité"
    # Chaque facture payée par l'activité l'a été par un paiement réussi, avec son reçu.
    for bill in paid_now:
        success = session.scalar(
            select(PaymentTransaction).where(
                PaymentTransaction.bill_id == bill.id,
                PaymentTransaction.status == TransactionStatus.SUCCEEDED,
            )
        )
        assert success is not None and success.idempotency_key.startswith("demo-")
        assert session.scalar(select(Receipt).where(Receipt.transaction_id == success.id))
    assert session.scalar(select(func.count()).select_from(Receipt)) > receipts_before
    # En 120 jours, toutes les factures ouvertes au départ (hors réserve) ont été payées.
    still_open = session.scalars(select(Bill).where(Bill.status.in_(activity.PAYABLE))).all()
    assert {bill.id for bill in still_open} <= reserve
    assert open_before > len(still_open)


def test_running_twice_at_the_same_minute_creates_nothing_more(demo):
    session, settings = demo
    day = TODAY + timedelta(days=20)
    now = at(day, time(22, 0))
    provider = SimulatedPaymentProvider("secret-webhooks-test", now=lambda: now)
    run_activity(session, provider=provider, settings=settings, now=now)
    count = session.scalar(select(func.count()).select_from(PaymentTransaction))
    again = run_activity(session, provider=provider, settings=settings, now=now)
    assert session.scalar(select(func.count()).select_from(PaymentTransaction)) == count
    assert not any(key.startswith("started_") for key in again)


def test_failed_attempts_go_through_the_provider_scenarios(demo):
    session, settings = demo
    for offset in range(0, 60):
        simulate_day(session, settings, TODAY + timedelta(days=offset))
    demo_attempts = session.scalars(
        select(PaymentTransaction).where(PaymentTransaction.idempotency_key.like("demo-%"))
    ).all()
    statuses = Counter(tx.status for tx in demo_attempts)
    assert statuses[TransactionStatus.SUCCEEDED] > 0
    for tx in demo_attempts:
        if tx.status in (TransactionStatus.FAILED, TransactionStatus.EXPIRED):
            assert scenario_for(tx.phone_number) is not Scenario.SUCCESS
        assert tx.status is not TransactionStatus.PENDING  # tout est résolu par le point


# --- Verrou commun des tâches ----------------------------------------------------------------


def test_a_task_skips_its_turn_while_a_preparation_holds_the_lock(test_engine, capsys):
    ran = []
    with demo_tasks_lock(test_engine, wait_seconds=0) as held:
        assert held
        assert run_task(lambda: ran.append(1) or 0, test_engine) == 0
    assert ran == []  # la tâche n'a rien fait
    assert "en pause" in capsys.readouterr().out
    assert run_task(lambda: ran.append(1) or 0, test_engine) == 0  # verrou rendu : elle tourne
    assert ran == [1]


def test_a_preparation_is_refused_while_a_task_writes(test_engine):
    with demo_tasks_lock(test_engine, wait_seconds=0) as task:
        assert task
        with demo_tasks_lock(test_engine, wait_seconds=1) as preparation:
            assert not preparation


def test_the_lock_is_released_even_after_an_error(test_engine):
    with pytest.raises(RuntimeError), demo_tasks_lock(test_engine, wait_seconds=0) as held:
        assert held
        raise RuntimeError("panne")
    with demo_tasks_lock(test_engine, wait_seconds=0) as again:
        assert again


def test_activity_only_in_demo_mode(test_settings):
    with pytest.raises(ValueError, match="DEMO_ACTIVITY"):
        Settings(
            _env_file=None,
            database_url="mysql+pymysql://u:p@127.0.0.1:3307/x",
            jwt_secret="j" * 40,
            demo_mode=False,
            demo_activity=True,
        )
    assert test_settings.demo_activity is False  # jamais par défaut
