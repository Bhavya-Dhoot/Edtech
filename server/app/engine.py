"""Pure, deterministic. No LLM, no network. The LLM never moves Ben; this does."""
from collections import deque

DIRS = {"N": (0, -1), "E": (1, 0), "S": (0, 1), "W": (-1, 0)}
ORDER = "NESW"
TURN = {"left": -1, "right": 1, "around": 2}


def build_graph(m):
    """adj[node][heading] -> neighbour. One edge = one 'block'."""
    adj = {n: {} for n in m["nodes"]}
    for name, seq in m["streets"].items():
        for a, b in zip(seq, seq[1:]):
            A, B = m["nodes"][a], m["nodes"][b]
            dx, dy = B["x"] - A["x"], B["y"] - A["y"]
            if (dx == 0) == (dy == 0):
                raise ValueError(f"{name}: {a}-{b} is not axis-aligned")
            h = "E" if dx > 0 else "W" if dx < 0 else "S" if dy > 0 else "N"
            back = ORDER[(ORDER.index(h) + 2) % 4]
            if h in adj[a] or back in adj[b]:
                raise ValueError(f"{name}: duplicate edge {a}-{b}")
            adj[a][h], adj[b][back] = b, a
    return adj


def apply(m, adj, state, steps):
    """state={'node','heading','goal'}; returns (new_state, result). Never raises on player input."""
    node, head, goal = state["node"], state["heading"], state["goal"]
    path, status = [node], "unclear"
    for s in steps[:3]:                                   # max 3 steps per utterance
        if s["op"] == "turn" and s.get("dir") in TURN:
            head = ORDER[(ORDER.index(head) + TURN[s["dir"]]) % 4]
            status = "turned" if status in ("unclear", "turned") else status
        elif s["op"] == "go":
            want, done = max(1, min(int(s.get("blocks") or 1), 6)), 0
            while done < want and head in adj[node]:
                node = adj[node][head]; path.append(node); done += 1
                if node == goal:
                    break
            if node == goal:
                status = "arrived"; break
            status = "moved" if done == want else ("partial" if done else "blocked")
            if done < want:
                break
        elif s["op"] == "go_until":
            seen, cur = [], node
            while head in adj[cur]:
                cur = adj[cur][head]; seen.append(cur)
                if m["nodes"][cur].get("landmark") == s.get("landmark"):
                    break
            if not seen or m["nodes"][cur].get("landmark") != s.get("landmark"):
                status = "not_ahead"; break               # landmark is not in this direction
            for n in seen:
                node = n; path.append(n)
                if n == goal:
                    break
            status = "arrived" if node == goal else "moved"
            if status == "arrived":
                break
    return {**state, "node": node, "heading": head}, {"status": status, "path": path}


def par(m, adj, start, heading, goal):
    """Fewest single steps (turn, or go N blocks) to reach the goal."""
    q, seen = deque([(start, heading, 0)]), {(start, heading)}
    while q:
        n, h, d = q.popleft()
        if n == goal:
            return d
        nxt = [(n, ORDER[(ORDER.index(h) + t) % 4]) for t in TURN.values()]
        cur = n
        while h in adj[cur]:
            cur = adj[cur][h]; nxt.append((cur, h))
        for s in nxt:
            if s not in seen:
                seen.add(s); q.append((*s, d + 1))


def close_roads(adj, blocked):
    """Copy of adj with the mission's closed roads removed (both directions)."""
    shut = {frozenset(e) for e in blocked}
    return {n: {h: b for h, b in e.items() if frozenset((n, b)) not in shut} for n, e in adj.items()}


def mission_par(m, adj, mission):
    """Fewest single steps for the whole errand. Tracks the best cost for every arrival heading."""
    adj = close_roads(adj, mission["blocked"])
    best = {mission["heading"]: 0}
    node = mission["start"]
    for goal in mission["stops"]:
        nxt = {}
        for h0, base in best.items():
            q, seen = deque([(node, h0, 0)]), {(node, h0)}
            while q:
                n, h, d = q.popleft()
                if n == goal:
                    nxt[h] = min(nxt.get(h, 99), base + d); continue
                opts = [(n, ORDER[(ORDER.index(h) + t) % 4]) for t in TURN.values()]
                cur = n
                while h in adj[cur]:
                    cur = adj[cur][h]; opts.append((cur, h))
                    if cur == goal:
                        break
                for s in opts:
                    if s not in seen:
                        seen.add(s); q.append((*s, d + 1))
        node, best = goal, nxt
    return min(best.values())
