"""HTTP, WebSocket and the custom LLM endpoint that Agora calls. Also serves the website."""
import asyncio
import hashlib
import hmac
import json
import logging
import os
import time
import uuid
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parents[1] / ".env.local")
load_dotenv(Path(__file__).parents[1] / ".env")

from fastapi import FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from .rooms import Hub, Room, nicknames  # noqa: E402
from .voice import PHONE_UID, PROJECTOR_UID, env_int  # noqa: E402

log = logging.getLogger("uvicorn.error")
hub: Hub


@asynccontextmanager
async def lifespan(app: FastAPI):
    global hub
    hub = app.state.hub = Hub()
    log.info("Voice %s, Claude %s", "ready" if hub.voice.configured else "off (typed play only)",
             "ready" if hub.claude.ready else "off (rules and written lines)")
    janitor = asyncio.create_task(hub.janitor())
    yield
    janitor.cancel()
    await hub.shutdown()


app = FastAPI(title="Lost in Saigon", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
origins = [o.strip().rstrip("/") for o in os.getenv("WEB_ORIGIN", "").split(",") if o.strip()]
if origins:
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
                       allow_headers=["Content-Type", "X-Room-Secret", "X-Mic-Key"])


# ---------- limits ----------

class Limiter:
    def __init__(self, count, seconds):
        self.count, self.seconds, self.hits = count, seconds, defaultdict(deque)

    def check(self, key):
        now, q = time.monotonic(), self.hits[key]
        while q and now - q[0] > self.seconds:
            q.popleft()
        if len(q) >= self.count:
            raise HTTPException(429, "Too many requests. Please wait a moment.")
        q.append(now)
        if len(self.hits) > 5000:
            for k in [k for k, v in self.hits.items() if not v or now - v[-1] > self.seconds]:
                del self.hits[k]


new_rooms = Limiter(env_int("ROOMS_PER_10_MIN", 20), 600)
lookups = Limiter(240, 60)
typed = Limiter(40, 60)


def client_ip(request: Request | WebSocket) -> str:
    h = request.headers
    ip = h.get("cf-connecting-ip") or h.get("x-forwarded-for", "").split(",")[0].strip()
    return ip or (request.client.host if request.client else "?")


def find(code: str, request) -> Room:
    lookups.check(client_ip(request))
    room = hub.get(code)
    if not room:
        raise HTTPException(404, "This room does not exist or has ended.")
    return room


def teacher(code: str, request, secret) -> Room:
    room = find(code, request)
    if not room.is_teacher(secret):
        raise HTTPException(403, "Only the teacher can do this.")
    room.touched = time.time()
    return room


# ---------- rooms ----------

class NewRoom(BaseModel):
    mode: str = Field(pattern="^(solo|class)$")
    clientId: str = Field(default="", max_length=64)


class Start(BaseModel):
    missionId: str
    nicknames: list[str] = Field(default_factory=list, max_length=200)


class Pause(BaseModel):
    paused: bool = True


class Rush(BaseModel):
    captainId: str


class TextTurn(BaseModel):
    text: str = Field(max_length=300)


class MicDecision(BaseModel):
    clientId: str = Field(max_length=64)
    approve: bool


class TokenFor(BaseModel):
    role: str = Field(pattern="^(mic|projector)$")


@app.get("/health")
async def health():
    return {"ok": True, "voice": hub.voice.configured, "claude": hub.claude.ready,
            "rooms": len(hub.rooms), "voiceMinutesToday": round(hub.voice.used_today() / 60, 1)}


@app.get("/city")
async def city():
    d = hub.city.data
    return {"nodes": d["nodes"], "streets": d["streets"],
            "missions": [{**{k: m[k] for k in ("id", "title", "level", "stops")}, "brief": d["briefs"].get(m["id"], "")}
                         for m in d["missions"]]}


@app.post("/rooms")
async def create_room(body: NewRoom, request: Request):
    new_rooms.check(client_ip(request))
    if len(hub.rooms) >= 500:
        raise HTTPException(503, "The game is full right now. Please try again soon.")
    room, secret = await hub.create(body.mode, body.clientId)
    if body.mode == "solo":
        await room.start("m0", ["You"])
    return {"code": room.code, "secret": secret}


@app.post("/rooms/{code}/start")
async def start(code: str, body: Start, request: Request, x_room_secret: str | None = Header(None)):
    room = teacher(code, request, x_room_secret)
    if body.missionId not in hub.city.missions:
        raise HTTPException(422, "Unknown mission.")
    names = ["You"] if room.mode == "solo" else nicknames(body.nicknames)
    if not names:
        raise HTTPException(422, "Add at least one nickname.")
    await room.start(body.missionId, names)
    return {"ok": True}


@app.post("/rooms/{code}/pause")
async def pause(code: str, body: Pause, request: Request, x_room_secret: str | None = Header(None)):
    await teacher(code, request, x_room_secret).pause(body.paused)
    return {"ok": True}


@app.post("/rooms/{code}/end")
async def end(code: str, request: Request, x_room_secret: str | None = Header(None)):
    await teacher(code, request, x_room_secret).end()
    return {"ok": True}


@app.post("/rooms/{code}/close")
async def close(code: str, request: Request, x_room_secret: str | None = Header(None)):
    """Ends the class and deletes everything we hold about it."""
    await hub.close(teacher(code, request, x_room_secret))
    return {"ok": True}


@app.post("/rooms/{code}/skip")
async def skip(code: str, request: Request, x_room_secret: str | None = Header(None)):
    await teacher(code, request, x_room_secret).skip()
    return {"ok": True}


@app.post("/rooms/{code}/undo")
async def undo(code: str, request: Request, x_room_secret: str | None = Header(None)):
    await teacher(code, request, x_room_secret).undo()
    return {"ok": True}


@app.post("/rooms/{code}/rush")
async def rush(code: str, body: Rush, request: Request, x_room_secret: str | None = Header(None)):
    why = await teacher(code, request, x_room_secret).start_rush(body.captainId)
    if why:
        raise HTTPException(409, why)
    return {"ok": True}


@app.post("/rooms/{code}/mic")
async def decide_mic(code: str, body: MicDecision, request: Request, x_room_secret: str | None = Header(None)):
    room = teacher(code, request, x_room_secret)
    if body.clientId not in room.mic["requests"]:
        raise HTTPException(404, "That phone is no longer waiting.")
    if body.approve:
        await room.mic_gone()
        room.give_mic(body.clientId)
    else:
        room.mic["requests"].pop(body.clientId, None)
    for ws, role in list(room.sockets.items()):
        if role == "mic":
            mine = getattr(ws.state, "client_id", "") == room.mic["client"]
            await room.send(ws, {"type": "mic.granted", "key": room.mic["key"]} if mine else {"type": "mic.denied"})
    await room.broadcast("room.snapshot")
    return {"ok": True}


@app.post("/rooms/{code}/interrupt")
async def interrupt(code: str, request: Request, x_room_secret: str | None = Header(None),
                    x_mic_key: str | None = Header(None)):
    room = find(code, request)
    if not (room.is_teacher(x_room_secret) or room.holds_mic(x_mic_key)):
        raise HTTPException(403, "Only the active phone can interrupt Ben.")
    await room.agent_call("interrupt")
    return {"ok": True}


@app.post("/rooms/{code}/text-turn")
async def text_turn(code: str, body: TextTurn, request: Request, x_room_secret: str | None = Header(None),
                    x_mic_key: str | None = Header(None)):
    room = find(code, request)
    if not (room.is_teacher(x_room_secret) or room.holds_mic(x_mic_key)):
        raise HTTPException(403, "Only the teacher or the active phone can speak to Ben.")
    typed.check(room.code)
    if not body.text.strip():
        raise HTTPException(422, "Type something for Ben.")
    if await room.turn(body.text, "typed") is None:
        raise HTTPException(409, "Ben is not listening right now.")
    return {"ok": True}


@app.post("/rooms/{code}/token")
async def token(code: str, body: TokenFor, request: Request, x_room_secret: str | None = Header(None),
                x_mic_key: str | None = Header(None)):
    room = find(code, request)
    if not hub.voice.configured:
        raise HTTPException(409, "Voice is not set up on this server.")
    if body.role == "mic":
        if not (room.holds_mic(x_mic_key) or (room.mode == "solo" and room.is_teacher(x_room_secret))):
            raise HTTPException(403, "This phone is not the active microphone.")
        return hub.voice.token(room.channel, PHONE_UID, publish=True)
    uid = PROJECTOR_UID + uuid.uuid4().int % 900
    return hub.voice.token(room.channel, uid, publish=False)


# ---------- live updates ----------

@app.websocket("/ws/{code}")
async def live(ws: WebSocket, code: str):
    await ws.accept()
    origin = (ws.headers.get("origin") or "").rstrip("/")
    if origins and origin and origin not in origins and origin.split("//")[-1] != ws.headers.get("host"):
        await ws.close(4403, "Unknown website.")
        return
    try:
        lookups.check(client_ip(ws))
        hello = await asyncio.wait_for(ws.receive_json(), 10)
    except Exception:
        await ws.close(4400, "Say hello first.")
        return
    if not isinstance(hello, dict):
        await ws.close(4400, "Say hello first.")
        return
    room, role, secret = hub.get(code), hello.get("role"), hello.get("secret")
    if not room:
        await ws.close(4404, "This room does not exist or has ended.")
        return
    is_teacher = isinstance(secret, str) and room.is_teacher(secret)
    if role not in ("teacher", "projector", "mic", "debug", "solo") or \
            (role in ("teacher", "debug", "solo") and not is_teacher):
        await ws.close(4403, "Only the teacher can open this page.")
        return
    client = str(hello.get("clientId") or uuid.uuid4().hex)[:64]
    ws.state.client_id = client
    welcome = {"type": "room.snapshot"}
    if role in ("mic", "solo"):
        key = hello.get("key")
        if role == "solo":
            room.give_mic(client)
        granted = role == "solo" or await room.join_mic(client, key if isinstance(key, str) else None)
        welcome["mic"] = {"granted": granted, "key": room.mic["key"] if granted else None}
    if is_teacher:
        welcome["teacher"] = room.private()
    if role == "debug":
        welcome["log"] = room.log
    room.sockets[ws] = role                              # after joining, so the welcome is the first message
    await room.send(ws, {**welcome, "seq": room.seq, "state": room.public()})
    if role in ("mic", "solo") and welcome["mic"]["granted"]:
        await room.broadcast("mic.state")

    def active():
        return role in ("mic", "solo") and room.mic["client"] == client

    try:
        while True:
            message = await ws.receive_json()
            kind = message.get("type") if isinstance(message, dict) else None
            if kind == "ping":
                await room.send(ws, {"type": "pong"})
            elif kind == "snapshot":
                await room.send(ws, {"type": "room.snapshot", "seq": room.seq, "state": room.public(),
                                     **({"teacher": room.private()} if is_teacher else {})})
            elif active() and kind == "mic.ready":
                await room.mic_ready()
            elif active() and kind == "voice.retry":
                await room.ensure_agent()
            elif active() and kind == "mic.press":
                await room.press()
            elif active() and kind == "mic.release":
                await room.release()
    except (WebSocketDisconnect, RuntimeError, ValueError):
        pass
    finally:
        room.sockets.pop(ws, None)
        room.mic["requests"].pop(client, None)
        still_here = any(getattr(s.state, "client_id", "") == client for s in room.sockets)
        if active() and not still_here:
            await room.mic_gone()


# ---------- the endpoint Agora calls instead of an LLM ----------

def words_of(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(p if isinstance(p, str) else str(p.get("text", "")) for p in content
                        if isinstance(p, (str, dict)))
    return ""


def turn_key(epoch: int, body: dict, last: dict) -> str:
    """Agora adds turn_id for custom LLMs. Without it, the whole chat so far identifies the turn."""
    for holder in (body, last, body.get("context") if isinstance(body.get("context"), dict) else {}):
        if holder.get("turn_id") is not None:
            return f"{epoch}:{holder['turn_id']}"
    chat = json.dumps(body["messages"], sort_keys=True, default=str)
    return f"{epoch}:h{hashlib.sha256(chat.encode()).hexdigest()[:16]}"


@app.post("/llm/{code}/{epoch}/chat/completions")
async def completions(code: str, epoch: int, request: Request, authorization: str | None = Header(None)):
    expected = f"Bearer {hub.voice.api_key}"
    if not hub.voice.api_key or not hmac.compare_digest((authorization or "").encode(), expected.encode()):
        raise HTTPException(401, "Bad key.")
    room = hub.get(code)
    if not room:
        raise HTTPException(404, "No such room.")
    if epoch != room.epoch:
        raise HTTPException(409, "This agent has been replaced.")
    try:
        body = await request.json()
        messages = [m for m in body["messages"] if isinstance(m, dict)]
    except (ValueError, KeyError, TypeError):
        raise HTTPException(400, "Expected an OpenAI-style chat request.")
    if body.get("stream") is False:
        raise HTTPException(400, "Only streaming is supported.")
    last = next((m for m in reversed(messages) if m.get("role") == "user"), None)
    transcript = words_of(last.get("content")).strip() if last else ""
    spoken = None
    if transcript:
        spoken = await room.turn(transcript, "voice", turn_key(epoch, body, last))
    return StreamingResponse(sse(spoken), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


async def sse(spoken):
    ident, created = f"chatcmpl-{uuid.uuid4().hex[:12]}", int(time.time())

    def chunk(delta, reason=None):
        return "data: " + json.dumps({
            "id": ident, "object": "chat.completion.chunk", "created": created, "model": "lost-in-saigon",
            "choices": [{"index": 0, "delta": delta, "finish_reason": reason}]}) + "\n\n"

    yield chunk({"role": "assistant", "content": ""})
    if spoken:
        first = True
        async for part in spoken:
            yield chunk({"content": part if first else " " + part})
            first = False
    yield chunk({}, "stop")
    yield "data: [DONE]\n\n"


# ---------- the website (static export of /web) ----------

SITE = Path(os.getenv("SITE_DIR") or Path(__file__).parents[2] / "web" / "out")


@app.exception_handler(404)
async def not_found(request: Request, exc):
    page = SITE / "404.html"
    if request.method == "GET" and "text/html" in request.headers.get("accept", "") and page.exists():
        return FileResponse(page, 404)
    return JSONResponse({"detail": getattr(exc, "detail", "Not found")}, 404)


@app.api_route("/{page}/{code}", methods=["GET", "HEAD"])
async def room_page(page: str, code: str):
    """/projector/ABCD and friends all use one exported page. The page reads the code from its address."""
    if page in ("projector", "mic", "teacher", "debug") and (SITE / f"{page}.html").exists():
        return FileResponse(SITE / f"{page}.html")
    target = (SITE / page / code).resolve()
    if target.is_relative_to(SITE.resolve()) and target.is_file():
        return FileResponse(target)
    raise HTTPException(404, "Not found")


@app.api_route("/{page}", methods=["GET", "HEAD"])
async def page(page: str):
    for name in (f"{page}.html", page):
        target = (SITE / name).resolve()
        if target.is_relative_to(SITE.resolve()) and target.is_file():
            return FileResponse(target)
    raise HTTPException(404, "Not found")


if SITE.exists():
    app.mount("/", StaticFiles(directory=SITE, html=True), name="site")
