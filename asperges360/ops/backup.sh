#!/usr/bin/env bash
# Sauvegarde quotidienne chiffrée de la base. Variables : PGHOST PGUSER PGPASSWORD PGDATABASE, BACKUP_DIR, BACKUP_PASSPHRASE
set -euo pipefail
: "${BACKUP_PASSPHRASE:?}"; DIR=${BACKUP_DIR:-./backups}; mkdir -p "$DIR"
F="$DIR/asperges360_$(date +%Y%m%d_%H%M%S).dump.gpg"
pg_dump -Fc --schema=a360 | gpg --batch --yes --pinentry-mode loopback --passphrase "$BACKUP_PASSPHRASE" -c -o "$F"
# rétention simple : 30 jours (à compléter par la copie vers S3)
find "$DIR" -name 'asperges360_*.dump.gpg' -mtime +30 -delete
echo "Sauvegarde : $F"
