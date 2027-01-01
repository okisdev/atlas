"""Compile MTR stop identities against the public station directory."""

import csv
import gzip
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out = root / "data/generated/transit/hk"
out.mkdir(exist_ok=True, parents=True)
source = Path(sys.argv[1])


def rows(file):
    with (source / (file + ".csv")).open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream)
        next(reader)
        for row in reader:
            if row and row[0].strip():
                yield [v.strip() for v in row]


def write(name, value):
    raw = json.dumps(
        value, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode()
    (out / (name + ".json.gz")).write_bytes(gzip.compress(raw, mtime=0))


directory = json.loads((root / "data/stations/hk.json").read_text())
points = {}
metro = list(rows("mtr_lines_and_stations"))
light = list(rows("light_rail_routes_and_stops"))


def station(code, number, lr):
    return "hk-" + (number.zfill(3) if lr else {"EXC": "EXH"}.get(code, code).lower())


for lr, table in enumerate((metro, light)):
    for line, _, code, num, zh, name, _ in table:
        key = station(code, num, lr)
        local = directory[key[3:]]
        codes = list(dict.fromkeys([local["code"], code]))
        aliases = [zh, name]
        if code == "SUW":
            aliases.append("SWT")
        if key == "hk-250":
            aliases += ["屯門泳池", "屯门泳池", "Tuen Mun Swimming Pool"]
        if local["type"] != ("light-rail" if lr else "metro"):
            raise ValueError(key)
        record = points.setdefault(
            key,
            dict(
                name=name,
                zh=local["zh"].removesuffix("站"),
                zhHant=zh,
                codes=codes,
                station=key,
                position=local["position"],
                fareIds={},
                aliases=aliases,
            ),
        )
        if (
            record["codes"] != codes
            or record["name"] != name
            or record["fareIds"].setdefault(line, num) != num
        ):
            raise ValueError((key, line))
race = directory["rac"]
points["hk-rac"] = dict(
    station="hk-rac",
    name="Racecourse",
    zh="马场",
    zhHant="馬場",
    codes=["RAC"],
    position=race["position"],
    fareIds={"EAL": "70"},
    special=True,
)
if len(points) != 166:
    raise ValueError("Review changed MTR station coverage")
write("points", points)
