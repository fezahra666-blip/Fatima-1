"""Construit UN SEUL fichier HTML autonome : l'application Asperges 360 « locale » (sans serveur ni base).

- Parcelles + limites : data/parcelles_asperges.kml ; surfaces déclarées : data/parcelles_provisoire.csv
- Historique intégré (lecture seule) : Brix / yeux / turions (classeur V2) et récoltes (classeur de suivi 2026),
  lus avec les mêmes règles que l'import serveur (corrections explicites de data/corrections_recolte.json).
- Les saisies faites ensuite sont gardées dans le téléphone (localStorage) ; l'export Excel / JSON sert de sauvegarde.

Usage : python tools/build_app_locale.py   →   dist/asperges360.html
"""
import csv
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
from app import import_brix, import_recolte  # noqa: E402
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
    if r:
        parcelles.append({"code": r["code_plan"], "alias": r["alias_plan"] or None, "secteur": r["secteur"],
                          "declaree": float(r["surface_declaree_ha"]), "geometry": pm["geometry"]})
parcelles.sort(key=lambda p: (p["secteur"], p["code"]))
assert len(parcelles) == 16, len(parcelles)
plist = [{"id": p["code"], "code": p["code"], "nom": p["alias"], "surface_ref": p["declaree"]} for p in parcelles]

hist = {"brix": [], "ty": [], "rec": []}
# Brix / yeux / turions
rows, ranges, _ = import_brix.read_workbook((ROOT / "data/ZF_AC_Brix_Yeux_Turions_2021_2026_V2.xlsx").read_bytes())
ops, rep, _ = import_brix.plan(rows, ranges, plist, {}, {}, "racinaire")
for o in ops:
    if o["statut"] != "inserer":
        continue
    d = o["date"].isoformat()
    if o["kind"] == "brix":
        hist["brix"].append([o["code"], d, "racinaire", o["vals"]])
    elif o["kind"] == "brix_blanc":
        hist["brix"].append([o["code"], d, "blanc", o["vals"]])
    else:
        y, t, c = o["vals"]
        hist["ty"].append([o["code"], d, y, t, c])
# Récoltes
rrows, _ = import_recolte.read_workbook((ROOT / "data/ZF_AC_SUIVI_RECOLTE_ASPERGE_2026_PRO.xlsx").read_bytes())
rops, rrep, _ = import_recolte.plan(rrows, plist, {}, set(), import_recolte.load_corrections())
for o in rops:
    if o["statut"] == "inserer":
        hist["rec"].append([o["code"], o["date"].isoformat(), o["campagne"], o["numero"], o["cat1"], o["cat2"] or 0])
for k in hist:
    hist[k].sort(key=lambda r: (r[1], r[0]))
hist["corrections"] = [f'{c["parcelle"]} {c["date"]} : {c["champ"].upper()} {c["original"]} → {c["corrige"]} kg' for c in rrep["corrections_appliquees"]]
hist["inversions"] = [f'{x["date"]} {"/".join(x["blocs"])}' for x in rep["inversions_probables"]]

vend = ROOT / "frontend/vendor"
page = (ROOT / "tools/app_template.html").read_text(encoding="utf-8")


def inline(js):
    return js.replace("</script", "<\\/script")


css = re.sub(r"url\([^)]*\)", "none", (vend / "leaflet.css").read_text(encoding="utf-8"))
appjs = "\n".join(f.read_text(encoding="utf-8") for f in sorted((ROOT / "tools/app").glob("*.js")))
page = page.replace("/*APP_CSS*/", (ROOT / "tools/app/style.css").read_text(encoding="utf-8"))
page = page.replace("/*LEAFLET_CSS*/", css)
page = page.replace("/*LEAFLET_JS*/", inline((vend / "leaflet.js").read_text(encoding="utf-8")))
page = page.replace("/*XLSX_JS*/", inline((ROOT / "tools/vendor/xlsx.mini.min.js").read_text(encoding="utf-8")))
page = page.replace("/*PARCELLES*/null", json.dumps(parcelles, ensure_ascii=False))
page = page.replace("/*APP_JS*/", inline(appjs))
page = page.replace("/*HIST*/null", json.dumps(hist, ensure_ascii=False, separators=(",", ":")))
out = ROOT / "dist"
out.mkdir(exist_ok=True)
(out / "asperges360.html").write_text(page, encoding="utf-8")
print(f"OK : dist/asperges360.html ({len(page) // 1024} Ko) — brix {len(hist['brix'])}, yeux/turions {len(hist['ty'])}, récoltes {len(hist['rec'])}")
