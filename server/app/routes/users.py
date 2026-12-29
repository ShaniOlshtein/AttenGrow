from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .. import config
from ..db import db
from ..schemas import DisplayName, Password, user_out
from ..security import clear_auth_cookie, current_claims, current_user, hash_password, verify_password
from ..utils import now

router = APIRouter(prefix="/users", tags=["users"])


class PatchMe(BaseModel):
    display_name: DisplayName


class PasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: Password


class DeleteIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)


async def confirm_password(user: dict, password: str) -> None:
    """Sensitive actions need the password, not just a logged-in page: a stolen session or an injected script
    doesn't know it. Guesses are limited like login (separate counter, so this can't lock the owner out of login)."""
    key = f"confirm:{user['_id']}"
    if await db.login_failures.count_documents({"key": key}) >= config.LOGIN_MAX_FAILURES:
        raise HTTPException(429, f"יותר מדי ניסיונות שגויים. נסו שוב בעוד {config.LOGIN_WINDOW_SEC // 60} דקות")
    if not await verify_password(password, user["password_hash"]):
        await db.login_failures.insert_one({"key": key, "created_at": now()})
        raise HTTPException(400, "הסיסמה הנוכחית שגויה")
    await db.login_failures.delete_many({"key": key})


@router.get("/me")
async def me(user: dict = Depends(current_user)):
    return user_out(user)


@router.patch("/me")
async def patch_me(body: PatchMe, user: dict = Depends(current_user)):
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"display_name": body.display_name}})
    user["display_name"] = body.display_name
    return user_out(user)


@router.post("/me/password", status_code=204)
async def change_password(body: PasswordIn, request: Request, user: dict = Depends(current_user)):
    await confirm_password(user, body.current_password)
    # bump token_version -> every previously issued token becomes invalid
    await db.users.update_one({"_id": user["_id"]},
                              {"$set": {"password_hash": await hash_password(body.new_password)},
                               "$inc": {"token_version": 1}})
    res = Response(status_code=204)
    clear_auth_cookie(request, res)
    return res


@router.post("/me/delete", status_code=204)  # used by the site: some proxies drop the body of a DELETE request
@router.delete("/me", status_code=204)
async def delete_me(body: DeleteIn, request: Request, user: dict = Depends(current_user),
                    claims: dict = Depends(current_claims)):
    await confirm_password(user, body.current_password)
    uid = user["_id"]
    # Denylist the active token immediately so it cannot be reused after deletion.
    exp = datetime.fromtimestamp(claims["exp"], tz=UTC)
    await db.token_denylist.update_one(
        {"jti": claims["jti"]},
        {"$setOnInsert": {"jti": claims["jti"], "expires_at": exp}},
        upsert=True,
    )
    for coll in ("readings", "sessions", "content"):
        await db[coll].delete_many({"user_id": uid})
    await db.rooms.update_many({"members.user_id": uid}, {"$pull": {"members": {"user_id": uid}}})
    await db.shared_plants.update_many({"user_ids": uid}, {"$pull": {"user_ids": uid}})
    await db.users.delete_one({"_id": uid})
    res = Response(status_code=204)
    clear_auth_cookie(request, res)
    return res
