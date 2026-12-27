"""Loads one city. A new city is one new JSON file: map, missions, names and challenges."""
import json
import os
from functools import lru_cache
from pathlib import Path

from . import engine


class City:
    def __init__(self, data: dict):
        self.data = data
        self.graph = engine.build_graph(data)
        self.missions = {m["id"]: m for m in data["missions"]}
        self.landmarks = [n["landmark"] for n in data["nodes"].values() if n.get("landmark")]
        # Longest first, so "ben thanh market" wins over "market".
        self.aliases = sorted(
            ((alias, name) for name, names in data["aliases"].items() for alias in names),
            key=lambda pair: -len(pair[0]),
        )
        for mission in data["missions"]:
            for stop in mission["stops"]:
                if len(data["challenges"].get(self.landmark(stop), [])) < 2:
                    raise ValueError(f"{mission['id']}: {stop} needs two local challenges")

    def landmark(self, node: str) -> str:
        return self.data["nodes"][node].get("landmark", "")

    def roads(self, mission_id: str) -> dict:
        return engine.close_roads(self.graph, self.missions[mission_id]["blocked"])


@lru_cache
def load_city() -> City:
    path = Path(os.getenv("CITY_FILE") or Path(__file__).with_name("map.json"))
    return City(json.loads(path.read_text(encoding="utf-8")))
