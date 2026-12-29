import asyncio
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import bcrypt
import jwt
from bson import ObjectId
from fastapi import Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from . import config
from .db import db
from .utils import now

bearer = HTTPBearer(auto_error=False)
# bcrypt is slow on purpose (~0.25 s of CPU). On the event loop, a class signing in together would freeze every
# other request, so it runs in its own small pool (bcrypt releases the GIL); extra logins queue there.
_hash_pool = ThreadPoolExecutor(max_workers=config.BCRYPT_WORKERS, thread_name_prefix="bcrypt")
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _hash(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=config.BCRYPT_ROUNDS)).decode()


def _verify(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except ValueError:
        return False


async def hash_password(password: str) -> str:
    return await asyncio.get_running_loop().run_in_executor(_hash_pool, _hash, password)


async def verify_password(password: str, hashed: str) -> bool:
    return await asyncio.get_running_loop().run_in_executor(_hash_pool, _verify, password, hashed)


def is_https(request: Request) -> bool:
    return config.COOKIE_SECURE or request.url.scheme == "https"


def set_auth_cookie(request: Request, response: Response, token: str, max_age: int) -> None:
    """HttpOnly: page scripts can't read the token. SameSite=Strict: other sites can't make the browser send it."""
    response.set_cookie(config.AUTH_COOKIE, token, max_age=max_age, path="/api", httponly=True,
                        secure=is_https(request), samesite="strict")


def clear_auth_cookie(request: Request, response: Response) -> None:
    response.delete_cookie(config.AUTH_COOKIE, path="/api", httponly=True, secure=is_https(request), samesite="strict")


def create_token(user: dict) -> tuple[str, int]:
    issued = now()
    exp_sec = config.JWT_EXPIRES_MIN * 60
    payload = {
        "sub": str(user["_id"]),
        "jti": uuid.uuid4().hex,
        "ver": user.get("token_version", 0),
        "iat": int(issued.timestamp()),
        "exp": int((issued + timedelta(seconds=exp_sec)).timestamp()),
    }
    return jwt.encode(payload, config.JWT_SECRET, algorithm=config.JWT_ALG), exp_sec


def _unauthorized(msg: str = "יש להתחבר מחדש"):
    return HTTPException(401, msg, headers={"WWW-Authenticate": "Bearer"})


def _token_from(request: Request, creds: HTTPAuthorizationCredentials | None) -> str:
    """API clients send `Authorization: Bearer`; the browser sends the HttpOnly cookie."""
    if creds is not None and creds.scheme.lower() == "bearer":
        return creds.credentials
    token = request.cookies.get(config.AUTH_COOKIE)
    if not token:
        raise _unauthorized("לא מחובר/ת")
    # second CSRF layer on top of SameSite: a change made with the cookie must come from our own pages
    if request.method not in SAFE_METHODS and request.headers.get("sec-fetch-site", "same-origin") != "same-origin":
        raise HTTPException(403, "הבקשה נחסמה")
    return token


async def current_claims(request: Request, creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    token = _token_from(request, creds)
    try:
        claims = jwt.decode(token, config.JWT_SECRET, algorithms=[config.JWT_ALG],
                            options={"require": ["sub", "jti", "exp", "iat"]})
    except jwt.PyJWTError:
        raise _unauthorized() from None
    if await db.token_denylist.find_one({"jti": claims["jti"]}):
        raise _unauthorized()
    return claims


async def current_user(claims: dict = Depends(current_claims)) -> dict:
    user = await db.users.find_one({"_id": ObjectId(claims["sub"])})
    # token_version changes on password change -> older tokens are rejected
    if not user or user.get("token_version", 0) != claims.get("ver", 0):
        raise _unauthorized()
    user["_claims"] = claims
    return user

