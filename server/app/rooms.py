"""One room: its state, the turn pipeline, Rush Hour and the voice agent's life.

Order of a turn: words -> steps (parser) -> engine -> broadcast -> Ben's line.
The engine is the only thing that moves Ben.
"""
import asyncio
import copy
import hashlib
import hmac
import logging
import re
import secrets
import time

from . import ben, engine
from .city import load_city
from .llm import Claude
from .parser import INJECTION, normalise, parse_direction_offline, parse_rules, result, score_local_offline
from .voice import Voice, env_int

log = logging.getLogger("uvicorn.error")

CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ"        # no vowels, so no accidental words
RETRY = {"blocked", "not_ahead", "unclear", "needs_directions", "off_topic"}
MISHEARD = {"not_ahead", "unclear", "needs_directions"}
STARTER_AFTER, PASS_AFTER = 2, 4
MAX_STUDENTS = 60
ROOM_TTL = 2 * 3600
RUSH_SECONDS = 45
LOCK_TIMEOUT = 40
START_TIMEOUT = 8
QUIET_VOICE_SECONDS = 180
NO_SPEECH_SECONDS = 8
STARTER_DIRECTION = "Turn ___.   /   Go straight for ___ blocks."


def hashed(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def nicknames(raw) -> list[str]:
    """Clean, unique first names. Letters, digits, spaces, - and ' only."""
    out, seen = [], set()
    for name in raw:
        name = re.sub(r"[^\w\s'\-]", "", str(name), flags=re.UNICODE).replace("_", " ")
        name = re.sub(r"\s+", " ", name).strip()[:20]
        if not name:
            continue
        base, n = name, 2
        while name.lower() in seen:
            name = f"{base} {n}"; n += 1
        seen.add(name.lower())
        out.append(name)
    return out[:MAX_STUDENTS]


class Spoken:
    """Ben's answer to one turn. It can be read more than once, so a repeated request gets the same line."""

    def __init__(self):
        self.parts: list[str] = []
        self.done = False
        self._changed = asyncio.Condition()

    async def add(self, text):
        async with self._changed:
            self.parts.append(text); self._changed.notify_all()

    async def finish(self):
        async with self._changed:
            self.done = True; self._changed.notify_all()

    async def __aiter__(self):
        i = 0
        while True:
            async with self._changed:
                await self._changed.wait_for(lambda: len(self.parts) > i or self.done)
                fresh = self.parts[i:]
                i += len(fresh)
                done = self.done
            for part in fresh:
                yield part
            if done and i >= len(self.parts):
                return

    @property
    def text(self):
        return " ".join(self.parts)


class Room:
    def __init__(self, hub: "Hub", code: str, mode: str, secret: str, client_id: str):
        self.hub, self.code, self.mode, self.client_id = hub, code, mode, client_id
        self.secret_hash = hashed(secret)
        self.channel = f"saigon-{code}-{secrets.token_hex(6)}"
        self.phase = "lobby"
        self.touched = time.time()
        self.lock = asyncio.Lock()
        self.sockets: dict = {}                   # websocket -> role
        self.seq = 0
        self.log: list[dict] = []
        self.notice = ""
        # game
        self.mission_id = "m0" if mode == "solo" else "m1"
        self.students: list[dict] = []
        self.g: dict = {}                         # everything undo must restore
        self.history: list[dict] = []
        self.last_move = None
        self.last_line = None
        # turns
        self.turns: dict[str, Spoken] = {}
        self.press_id = 0
        self.settled_press = 0
        self.last_speaker = None
        self.released_at = None
        # microphone
        self.mic = {"state": "idle", "client": None, "key": None, "connected": False, "ready": False,
                    "gone_at": None, "requests": {}}
        self._mic_timer = None
        # voice agent
        self.epoch = 0
        self.agent = {"status": "off", "reason": "", "session": None, "name": None}
        self.greeted = False
        self.voice_seconds = 0.0
        self.voice_started = None
        self.last_voice_use = 0.0
        self.misses = 0
        # rush hour
        self.rush = {"status": "off", "captain": None, "locked": False, "ends": 0.0, "used": []}
        self._rush_timer = None
        self.reset_game([])

    # ---------- small helpers ----------

    @property
    def city(self):
        return self.hub.city

    @property
    def mission(self):
        return self.city.missions[self.mission_id]

    def is_teacher(self, secret: str | None) -> bool:
        return bool(secret) and hmac.compare_digest(hashed(secret), self.secret_hash)

    def holds_mic(self, key: str | None) -> bool:
        return bool(key and self.mic["key"]) and hmac.compare_digest(key, self.mic["key"])

    @property
    def max_steps(self) -> int:
        return 3 if self.mode == "solo" or self.phase == "rush" else 1

    @property
    def goal(self) -> str:
        return self.mission["stops"][min(self.g["stop"], len(self.mission["stops"]) - 1)]

    @property
    def challenge(self) -> dict:
        items = self.city.data["challenges"][self.city.landmark(self.goal)]
        return items[(2 - self.g["local_left"]) % len(items)]

    def student(self, offset=0):
        if not self.students:
            return None
        return self.students[(self.g["turn"] + offset) % len(self.students)]

    def speaker(self):
        if self.phase == "rush":
            return self.rush["captain"]
        return self.student()

    @property
    def task_text(self) -> str:
        if self.g["task"] == "local":
            return self.challenge["ask"]
        return f"How do I get to {self.city.landmark(self.goal)}?"

    # ---------- state the browsers see ----------

    def public(self) -> dict:
        d, who = self.city.data, lambda s: s and {k: s[k] for k in ("id", "nickname", "team")}
        g = self.g
        now = time.time()
        starter = None
        if g["retries"] >= STARTER_AFTER:
            starter = self.challenge["starter"] if g["task"] == "local" else STARTER_DIRECTION
        counted = {s["id"]: g["stats"][s["id"]] for s in self.students}
        return {
            "code": self.code, "mode": self.mode, "phase": self.phase,
            "mission": {"id": self.mission_id, "title": self.mission["title"], "level": self.mission["level"],
                        "brief": d["briefs"].get(self.mission_id, ""), "stops": self.mission["stops"],
                        "blocked": self.mission["blocked"], "start": self.mission["start"]},
            "stopIndex": g["stop"],
            "task": {"type": g["task"], "text": self.task_text, "goal": self.goal,
                     "landmark": self.city.landmark(self.goal), "starter": starter,
                     "localLeft": g["local_left"]},
            "ben": {"node": g["node"], "heading": g["heading"]},
            "current": who(self.speaker()), "next": who(self.student(1)) if len(self.students) > 1 else None,
            "retries": g["retries"], "scores": g["scores"],
            "spoken": sum(1 for s in counted.values() if s["turns"]), "total": len(self.students),
            "agent": {"status": self.agent["status"], "reason": self.agent["reason"]},
            "voice": {"available": self.hub.voice.configured, "secondsLeft": self.voice_left()},
            "mic": {"state": self.mic["state"], "connected": self.mic["connected"]},
            "rush": {"status": self.rush["status"], "captain": who(self.rush["captain"]),
                     "locked": self.rush["locked"], "used": self.rush["used"],
                     "secondsLeft": max(0, round(self.rush["ends"] - now)) if self.rush["status"] == "live" else None},
            "lastMove": self.last_move, "lastLine": self.last_line, "notice": self.notice,
        }

    def private(self) -> dict:
        """Only for the teacher."""
        stats = self.g["stats"]
        return {
            "students": [{**s, **stats[s["id"]]} for s in self.students],
            "reteach": self.g["reteach"], "canUndo": bool(self.history),
            "micRequests": list(self.mic["requests"]),
        }

    def voice_left(self):
        if self.mode != "solo":
            return None
        used = self.voice_seconds + (time.time() - self.voice_started if self.voice_started else 0)
        return max(0, round(self.hub.solo_seconds - used))

    async def send(self, ws, message):
        try:
            await asyncio.wait_for(ws.send_json(message), 5)
        except Exception:                                # too slow or gone: drop it, the browser reconnects
            self.sockets.pop(ws, None)
            self.hub.spawn(self._hang_up(ws))

    @staticmethod
    async def _hang_up(ws):
        try:
            await ws.close()
        except Exception:
            pass

    async def broadcast(self, kind: str, **payload):
        self.seq += 1
        base = {"type": kind, "seq": self.seq, **payload, "state": self.public()}
        jobs = []
        for ws, role in list(self.sockets.items()):
            message = {**base, "teacher": self.private()} if role in ("teacher", "solo") else base
            jobs.append(self.send(ws, message))
        if jobs:
            await asyncio.gather(*jobs)

    async def record(self, entry: dict):
        entry = {"at": time.time(), **entry}
        self.log.append(entry)
        del self.log[:-100]
        for ws, role in list(self.sockets.items()):
            if role == "debug":
                await self.send(ws, {"type": "debug.turn", "entry": entry})

    # ---------- game ----------

    def reset_game(self, names):
        m = self.mission
        self.students = [{"id": f"s{i + 1}", "nickname": n, "team": "AB"[i % 2]} for i, n in enumerate(names)]
        self.g = {
            "node": m["start"], "heading": m["heading"], "stop": 0, "task": "direction", "local_left": 0,
            "turn": 0, "retries": 0, "scores": {"A": 0, "B": 0}, "reteach": [], "heard": "",
            "stats": {s["id"]: {"turns": 0, "firstTry": 0, "points": 0} for s in self.students},
        }
        self.history = []
        self.turns = {}
        self.last_move = self.last_line = None
        self.last_speaker = None
        self.settled_press = self.press_id
        self.notice = ""
        self.rush.update(status="off", captain=None, locked=False, ends=0.0, used=[])

    async def start(self, mission_id: str, names: list[str]):
        await self.cancel_rush()
        await self.stop_agent()
        self.mission_id = mission_id
        self.reset_game(names)
        self.phase = "playing"
        self.greeted = False
        await self.broadcast("task.changed")
        if self.mic["ready"]:
            self.hub.spawn(self.ensure_agent())
        else:
            self.greeted = True
            await self.say(ben.GREETING)

    async def pause(self, paused: bool):
        if paused and self.phase in ("playing", "rush"):
            await self.cancel_rush()
            self.phase = "paused"
            await self.stop_agent()
        elif not paused and self.phase == "paused":
            self.phase = "playing"
            self.hub.spawn(self.ensure_agent())
        await self.set_mic("idle")
        await self.broadcast("room.snapshot")

    async def end(self):
        await self.cancel_rush()
        self.phase = "done"
        await self.stop_agent()
        await self.broadcast("room.snapshot")

    def remember(self):
        self.history.append(copy.deepcopy(self.g))
        del self.history[:-100]

    async def undo(self):
        async with self.lock:
            if not self.history or self.phase not in ("playing", "rush", "done"):
                return
            stray = self.phase == "rush"
            self.g = self.history.pop()
            self.last_move = self.last_speaker = None
            if self.phase == "done":
                self.phase = "playing"
                self.hub.spawn(self.ensure_agent())
        await self.broadcast("speaker.changed")
        if stray:
            await self.say(ben.fallback("stray"))

    async def skip(self):
        async with self.lock:
            if self.phase != "playing" or not self.students:
                return
            self.remember()
            self.note_reteach("")
            self.next_student()
            self.settled_press = self.press_id
        await self.broadcast("speaker.changed")

    def next_student(self):
        self.g["turn"] = (self.g["turn"] + 1) % max(1, len(self.students))
        self.g["retries"] = 0
        self.g["heard"] = ""

    def note_reteach(self, clearer: str):
        """Keep phrases Ben did not understand, with a clearer way to say them. Newest five."""
        heard = self.g["heard"]
        if not heard:
            return
        items = [r for r in self.g["reteach"] if r["heard"].lower() != heard.lower()]
        items.append({"heard": heard, "clearer": clearer or self.g.get("hint") or "Go straight for two blocks."})
        self.g["reteach"] = items[-5:]

    async def understand(self, transcript: str) -> tuple[dict, str]:
        text = transcript[:400]
        claude = self.hub.claude
        if self.g["task"] == "local" and self.phase != "rush":
            clean = normalise(text)
            if not clean or INJECTION.search(clean):
                return result("off_topic" if clean else "unclear"), "rules"
            parsed = await claude.parse(text, self.city.landmarks, self.g["heading"], "local",
                                        f"{self.city.landmark(self.goal)}: {self.challenge['ask']}")
            return (parsed, "claude") if parsed else (score_local_offline(text, self.challenge), "offline")
        parsed = parse_rules(text, self.city.aliases)
        if parsed:
            return parsed, "rules"
        parsed = await claude.parse(text, self.city.landmarks, self.g["heading"], "direction", self.task_text)
        return (parsed, "claude") if parsed else (parse_direction_offline(text, self.city.aliases), "offline")

    async def turn(self, transcript: str, source: str, key: str | None = None) -> Spoken | None:
        """The whole pipeline. Returns Ben's answer, or None when Ben should stay silent."""
        received = time.perf_counter()
        waited = time.time() - self.released_at if source == "voice" and self.released_at else None
        self.touched = time.time()
        if source == "voice":
            self.last_voice_use = time.time()
            self.misses = 0
        async with self.lock:
            if key and key in self.turns:
                return self.turns[key]                     # the same turn again: same answer, no second move
            if self.phase not in ("playing", "rush"):
                return None
            spoken = Spoken()
            if key:
                self.turns[key] = spoken
                while len(self.turns) > 200:
                    self.turns.pop(next(iter(self.turns)))
            self.cancel_mic_timer()
            self.notice = ""
            try:
                outcome = await self.resolve(transcript, source)
            except Exception:
                log.exception("Turn failed in room %s", self.code)
                outcome = None
            if outcome is None:
                await spoken.finish()
                return spoken
        outcome["resolvedMs"] = round((time.perf_counter() - received) * 1000)
        outcome["speechToServerMs"] = round(waited * 1000) if waited is not None and waited < 15 else None
        await self.broadcast("turn.resolved", turn=outcome["turn"])
        if outcome["arrived"] or outcome["finished"]:
            await self.broadcast("task.changed")
        self.hub.spawn(self.answer(spoken, outcome, transcript, source, received))
        return spoken

    async def resolve(self, transcript, source):
        g, speaker = self.g, self.speaker()
        team = speaker["team"] if speaker else "A"
        t0 = time.perf_counter()

        if self.phase == "rush":
            if self.rush["status"] == "starting":
                return None
            if self.rush["status"] == "locking":
                return await self.meet_captain(transcript, source, t0)

        # A pause while the button is still held makes two turns out of one. The second part
        # belongs to the same student, so it does not use up the next student's turn.
        same_breath = (source == "voice" and self.phase == "playing" and self.press_id
                       and self.settled_press == self.press_id and self.last_speaker)
        if same_breath:
            if g["task"] == "local" or self.last_speaker["task"] == "local":
                return None
            speaker = self.last_speaker["student"]

        parsed, parsed_by = await self.understand(transcript)
        t1 = time.perf_counter()
        task_before, goal_name, asked = g["task"], self.city.landmark(self.goal), self.task_text
        start = (g["node"], g["heading"])
        steps, path, points, arrived, finished = parsed["steps"][:self.max_steps], [g["node"]], 0, False, False
        more = len(parsed["steps"]) > len(steps)
        fact_key = None

        if parsed["intent"] == "direction":
            state = {"node": g["node"], "heading": g["heading"], "goal": self.goal}
            new, res = engine.apply(self.city.data, self.city.roads(self.mission_id), state, steps)
            status, path = res["status"], res["path"]
            if status in ("blocked", "partial") and new["heading"] in self.city.graph[new["node"]]:
                fact_key = "closed"
        elif parsed["intent"] == "local_answer":
            new, status = None, "local"
            fact_key = f"local_{parsed['local_score']}"
        else:
            new = None
            status = {"destination_only": "needs_directions"}.get(parsed["intent"], parsed["intent"])

        retry = status in RETRY
        if speaker and not same_breath and g["retries"] == 0:
            g["stats"][speaker["id"]]["turns"] += 1
        moved = new and (new["node"], new["heading"]) != start
        passed = retry and not same_breath and g["retries"] + 1 >= PASS_AFTER and self.phase == "playing"
        if moved or not retry or passed:
            self.remember()
            if speaker and not same_breath and g["retries"] == 0:
                self.history[-1]["stats"][speaker["id"]]["turns"] -= 1
        if new:
            g["node"], g["heading"] = new["node"], new["heading"]

        if same_breath:
            pass
        elif retry:
            g["retries"] += 1
            if status in MISHEARD and transcript.strip():
                g["heard"] = g["heard"] or transcript.strip()[:120]
                g["hint"] = parsed["clearer_version"]
            if passed:
                points = 1
        else:
            points = max(1, 3 - g["retries"]) if status != "local" else max(1, parsed["local_score"])
        if points:
            g["scores"][team] += points
            if speaker:
                s = g["stats"][speaker["id"]]
                s["points"] += points
                s["firstTry"] += 1 if g["retries"] == 0 else 0
            self.note_reteach("" if retry else parsed["clearer_version"])

        if status == "arrived":
            arrived = True
            g["task"], g["local_left"] = "local", 2
        elif status == "local":
            g["local_left"] -= 1
            if g["local_left"] == 0:
                if g["stop"] + 1 < len(self.mission["stops"]):
                    g["stop"] += 1
                    g["task"] = "direction"
                else:
                    finished = True
                    g["local_left"] = 1
        if points and self.phase == "playing":
            self.last_speaker = {"student": speaker, "task": task_before}
            self.settled_press = self.press_id if source == "voice" else 0
            self.next_student()
        elif points:
            g["retries"], g["heard"] = 0, ""

        turn = {
            "id": len(self.log) + self.seq, "transcript": transcript.strip()[:200], "status": status,
            "steps": steps, "path": path, "from": {"node": start[0], "heading": start[1]},
            "heading": g["heading"], "points": points, "team": team, "closed": fact_key == "closed",
            "speaker": speaker["nickname"] if speaker else "You", "localScore": parsed["local_score"],
        }
        self.last_move = turn
        if finished:
            self.phase = "done"
            self.hub.spawn(self.stop_agent_later())
        if arrived and self.phase == "rush":
            self.hub.spawn(self.end_rush("Ben made it!"))

        facts = ben.FACTS["finished" if finished else fact_key or status].format(
            blocks=len(path) - 1, place=self.city.landmark(g["node"]) or "a street corner", goal=goal_name)
        if fact_key == "closed" and len(path) > 1:
            facts = f"Ben walked {len(path) - 1} block(s), then found a closed road."
        if more and status in ("moved", "turned"):
            facts += " The learner gave more steps, but Ben only remembers one at a time. He asks for the next one."
        return {
            "turn": turn, "arrived": arrived, "finished": finished, "facts": facts,
            "fallback": "finished" if finished else fact_key or status,
            "asked": asked, "speaker": turn["speaker"], "parsed": parsed, "parsedBy": parsed_by,
            "parseMs": round((t1 - t0) * 1000, 1), "engineMs": round((time.perf_counter() - t1) * 1000, 2),
        }

    async def answer(self, spoken: Spoken, outcome, transcript, source, received):
        """Ben's line: Claude if he is quick enough, otherwise one of ours."""
        first = None
        by = "claude"
        try:
            if not outcome.get("fixed"):
                async for sentence in self.hub.claude.line(outcome["facts"], transcript,
                                                           outcome["asked"], outcome["speaker"]):
                    first = first or time.perf_counter()
                    await spoken.add(sentence)
            if not spoken.parts:
                by = "written"
                first = time.perf_counter()
                await spoken.add(outcome.get("fixed") or ben.fallback(outcome["fallback"]))
        except Exception:
            log.exception("Ben lost his words in room %s", self.code)
        finally:
            await spoken.finish()
        await self.say(spoken.text, already_spoken=source == "voice", fallback=by != "claude")
        await self.record({
            "source": source, "speaker": outcome["speaker"], "transcript": transcript[:200],
            "intent": outcome["parsed"]["intent"], "steps": outcome["turn"]["steps"], "parsedBy": outcome["parsedBy"],
            "status": outcome["turn"]["status"], "path": outcome["turn"]["path"], "heading": outcome["turn"]["heading"],
            "line": spoken.text, "lineBy": by,
            "ms": {"speechToServer": outcome["speechToServerMs"], "parse": outcome["parseMs"],
                   "engine": outcome["engineMs"], "benMoves": outcome["resolvedMs"],
                   "firstWords": round(((first or time.perf_counter()) - received) * 1000)},
        })

    async def say(self, text: str, already_spoken=False, fallback=True):
        """Show Ben's line. If an agent is live it speaks; otherwise the browser reads the line aloud."""
        if not text:
            return
        voiced = "agent" if already_spoken or self.agent["status"] == "live" else "browser"
        self.last_line = {"id": self.seq + 1, "text": text, "isFallback": fallback, "voiced": voiced}
        self.mic["state"] = "speaking" if self.mic["state"] != "listening" else "listening"
        await self.broadcast("ben.line")
        self.mic_timer(1.0 + ben.words(text) * 0.4, "idle")
        if voiced == "agent" and not already_spoken:
            await self.agent_call("say", text)

    # ---------- microphone ----------

    def cancel_mic_timer(self):
        if self._mic_timer:
            self._mic_timer.cancel()
            self._mic_timer = None

    def mic_timer(self, seconds, then, notice=""):
        self.cancel_mic_timer()

        async def later():
            await asyncio.sleep(seconds)
            self._mic_timer = None
            if notice:
                self.misses += 1
                self.notice = notice
            await self.set_mic(then)
            if self.misses >= 2:                      # the agent has probably gone away: get a new one
                self.misses = 0
                await self.stop_agent()
                await self.ensure_agent()
        self._mic_timer = self.hub.spawn(later())

    async def set_mic(self, state):
        self.mic["state"] = state
        await self.broadcast("mic.state")

    async def press(self):
        self.touched = self.last_voice_use = time.time()
        speaking = self.mic["state"] == "speaking"
        self.press_id += 1
        self.released_at = None
        self.notice = ""
        self.cancel_mic_timer()
        await self.set_mic("listening")
        if speaking:
            await self.agent_call("interrupt")
        elif self.agent["status"] == "off":
            await self.ensure_agent()

    async def release(self):
        if self.mic["state"] != "listening":
            return
        self.released_at = time.time()
        await self.set_mic("thinking")
        self.mic_timer(NO_SPEECH_SECONDS, "idle", "Ben didn't hear anything. Hold the button and try again.")

    async def join_mic(self, client_id: str, key: str | None) -> bool:
        m = self.mic
        if self.holds_mic(key) or m["client"] is None:
            self.give_mic(client_id)
            return True
        m["requests"][client_id] = True
        await self.broadcast("mic.request")
        return False

    def give_mic(self, client_id: str):
        m = self.mic
        if m["client"] != client_id or not m["key"]:
            m["key"] = secrets.token_urlsafe(16)
        m.update(client=client_id, connected=True, gone_at=None)
        m["requests"].pop(client_id, None)

    async def mic_ready(self):
        """The phone has joined the audio channel, so an agent has someone to listen to."""
        self.mic.update(ready=True, connected=True, gone_at=None)
        self.hub.spawn(self.ensure_agent())

    async def mic_gone(self):
        self.mic.update(connected=False, ready=False, gone_at=time.time())
        self.cancel_mic_timer()
        await self.set_mic("idle")

    # ---------- the voice agent ----------

    async def agent_call(self, method, *args):
        session = self.agent["session"]
        if self.agent["status"] != "live" or not session:
            return
        try:
            await asyncio.wait_for(getattr(session, method)(*args), 5)
        except Exception as exc:
            log.warning("Agent %s failed in %s: %s", method, self.code, type(exc).__name__)

    async def ensure_agent(self):
        """Start the relay agent if voice is possible and somebody can speak."""
        if self.phase != "playing" or not self.mic["ready"] or self.agent["status"] in ("starting", "live"):
            return
        greeting = None if self.greeted else ben.GREETING
        if await self.start_agent(lock=False, greeting=greeting) and greeting:
            self.greeted = True
            self.last_line = {"id": self.seq + 1, "text": greeting, "isFallback": True, "voiced": "agent"}
            await self.broadcast("ben.line")

    async def start_agent(self, lock: bool, greeting=None) -> bool:
        voice = self.hub.voice
        why = voice.why_not()
        if not why and self.mode == "solo" and not self.voice_left():
            why = "Your voice time is up."
        if why:
            self.agent.update(status="failed", reason=why, session=None)
            await self.broadcast("agent.status")
            return False
        self.epoch += 1
        epoch, name = self.epoch, f"{self.code}-{self.epoch}"
        self.agent.update(status="starting", reason="", session=None, name=name)
        voice.reserve(name)
        await self.broadcast("agent.status")
        job = asyncio.ensure_future(voice.start(code=self.code, channel=self.channel, epoch=epoch,
                                                lock=lock, greeting=greeting))
        try:
            session = await asyncio.wait_for(asyncio.shield(job), START_TIMEOUT)
        except asyncio.CancelledError:                   # Rush Hour was called off while the agent was starting
            job.add_done_callback(lambda j: self.hub.spawn(self._stop_late(j, name)))
            raise
        except Exception as exc:
            log.warning("Agent did not start in %s: %s %s", self.code, type(exc).__name__, str(exc)[:300])
            job.add_done_callback(lambda j: self.hub.spawn(self._stop_late(j, name)))
            if epoch == self.epoch:
                self.agent.update(status="failed", reason="Ben's voice did not start.", session=None)
                await self.broadcast("agent.status")
            return False
        if epoch != self.epoch:                         # something newer happened while we waited
            await self._stop_session(session, name)
            return False
        self.voice_started = self.last_voice_use = time.time()
        self.agent.update(status="live", session=session)
        await self.broadcast("agent.status")
        return True

    async def _stop_late(self, job, name):
        if not job.cancelled() and job.exception() is None:
            await self._stop_session(job.result(), name)
        else:
            self.hub.voice.release(name)

    async def _stop_session(self, session, name):
        try:
            await asyncio.wait_for(session.stop(), 8)
        except Exception as exc:
            log.warning("Agent %s did not stop cleanly: %s", name, type(exc).__name__)
        finally:
            self.hub.voice.release(name)

    async def stop_agent(self, reason=""):
        self.epoch += 1                                  # calls from the old agent are now refused
        session, name = self.agent["session"], self.agent["name"]
        if self.voice_started:
            self.voice_seconds += time.time() - self.voice_started
            self.voice_started = None
        self.agent.update(status="failed" if reason else "off", reason=reason, session=None, name=None)
        if session:
            await self._stop_session(session, name)
        await self.broadcast("agent.status")

    async def stop_agent_later(self):
        await asyncio.sleep(12)
        if self.phase == "done":
            await self.stop_agent()

    # ---------- rush hour ----------

    async def start_rush(self, captain_id: str) -> str | None:
        """Returns a reason if Rush Hour cannot start."""
        captain = next((s for s in self.students if s["id"] == captain_id), None)
        if not captain:
            return "Choose a captain from the class list."
        if self.phase != "playing" or self.g["task"] != "direction":
            return "Rush Hour starts while Ben is looking for the way."
        if captain["team"] in self.rush["used"]:
            return f"Team {captain['team']} has already had its Rush Hour."
        self.phase = "rush"
        self.g["retries"] = 0
        self.rush.update(status="starting", captain=captain, locked=False, ends=0.0,
                         used=self.rush["used"] + [captain["team"]])
        self.notice = ""
        await self.broadcast("rush.state")
        self._rush_timer = self.hub.spawn(self._run_rush())
        return None

    async def _run_rush(self):
        voice_ok = self.mic["ready"] and self.hub.voice.configured
        if voice_ok:
            await self.stop_agent()
            voice_ok = await self.start_agent(lock=True)
        if self.phase != "rush":
            return
        if voice_ok:
            self.rush["status"] = "locking"
            await self.broadcast("rush.state")
            await asyncio.sleep(LOCK_TIMEOUT)
            if self.rush["status"] == "locking":
                await self.end_rush("Ben never heard his captain. Back to normal play.", from_timer=True)
        else:
            self.notice = "Speaker lock is off. The captain holds the button to talk."
            await self.go_live(locked=False)

    async def go_live(self, locked: bool):
        self.rush.update(status="live", locked=locked, ends=time.time() + RUSH_SECONDS)
        old, self._rush_timer = self._rush_timer, self.hub.spawn(self._rush_clock())
        await self.broadcast("rush.state")
        if old and old is not asyncio.current_task():
            old.cancel()

    async def _rush_clock(self):
        await asyncio.sleep(RUSH_SECONDS)
        await self.end_rush("Time! Rush Hour is over.", from_timer=True)

    async def meet_captain(self, transcript, source, t0):
        """The captain says the unlock phrase. The speaker lock latches on to that first clear voice."""
        captain = self.rush["captain"]
        found = bool(re.search(r"\b(captain|captin|kapten|capt)\b", normalise(transcript)))
        if found:
            await self.go_live(locked=source == "voice")
        line = ben.fallback("captain" if found else "not_captain", captain["nickname"])
        turn = {"id": len(self.log) + self.seq, "transcript": transcript.strip()[:200],
                "status": "captain" if found else "not_captain", "steps": [], "path": [self.g["node"]],
                "from": {"node": self.g["node"], "heading": self.g["heading"]}, "heading": self.g["heading"],
                "points": 0, "team": captain["team"], "closed": False, "speaker": captain["nickname"],
                "localScore": None}
        self.last_move = turn
        return {"turn": turn, "arrived": False, "finished": False, "fixed": line, "facts": "", "fallback": "unclear",
                "asked": "", "speaker": captain["nickname"], "parsed": {"intent": turn["status"]},
                "parsedBy": "rules", "parseMs": round((time.perf_counter() - t0) * 1000, 1), "engineMs": 0}

    async def cancel_rush(self):
        if self._rush_timer:
            self._rush_timer.cancel()
            self._rush_timer = None
        if self.phase == "rush":
            self.phase = "playing"
        if self.rush["status"] not in ("off", "ended"):
            self.rush.update(status="ended", locked=False, ends=0.0)

    async def end_rush(self, notice="", from_timer=False):
        if self.phase != "rush":
            return
        if from_timer:
            self._rush_timer = None
        else:
            await asyncio.sleep(0)
        await self.cancel_rush()
        self.g["retries"] = 0
        self.notice = notice
        await self.broadcast("rush.state")
        if self.agent["status"] == "live":
            await asyncio.sleep(4)                       # let Ben finish his sentence
            if self.phase == "playing":
                await self.stop_agent()
        await self.ensure_agent()

    # ---------- housekeeping, called every two seconds ----------

    async def tick(self, now: float):
        if self.agent["status"] != "live":
            return
        if self.mode == "solo" and not self.voice_left():
            self.notice = "Voice time is up. Keep playing by typing!"
            await self.stop_agent("Your voice time is up.")
        elif self.hub.voice.over_budget():
            self.notice = "Today's voice minutes are used up. Keep playing by typing!"
            await self.stop_agent("Today's voice minutes are used up.")
        elif self.mic["gone_at"] and now - self.mic["gone_at"] > 20:
            await self.stop_agent()
        elif self.phase == "playing" and now - self.last_voice_use > QUIET_VOICE_SECONDS:
            await self.stop_agent()                      # saves minutes; the next press wakes him


class Hub:
    def __init__(self):
        self.city = load_city()
        self.claude = Claude()
        self.voice = Voice()
        self.solo_seconds = env_int("SOLO_SESSION_SECONDS", 240)
        self.rooms: dict[str, Room] = {}
        self._tasks: set = set()

    def spawn(self, coro):
        task = asyncio.ensure_future(coro)
        self._tasks.add(task)

        def finished(t):
            self._tasks.discard(t)
            if not t.cancelled() and t.exception():
                log.error("Background task failed", exc_info=t.exception())
        task.add_done_callback(finished)
        return task

    def get(self, code: str) -> Room | None:
        return self.rooms.get((code or "").upper())

    async def create(self, mode: str, client_id: str) -> tuple[Room, str]:
        if mode == "solo" and client_id:                 # one active solo session per browser
            for old in [r for r in self.rooms.values() if r.mode == "solo" and r.client_id == client_id]:
                await self.close(old)
        while True:
            code = "".join(secrets.choice(CODE_LETTERS) for _ in range(4))
            if code not in self.rooms:
                break
        secret = secrets.token_urlsafe(24)
        room = self.rooms[code] = Room(self, code, mode, secret, client_id)
        return room, secret

    async def close(self, room: Room):
        self.rooms.pop(room.code, None)
        await room.end()
        for ws in list(room.sockets):
            try:
                await ws.close(4404, "This room has ended.")
            except Exception:
                pass

    async def janitor(self):
        while True:
            await asyncio.sleep(2)
            now = time.time()
            for room in list(self.rooms.values()):
                try:
                    if now - room.touched > ROOM_TTL:
                        await self.close(room)
                    else:
                        await room.tick(now)
                except Exception:
                    log.exception("Housekeeping failed in room %s", room.code)

    async def shutdown(self):
        await asyncio.gather(*(r.stop_agent() for r in self.rooms.values()), return_exceptions=True)
