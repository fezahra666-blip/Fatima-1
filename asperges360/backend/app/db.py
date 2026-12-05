import contextlib
import os

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

DSN = os.environ.get("DATABASE_URL", "postgresql://asperges@localhost/asperges360")

pool = ConnectionPool(
    DSN, min_size=1, max_size=10, open=False,
    kwargs={"row_factory": dict_row, "options": "-c search_path=a360,public"},
)


def open_pool():
    pool.open(wait=True)


def close_pool():
    pool.close()


@contextlib.contextmanager
def tx(user_id=None):
    """Transaction ; l'utilisateur est transmis au trigger d'audit (a360.user_id)."""
    with pool.connection() as conn:
        if user_id:
            conn.execute("SELECT set_config('a360.user_id', %s, true)", (str(user_id),))
        yield conn
