import pytest

from app import engine
from app.city import load_city

CITY = load_city()
M = CITY.data
L, R, A = ({"op": "turn", "dir": d} for d in ("left", "right", "around"))


def go(n):
    return {"op": "go", "blocks": n}


MARKET = {"op": "go_until", "landmark": "Ben Thanh Market"}

# The table in section 15 of the PRD.
CASES = [
    ("DK4", "N", "BT4", [L, go(4)], "arrived", "BT4 W", "DK4 NH4 PA4 NK4 BT4"),
    ("DK4", "N", "BT4", [L, go(2)], "moved", "PA4 W", "DK4 NH4 PA4"),
    ("DK4", "N", "BT4", [R, go(1)], "blocked", "DK4 E", "DK4"),
    ("DK4", "N", "BT4", [L, go(6)], "arrived", "BT4 W", "DK4 NH4 PA4 NK4 BT4"),
    ("DK4", "N", "BT4", [L], "turned", "DK4 W", "DK4"),
    ("DK4", "N", "BT4", [], "unclear", "DK4 N", "DK4"),
    ("DK4", "N", "BT4", [MARKET], "not_ahead", "DK4 N", "DK4"),
    ("DK4", "N", "BT4", [L, MARKET], "arrived", "BT4 W", "DK4 NH4 PA4 NK4 BT4"),
    ("PA4", "W", "NH6", [go(5)], "partial", "BT4 W", "PA4 NK4 BT4"),
    ("DK0", "E", "NH5", [R, go(4), R], "moved", "DK4 W", "DK0 DK1 DK2 DK3 DK4"),
    ("DK4", "W", "NH5", [go(1), L, go(1)], "arrived", "NH5 S", "DK4 NH4 NH5"),
    ("NK0", "N", "NH6", [A, go(5), L], "moved", "NK6 E", "NK0 NK1 NK2 NK3 NK4 NK6"),
]


@pytest.mark.parametrize("node,heading,goal,steps,status,end,path", CASES)
def test_engine_table(node, heading, goal, steps, status, end, path):
    state, res = engine.apply(M, CITY.graph, {"node": node, "heading": heading, "goal": goal}, steps)
    assert res["status"] == status
    assert f"{state['node']} {state['heading']}" == end
    assert " ".join(res["path"]) == path


@pytest.mark.parametrize("mission,steps,stops", [("m0", 2, 1), ("m1", 8, 3), ("m2", 12, 4), ("m3", 18, 4)])
def test_fewest_steps(mission, steps, stops):
    assert engine.mission_par(M, CITY.graph, CITY.missions[mission]) == steps
    assert len(CITY.missions[mission]["stops"]) == stops


def test_map_is_connected():
    seen, queue = {"DK4"}, ["DK4"]
    while queue:
        for n in CITY.graph[queue.pop()].values():
            if n not in seen:
                seen.add(n); queue.append(n)
    assert len(seen) == len(M["nodes"]) == 25


def test_closed_road_blocks_ben():
    adj = CITY.roads("m3")
    _, res = engine.apply(M, adj, {"node": "NH3", "heading": "S", "goal": "NH6"}, [go(1)])
    assert res["status"] == "blocked"
