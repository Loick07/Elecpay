"""Activité de paiement simulée de la démo vivante (V3), lancée chaque minute par les tâches.

Chaque facture ouverte a un « plan » FIXE, tiré de sa référence (même facture → même plan) :
- quand elle sera payée, par rapport à son échéance :
  à l'heure 50 % (un tiers dans les 3 derniers jours), 1 à 20 jours de retard 25 %,
  21 à 60 jours 15 %, 61 à 90 jours 10 % ;
- à quelle heure (de 7 h à 21 h, heure de Brazzaville, plus souvent vers midi et le soir) ;
- par qui : le payeur délégué du foyer dans 30 % des cas s'il y en a un, sinon le titulaire ;
- 25 % des paiements sont précédés d'un échec 0 à 2 jours avant (« Solde insuffisant » 60 %,
  « Refusé par l'abonné » 25 %, code PIN jamais saisi donc expiré 15 %).

Chaque passage fait ce que le plan prévoit pour AUJOURD'HUI et dont l'heure est passée.
Exactement comme un vrai paiement : `PaymentService.initiate` (clé d'idempotence, verrou de
la facture) avec le prestataire SIMULÉ ; l'échec vient de ses numéros de test (« … 00000N »).
La confirmation passe ensuite par `scripts.check_pending_payments` et `apply_provider_update`
(reçu, notification) : ce module ne marque jamais rien « payé » ni « réussi » lui-même.

Idempotent : la clé d'idempotence d'une tentative est fixe (facture, jour, sorte) ; relancé,
le passage ne crée rien de plus. PC éteint : un jour manqué n'est pas rejoué en rafale ; une
facture dont le jour de paiement est passé est payée un des jours suivants (une chance sur
trois chaque jour, tirée de la facture et du jour).

Comptes de présentation (`DEMO_PROTECTED_PHONES`, Arnaud par défaut, décision P1) : le
simulateur ne touche JAMAIS à leurs 2 factures ouvertes les plus récentes ni à leur facture en
retard la plus récente ; il paie les autres (en retard et plus anciennes) par le même chemin,
le jour même. Ils ont donc toujours de quoi payer en direct, sans que leur liste s'allonge.
"""

import hashlib
import random
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from enum import StrEnum

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError
from app.core.request_context import RequestContext
from app.core.timezone import CONGO_TZ, local_date
from app.integrations.payment_providers.base import PaymentProvider
from app.modules.bills.models import Bill, BillStatus
from app.modules.households.models import Household, HouseholdMember, MemberRole, MemberStatus
from app.modules.meters.models import Meter
from app.modules.payments.operators import operator_for_phone
from app.modules.payments.schemas import PaymentCreate
from app.modules.payments.service import PaymentService
from app.modules.users.models import User

PAYABLE = (BillStatus.UNPAID, BillStatus.OVERDUE)
ACTIVITY_CONTEXT = RequestContext(ip=None, user_agent="Simulateur de la démo ElecPay")
# Heures de paiement (7 h à 20 h) et leur poids : plus souvent vers midi et le soir.
HOURS = tuple(range(7, 21))
HOUR_WEIGHTS = (2, 3, 3, 3, 4, 6, 6, 4, 3, 3, 4, 6, 6, 3)
CATCH_UP_CHANCE = 3  # facture en retard sur son plan : une chance sur 3 par jour
SUCCESS_AFTER_FAILURE = timedelta(minutes=30)


class Failure(StrEnum):
    INSUFFICIENT_FUNDS = "insufficient_funds"  # PIN saisi, « Solde insuffisant »
    REFUSED = "refused"  # « Paiement refusé par l'abonné »
    NO_PIN = "no_pin"  # PIN jamais saisi : expire après 10 minutes


# Fin du numéro de test du prestataire simulé (6 derniers chiffres) pour chaque échec.
FAILURE_ENDINGS = {Failure.INSUFFICIENT_FUNDS: "2", Failure.REFUSED: "3", Failure.NO_PIN: "4"}


@dataclass(frozen=True, slots=True)
class PaymentPlan:
    pay_day: date
    pay_time: time
    by_delegate: bool
    failure: Failure | None = None
    failure_day: date | None = None
    failure_time: time | None = None


def _rng(*parts: object) -> random.Random:
    digest = hashlib.sha256(":".join(str(part) for part in parts).encode()).hexdigest()
    return random.Random(int(digest[:16], 16))


def _moment(rng: random.Random) -> time:
    hour = rng.choices(HOURS, weights=HOUR_WEIGHTS)[0]
    return time(hour, rng.randrange(60))


def plan_for(reference: str, issue_day: date, due: date) -> PaymentPlan:
    """Plan fixe d'une facture (voir le module)."""
    rng = _rng(reference, "activite")
    first = issue_day + timedelta(days=1)
    draw = rng.random()
    if draw < 0.50:
        if rng.random() < 1 / 3:
            low, high = due - timedelta(days=3), due - timedelta(days=1)
        else:
            low, high = first, due - timedelta(days=4)
    elif draw < 0.75:
        low, high = due + timedelta(days=1), due + timedelta(days=20)
    elif draw < 0.90:
        low, high = due + timedelta(days=21), due + timedelta(days=60)
    else:
        low, high = due + timedelta(days=61), due + timedelta(days=90)
    low = max(low, first)
    high = max(high, low)
    pay_day = low + timedelta(days=rng.randint(0, (high - low).days))
    pay_time = _moment(rng)
    by_delegate = rng.random() < 0.30
    if rng.random() >= 0.25:
        return PaymentPlan(pay_day, pay_time, by_delegate)
    kind = rng.choices(list(Failure), weights=(60, 25, 15))[0]
    failure_day = max(pay_day - timedelta(days=rng.randint(0, 2)), first)
    failure_time = _moment(rng)
    if failure_day == pay_day:  # même jour : l'échec d'abord, le succès au moins 30 min après
        start = datetime.combine(pay_day, min(failure_time, pay_time))
        failure_time = start.time()
        pay_time = max(pay_time, (start + SUCCESS_AFTER_FAILURE).time())
    return PaymentPlan(pay_day, pay_time, by_delegate, kind, failure_day, failure_time)


def failure_number(payer_phone: str, failure: Failure) -> str:
    """Numéro de test du prestataire simulé, chez l'opérateur du payeur : +242 06 100 00 0N."""
    prefix = payer_phone.removeprefix("+242")[:2]
    return f"+242{prefix}100000{FAILURE_ENDINGS[failure]}"


@dataclass(frozen=True, slots=True)
class OpenBill:
    bill: Bill
    owner: User
    delegate: User | None
    protected: bool


def protected_reserve(bills: Sequence[Bill], today: date) -> set[int]:
    """Réserve d'un compte de présentation : ses 2 factures ouvertes les plus récentes et sa
    facture en retard la plus récente (jamais payées par le simulateur)."""
    recent = sorted(bills, key=lambda bill: (bill.issued_at, bill.id), reverse=True)
    reserve = {bill.id for bill in recent[:2]}
    overdue = [bill for bill in recent if bill.due_date < today]
    if overdue:
        reserve.add(overdue[0].id)
    return reserve


class _Activity:
    def __init__(self, session: Session, service: PaymentService, now: datetime, protected):
        self.session = session
        self.service = service
        self.now = now
        local = now.astimezone(CONGO_TZ)
        self.today = local.date()
        self.clock = local.time()
        self.protected_phones = set(protected)
        self.counts: Counter = Counter()

    def run(self) -> Counter:
        open_bills = self._open_bills()
        by_owner: dict[int, list[OpenBill]] = {}
        for item in open_bills:
            if item.protected:
                by_owner.setdefault(item.owner.id, []).append(item)
        for items in by_owner.values():
            reserve = protected_reserve([item.bill for item in items], self.today)
            for item in items:
                if item.bill.id in reserve:
                    self.counts["kept_for_presentation"] += 1
                elif item.bill.due_date < self.today:  # plus ancienne, en retard : payée
                    self._protected_payment(item)
        for item in open_bills:
            if not item.protected:
                self._planned(item)
        return self.counts

    def _open_bills(self) -> list[OpenBill]:
        rows = self.session.execute(
            select(Bill, Household, User)
            .join(Meter, Meter.id == Bill.meter_id)
            .join(Household, Household.id == Meter.household_id)
            .join(User, User.id == Household.owner_id)
            .where(Bill.status.in_(PAYABLE))
            .order_by(Bill.id)
        ).all()
        delegates = self._delegates({household.id for _, household, _ in rows})
        return [
            OpenBill(bill, owner, delegates.get(household.id), owner.phone in self.protected_phones)
            for bill, household, owner in rows
        ]

    def _delegates(self, household_ids: set[int]) -> dict[int, User]:
        if not household_ids:
            return {}
        rows = self.session.execute(
            select(HouseholdMember.household_id, User)
            .join(User, User.id == HouseholdMember.user_id)
            .where(
                HouseholdMember.household_id.in_(household_ids),
                HouseholdMember.role == MemberRole.PAYER,
                HouseholdMember.status == MemberStatus.ACTIVE,
            )
            .order_by(HouseholdMember.id)
        ).all()
        delegates: dict[int, User] = {}
        for household_id, user in rows:
            delegates.setdefault(household_id, user)
        return delegates

    # --- Ce que le plan prévoit aujourd'hui ----------------------------------------------------

    def _planned(self, item: OpenBill) -> None:
        bill = item.bill
        plan = plan_for(bill.reference, local_date(bill.issued_at), bill.due_date)
        payer = item.delegate if plan.by_delegate and item.delegate else item.owner
        if plan.failure and plan.failure_day == self.today and self.clock >= plan.failure_time:
            self._pay(bill, payer, failure_number(payer.phone, plan.failure), "echec")
        if plan.pay_day == self.today and self.clock >= plan.pay_time:
            self._pay(bill, payer, payer.phone, "paiement")
        elif plan.pay_day < self.today:  # jour prévu manqué (PC éteint) : rattrapage étalé
            rng = _rng(bill.reference, self.today, "rattrapage")
            if rng.randrange(CATCH_UP_CHANCE) == 0 and self.clock >= _moment(rng):
                self._pay(bill, payer, payer.phone, "rattrapage")

    def _protected_payment(self, item: OpenBill) -> None:
        bill = item.bill
        rng = _rng(bill.reference, self.today, "presentation")
        if self.clock >= _moment(rng):
            self._pay(bill, item.owner, item.owner.phone, "ancienne")

    def _pay(self, bill: Bill, payer: User, phone: str, kind: str) -> None:
        operator = operator_for_phone(phone)
        if operator is None:
            self.counts["skipped_no_mobile_money"] += 1
            return
        key = f"demo-{bill.reference}-{self.today:%Y%m%d}-{kind}"
        try:
            started = self.service.initiate(
                payer,
                PaymentCreate(bill_id=bill.id, operator=operator, phone_number=phone),
                key,
                ACTIVITY_CONTEXT,
            )
        except AppError as problem:  # déjà en cours de paiement, plus payable…
            self.session.rollback()
            self.counts[f"skipped_{problem.code.lower()}"] += 1
            return
        if started.created:
            self.counts["started_" + kind] += 1


def run_activity(
    session: Session,
    *,
    provider: PaymentProvider,
    settings: Settings,
    now: datetime,
    clock: Callable[[], datetime] | None = None,
) -> Counter:
    """Un passage de l'activité simulée, à l'instant `now` (UTC). Valide au fil de l'eau."""
    service = PaymentService(session, provider, settings, now=clock or (lambda: now))
    return _Activity(session, service, now, settings.demo_protected_phones).run()
