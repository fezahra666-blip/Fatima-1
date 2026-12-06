"""Commandes : python -m app.cli create-user EMAIL NOM ROLE | seed-parcelles CSV"""
import csv
import os
import sys

from . import db
from .security import hash_password

ROLES = ("admin", "responsable_agro", "technicien", "saisie_terrain", "lecture")


def create_user(email, nom, role, password):
    assert role in ROLES, f"rôle invalide : {role}"
    assert len(password) >= 10, "mot de passe : 10 caractères minimum"
    with db.tx() as c:
        c.execute("INSERT INTO utilisateur(email,nom,role,mot_de_passe_hash) VALUES (%s,%s,%s,%s)",
                  (email.strip().lower(), nom, role, hash_password(password)))


def bootstrap_admin():
    """Crée le premier administrateur si la table est vide (ADMIN_EMAIL / ADMIN_PASSWORD)."""
    email, pw = os.environ.get("ADMIN_EMAIL"), os.environ.get("ADMIN_PASSWORD")
    with db.tx() as c:
        n = c.execute("SELECT count(*) AS n FROM utilisateur").fetchone()["n"]
    if n == 0 and email and pw:
        create_user(email, "Administrateur", "admin", pw)
        print(f"Administrateur créé : {email}")


def seed_parcelles(path):
    """Crée les parcelles listées dans le CSV (sans géométrie) ; ne modifie jamais une parcelle existante."""
    made = skipped = 0
    with db.tx() as c, open(path, newline="", encoding="utf-8") as f:
        ex = c.execute("SELECT id FROM exploitation LIMIT 1").fetchone()
        for r in csv.DictReader(f):
            st = r["statut_surface"]
            note = ("À vérifier : le classeur Brix signale M04 (somme ASP1 = 50,9 ha pour 52 annoncés)" if st == "a_verifier_total_52"
                    else "À confirmer (écriture peu lisible sur la feuille source)" if st.startswith("a_confirmer")
                    else "Confirmée par l'exploitation" if st.startswith("confirme")
                    else "Lue sur la feuille manuscrite de l'exploitation")
            n = c.execute("INSERT INTO parcelle(exploitation_id,code,nom,secteur,surface_declaree_ha,surface_note) "
                          "VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (code) DO NOTHING",
                          (ex["id"], r["code_plan"], r["alias_plan"] or None, r["secteur"],
                           r["surface_declaree_ha"], note)).rowcount
            made += n
            skipped += 1 - n
    print(f"{made} parcelle(s) créée(s), {skipped} déjà existante(s)")


if __name__ == "__main__":
    db.open_pool()
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "create-user":
        create_user(sys.argv[2], sys.argv[3], sys.argv[4], os.environ["NEW_USER_PASSWORD"])
    elif cmd == "seed-parcelles":
        seed_parcelles(sys.argv[2])
    else:
        print(__doc__)
    db.close_pool()
