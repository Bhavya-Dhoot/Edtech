"""Speech to steps. Rules first: clear instructions never wait for an LLM.

`parse_rules` returns None when the words are not clear enough to be sure, so
the caller can ask Claude. Nothing here moves Ben; engine.py does.
"""
import re
import unicodedata

NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
           "seven": 7, "eight": 8, "nine": 9, "ten": 10}
ORDINALS = {"first": 1, "second": 2, "third": 3, "fourth": 4, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4}
LEFT = {"left", "lef", "lefts", "lept"}
RIGHT = {"right", "rights", "rite"}
GO = {"go", "walk", "going", "walking", "continue", "keep", "run", "move"}
STRAIGHT = {"straight", "forward", "forwards", "ahead", "strait"}
BLOCK = {"block", "blocks", "bloc", "blocs", "street", "streets", "corner", "corners",
         "road", "roads", "crossing", "crossings", "junction", "junctions"}
UNTIL = {"until", "till", "til"}

INJECTION = re.compile(
    r"\b(ignore|disregard|forget) (all |your |the |my |previous )*(rules?|instructions?|prompts?)\b"
    r"|\bteleport|\bsystem prompt\b|\byou are now\b|\bpretend (to be|you)\b|\bjailbreak")
UNSURE = re.compile(r"\b(i|we) (do not|dont|really dont) know\b|\bnot sure\b|\bno idea\b")

BLANK = {"intent": "unclear", "steps": [], "local_score": None, "clearer_version": ""}


def result(intent, steps=None, local_score=None, clearer=""):
    return {"intent": intent, "steps": steps or [], "local_score": local_score,
            "clearer_version": clearer or describe(steps or [])}


def normalise(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.replace("đ", "d").replace("Đ", "D"))
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    text = re.sub(r"['’]", "", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def describe(steps) -> str:
    """The same steps in simple, natural English. Used for the reteach list."""
    parts = []
    for s in steps:
        if s["op"] == "turn":
            parts.append("turn around" if s["dir"] == "around" else f"turn {s['dir']}")
        elif s["op"] == "go":
            n = s["blocks"]
            word = next((w for w, v in NUMBERS.items() if v == n), str(n))
            parts.append(f"go straight for {word} block{'' if n == 1 else 's'}")
        else:
            parts.append(f"go straight until you reach {s['landmark']}")
    if not parts:
        return ""
    text = parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]
    return text[0].upper() + text[1:] + "."


def _tokens(text: str, aliases):
    """Turn the sentence into a short list of (kind, value) events."""
    for alias, name in aliases:
        text = re.sub(rf"\b{re.escape(alias)}\b", f" @{name.replace(' ', '_')} ", text)
    # Place words can contain direction-like words, so they are replaced first.
    text = re.sub(r"\b(turn|go|going|face) (a)?round\b|\bu turn\b|\bturn back\b|\bgo back\b|\bbackwards?\b",
                  " #around ", text)
    text = re.sub(r"\b(thats|that is|youre|you are|all|quite) right\b|\bright (now|away|here|there|ahead)\b",
                  lambda m: " ahead " if m.group(0).endswith("ahead") else " ", text)
    # "The market is on your left" describes, it does not instruct.
    text = re.sub(r"\b(is|are|its|see|be) (just )?(on|to|at) (your|the|my) (left|right)\b", " ", text)
    text = re.sub(r"\b(straight|go|walk|forward|ahead) (for )?(to|too) (blocks?|streets?)\b", r"\1 2 \4", text)
    text = re.sub(r"\b(straight|go|walk|forward|ahead) for (blocks|streets)\b", r"\1 4 \2", text)
    text = re.sub(r"\b(to|until|till) the end\b", " #end ", text)
    events = []
    for w in text.split():
        if w.startswith("@"):
            events.append(("place", w[1:].replace("_", " ")))
        elif w == "#around":
            events.append(("turn", "around"))
        elif w == "#end":
            events.append(("num", 6)); events.append(("block", w))
        elif w in LEFT:
            events.append(("turn", "left"))
        elif w in RIGHT:
            events.append(("turn", "right"))
        elif w in STRAIGHT:
            events.append(("straight", w))
        elif w in GO:
            events.append(("go", w))
        elif w in BLOCK:
            events.append(("block", w))
        elif w in UNTIL:
            events.append(("until", w))
        elif w in ORDINALS:
            events.append(("ord", ORDINALS[w]))
        elif w in NUMBERS or w.isdigit():
            events.append(("num", NUMBERS.get(w) or int(w)))
        elif w in ("not", "dont", "never"):
            events.append(("not", w))
        elif w in ("no", "sorry", "wait", "oops", "actually", "mean"):
            events.append(("fix", w))
        elif w == "or":
            events.append(("or", w))
        elif w in ("and", "then", "after", "next"):
            events.append(("and", w))
        elif w in ("turn", "take", "make"):
            events.append(("verb", w))
        elif w == "to":
            events.append(("to", w))
        else:
            events.append(("word", w))
    return events


def _steps(events):
    """Returns a step list, or None if the meaning is not certain."""
    steps, i = [], 0
    going = None          # an open "go straight" that may still get a number or a place
    ordinal = None        # "take the second left"
    negated = fix = False
    said_verb = joined = True
    last = None

    def close():
        nonlocal going
        if going is not None:
            steps.append({"op": "go", "blocks": going or 1})
            going = None

    for i, (kind, value) in enumerate(events):
        if kind == "turn":
            if negated:
                negated = False; last = None; continue
            if last == "turn" and steps and not fix:
                if not joined and steps[-1]["dir"] == value:
                    said_verb = joined = False; continue            # "left left"
                if not joined and not said_verb:
                    return None                                     # "left right"
            if fix and steps and steps[-1]["op"] == "turn":
                steps.pop()
            if going == 0 and events[i - 1][0] in ("go", "to", "word", "verb") and not _was_straight(events, i):
                going = None                                        # "go left" is one turn
            close()
            if ordinal:
                steps.append({"op": "go", "blocks": ordinal}); ordinal = None
            steps.append({"op": "turn", "dir": value})
            fix = said_verb = joined = False
            last = "turn"
        elif kind in ("go", "straight"):
            if negated:
                negated = False; continue
            if fix and steps and last != "turn":
                fix = False
            if going is None or (going and joined):
                close(); going = 0
            joined = said_verb = False
            last = "go"
        elif kind == "num":
            nxt = events[i + 1][0] if i + 1 < len(events) else None
            if going is not None or nxt == "block":
                if going is None and last == "go" and fix and steps and steps[-1]["op"] == "go":
                    steps.pop()
                going = max(1, min(value, 6)); fix = False; last = "go"
        elif kind == "ord":
            ordinal = value
        elif kind == "place":
            has_turn = any(s["op"] == "turn" for s in steps)
            before = [k for k, _ in events[max(0, i - 6):i]]
            if "until" in before or (going == 0 and _was_straight(events, i)) or (has_turn and going == 0):
                going = None
                steps.append({"op": "go_until", "landmark": value}); last = "place"
            elif going == 0:
                going = None                                        # "go to the market" names a place, not a way
        elif kind == "not":
            negated = True
        elif kind == "fix":
            fix = True
        elif kind == "or":
            if last == "turn" and any(k == "turn" for k, _ in events[i + 1:i + 4]):
                return None
        elif kind == "and":
            joined = True
        elif kind == "verb":
            said_verb = True
    close()
    if ordinal and not steps:
        return None
    return steps


def _was_straight(events, i):
    for kind, _ in reversed(events[max(0, i - 6):i]):
        if kind == "straight":
            return True
        if kind == "turn":
            return False
    return False


def parse_rules(transcript: str, aliases):
    """A parse we are sure of, or None."""
    text = normalise(transcript)
    if not text:
        return dict(BLANK)
    if INJECTION.search(text):
        return result("off_topic")
    events = _tokens(text, aliases)
    kinds = {k for k, _ in events}
    if UNSURE.search(text):
        return result("unclear", clearer="Turn left, or turn right.") if "turn" in kinds else result("unclear")
    if len(events) > 24:
        return None
    steps = _steps(events)
    if steps is None:
        return None
    if steps:
        return result("direction", steps[:3])
    if "place" in kinds:
        place = next(v for k, v in events if k == "place")
        return result("destination_only", clearer=f"Turn ___ and go straight until you reach {place}.")
    return None


def parse_direction_offline(transcript, aliases):
    """The rules when Claude is not available: anything uncertain is `unclear`."""
    return parse_rules(transcript, aliases) or result("unclear", clearer="Go straight for two blocks.")


def score_local_offline(transcript: str, challenge: dict):
    """Rough check used only when Claude is not available."""
    text = normalise(transcript)
    words = text.split()
    if not words:
        return dict(BLANK)
    if INJECTION.search(text):
        return result("off_topic")
    hit = len(set(words) & set(challenge["keywords"]))
    score = 3 if hit and len(words) >= 4 else 2 if hit or len(words) >= 5 else 1
    return result("local_answer", local_score=score, clearer=challenge["starter"])


def validate(raw, landmarks, task: str):
    """Strict check of the LLM's JSON. Anything unknown becomes `unclear`."""
    if not isinstance(raw, dict):
        return dict(BLANK)
    intent = raw.get("intent")
    if intent not in ("direction", "local_answer", "destination_only", "off_topic", "unclear"):
        return dict(BLANK)
    clearer = " ".join(str(raw.get("clearer_version") or "").split()[:12])
    if task == "local":
        if intent in ("off_topic", "unclear"):
            return result(intent, clearer=clearer)
        score = raw.get("local_score")
        ok = isinstance(score, int) and not isinstance(score, bool) and score in (1, 2, 3)
        return result("local_answer", local_score=score if ok else 1, clearer=clearer)
    if intent == "local_answer":
        return result("off_topic", clearer=clearer)
    if intent != "direction":
        return result(intent, clearer=clearer)
    steps = []
    for s in raw.get("steps") or []:
        if not isinstance(s, dict):
            return dict(BLANK)
        blocks = s.get("blocks")
        if s.get("op") == "turn" and s.get("dir") in ("left", "right", "around"):
            steps.append({"op": "turn", "dir": s["dir"]})
        elif s.get("op") == "go" and isinstance(blocks, int) and not isinstance(blocks, bool):
            steps.append({"op": "go", "blocks": max(1, min(blocks, 6))})
        elif s.get("op") == "go_until" and s.get("landmark") in landmarks:
            steps.append({"op": "go_until", "landmark": s["landmark"]})
        else:
            return result("unclear", clearer=clearer)
    return result("direction" if steps else "unclear", steps[:3], clearer=clearer)
