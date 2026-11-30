"""Exports CSV du back-office, protégés contre l'injection de formules (revue de sécurité A10.2).

Un texte venu d'un client (nom, nom de foyer…) peut commencer par « = » : ouvert dans Excel ou
LibreOffice, il deviendrait une formule active (`=HYPERLINK(…)`, appel à une commande…). Règle de
l'OWASP (« CSV Injection ») : toute cellule de TEXTE qui commence par `=`, `+`, `-`, `@`, une
tabulation ou un retour chariot est précédée d'une apostrophe ; le tableur l'affiche alors comme du
texte, sans l'apostrophe. Les nombres (montants en FCFA entiers, identifiants) restent des nombres.

Tout export CSV passe par `csv_writer` : jamais `csv.writer` directement (testé dans
`tests/test_csv_export.py`, qui cherche tout `csv.writer(` hors de ce fichier).
"""

import csv
from collections.abc import Iterable
from typing import IO, Any

# Premiers caractères qu'un tableur interprète comme le début d'une formule.
FORMULA_TRIGGERS = ("=", "+", "-", "@", "\t", "\r")


def neutralize_cell(value: Any) -> Any:
    """Texte qui commencerait une formule → précédé d'une apostrophe ; le reste est inchangé."""
    if isinstance(value, str) and value.startswith(FORMULA_TRIGGERS):
        return "'" + value
    return value


class SafeCsvWriter:
    """`csv.writer` du back-office (séparateur « ; », Excel en français), cellules neutralisées."""

    def __init__(self, out: IO[str]) -> None:
        self._writer = csv.writer(out, delimiter=";", lineterminator="\n")

    def writerow(self, row: Iterable[Any]) -> None:
        self._writer.writerow([neutralize_cell(value) for value in row])


def csv_writer(out: IO[str]) -> SafeCsvWriter:
    return SafeCsvWriter(out)
