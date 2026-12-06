# ASPERGES 360 – Architecture globale

## 1. Vue d'ensemble

```
Terrain (tél./tablette, PWA)         Bureau (PC)
   │  IndexedDB + file de synchro        │
   └──────────────┬──────────────────────┘
                  ▼ HTTPS (JWT + rôles)
          ┌────────────────┐      ┌────────────────────┐
          │  API (FastAPI) │─────▶│ PostgreSQL 16+PostGIS│  données, audit, sync
          └──┬───┬───┬─────┘      └────────────────────┘
             │   │   └──────────▶ Object storage S3 (MinIO/S3) : PDF, photos, KML, cartes, sauvegardes
             │   └──────────────▶ Worker (jobs) : imports, calcul d'indices, rapports, IA
             │                         │
             │                         ├─▶ Sentinel Hub API (Sentinel-2, Sentinel-1) ou Copernicus CDSE
             │                         └─▶ Google Earth Engine (Landsat, LST)
             └──────────────────────▶ API Claude (assistant IA, appelée côté serveur uniquement)
```

| Couche | Choix | Raison |
|---|---|---|
| Frontend | PWA responsive (React + TypeScript, Vite), i18n `fr` (ajout `ar` RTL, `en`), Leaflet, graphiques ECharts | téléphone/tablette/PC, installable, hors ligne |
| Hors ligne | Service Worker + IndexedDB ; UUID créés côté client ; file d'attente de mutations | saisie terrain sans réseau |
| Backend | Python FastAPI + SQLAlchemy/Alembic, jobs via worker (Procrastinate/Celery) | calculs agronomiques, `rasterio`, `geopandas`, `pandas`, `scipy/statsmodels` |
| Base | PostgreSQL 16 + PostGIS (`db/01_schema.sql`) | géométries, historique, vues de calcul vérifiables |
| Télédétection | Sentinel Hub (S2, S1) et/ou GEE (Landsat/LST) selon accès : **à confirmer** | voir §4 |
| Stockage | S3 compatible, versionné, chiffré | documents, cartes, sauvegardes |
| IA | Claude via API, outils en lecture seule sur la base (requêtes SQL paramétrées + vues) | voir §6 |

## 2. Modèle de données (`db/01_schema.sql`)

- Schéma `a360`, 70 tables, regroupées par module (numéros du cahier des charges).
- **Configurable** : `exploitation`, `parametre`, `campagne`, `variete`, `regime_irrigation`, `stade_def`, `calibre_def`, `engrais`, `organisme_def`, `parametre_labo_def`… Rien n'est figé dans le code. Les campagnes sont des lignes (pas d'année codée en dur) : les années suivantes se créent sans modification.
- **Surfaces** : `parcelle.surface_calculee_ha` (trigger, `ST_Area(geography)`) et `surface_declaree_ha` (saisie). La vue `v_controle_surfaces` compare la somme au total déclaré (95,6 ha) et signale l'écart ; `v_parcelle_surface` fournit la surface de référence (déclarée sinon calculée).
- **Calculs dans des vues SQL** (vérifiables et testés) : rendement t/ha (`v_rendement_recolte`), calibres (`v_repartition_calibres`), unités fertilisantes N/P₂O₅/K₂O (`v_apport_uf`, `v_bilan_fertilisation`), stock (`v_stock_engrais`), dose m³/ha (`v_irrigation`), impact de la 2ᵉ récolte sur la campagne suivante (`v_impact_deuxieme_recolte`), laboratoire vs références (`v_labo_vs_reference`).
- **Pas de seuil inventé** : `reference_labo` est vide tant que l'exploitation ne fournit pas les référentiels (source obligatoire) ; `engrais.pct_*` sont NULL et `composition_verifiee=false` tant que la fiche produit n'est pas saisie ; `stade_def.besoins_*` NULL jusqu'à validation par l'agronome ; la valeur de X (irrigation) vient de `irrigation_reference_x`.
- **Télédétection** : `sat_scene` → `sat_stat_parcelle` (moyenne/min/max/écart-type/p10/p90, % pixels valides) ; `indice_def.avertissement` rappelle que chaque indice est indirect (jamais une mesure directe de chlorophylle ou d'humidité racinaire) et doit s'afficher partout avec l'indice.
- **Historique non destructif** : `import_lot` (hash du fichier, mapping), `import_ligne_brute` (ligne source conservée), `import_conflit` (jamais d'écrasement automatique), colonne `empreinte` unique par ligne importée (anti-doublon), `parcelle_geom_historique`, `audit_log`, suppression logique `supprime_le`.
- **Synchronisation hors ligne** : colonnes `modifie_le`, `appareil_id`, `supprime_le` sur toutes les tables métier + index ; API `GET /sync?since=…` / `POST /sync` ; conflit = dernière modification serveur conservée **et** version client déposée dans `import_conflit`-like `sync_conflit` (à ajouter à l'étape 5).
- **Capteurs** : `capteur` + `capteur_mesure` (série temporelle générique, partitionnable) pour brancher des sondes d'humidité plus tard sans changer le modèle.
- **IA** : `ia_affirmation.niveau` ∈ observation / hypothèse / conclusion_validee. Contraintes SQL : une observation doit citer ses sources ; une conclusion validée exige un valideur humain.

## 3. Sécurité

Rôles : `admin`, `responsable_agro`, `technicien`, `saisie_terrain`, `lecture`. JWT court + refresh, mots de passe Argon2, HTTPS obligatoire, secrets (Sentinel Hub, GEE, clé IA) uniquement en variables d'environnement/coffre, jamais en base ni côté navigateur. Journal d'audit sur les tables sensibles (`SET a360.user_id` par requête).

## 4. Télédétection – connexions réelles

- **Sentinel-2 / Sentinel-1** : Sentinel Hub (Statistical API pour les stats par polygone ; Process API pour les cartes) ou Copernicus Data Space (gratuit). Nécessite un compte et des identifiants OAuth fournis par vous.
- **Landsat / LST** : Google Earth Engine (compte, projet cloud non commercial/commercial à confirmer) ou STAC (Planetary Computer / USGS).
- Les stats sont calculées côté fournisseur sur les polygones de `parcelle.geom`, stockées dans `sat_stat_parcelle` avec la date et le % de pixels valides. **Aucune image ni valeur n'est simulée** : sans identifiants, le module affiche « non connecté ». Résolution : Sentinel 10–20 m, Landsat 30 m ; l'aptitude de ces résolutions à des parcelles/bandes étroites sera discutée avec les premières cartes.

## 5. Plan de développement (modules progressifs)

| Étape | Contenu | Prérequis de votre part |
|---|---|---|
| 0 ✅ | Architecture, modèle de données PostgreSQL/PostGIS testé, configuration initiale, docker-compose | — |
| 1 | API + authentification/rôles + frontend squelette responsive FR + Module 02 (import KML/KMZ, carte, surfaces) | fichier KML/KMZ des 16 parcelles |
| 2 | Import Excel/CSV avec mapping, aperçu, anti-doublon (Module 4 du cahier : historiques) | vos fichiers Excel/CSV 2023-2024 |
| 3 | Modules 05, 06, 13 (récoltes, Brix/yeux, calibres) + dashboard | structure des fichiers de récolte |
| 4 | Modules 08, 09 (irrigation, fertigation, stocks) | valeur de X, fiches engrais |
| 5 | Mode hors ligne + synchronisation | — |
| 6 | Module 03 satellite | accès Sentinel Hub / CDSE / GEE |
| 7 | Modules 10, 04, 07, 11, 12, 14 | référentiels labo, objectifs/hypothèses S04 |
| 8 | Module 15 (assistant IA), rapports PDF/Excel | clé API IA |

## 6. Assistant IA – garde-fous

L'assistant n'accède qu'à des **vues et requêtes en lecture seule**, cite pour chaque observation la table et l'id source, étiquette chaque énoncé (observation / hypothèse / conclusion validée), et refuse de produire une mesure, une référence ou un seuil absent de la base. Les corrélations (Brix, yeux, irrigation, fertigation, rendement) sont calculées par du code statistique déterministe (effectifs, coefficients, p-values, limites) ; le modèle rédige et propose des pistes, il ne calcule pas.

## 7. Sauvegarde

`ops/backup.sh` : `pg_dump` quotidien chiffré vers le stockage S3 + conservation (7 quotidiennes / 4 hebdomadaires / 12 mensuelles) ; archivage WAL recommandé en production ; test de restauration périodique.

## 8. Exports

Excel (`openpyxl`, avec campagnes en colonnes extensibles : les années suivantes s'ajoutent sans refaire le fichier), CSV, PDF (WeasyPrint), KML/KMZ (parcelles et zones d'anomalie).
