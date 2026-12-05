"""Lecture de fichiers KML / KMZ (Google Earth) : polygones uniquement. XML non fiable → defusedxml."""
import io
import zipfile

from defusedxml import ElementTree as ET

MAX_BYTES = 20 * 1024 * 1024
MAX_UNZIPPED = 50 * 1024 * 1024


class KmlError(ValueError):
    pass


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _kml_bytes(data: bytes, filename: str) -> bytes:
    if len(data) > MAX_BYTES:
        raise KmlError("Fichier trop volumineux (> 20 Mo)")
    if data[:2] == b"PK":  # KMZ = zip
        try:
            z = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile:
            raise KmlError("KMZ illisible")
        kmls = [i for i in z.infolist() if i.filename.lower().endswith(".kml")]
        if not kmls:
            raise KmlError("Aucun fichier .kml dans le KMZ")
        info = next((i for i in kmls if i.filename.lower() == "doc.kml"), kmls[0])
        if info.file_size > MAX_UNZIPPED:
            raise KmlError("KML décompressé trop volumineux")
        return z.read(info)
    return data


def _ring(text: str):
    pts = []
    for tok in (text or "").split():
        parts = tok.split(",")
        if len(parts) < 2:
            continue
        try:
            lon, lat = float(parts[0]), float(parts[1])
        except ValueError:
            continue
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise KmlError(f"Coordonnée hors limites : {lon},{lat}")
        pts.append([lon, lat])
    if len(pts) >= 3 and pts[0] != pts[-1]:
        pts.append(pts[0])
    return pts if len(pts) >= 4 else None


def parse(data: bytes, filename: str = ""):
    """Retourne (placemarks, ignores). placemark = {name, geometry(GeoJSON MultiPolygon)}."""
    raw = _kml_bytes(data, filename)
    try:
        root = ET.fromstring(raw)
    except Exception as e:  # defusedxml lève aussi sur entités dangereuses
        raise KmlError(f"XML invalide : {e}")
    out, ignored = [], {"points": 0, "lignes": 0, "polygones_invalides": 0}
    for pm in root.iter():
        if _local(pm.tag) != "Placemark":
            continue
        name = ""
        polys = []
        for el in pm.iter():
            t = _local(el.tag)
            if t == "name" and not name:
                name = (el.text or "").strip()
            elif t == "Point":
                ignored["points"] += 1
            elif t in ("LineString",):
                ignored["lignes"] += 1
            elif t == "Polygon":
                rings = []
                for b in el:
                    bt = _local(b.tag)
                    if bt in ("outerBoundaryIs", "innerBoundaryIs"):
                        coords = next((x.text for x in b.iter() if _local(x.tag) == "coordinates"), None)
                        r = _ring(coords)
                        if r is None:
                            continue
                        if bt == "outerBoundaryIs":
                            rings.insert(0, r)
                        else:
                            rings.append(r)
                if rings:
                    polys.append(rings)
                else:
                    ignored["polygones_invalides"] += 1
        if polys:
            out.append({"name": name or "(sans nom)", "geometry": {"type": "MultiPolygon", "coordinates": polys}})
    return out, ignored
