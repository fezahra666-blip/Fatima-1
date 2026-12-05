import os
import time
from collections import defaultdict

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .db import tx

ph = PasswordHasher()
_bearer = HTTPBearer(auto_error=False)
TOKEN_HOURS = 12
_fails: dict[str, list[float]] = defaultdict(list)


def secret() -> str:
    s = os.environ.get("JWT_SECRET", "")
    if len(s) < 32:
        raise RuntimeError("JWT_SECRET (>= 32 caractères) est obligatoire")
    return s


def hash_password(p: str) -> str:
    return ph.hash(p)


def check_rate_limit(email: str):
    now = time.time()
    _fails[email] = [t for t in _fails[email] if now - t < 900]
    if len(_fails[email]) >= 5:
        raise HTTPException(429, "Trop de tentatives, réessayez dans 15 minutes")


def authenticate(email: str, password: str):
    email = email.strip().lower()
    check_rate_limit(email)
    with tx() as c:
        u = c.execute("SELECT * FROM utilisateur WHERE lower(email)=%s AND actif AND supprime_le IS NULL",
                      (email,)).fetchone()
    ok = False
    if u and u["mot_de_passe_hash"]:
        try:
            ok = ph.verify(u["mot_de_passe_hash"], password)
        except VerifyMismatchError:
            ok = False
    if not ok:
        _fails[email].append(time.time())
        raise HTTPException(401, "Identifiants invalides")
    _fails.pop(email, None)
    return u


def make_token(u) -> str:
    return jwt.encode({"sub": str(u["id"]), "role": u["role"], "exp": int(time.time()) + TOKEN_HOURS * 3600},
                      secret(), algorithm="HS256")


def current_user(cred: HTTPAuthorizationCredentials | None = Depends(_bearer)):
    if not cred:
        raise HTTPException(401, "Non authentifié")
    try:
        data = jwt.decode(cred.credentials, secret(), algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Session invalide ou expirée")
    with tx() as c:
        u = c.execute("SELECT id,email,nom,role,langue FROM utilisateur WHERE id=%s AND actif AND supprime_le IS NULL",
                      (data["sub"],)).fetchone()
    if not u:
        raise HTTPException(401, "Utilisateur inconnu")
    return u


def require_role(*roles):
    def dep(u=Depends(current_user)):
        if u["role"] not in roles:
            raise HTTPException(403, "Droits insuffisants")
        return u
    return dep


EDITORS = ("admin", "responsable_agro")
