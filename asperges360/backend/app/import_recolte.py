"""Import du classeur de suivi de récolte (feuille « Base » : une ligne = un jour × une parcelle).

CAT1 (kg) → poids_kg (net commercial) ; CAT2 / déchets champs (kg) → poids_declasse_kg.
Aucune mesure n'est écrasée ; seules les corrections explicitement listées (data/corrections_recolte.json)
sont appliquées, et uniquement si la valeur d'origine correspond exactement ; l'original est conservé.
"""
import io
import json
import re
from collections import defaultdict
from pathlib import Path

import openpyxl

from .import_brix import MAX_BYTES, MAX_ROWS, ImportError_, _ascii, _close, _date, _emp, _h, _num, canon

CAMP_RE = re.compile(r"^\d{4}/\d{4}$")
DEFAULT_CORRECTIONS = Path(__file__).resolve().parents[2] / "data" / "corrections_recolte.json"

COLS = {
    "campagne": lambda h: h == "campagne",
    "date": lambda h: h == "date",
    "parcours": lambda h: h == "parcours",
    "parcelle": lambda h: h == "parcelle",
    "surface": lambda h: h.startswith("surface saisie"),
    "cat1": lambda h: h.startswith("recolte cat 1") or h.startswith("recolte cat1"),
    "cat2": lambda h: h.startswith("recolte cat2") or h.startswith("recolte cat 2"),
    "recolte": lambda h: h == "recolte",
}


def load_corrections(path=None):
    p = Path(path or DEFAULT_CORRECTIONS)
    if not p.exists():
        return []
    return json.loads(p.read_text(encoding="utf-8"))


def read_workbook(data: bytes):
    if len(data) > MAX_BYTES:
        raise ImportError_("Fichier trop volumineux (> 20 Mo)")
    try:
        wb = openpyxl.load_workbook(io.BytesIO(data), data_only=True, read_only=True)
    except Exception as e:  # noqa: BLE001
        raise ImportError_(f"Classeur Excel illisible : {e}")
    names = {_h(n): n for n in wb.sheetnames}
    if "base" not in names:
        raise ImportError_("Feuille « Base » introuvable (feuilles : " + ", ".join(wb.sheetnames) + ")")
    it = wb[names["base"]].iter_rows(values_only=True)
    colmap, header_row = {}, None
    for n, row in enumerate(it, 1):
        hs = [_h(c) for c in row]
        if "campagne" in hs and "parcelle" in hs and "date" in hs:
            for key, test in COLS.items():
                for i, h in enumerate(hs):
                    if h and test(h):
                        colmap.setdefault(key, i)
            header_row = n
            break
        if n > 30:
            break
    if header_row is None:
        raise ImportError_("En-têtes « Campagne », « Date » et « Parcelle » introuvables dans la feuille Base")
    if "cat1" not in colmap:
        raise ImportError_("Colonne « Récolte CAT 1 (kg) » introuvable")
    rows, n = [], header_row
    for row in it:
        n += 1
        if n - header_row > MAX_ROWS:
            raise ImportError_("Trop de lignes")

        def get(k):
            v = row[colmap[k]] if k in colmap and colmap[k] < len(row) else None
            return None if isinstance(v, str) and v.strip() == "" else v
        if get("date") is None and get("parcelle") is None:
            continue
        rows.append({"ligne": n, **{k: get(k) for k in COLS}})
    wb.close()
    return rows, {"colonnes": colmap, "ligne_entete": header_row}


def _numero(label, d):
    t = _ascii(label).lower().strip()
    rule = 2 if d.month >= 7 else 1
    if t.startswith("1"):
        return 1, rule != 1
    if t.startswith("2"):
        return 2, rule != 2
    return rule, False


def plan(rows, parcels, existing, campagnes_existantes, corrections):
    """parcels : dicts (id, code, nom, surface_ref) ; existing : {(pid, camp, numero, date): [(cat1, cat2)]}."""
    by = {}
    for p in parcels:
        by.setdefault(canon(p["code"]), p)
        if p.get("nom"):
            by.setdefault(canon(p["nom"]), p)
    corr = {(canon(c["parcelle"]), c["date"], c["champ"]): c for c in corrections}
    existing = {k: list(v) for k, v in existing.items()}
    ops, statuts = [], {}
    rep = {"lignes_lues": len(rows), "lignes_sans_recolte": 0, "blocs_inconnus": {}, "lignes_invalides": [],
           "corrections_appliquees": [], "corrections_non_appliquees": [], "ecarts_surface": {},
           "numero_different_regle_juillet": 0, "par_campagne": {}, "operations": {"inserer": 0, "doublon": 0, "conflit": 0},
           "exemples_conflits": []}
    camps, dates, recoltes = set(), set(), set()
    applied = set()

    def bad(r, why):
        statuts[r["ligne"]] = "erreur"
        if len(rep["lignes_invalides"]) < 25:
            rep["lignes_invalides"].append({"ligne": r["ligne"], "parcelle": r["parcelle"], "date": str(r["date"])[:10], "raison": why})

    for r in rows:
        d, camp = _date(r["date"]), (str(r["campagne"]).strip() if r["campagne"] is not None else "")
        if d is None:
            bad(r, f"date illisible ({r['date']!r})"); continue
        if not CAMP_RE.match(camp):
            bad(r, f"campagne invalide ({camp!r})"); continue
        p = by.get(canon(r["parcelle"]))
        if not p:
            rep["blocs_inconnus"][str(r["parcelle"])] = rep["blocs_inconnus"].get(str(r["parcelle"]), 0) + 1
            bad(r, f"parcelle inconnue ({r['parcelle']})"); continue
        v1, e1 = _num(r["cat1"]); v2, e2 = _num(r["cat2"]); sv, _ = _num(r["surface"])
        if e1 or e2:
            bad(r, "valeur non numérique"); continue
        if v1 is None and v2 is None:
            rep["lignes_sans_recolte"] += 1
            statuts[r["ligne"]] = "ignore"; continue
        note = None
        for champ, val in (("cat1", v1), ("cat2", v2)):
            c = corr.get((canon(p["code"]), d.isoformat(), champ))
            if c and val is not None and _close(val, c["original"]):
                note = f"Valeur corrigée à l'import : {champ.upper()} {c['original']:g} → {c['corrige']:g} kg ({c['raison']})"
                if champ == "cat1":
                    v1 = float(c["corrige"])
                else:
                    v2 = float(c["corrige"])
                applied.add((canon(p["code"]), d.isoformat(), champ))
                rep["corrections_appliquees"].append({"parcelle": p["code"], "date": d.isoformat(), "champ": champ,
                                                      "original": c["original"], "corrige": c["corrige"], "raison": c["raison"]})
        if v1 is None:
            bad(r, "CAT1 manquant alors que CAT2 est renseigné"); continue
        if v1 < 0 or (v2 is not None and v2 < 0):
            bad(r, f"poids négatif (CAT1={v1:g}, CAT2={v2}) : non importé, valeur à corriger à la source"); continue
        num, differ = _numero(r["recolte"], d)
        rep["numero_different_regle_juillet"] += differ
        sr = p.get("surface_ref")
        if sv is not None and sr is not None and abs(sv - float(sr)) > 0.05:
            rep["ecarts_surface"][p["code"]] = rep["ecarts_surface"].get(p["code"], 0) + 1
        camps.add(camp); dates.add(d); recoltes.add((p["id"], camp, num))
        pc = rep["par_campagne"].setdefault(camp, {"lignes": 0, "cat1_kg": 0.0, "cat2_kg": 0.0, "premiere": d.isoformat(), "derniere": d.isoformat()})
        key = (p["id"], camp, num, d)
        lst = existing.setdefault(key, [])
        vals = (v1, v2)
        if not lst:
            st = "inserer"
        elif any(_close(a, v1) and _close(b, v2) for a, b in lst):
            st = "doublon"
        else:
            st = "conflit"
        rep["operations"][st] += 1
        op = {"parcelle_id": p["id"], "code": p["code"], "campagne": camp, "numero": num, "date": d, "ligne": r["ligne"],
              "statut": st, "cat1": v1, "cat2": v2, "surface_saisie": sv, "commentaire": note,
              "empreinte": _emp("recolte", p["code"], d, f"{camp}|{num}|{vals}")}
        if st == "inserer":
            lst.append(vals)
            pc["lignes"] += 1; pc["cat1_kg"] += v1; pc["cat2_kg"] += v2 or 0.0
            pc["premiere"] = min(pc["premiere"], d.isoformat()); pc["derniere"] = max(pc["derniere"], d.isoformat())
        elif st == "conflit":
            op["existant"] = list(lst)
            if len(rep["exemples_conflits"]) < 10:
                rep["exemples_conflits"].append({"parcelle": p["code"], "date": d.isoformat(), "existant": list(lst), "importe": list(vals)})
        statuts[r["ligne"]] = {"inserer": "insere", "doublon": "doublon", "conflit": "conflit"}[st]
        ops.append(op)
    for k, c in corr.items():
        if k not in applied:
            rep["corrections_non_appliquees"].append({"parcelle": c["parcelle"], "date": c["date"], "champ": c["champ"],
                                                     "raison": "valeur d'origine différente ou ligne absente du fichier"})
    for c in rep["par_campagne"].values():
        c["cat1_kg"], c["cat2_kg"] = round(c["cat1_kg"], 2), round(c["cat2_kg"], 2)
    rep["campagnes_a_creer"] = sorted(camps - set(campagnes_existantes))
    rep["recoltes_distinctes"] = len(recoltes)
    rep["dates"] = {"min": min(dates).isoformat() if dates else None, "max": max(dates).isoformat() if dates else None,
                    "nombre": len(dates)}
    return ops, rep, statuts
