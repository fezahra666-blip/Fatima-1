# ASPERGES 360 – Smart Asparagus Farm Management & Remote Sensing Platform

Plateforme de gestion agronomique de l'asperge (UC157-F1).

**État : étapes 0 et 1.** Fonctionnel : connexion avec rôles, tableau de bord des surfaces, carte des parcelles
(satellite Esri / plan OSM), dessin et modification des limites, import KML/KMZ avec aperçu et validation,
exports CSV / KML / GeoJSON, historique des limites, audit, **import du classeur Excel Brix / yeux / turions** (aperçu, doublons, conflits, traçabilité). Les autres modules sont décrits dans
`docs/ARCHITECTURE.md` et arrivent par étapes.

## Lancer en local (développement)

Prérequis : PostgreSQL 16 + PostGIS, Python 3.12+.

```bash
createdb asperges360
cat db/01_schema.sql db/02_seed_config.sql | psql -d asperges360
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
export DATABASE_URL=postgresql://USER@localhost/asperges360
export JWT_SECRET=$(python -c "import secrets;print(secrets.token_urlsafe(48))")
export ADMIN_EMAIL=vous@exemple.com ADMIN_PASSWORD='un-mot-de-passe-de-10+-caractères'   # 1er admin, créé si aucun utilisateur
python -m app.cli seed-parcelles ../data/parcelles_provisoire.csv   # 16 parcelles (surfaces déclarées, sans limites)
uvicorn app.main:app --port 8000        # puis http://localhost:8000
```

Avec Docker : `cp .env.example .env` (remplir), puis `docker compose up -d --build` (non testé dans l'environnement de développement).
Autres utilisateurs : `NEW_USER_PASSWORD=… python -m app.cli create-user EMAIL "Nom" technicien`
(rôles : admin, responsable_agro, technicien, saisie_terrain, lecture ; seuls admin et responsable_agro modifient les parcelles).

## Tests
`db/test_schema.sh` (schéma + calculs SQL) et `cd backend && pytest` (API : authentification, rôles, import KML/KMZ, XML dangereux refusé,
géométries invalides refusées, historique des limites, exports) – nécessitent un PostgreSQL local avec PostGIS.

## Points à connaître
- **Fond satellite** : tuiles Esri World Imagery, adaptées à l'usage interne/développement ; pour une exploitation commerciale,
  vérifier les conditions d'utilisation ou utiliser Sentinel Hub / un fournisseur sous licence. Ce ne sont pas les indices du module Télédétection (étape 6).
- **Surfaces** : les surfaces « déclarées » viennent de votre feuille manuscrite (ASP1 à confirmer). La surface « carte » est calculée sur l'ellipsoïde à partir des polygones.
- Modification des limites : les anciennes limites sont conservées (`parcelle_geom_historique`). L'édition d'un polygone à trous/multi-parties n'est pas gérée dans l'éditeur graphique (importer à la place).
- Import Excel : la colonne « Brix » du classeur de l'exploitation est du Brix racinaire (confirmé) ; « Brix blanche » est enregistré comme Brix blanc.
- Pas encore : hors ligne, modules 03 à 15, interface de gestion des utilisateurs.

Documents : `docs/ARCHITECTURE.md`, `docs/INFORMATIONS_A_FOURNIR.md`.

## Version autonome (sans serveur) : `dist/asperges360.html`
Un seul fichier à ouvrir sur le téléphone : carte, saisie (stade, Brix, yeux/turions, récolte, traitements), suivi,
météo (Open-Meteo), export Excel, image de la carte, sauvegarde JSON. Historique Brix/yeux/turions/récoltes intégré
(lecture seule) ; les saisies restent dans le navigateur du téléphone (pas de partage entre appareils).
Régénérer : `python tools/build_app_locale.py` (lit data/*.kml, data/*.csv, data/*.xlsx).
