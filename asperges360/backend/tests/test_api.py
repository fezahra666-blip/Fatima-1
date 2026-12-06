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
