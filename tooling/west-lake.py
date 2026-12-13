#!/usr/bin/env python3
"""Rebuild the ODbL extract. Run from the repo root with Python 3.13:
  python tooling/west-lake.py zhejiang-261201.osm.pbf apps/studio/src/maps
  pnpm exec prettier --write apps/studio/src/maps/places.json
The input is the public Geofabrik extract named in data['source'] below.
The normal app build uses checked in geometry, no Python or downloaded tiles.
"""

import hashlib
import json
import sys
from collections import Counter, defaultdict
from itertools import pairwise
from math import hypot
from pathlib import Path

import networkx as nx
import osmium
import shapely as sh
from shapely.ops import linemerge

# Clip an OSM extract, keeping only public geometry used by the map.
source = Path(sys.argv[1])
if hashlib.md5(source.read_bytes()).hexdigest() != "8e3f4b047d9168421fa9b6679a2aa1ae":
    raise ValueError("Expected Geofabrik zhejiang-261201.osm.pbf")
west, south, east, north = (120.065, 30.165, 120.21, 30.31)
window = sh.box(west, south, east, north)
factory = osmium.geom.WKBFactory()
roads, polygons, poi = [], [], []
attractions = {"museum", "gallery", "attraction", "viewpoint", "theme_park", "zoo", "aquarium"}
keys = [
    "highway",
    "landuse",
    "natural",
    "leisure",
    "water",
    "waterway",
    "tourism",
    "historic",
    "amenity",
    "railway",
    "place",
    "bridge",
]


def inside(x, y):
    return west <= x <= east and south <= y <= north


def interesting(t):
    return (
        t.get("tourism") in attractions
        or t.get("historic")
        or t.get("leisure") in {"park", "garden"}
        or t.get("amenity") in {"place_of_worship", "university", "theatre", "arts_centre"}
        or t.get("railway") == "station"
        or t.get("natural") in {"peak", "water"}
        or t.get("place") in {"island", "islet"}
        or t.get("bridge")
    )


def landmark(t, pt):
    name = t.get("name:zh") or t.get("name")
    if name and interesting(t) and inside(pt.x, pt.y):
        poi.append([name, round(pt.y, 5), round(pt.x, 5)])


def layer(t):
    if t.get("natural") == "water" or t.get("waterway") == "riverbank":
        return "water"
    if t.get("natural") == "wood" or t.get("landuse") == "forest":
        return "woods"
    if (
        t.get("landuse") in {"meadow", "grass", "orchard", "farmland", "plant_nursery"}
        or t.get("leisure") in {"park", "garden", "nature_reserve"}
        or t.get("natural") in {"grassland", "scrub"}
    ):
        return "parks"


features = osmium.FileProcessor(source).with_areas().with_filter(osmium.filter.KeyFilter(*keys))
for obj in features:
    t = obj.tags
    if obj.is_node():
        if inside(obj.lon, obj.lat):
            landmark(t, sh.Point(obj.lon, obj.lat))
    elif obj.is_area():
        part = next(iter(obj.outer_rings()), None)
        if not part or not part[0].location.valid() or not inside(part[0].lon, part[0].lat):
            continue
        area = layer(t)
        if not area and not interesting(t):
            continue
        try:
            shape = sh.from_wkb(bytes.fromhex(factory.create_multipolygon(obj)))
        except RuntimeError:
            continue
        if not shape.is_valid:
            shape = shape.buffer(0)
        if shape.is_empty:
            continue
        landmark(t, shape.representative_point())
        if area:
            polygons.append((area, shape.intersection(window), t.get("name")))
    elif obj.is_way() and len(obj.nodes) > 1:
        first = obj.nodes[0]
        if not first.location.valid() or not inside(first.lon, first.lat):
            continue
        kind = t.get("highway")
        if t.get("tunnel") in {"yes", "building_passage"} or t.get("indoor") == "yes":
            continue
        if (
            not kind
            or t.get("area") == "yes"
            or kind in {"construction", "proposed", "raceway", "motorway_link", "motorway"}
        ):
            continue
        if not all(n.location.valid() for n in obj.nodes):
            continue
        walk = kind in {
            "path",
            "footway",
            "pedestrian",
            "steps",
            "living_street",
            "residential",
            "service",
            "track",
            "unclassified",
            "tertiary",
            "secondary",
        } or t.get("foot") in {"yes", "designated"}
        if t.get("access") in {"no", "private", "customers"} or t.get("foot") in {
            "no",
            "private",
            "use_sidepath",
        }:
            walk = False
        way = [(n.ref, n.lon, n.lat) for n in obj.nodes]
        roads.append((kind, walk, way, t.get("name")))
        if t.get("bridge") and t.get("name"):
            landmark(
                t, sh.LineString([(x, y) for _, x, y in way]).interpolate(0.5, normalized=True)
            )

# All lengths are local approximations. Do not use as routing instructions.
bounds = [120.075, 30.19, 120.19, 30.29]
tile = sh.box(*bounds)


def xy(x, y):
    return [round((x - 120) * 1e5), round((30.3 - y) * 1e5)]


def line(coords):
    return "M" + " ".join(",".join(map(str, xy(x, y))) for x, y in coords)


def parts(shape):
    if shape.is_empty:
        return
    if hasattr(shape, "geoms"):
        for piece in shape.geoms:
            yield from parts(piece)
    else:
        yield shape


def area_path(kind):
    shapes = [
        s
        for k, s, name in polygons
        if k == kind and s.area > 1.6e-7 and (not name or not name.endswith(("名胜区", "景区")))
    ]
    chunks = []
    for s in parts(sh.union_all(shapes).intersection(tile).simplify(0.000053)):
        if s.geom_type != "Polygon":
            continue
        for ring in [s.exterior, *s.interiors]:
            if sh.Polygon(ring).area > 1.6e-7:
                chunks.append(line(ring.coords) + "Z")
    return "".join(chunks)


layers = {k: area_path(k) for k in ["parks", "woods", "water"]}
lines = defaultdict(list)
g = nx.Graph()
for kind, walk, way, name in roads:
    if walk:
        for (a, x1, y1), (b, x2, y2) in pairwise(way):
            if not (120.08 < x1 < 120.175 and 30.2 < y1 < 30.28):
                continue
            g.add_node(a, coord=(x1, y1))
            g.add_node(b, coord=(x2, y2))
            g.add_edge(a, b, m=hypot((x1 - x2) * 96100, (y1 - y2) * 111195))
    l = sh.LineString([(x, y) for _, x, y in way]).intersection(tile)
    if l.is_empty:
        continue
    if kind in {"primary", "secondary", "trunk", "tertiary"}:
        group = "avenues"
    elif kind in {
        "residential",
        "unclassified",
        "living_street",
        "pedestrian",
        "primary_link",
        "tertiary_link",
        "secondary_link",
    }:
        group = "streets"
    elif kind in {"path", "footway", "cycleway", "steps", "track"} and l.length > 0.00025:
        group = "trails"
    else:
        continue
    for part in parts(l):
        if part.geom_type == "LineString":
            lines[group].append(part)
for key, segments in lines.items():
    layers[key] = "".join(
        line(l.coords)
        for l in parts(linemerge(segments).simplify(0.000045))
        if l.length > 0.00031
    )
# Only unique names, or audited landmarks such as the park or museum branch.
names = [
    "断桥",
    "平湖秋月",
    "西泠印社",
    "曲院风荷",
    "花港观鱼",
    "净慈寺",
    "雷峰塔",
    "柳浪闻莺",
    "浙江省博物馆",
    "中国丝绸博物馆",
    "孤山",
    "灵隐寺",
    "上天竺法喜讲寺",
    "九溪烟树",
    "岳王庙",
    "太子湾公园",
]
lookup = {}
for n, y, x in poi:
    if n in names and n not in lookup:
        lookup[n] = [y, x]
lookup["白堤"] = [30.25745, 120.14403]
lookup["苏堤"] = [30.24627, 120.13339]
lookup["曲院风荷"] = [30.25217, 120.12868]
lookup["法喜寺"] = lookup.pop("上天竺法喜讲寺")
lookup["河坊街"] = [30.24259, 120.16803]
lookup["苏堤春晓"] = [30.24384, 120.13421]
lookup["太子湾公园"] = [30.22887, 120.13736]
assert len(lookup) == len(names) + 4

counts = Counter(n for n, y, x in poi)
for n, y, x in poi:
    if not 120.085 <= x <= 120.18 or not 30.2 <= y <= 30.277:
        continue
    if (
        counts[n] == 1
        and 2 < len(n) < 14
        and n not in lookup
        and n.endswith(
            (
                "寺",
                "庙",
                "山",
                "广场",
                "博物馆",
                "纪念馆",
                "美术馆",
                "茶园",
                "故居",
                "景区",
                "公园",
                "院",
                "塔",
                "植物园",
                "亭",
                "祠",
                "峰",
                "古迹",
                "旧址",
                "展览馆",
                "遗址",
                "园林",
                "书院",
                "湖",
                "寺院",
                "码头",
                "故宅",
                "桥",
                "音乐喷泉",
                "瀛洲",
                "印月",
                "庄",
                "梦泉",
                "竹径",
                "遗迹",
                "观",
                "湿地",
                "阁",
                "园",
                "堤",
                "大佛",
                "摩崖石刻",
                "洞",
                "池",
            )
        )
    ):
        lookup[n] = [y, x]
lookup.update(
    {
        "断桥残雪": [30.26153, 120.14737],
        "杭州动物园": [30.21568, 120.13046],
        "杭州博物馆": [30.24121, 120.1616],
        "浙江省博物馆孤山馆区": lookup["浙江省博物馆"],
    }
)
points = [*lookup.items()][:20]
component = max(nx.connected_components(g), key=len)
nearby = [(id, *g.nodes[id]["coord"]) for id in component]
routes = {}
for idx, (name, (lat, lon)) in enumerate(points):
    d, node = min((hypot((x - lon) * 96100, (y - lat) * 111195), i) for i, x, y in nearby)
    print(name, round(d), "m")
    if d > 95:
        continue
    routes[name] = node
walks = {}
for i, (n, start) in enumerate(routes.items()):
    lengths, paths = nx.single_source_dijkstra(g, start, cutoff=5100, weight="m")
    for dest, end in list(routes.items())[i + 1 :]:
        if end not in paths or end == start:
            continue
        coords = [g.nodes[k]["coord"] for k in paths[end]]
        points = [xy(x, y) for x, y in sh.LineString(coords).simplify(0.00002).coords]
        walks[n + "|" + dest] = [round(lengths[end]), points]

data = {
    "credit": "© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright",
    "source": "https://download.geofabrik.de/asia/china/zhejiang/zhejiang-261201.osm.pbf",
    "projection": "WGS84. x=(lon-120)*100000, y=(30.3-lat)*100000. Walks are [metres, xy[]] between nearest graph nodes. Places are [lat, lon].",
    "bounds": bounds,
    "layers": layers,
    "places": lookup,
    "walks": walks,
}
target = Path(sys.argv[2])
target.mkdir(exist_ok=True, parents=True)
for file, content in [("west-lake.json", data), ("places.json", lookup)]:
    (target / file).write_text(
        json.dumps(content, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
        newline="\n",
    )
print({k: len(v) for k, v in layers.items()}, len(lookup), "places", len(walks), "walks")
