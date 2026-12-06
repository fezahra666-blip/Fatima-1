import io
import zipfile

KML = """<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
<Placemark><name>asperges </name><Point><coordinates>-6.95,32.38,0</coordinates></Point></Placemark>
<Placemark><name>K01</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
-6.9500,32.3800,0 -6.9500,32.3810,0 -6.9490,32.3810,0 -6.9490,32.3800,0 -6.9500,32.3800,0
</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
<Placemark><name>BIOC 1</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
-6.9400,32.3700 -6.9400,32.3710 -6.9390,32.3710 -6.9390,32.3700
</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
</Document></kml>"""


def test_auth(client, admin, lecteur):
    assert client.get("/api/parcelles").status_code == 401
    assert client.post("/api/auth/login", json={"email": "admin@example.test", "password": "faux"}).status_code == 401
    assert client.get("/api/auth/me", headers=admin).json()["role"] == "admin"


def test_roles(client, lecteur):
    r = client.post("/api/parcelles", json={"code": "X"}, headers=lecteur)
    assert r.status_code == 403


def test_seed_et_surfaces(client, admin):
    from app.cli import seed_parcelles
    from app.db import tx
    from pathlib import Path
    seed_parcelles(Path(__file__).resolve().parents[2] / "data" / "parcelles_provisoire.csv")
    fc = client.get("/api/parcelles", headers=admin).json()
    assert len(fc["features"]) == 16
    c = client.get("/api/controle-surfaces", headers=admin).json()
    assert c["nb_parcelles"] == 16 and c["avec_geometrie"] == 0
    assert abs(float(c["somme_declaree_ha"]) - (43.66 + 6.6 + 7 * 6.5)) < 1e-6
    seed_parcelles(Path(__file__).resolve().parents[2] / "data" / "parcelles_provisoire.csv")  # idempotent
    assert len(client.get("/api/parcelles", headers=admin).json()["features"]) == 16


def test_import_kml_apercu_et_commit(client, admin):
    r = client.post("/api/import/kml", files={"file": ("p.kml", KML.encode(), "application/xml")}, headers=admin)
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["ignores"]["points"] == 1 and len(p["items"]) == 2
    k01, bioc = p["items"]
    assert k01["action_proposee"] == "associer" and k01["parcelle_code"] == "K01"
    assert bioc["parcelle_code"] == "S04"                    # alias BIOC 1
    # ~ 0.0010° × 0.0010° ≈ 111 m × 94 m ≈ 1.04 ha
    assert 0.9 < k01["surface_ha"] < 1.2
    items = [{"name": i["name"], "action": "associer", "parcelle_id": i["parcelle_id"], "geometry": i["geometry"]}
             for i in p["items"]]
    r = client.post("/api/import/kml/commit", headers=admin,
                    json={"sha256": p["sha256"], "nom_fichier": "p.kml", "items": items})
    assert r.json() == {"associees": 2, "creees": 0, "ignorees": 0}
    fc = client.get("/api/parcelles", headers=admin).json()
    k = next(f for f in fc["features"] if f["properties"]["code"] == "K01")
    assert k["geometry"]["type"] == "MultiPolygon" and float(k["properties"]["surface_calculee_ha"]) > 0.9
    # ré-aperçu : fichier détecté comme déjà importé
    p2 = client.post("/api/import/kml", files={"file": ("p.kml", KML.encode(), "application/xml")}, headers=admin).json()
    assert p2["deja_importe_le"]


def test_modification_limites_garde_historique(client, admin):
    fc = client.get("/api/parcelles", headers=admin).json()
    k = next(f for f in fc["features"] if f["properties"]["code"] == "K01")
    geom = {"type": "Polygon", "coordinates": [[[-6.95, 32.38], [-6.95, 32.382], [-6.949, 32.382], [-6.949, 32.38], [-6.95, 32.38]]]}
    r = client.patch(f"/api/parcelles/{k['id']}", json={"geometry": geom}, headers=admin)
    assert r.status_code == 200
    h = client.get(f"/api/parcelles/{k['id']}/historique", headers=admin).json()
    assert len(h["limites_precedentes"]) == 1 and len(h["modifications"]) >= 1


def test_creation_dessin_et_doublon(client, admin):
    geom = {"type": "Polygon", "coordinates": [[[-6.9, 32.3], [-6.9, 32.301], [-6.899, 32.301], [-6.899, 32.3], [-6.9, 32.3]]]}
    r = client.post("/api/parcelles", json={"code": "Z99", "geometry": geom, "surface_declaree_ha": 1.0}, headers=admin)
    assert r.status_code == 201 and r.json()["properties"]["a_geometrie"]
    assert client.post("/api/parcelles", json={"code": "Z99"}, headers=admin).status_code == 409
    bad = {"type": "Polygon", "coordinates": [[[0, 0], [1, 1]]]}
    assert client.post("/api/parcelles", json={"code": "Z98", "geometry": bad}, headers=admin).status_code == 422
    assert client.post("/api/parcelles", json={"code": "Z97", "geometry": {"type": "Point", "coordinates": [0, 0]}},
                       headers=admin).status_code == 422


def test_kmz_et_xml_dangereux(client, admin):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("doc.kml", KML)
    r = client.post("/api/import/kml", files={"file": ("p.kmz", buf.getvalue(), "application/zip")}, headers=admin)
    assert r.status_code == 200 and len(r.json()["items"]) == 2
    xxe = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]><kml><Placemark><name>&a;</name></Placemark></kml>'
    assert client.post("/api/import/kml", files={"file": ("x.kml", xxe.encode(), "text/xml")}, headers=admin).status_code == 422


def test_exports(client, admin):
    assert "K01" in client.get("/api/export/parcelles.csv", headers=admin).text
    assert "<Polygon>" in client.get("/api/export/parcelles.kml", headers=admin).text
    assert client.get("/api/export/parcelles.geojson", headers=admin).json()["type"] == "FeatureCollection"


def test_frontend_servi(client):
    r = client.get("/")
    assert r.status_code == 200 and "ASPERGES" in r.text
    assert client.get("/static/app.js").status_code == 200


def test_import_fichier_reel_16_parcelles(client, admin):
    from pathlib import Path
    data = (Path(__file__).resolve().parents[2] / "data" / "parcelles_asperges.kml").read_bytes()
    p = client.post("/api/import/kml", files={"file": ("asperges.kml", data, "application/xml")}, headers=admin).json()
    assert len(p["items"]) == 16 and all(i["action_proposee"] == "associer" for i in p["items"]), [(i["name"], i["action_proposee"]) for i in p["items"] if i["action_proposee"] != "associer"]
    assert all(i["valide_origine"] for i in p["items"])
    assert abs(sum(i["surface_ha"] for i in p["items"]) - 98.197) < 0.01
    items = [{"name": i["name"], "action": "associer", "parcelle_id": i["parcelle_id"], "geometry": i["geometry"]} for i in p["items"]]
    assert client.post("/api/import/kml/commit", headers=admin,
                       json={"sha256": p["sha256"], "nom_fichier": "asperges.kml", "items": items}).json()["associees"] == 16
    fc = client.get("/api/parcelles", headers=admin).json()["features"]
    noms = {i["name"] for i in p["items"]}
    reels = [f["properties"] for f in fc if f["properties"]["code"] in noms]
    assert len(reels) == 16 and all(r["a_geometrie"] for r in reels)
    assert abs(sum(float(r["surface_calculee_ha"]) for r in reels) - 98.197) < 0.01


# ───────── Import Excel Brix / yeux / turions ─────────
def _xlsx(rows, extra_sheets=True):
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Base"
    ws.append(["BASE"]); ws.append([None]); ws.append(["SAISIE"])
    ws.append(["Date", "Bloc", "Brix (°Bx)", "Brix blanche (°Bx)", "Yeux (total bloc)", "Turions (total bloc)",
               "Nb couronnes", "Commentaire", "Réseau", "Type de ligne"])
    for r in rows:
        ws.append(r)
    p = wb.create_sheet("Paramètres")
    p.append([None, "Paramètre", "Minimum", "Maximum"])
    p.append([None, "Brix", 5, 35]); p.append([None, "Yeux (total bloc)", 0, 250]); p.append([None, "Turions (total bloc)", 0, 150])
    buf = io.BytesIO(); wb.save(buf)
    return buf.getvalue()


def _post_xlsx(client, admin, data, commit=False, brix_type="a_preciser"):
    return client.post("/api/import/brix-xlsx", headers=admin, data={"commit": str(commit).lower(), "brix_type": brix_type},
                       files={"file": ("b.xlsx", data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})


def test_import_excel_apercu_commit_doublon_conflit(client, admin):
    from datetime import datetime
    d = datetime(2031, 4, 6)
    rows = [
        [d, "K1", 12.5, 9.1, 40, 20, 5, None, "Asperges 2", "Mono ligne"],
        [d, "S4", 163, None, 300, 10, 8, "Total bloc saisi sur 1 ligne (nb de couronnes supposé = 8)", "Asperges 1", "Double ligne"],
        [d, "ZZ9", 10, None, None, None, None, None, None, None],          # bloc inconnu
        ["pas une date", "K2", 10, None, None, None, None, None, None, None],
    ]
    data = _xlsx(rows)
    r = _post_xlsx(client, admin, data).json()
    assert r["lignes_lues"] == 4 and r["importe"] is False
    assert r["blocs_inconnus"] == {"ZZ9": 1} and len(r["lignes_invalides"]) == 2
    assert r["operations"]["brix"]["inserer"] == 2 and r["operations"]["brix_blanc"]["inserer"] == 1
    assert r["hors_plage"]["brix"] == 1 and r["hors_plage"]["yeux"] == 1     # 163 °Bx, 300 yeux
    assert r["couronnes_supposees"] == 1
    from app.db import tx
    with tx() as c:
        assert c.execute("SELECT count(*) n FROM releve_brix WHERE date_releve='2031-04-06'").fetchone()["n"] == 0  # aperçu : rien écrit
    r = _post_xlsx(client, admin, data, commit=True, brix_type="racinaire").json()
    assert r["importe"] and r["lignes_inserees"] == 5
    with tx() as c:
        s4 = c.execute("SELECT t.nb_couronnes, t.hors_plage, p.type_ligne FROM releve_turions_yeux t JOIN parcelle p ON p.id=t.parcelle_id "
                       "WHERE p.code='S04' AND t.date_releve='2031-04-06'").fetchone()
        assert s4["nb_couronnes"] is None and s4["hors_plage"] and s4["type_ligne"] == "double"   # couronnes supposées non importées
        assert c.execute("SELECT valeur FROM releve_brix b JOIN parcelle p ON p.id=b.parcelle_id WHERE p.code='K01' "
                         "AND b.date_releve='2031-04-06' AND b.type='racinaire'").fetchone()["valeur"] == 12.5
        assert c.execute("SELECT count(*) n FROM import_ligne_brute WHERE feuille='Base'").fetchone()["n"] >= 4
    assert _post_xlsx(client, admin, data, commit=True).status_code == 409       # même fichier : refusé
    # nouveau fichier : K1 identique (doublon) + S4 avec un Brix différent (conflit, rien n'est écrasé)
    rows2 = [[d, "K1", 12.5, 9.1, 40, 20, 5, None, None, None], [d, "S4", 15, None, None, None, None, None, None, None]]
    r = _post_xlsx(client, admin, _xlsx(rows2), commit=True, brix_type="racinaire").json()
    assert r["operations"]["brix"] == {"inserer": 0, "doublon": 1, "conflit": 1}
    with tx() as c:
        v = c.execute("SELECT valeur FROM releve_brix b JOIN parcelle p ON p.id=b.parcelle_id WHERE p.code='S04' "
                      "AND b.date_releve='2031-04-06'").fetchall()
        assert [float(x["valeur"]) for x in v] == [163.0]                           # valeur d'origine conservée
        assert c.execute("SELECT count(*) n FROM import_conflit WHERE cible_table='releve_brix'").fetchone()["n"] == 1


def test_import_excel_refus(client, admin, lecteur):
    assert _post_xlsx(client, admin, b"pas un excel").status_code == 422
    assert _post_xlsx(client, lecteur, _xlsx([])).status_code == 403
    assert client.post("/api/import/brix-xlsx", headers=admin, data={"brix_type": "nimporte"},
                       files={"file": ("b.xlsx", _xlsx([]), "application/octet-stream")}).status_code == 422


def test_import_excel_fichier_reel(client, admin):
    from pathlib import Path
    f = Path(__file__).resolve().parents[2] / "data" / "ZF_AC_Brix_Yeux_Turions_2021_2026_V2.xlsx"
    if not f.exists():
        import pytest
        pytest.skip("fichier réel absent")
    r = _post_xlsx(client, admin, f.read_bytes()).json()
    assert r["lignes_lues"] == 2337 and not r["blocs_inconnus"] and not r["lignes_invalides"]
    assert len(r["blocs"]) == 16 and r["dates"] == {"min": "2021-04-06", "max": "2026-10-27", "nombre": 210}
    assert r["operations"]["brix"]["inserer"] == 2269 and r["operations"]["brix_blanc"]["inserer"] == 432
    assert r["operations"]["turions_yeux"]["inserer"] == 2336 or r["operations"]["turions_yeux"]["inserer"] > 2200
    assert r["couronnes_supposees"] == 233 and r["hors_plage"]["brix"] == 34
    assert [(x["date"], x["blocs"]) for x in r["inversions_probables"]] == [("2021-09-01", ["L04", "N04"]), ("2021-09-01", ["M04", "O04"]), ("2021-11-15", ["M04", "N04"]), ("2022-01-01", ["M04", "N04"]), ("2023-07-15", ["S04", "M03"])]
    rc = _post_xlsx(client, admin, f.read_bytes(), commit=True, brix_type="a_preciser").json()
    assert rc["importe"]
    from app.db import tx
    with tx() as c:
        assert c.execute("SELECT count(*) n FROM releve_brix WHERE type='a_preciser'").fetchone()["n"] >= 2269
        assert c.execute("SELECT count(*) n FROM releve_brix WHERE hors_plage").fetchone()["n"] >= 34


# ───────── Import Excel : récolte ─────────
def _xlsx_recolte(rows):
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Base"
    ws.append(["Campagne", "Sem", "Date", "Variété", "Parcours", "Parcelle", "Surface saisie (ha)", "Récolte CAT 1 (kg)",
               "Récolte CAT2 / Déchets champs (kg)", "Récolte"])
    for r in rows:
        ws.append(r)
    buf = io.BytesIO(); wb.save(buf)
    return buf.getvalue()


def _post_rec(client, admin, data, commit=False):
    return client.post("/api/import/recolte-xlsx", headers=admin, data={"commit": str(commit).lower()},
                       files={"file": ("r.xlsx", data, "application/octet-stream")})


def test_import_recolte_synthetique(client, admin):
    from datetime import datetime
    d1, d2 = datetime(2040, 3, 10), datetime(2040, 8, 5)
    rows = [
        ["2039/2040", 10, d1, "UC157-F1", "ASP 2", "K01", 6.3, 100.0, 20.0, "1ère récolte"],
        ["2039/2040", 10, d1, "UC157-F1", "ASP 1", "S04", 6.5, 200.0, None, "1ère récolte"],
        ["2039/2040", 10, d1, "UC157-F1", "ASP 2", "K02", 3.7, None, None, "1ère récolte"],      # jour sans récolte
        ["2039/2040", 10, d1, "UC157-F1", "ASP 2", "L01", 5.1, -50.0, 300.0, "1ère récolte"],     # négatif : rejeté
        ["2039/2040", 10, d1, "UC157-F1", "ASP 2", "ZZ9", 5.1, 10.0, 0.0, "1ère récolte"],        # parcelle inconnue
        ["2039/2040", 32, d2, "UC157-F1", "ASP 2", "K01", 6.3, 50.0, 5.0, "2ème récolte"],
        ["2039/2040", 11, datetime(2040, 3, 11), "UC157-F1", "ASP 1", "Q04", 6.5, 9019.0, 27.16, "1ère récolte"],  # correction listée (date différente : non appliquée)
    ]
    data = _xlsx_recolte(rows)
    r = _post_rec(client, admin, data).json()
    assert r["lignes_lues"] == 7 and r["lignes_sans_recolte"] == 1 and len(r["lignes_invalides"]) == 2
    assert r["operations"]["inserer"] == 4 and r["campagnes_a_creer"] == ["2039/2040"]
    assert r["par_campagne"]["2039/2040"]["cat1_kg"] == 9369.0
    r = _post_rec(client, admin, data, commit=True).json()
    assert r["importe"] and r["lignes_inserees"] == 4
    s = client.get("/api/recoltes/synthese?campagne=2039/2040", headers=admin).json()
    c1 = next(x for x in s["campagnes"] if x["campagne"] == "2039/2040" and x["numero"] == 1)
    assert abs(float(c1["production_t"]) - 9.319) < 1e-6 and c1["nb_jours"] == 2
    assert any(h["numero"] == 2 for h in s["hebdo"])
    assert _post_rec(client, admin, data, commit=True).status_code == 409
    # même jour, poids différent → conflit, ancien conservé
    rows2 = [["2039/2040", 10, d1, "UC157-F1", "ASP 2", "K01", 6.3, 111.0, 20.0, "1ère récolte"]]
    r2 = _post_rec(client, admin, _xlsx_recolte(rows2), commit=True).json()
    assert r2["operations"] == {"inserer": 0, "doublon": 0, "conflit": 1}
    from app.db import tx
    with tx() as c:
        assert float(c.execute("SELECT poids_kg FROM recolte_jour j JOIN recolte r ON r.id=j.recolte_id JOIN parcelle p ON p.id=r.parcelle_id "
                               "JOIN campagne ca ON ca.id=r.campagne_id WHERE p.code='K01' AND ca.code='2039/2040' AND r.numero=1").fetchone()["poids_kg"]) == 100.0


def test_import_recolte_fichier_reel(client, admin):
    from pathlib import Path
    f = Path(__file__).resolve().parents[2] / "data" / "ZF_AC_SUIVI_RECOLTE_ASPERGE_2026_PRO.xlsx"
    if not f.exists():
        import pytest
        pytest.skip("fichier réel absent")
    r = _post_rec(client, admin, f.read_bytes()).json()
    assert r["lignes_lues"] == 5114 and r["lignes_sans_recolte"] == 314 and not r["blocs_inconnus"]
    assert len(r["lignes_invalides"]) == 3 and all("négatif" in x["raison"] for x in r["lignes_invalides"])
    assert r["operations"] == {"inserer": 4797, "doublon": 0, "conflit": 0}
    assert len(r["corrections_appliquees"]) == 2 and not r["corrections_non_appliquees"]
    assert r["campagnes_a_creer"] == ["2022/2023", "2023/2024", "2024/2025", "2025/2026"]
    assert abs(r["par_campagne"]["2025/2026"]["cat1_kg"] - 868745.3) < 0.5
    assert abs(r["par_campagne"]["2022/2023"]["cat1_kg"] - 744480.14) < 0.5
    assert r["numero_different_regle_juillet"] == 0
    rc = _post_rec(client, admin, f.read_bytes(), commit=True).json()
    assert rc["importe"] and rc["lignes_inserees"] == 4797
    s = client.get("/api/recoltes/synthese", headers=admin).json()
    c = {(x["campagne"], x["numero"]): x for x in s["campagnes"]}
    assert abs(float(c[("2025/2026", 2)]["production_t"]) - 271.0748) < 0.01
    assert any(x["parcelle"] == "S04" for x in s["matrice"])
