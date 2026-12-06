-- Données FICTIVES de test uniquement (base jetable a360_test) : vérifient les calculs des vues.
SET search_path = a360, public;
INSERT INTO campagne(code,date_debut,date_fin) VALUES ('T2026','2026-01-01','2026-12-31'),('T2027','2027-01-01','2027-12-31');
INSERT INTO parcelle(exploitation_id,code,surface_declaree_ha) SELECT id,'TEST-A',10 FROM exploitation;
INSERT INTO parcelle(exploitation_id,code,surface_declaree_ha) SELECT id,'TEST-B',5 FROM exploitation;
UPDATE engrais SET pct_n=10, pct_p2o5=20, pct_k2o=30 WHERE nom='MAP';   -- valeurs de test seulement
INSERT INTO apport_fertilisant(parcelle_id,campagne_id,date_apport,engrais_id,quantite_kg)
 SELECT p.id,c.id,'2026-05-01',e.id,1000 FROM parcelle p,campagne c,engrais e WHERE p.code='TEST-A' AND c.code='T2026' AND e.nom='MAP';
DO $$ DECLARE v record; BEGIN
 SELECT * INTO v FROM v_apport_uf;
 ASSERT v.uf_n_kg=100 AND v.uf_p2o5_kg=200 AND v.uf_k2o_kg=300, 'UF kg';
 ASSERT v.uf_n_kg_ha=10 AND v.uf_p2o5_kg_ha=20 AND v.uf_k2o_kg_ha=30, 'UF kg/ha';
END $$;
-- récoltes : TEST-A a eu 2 récoltes en 2026, TEST-B une seule
INSERT INTO recolte(parcelle_id,campagne_id,numero)
 SELECT p.id,c.id,n FROM parcelle p,campagne c,(VALUES (1),(2)) x(n)
 WHERE p.code='TEST-A' AND c.code='T2026' UNION ALL
 SELECT p.id,c.id,1 FROM parcelle p,campagne c WHERE p.code='TEST-B' AND c.code='T2026' UNION ALL
 SELECT p.id,c.id,1 FROM parcelle p,campagne c WHERE c.code='T2027';
INSERT INTO recolte_jour(recolte_id,date_recolte,poids_kg,poids_declasse_kg)
 SELECT r.id,'2026-04-10',CASE p.code WHEN 'TEST-A' THEN 50000 ELSE 20000 END,5000 FROM recolte r JOIN parcelle p ON p.id=r.parcelle_id JOIN campagne c ON c.id=r.campagne_id WHERE c.code='T2026' AND r.numero=1 AND p.code IN ('TEST-A','TEST-B');
INSERT INTO recolte_jour(recolte_id,date_recolte,poids_kg)
 SELECT r.id,'2026-08-20',3000 FROM recolte r JOIN campagne c ON c.id=r.campagne_id WHERE c.code='T2026' AND r.numero=2;
INSERT INTO recolte_jour(recolte_id,date_recolte,poids_kg)
 SELECT r.id,'2027-04-10',CASE p.code WHEN 'TEST-A' THEN 40000 ELSE 25000 END FROM recolte r JOIN parcelle p ON p.id=r.parcelle_id JOIN campagne c ON c.id=r.campagne_id WHERE c.code='T2027';
DO $$ DECLARE v record; BEGIN
 SELECT * INTO v FROM v_rendement_recolte r JOIN parcelle p ON p.id=r.parcelle_id JOIN campagne c ON c.id=r.campagne_id WHERE p.code='TEST-A' AND c.code='T2026' AND r.numero=1;
 ASSERT v.rendement_t_ha=5 AND v.taux_declassement_pct=10, 'rendement/déclassement';
 SELECT * INTO v FROM v_impact_deuxieme_recolte i JOIN parcelle p ON p.id=i.parcelle_id JOIN campagne c ON c.id=i.campagne_id WHERE p.code='TEST-A' AND c.code='T2026';
 ASSERT v.a_eu_deuxieme_recolte AND v.rendement_r1_suivante_t_ha=4, 'impact 2e récolte A';
 SELECT * INTO v FROM v_impact_deuxieme_recolte i JOIN parcelle p ON p.id=i.parcelle_id JOIN campagne c ON c.id=i.campagne_id WHERE p.code='TEST-B' AND c.code='T2026';
 ASSERT NOT v.a_eu_deuxieme_recolte AND v.rendement_r1_suivante_t_ha=5, 'impact 2e récolte B';
END $$;
-- stock
INSERT INTO stock_engrais_mouvement(engrais_id,date_mouvement,type,quantite_kg) SELECT id,'2026-01-01','entree',5000 FROM engrais WHERE nom='MAP';
INSERT INTO stock_engrais_mouvement(engrais_id,date_mouvement,type,quantite_kg) SELECT id,'2026-05-01','sortie',1000 FROM engrais WHERE nom='MAP';
DO $$ BEGIN ASSERT (SELECT stock_kg FROM v_stock_engrais WHERE nom='MAP')=4000, 'stock'; END $$;
-- contraintes : yeux bons + faibles <= yeux ; conclusion IA non validée refusée
DO $$ BEGIN
 BEGIN INSERT INTO releve_turions_yeux(parcelle_id,date_releve,nb_yeux,yeux_bons,yeux_faibles) SELECT id,'2026-03-01',5,4,4 FROM parcelle LIMIT 1;
   RAISE EXCEPTION 'contrainte yeux non appliquée'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO ia_rapport(id,type,titre) VALUES ('00000000-0000-0000-0000-000000000001','t','t');
   INSERT INTO ia_affirmation(rapport_id,niveau,texte) VALUES ('00000000-0000-0000-0000-000000000001','conclusion_validee','x');
   RAISE EXCEPTION 'conclusion non validée acceptée'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
-- anti-doublon par empreinte
INSERT INTO releve_brix(parcelle_id,date_releve,type,valeur,empreinte) SELECT id,'2026-03-01','racinaire',12,'abc' FROM parcelle LIMIT 1;
DO $$ BEGIN BEGIN INSERT INTO releve_brix(parcelle_id,date_releve,type,valeur,empreinte) SELECT id,'2026-03-01','racinaire',12,'abc' FROM parcelle LIMIT 1;
 RAISE EXCEPTION 'doublon accepté'; EXCEPTION WHEN unique_violation THEN NULL; END; END $$;
-- audit + modifie_le
UPDATE parcelle SET nom='x' WHERE code='TEST-A';
DO $$ BEGIN ASSERT (SELECT count(*) FROM audit_log WHERE table_nom='parcelle' AND action='UPDATE')=1, 'audit'; END $$;
-- S04 : 5 modalités dont 2 à confirmer
DO $$ BEGIN ASSERT (SELECT count(*) FROM essai_modalite)=5 AND (SELECT count(*) FROM essai_modalite WHERE date_fin_a_confirmer)=2, 'S04'; END $$;
SELECT 'TOUS LES TESTS OK' AS resultat;
