from sqlalchemy import Column, DateTime, Integer, MetaData, Table, func, select
from sqlalchemy.engine import Connection

from ..models import Base

metadata = MetaData()
revisions = Table(
    "schema_revisions", metadata,
    Column("version", Integer, primary_key=True),
    Column("applied_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
)


def initial_schema(connection: Connection) -> None:
    # create_all also adopts databases from Parts 1 and 2 without replacing any tables.
    Base.metadata.create_all(connection)


MIGRATIONS = ((1, initial_schema),)


def migrate(connection: Connection) -> None:
    """Apply ordered revisions inside the caller's PostgreSQL schema lock and transaction."""
    revisions.create(connection, checkfirst=True)
    applied = set(connection.scalars(select(revisions.c.version)))
    for version, upgrade in MIGRATIONS:
        if version not in applied:
            upgrade(connection)
            connection.execute(revisions.insert().values(version=version))
