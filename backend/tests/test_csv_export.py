"""Exports CSV protégés contre l'injection de formules (revue de sécurité A10.2)."""

import csv
import io
from pathlib import Path

import pytest

from app.core.csv_export import FORMULA_TRIGGERS, csv_writer, neutralize_cell
from app.core.validation import normalize_full_name

APP = Path(__file__).resolve().parents[1] / "app"
TRAP = '=HYPERLINK("http://pirate.example";"Cliquez") Ngoma'


def write(rows: list[list[object]], *, safe: bool) -> list[list[str]]:
    out = io.StringIO()
    writer = csv_writer(out) if safe else csv.writer(out, delimiter=";", lineterminator="\n")
    for row in rows:
        writer.writerow(row)
    return list(csv.reader(io.StringIO(out.getvalue()), delimiter=";"))


def test_the_threat_is_real_a_name_starting_with_equals_is_accepted_at_sign_up():
    # Le nom contient des lettres : la validation l'accepte. La protection se fait donc à l'export.
    assert normalize_full_name(TRAP) == TRAP


@pytest.mark.parametrize("first", FORMULA_TRIGGERS)
def test_every_formula_trigger_is_neutralized(first):
    assert neutralize_cell(f"{first}1+1") == f"'{first}1+1"


@pytest.mark.parametrize("first", ["=", "+", "-", "@", "\t", "\r"])
def test_the_triggers_are_those_of_owasp(first):
    assert first in FORMULA_TRIGGERS


@pytest.mark.parametrize(
    "value",
    ["Grâce Ngoma", "Maison Mpita", "", "A = B", "0412-8833", "Sept.-Oct. 2026", "571,000"],
)
def test_ordinary_text_is_unchanged(value):
    assert neutralize_cell(value) == value


@pytest.mark.parametrize("value", [40_384, -1, 0, None])
def test_numbers_stay_numbers(value):
    # Montants en FCFA entiers et identifiants : jamais transformés en texte.
    assert neutralize_cell(value) == value


def test_counter_test_without_the_protection_the_cell_would_be_a_formula():
    """Contre-essai : le même export écrit avec `csv.writer` seul laisse « = » en tête de cellule
    (formule active dans Excel) ; avec `csv_writer`, la cellule commence par une apostrophe."""
    rows = [["id", "nom"], [7, TRAP]]
    unsafe = write(rows, safe=False)
    assert unsafe[1][1].startswith("=")
    safe = write(rows, safe=True)
    assert safe[1][1] == "'" + TRAP
    assert not safe[1][1].startswith(FORMULA_TRIGGERS)
    assert safe[1][0] == "7"  # le nombre n'a pas d'apostrophe
    assert safe[0] == ["id", "nom"]


def test_every_csv_export_goes_through_the_safe_writer():
    """Aucun `csv.writer(` dans le code de l'API, hors de l'utilitaire : un nouvel export ne peut
    pas oublier la protection."""
    offenders = [
        str(path.relative_to(APP))
        for path in APP.rglob("*.py")
        if path.name != "csv_export.py" and "csv.writer(" in path.read_text(encoding="utf-8")
    ]
    assert offenders == []
