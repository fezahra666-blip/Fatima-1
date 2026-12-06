-- ASPERGES 360 – Smart Asparagus Farm Management & Remote Sensing Platform
-- Modèle de données PostgreSQL 16 + PostGIS 3.  Schéma : a360
-- Principes :
--   * identifiants UUID générés côté client possible (mode hors ligne + synchronisation)
--   * aucune valeur propre à l'exploitation n'est codée en dur : tout est configurable
--   * aucune donnée n'est écrasée à l'import : traçabilité import_lot / import_conflit
--   * suppression logique (deleted_at) + audit des modifications
--   * campagnes multi-années : rien n'est lié à une année précise

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS a360;
SET search_path = a360, public;

-- ───────────── 0. Configuration, utilisateurs, audit ─────────────
CREATE TABLE exploitation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL,
  culture_principale text NOT NULL,
  surface_totale_ha numeric(10,2) CHECK (surface_totale_ha > 0),   -- surface déclarée (modifiable)
  nb_parcelles_attendu int,
  systeme_irrigation text,
  fuseau_horaire text NOT NULL DEFAULT 'UTC',
  config jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE utilisateur (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  nom text NOT NULL,
  mot_de_passe_hash text,                       -- ou NULL si SSO
  role text NOT NULL CHECK (role IN ('admin','responsable_agro','technicien','saisie_terrain','lecture')),
  langue text NOT NULL DEFAULT 'fr' CHECK (langue IN ('fr','ar','en')),
  actif boolean NOT NULL DEFAULT true
);

CREATE TABLE parametre (               -- paramètres modifiables (ex. profondeurs de suivi, L de SAVI…)
  cle text PRIMARY KEY,
  valeur jsonb NOT NULL,
  description text
);

CREATE TABLE campagne (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,            -- ex. '2025/2026' : se trie chronologiquement
  date_debut date,                      -- optionnelles : à renseigner par l'exploitation (non déduites des récoltes)
  date_fin date,
  CHECK (date_debut IS NULL OR date_fin IS NULL OR date_fin > date_debut)
);

CREATE TABLE variete (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text
);

CREATE TABLE appareil (                -- terminaux de saisie hors ligne
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur_id uuid REFERENCES utilisateur(id),
  libelle text, derniere_synchro timestamptz
);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  ts timestamptz NOT NULL DEFAULT now(),
  utilisateur_id uuid, table_nom text NOT NULL, ligne_id uuid,
  action text NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')),
  avant jsonb, apres jsonb
);

CREATE TABLE document (               -- stockage sécurisé : le fichier est dans l'object storage
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,                  -- photo, pdf_labo, kml, rapport, …
  nom_fichier text NOT NULL,
  chemin_stockage text NOT NULL,
  sha256 text NOT NULL,
  mime text, taille_octets bigint,
  parcelle_id uuid, essai_id uuid,
  UNIQUE (sha256, nom_fichier)
);

-- ───────────── 1. Imports (conservation des historiques) ─────────────
CREATE TABLE import_lot (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_source text NOT NULL CHECK (type_source IN ('xlsx','csv','kml','kmz','labo_pdf','autre')),
  nom_fichier text NOT NULL,
  sha256 text NOT NULL UNIQUE,         -- un même fichier ne s'importe pas deux fois
  cible text NOT NULL,                 -- table cible (ex. 'releve_brix')
  mapping jsonb NOT NULL DEFAULT '{}', -- correspondance colonnes fichier → colonnes base
  statut text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon','valide','importe','annule')),
  nb_lignes int, nb_inserees int, nb_conflits int, nb_erreurs int,
  rapport jsonb,
  importe_par uuid REFERENCES utilisateur(id),
  importe_le timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE import_ligne_brute (      -- ligne source conservée telle quelle
  id bigserial PRIMARY KEY,
  lot_id uuid NOT NULL REFERENCES import_lot(id) ON DELETE CASCADE,
  feuille text, num_ligne int NOT NULL,
  contenu jsonb NOT NULL,
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','insere','doublon','conflit','erreur','ignore')),
  erreur text, cible_table text, cible_id uuid
);

CREATE TABLE import_conflit (          -- l'existant n'est jamais remplacé automatiquement
  id bigserial PRIMARY KEY,
  lot_id uuid NOT NULL REFERENCES import_lot(id) ON DELETE CASCADE,
  cible_table text NOT NULL, cible_id uuid,
  valeur_existante jsonb, valeur_importee jsonb,
  resolution text CHECK (resolution IN ('garder_existant','garder_importe','conserver_les_deux')),
  resolu_par uuid REFERENCES utilisateur(id), resolu_le timestamptz
);

-- ───────────── 2. Parcelles et cartographie (module 02) ─────────────
CREATE TABLE parcelle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exploitation_id uuid NOT NULL REFERENCES exploitation(id),
  code text NOT NULL UNIQUE,
  nom text,                              -- alias d'usage (ex. 'BIOC 1' pour la parcelle S4)
  secteur text,                          -- ex. ASP1 / ASP2
  type_ligne text CHECK (type_ligne IN ('mono','double')),   -- disposition des lignes de plantation
  surface_note text,                     -- ex. origine de la surface déclarée, à confirmer
  geom geometry(MultiPolygon,4326),
  centroide geometry(Point,4326),
  surface_calculee_ha numeric(10,4),     -- calculée par trigger (ST_Area sur geography)
  surface_declaree_ha numeric(10,4),     -- saisie : peut différer de la surface calculée
  pedologie jsonb NOT NULL DEFAULT '{}', -- caractéristiques pédologiques modifiables
  actif boolean NOT NULL DEFAULT true,
  kml_nom_origine text
);
CREATE INDEX parcelle_geom_gix ON parcelle USING GIST (geom);

CREATE TABLE parcelle_geom_historique (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  geom geometry(MultiPolygon,4326) NOT NULL,
  valide_du timestamptz NOT NULL DEFAULT now(), valide_au timestamptz,
  motif text, lot_import_id uuid REFERENCES import_lot(id)
);

CREATE TABLE parcelle_plantation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  variete_id uuid REFERENCES variete(id),
  annee_plantation int, date_plantation date,
  densite_plants_ha numeric, ecartement_cm numeric, remarque text
);

CREATE OR REPLACE FUNCTION trg_parcelle_geom() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.geom IS NOT NULL THEN
    NEW.surface_calculee_ha := round((ST_Area(NEW.geom::geography)/10000.0)::numeric, 4);
    NEW.centroide := ST_PointOnSurface(NEW.geom);
  END IF;
  IF TG_OP='UPDATE' AND OLD.geom IS NOT NULL AND NEW.geom IS DISTINCT FROM OLD.geom THEN
    INSERT INTO parcelle_geom_historique(parcelle_id, geom, valide_au, motif)
    VALUES (OLD.id, OLD.geom, now(), 'modification des limites');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER parcelle_geom BEFORE INSERT OR UPDATE ON parcelle
  FOR EACH ROW EXECUTE FUNCTION trg_parcelle_geom();

-- ───────────── 3. Télédétection (module 03) ─────────────
CREATE TABLE sat_source (
  code text PRIMARY KEY,               -- S2L2A, S1GRD, LANDSAT_L2
  libelle text NOT NULL,
  fournisseur text NOT NULL,           -- sentinelhub | gee | cdse
  resolution_m numeric, actif boolean NOT NULL DEFAULT true
);                                     -- les identifiants API restent hors base (variables d'environnement / coffre)

CREATE TABLE sat_scene (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_code text NOT NULL REFERENCES sat_source(code),
  scene_externe_id text NOT NULL,
  acquise_le timestamptz NOT NULL,
  couverture_nuageuse_pct numeric,
  emprise geometry(Polygon,4326),
  metadonnees jsonb NOT NULL DEFAULT '{}',
  UNIQUE (source_code, scene_externe_id)
);
CREATE INDEX sat_scene_date ON sat_scene(acquise_le);

CREATE TABLE indice_def (
  code text PRIMARY KEY,               -- NDVI, NDRE, NDMI, SAVI, EVI, LST, S1_VV, S1_VH…
  nom text NOT NULL, formule text NOT NULL,
  bandes jsonb NOT NULL DEFAULT '{}',  -- ex. {"S2L2A":["B8","B4"]}
  parametres jsonb NOT NULL DEFAULT '{}',   -- ex. {"L":0.5} pour SAVI
  unite text,
  avertissement text NOT NULL          -- rappel : indicateur indirect, jamais une mesure directe
);

CREATE TABLE sat_stat_parcelle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scene_id uuid NOT NULL REFERENCES sat_scene(id),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  indice_code text NOT NULL REFERENCES indice_def(code),
  moyenne double precision, minimum double precision, maximum double precision,
  ecart_type double precision, p10 double precision, p90 double precision,
  nb_pixels int, pct_pixels_valides numeric, masque_nuages text,
  calcule_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scene_id, parcelle_id, indice_code)
);

CREATE TABLE sat_raster (              -- cartes thématiques exportées (GeoTIFF/PNG) en object storage
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scene_id uuid NOT NULL REFERENCES sat_scene(id),
  parcelle_id uuid REFERENCES parcelle(id),
  indice_code text NOT NULL REFERENCES indice_def(code),
  format text NOT NULL, chemin_stockage text NOT NULL, sha256 text
);

CREATE TABLE observation_terrain (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  date_obs date NOT NULL, texte text NOT NULL,
  position geometry(Point,4326), photos uuid[] DEFAULT '{}',
  observateur uuid REFERENCES utilisateur(id)
);

CREATE TABLE sat_anomalie (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  scene_id uuid NOT NULL REFERENCES sat_scene(id),
  indice_code text NOT NULL REFERENCES indice_def(code),
  zone geometry(MultiPolygon,4326),
  methode text NOT NULL,               -- méthode de détection documentée (ex. écart à la médiane parcelle)
  ecart numeric,
  statut text NOT NULL DEFAULT 'a_verifier' CHECK (statut IN ('a_verifier','confirmee_terrain','infirmee_terrain')),
  observation_terrain_id uuid REFERENCES observation_terrain(id)
);

-- ───────────── 4. Stades phénologiques (module 04) ─────────────
CREATE TABLE stade_def (
  code text PRIMARY KEY, ordre int NOT NULL UNIQUE, nom text NOT NULL,
  description text,
  besoins_hydriques jsonb, besoins_nutritionnels jsonb,   -- NULL tant que non fournis par l'agronome
  parametres_surveillance jsonb
);
CREATE TABLE parcelle_stade (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  campagne_id uuid NOT NULL REFERENCES campagne(id),
  stade_code text NOT NULL REFERENCES stade_def(code),
  date_debut date NOT NULL, date_fin date,
  origine text NOT NULL DEFAULT 'observe' CHECK (origine IN ('observe','prevu')),
  CHECK (date_fin IS NULL OR date_fin >= date_debut)
);

-- ───────────── 5. Récoltes et qualité (modules 05 et 13) ─────────────
CREATE TABLE calibre_def (
  code text PRIMARY KEY, ordre int NOT NULL UNIQUE,
  diametre_min_mm numeric, diametre_max_mm numeric          -- bornes saisies/confirmées par l'exploitation
);

CREATE TABLE recolte (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  campagne_id uuid NOT NULL REFERENCES campagne(id),
  numero smallint NOT NULL CHECK (numero IN (1,2)),         -- 1 = printemps, 2 = été / fin d'été
  date_debut date, date_fin date,
  essai_modalite_id uuid,                                    -- FK ajoutée plus bas
  remarque text,
  UNIQUE (parcelle_id, campagne_id, numero),
  CHECK (date_fin IS NULL OR date_debut IS NULL OR date_fin >= date_debut)
);

CREATE TABLE recolte_jour (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recolte_id uuid NOT NULL REFERENCES recolte(id),
  date_recolte date NOT NULL,
  poids_kg numeric(12,2) NOT NULL CHECK (poids_kg >= 0),
  longueur_moy_cm numeric, poids_moyen_turion_g numeric,
  qualite_commerciale text,
  poids_declasse_kg numeric CHECK (poids_declasse_kg >= 0),   -- CAT2 / déchets champs ; poids_kg = CAT1 (net)
  surface_saisie_ha numeric,                                   -- surface telle que saisie à la source (information)
  commentaire text,
  lot_import_id uuid REFERENCES import_lot(id),
  empreinte text, UNIQUE (recolte_id, date_recolte)
);
CREATE TABLE recolte_jour_calibre (
  recolte_jour_id uuid NOT NULL REFERENCES recolte_jour(id) ON DELETE CASCADE,
  calibre_code text NOT NULL REFERENCES calibre_def(code),
  poids_kg numeric(12,2) NOT NULL CHECK (poids_kg >= 0),
  PRIMARY KEY (recolte_jour_id, calibre_code)
);

-- ───────────── 6. Brix, turions, yeux (module 06) ─────────────
CREATE TABLE releve_brix (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  date_releve date NOT NULL,
  type text NOT NULL CHECK (type IN ('racinaire','turion','blanc','a_preciser')),  -- a_preciser : type non confirmé à l'import
  valeur numeric(6,2) NOT NULL CHECK (valeur >= 0),
  point_echantillon text, nb_echantillons int, observateur uuid REFERENCES utilisateur(id),
  commentaire text,
  hors_plage boolean NOT NULL DEFAULT false,   -- hors des plages plausibles de l'exploitation : conservée, à vérifier
  lot_import_id uuid REFERENCES import_lot(id),
  empreinte text
);
CREATE INDEX releve_brix_pdt ON releve_brix (parcelle_id, date_releve, type);
CREATE TABLE releve_turions_yeux (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  date_releve date NOT NULL,
  nb_turions numeric(10,3) CHECK (nb_turions >= 0),   -- numérique : valeurs décimales présentes dans l'historique
  nb_yeux numeric(10,3) CHECK (nb_yeux >= 0),
  nb_couronnes int CHECK (nb_couronnes > 0),           -- NULL si non compté (ex. total bloc saisi sur 1 ligne)
  yeux_bons int CHECK (yeux_bons >= 0), yeux_faibles int CHECK (yeux_faibles >= 0),
  unite_echantillon text,              -- ex. 'total_bloc', par plant, par m linéaire
  point_echantillon text, commentaire text,
  hors_plage boolean NOT NULL DEFAULT false,
  lot_import_id uuid REFERENCES import_lot(id),
  empreinte text,
  CHECK (yeux_bons IS NULL OR yeux_faibles IS NULL OR nb_yeux IS NULL OR yeux_bons + yeux_faibles <= nb_yeux)
);
CREATE INDEX releve_ty_pd ON releve_turions_yeux (parcelle_id, date_releve);

-- ───────────── 7. Racines et réserves (module 07) ─────────────
CREATE TABLE rhizotron (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  code text NOT NULL, installe_le date, position geometry(Point,4326),
  UNIQUE (parcelle_id, code)
);
CREATE TABLE mesure_rhizotron (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rhizotron_id uuid NOT NULL REFERENCES rhizotron(id),
  date_mesure date NOT NULL, profondeur_cm numeric,
  longueur_racines_cm numeric, nb_racines int, image_doc_id uuid REFERENCES document(id),
  methode text, empreinte text
);
CREATE TABLE mesure_racine (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  date_mesure date NOT NULL,
  poids_g numeric, diametre_mm numeric, longueur_cm numeric,
  echantillon text, empreinte text
);
CREATE TABLE w_value (                  -- définition/méthode à confirmer par l'agronome (champ methode)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  date_mesure date NOT NULL, valeur numeric NOT NULL,
  methode text, empreinte text
);
-- Analyses glucidiques : voir échantillon / resultat_labo (type_echantillon = 'racinaire')

-- ───────────── 8. Irrigation (module 08) ─────────────
CREATE TABLE regime_irrigation (
  code text PRIMARY KEY,               -- X, 2X, X/2
  facteur numeric NOT NULL CHECK (facteur > 0),
  description text
);
CREATE TABLE irrigation_reference_x (   -- valeur de X par stade/campagne : fournie par l'exploitation
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campagne_id uuid REFERENCES campagne(id), stade_code text REFERENCES stade_def(code),
  x_m3_ha_jour numeric NOT NULL CHECK (x_m3_ha_jour >= 0), source text
);
CREATE TABLE point_eau (                -- Forage 02, Forage 03, …
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE, libelle text, position geometry(Point,4326)
);
CREATE TABLE parcelle_regime (          -- régime appliqué à une parcelle (ou sous-zone) sur une période
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  regime_code text NOT NULL REFERENCES regime_irrigation(code),
  date_debut date NOT NULL, date_fin date, essai_modalite_id uuid
);
CREATE TABLE irrigation_evenement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  debut timestamptz NOT NULL, duree_min numeric CHECK (duree_min >= 0),
  volume_m3 numeric CHECK (volume_m3 >= 0),
  point_eau_id uuid REFERENCES point_eau(id), prevu boolean NOT NULL DEFAULT false,
  empreinte text
);
-- la dose m³/ha est calculée dans la vue v_irrigation (surface modifiable)

CREATE TABLE capteur (                  -- extensible aux capteurs connectés
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL, grandeur text NOT NULL, unite text,
  numero_serie text UNIQUE, parcelle_id uuid REFERENCES parcelle(id),
  profondeur_cm numeric, position geometry(Point,4326), actif boolean NOT NULL DEFAULT true
);
CREATE TABLE capteur_mesure (           -- séries temporelles génériques (IoT)
  capteur_id uuid NOT NULL REFERENCES capteur(id),
  ts timestamptz NOT NULL, valeur double precision NOT NULL,
  PRIMARY KEY (capteur_id, ts)
);
CREATE TABLE humidite_sol (             -- saisies manuelles / imports (20 cm, 40 cm : profondeurs configurables)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  mesure_le timestamptz NOT NULL, profondeur_cm numeric NOT NULL,
  valeur numeric NOT NULL, unite text NOT NULL,        -- unité fournie (%, cbar, …) : pas de conversion implicite
  capteur_id uuid REFERENCES capteur(id), empreinte text
);
CREATE TABLE analyse_eau_irrigation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  point_eau_id uuid REFERENCES point_eau(id), parcelle_id uuid REFERENCES parcelle(id),
  mesure_le timestamptz NOT NULL, ph numeric CHECK (ph BETWEEN 0 AND 14),
  ec_ds_m numeric CHECK (ec_ds_m >= 0), empreinte text
);
CREATE TABLE pluviometrie (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid REFERENCES parcelle(id),             -- NULL = station de l'exploitation
  date_mesure date NOT NULL, mm numeric NOT NULL CHECK (mm >= 0), source text, empreinte text
);
CREATE TABLE besoin_theorique (          -- calculé ou importé ; méthode obligatoire (traçabilité)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  date_besoin date NOT NULL, besoin_mm numeric NOT NULL,
  methode text NOT NULL, parametres jsonb NOT NULL DEFAULT '{}'
);

-- ───────────── 9. Fertigation (module 09) ─────────────
CREATE TABLE engrais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL UNIQUE, categorie text,
  forme text CHECK (forme IN ('solide','liquide')), densite numeric,
  pct_n numeric CHECK (pct_n BETWEEN 0 AND 100),
  pct_p2o5 numeric CHECK (pct_p2o5 BETWEEN 0 AND 100),
  pct_k2o numeric CHECK (pct_k2o BETWEEN 0 AND 100),
  autres_elements jsonb NOT NULL DEFAULT '{}',          -- S, Fe, Mg, oligoéléments…
  composition_verifiee boolean NOT NULL DEFAULT false,  -- true seulement après saisie de la fiche produit
  source_composition text
);
CREATE TABLE apport_fertilisant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  campagne_id uuid NOT NULL REFERENCES campagne(id),
  date_apport date NOT NULL,
  engrais_id uuid NOT NULL REFERENCES engrais(id),
  quantite_kg numeric NOT NULL CHECK (quantite_kg >= 0),
  surface_traitee_ha numeric CHECK (surface_traitee_ha > 0),   -- défaut : surface de la parcelle
  mode text CHECK (mode IN ('fertigation','epandage','foliaire')),
  empreinte text
);
CREATE TABLE stock_engrais_mouvement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engrais_id uuid NOT NULL REFERENCES engrais(id),
  date_mouvement date NOT NULL,
  type text NOT NULL CHECK (type IN ('entree','sortie','ajustement')),
  quantite_kg numeric NOT NULL,                       -- >0 ; le signe est donné par le type (ajustement : ±)
  apport_id uuid REFERENCES apport_fertilisant(id), reference text,
  CHECK (type = 'ajustement' OR quantite_kg > 0)
);

-- ───────────── 10. Expérimentations (module 10) ─────────────
CREATE TABLE essai (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE, titre text NOT NULL,
  objectif text, hypothese text,
  campagne_id uuid REFERENCES campagne(id),
  date_debut date, date_fin date, suivi_jusqu_a text,   -- ex. 'première récolte 2027'
  statut text NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('prevu','en_cours','termine','abandonne')),
  conclusion text, conclusion_validee_par uuid REFERENCES utilisateur(id)
);
CREATE TABLE essai_modalite (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  essai_id uuid NOT NULL REFERENCES essai(id),
  code text NOT NULL, description text,
  est_temoin boolean NOT NULL DEFAULT false,
  date_debut date, date_fin date,
  date_fin_a_confirmer boolean NOT NULL DEFAULT false,
  parametres jsonb NOT NULL DEFAULT '{}',
  UNIQUE (essai_id, code)
);
CREATE TABLE essai_parcelle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  essai_id uuid NOT NULL REFERENCES essai(id),
  modalite_id uuid NOT NULL REFERENCES essai_modalite(id),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  repetition int, surface_ha numeric, zone geometry(MultiPolygon,4326),
  UNIQUE (essai_id, parcelle_id, repetition)
);
CREATE TABLE essai_parametre (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  essai_id uuid NOT NULL REFERENCES essai(id),
  nom text NOT NULL, unite text, source_table text,
  UNIQUE (essai_id, nom)
);
CREATE TABLE essai_resultat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  essai_id uuid NOT NULL REFERENCES essai(id),
  modalite_id uuid REFERENCES essai_modalite(id),
  parcelle_id uuid REFERENCES parcelle(id),
  parametre text NOT NULL, date_mesure date, valeur numeric, unite text
);
CREATE TABLE essai_analyse_stat (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  essai_id uuid NOT NULL REFERENCES essai(id),
  methode text NOT NULL,                 -- ANOVA, Kruskal-Wallis, t de Student…
  parametre text NOT NULL,
  resultats jsonb NOT NULL,              -- statistiques, p-value, effectifs, hypothèses vérifiées
  limites text,                          -- ex. peu de répétitions
  execute_le timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE recolte ADD FOREIGN KEY (essai_modalite_id) REFERENCES essai_modalite(id);
ALTER TABLE parcelle_regime ADD FOREIGN KEY (essai_modalite_id) REFERENCES essai_modalite(id);

-- ───────────── 11. Phytosanitaire (module 11) ─────────────
CREATE TABLE organisme_def (
  code text PRIMARY KEY, nom text NOT NULL,
  type text NOT NULL CHECK (type IN ('ravageur','maladie','adventice','autre'))
);
CREATE TABLE piege (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  code text NOT NULL, type text, position geometry(Point,4326),
  UNIQUE (parcelle_id, code)
);
CREATE TABLE comptage_piege (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  piege_id uuid NOT NULL REFERENCES piege(id),
  organisme_code text NOT NULL REFERENCES organisme_def(code),
  date_releve date NOT NULL, nombre int NOT NULL CHECK (nombre >= 0), empreinte text
);
CREATE TABLE observation_phyto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  organisme_code text NOT NULL REFERENCES organisme_def(code),
  date_obs date NOT NULL, incidence_pct numeric CHECK (incidence_pct BETWEEN 0 AND 100),
  intensite text, methode text, notes text, empreinte text
);
CREATE TABLE produit_phyto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL UNIQUE, matiere_active text, type text,
  homologation_ref text, delai_avant_recolte_j int, notes text
);
CREATE TABLE intervention_phyto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcelle_id uuid NOT NULL REFERENCES parcelle(id),
  produit_id uuid NOT NULL REFERENCES produit_phyto(id),
  cible_organisme text REFERENCES organisme_def(code),
  date_intervention date NOT NULL,
  dose_par_ha numeric CHECK (dose_par_ha >= 0), unite_dose text,
  volume_bouillie_l_ha numeric, surface_traitee_ha numeric,
  operateur text, conditions_meteo text, empreinte text
);
CREATE TABLE efficacite_traitement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intervention_id uuid NOT NULL REFERENCES intervention_phyto(id),
  date_controle date NOT NULL, mesure_avant numeric, mesure_apres numeric,
  methode text NOT NULL, efficacite_pct numeric
);

-- ───────────── 12. Analyses de laboratoire (module 12) ─────────────
CREATE TABLE laboratoire (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nom text NOT NULL UNIQUE, accreditation text
);
CREATE TABLE echantillon (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('sol','eau','foliaire','racinaire','turion','microbiologique')),
  parcelle_id uuid REFERENCES parcelle(id), point_eau_id uuid REFERENCES point_eau(id),
  date_prelevement date NOT NULL, profondeur_cm numeric, position geometry(Point,4326),
  laboratoire_id uuid REFERENCES laboratoire(id), code_labo text, rapport_doc_id uuid REFERENCES document(id)
);
CREATE TABLE parametre_labo_def (
  code text PRIMARY KEY,                 -- pH, EC, CEC, MO, Cd, N, P, K, …
  nom text NOT NULL, unite_standard text, categorie text
);
CREATE TABLE resultat_labo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  echantillon_id uuid NOT NULL REFERENCES echantillon(id),
  parametre_code text NOT NULL REFERENCES parametre_labo_def(code),
  valeur numeric, valeur_texte text, unite text NOT NULL,
  limite_detection numeric, inferieur_ld boolean NOT NULL DEFAULT false,
  methode text, empreinte text
);
CREATE TABLE reference_labo (            -- référentiels FOURNIS (aucun seuil inventé)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parametre_code text NOT NULL REFERENCES parametre_labo_def(code),
  type_echantillon text NOT NULL,
  nature text NOT NULL CHECK (nature IN ('reglementaire','agronomique')),
  valeur_min numeric, valeur_max numeric, unite text NOT NULL,
  source text NOT NULL, reference_texte text, juridiction text,
  valable_du date, valable_au date, verifie_par uuid REFERENCES utilisateur(id)
);

-- ───────────── 14. Main-d'œuvre et opérations (module 14) ─────────────
CREATE TABLE type_tache (
  code text PRIMARY KEY, nom text NOT NULL
);
CREATE TABLE saisie_main_oeuvre (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date_travail date NOT NULL, parcelle_id uuid REFERENCES parcelle(id),
  tache_code text NOT NULL REFERENCES type_tache(code),
  equipe text, nb_personnes numeric CHECK (nb_personnes >= 0),
  heures_total numeric CHECK (heures_total >= 0),
  quantite_realisee numeric, unite_quantite text,       -- ex. kg récoltés, ha traités
  cout_total numeric, devise text, empreinte text
);
CREATE TABLE cout_operationnel (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date_cout date NOT NULL, categorie text NOT NULL, parcelle_id uuid REFERENCES parcelle(id),
  montant numeric NOT NULL, devise text NOT NULL, libelle text
);

-- ───────────── 15. Intelligence agronomique (module 15) ─────────────
CREATE TABLE ia_rapport (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL, titre text NOT NULL,
  parametres jsonb NOT NULL DEFAULT '{}', contenu_md text,
  modele text, genere_le timestamptz NOT NULL DEFAULT now(), demande_par uuid REFERENCES utilisateur(id)
);
CREATE TABLE ia_affirmation (            -- chaque énoncé est classé et relié à ses sources
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rapport_id uuid NOT NULL REFERENCES ia_rapport(id) ON DELETE CASCADE,
  niveau text NOT NULL CHECK (niveau IN ('observation','hypothese','conclusion_validee')),
  texte text NOT NULL,
  sources jsonb NOT NULL DEFAULT '[]',   -- [{table, id, champ}] : obligatoire pour une observation
  validee_par uuid REFERENCES utilisateur(id), validee_le timestamptz,
  CHECK (niveau <> 'conclusion_validee' OR (validee_par IS NOT NULL AND validee_le IS NOT NULL)),
  CHECK (niveau <> 'observation' OR jsonb_array_length(sources) > 0)
);

-- ───────────── Colonnes communes, synchronisation, audit ─────────────
-- Ajoutées à toutes les tables métier (hors journaux/imports/références simples).
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.tables
           WHERE table_schema='a360' AND table_type='BASE TABLE'
             AND table_name NOT IN ('audit_log','import_ligne_brute','import_conflit','capteur_mesure','parametre',
                                    'recolte_jour_calibre')
  LOOP
    EXECUTE format('ALTER TABLE a360.%I
      ADD COLUMN IF NOT EXISTS cree_le timestamptz NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS modifie_le timestamptz NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS modifie_par uuid,
      ADD COLUMN IF NOT EXISTS appareil_id uuid,
      ADD COLUMN IF NOT EXISTS supprime_le timestamptz', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION trg_modifie_le() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.modifie_le := now(); RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION trg_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE uid uuid := nullif(current_setting('a360.user_id', true), '')::uuid;
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO a360.audit_log(utilisateur_id,table_nom,ligne_id,action,apres) VALUES (uid,TG_TABLE_NAME,NEW.id,'INSERT',to_jsonb(NEW));
  ELSIF TG_OP='UPDATE' THEN
    INSERT INTO a360.audit_log(utilisateur_id,table_nom,ligne_id,action,avant,apres) VALUES (uid,TG_TABLE_NAME,NEW.id,'UPDATE',to_jsonb(OLD),to_jsonb(NEW));
  ELSE
    INSERT INTO a360.audit_log(utilisateur_id,table_nom,ligne_id,action,avant) VALUES (uid,TG_TABLE_NAME,OLD.id,'DELETE',to_jsonb(OLD));
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
           WHERE table_schema='a360' AND column_name='modifie_le'
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON a360.%I FOR EACH ROW EXECUTE FUNCTION a360.trg_modifie_le()', 'tg_ml_'||t, t);
    EXECUTE format('CREATE INDEX %I ON a360.%I (modifie_le)', 'ix_sync_'||t, t);   -- curseur de synchronisation
  END LOOP;
  -- audit sur les tables sensibles
  FOREACH t IN ARRAY ARRAY['parcelle','recolte_jour','releve_brix','releve_turions_yeux','irrigation_evenement',
                           'apport_fertilisant','essai','essai_modalite','resultat_labo','reference_labo','utilisateur','ia_affirmation']
  LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON a360.%I FOR EACH ROW EXECUTE FUNCTION a360.trg_audit()', 'tg_audit_'||t, t);
  END LOOP;
END $$;

-- Anti-doublons à l'import (empreinte = hash du contenu normalisé de la ligne source)
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT table_name FROM information_schema.columns
           WHERE table_schema='a360' AND column_name='empreinte'
  LOOP
    EXECUTE format('CREATE UNIQUE INDEX %I ON a360.%I (empreinte) WHERE empreinte IS NOT NULL', 'ux_emp_'||t, t);
  END LOOP;
END $$;

-- ───────────── Vues de calcul (vérifiables) ─────────────
-- Surface : somme des parcelles calculées vs surface déclarée de l'exploitation
CREATE VIEW v_controle_surfaces AS
SELECT e.nom, e.surface_totale_ha AS declaree_ha,
       count(p.*) AS nb_parcelles, e.nb_parcelles_attendu,
       sum(p.surface_calculee_ha) AS somme_calculee_ha,
       sum(p.surface_declaree_ha) AS somme_parcelles_declaree_ha,
       e.surface_totale_ha - sum(p.surface_calculee_ha) AS ecart_ha
FROM exploitation e LEFT JOIN parcelle p ON p.exploitation_id=e.id AND p.supprime_le IS NULL AND p.actif
GROUP BY e.id;

-- Surface de référence d'une parcelle : déclarée si saisie, sinon calculée
CREATE VIEW v_parcelle_surface AS
SELECT id AS parcelle_id, code, COALESCE(surface_declaree_ha, surface_calculee_ha) AS surface_ha
FROM parcelle WHERE supprime_le IS NULL;

-- Récolte : production et rendement t/ha par parcelle, campagne, numéro de récolte
CREATE VIEW v_rendement_recolte AS
SELECT r.id AS recolte_id, r.parcelle_id, r.campagne_id, r.numero,
       min(j.date_recolte) AS premiere_date, max(j.date_recolte) AS derniere_date,
       count(j.*) AS nb_jours_recolte,
       sum(j.poids_kg)/1000.0 AS production_t,                       -- CAT1 (net commercial)
       (sum(j.poids_kg) + COALESCE(sum(j.poids_declasse_kg),0))/1000.0 AS production_brute_t,
       sum(j.poids_kg)/1000.0 / NULLIF(s.surface_ha,0) AS rendement_t_ha,
       sum(j.poids_declasse_kg)/NULLIF(sum(j.poids_kg),0)*100 AS taux_declassement_pct
FROM recolte r
JOIN v_parcelle_surface s ON s.parcelle_id=r.parcelle_id
LEFT JOIN recolte_jour j ON j.recolte_id=r.id AND j.supprime_le IS NULL
WHERE r.supprime_le IS NULL
GROUP BY r.id, s.surface_ha;

-- Répartition des calibres (% du poids classé)
CREATE VIEW v_repartition_calibres AS
SELECT j.recolte_id, c.calibre_code, sum(c.poids_kg) AS poids_kg,
       sum(c.poids_kg)*100.0/sum(sum(c.poids_kg)) OVER (PARTITION BY j.recolte_id) AS pct
FROM recolte_jour_calibre c JOIN recolte_jour j ON j.id=c.recolte_jour_id
GROUP BY j.recolte_id, c.calibre_code;

-- Unités fertilisantes par apport (kg et kg/ha) : UF = quantité × % / 100
CREATE VIEW v_apport_uf AS
SELECT a.id AS apport_id, a.parcelle_id, a.campagne_id, a.date_apport, e.nom AS engrais,
       a.quantite_kg, COALESCE(a.surface_traitee_ha, s.surface_ha) AS surface_ha,
       a.quantite_kg*e.pct_n/100.0     AS uf_n_kg,
       a.quantite_kg*e.pct_p2o5/100.0  AS uf_p2o5_kg,
       a.quantite_kg*e.pct_k2o/100.0   AS uf_k2o_kg,
       a.quantite_kg*e.pct_n/100.0    / NULLIF(COALESCE(a.surface_traitee_ha, s.surface_ha),0) AS uf_n_kg_ha,
       a.quantite_kg*e.pct_p2o5/100.0 / NULLIF(COALESCE(a.surface_traitee_ha, s.surface_ha),0) AS uf_p2o5_kg_ha,
       a.quantite_kg*e.pct_k2o/100.0  / NULLIF(COALESCE(a.surface_traitee_ha, s.surface_ha),0) AS uf_k2o_kg_ha,
       e.composition_verifiee
FROM apport_fertilisant a
JOIN engrais e ON e.id=a.engrais_id
JOIN v_parcelle_surface s ON s.parcelle_id=a.parcelle_id
WHERE a.supprime_le IS NULL;

CREATE VIEW v_bilan_fertilisation AS
SELECT parcelle_id, campagne_id,
       sum(uf_n_kg)/NULLIF(max(surface_ha),0) AS n_kg_ha,
       sum(uf_p2o5_kg)/NULLIF(max(surface_ha),0) AS p2o5_kg_ha,
       sum(uf_k2o_kg)/NULLIF(max(surface_ha),0) AS k2o_kg_ha,
       bool_and(composition_verifiee) AS toutes_compositions_verifiees
FROM v_apport_uf GROUP BY parcelle_id, campagne_id;

CREATE VIEW v_stock_engrais AS
SELECT e.id AS engrais_id, e.nom,
       COALESCE(sum(CASE m.type WHEN 'entree' THEN m.quantite_kg WHEN 'sortie' THEN -m.quantite_kg ELSE m.quantite_kg END),0) AS stock_kg
FROM engrais e LEFT JOIN stock_engrais_mouvement m ON m.engrais_id=e.id AND m.supprime_le IS NULL
GROUP BY e.id;

-- Irrigation : dose en m³/ha et cumul par parcelle
CREATE VIEW v_irrigation AS
SELECT i.id, i.parcelle_id, i.debut, i.duree_min, i.volume_m3,
       i.volume_m3 / NULLIF(s.surface_ha,0) AS dose_m3_ha, i.prevu
FROM irrigation_evenement i JOIN v_parcelle_surface s ON s.parcelle_id=i.parcelle_id
WHERE i.supprime_le IS NULL;

-- Comparaison récolte unique vs double : production de la campagne suivante, par parcelle
CREATE VIEW v_impact_deuxieme_recolte AS
WITH prod AS (
  SELECT r.parcelle_id, c.id AS campagne_id, c.code AS campagne_code,
         bool_or(r.numero=2 AND v.production_t > 0) AS a_eu_deuxieme_recolte,
         sum(v.production_t) FILTER (WHERE r.numero=1) AS prod_r1_t,
         sum(v.production_t) FILTER (WHERE r.numero=2) AS prod_r2_t
  FROM recolte r JOIN campagne c ON c.id=r.campagne_id
  JOIN v_rendement_recolte v ON v.recolte_id=r.id
  GROUP BY r.parcelle_id, c.id, c.code
)
SELECT p.parcelle_id, p.campagne_id, p.a_eu_deuxieme_recolte, p.prod_r2_t,
       n.campagne_id AS campagne_suivante_id,
       n.prod_r1_t AS prod_r1_suivante_t,
       n.prod_r1_t / NULLIF(s.surface_ha,0) AS rendement_r1_suivante_t_ha
FROM prod p
LEFT JOIN LATERAL (SELECT * FROM prod q WHERE q.parcelle_id=p.parcelle_id AND q.campagne_code>p.campagne_code
                   ORDER BY q.campagne_code LIMIT 1) n ON true
JOIN v_parcelle_surface s ON s.parcelle_id=p.parcelle_id;

-- Laboratoire : résultat comparé aux références fournies (jamais de seuil implicite)
CREATE VIEW v_labo_vs_reference AS
SELECT r.id AS resultat_id, e.type AS type_echantillon, e.parcelle_id, e.date_prelevement,
       r.parametre_code, r.valeur, r.unite, ref.nature, ref.valeur_min, ref.valeur_max, ref.source,
       CASE WHEN r.valeur IS NULL OR r.unite <> ref.unite THEN 'non_comparable'
            WHEN ref.valeur_max IS NOT NULL AND r.valeur > ref.valeur_max THEN 'au_dessus'
            WHEN ref.valeur_min IS NOT NULL AND r.valeur < ref.valeur_min THEN 'en_dessous'
            ELSE 'dans_la_reference' END AS situation
FROM resultat_labo r JOIN echantillon e ON e.id=r.echantillon_id
JOIN reference_labo ref ON ref.parametre_code=r.parametre_code AND ref.type_echantillon=e.type
 AND (ref.valable_du IS NULL OR e.date_prelevement>=ref.valable_du)
 AND (ref.valable_au IS NULL OR e.date_prelevement<=ref.valable_au);
