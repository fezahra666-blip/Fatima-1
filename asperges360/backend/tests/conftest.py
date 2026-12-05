import os
import subprocess
from pathlib import Path

import psycopg
import pytest

ROOT = Path(__file__).resolve().parents[2]
PG = dict(host="/tmp", port=int(os.environ.get("PGTEST_PORT", 55432)), user="postgres")
os.environ["DATABASE_URL"] = f"postgresql://postgres@/a360_api_test?host=/tmp&port={PG['port']}"
os.environ["JWT_SECRET"] = "x" * 40
os.environ["ADMIN_EMAIL"] = "admin@example.test"
os.environ["ADMIN_PASSWORD"] = "motdepasse-test-1"


@pytest.fixture(scope="session", autouse=True)
def database():
    d = os.environ.get("PGTEST_DIR", "/tmp/a360pg")
    subprocess.run(["su", "postgres", "-c",
                    f"/usr/lib/postgresql/16/bin/pg_ctl -D {d} -o '-p {PG['port']} -k /tmp' -w start"],
                   capture_output=True)
    with psycopg.connect(dbname="postgres", autocommit=True, **PG) as c:
        c.execute("DROP DATABASE IF EXISTS a360_api_test")
        c.execute("CREATE DATABASE a360_api_test")
    with psycopg.connect(dbname="a360_api_test", autocommit=True, **PG) as c:
        for f in ("01_schema.sql", "02_seed_config.sql"):
            c.execute((ROOT / "db" / f).read_text())
    yield


@pytest.fixture(scope="session")
def client(database):
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c


def _login(client, email, pw):
    r = client.post("/api/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


@pytest.fixture(scope="session")
def admin(client):
    return _login(client, "admin@example.test", "motdepasse-test-1")


@pytest.fixture(scope="session")
def lecteur(client):
    from app.cli import create_user
    create_user("lecteur@example.test", "Lecteur", "lecture", "motdepasse-lecteur")
    return _login(client, "lecteur@example.test", "motdepasse-lecteur")
