-- Données de configuration initiale : UNIQUEMENT ce qui figure dans le cahier des charges.
-- Rien n'est inventé : les valeurs inconnues restent NULL et sont à fournir (voir docs/INFORMATIONS_A_FOURNIR.md).
SET search_path = a360, public;

INSERT INTO exploitation (nom, culture_principale, surface_totale_ha, nb_parcelles_attendu, systeme_irrigation)
VALUES ('Exploitation – asperges (nom à confirmer)', 'Asperge verte', 95.6, 16, 'goutte-à-goutte');

INSERT INTO variete (code, description) VALUES ('UC157-F1', 'Variété de la configuration initiale');

INSERT INTO parametre (cle, valeur, description) VALUES
 ('irrigation.profondeurs_suivi_cm', '[20,40]', 'Profondeurs de suivi de l''humidité du sol'),
 ('recolte.nombre_periodes', '2', 'Récolte 1 : printemps ; récolte 2 : été / fin d''été'),
 ('sat.savi.L', '0.5', 'Facteur L de SAVI (valeur usuelle de la littérature, modifiable)'),
 ('sat.seuil_nuages_pct', 'null', 'Seuil de couverture nuageuse : à définir par l''exploitation'),
 ('langues', '["fr"]', 'Langues actives (ar, en ajoutables)');

INSERT INTO regime_irrigation (code, facteur, description) VALUES
 ('X', 1, 'Régime de référence'),
 ('2X', 2, 'Deux fois le régime de référence'),
 ('X/2', 0.5, 'Moitié du régime de référence');

INSERT INTO stade_def (code, ordre, nom) VALUES
 ('DORMANCE',1,'Dormance'),('EMERGENCE',2,'Émergence'),('TURIONS',3,'Développement des turions'),
 ('RECOLTE',4,'Récolte'),('VEGETATIF',5,'Développement végétatif'),('FEUILLAGE',6,'Développement du feuillage'),
 ('SENESCENCE',7,'Sénescence'),('RESERVES',8,'Reconstitution des réserves'),('REPOS',9,'Repos végétatif');

INSERT INTO calibre_def (code, ordre) VALUES ('+28',1),('26-28',2),('24-26',3),('22-24',4),('-22',5);

INSERT INTO type_tache (code, nom) VALUES
 ('recolte','Récolte'),('irrigation','Irrigation'),('desherbage','Désherbage'),('surveillance','Surveillance'),
 ('traitements','Traitements'),('reparations','Réparations'),('nettoyage','Nettoyage');

INSERT INTO organisme_def (code, nom, type) VALUES
 ('thrips','Thrips','ravageur'),('acariens','Acariens','ravageur'),('escargots','Escargots','ravageur'),
 ('pucerons','Pucerons','ravageur'),('rongeurs','Rongeurs','ravageur');

INSERT INTO point_eau (code, libelle) VALUES ('F02','Forage 02'),('F03','Forage 03');

-- Engrais : noms seulement. Teneurs N/P2O5/K2O NON renseignées (variables selon fournisseur/lot) :
-- à saisir depuis les fiches produit ; composition_verifiee reste false.
INSERT INTO engrais (nom, categorie) VALUES
 ('Ammonitrate','azote'),('Sulfate d''ammoniaque','azote'),('MAP','phosphate'),
 ('Sulfate de potassium','potasse'),('Nitrate de potassium','potasse'),
 ('Chélates de fer','oligoélément'),('Acide nitrique','acide'),('Oligoéléments','oligoélément');

INSERT INTO sat_source (code, libelle, fournisseur, resolution_m) VALUES
 ('S2L2A','Sentinel-2 L2A','sentinelhub',10),
 ('S1GRD','Sentinel-1 GRD','sentinelhub',10),
 ('LANDSAT_L2','Landsat 8/9 Collection 2 Level-2','gee',30);

INSERT INTO indice_def (code, nom, formule, bandes, parametres, unite, avertissement) VALUES
 ('NDVI','Indice de végétation normalisé','(NIR - RED)/(NIR + RED)','{"S2L2A":["B8","B4"]}','{}',NULL,
  'Indicateur de vigueur/couvert végétal. Ne mesure ni la chlorophylle ni l''eau du sol.'),
 ('NDRE','Normalized Difference Red Edge','(NIR - RE)/(NIR + RE)','{"S2L2A":["B8","B5"]}','{}',NULL,
  'Indicateur indirect lié à la chlorophylle du feuillage : ce n''est pas une mesure directe de chlorophylle.'),
 ('NDMI','Normalized Difference Moisture Index','(NIR - SWIR1)/(NIR + SWIR1)','{"S2L2A":["B8","B11"]}','{}',NULL,
  'Reflète l''humidité de la végétation, pas l''humidité racinaire ni celle du sol.'),
 ('SAVI','Soil Adjusted Vegetation Index','(1+L)*(NIR - RED)/(NIR + RED + L)','{"S2L2A":["B8","B4"]}','{"L":0.5}',NULL,
  'Indice de végétation corrigé de l''effet sol ; indicateur indirect.'),
 ('EVI','Enhanced Vegetation Index','2.5*(NIR - RED)/(NIR + 6*RED - 7.5*BLUE + 1)','{"S2L2A":["B8","B4","B2"]}','{}',NULL,
  'Indice de végétation amélioré ; indicateur indirect.'),
 ('LST','Température de surface','Bande thermique Landsat L2 (ST_B10) mise à l''échelle','{"LANDSAT_L2":["ST_B10"]}','{}','K',
  'Température de surface (sol + végétation), pas température de l''air ni du feuillage seul. Disponibilité limitée par la résolution (30 m) et les nuages.'),
 ('S1_VV','Rétrodiffusion radar VV','sigma0 VV (dB)','{"S1GRD":["VV"]}','{}','dB',
  'Indicateur radar sensible à la structure et à l''humidité de surface ; interprétation indirecte.'),
 ('S1_VH','Rétrodiffusion radar VH','sigma0 VH (dB)','{"S1GRD":["VH"]}','{}','dB',
  'Indicateur radar sensible à la structure de la végétation ; interprétation indirecte.');

-- Essai S04 – deuxième récolte (dates telles que fournies ; points non précisés laissés à confirmer)
INSERT INTO essai (code, titre, objectif, statut, suivi_jusqu_a)
VALUES ('S04','Essai S04 – Deuxième récolte',
        'Étudier les conséquences de la deuxième récolte (objectif et hypothèse formels à compléter)',
        'en_cours','première récolte 2027');

INSERT INTO essai_modalite (essai_id, code, description, est_temoin, date_debut, date_fin, date_fin_a_confirmer)
SELECT e.id, v.code, v.descr, v.temoin, v.d1::date, v.d2::date, v.conf
FROM essai e, (VALUES
  ('T0','Sans deuxième récolte',true,NULL,NULL,false),
  ('T01','Deuxième récolte du 01/08 au 31/08/2026',false,'2026-08-01','2026-08-31',false),
  ('T02','Deuxième récolte du 15/08 au 15/09/2026',false,'2026-08-15','2026-09-15',false),
  ('T03','Deuxième récolte à partir du 15/08/2026, date d''arrêt à confirmer',false,'2026-08-15',NULL,true),
  ('T04','Démarrage le 15/08/2026 puis arrêt (date d''arrêt non précisée : à confirmer)',false,'2026-08-15',NULL,true)
) AS v(code,descr,temoin,d1,d2,conf)
WHERE e.code='S04';
