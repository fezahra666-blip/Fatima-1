"""Import du classeur de suivi Brix / yeux / turions (feuille « Base » : une ligne = une date × un bloc).

Principes : aucune valeur n'est modifiée ni inventée ; une mesure déjà en base n'est jamais écrasée
(identique → doublon ignoré ; différente → conflit consigné) ; toute ligne source est conservée.
"""
import hashlib
import io
import re
import unicodedata
from collections import defaultdict
from datetime import date, datetime

import openpyxl

MAX_BYTES = 20 * 1024 * 1024
MAX_ROWS = 200_000
BRIX_TYPES = ("racinaire", "turion", "a_preciser")
TYPE_LIGNE = {"mono ligne": "mono", "double ligne": "double"}


class ImportError_(ValueError):
    pass


def _ascii(s) -> str:
    return unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode()


def canon(code) -> str:
    """Code de bloc canonique : lettres + nombre sans zéros initiaux (L04, L4 → L4 ; K01 → K1)."""
    s = _ascii(code).upper().strip()
    m = re.fullmatch(r"([A-Z]+)\s*0*(\d+)", s)
    return f"{m.group(1)}{int(m.group(2))}" if m else re.sub(r"[^A-Z0-9]", "", s)


def _h(v) -> str:
    return re.sub(r"\s+", " ", _ascii(v).lower().strip())


def _num(v):
    if v is None or isinstance(v, bool):
        return None, False
    if isinstance(v, (int, float)):
        return float(v), False
    t = str(v).strip().replace(",", ".")
    if t == "":
        return None, False
    try:
        return float(t), False
    except ValueError:
        return None, True


def _date(v):
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    if isinstance(v, str):
        for f in ("%d/%m/%Y", "%Y-%m-%d"):
            try:
                return datetime.strptime(v.strip(), f).date()
            except ValueError:
                pass
    return None


COLS = {
    "date": lambda h: h == "date",
    "bloc": lambda h: h == "bloc",
    "brix_blanc": lambda h: h.startswith("brix blanc"),
    "brix": lambda h: h.startswith("brix") and "blanc" not in h and "statut" not in h,
    "yeux": lambda h: h.startswith("yeux") and "couronne" not in h,
    "turions": lambda h: h.startswith("turions") and "couronne" not in h,
    "couronnes": lambda h: h.startswith("nb couronnes"),
    "commentaire": lambda h: h == "commentaire",
    "type_ligne": lambda h: h == "type de ligne",
}


def read_workbook(data: bytes):
    """Retourne (rows, ranges, meta). rows : dicts avec numéro de ligne Excel et valeurs brutes."""
    if len(data) > MAX_BYTES:
        raise ImportError_("Fichier trop volumineux (> 20 Mo)")
    try:
        wb = openpyxl.load_workbook(io.BytesIO(data), data_only=True, read_only=True)
    except Exception as e:  # noqa: BLE001
        raise ImportError_(f"Classeur Excel illisible : {e}")
    names = {_h(n): n for n in wb.sheetnames}
    if "base" not in names:
        raise ImportError_("Feuille « Base » introuvable (feuilles : " + ", ".join(wb.sheetnames) + ")")
    ws = wb[names["base"]]
    it = ws.iter_rows(values_only=True)
    colmap, header_row = {}, None
    for n, row in enumerate(it, 1):
        hs = [_h(c) for c in row]
        if "date" in hs and "bloc" in hs:
            for key, test in COLS.items():
                for i, h in enumerate(hs):
                    if h and test(h):
                        colmap.setdefault(key, i)
            header_row = n
            break
        if n > 30:
            break
    if header_row is None:
        raise ImportError_("En-têtes « Date » et « Bloc » introuvables dans la feuille Base")
    rows, n = [], header_row
    for row in it:
        n += 1
        if n - header_row > MAX_ROWS:
            raise ImportError_("Trop de lignes")
        get = lambda k: row[colmap[k]] if k in colmap and colmap[k] < len(row) else None  # noqa: E731
        if get("date") is None and get("bloc") is None:
            continue
        rows.append({"ligne": n, **{k: get(k) for k in COLS}})
    ranges = {}
    if "parametres" in names:
        want = {"brix": "brix", "brix blanche": "brix_blanc", "yeux (total bloc)": "yeux", "turions (total bloc)": "turions"}
        for row in wb[names["parametres"]].iter_rows(values_only=True):
            if len(row) >= 4 and _h(row[1]) in want:
                lo, hi = _num(row[2])[0], _num(row[3])[0]
                if lo is not None and hi is not None:
                    ranges[want[_h(row[1])]] = (lo, hi)
    wb.close()
    missing = [k for k in ("date", "bloc") if k not in colmap]
    if missing or not any(k in colmap for k in ("brix", "brix_blanc", "yeux", "turions")):
        raise ImportError_("Colonnes de mesures introuvables")
    return rows, ranges, {"colonnes": {k: v for k, v in colmap.items()}, "ligne_entete": header_row}


def _emp(kind, code, d, vals):
    return hashlib.sha256(f"{kind}|{code}|{d.isoformat()}|{vals}".encode()).hexdigest()


def _close(a, b):
    return (a is None and b is None) or (a is not None and b is not None and abs(float(a) - float(b)) < 1e-6)


def plan(rows, ranges, parcels, ex_brix, ex_ty, brix_type):
    """Construit la liste d'opérations (inserer / doublon / conflit) et le rapport. Aucune écriture."""
    by = {}
    for p in parcels:
        by.setdefault(canon(p["code"]), p)
        if p.get("nom"):
            by.setdefault(canon(p["nom"]), p)
    ops, rep = [], {
        "lignes_lues": len(rows), "blocs": {}, "blocs_inconnus": {}, "lignes_invalides": [], "par_annee": {},
        "hors_plage": {}, "couronnes_supposees": 0, "valeurs_non_entieres": [], "exemples_conflits": [],
        "operations": {k: {"inserer": 0, "doublon": 0, "conflit": 0} for k in ("brix", "brix_blanc", "turions_yeux")},
        "type_ligne_proposes": {},
    }
    dates, ex_brix, ex_ty = set(), {k: list(v) for k, v in ex_brix.items()}, {k: list(v) for k, v in ex_ty.items()}
    statut_lignes = {}

    def invalid(r, why):
        statut_lignes[r["ligne"]] = "erreur"
        if len(rep["lignes_invalides"]) < 15:
            rep["lignes_invalides"].append({"ligne": r["ligne"], "raison": why})

    for r in rows:
        d, bloc = _date(r["date"]), r["bloc"]
        if d is None:
            invalid(r, f"date illisible ({r['date']!r})")
            continue
        if bloc is None or str(bloc).strip() == "":
            invalid(r, "bloc manquant")
            continue
        p = by.get(canon(bloc))
        if not p:
            rep["blocs_inconnus"][str(bloc)] = rep["blocs_inconnus"].get(str(bloc), 0) + 1
            invalid(r, f"bloc inconnu ({bloc})")
            continue
        dates.add(d)
        rep["blocs"][p["code"]] = rep["blocs"].get(p["code"], 0) + 1
        rep["par_annee"][str(d.year)] = rep["par_annee"].get(str(d.year), 0) + 1
        vals, bad = {}, []
        for k in ("brix", "brix_blanc", "yeux", "turions", "couronnes"):
            v, err = _num(r[k])
            vals[k] = v
            if err:
                bad.append(k)
        if bad:
            invalid(r, "valeur non numérique : " + ", ".join(bad))
            continue
        com = (str(r["commentaire"]).strip() if r["commentaire"] else None) or None
        if com and "couronnes suppos" in _ascii(com).lower():
            vals["couronnes"] = None  # nombre de couronnes supposé par le classeur : pas une mesure
            rep["couronnes_supposees"] += 1
        tl = TYPE_LIGNE.get(_h(r["type_ligne"]))
        if tl and not p.get("type_ligne"):
            rep["type_ligne_proposes"][p["code"]] = tl
        hors = {k: (vals[k] is not None and k in ranges and not (ranges[k][0] <= vals[k] <= ranges[k][1]))
                for k in ("brix", "brix_blanc", "yeux", "turions")}
        for k, h in hors.items():
            if h:
                rep["hors_plage"][k] = rep["hors_plage"].get(k, 0) + 1
        for k in ("yeux", "turions"):
            if vals[k] is not None and abs(vals[k] - round(vals[k])) > 1e-9 and len(rep["valeurs_non_entieres"]) < 20:
                rep["valeurs_non_entieres"].append({"date": d.isoformat(), "bloc": p["code"], "champ": k, "valeur": vals[k]})
        row_status = "doublon"
        n_before = len(ops)

        def add(kind, key_exist, same, new_vals, table_vals, hp):
            nonlocal row_status
            lst = key_exist
            if not lst:
                st = "inserer"
            elif any(same(x) for x in lst):
                st = "doublon"
            else:
                st = "conflit"
            rep["operations"][kind][st] += 1
            op = {"kind": kind, "parcelle_id": p["id"], "code": p["code"], "date": d, "ligne": r["ligne"], "statut": st,
                  "vals": table_vals, "hors_plage": hp, "commentaire": com,
                  "empreinte": _emp(kind, p["code"], d, new_vals)}
            if st == "conflit":
                op["existant"] = list(lst)
                if len(rep["exemples_conflits"]) < 10:
                    rep["exemples_conflits"].append({"bloc": p["code"], "date": d.isoformat(), "mesure": kind,
                                                     "existant": list(lst), "importe": new_vals})
            ops.append(op)
            if st == "inserer":
                lst.append(new_vals)
                row_status = "insere"
            elif st == "conflit" and row_status != "insere":
                row_status = "conflit"

        if vals["brix"] is not None:
            key = (p["id"], d, brix_type)
            add("brix", ex_brix.setdefault(key, []), lambda x, v=vals["brix"]: _close(x, v), vals["brix"], vals["brix"], hors["brix"])
        if vals["brix_blanc"] is not None:
            key = (p["id"], d, "blanc")
            add("brix_blanc", ex_brix.setdefault(key, []), lambda x, v=vals["brix_blanc"]: _close(x, v),
                vals["brix_blanc"], vals["brix_blanc"], hors["brix_blanc"])
        if any(vals[k] is not None for k in ("yeux", "turions", "couronnes")):
            t = (vals["yeux"], vals["turions"], vals["couronnes"])
            add("turions_yeux", ex_ty.setdefault((p["id"], d), []),
                lambda x, t=t: all(_close(a, b) for a, b in zip(x, t)), t, t, hors["yeux"] or hors["turions"])
        statut_lignes[r["ligne"]] = row_status if len(ops) > n_before else "doublon"
    rep["dates"] = {"min": min(dates).isoformat() if dates else None, "max": max(dates).isoformat() if dates else None,
                    "nombre": len(dates)}
    # Paires « en miroir » : deux blocs d'une même date dont yeux et turions sont exactement inversés
    # (signalé seulement : impossible de savoir quelle assignation est la bonne sans la source)
    par_date = defaultdict(list)
    for o in ops:
        if o["kind"] == "turions_yeux" and o["statut"] == "inserer" and o["vals"][0] is not None and o["vals"][1] is not None \
                and o["vals"][0] != o["vals"][1]:
            par_date[o["date"]].append(o)
    rep["inversions_probables"] = [
        {"date": d.isoformat(), "blocs": [a["code"], b["code"]], "a": list(a["vals"][:2]), "b": list(b["vals"][:2])}
        for d, lst in sorted(par_date.items()) for i, a in enumerate(lst) for b in lst[i + 1:]
        if a["vals"][0] == b["vals"][1] and a["vals"][1] == b["vals"][0]]
    return ops, rep, statut_lignes
