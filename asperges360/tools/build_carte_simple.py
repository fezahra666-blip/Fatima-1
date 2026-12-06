"""Construit UN SEUL fichier HTML autonome (carte des parcelles + surfaces), sans serveur ni base de données.

Sources : data/parcelles_asperges.kml (limites), data/parcelles_provisoire.csv (surfaces déclarées).
Sortie  : dist/asperges360_carte.html  (à ouvrir sur le téléphone ou l'ordinateur ; seules les images satellite
          demandent Internet).
Usage   : python tools/build_carte_simple.py
"""
import csv
import json
import re
import sys
import unicodedata
from pathlib import Path

from defusedxml import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
from app.kml import parse  # noqa: E402


def canon(c):
    s = unicodedata.normalize("NFKD", str(c)).encode("ascii", "ignore").decode().upper().strip()
    m = re.fullmatch(r"([A-Z]+)\s*0*(\d+)", s)
    return f"{m.group(1)}{int(m.group(2))}" if m else s


surfaces = {}
with open(ROOT / "data/parcelles_provisoire.csv", encoding="utf-8") as f:
    for r in csv.DictReader(f):
        surfaces[canon(r["code_plan"])] = r

placemarks, _ = parse((ROOT / "data/parcelles_asperges.kml").read_bytes(), "x.kml")
parcelles = []
for pm in placemarks:
    r = surfaces.get(canon(pm["name"]))
    if not r:
        continue
    parcelles.append({
        "code": r["code_plan"], "alias": r["alias_plan"] or None, "secteur": r["secteur"],
        "declaree": float(r["surface_declaree_ha"]), "statut": r["statut_surface"], "geometry": pm["geometry"],
    })
parcelles.sort(key=lambda p: (p["secteur"], p["code"]))
assert len(parcelles) == 16, f"16 parcelles attendues, {len(parcelles)} trouvées"

vend = ROOT / "frontend/vendor"
css = re.sub(r"url\([^)]*\)", "none", (vend / "leaflet.css").read_text(encoding="utf-8"))
js = (vend / "leaflet.js").read_text(encoding="utf-8")
page = (ROOT / "tools/carte_template.html").read_text(encoding="utf-8")
page = page.replace("/*LEAFLET_CSS*/", css).replace("/*LEAFLET_JS*/", js.replace("</script", "<\\/script"))
page = page.replace("/*DATA*/null", json.dumps(parcelles, ensure_ascii=False))
out = ROOT / "dist"
out.mkdir(exist_ok=True)
(out / "asperges360_carte.html").write_text(page, encoding="utf-8")
print(f"OK : dist/asperges360_carte.html ({len(page) // 1024} Ko, {len(parcelles)} parcelles)")
