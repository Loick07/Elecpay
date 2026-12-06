"""« Préparer une présentation » (démo vivante, V4) : avant chaque présentation, garantir qu'Arnaud
Mavoungou (le compte que Loick fait payer en direct) a AU MOINS 2 factures à payer, dont 1 en
retard, sur ses compteurs de démonstration.

- S'il les a déjà : rien n'est créé (relançable sans limite).
- Sinon : Arnaud « met en location un nouveau logement » (foyer « Logements en location ») :
  un compteur posé au début de l'avant-dernière période close de la tournée la plus récente,
  avec ses relevés depuis la pose ; `generate_bill` émet EXACTEMENT 2 factures, à leurs dates
  prévues : l'avant-dernière (émise il y a ~6 à 8 semaines, échéance dépassée : en retard) et
  la dernière (émise dans les ~10 derniers jours, pas encore échue : à payer).
- Jamais une facture supprimée ni modifiée ; l'historique ne change pas. Le compteur reste dans
  sa tournée, comme un vrai compteur (prochaines factures à leur date).

Ne valide pas la transaction (pas de commit) : c'est à l'appelant de le faire.
"""

from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.calendar import add_months
from app.modules.bills.models import Bill, BillStatus
from app.modules.bills.notifications import bill_issued_notification
from app.modules.bills.periods import (
    ROUTE_COUNT,
    BillingPeriod,
    BillingSettings,
    billing_period,
    billing_periods,
    issue_day,
    schedule_for,
)
from app.modules.bills.service import generate_bill
from app.modules.households.models import Household
from app.modules.meters.models import Meter
from app.modules.notifications.service import insert_notifications
from app.modules.users.models import User
from app.simulators.demo_dataset import CLIENTS
from app.simulators.persistence import insert_readings
from app.simulators.population import PRESENTATION_KEY
from app.simulators.readings import PROFILES, ProfileName, generate_readings

TO_PAY = (BillStatus.UNPAID, BillStatus.OVERDUE)
REQUIRED_TO_PAY = 2
REQUIRED_OVERDUE = 1
RENTALS_NAME = "Logements en location"
RENTALS_DISTRICT = "Loandjili"
RENTALS_CITY = "Pointe-Noire"


@dataclass(frozen=True, slots=True)
class PresentationState:
    to_pay: int
    overdue: int
    amount: int  # FCFA

    @property
    def ready(self) -> bool:
        return self.to_pay >= REQUIRED_TO_PAY and self.overdue >= REQUIRED_OVERDUE


@dataclass(frozen=True, slots=True)
class PresentationReport:
    before: PresentationState
    after: PresentationState
    new_meter: str | None  # « Logement 3 (0600-0003) », ou None : rien à créer


def presentation_account(session: Session) -> User:
    phone = next(person.phone for person in CLIENTS if person.key == PRESENTATION_KEY)
    user = session.scalar(select(User).where(User.phone == phone))
    if user is None:
        raise LookupError("Compte de présentation (Arnaud Mavoungou) absent de la base.")
    return user


def presentation_state(session: Session, owner: User, today: date) -> PresentationState:
    """Factures d'Arnaud À PAYER (un paiement en cours ne compte pas), dont celles en retard."""
    bills = session.scalars(
        select(Bill)
        .join(Meter, Meter.id == Bill.meter_id)
        .join(Household, Household.id == Meter.household_id)
        .where(Household.owner_id == owner.id, Bill.status.in_(TO_PAY))
    ).all()
    overdue = sum(1 for bill in bills if bill.due_date < today)
    return PresentationState(len(bills), overdue, sum(bill.amount_total for bill in bills))


def _latest_route_periods(
    today: date, settings: BillingSettings
) -> tuple[int, list[BillingPeriod]]:
    """La tournée dont la dernière émission (≤ aujourd'hui) est la plus récente, et ses deux
    dernières périodes déjà émises (l'avant-dernière puis la dernière)."""
    best: tuple[date, int, list[BillingPeriod]] | None = None
    for route in range(1, ROUTE_COUNT + 1):
        schedule = schedule_for(route, settings)
        months, offset = schedule.billing_period_months, schedule.period_offset_months
        periods = [
            period
            for period in billing_periods(add_months(today, -8), today, months, offset)
            if issue_day(period, schedule) <= today
        ]
        last = periods[-1]
        previous = billing_period(add_months(last.start, -months), months, offset)
        issued = issue_day(last, schedule)
        if best is None or issued > best[0]:
            best = (issued, route, [previous, last])
    if best is None:  # impossible : 8 tournées, toujours une émission passée en 8 mois
        raise LookupError("Aucune tournée n'a émis de facture ces 8 derniers mois.")
    return best[1], best[2]


def _rentals_household(session: Session, owner: User) -> Household:
    household = session.scalar(
        select(Household).where(Household.owner_id == owner.id, Household.name == RENTALS_NAME)
    )
    if household is None:
        household = Household(
            name=RENTALS_NAME,
            district=RENTALS_DISTRICT,
            city=RENTALS_CITY,
            address="Rue des Manguiers, n° 9",
            owner_id=owner.id,
        )
        session.add(household)
        session.flush()
    return household


def _next_number(session: Session) -> int:
    count = session.scalar(
        select(func.count()).select_from(Meter).where(Meter.reference.like("0600-%"))
    )
    return count + 1


def prepare_presentation(
    session: Session, *, today: date, settings: BillingSettings
) -> PresentationReport:
    owner = presentation_account(session)
    before = presentation_state(session, owner, today)
    if before.ready:
        return PresentationReport(before, before, None)

    route, (older, latest) = _latest_route_periods(today, settings)
    household = _rentals_household(session, owner)
    number = _next_number(session)
    meter = Meter(
        household_id=household.id,
        reference=f"0600-{number:04d}",
        label=f"Logement {number}",
        contract_number=f"0600{number:04d}K",
        customer_number=f"0600{number:04d}H",
        e2c_center="POINTE-NOIRE",
        subscribed_power_va=3_000,
        installed_at=older.start,
        billing_route=route,
    )
    session.add(meter)
    session.flush()
    readings = generate_readings(
        PROFILES[ProfileName.SMALL_HOUSEHOLD],
        older.start,
        today - timedelta(days=1),
        start_index_wh=1_000_000 + number * 77_777,
        seed=600_000 + number,
    )
    insert_readings(session, meter.id, readings)
    notifications = []
    for period in (older, latest):
        bill = generate_bill(session, meter, period.start, today=today, settings=settings).bill
        notifications.append(bill_issued_notification(owner.id, bill))
    insert_notifications(session, notifications)
    session.flush()
    after = presentation_state(session, owner, today)
    return PresentationReport(before, after, f"{meter.label} ({meter.reference})")
