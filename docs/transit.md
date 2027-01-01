# Urban transit

## Data contracts

Use the network ID to scope boarding points, services, ordered stop patterns and their schedules. Treat stop codes as strings. Only a boarding point's optional `station` refers to the global station directory. Retain all stop codes at an interchange, all visits to a repeated stop and each direction's own order. Use the source's visit number when matching predictions. Never infer a return path by reversing a list of stops.

For Singapore, start at `catalog/transit/sg/network.json` under `/latest/`. Join `times.json` by edition and pattern ID. Preserve calendar exceptions, use Asia/Singapore and allow service times beyond midnight. A bus window holds the first and last service in minutes for weekdays, Saturdays and Sundays or public holidays, in that order. A negative value denotes missing data. Do not create precise departures from frequencies. Each train run selects a profile of alternating arrival and departure seconds relative to its start and a service calendar.

Use `exits.json` for station exits and `walk.json` for directed pedestrian distances. A straight line to a place does not establish pedestrian access. Draw a schematic where `rail.json` or `shapes.json` lacks a verified segment or pattern. Read `volume.json` as monthly totals with two entries per local hour, entries then exits. Do not use these counts to label current congestion.

## Rebuild the snapshots

Retain the [Singapore Open Data Licence](https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html), retrieval date, attribution and terms for each source. Obtain the following files in a scratch directory named by `INPUT`. Use `gh api repos/OWNER/REPO/contents/PATH?ref=SHA -H 'Accept: application/vnd.github.raw+json'` with the path quoted. Only use the DataMall extracts from the bus mirror. Do not redistribute its third party patched routes.

* From [SG Bus Data](https://github.com/cheeaun/sgbusdata/tree/f0a21cb91f57a3949088f128cc2d30f5cdf0abec/data/v1/raw), save `bus-stops.datamall.json` and `bus-routes.datamall.json` as `bus-stops.json` and `bus-routes.json`.
* From [the DataMall archive](https://github.com/Plentk/LTA_DataMall_API_Output/tree/a7908ed896ca3715619a13a6ff70834022bf05aa), save `bus_services.json`, `pv_busstops/transport_node_bus_202610.csv` and `pv_train/transport_node_train_202610.csv` by basename. Require identical operator and termini before borrowing headways. Omit records without an hour from hourly totals.
* From [RailRouter](https://github.com/cheeaun/railrouter-sg/tree/ae5acc3b29539e3919200845246d919fed39ac9f/src), save `gtfs-trains.json` and `public-holidays.json` by basename. Use the embedded LTA timetables for MRT and LRT only. Keep the auxiliary map geometry separate.
* From [DataMall static downloads](https://datamall.lta.gov.sg/content/datamall/en/static-data.html), save Train Station Codes and Chinese Names, Train Station and Train Station Exit Point under `INPUT/lta/` as `Train%20Station%20Codes%20and%20Chinese%20Names.zip`, `stations.zip` and `TrainStationExit.zip`. Review new openings against LTA announcements. Do not attach exits to an adjacent station when the actual station is missing from the schedule.
* Save the [BBBike Singapore extract](https://download.bbbike.org/osm/bbbike/Singapore/) as `singapore.pbf`. Match SHA256 `4ee466c2581ff8fb9680593ac2353250ca2c53a45f3daad371699e79ec68fe69` or review a new revision of the geometry. Keep attribution to [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and retain the ODbL terms on the derived files.

Run the following from the repository root. Review the checksums, validity dates and reference stations with each revision. Preserve the existing public URLs.

```sh
uv run web/sg-transit.py "$INPUT"
uv run web/sg-rail.py "$INPUT/singapore.pbf"
uv run web/sg-shapes.py "$INPUT/singapore.pbf" "$INPUT/bus-routes.json" "$INPUT/bus-stops.json"
uv run web/sg-walk.py "$INPUT/singapore.pbf" "$INPUT/bus-stops.json"
pnpm run build
pnpm exec vp check
pnpm test
pnpm --filter atlas-web build
pnpm check:rail
```

## Live and estimated information

Request only the selected stop from the public [ArriveLah](https://github.com/cheeaun/arrivelah) service. Do not forward browser headers, a personal identifier or a user position. Only show a vehicle when the source identifies a position based estimate with valid coordinates. Handle no arrivals, an unavailable source and old data separately.

To supply an authorized local export, use `pnpm refresh:sg-status FILE` before building. The input is a JSON object containing an ISO timestamp in `updated` and one or more original LTA envelopes in `alerts` (TrainServiceAlerts), `crowding` (PCDRealTime) and `lifts` (FacilitiesMaintenance with resolved records). Do not include credentials or signed download links. Keep snapshots younger than ten minutes. Treat an absent or expired status as unknown. Check the [official rail status](https://www.mytransport.sg/trainstatus) before relying on a connection.

Use [adult card fares](https://www.ptc.gov.sg/fares/public-transport-fares-and-passes/) with the [transfer rules](https://www.ptc.gov.sg/fares/distance-fares-and-transfer-rules/). Label results as estimates. The planner uses a four hour horizon, at most four rides, a four minute transfer allowance, public walking paths up to 550 metres per link and 900 metres total. Bus travel time uses stop distances and a dwell allowance. Train fares use estimated distance and may differ from the charged distance. Do not promise a last connection, an accessible walk or concession pricing.

## Hong Kong

Use `catalog/transit/hk/network.json` to resolve MTR, Light Rail, Tramways and Peak Tram services. A stop is local to a network. Resolve the stable directory link with `station`, predictions with `arrivalCode` and fares with the line specific `fareIds`. Treat special stops separately. Keep the two airport products separate even where the station code is shared. A zero or absent price must never imply a free trip.

Use `times.json` for Transport Department frequency windows at tram termini. Respect the service calendar, local midnight and exceptions. Do not generate scheduled MTR departures or vehicle positions from arrival predictions. For current service check the [operator timetable](https://www.mtr.com.hk/en/customer/services/train_service_index.html). For predictions read the [MTR dictionary](https://opendata.mtr.com.hk/doc/Next_Train_DataDictionary_v1.7.pdf) or [Light Rail dictionary](https://opendata.mtr.com.hk/doc/LR_Next_Train_DataDictionary_v1.2.pdf). Retain special routes, diversions and distinct destinations on the same platform. Treat unavailable feeds and expired responses as unknown.

Load `indoor/{station}.json` and `walk/{station}.json` only when requested. A floor record represents one mapped area. Elevation, direction and facility indices must belong to the same release. A matched facility is a nearby graph anchor, not proof of unrestricted access. Check lift service on site. Use the outdoor links for approximate walking distances between entrances. Do not infer a paid transfer from proximity or include immigration procedures in the walk duration. Keep partial track coverage visible as a schematic.

### Validate an update

Run `pnpm refresh:hk` with no argument to retrieve MTR and Transport Department releases, or pass the input folder described below for an offline replay. Retain the current edition when source digests have not changed. Publish only after validating the complete set of generated files. Review changes to stop identities, line membership, transfer topology, coverage or fare pairs before replacing the pinned inputs. Keep the previous deployment if the refresh or any gate fails.

For a structural rebuild, prepare a clean checkout and a private `INPUT` folder.

1. From [MTR open data](https://data.gov.hk/en-data/dataset/mtr-data-routes-fares-barrier-free-facilities) save both station lists, the three fare tables and both accessibility tables by their CSV basenames. Save the Transport Department [traditional Chinese GTFS](https://static.data.gov.hk/td/pt-headway-tc/gtfs.zip) and [tram route files](https://data.gov.hk/en-data/dataset/hk-td-tis_23-routes-fares-geojson) as `gtfs.zip`, `tram.json` and `ptram.json`. Compare the SHA256 digests against `catalog/transit/hk/sources.json`.
2. Use the Lands Department [indoor map index](https://portal.csdi.gov.hk/csdi-webpage/dataset/landsd_rcd_1671437329821_60808) as `index.geojson`. Save each train station GeoJSON archive under `venues/{Venue_ID}.zip`. Obtain the PedestrianRoute layers of the [indoor network](https://portal.csdi.gov.hk/csdi-webpage/dataset/landsd_rcd_1742809197336_78665) and [pedestrian network](https://portal.csdi.gov.hk/csdi-webpage/dataset/landsd_rcd_1637222018065_52265) as `indoor.geojson` and `outdoor.geojson`. Keep the index out of published files. Retain government, Lands Department and CSDI attribution and follow the [portal terms](https://portal.csdi.gov.hk/csdi-webpage/doc/TNC).
3. Reuse the matching Geofabrik China snapshot from [the railway procedure](rail.md). Verify its digest before extracting passenger tracks. Keep OpenStreetMap attribution with the derived shapes and preserve the conditions of the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
4. Set `EDITION` to the reviewed ISO calendar date. Run the following from the repository root. Inspect the resulting names, station links, holiday exceptions, fare changes, floor anchors and missing tracks before publication.

```sh
python3 web/hk-transit.py "$INPUT" "$EDITION"
python3 web/hk-trams.py "$INPUT"
uv run web/hk-paths.py "$INPUT/china.osm.pbf"
uv run web/hk-indoor.py "$INPUT"
uv run web/hk-walk.py "$INPUT"
pnpm refresh:hk "$INPUT"
pnpm run build
pnpm exec vp check
pnpm test
pnpm --filter atlas-web build
pnpm check:rail
```
