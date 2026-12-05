#!/usr/bin/env bash
# Teste le schéma sur un PostgreSQL local jetable. Sans PostGIS installé, les types géométriques sont
# remplacés par du texte UNIQUEMENT pour ce test (contraintes, triggers et vues restent vérifiés ;
# les triggers/fonctions géométriques ne sont pas exécutés).
set -euo pipefail
cd "$(dirname "$0")"
PGBIN=/usr/lib/postgresql/16/bin; D=${PGTEST_DIR:-/tmp/a360pg}; PORT=${PGTEST_PORT:-55432}
if [ ! -d "$D" ]; then
  mkdir -p "$D"; chown postgres "$D"
  su postgres -c "$PGBIN/initdb -D $D -A trust >/dev/null"
fi
su postgres -c "$PGBIN/pg_ctl -D $D -o '-p $PORT -k /tmp' -l $D/log -w start" >/dev/null 2>&1 || true
PSQL="psql -h /tmp -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
$PSQL -c "DROP DATABASE IF EXISTS a360_test" -c "CREATE DATABASE a360_test"
PSQL="$PSQL -d a360_test"
if psql -h /tmp -p $PORT -U postgres -Atc "select 1 from pg_available_extensions where name='postgis'" | grep -q 1; then
  cat 01_schema.sql 02_seed_config.sql | $PSQL
else
  echo "(PostGIS absent : test avec types géométriques simulés)"
  cat 01_schema.sql 02_seed_config.sql \
   | sed -E 's/CREATE EXTENSION IF NOT EXISTS postgis;//; s/geometry\([A-Za-z]+,4326\)/text/g; s/ USING GIST//' | $PSQL
fi
$PSQL -f test_data.sql
