"""Shared, transport-independent GID lookup. Never caches raw responses."""
from collections import OrderedDict, deque
from concurrent.futures import Future
from threading import Lock
from time import monotonic
import re

GID = re.compile(r"[0-9a-fA-F]{8}", re.ASCII)
UID = re.compile(r"r[A-Za-z0-9]{1,127}", re.ASCII)


class LookupError(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


def unavailable():
    return LookupError(502, "遊戲 ID 查詢暫時不可用。")


def public_profile(payload):
    if not isinstance(payload, dict):
        raise unavailable()
    for key in ("errorCode", "resultCode", "code"):
        if key in payload and payload[key] not in (None, 0, 200, "0", "200", "OK", "SUCCESS"):
            raise unavailable()
    if payload.get("error"):
        raise unavailable()
    result = payload.get("result")
    if not isinstance(result, dict) or "friendProfile" not in result:
        raise unavailable()
    p = result["friendProfile"]
    if p is None or p == {}:
        return None
    if not isinstance(p, dict) or not isinstance(p.get("uid"), str) or not UID.fullmatch(p["uid"]):
        raise unavailable()
    if not isinstance(p.get("availableName"), bool):
        raise unavailable()
    if not p["availableName"] or p.get("use") is False:
        return None
    name = p.get("displayName")
    if not isinstance(name, str) or not name.strip():
        raise unavailable()
    level = p.get("level")
    return {"uid": p["uid"], "name": name[:256], "level": level if type(level) is int and level >= 0 else None}


class GidLookup:
    def __init__(self, fetch, *, clock=monotonic):
        self.fetch = fetch
        self.clock = clock
        self.cache = OrderedDict()
        self.calls = deque()
        self.pending = {}
        self.lock = Lock()

    def lookup(self, query):
        if not isinstance(query, str) or not GID.fullmatch(query.strip()):
            raise LookupError(422, "遊戲 ID 格式不正確。")
        gid = query.strip().lower()
        with self.lock:
            now = self.clock()
            hit = self.cache.get(gid)
            if hit and hit[0] > now:
                self.cache.move_to_end(gid)
                return dict(hit[1]) if hit[1] is not None else None
            self.cache.pop(gid, None)
            pending = self.pending.get(gid)
            if pending is None:
                while self.calls and self.calls[0] <= now - 60:
                    self.calls.popleft()
                if len(self.calls) >= 30:
                    raise LookupError(429, "遊戲 ID 查詢過於頻繁。")
                self.calls.append(now)
                mine = self.pending[gid] = Future()
        # The upstream call runs outside the lock, so one slow lookup never blocks other
        # players or cached answers. Simultaneous lookups of one GID share a single call.
        if pending is not None:
            try:
                p = pending.result()
            except LookupError as e:
                raise LookupError(e.status, str(e)) from None
            return dict(p) if p is not None else None
        try:
            p = public_profile(self.fetch(gid))
        except LookupError as e:
            error = e
        except TimeoutError:
            error = LookupError(504, "遊戲 ID 查詢暫時不可用。")
        except Exception:
            error = unavailable()
        else:
            error = None
        with self.lock:
            self.pending.pop(gid, None)
            if error is None:
                self.cache[gid] = (self.clock() + (60 if p else 15), p)
                while len(self.cache) > 512:
                    self.cache.popitem(last=False)
        if error is not None:
            mine.set_exception(error)
            raise error from None
        mine.set_result(p)
        return dict(p) if p is not None else None

    def search(self, query, load_index):
        p = self.lookup(query)
        if p is None:
            return {"searchMode": "gid", "items": [], "count": 0}
        try:
            raw = load_index()["players"].get(p["uid"])
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            raise LookupError(503, "遊戲 ID 查詢暫時不可用。") from None
        found = isinstance(raw, dict)
        p.update(hasPvpRecord=found, guildName=raw.get("guildName", "") if found else "", tier=raw.get("tier", "") if found else "")
        return {"searchMode": "gid", "items": [p], "count": 1}
