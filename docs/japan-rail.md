# Japan rail data

## Source and license separation

Keep directory facts, open schedules and OpenStreetMap derived layers physically separate:

- **MLIT National Land Numerical Information (`N02-25` & `S12-25`)**: published under the Government of Japan Standard Terms of Use (Version 2.0, compatible with [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Supplies all 176 cleaned operators across 47 prefectures, 596 statutory lines, 9,513 operator-stations, 401 transfer hubs and 8,789 annual daily ridership records in `catalog/jp-rail/{index,operators,lines,stations,hubs}.json`.
- **ODPT Toei Public API**: keyless [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) data for Tokyo Metropolitan Bureau of Transportation's 6 lines (`Asakusa`, `Mita`, `Shinjuku`, `Oedo`, `Arakawa`, `NipporiToneri`). Supplies schedules (`5,600` runs), IC/ticket/child fares (`12,140` pairs) and live Cloudflare Worker status and train positions (`/transit/jp/status`, `/transit/jp/trains/:line`).
- **GTFS Data Repository Japan (9 active open rail, tram and DMV feeds)**: Konan Railway, Yamagata Railway, Akechi Railway, Ise Railway, Asa Coast Railway DMV and Tosaden Streetcar (CC BY 4.0); Toyama Chiho Railway City Tram and Kumamoto Electric Railway (CC0 1.0); Kumamoto City Tram (CC BY 2.1 JP). Each feed preserves its own license and SHA-256 digest in `catalog/jp-rail/schedules/index.json`.
- **OpenStreetMap via Geofabrik Japan extract**: [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) derived databases kept strictly separate under `catalog/jp-rail/network/` (139,161 physical tracks in 128 KD-tree cells with gauge, electrification, tunnel/bridge and yard tags, 908 passenger service systems, stopping tiers, 19 through-running corridors and station numbering/kana metadata) and `catalog/jp-rail/access/` (8,337 nationwide exits, 746 hub walking transfers across 401 hubs, and 30 mega-hub multi-level `StationPlan` floor maps and `IndoorGraph` pedestrian networks).

Non-redistributable feeds (including ODPT Challenge Limited License feeds for JR East and Kanto major private railways, raw ODPT Basic License bulk dumps, and proprietary scraped timetables) are intentionally excluded. Operators without open timetables carry `evidence: "topology"` and link out to their official sites and operation status pages.

## Rebuild

Keep large upstream archives (`N02-25_GML.zip`, `S12-25_GML.zip`, `japan-YYMMDD.osm.pbf`, raw ODPT dumps and GTFS zips) outside the repository.

1. **Directory & ridership (MLIT N02-25 + S12-25)**:
   ```sh
   uv run web/jp-rail-directory.py INPUT/N02-25_GML.zip INPUT/S12-25_GML.zip
   ```
2. **Physical tracks, services, stopping tiers, through-running & station codes/kana (Geofabrik Japan PBF)**:
   ```sh
   uv run web/jp-rail-tracks.py INPUT/japan-270101.osm.pbf 2027-01-01
   ```
3. **Open schedules & fares (Toei ODPT + 9 GTFS-JP feeds)**:
   ```sh
   uv run web/jp-rail-schedules.py INPUT/jp-rail 2027-01-02
   ```
4. **Nationwide exits, 401-hub transfer walks & 30 mega-hub indoor maps (Geofabrik Japan PBF)**:
   ```sh
   uv run web/jp-rail-access.py INPUT/japan-270101.osm.pbf 2027-01-01
   ```
5. **Build, check and test**:
   ```sh
   pnpm run build && pnpm exec vp check && pnpm test && pnpm --filter atlas-web build && pnpm check:rail
   ```

## Published layout

| Path (under `/latest/catalog/jp-rail/`) | License | Contents |
| --- | --- | --- |
| `index.json`, `operators.json`, `lines.json`, `stations.json`, `hubs.json` | CC BY 4.0 | All 176 operators, 596 statutory lines, 9,513 operator-stations, 401 hubs, S12-25 ridership |
| `network/network.json`, `overview.json`, `tracks-0..127.json` | ODbL 1.0 | 139,161 physical tracks with gauge/electrification metadata in 128 KD-tree cells |
| `network/services.json`, `service-shapes-0..15.json`, `through.json`, `station-meta.json` | ODbL 1.0 | 908 passenger services, stopping tiers, 19 through-running corridors, station codes & kana |
| `schedules/index.json`, `schedules/*.json`, `fares/*.json` | CC BY / CC0 | 10 open schedule feeds (9,312 trips) and 9 open fare tables (13,732 fares) |
| `access/index.json`, `exits.json`, `walks.json`, `indoor/*.json`, `walk/*.json` | ODbL 1.0 | 8,337 exits, 746 hub walks, 30 mega-hub multi-level floor plans & walk graphs |

Live Cloudflare Worker endpoints (keyless CC BY 4.0 Toei ODPT, strictly allowlisted):

- `GET /transit/jp/status` (30 s cache): live operation status across Toei's 6 lines.
- `GET /transit/jp/trains/:line` (15 s cache): live in-service train positions for `Asakusa`, `Mita`, `Shinjuku`, `Oedo`, `Arakawa` and `NipporiToneri`. Returns `404` without upstream calls for any unlisted line and `503` `no-store` on stale or unavailable upstream responses.

## Updates and safety gates

Run `pnpm refresh:jp-rail --check-only` (or `pnpm refresh:jp-rail` to apply verified updates locally) with `uv` available. The daily `main` deployment validates live Toei ODPT and GTFS-JP feeds in a temporary workspace against these gates:

- All 10 expected open feed IDs remain present.
- Every feed retains at least 90% of matched operator-stations and at least 80% of trips.
- Fare tables with more than 10 pairs retain at least 90% of prior fare pairs.
- Every decompressed JSON asset stays within 14 MiB and the complete built site stays within Cloudflare Workers' 20,000-file budget (`pnpm check:rail`).
