"""Restrict registry plugin types to the manifest vocabulary."""

from alembic import op

revision = "0002_plugin_type"
down_revision = "0001_init"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("UPDATE plugins SET plugin_type = 'service' WHERE plugin_type = 'worker'")
    with op.batch_alter_table("plugins") as batch:
        batch.create_check_constraint(
            "ck_plugins_plugin_type", "plugin_type IN ('service', 'app', 'tool', 'daemon')"
        )


def downgrade() -> None:
    # Converted workers are indistinguishable from genuine services.
    with op.batch_alter_table("plugins") as batch:
        batch.drop_constraint("ck_plugins_plugin_type", type_="check")
