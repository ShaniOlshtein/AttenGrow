"""Closing sessions whose browser disappeared (tab killed, battery died, no network)."""
from datetime import timedelta

from .. import config
from ..db import db
from ..utils import now


async def close_abandoned(user: dict) -> None:
    """End this user's sessions that have readings but no activity for SESSION_IDLE_MINUTES, so the plant that
    already grew is planted. Runs when the garden/history is read: no scheduler, works with any number of instances.
    The session ends at its last reading, not now."""
    cutoff = now() - timedelta(minutes=config.SESSION_IDLE_MINUTES)
    idle = {"$not": {"$gte": cutoff}}  # also matches null
    await db.sessions.update_many(
        {"user_id": user["_id"], "ended_at": None, "reading_count": {"$gt": 0},
         "last_reading_at": idle, "active_since": idle},
        [{"$set": {"ended_at": "$last_reading_at",
                   "average_score": {"$round": [{"$divide": ["$score_sum", "$reading_count"]}, 4]}}}])
