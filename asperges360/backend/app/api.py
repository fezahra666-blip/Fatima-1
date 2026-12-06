import csv
import hashlib
import io
import json
import re
import unicodedata
from typing import Any, Optional
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from starlette.concurrency import run_in_threadpool
from psycopg import errors as pgerr
from pydantic import BaseModel, Field

from . import import_brix as ib
from . import import_recolte as ir
from . import kml as kmlmod
from .db import tx
from .security import EDITORS, authenticate, current_user, make_token, require_role

router = APIRouter(prefix="/api")

# Géométrie GeoJSON → MultiPolygon valide 2D en WGS84
GEOM_SQL = "ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(%s),4326))),3))"


def norm(s: Optional[str]) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().upper()
    return re.sub(r"[^A-Z0-9]", "", s)


# ───────── Authentification ─────────
class Login(BaseModel):
    email: str
    password: str


@router.post("/auth/login")
def login(b: Login):
    u = authenticate(b.email, b.password)
    return {"token": make_token(u), "user": {"id": u["id"], "email": u["email"], "nom": u["nom"], "role": u["role"]}}


@router.get("/auth/me")
def me(u=Depends(current_user)):
    return u


# ───────── Exploitation ─────────
class ExploitationIn(BaseModel):
    nom: Optional[str] = None
    surface_totale_ha: Optional[float] = Field(None, gt=0)
    nb_parcelles_attendu: Optional[int] = Field(None, gt=0)


@router.get("/exploitation")
def get_exploitation(u=Depends(current_user)):
    with tx() as c:
        return c.execute("SELECT id,nom,culture_principale,surface_totale_ha,nb_parcelles_attendu,systeme_irrigation "
                         "FROM exploitation LIMIT 1").fetchone()


@router.patch("/exploitation")
def patch_exploitation(b: ExploitationIn, u=Depends(require_role("admin"))):
    d = b.model_dump(exclude_none=True)
    if not d:
        raise HTTPException(422, "Rien à modifier")
    sets = ", ".join(f"{k}=%s" for k in d)
    with tx(u["id"]) as c:
        c.execute(f"UPDATE exploitation SET {sets}", list(d.values()))
    return get_exploitation(u)


# ───────── Parcelles ─────────
PARCELLE_COLS = """p.id, p.code, p.nom, p.secteur, p.surface_note, p.surface_declaree_ha, p.surface_calculee_ha,
  p.actif, (p.geom IS NOT NULL) AS a_geometrie, p.pedologie"""


def _feature(r):
    return {"type": "Feature", "id": str(r["id"]),
            "geometry": json.loads(r["geojson"]) if r["geojson"] else None,
            "properties": {k: v for k, v in r.items() if k != "geojson"}}


def _fetch_parcelles(c, pid=None):
    q = f"SELECT {PARCELLE_COLS}, ST_AsGeoJSON(p.geom, 7) AS geojson FROM parcelle p WHERE p.supprime_le IS NULL"
    args: tuple = ()
    if pid:
        q += " AND p.id=%s"
        args = (pid,)
    return c.execute(q + " ORDER BY p.secteur NULLS LAST, p.code", args).fetchall()


@router.get("/parcelles")
def list_parcelles(u=Depends(current_user)):
    with tx() as c:
        rows = _fetch_parcelles(c)
    return {"type": "FeatureCollection", "features": [_feature(r) for r in rows]}


@router.get("/parcelles/{pid}")
def get_parcelle(pid: str, u=Depends(current_user)):
    with tx() as c:
        rows = _fetch_parcelles(c, pid)
    if not rows:
        raise HTTPException(404, "Parcelle introuvable")
    return _feature(rows[0])


class ParcelleIn(BaseModel):
    code: Optional[str] = Field(None, min_length=1, max_length=40)
    nom: Optional[str] = None
    secteur: Optional[str] = None
    surface_declaree_ha: Optional[float] = Field(None, gt=0, lt=100000)
    surface_note: Optional[str] = None
    pedologie: Optional[dict[str, Any]] = None
    actif: Optional[bool] = None
    geometry: Optional[dict[str, Any]] = None


def _check_geojson(g):
    if g.get("type") not in ("Polygon", "MultiPolygon"):
        raise HTTPException(422, "La géométrie doit être un Polygon ou MultiPolygon")


def check_geom(g):
    """Refuse toute géométrie vide ou de surface nulle (après réparation ST_MakeValid)."""
    _check_geojson(g)
    try:
        with tx() as c:
            r = c.execute(f"SELECT g IS NULL OR ST_IsEmpty(g) AS vide, "
                          f"CASE WHEN g IS NULL OR ST_IsEmpty(g) THEN 0 ELSE ST_Area(g::geography) END AS m2 "
                          f"FROM (SELECT {GEOM_SQL} AS g) t", (json.dumps(g),)).fetchone()
    except Exception as e:  # noqa: BLE001
        _geom_error(e)
    if r["vide"] or not r["m2"] or r["m2"] <= 0:
        raise HTTPException(422, "Géométrie invalide : polygone vide ou de surface nulle")


def _geom_error(e):
    raise HTTPException(422, f"Géométrie invalide : {str(e).splitlines()[0]}")


@router.post("/parcelles", status_code=201)
def create_parcelle(b: ParcelleIn, u=Depends(require_role(*EDITORS))):
    if not b.code:
        raise HTTPException(422, "Le code est obligatoire")
    if b.geometry:
        check_geom(b.geometry)
    try:
        with tx(u["id"]) as c:
            ex = c.execute("SELECT id FROM exploitation LIMIT 1").fetchone()
            if not ex:
                raise HTTPException(409, "Aucune exploitation configurée")
            row = c.execute(
                f"INSERT INTO parcelle(exploitation_id,code,nom,secteur,surface_declaree_ha,surface_note,pedologie,geom) "
                f"VALUES (%s,%s,%s,%s,%s,%s,%s::jsonb,{GEOM_SQL if b.geometry else 'NULL'}) RETURNING id",
                [ex["id"], b.code.strip(), b.nom, b.secteur, b.surface_declaree_ha, b.surface_note,
                 json.dumps(b.pedologie or {})] + ([json.dumps(b.geometry)] if b.geometry else [])).fetchone()
    except pgerr.UniqueViolation:
        raise HTTPException(409, "Ce code de parcelle existe déjà")
    except (pgerr.InternalError_, pgerr.DataError, pgerr.InvalidParameterValue, pgerr.ExternalRoutineException) as e:
        _geom_error(e)
    return get_parcelle(str(row["id"]), u)


@router.patch("/parcelles/{pid}")
def patch_parcelle(pid: str, b: ParcelleIn, u=Depends(require_role(*EDITORS))):
    d = b.model_dump(exclude_unset=True)
    geom = d.pop("geometry", None)
    if geom is not None:
        check_geom(geom)
    sets, args = [], []
    for k, v in d.items():
        if k == "pedologie":
            sets.append("pedologie=%s::jsonb")
            args.append(json.dumps(v or {}))
        elif k == "code" and not v:
            raise HTTPException(422, "Le code ne peut pas être vide")
        else:
            sets.append(f"{k}=%s")
            args.append(v)
    if geom is not None:
        sets.append(f"geom={GEOM_SQL}")
        args.append(json.dumps(geom))
    if not sets:
        raise HTTPException(422, "Rien à modifier")
    try:
        with tx(u["id"]) as c:
            n = c.execute(f"UPDATE parcelle SET {', '.join(sets)} WHERE id=%s AND supprime_le IS NULL",
                          args + [pid]).rowcount
    except pgerr.UniqueViolation:
        raise HTTPException(409, "Ce code de parcelle existe déjà")
    except (pgerr.InternalError_, pgerr.DataError, pgerr.InvalidParameterValue, pgerr.ExternalRoutineException) as e:
        _geom_error(e)
    if not n:
        raise HTTPException(404, "Parcelle introuvable")
    return get_parcelle(pid, u)


@router.delete("/parcelles/{pid}", status_code=204)
def delete_parcelle(pid: str, u=Depends(require_role("admin"))):
    with tx(u["id"]) as c:
        n = c.execute("UPDATE parcelle SET supprime_le=now(), actif=false WHERE id=%s AND supprime_le IS NULL",
                      (pid,)).rowcount
    if not n:
        raise HTTPException(404, "Parcelle introuvable")
    return Response(status_code=204)


@router.get("/parcelles/{pid}/historique")
def historique(pid: str, u=Depends(current_user)):
    with tx() as c:
        geoms = c.execute("SELECT id, valide_du, valide_au, motif, ST_Area(geom::geography)/10000 AS surface_ha "
                          "FROM parcelle_geom_historique WHERE parcelle_id=%s ORDER BY valide_au DESC", (pid,)).fetchall()
        audit = c.execute("SELECT ts, action, utilisateur_id FROM audit_log WHERE table_nom='parcelle' AND ligne_id=%s "
                          "ORDER BY ts DESC LIMIT 50", (pid,)).fetchall()
    return {"limites_precedentes": geoms, "modifications": audit}


@router.get("/controle-surfaces")
def controle_surfaces(u=Depends(current_user)):
    with tx() as c:
        r = c.execute("SELECT * FROM v_controle_surfaces").fetchone()
        g = c.execute("SELECT count(*) FILTER (WHERE geom IS NOT NULL) AS avec_geometrie, "
                      "count(*) FILTER (WHERE surface_declaree_ha IS NULL) AS sans_surface_declaree, "
                      "sum(surface_declaree_ha) AS somme_declaree_ha FROM parcelle "
                      "WHERE supprime_le IS NULL AND actif").fetchone()
    return {**(r or {}), **g}


# ───────── Import KML / KMZ ─────────
@router.post("/import/kml")
async def import_kml_preview(file: UploadFile = File(...), u=Depends(require_role(*EDITORS))):
    data = await file.read()
    try:
        placemarks, ignored = kmlmod.parse(data, file.filename or "")
    except kmlmod.KmlError as e:
        raise HTTPException(422, str(e))
    sha = hashlib.sha256(data).hexdigest()
    items = []
    with tx() as c:
        existing = c.execute("SELECT id, code, nom, surface_declaree_ha FROM parcelle WHERE supprime_le IS NULL").fetchall()
        by_key = {}
        for p in existing:
            by_key.setdefault(norm(p["code"]), p)
            if p["nom"]:
                by_key.setdefault(norm(p["nom"]), p)
        deja = c.execute("SELECT importe_le FROM import_lot WHERE sha256=%s", (sha,)).fetchone()
        for i, pm in enumerate(placemarks):
            try:
                m = c.execute(f"WITH g AS (SELECT {GEOM_SQL} AS g) SELECT ST_IsValid(ST_GeomFromGeoJSON(%s)) AS valide_origine, "
                              "ST_Area(g::geography)/10000 AS surface_ha, ST_AsGeoJSON(g,7) AS geojson FROM g",
                              (json.dumps(pm["geometry"]), json.dumps(pm["geometry"]))).fetchone()
            except Exception as e:  # noqa: BLE001
                items.append({"index": i, "name": pm["name"], "erreur": str(e).splitlines()[0]})
                continue
            if not m["geojson"] or not m["surface_ha"]:
                items.append({"index": i, "name": pm["name"], "erreur": "Polygone vide ou dégénéré"})
                continue
            match = by_key.get(norm(pm["name"]))
            items.append({
                "index": i, "name": pm["name"], "surface_ha": round(float(m["surface_ha"]), 4),
                "valide_origine": m["valide_origine"], "geometry": json.loads(m["geojson"]),
                "parcelle_id": str(match["id"]) if match else None,
                "parcelle_code": match["code"] if match else None,
                "surface_declaree_ha": float(match["surface_declaree_ha"]) if match and match["surface_declaree_ha"] else None,
                "action_proposee": "associer" if match else "creer",
            })
    return {"sha256": sha, "nom_fichier": file.filename, "deja_importe_le": deja["importe_le"] if deja else None,
            "items": items, "ignores": ignored}


class CommitItem(BaseModel):
    name: str
    action: str = Field(pattern="^(associer|creer|ignorer)$")
    parcelle_id: Optional[str] = None
    code: Optional[str] = None
    secteur: Optional[str] = None
    geometry: dict[str, Any]


class CommitIn(BaseModel):
    sha256: str = Field(min_length=64, max_length=64)
    nom_fichier: str
    items: list[CommitItem]


@router.post("/import/kml/commit")
def import_kml_commit(b: CommitIn, u=Depends(require_role(*EDITORS))):
    done = {"associees": 0, "creees": 0, "ignorees": 0}
    with tx(u["id"]) as c:
        lot = c.execute("INSERT INTO import_lot(type_source,nom_fichier,sha256,cible,statut,nb_lignes,importe_par) "
                        "VALUES ('kml',%s,%s,'parcelle','importe',%s,%s) "
                        "ON CONFLICT (sha256) DO UPDATE SET importe_le=now() RETURNING id",
                        (b.nom_fichier, b.sha256, len(b.items), u["id"])).fetchone()
        ex = c.execute("SELECT id FROM exploitation LIMIT 1").fetchone()
        for n, it in enumerate(b.items, 1):
            if it.action != "ignorer":
                check_geom(it.geometry)
            gj = json.dumps(it.geometry)
            statut, cible = "insere", None
            if it.action == "ignorer":
                done["ignorees"] += 1
                statut = "doublon"
            elif it.action == "associer":
                if not it.parcelle_id:
                    raise HTTPException(422, f"'{it.name}' : parcelle à associer manquante")
                r = c.execute(f"UPDATE parcelle SET geom={GEOM_SQL}, kml_nom_origine=%s "
                              "WHERE id=%s AND supprime_le IS NULL RETURNING id", (gj, it.name, it.parcelle_id)).fetchone()
                if not r:
                    raise HTTPException(404, f"Parcelle introuvable pour '{it.name}'")
                cible = r["id"]
                done["associees"] += 1
            else:
                code = (it.code or it.name).strip()
                try:
                    with c.transaction():
                        r = c.execute(f"INSERT INTO parcelle(exploitation_id,code,secteur,kml_nom_origine,geom) "
                                      f"VALUES (%s,%s,%s,%s,{GEOM_SQL}) RETURNING id",
                                      (ex["id"], code, it.secteur, it.name, gj)).fetchone()
                except pgerr.UniqueViolation:
                    raise HTTPException(409, f"Le code '{code}' existe déjà : associez la parcelle existante")
                cible = r["id"]
                done["creees"] += 1
            c.execute("INSERT INTO import_ligne_brute(lot_id,num_ligne,contenu,statut,cible_table,cible_id) "
                      "VALUES (%s,%s,%s::jsonb,%s,'parcelle',%s)",
                      (lot["id"], n, json.dumps({"name": it.name, "action": it.action}), statut, cible))
        c.execute("UPDATE import_lot SET nb_inserees=%s, rapport=%s::jsonb WHERE id=%s",
                  (done["associees"] + done["creees"], json.dumps(done), lot["id"]))
    return done


# ───────── Exports ─────────
@router.get("/export/parcelles.geojson")
def export_geojson(u=Depends(current_user)):
    return Response(json.dumps(list_parcelles(u), default=str), media_type="application/geo+json",
                    headers={"Content-Disposition": 'attachment; filename="parcelles.geojson"'})


@router.get("/export/parcelles.csv")
def export_csv(u=Depends(current_user)):
    with tx() as c:
        rows = _fetch_parcelles(c)
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["code", "alias", "secteur", "surface_declaree_ha", "surface_calculee_ha", "ecart_ha", "note_surface"])
    for r in rows:
        d, k = r["surface_declaree_ha"], r["surface_calculee_ha"]
        w.writerow([r["code"], r["nom"] or "", r["secteur"] or "", d if d is not None else "",
                    k if k is not None else "", round(float(k - d), 4) if d is not None and k is not None else "",
                    r["surface_note"] or ""])
    return Response("﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="parcelles.csv"'})


@router.get("/export/parcelles.kml")
def export_kml(u=Depends(current_user)):
    with tx() as c:
        rows = [r for r in _fetch_parcelles(c) if r["geojson"]]
    out = ['<?xml version="1.0" encoding="UTF-8"?>', '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>',
           "<name>ASPERGES 360 – parcelles</name>"]
    for r in rows:
        g = json.loads(r["geojson"])
        polys = []
        for poly in g["coordinates"]:
            def ring(x):
                return "<coordinates>" + " ".join(f"{p[0]},{p[1]},0" for p in x) + "</coordinates>"
            s = f"<Polygon><outerBoundaryIs><LinearRing>{ring(poly[0])}</LinearRing></outerBoundaryIs>"
            for h in poly[1:]:
                s += f"<innerBoundaryIs><LinearRing>{ring(h)}</LinearRing></innerBoundaryIs>"
            polys.append(s + "</Polygon>")
        body = polys[0] if len(polys) == 1 else "<MultiGeometry>" + "".join(polys) + "</MultiGeometry>"
        out.append(f"<Placemark><name>{escape(r['code'])}</name><description>{escape(r['nom'] or '')}</description>{body}</Placemark>")
    out.append("</Document></kml>")
    return Response("\n".join(out), media_type="application/vnd.google-earth.kml+xml",
                    headers={"Content-Disposition": 'attachment; filename="parcelles.kml"'})


# ───────── Import Excel : suivi Brix / yeux / turions ─────────
def _run_brix_import(data: bytes, filename: str, brix_type: str, commit: bool, user):
    try:
        rows, ranges, meta = ib.read_workbook(data)
    except ib.ImportError_ as e:
        raise HTTPException(422, str(e))
    sha = hashlib.sha256(data).hexdigest()
    with tx(user["id"] if commit else None) as c:
        parcels = c.execute("SELECT id, code, nom, type_ligne FROM parcelle WHERE supprime_le IS NULL").fetchall()
        ex_brix, ex_ty = {}, {}
        for r in c.execute("SELECT parcelle_id, date_releve, type, valeur FROM releve_brix WHERE supprime_le IS NULL"):
            ex_brix.setdefault((r["parcelle_id"], r["date_releve"], r["type"]), []).append(float(r["valeur"]))
        for r in c.execute("SELECT parcelle_id, date_releve, nb_yeux, nb_turions, nb_couronnes "
                           "FROM releve_turions_yeux WHERE supprime_le IS NULL"):
            ex_ty.setdefault((r["parcelle_id"], r["date_releve"]), []).append(
                tuple(None if v is None else float(v) for v in (r["nb_yeux"], r["nb_turions"], r["nb_couronnes"])))
        ops, rep, statuts = ib.plan(rows, ranges, parcels, ex_brix, ex_ty, brix_type)
        deja = c.execute("SELECT importe_le FROM import_lot WHERE sha256=%s", (sha,)).fetchone()
        rep.update({"sha256": sha, "nom_fichier": filename, "brix_type": brix_type, "plages_classeur": ranges,
                    "deja_importe_le": deja["importe_le"] if deja else None, "importe": False})
        if not commit:
            return rep
        if deja:
            raise HTTPException(409, "Ce fichier a déjà été importé")
        lot = c.execute("INSERT INTO import_lot(type_source,nom_fichier,sha256,cible,mapping,statut,nb_lignes,importe_par) "
                        "VALUES ('xlsx',%s,%s,'releve_brix + releve_turions_yeux',%s::jsonb,'importe',%s,%s) RETURNING id",
                        (filename, sha, json.dumps({"colonnes": meta["colonnes"], "brix_type": brix_type}),
                         len(rows), user["id"])).fetchone()["id"]
        brix_rows, ty_rows, conflits = [], [], []
        for o in ops:
            if o["statut"] == "conflit":
                conflits.append((lot, "releve_turions_yeux" if o["kind"] == "turions_yeux" else "releve_brix",
                                 json.dumps({"bloc": o["code"], "date": o["date"].isoformat(), "valeurs": o["existant"]}),
                                 json.dumps({"bloc": o["code"], "date": o["date"].isoformat(), "valeurs": o["vals"]})))
            elif o["statut"] == "inserer":
                if o["kind"] == "turions_yeux":
                    y, t, n = o["vals"]
                    ty_rows.append((o["parcelle_id"], o["date"], t, y, None if n is None else int(n), "total_bloc",
                                    o["commentaire"], o["hors_plage"], lot, o["empreinte"]))
                else:
                    brix_rows.append((o["parcelle_id"], o["date"], brix_type if o["kind"] == "brix" else "blanc",
                                      o["vals"], o["commentaire"], o["hors_plage"], lot, o["empreinte"]))
        with c.cursor() as cur:
            cur.executemany("INSERT INTO releve_brix(parcelle_id,date_releve,type,valeur,commentaire,hors_plage,lot_import_id,empreinte) "
                            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (empreinte) WHERE empreinte IS NOT NULL DO NOTHING", brix_rows)
            cur.executemany("INSERT INTO releve_turions_yeux(parcelle_id,date_releve,nb_turions,nb_yeux,nb_couronnes,unite_echantillon,"
                            "commentaire,hors_plage,lot_import_id,empreinte) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) "
                            "ON CONFLICT (empreinte) WHERE empreinte IS NOT NULL DO NOTHING", ty_rows)
            cur.executemany("INSERT INTO import_conflit(lot_id,cible_table,valeur_existante,valeur_importee) "
                            "VALUES (%s,%s,%s::jsonb,%s::jsonb)", conflits)
            raw = [(lot, "Base", r["ligne"], json.dumps({k: (v.isoformat() if hasattr(v, "isoformat") else v)
                                                         for k, v in r.items() if k != "ligne"}),
                    statuts.get(r["ligne"], "erreur")) for r in rows]
            cur.executemany("INSERT INTO import_ligne_brute(lot_id,feuille,num_ligne,contenu,statut) "
                            "VALUES (%s,%s,%s,%s::jsonb,%s)", raw)
        for code, tl in rep["type_ligne_proposes"].items():   # n'écrase jamais une valeur existante
            c.execute("UPDATE parcelle SET type_ligne=%s WHERE code=%s AND type_ligne IS NULL", (tl, code))
        n_ins = len(brix_rows) + len(ty_rows)
        c.execute("UPDATE import_lot SET nb_inserees=%s, nb_conflits=%s, nb_erreurs=%s, rapport=%s::jsonb WHERE id=%s",
                  (n_ins, len(conflits), len(rep["lignes_invalides"]), json.dumps(rep, default=str), lot))
        rep["importe"] = True
        rep["lignes_inserees"] = n_ins
    return rep


@router.post("/import/brix-xlsx")
async def import_brix_xlsx(file: UploadFile = File(...), brix_type: str = Form("a_preciser"),
                           commit: bool = Form(False), u=Depends(require_role(*EDITORS))):
    if brix_type not in ib.BRIX_TYPES:
        raise HTTPException(422, "Type de Brix invalide")
    data = await file.read()
    return await run_in_threadpool(_run_brix_import, data, file.filename or "import.xlsx", brix_type, commit, u)


# ───────── Import Excel : suivi de récolte ─────────
def _run_recolte_import(data: bytes, filename: str, commit: bool, user):
    try:
        rows, meta = ir.read_workbook(data)
    except ib.ImportError_ as e:
        raise HTTPException(422, str(e))
    sha = hashlib.sha256(data).hexdigest()
    with tx(user["id"] if commit else None) as c:
        parcels = c.execute("SELECT id, code, nom, COALESCE(surface_declaree_ha, surface_calculee_ha) AS surface_ref "
                            "FROM parcelle WHERE supprime_le IS NULL").fetchall()
        existing = {}
        for r in c.execute("SELECT r.parcelle_id, c.code AS camp, r.numero, j.date_recolte, j.poids_kg, j.poids_declasse_kg "
                           "FROM recolte_jour j JOIN recolte r ON r.id=j.recolte_id JOIN campagne c ON c.id=r.campagne_id "
                           "WHERE j.supprime_le IS NULL"):
            existing.setdefault((r["parcelle_id"], r["camp"], r["numero"], r["date_recolte"]), []).append(
                tuple(None if v is None else float(v) for v in (r["poids_kg"], r["poids_declasse_kg"])))
        camps = {r["code"] for r in c.execute("SELECT code FROM campagne")}
        ops, rep, statuts = ir.plan(rows, parcels, existing, camps, ir.load_corrections())
        deja = c.execute("SELECT importe_le FROM import_lot WHERE sha256=%s", (sha,)).fetchone()
        rep.update({"sha256": sha, "nom_fichier": filename, "deja_importe_le": deja["importe_le"] if deja else None, "importe": False})
        if not commit:
            return rep
        if deja:
            raise HTTPException(409, "Ce fichier a déjà été importé")
        lot = c.execute("INSERT INTO import_lot(type_source,nom_fichier,sha256,cible,mapping,statut,nb_lignes,importe_par) "
                        "VALUES ('xlsx',%s,%s,'recolte_jour',%s::jsonb,'importe',%s,%s) RETURNING id",
                        (filename, sha, json.dumps({"colonnes": meta["colonnes"]}), len(rows), user["id"])).fetchone()["id"]
        for code in rep["campagnes_a_creer"]:
            c.execute("INSERT INTO campagne(code) VALUES (%s) ON CONFLICT (code) DO NOTHING", (code,))
        camp_id = {r["code"]: r["id"] for r in c.execute("SELECT id, code FROM campagne")}
        rid = {}
        for o in ops:
            k = (o["parcelle_id"], o["campagne"], o["numero"])
            if k not in rid:
                rid[k] = c.execute("INSERT INTO recolte(parcelle_id,campagne_id,numero) VALUES (%s,%s,%s) "
                                   "ON CONFLICT (parcelle_id,campagne_id,numero) DO UPDATE SET numero=EXCLUDED.numero RETURNING id",
                                   (o["parcelle_id"], camp_id[o["campagne"]], o["numero"])).fetchone()["id"]
        jours = [(rid[(o["parcelle_id"], o["campagne"], o["numero"])], o["date"], o["cat1"], o["cat2"], o["surface_saisie"],
                  o["commentaire"], lot, o["empreinte"]) for o in ops if o["statut"] == "inserer"]
        conflits = [(lot, json.dumps({"parcelle": o["code"], "date": o["date"].isoformat(), "campagne": o["campagne"], "valeurs": o["existant"]}),
                     json.dumps({"parcelle": o["code"], "date": o["date"].isoformat(), "campagne": o["campagne"], "valeurs": [o["cat1"], o["cat2"]]}))
                    for o in ops if o["statut"] == "conflit"]
        with c.cursor() as cur:
            cur.executemany("INSERT INTO recolte_jour(recolte_id,date_recolte,poids_kg,poids_declasse_kg,surface_saisie_ha,commentaire,"
                            "lot_import_id,empreinte) VALUES (%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING", jours)
            cur.executemany("INSERT INTO import_conflit(lot_id,cible_table,valeur_existante,valeur_importee) "
                            "VALUES (%s,'recolte_jour',%s::jsonb,%s::jsonb)", conflits)
            raw = [(lot, "Base", r["ligne"], json.dumps({k: (v.isoformat() if hasattr(v, "isoformat") else v)
                                                         for k, v in r.items() if k != "ligne"}),
                    statuts.get(r["ligne"], "erreur")) for r in rows]
            cur.executemany("INSERT INTO import_ligne_brute(lot_id,feuille,num_ligne,contenu,statut) "
                            "VALUES (%s,%s,%s,%s::jsonb,%s)", raw)
        c.execute("UPDATE import_lot SET nb_inserees=%s, nb_conflits=%s, nb_erreurs=%s, rapport=%s::jsonb WHERE id=%s",
                  (len(jours), len(conflits), len(rep["lignes_invalides"]), json.dumps(rep, default=str), lot))
        rep["importe"] = True
        rep["lignes_inserees"] = len(jours)
    return rep


@router.post("/import/recolte-xlsx")
async def import_recolte_xlsx(file: UploadFile = File(...), commit: bool = Form(False), u=Depends(require_role(*EDITORS))):
    data = await file.read()
    return await run_in_threadpool(_run_recolte_import, data, file.filename or "recolte.xlsx", commit, u)


# ───────── Synthèse des récoltes ─────────
@router.get("/recoltes/synthese")
def recoltes_synthese(campagne: Optional[str] = None, u=Depends(current_user)):
    with tx() as c:
        camps = c.execute(
            "SELECT c.code AS campagne, v.numero, count(DISTINCT v.parcelle_id) AS nb_parcelles, "
            "sum(v.production_t) AS production_t, sum(v.production_brute_t) AS production_brute_t, sum(s.surface_ha) AS surface_ha, "
            "sum(v.production_t)/NULLIF(sum(s.surface_ha),0) AS rendement_t_ha, min(v.premiere_date) AS premiere, "
            "max(v.derniere_date) AS derniere, d.nb_jours "
            "FROM v_rendement_recolte v JOIN campagne c ON c.id=v.campagne_id JOIN v_parcelle_surface s ON s.parcelle_id=v.parcelle_id "
            "JOIN (SELECT r.campagne_id, r.numero, count(DISTINCT j.date_recolte) AS nb_jours FROM recolte_jour j "
            "      JOIN recolte r ON r.id=j.recolte_id WHERE j.supprime_le IS NULL GROUP BY 1, 2) d "
            "  ON d.campagne_id=v.campagne_id AND d.numero=v.numero "
            "GROUP BY c.code, v.numero, d.nb_jours ORDER BY c.code, v.numero").fetchall()
        matrice = c.execute(
            "SELECT p.code AS parcelle, p.secteur, c.code AS campagne, v.numero, v.production_t, v.rendement_t_ha "
            "FROM v_rendement_recolte v JOIN parcelle p ON p.id=v.parcelle_id JOIN campagne c ON c.id=v.campagne_id "
            "ORDER BY p.secteur, p.code, c.code, v.numero").fetchall()
        hebdo = []
        if campagne:
            hebdo = c.execute(
                "SELECT date_trunc('week', j.date_recolte)::date AS semaine, r.numero, sum(j.poids_kg) AS net_kg, "
                "sum(j.poids_declasse_kg) AS cat2_kg FROM recolte_jour j JOIN recolte r ON r.id=j.recolte_id "
                "JOIN campagne c ON c.id=r.campagne_id WHERE c.code=%s AND j.supprime_le IS NULL AND r.supprime_le IS NULL "
                "GROUP BY 1, 2 ORDER BY 1, 2", (campagne,)).fetchall()
    return {"campagnes": camps, "matrice": matrice, "hebdo": hebdo}
