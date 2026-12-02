"""tournees de facturation (demo vivante, V1)

Revision ID: b7e1c4d2a901
Revises: 5a98418418f2
Create Date: 2026-12-02 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Migration autonome : n'importe jamais le code de l'application (app.*).
# Colonne FACULTATIVE : les compteurs existants restent sans tournée (NULL), facturés
# exactement comme avant. Aucune facture n'est touchée.

# Identifiants de révision, utilisés par Alembic.
revision: str = "b7e1c4d2a901"
down_revision: str | Sequence[str] | None = "5a98418418f2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("meters", sa.Column("billing_route", sa.SmallInteger(), nullable=True))
    op.create_check_constraint(
        op.f("ck_meters_billing_route_range"), "meters", "billing_route BETWEEN 1 AND 8"
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_meters_billing_route_range"), "meters", type_="check")
    op.drop_column("meters", "billing_route")
