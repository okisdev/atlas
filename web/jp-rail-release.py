#!/usr/bin/env python3
"""Refresh and validate open Japan rail & tram schedules and fares as a single verified unit.

Checks keyless CC BY 4.0 Toei ODPT endpoints and the 9 open CC BY / CC0 GTFS-JP feeds
against retention and file-size gates before updating data/generated/jp-rail/{schedules,fares}/.

Modes:
  --check-only   CI-safe verification: downloads all 9 open GTFS-JP feeds plus 4 lightweight
                 Toei ODPT canary endpoints (Railway, Station, TrainType, TrainInformation)
                 and validates them without hammering ODPT bulk endpoints.
  LOCAL_DIR      Validates (or updates, without --check-only) from a local scratch directory
                 containing odpt/ and gtfs/.
  (default)      Full polite refresh (with rate pacing and 429 backoff) of ODPT + GTFS-JP.
"""

from __future__ import annotations

import gzip
import json
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SCHED_BASE = ROOT / "data/generated/jp-rail/schedules"
FARES_BASE = ROOT / "data/generated/jp-rail/fares"
ODPT_API = "https://api-public.odpt.org/api/v4/"
GTFS_API = "https://api.gtfs-data.jp/v2/"

GTFS_SOURCES: dict[str, str] = {
    "hirosakicity_kounan-tetsudou.zip": GTFS_API
    + "organizations/hirosakicity/feeds/kounan-tetsudou/files/feed.zip?rid=current",
    "yamagatatetsudo_flowerliner.zip": GTFS_API
    + "organizations/yamagatatetsudo/feeds/flowerliner/files/feed.zip?rid=current",
    "chitetsu_chitetsushinaidensha.zip": GTFS_API
    + "organizations/chitetsu/feeds/chitetsushinaidensha/files/feed.zip?rid=current",
    "aketetsu_akechirailway.zip": GTFS_API
    + "organizations/aketetsu/feeds/akechirailway/files/feed.zip?rid=current",
    "isetetu_iserailway.zip": GTFS_API + "organizations/isetetu/feeds/iserailway/files/feed.zip?rid=current",
    "asatetu_asakaigantetsudo.zip": GTFS_API
    + "organizations/asatetu/feeds/asakaigantetsudo/files/feed.zip?rid=current",
    "tosaden-kotsu_GTFS-Tosadentraffic_Streetcar.zip": GTFS_API
    + "organizations/tosaden-kotsu/feeds/GTFS-Tosadentraffic_Streetcar/files/feed.zip?rid=current",
    "kumamoto-shiden_kumamotoshiden.zip": GTFS_API
    + "organizations/kumamoto-shiden/feeds/kumamotoshiden/files/feed.zip?rid=current",
    "kumamotodentetsu_kumamotodentetsu.zip": GTFS_API
    + "organizations/kumamotodentetsu/feeds/kumamotodentetsu/files/feed.zip?rid=current",
}

TOEI_RAILWAYS = [
    "odpt.Railway:Toei.Asakusa",
    "odpt.Railway:Toei.Mita",
    "odpt.Railway:Toei.Shinjuku",
    "odpt.Railway:Toei.Oedo",
    "odpt.Railway:Toei.Arakawa",
    "odpt.Railway:Toei.NipporiToneri",
]
TOEI_CALENDARS = [
    "odpt.Calendar:Weekday",
    "odpt.Calendar:SaturdayHoliday",
    "odpt.Calendar:Saturday",
    "odpt.Calendar:Holiday",
]


def read_gz(path: Path):
    body = gzip.decompress(path.read_bytes())
    if len(body) > 14 * 1024 * 1024:
        raise ValueError(f"Oversized file: {path.name}")
    return json.loads(body)


def fetch(url: str, limit: int = 8 * 1024 * 1024, retries: int = 4) -> bytes:
    req = Request(url, headers={"User-Agent": "atlas-jp-rail-release/1.0"})
    orig_host = urlsplit(url).hostname
    for attempt in range(retries):
        try:
            with urlopen(req, timeout=30) as resp:
                final = urlsplit(resp.url)
                host_ok = final.hostname == orig_host or (
                    orig_host == "api.gtfs-data.jp"
                    and final.hostname is not None
                    and (final.hostname.endswith(".s3.amazonaws.com") or final.hostname.endswith(".gtfs-data.jp"))
                )
                if resp.status != 200 or final.scheme != "https" or not host_ok:
                    raise ValueError(f"Unexpected response for {url}: {resp.status} ({final.hostname})")
                raw = resp.read(limit + 1)
            if not raw or len(raw) > limit:
                raise ValueError(f"Empty or oversized response for {url}")
            return raw
        except HTTPError as err:
            if err.code == 429 and attempt + 1 < retries:
                delay = min(15.0, float(err.headers.get("Retry-After") or (1.5 * (2**attempt))))
                time.sleep(delay)
                continue
            raise
    raise RuntimeError(f"Failed to fetch {url}")


def download_gtfs(gtfs_dir: Path) -> None:
    gtfs_dir.mkdir(parents=True, exist_ok=True)

    def fetch_gtfs(item: tuple[str, str]) -> None:
        fname, url = item
        (gtfs_dir / fname).write_bytes(fetch(url, limit=16 * 1024 * 1024))

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(fetch_gtfs, GTFS_SOURCES.items()))


def check_live_canary() -> None:
    """CI-safe live verification: 4 ODPT canary endpoints + all 9 open GTFS-JP feeds."""
    old_index = read_gz(SCHED_BASE / "index.json.gz")
    old_by_id = {f["id"]: f for f in old_index["feeds"]}

    railways = json.loads(fetch(ODPT_API + "odpt:Railway?odpt:operator=odpt.Operator:Toei"))
    stations = json.loads(fetch(ODPT_API + "odpt:Station?odpt:operator=odpt.Operator:Toei"))
    types = json.loads(fetch(ODPT_API + "odpt:TrainType?odpt:operator=odpt.Operator:Toei"))
    status = json.loads(fetch(ODPT_API + "odpt:TrainInformation?odpt:operator=odpt.Operator:Toei"))
    if len(railways) < 6 or len(stations) < 140 or len(types) < 5 or len(status) < 6:
        raise ValueError(
            f"Incomplete Toei ODPT canary: rw={len(railways)} st={len(stations)} tt={len(types)} info={len(status)}"
        )

    # Validate all 9 GTFS-JP feeds end-to-end against directory & retention gates
    sys.path.insert(0, str(ROOT / "web"))
    import importlib.util

    spec = importlib.util.spec_from_file_location("jp_rail_schedules", ROOT / "web/jp-rail-schedules.py")
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    directory = read_gz(ROOT / "data/generated/jp-rail/directory.json.gz")
    services = read_gz(ROOT / "data/generated/jp-rail/network/services.json.gz")
    matcher = mod.StationMatcher(directory)

    with tempfile.TemporaryDirectory() as work:
        gtfs_dir = Path(work) / "gtfs"
        download_gtfs(gtfs_dir)
        changed = []
        for feed_spec in mod.GTFS_FEEDS:
            meta, _feed, _fares = mod.build_gtfs(
                feed_spec, gtfs_dir / feed_spec["file"], matcher, services, directory["lines"]
            )
            prev = old_by_id[feed_spec["id"]]
            if meta["matchedStations"] < int(prev["matchedStations"] * 0.9):
                raise ValueError(f"Station retention dropped for {feed_spec['id']}")
            if meta["trips"] < int(prev["trips"] * 0.8):
                raise ValueError(f"Trip retention dropped for {feed_spec['id']}")
            if prev["fares"] > 10 and meta["fares"] < int(prev["fares"] * 0.9):
                raise ValueError(f"Fare retention dropped for {feed_spec['id']}")
            if meta["sha256"] != prev["sha256"]:
                changed.append(feed_spec["id"])

    print(
        f"Japan open rail check passed: Toei ODPT canary ok ({len(railways)} lines, {len(stations)} stations), "
        f"9/9 GTFS-JP feeds validated" + (f" ({len(changed)} updated upstream)." if changed else " (current).")
    )


def download_all(stage: Path) -> None:
    odpt_dir = stage / "odpt"
    gtfs_dir = stage / "gtfs"
    odpt_dir.mkdir(parents=True)

    for name, query in [
        ("Railway.json", "odpt:Railway?odpt:operator=odpt.Operator:Toei"),
        ("Station.json", "odpt:Station?odpt:operator=odpt.Operator:Toei"),
        ("TrainType.json", "odpt:TrainType?odpt:operator=odpt.Operator:Toei"),
    ]:
        (odpt_dir / name).write_bytes(fetch(ODPT_API + query))
        time.sleep(0.25)

    stations = json.loads((odpt_dir / "Station.json").read_text("utf-8"))

    # Polite sequential fetching avoids ODPT HTTP 429 rate limits.
    tt_rows: list[dict] = []
    for rw in TOEI_RAILWAYS:
        for cal in TOEI_CALENDARS:
            raw = fetch(f"{ODPT_API}odpt:TrainTimetable?odpt:railway={rw}&odpt:calendar={cal}", limit=16 * 1024 * 1024)
            tt_rows.extend(json.loads(raw))
            time.sleep(0.25)
    (odpt_dir / "TrainTimetable_full.json").write_text(
        json.dumps(tt_rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    fare_rows: list[dict] = []
    for sid in sorted({s["owl:sameAs"] for s in stations}):
        raw = fetch(f"{ODPT_API}odpt:RailwayFare?odpt:fromStation={sid}", limit=2 * 1024 * 1024)
        fare_rows.extend(json.loads(raw))
        time.sleep(0.25)
    (odpt_dir / "RailwayFare_full.json").write_text(
        json.dumps(fare_rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    download_gtfs(gtfs_dir)


def validate_and_apply(stage_input: Path, check_only: bool) -> None:
    old_index = read_gz(SCHED_BASE / "index.json.gz")
    old_by_id = {f["id"]: f for f in old_index["feeds"]}
    today = datetime.now(timezone(timedelta(hours=9))).date().isoformat()

    with tempfile.TemporaryDirectory() as build_work:
        ws = Path(build_work)
        (ws / "web").mkdir()
        (ws / "data/generated/jp-rail/network").mkdir(parents=True)
        shutil.copyfile(ROOT / "web/jp-rail-schedules.py", ws / "web/jp-rail-schedules.py")
        shutil.copyfile(
            ROOT / "data/generated/jp-rail/directory.json.gz",
            ws / "data/generated/jp-rail/directory.json.gz",
        )
        shutil.copyfile(
            ROOT / "data/generated/jp-rail/network/services.json.gz",
            ws / "data/generated/jp-rail/network/services.json.gz",
        )

        subprocess.run(
            [sys.executable, str(ws / "web/jp-rail-schedules.py"), str(stage_input), today],
            check=True,
            timeout=120,
        )

        new_sched = ws / "data/generated/jp-rail/schedules"
        new_fares = ws / "data/generated/jp-rail/fares"
        new_index = read_gz(new_sched / "index.json.gz")
        new_by_id = {f["id"]: f for f in new_index["feeds"]}

        if set(new_by_id) != set(old_by_id):
            raise ValueError(f"Feed set changed: {sorted(new_by_id)} vs {sorted(old_by_id)}")

        for fid, prev in old_by_id.items():
            cur = new_by_id[fid]
            if cur["matchedStations"] < int(prev["matchedStations"] * 0.9):
                raise ValueError(f"Station retention dropped for {fid}: {cur['matchedStations']} < {prev['matchedStations']}")
            if cur["trips"] < int(prev["trips"] * 0.8):
                raise ValueError(f"Trip retention dropped for {fid}: {cur['trips']} < {prev['trips']}")
            if prev["fares"] > 10 and cur["fares"] < int(prev["fares"] * 0.9):
                raise ValueError(f"Fare retention dropped for {fid}: {cur['fares']} < {prev['fares']}")
            read_gz(new_sched / (cur["file"] + ".gz"))
            if cur.get("fareFile"):
                read_gz(new_fares / (cur["fareFile"] + ".gz"))

        changed = [fid for fid in old_by_id if new_by_id[fid]["sha256"] != old_by_id[fid]["sha256"]]
        if not changed:
            print("Japan open rail schedules and fares are current.")
            return
        if check_only:
            print(f"Japan open rail feeds validated ({len(changed)} updates available): {', '.join(changed)}")
            return

        for src_dir, dst_dir in ((new_sched, SCHED_BASE), (new_fares, FARES_BASE)):
            for p in src_dir.glob("*.json.gz"):
                tmp = dst_dir / (p.name + ".tmp")
                shutil.copyfile(p, tmp)
                tmp.replace(dst_dir / p.name)
        print(f"Updated Japan open rail schedules and fares ({today}): {', '.join(changed)}")


def main() -> None:
    args = [a for a in sys.argv[1:] if a != "--check-only"]
    check_only = "--check-only" in sys.argv[1:]
    if len(args) > 1:
        raise ValueError("Usage: web/jp-rail-release.py [LOCAL_SCRATCH_DIR] [--check-only]")
    if len(args) == 1:
        validate_and_apply(Path(args[0]), check_only)
    elif check_only:
        check_live_canary()
    else:
        with tempfile.TemporaryDirectory() as work:
            stage = Path(work)
            download_all(stage)
            validate_and_apply(stage, check_only=False)


if __name__ == "__main__":
    main()
