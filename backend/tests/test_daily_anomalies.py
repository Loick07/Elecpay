"""Anomalies des relevés futurs (démo vivante, accord de Loick du 06/12/2026).

Avec ~320 compteurs, la probabilité du profil (0,003 par jour) donnait une vingtaine d'anomalies
« à traiter » par mois : peu réaliste. Le relevé quotidien utilise désormais 0,0005 par jour,
SEULEMENT pour les relevés qu'il ajoute ; les relevés déjà en base ne sont jamais touchés.
"""

from dataclasses import replace
from datetime import date, timedelta

from sqlalchemy import select

from app.modules.consumption.models import MeterReading
from app.simulators import daily
from app.simulators.daily import DAILY_ANOMALY_PROBABILITY, run_daily_tick, tick_seed
from app.simulators.readings import PROFILES, ProfileName, generate_readings
from tests.factories import Billing
from tests.test_daily_tick import setup_meter

METERS = 320
FIRST_DAY = date(2026, 12, 7)


def anomalies_in_30_days(probability: float, first_day: date = FIRST_DAY) -> int:
    """Comme le relevé quotidien : chaque jour, le relevé du jour pour chaque compteur."""
    profile = replace(PROFILES[ProfileName.FAMILY], anomaly_probability=probability)
    count = 0
    for meter_id in range(1, METERS + 1):
        index = 10_000_000
        for offset in range(30):
            day = first_day + timedelta(days=offset)
            # Un passage par jour : le relevé de la journée d'hier, après le point de départ.
            readings = generate_readings(
                profile,
                day,
                day,
                start_index_wh=index,
                seed=tick_seed(meter_id, day),
                anomaly_on_last_day=True,
            )[1:]
            count += sum(reading.is_anomaly for reading in readings)
            valid = [reading for reading in readings if not reading.is_anomaly]
            index = valid[-1].index_wh if valid else index
    return count


def monthly_average(probability: float, months: int = 8) -> float:
    """Moyenne sur plusieurs mois : un seul mois varie beaucoup (de 2 à 12 mesurés)."""
    counts = [
        anomalies_in_30_days(probability, FIRST_DAY + timedelta(days=30 * month))
        for month in range(months)
    ]
    return sum(counts) / months


def test_about_four_or_five_anomalies_a_month_on_320_meters():
    assert DAILY_ANOMALY_PROBABILITY == 0.0005
    assert 3 <= monthly_average(DAILY_ANOMALY_PROBABILITY) <= 7  # mesuré : 5,4


def test_counter_test_the_former_rate_gave_about_twenty():
    """Contre-essai : la même mesure avec l'ancienne probabilité (celle du profil) donne bien
    la vingtaine d'anomalies vue par Loick ; le seuil du test précédent la refuserait."""
    former = PROFILES[ProfileName.FAMILY].anomaly_probability
    assert former == 0.003
    assert monthly_average(former, months=2) > 15


def test_existing_readings_are_never_touched(db_session):
    _, meter = setup_meter(db_session, first=date(2026, 9, 1), last=date(2026, 10, 30))
    existing = {
        reading.id: (reading.read_at, reading.index_wh, reading.is_anomaly, reading.anomaly_status)
        for reading in db_session.scalars(
            select(MeterReading).where(MeterReading.meter_id == meter.id)
        )
    }
    for offset in range(1, 40):
        run_daily_tick(
            db_session, today=date(2026, 10, 31) + timedelta(days=offset), settings=Billing()
        )
    after = {
        reading.id: (reading.read_at, reading.index_wh, reading.is_anomaly, reading.anomaly_status)
        for reading in db_session.scalars(
            select(MeterReading).where(MeterReading.meter_id == meter.id)
        )
    }
    assert {key: value for key, value in after.items() if key in existing} == existing
    assert len(after) > len(existing)  # seulement des relevés AJOUTÉS


def test_the_daily_tick_uses_its_own_probability(db_session, monkeypatch):
    monkeypatch.setattr(daily, "DAILY_ANOMALY_PROBABILITY", 0.0)
    _, meter = setup_meter(db_session, first=date(2026, 9, 1), last=date(2026, 10, 30))
    report = run_daily_tick(db_session, today=date(2026, 12, 15), settings=Billing())
    assert report.counts["readings"] > 40
    assert report.counts["anomalies"] == 0  # le profil (0,003) n'est plus utilisé ici
