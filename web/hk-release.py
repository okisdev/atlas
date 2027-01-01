"""Refresh compatible MTR and Transport Department releases as a single verified unit."""

import csv
import gzip
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen

root = Path(__file__).resolve().parents[1]
relative = Path("data/generated/transit/hk")
base = root / relative
mtr = "https://opendata.mtr.com.hk/data/"
td = "https://static.data.gov.hk/td/"
sources = {
    name + ".csv": mtr + name + ".csv"
    for name in [
        "mtr_lines_and_stations",
        "light_rail_routes_and_stops",
        "mtr_lines_fares",
        "light_rail_fares",
        "airport_express_fares",
        "barrier_free_facility_category",
        "barrier_free_facilities",
    ]
}
sources.update(
    {
        "tram.json": td + "routes-fares-geojson/JSON_TRAM.json",
        "ptram.json": td + "routes-fares-geojson/JSON_PTRAM.json",
        "gtfs.zip": td + "pt-headway-tc/gtfs.zip",
    }
)


def read(folder, name):
    with gzip.open(folder / (name + ".json.gz")) as f:
        body = f.read(14 * 1024 * 1024 + 1)
        if len(body) > 14 * 1024 * 1024:
            raise ValueError(name)
        return json.loads(body)


def download(name):
    url = sources[name]
    limit = 32 * 1024 * 1024 if name == "gtfs.zip" else 4 * 1024 * 1024
    with urlopen(url, timeout=30) as response:
        if (
            response.status != 200
            or urlsplit(response.url).hostname != urlsplit(url).hostname
        ):
            raise ValueError(name)
        raw = response.read(limit + 1)
    if not raw or len(raw) > limit:
        raise ValueError(name)
    (stage / name).write_bytes(raw)


def rows(name):
    with (stage / (name + ".csv")).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def facilities():
    categories = {
        x["Item_Code"]: [x["Facility_En"], x["Facility_Zh"]]
        for x in rows("barrier_free_facility_category")
    }
    entries = rows("barrier_free_facilities")
    found = {}
    for row in entries:
        code = row["Key"]
        if row["Value"] not in ("Y", "N") or code not in categories:
            raise ValueError("Unknown facility")
        if row["Value"] == "Y":
            found.setdefault(row["Station_No"], []).append(
                [code, row["AJTextEn"], row["AJTextZh"]]
            )
    if len(categories) != 36 or len(entries) < 3564 or len(found) < 95:
        raise ValueError("Incomplete accessibility data")
    return dict(categories=categories, stations=found)


def assemble():
    old = read(base, "release")
    digests = {k: hashlib.sha256((stage / k).read_bytes()).hexdigest() for k in sources}
    scripts = stage / "web"
    scripts.mkdir()
    (stage / relative).mkdir(parents=True)
    (stage / "data/stations").mkdir()
    shutil.copyfile(root / "data/stations/hk.json", stage / "data/stations/hk.json")
    today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    for file in ("hk-transit.py", "hk-trams.py"):
        shutil.copyfile(root / "web" / file, scripts / file)
        subprocess.run(
            [sys.executable, str(scripts / file), str(stage), today],
            check=True,
            timeout=80,
        )
    out = stage / relative
    for name in ["points", "patterns"]:
        if read(out, name) != read(base, name):
            raise ValueError(
                "Review MTR identities and regenerate linked station geometry"
            )
    if (base / "boards.json").read_bytes() != (out / "boards.json").read_bytes():
        raise ValueError("Review arrival station list")
    previous = read(base, "surface")
    surface = read(out, "surface")
    if any(surface[k] != previous[k] for k in ["points", "patterns"]):
        raise ValueError("Review tram stops and regenerate paths")
    fares = read(out, "fares")
    if any(
        set(fares[k]["pairs"]) != set(table["pairs"])
        for k, table in read(base, "fares").items()
    ):
        raise ValueError("Review changed fare coverage")
    if (
        set(surface["frequencies"]) != set(previous["frequencies"])
        or sum(map(len, surface["frequencies"].values())) < 2800
    ):
        raise ValueError("Incomplete tram service")
    revision = dict(version=old["version"], sources=digests, facilities=facilities())
    if fares != read(base, "fares"):
        revision["fares"] = fares
    if surface != previous:
        revision["timetable"] = {k: surface[k] for k in ["calendars", "frequencies"]}
    if revision == old:
        print("The Hong Kong release is current.")
        return
    if today < old["version"]:
        raise ValueError("Future Hong Kong release")
    revision["version"] = today
    raw = gzip.compress(
        json.dumps(
            revision, ensure_ascii=False, separators=(",", ":"), allow_nan=False
        ).encode(),
        mtime=0,
    )
    with tempfile.NamedTemporaryFile(dir=base, delete=False) as handle:
        tmp = Path(handle.name)
        handle.write(raw)
    try:
        tmp.replace(base / "release.json.gz")
    finally:
        tmp.unlink(missing_ok=True)
    print("Updated Hong Kong transit release.", today)


with tempfile.TemporaryDirectory() as work:
    stage = Path(work)
    if len(sys.argv) == 2:
        for key in sources:
            shutil.copyfile(Path(sys.argv[1]) / key, stage / key)
    elif len(sys.argv) == 1:
        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(download, sources))
    else:
        raise ValueError("Expected an optional input directory")
    assemble()
