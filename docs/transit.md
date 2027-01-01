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
