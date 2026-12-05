# ASPERGES 360 – Smart Asparagus Farm Management & Remote Sensing Platform

Plateforme de gestion agronomique de l'asperge (UC157-F1) : parcelles, télédétection, récoltes, Brix/yeux,
irrigation, fertigation, essais, phytosanitaire, laboratoire, IA.

**État : étape 0 – architecture + modèle de données (testé).**

- `docs/ARCHITECTURE.md` – architecture, plan par étapes
- `docs/INFORMATIONS_A_FOURNIR.md` – fichiers/paramètres à fournir (rien n'est inventé)
- `db/01_schema.sql` – schéma PostgreSQL/PostGIS ; `db/02_seed_config.sql` – configuration initiale du cahier des charges
- `db/test_schema.sh` – test du schéma et des calculs (vues UF, rendement, stock, impact 2ᵉ récolte, contraintes)
- `docker-compose.yml`, `.env.example`, `ops/backup.sh`

Démarrage base : `cp .env.example .env && docker compose up -d db`.
