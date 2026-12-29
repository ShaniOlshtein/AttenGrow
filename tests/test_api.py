"""API tests against the running stack: BASE_URL=http://localhost:3000 pytest tests/"""
import os
import uuid

import requests

BASE = os.getenv("BASE_URL", "http://localhost:3000")
YT = "https://www.youtube.com/watch?v=aqz-KE-bpKQ"


def new_user(password="Secret123!"):
    email = f"t_{uuid.uuid4().hex[:10]}@Example.com"
    r = requests.post(f"{BASE}/api/auth/register", json={"email": email, "password": password, "display_name": "בודק"})
    assert r.status_code == 201, r.text
    assert set(r.json()) >= {"id", "email", "display_name"} and "password" not in r.text
    tok = requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": password}).json()
    assert tok["token_type"] == "bearer" and tok["expires_in"] == 3600
    return email, {"Authorization": f"Bearer {tok['access_token']}"}


def test_health():
    r = requests.get(f"{BASE}/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}


def test_register_errors():
    email, _ = new_user()
    r = requests.post(f"{BASE}/api/auth/register", json={"email": email.upper(), "password": "Secret123!", "display_name": "x"})
    assert r.status_code == 409 and isinstance(r.json()["detail"], str)
    r = requests.post(f"{BASE}/api/auth/register", json={"email": "a@b.co", "password": "short", "display_name": "x"})
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)
    r = requests.post(f"{BASE}/api/auth/register", json={"email": "nope", "password": "longenough", "display_name": "x"})
    assert r.status_code == 422


def test_login_wrong_and_rate_limit():
    email, _ = new_user()
    for _ in range(5):
        assert requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": "wrongpass"}).status_code == 401
    assert requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": "wrongpass"}).status_code == 429


def test_me_logout_and_auth_required():
    _, h = new_user()
    assert requests.get(f"{BASE}/api/users/me").status_code == 401
    me = requests.get(f"{BASE}/api/users/me", headers=h).json()
    assert me["display_name"] == "בודק" and "created_at" in me
    assert requests.patch(f"{BASE}/api/users/me", json={"display_name": "חדש"}, headers=h).json()["display_name"] == "חדש"
    assert requests.post(f"{BASE}/api/auth/logout", headers=h).status_code == 204
    assert requests.get(f"{BASE}/api/users/me", headers=h).status_code == 401


def test_password_change_invalidates_old_tokens():
    email, h = new_user()
    r = requests.post(f"{BASE}/api/users/me/password", json={"current_password": "bad", "new_password": "NewSecret123"}, headers=h)
    assert r.status_code == 400
    r = requests.post(f"{BASE}/api/users/me/password", json={"current_password": "Secret123!", "new_password": "NewSecret123"}, headers=h)
    assert r.status_code == 204
    assert requests.get(f"{BASE}/api/users/me", headers=h).status_code == 401
    assert requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": "NewSecret123"}).status_code == 200


def test_content_crud_and_isolation():
    _, a = new_user()
    _, b = new_user()
    r = requests.post(f"{BASE}/api/content", json={"type": "youtube", "title": "סרטון", "source": YT, "bed": "מדע"}, headers=a)
    assert r.status_code == 201 and r.json()["youtube_id"] == "aqz-KE-bpKQ"
    cid = r.json()["id"]
    assert requests.post(f"{BASE}/api/content", json={"type": "youtube", "title": "x", "source": "https://evil.com/x"}, headers=a).status_code == 422
    assert requests.post(f"{BASE}/api/content", json={"type": "web", "title": "x", "source": "javascript:alert(1)"}, headers=a).status_code == 422
    assert requests.post(f"{BASE}/api/content", json={"type": "text", "title": "t", "source": "שלום עולם"}, headers=a).status_code == 201
    assert len(requests.get(f"{BASE}/api/content", headers=a).json()) == 2
    assert requests.get(f"{BASE}/api/content", headers=b).json() == []
    assert requests.get(f"{BASE}/api/content/{cid}", headers=b).status_code == 404
    assert requests.delete(f"{BASE}/api/content/{cid}", headers=b).status_code == 404
    assert requests.get(f"{BASE}/api/content/not-an-id", headers=a).status_code == 404
    assert requests.delete(f"{BASE}/api/content/{cid}", headers=a).status_code == 204
    assert requests.get(f"{BASE}/api/content/{cid}", headers=a).status_code == 404


def test_sessions_flow():
    _, a = new_user()
    _, b = new_user()
    cid = requests.post(f"{BASE}/api/content", json={"type": "text", "title": "קריאה", "source": "abc"}, headers=a).json()["id"]
    s = requests.post(f"{BASE}/api/sessions", json={"content_id": cid}, headers=a)
    assert s.status_code == 201
    sid = s.json()["id"]
    assert requests.post(f"{BASE}/api/sessions", json={"content_id": cid}, headers=b).status_code == 404
    for sc in (0.2, 0.8):
        assert requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 3, "score": sc}, headers=a).status_code == 201
    assert requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 3, "score": 1.5}, headers=a).status_code == 422
    assert requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 3, "score": 0.5}, headers=b).status_code == 404
    end = requests.post(f"{BASE}/api/sessions/{sid}/end", headers=a).json()
    assert end["reading_count"] == 2 and abs(end["average_score"] - 0.5) < 1e-6 and end["ended_at"]
    assert requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 3, "score": 0.5}, headers=a).status_code == 409
    lst = requests.get(f"{BASE}/api/sessions", headers=a).json()
    assert lst[0]["content_title"] == "קריאה" and lst[0]["average_score"] == 0.5
    one = requests.get(f"{BASE}/api/sessions/{sid}", headers=a).json()
    assert len(one["readings"]) == 2
    assert requests.get(f"{BASE}/api/sessions/{sid}", headers=b).status_code == 404


def test_delete_account():
    email, h = new_user()
    requests.post(f"{BASE}/api/content", json={"type": "text", "title": "t", "source": "x"}, headers=h)
    assert requests.delete(f"{BASE}/api/users/me", headers=h).status_code == 422  # the password is required
    assert requests.post(f"{BASE}/api/users/me/delete", json={"current_password": "wrong"}, headers=h).status_code == 400
    assert len(requests.get(f"{BASE}/api/content", headers=h).json()) == 1  # nothing was deleted
    assert requests.post(f"{BASE}/api/users/me/delete", json={"current_password": "Secret123!"}, headers=h).status_code == 204
    assert requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": "Secret123!"}).status_code == 401


def test_password_confirmation_is_rate_limited_without_locking_login():
    email, h = new_user()
    url = f"{BASE}/api/users/me/delete"
    for _ in range(5):
        assert requests.post(url, json={"current_password": "wrong"}, headers=h).status_code == 400
    assert requests.post(url, json={"current_password": "Secret123!"}, headers=h).status_code == 429
    assert requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": "Secret123!"}).status_code == 200


def test_delete_account_removes_room_membership():
    _, a = new_user()
    _, b = new_user()
    code = requests.post(f"{BASE}/api/rooms", json={}, headers=a).json()["code"]
    requests.post(f"{BASE}/api/rooms/{code}/join", json={"consent": True}, headers=b)
    sid = requests.post(f"{BASE}/api/sessions", json={"content_id": _session(b), "room_code": code}, headers=b).json()["id"]
    requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 1, "score": 0.9}, headers=b)
    assert len(requests.get(f"{BASE}/api/rooms/{code}", headers=a).json()["members"]) == 2
    assert requests.delete(f"{BASE}/api/users/me", json={"current_password": "Secret123!"}, headers=b).status_code == 204
    assert len(requests.get(f"{BASE}/api/rooms/{code}", headers=a).json()["members"]) == 1


def test_pause_resume_gate_readings():
    _, h = new_user()
    sid = requests.post(f"{BASE}/api/sessions", json={"content_id": _session(h), "playing": False}, headers=h).json()["id"]
    reading = {"position": 1, "score": 0.9}
    assert requests.post(f"{BASE}/api/sessions/{sid}/readings", json=reading, headers=h).status_code == 409
    assert requests.post(f"{BASE}/api/sessions/{sid}/resume", headers=h).json() == {"id": sid, "playing": True}
    assert requests.post(f"{BASE}/api/sessions/{sid}/resume", headers=h).status_code == 200  # idempotent
    assert requests.post(f"{BASE}/api/sessions/{sid}/readings", json=reading, headers=h).status_code == 201
    assert requests.post(f"{BASE}/api/sessions/{sid}/pause", headers=h).status_code == 200
    assert requests.post(f"{BASE}/api/sessions/{sid}/readings", json=reading, headers=h).status_code == 409
    requests.post(f"{BASE}/api/sessions/{sid}/end", headers=h)
    for action in ("pause", "resume"):
        assert requests.post(f"{BASE}/api/sessions/{sid}/{action}", headers=h).status_code == 409
    assert requests.post(f"{BASE}/api/sessions/not-an-id/pause", headers=h).status_code == 404


def test_error_codes_distinguish_ended_from_paused():
    _, h = new_user()
    sid = requests.post(f"{BASE}/api/sessions", json={"content_id": _session(h), "playing": False}, headers=h).json()["id"]
    r = requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 1, "score": 0.9}, headers=h)
    assert r.status_code == 409 and r.headers.get("X-Error-Code") == "session_paused"
    requests.post(f"{BASE}/api/sessions/{sid}/end", headers=h)
    r = requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 1, "score": 0.9}, headers=h)
    assert r.status_code == 409 and r.headers.get("X-Error-Code") == "session_ended"
    assert set(r.json()) == {"detail"}


def test_rate_limit_not_bypassed_by_forwarded_for():
    email, _ = new_user()
    for i in range(5):
        requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": "wrongpass"}, headers={"X-Forwarded-For": f"10.0.0.{i}"})
    r = requests.post(f"{BASE}/api/auth/login", json={"email": email, "password": "wrongpass"}, headers={"X-Forwarded-For": "10.9.9.9"})
    assert r.status_code == 429


def test_validation_messages_are_hebrew():
    r = requests.post(f"{BASE}/api/auth/register", json={"email": "a@b.co", "password": "short", "display_name": "x"})
    detail = r.json()["detail"]
    assert r.status_code == 422 and "8" in detail and not any("a" <= ch.lower() <= "z" for ch in detail), detail


def test_room_with_invalid_session_is_not_created():
    _, h = new_user()
    assert requests.post(f"{BASE}/api/rooms", json={"session_id": "nope"}, headers=h).status_code == 404


def test_chosen_seed_is_saved_and_shared():
    _, h = new_user()
    cid = requests.post(f"{BASE}/api/content", json={"type": "text", "title": "זרע", "source": "טקסט"}, headers=h).json()
    assert cid["species"] == "lotus"  # recommended for text
    body = {"content_id": cid["id"]}
    assert requests.post(f"{BASE}/api/sessions", json={**body, "species": "cactus"}, headers=h).status_code == 422
    code = requests.post(f"{BASE}/api/rooms", headers=h).json()["code"]
    sid = requests.post(f"{BASE}/api/sessions", json={**body, "species": "tulip", "room_code": code}, headers=h).json()["id"]
    room = requests.post(f"{BASE}/api/rooms/{code}/presence", json={"state": "active", "session_id": sid}, headers=h).json()
    assert room["members"][0]["species"] == "tulip"  # before any reading
    assert requests.post(f"{BASE}/api/sessions/{sid}/end", headers=h).json()["species"] == "tulip"
    plain = requests.post(f"{BASE}/api/sessions", json=body, headers=h).json()["id"]
    assert requests.post(f"{BASE}/api/sessions/{plain}/end", headers=h).json()["species"] == "lotus"
    garden = requests.get(f"{BASE}/api/garden", headers=h).json()
    assert {p["session_id"]: p["species"] for b in garden["beds"] for p in b["plants"]} == {sid: "tulip", plain: "lotus"}


def test_growth_garden_journal_badges():
    import time
    _, h = new_user()
    cid = requests.post(f"{BASE}/api/content", json={"type": "youtube", "title": "גדילה", "source": YT, "bed": "מדע"}, headers=h).json()["id"]
    sid = requests.post(f"{BASE}/api/sessions", json={"content_id": cid}, headers=h).json()["id"]
    last = None
    for sc in (0.9, 0.9, 0.2, 0.9):
        time.sleep(1.1)
        last = requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 1, "score": sc, "attention": [0.01] * 100}, headers=h).json()
    assert {"level", "stage", "blooms", "focused_seconds"} <= set(last)
    assert 2.5 < last["focused_seconds"] < 4.5  # the 0.2 reading did not count as focus
    end = requests.post(f"{BASE}/api/sessions/{sid}/end", headers=h).json()
    assert end["species"] == "sunflower"
    g = requests.get(f"{BASE}/api/garden", headers=h).json()
    assert g["total_plants"] == 1 and g["beds"][0]["name"] == "מדע" and g["beds"][0]["plants"][0]["session_id"] == sid
    j = requests.get(f"{BASE}/api/journal?tz_offset=-120", headers=h).json()
    assert len(j["minutes_by_day"]) == 14 and j["by_bed"][0]["name"] == "מדע" and j["tips"]
    assert len(j["attention_strips"][0]["weights"]) == 100
    b = requests.get(f"{BASE}/api/badges", headers=h).json()
    assert b["season"]["name"] and any(x["id"] == "first_seed" and x["earned"] for x in b["badges"])
    assert requests.get(f"{BASE}/api/garden").status_code == 401


def _session(h, title="חדר"):
    cid = requests.post(f"{BASE}/api/content", json={"type": "text", "title": title, "source": "abc"}, headers=h).json()["id"]
    return cid


def test_rooms_membership_status_cheer_and_limits():
    _, a = new_user()
    _, b = new_user()
    _, c = new_user()
    room = requests.post(f"{BASE}/api/rooms", json={}, headers=a)
    assert room.status_code == 201
    code = room.json()["code"]
    assert len(code) == 6 and room.json()["link"] == f"/room/{code}"
    # not a member -> 404 everywhere
    assert requests.get(f"{BASE}/api/rooms/{code}", headers=b).status_code == 404
    assert requests.post(f"{BASE}/api/rooms/{code}/cheer", headers=c).status_code == 404
    assert requests.post(f"{BASE}/api/sessions", json={"content_id": _session(c), "room_code": code}, headers=c).status_code == 404
    assert requests.post(f"{BASE}/api/rooms/{code}/join", json={}, headers=b).status_code == 422  # consent required
    assert requests.post(f"{BASE}/api/rooms/ZZZZZZ/join", json={"consent": True}, headers=b).status_code == 404
    assert requests.post(f"{BASE}/api/rooms/{code.lower()}/join", json={"consent": True}, headers=b).status_code == 200
    # B studies inside the room; the server updates B's member state from readings
    sid = requests.post(f"{BASE}/api/sessions", json={"content_id": _session(b), "room_code": code}, headers=b).json()["id"]
    requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 1, "score": 0.2}, headers=b)
    view = requests.get(f"{BASE}/api/rooms/{code}", headers=a).json()
    mb = [m for m in view["members"] if not m["is_me"]][0]
    assert mb["status"] == "needs_cheer" and mb["last_score"] == 0.2 and set(mb) >= {"display_name", "stage", "updated_at"}
    assert "user_id" not in str(view) and "email" not in str(view)
    requests.post(f"{BASE}/api/rooms/{code}/presence", json={"state": "break"}, headers=b)
    assert [m for m in requests.get(f"{BASE}/api/rooms/{code}", headers=a).json()["members"] if not m["is_me"]][0]["status"] == "break"
    # cheer from A reaches B only
    assert requests.post(f"{BASE}/api/rooms/{code}/cheer", headers=a).json()["sent"] == 1
    assert requests.post(f"{BASE}/api/rooms/{code}/cheer", headers=a).status_code == 429
    assert len(requests.get(f"{BASE}/api/rooms/{code}", headers=b).json()["cheers"]) == 1
    assert requests.get(f"{BASE}/api/rooms/{code}", headers=a).json()["cheers"] == []
    # max 4 members
    for _ in range(2):
        _, x = new_user()
        assert requests.post(f"{BASE}/api/rooms/{code}/join", json={"consent": True}, headers=x).status_code == 200
    assert requests.post(f"{BASE}/api/rooms/{code}/join", json={"consent": True}, headers=c).status_code == 409
    # leave
    assert requests.post(f"{BASE}/api/rooms/{code}/leave", headers=b).status_code == 204
    assert requests.get(f"{BASE}/api/rooms/{code}", headers=b).status_code == 404


def test_shared_bloom_when_fast_growth():
    """Needs the server started with BLOOM_STEP_SECONDS=0.3 (full bloom after ~3.6 focused seconds)."""
    import time
    import pytest
    if os.getenv("BLOOM_FAST") != "1":
        pytest.skip("run with BLOOM_FAST=1 against a server with BLOOM_STEP_SECONDS=0.3")
    _, a = new_user()
    _, b = new_user()
    code = requests.post(f"{BASE}/api/rooms", json={}, headers=a).json()["code"]
    requests.post(f"{BASE}/api/rooms/{code}/join", json={"consent": True}, headers=b)
    sids = [requests.post(f"{BASE}/api/sessions", json={"content_id": _session(h), "room_code": code}, headers=h).json()["id"] for h in (a, b)]
    for _ in range(5):
        time.sleep(1.0)
        for h, sid in zip((a, b), sids):
            r = requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 1, "score": 0.95}, headers=h).json()
    assert r["stage"] == "flower" and r["blooms"] >= 1
    assert requests.get(f"{BASE}/api/rooms/{code}", headers=a).json()["shared_bloom"] is True
    for h in (a, b):
        assert len(requests.get(f"{BASE}/api/garden", headers=h).json()["shared_plants"]) == 1
        assert any(x["id"] == "bloomed_together" and x["earned"] for x in requests.get(f"{BASE}/api/badges", headers=h).json()["badges"])


def _browser():
    """A client that, like the browser, only holds the login cookie."""
    email, _ = new_user()
    b = requests.Session()
    r = b.post(f"{BASE}/api/auth/login", json={"email": email, "password": "Secret123!"})
    return b, r


def test_login_cookie_is_httponly_and_works():
    b, r = _browser()
    cookie = r.headers["Set-Cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/api" in cookie
    assert b.get(f"{BASE}/api/users/me").status_code == 200
    token = b.cookies.get("bloom_session")
    assert b.post(f"{BASE}/api/auth/logout").status_code == 204
    assert not b.cookies.get("bloom_session")
    assert requests.get(f"{BASE}/api/users/me", cookies={"bloom_session": token}).status_code == 401  # denylisted too


def test_cookie_requests_from_other_sites_are_blocked():
    b, _ = _browser()
    for site in ("cross-site", "same-site"):
        assert b.post(f"{BASE}/api/auth/logout", headers={"Sec-Fetch-Site": site}).status_code == 403
    assert b.get(f"{BASE}/api/users/me").status_code == 200  # still logged in
    assert b.post(f"{BASE}/api/auth/logout", headers={"Sec-Fetch-Site": "same-origin"}).status_code == 204


def test_https_gets_hsts_and_secure_cookie_http_does_not():
    direct = os.getenv("SERVER_URL", "http://localhost:8000")  # as behind the Load Balancer, without nginx
    https = {"X-Forwarded-Proto": "https"}
    assert requests.get(f"{direct}/health", headers=https).headers["Strict-Transport-Security"].startswith("max-age=31536000")
    assert "Strict-Transport-Security" not in requests.get(f"{direct}/health").headers
    assert requests.get(f"{BASE}/", headers=https).headers["Strict-Transport-Security"].startswith("max-age=31536000")
    assert "Strict-Transport-Security" not in requests.get(f"{BASE}/").headers
    email, _ = new_user()
    login = {"email": email, "password": "Secret123!"}
    assert "secure" in requests.post(f"{direct}/api/auth/login", json=login, headers=https).headers["Set-Cookie"].lower()
    assert "secure" not in requests.post(f"{direct}/api/auth/login", json=login).headers["Set-Cookie"].lower()


def test_abandoned_session_is_planted():
    """A browser that vanished without /end. Needs MONGO_URL (direct DB access) to move the session into the past."""
    from datetime import datetime, timedelta, timezone

    import pytest
    if not os.getenv("MONGO_URL"):
        pytest.skip("set MONGO_URL to the test stack's database")
    from bson import ObjectId
    from pymongo import MongoClient
    db = MongoClient(os.environ["MONGO_URL"])["focusflow"]
    _, h = new_user()
    cid = _session(h, "ננטש")

    def open_session(minutes_ago, readings=2, paused=False):
        sid = requests.post(f"{BASE}/api/sessions", json={"content_id": cid}, headers=h).json()["id"]
        for sc in (0.6, 0.9)[:readings]:
            requests.post(f"{BASE}/api/sessions/{sid}/readings", json={"position": 1, "score": sc}, headers=h)
        t = (datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)).replace(microsecond=0)
        db.sessions.update_one({"_id": ObjectId(sid)}, {"$set": {
            "started_at": t - timedelta(minutes=5), "last_reading_at": t if readings else None, "active_since": None if paused else t}})
        return sid, t.isoformat().replace("+00:00", "Z")

    old, old_t = open_session(45)
    old_paused, _ = open_session(45, paused=True)
    late, late_t = open_session(45)
    recent, _ = open_session(10)
    empty, _ = open_session(45, readings=0)
    # the late "end" of a browser that came back online keeps the real end time
    assert requests.post(f"{BASE}/api/sessions/{late}/end", headers=h).json()["ended_at"] == late_t
    plants = [p for b in requests.get(f"{BASE}/api/garden", headers=h).json()["beds"] for p in b["plants"]]
    assert {p["session_id"] for p in plants} == {old, old_paused, late}
    s = {x["id"]: x for x in requests.get(f"{BASE}/api/sessions", headers=h).json()}
    assert s[old]["ended_at"] == old_t and s[old]["average_score"] == 0.75
    assert s[recent]["ended_at"] is None and s[empty]["ended_at"] is None
