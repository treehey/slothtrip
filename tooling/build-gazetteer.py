"""Regenerate the optional static name index. No data service is required by the importer.
Run from the repo root with a scratch folder containing places.parquet and names.parquet
from https://huggingface.co/datasets/yuiseki/wikidata-gazetteer/tree/ef7674b5b00f2af07e792332b1d2d9f8ffccdff1
(Wikidata, CC0) and places.csv / sites.csv from https://www.atlasofchina.com/data/
(Atlas of China, CC BY 4.0). Only names and point coordinates are used.
"""

import csv
import gzip
import hashlib
import json
import os
import re
import sys
from functools import lru_cache
from pathlib import Path

import duckdb
from opencc import OpenCC

repo = Path.cwd()
os.chdir(sys.argv[1])
for name, digest in [
    ("sites.csv", "6ebda8886335e7f7ab9bf86b7b5f780623f0595769162493d72461a845b0750d"),
    ("places.csv", "b6b00733021ee3e650057dfc1989782cce310d3b4646aa095fa12436c1c2116a"),
    ("places.parquet", "9664e36775afd7191cfd265f0d6c81b213521326d7abf543fcd0a8fc576ca4cc"),
    ("names.parquet", "c58e8f2b627d22aabe0855cfd3f2874bc8f0ee5c00634bb85b99310aec366346"),
]:
    with open(name, "rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != digest:
            raise ValueError(name)

db = duckdb.connect()
db.execute("set threads=4; set memory_limit='1500MB'; set preserve_insertion_order=false;")


def q(s):
    return db.sql(s)


q(
    "create view places as select * from 'places.parquet' where lat between -85 and 85 and lon between -180 and 180 and (lat != 0 or lon != 0);"
)
q("create view names as select * from 'names.parquet';")

# Choose a stable label even if several Chinese locales have equal priority.
q("""
    create temporary table selected as
    with labels as (
      select qid,
        min(name) filter(lang='en' and kind='label') as english,
        min(name) filter(lang='ja' and kind='label') as native,
        first(name order by case lang when 'zh-cn' then 0 when 'zh-hans' then 1
          when 'zh' then 2 else 3 end, name) filter(lang like 'zh%' and kind='label') as zh,
        list(distinct name) filter((lang like 'zh%' or lang='ja') and kind='alias') as extra
      from names
      where length(name) between 2 and 52 and
        (lang in ('zh','zh-hans','zh-cn','zh-hant','zh-tw','zh-hk')
        or (lang='en' and kind='label' and qid in (select qid from places where sitelinks>=12))
        or (lang='ja' and qid in (select qid from places where country='Q17' and sitelinks>=4)))
      group by qid
    )
    select a.qid,lat,lon,country,instance_of[1] as kind,sitelinks,
      coalesce(zh,native) as primary_name,native,english,extra
    from places a join labels n on n.qid=a.qid where zh is not null or native is not null
""")

# Keep travel destinations and major cities, not the full set of administrative subdivisions.
cities = {
    "Q515",
    "Q250811",
    "Q748149",
    "Q1070990",
    "Q1208802",
    "Q1749269",
    "Q200250",
    "Q124313007",
    "Q779415",
    "Q484170",
    "Q7574799",
    "Q1549591",
    "Q1637706",
    "Q13218391",
    "Q1093829",
    "Q15284",
    "Q3957",
    "Q5119",
    "Q174844",
    "Q532",
    "Q15661340",
}
tour = {
    "Q33506",
    "Q22698",
    "Q22746",
    "Q23397",
    "Q839954",
    "Q570116",
    "Q16560",
    "Q16970",
    "Q5393308",
    "Q23413",
    "Q249027",
    "Q108325",
    "Q2977",
    "Q12280",
    "Q12518",
    "Q2319498",
    "Q4989906",
    "Q39614",
    "Q185113",
    "Q32815",
    "Q35509",
    "Q24354",
    "Q23442",
    "Q46169",
    "Q40080",
    "Q174782",
    "Q44539",
    "Q7075",
    "Q130003",
    "Q16917",
    "Q43483",
    "Q11303",
    "Q31855",
    "Q8502",
    "Q133056",
    "Q1370598",
    "Q1440300",
}
skip = {
    "Q735428",
    "Q986065",
    "Q1500350",
    "Q131681",
    "Q1065118",
    "Q1289426",
    "Q582525",
    "Q12809484",
    "Q2175765",
    "Q13226383",
    "Q13100073",
    "Q159334",
    "Q4287745",
    "Q47443726",
    "Q3624078",
    "Q6256",
    "Q5107",
    "Q634",
}
suffix = (
    "公园",
    "公園",
    "景区",
    "景區",
    "园林",
    "堂",
    "庙",
    "廟",
    "寺",
    "庵",
    "观",
    "神社",
    "祠",
    "宫",
    "宮",
    "塔",
    "馆",
    "館",
    "古城",
    "故居",
    "旧址",
    "遗址",
    "遺址",
    "石窟",
    "乐园",
    "樂園",
    "花园",
    "花園",
    "市场",
    "市場",
    "夜市",
    "广场",
    "廣場",
    "古街",
    "古镇",
    "古鎮",
    "机场",
    "機場",
    "車站",
    "车站",
    "温泉",
    "溫泉",
    "书店",
    "書店",
    "码头",
    "碼頭",
    "灯塔",
    "纪念碑",
    "大桥",
    "大橋",
    "长城",
    "長城",
    "大道",
    "城堡",
    "大学",
    "大學",
    "城",
    "山",
    "峰",
    "湖",
    "岛",
    "島",
    "河",
    "谷",
    "瀑布",
    "沙滩",
    "海滩",
    "海灘",
    "海岸",
    "老街",
    "教堂",
    "大厦",
    "大廈",
    "歌剧院",
    "动物园",
    "寺院",
    "巷",
    "路",
    "街",
    "步道",
    "寨",
    "清真寺",
    "博览园",
    "古村",
    "巷子",
    "牧场",
    "草原",
    "森林",
    "艺术中心",
    "艺术区",
    "遊樂園",
    "滨海湾",
    "駅",
    "湾",
    "峡",
    "林",
    "泉",
    "园",
    "園",
    "宅",
    "桥",
    "書院",
    "书院",
    "博物院",
    "湿地",
    "堤",
    "舞台",
    "海洋世界",
    "文创园",
    "文化园",
    "城墙",
    "乐山",
    "港",
    "瞭望台",
    "观景台",
    "修道院",
    "坊",
    "寺廟",
    "游客中心",
    "植物园",
    "古道",
    "湖畔",
    "窟",
    "楼",
    "樓",
    "広場",
    "教会",
    "坂",
    "大佛",
    "遗迹",
    "遺跡",
    "步行区",
    "步行區",
    "文化街区",
    "文化街區",
    "老城区",
    "老城區",
    "景觀台",
    "剧场",
    "劇場",
    "书局",
    "書局",
    "咖啡店",
    "博物苑",
    "弄堂",
    "栈道",
    "棧道",
    "百货",
    "百貨",
    "溪",
    "风景名胜区",
    "岩",
)
converter = OpenCC("t2s")


@lru_cache(None)
def simp(c):
    return converter.convert(c)


def simplify(n):
    return "".join(simp(c) for c in n)


special = {
    "Q10951691": [],
    "Q1490": ["東京"],
    "Q60": ["纽约市", "New York"],
    "Q746052": [],
    "Q746573": [],
    "Q179645": ["新宿"],
    "Q125474": ["外滩"],
    "Q579977": ["南京路步行街"],
    "Q835494": ["夫子庙"],
    "Q10912007": ["双廊"],
    "Q15933370": ["太古里", "成都远洋太古里"],
    "Q7418794": ["太古里"],
    "Q27218": ["鸭川"],
    "Q47672": ["兵马俑", "秦始皇帝陵博物院"],
    "Q1067861": ["熊猫基地", "成都熊猫基地", "大熊猫基地"],
    "Q1069942": ["武侯祠"],
    "Q6202606": ["锦里"],
    "Q183536": ["东京塔"],
    "Q57965": ["晴空塔", "天空树", "东京天空树"],
    "Q1723644": ["喀纳斯"],
    "Q221716": ["京都清水寺"],
    "Q714828": ["伏见稻荷"],
    "Q243": ["巴黎铁塔"],
    "Q776863": ["新宿御苑"],
    "Q2047427": ["北京故宫博物院"],
}
rows = []


def add(n, y, x, code, rank, aliases):
    names = [n]
    for a in aliases:
        if not a:
            continue
        a = a.strip()
        if a not in names and 1 < len(a) <= 35 and not re.search(r"[\n|\t@→【】]", a):
            names.append(a)
    rows.append(["|".join(names), round(float(y) * 1e5), round(float(x) * 1e5), code, rank])


for uid, y, x, cc, k, links, raw, native, en, aliases in q(
    "select * from selected order by sitelinks desc,qid"
).fetchall():
    if not raw:
        continue
    if len(raw) > 27 or re.search(r"[\n|\t@→【】]", raw):
        continue
    base = re.split(r"\s*[(（]", raw)[0]
    city = (k in cities and (links >= 66 or (cc in {"Q148", "Q17"} and links >= 6))) or uid in {
        "Q334",
        "Q956",
        "Q8686",
        "Q1490",
        "Q8646",
        "Q14773",
        "Q60",
    }
    if k in skip and not city and uid not in special:
        continue
    if not (
        city
        or uid in special
        or (links >= 75)
        or (k in tour and links >= 4)
        or (
            base.endswith(suffix)
            and (links >= 12 or (cc in {"Q148", "Q17", "Q865", "Q884", "Q869"} and links >= 1))
        )
        or (cc in {"Q148", "Q17"} and links >= 10 and len(base) > 2)
        or (
            cc == "Q148"
            and (
                k in {"Q249027", "Q54074585", "Q210272", "Q5393308", "Q22698"}
                or (k in {"Q928830", "Q55488"} and links >= 5)
            )
        )
    ):
        continue
    if re.search(
        r"中学|小学|小學|中學|地铁[0-9]|大屠杀|铁路|运动会|事故|军区|空难|地震|战役|^.{1,3}地铁$|总统选举|州立公园|公立大学|共和国|国立公园管理局|行政区|街道办事处",
        base,
    ):
        continue
    name = simplify(base)
    if len(name) < 2:
        continue
    alias = special.get(uid, []) + [base, raw]
    if city and name.endswith(("市", "都")) and len(name) > 2:
        alias.append(name[:-1])
    if city or links >= 10 or uid in special:
        alias.append(en)
        if cc == "Q17":
            alias.append(native)
    if aliases:
        # add() removes duplicates after script conversion. A pre-conversion
        # cap can inadvertently drop the common Chinese name (e.g. 金阁寺).
        for a in sorted(aliases):
            if re.fullmatch(r"[\u3400-\u9fff]{2,15}", a):
                alias += [a, simplify(a)]
    if cc == "Q148" and len(name) > 4 and name.endswith(("风景区", "景区", "风景名胜区")):
        alias.append(re.sub(r"(风景名胜区|风景区|景区)$", "", name))
    rank = min(999, int(links)) + (1000 if city else 0)
    add(name, y, x, int(uid[1:]), rank, alias)
for file in ["places.csv", "sites.csv"]:
    with open(file, encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            name = r["name_zh"].strip()
            if not name or not r["lat"] or not r["lon"] or "与" in name:
                continue
            alias = [re.sub(r"(风景名胜区|风景区|旅游区|风景旅游区|景区)$", "", name)]
            if file == "places.csv":
                alias.append(r["name"])
            add(name, r["lat"], r["lon"], 0, 7 if file == "places.csv" else 1, alias)
out = repo / "apps/studio/src/maps/world-places.bin"
out.write_bytes(
    gzip.compress(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode(),
        compresslevel=8,
        mtime=0,
    )
)
print(len(rows), len({n for r in rows for n in r[0].split("|")}), out.stat().st_size)
