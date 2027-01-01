# Railway data

## Source rules

Keep the passenger schedule, stations and physical network separate. The [Chinese Railway GTFS feed by Jeremy Gao](https://github.com/wensimehrp/chinese-railway-gtfs/releases) uses [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Preserve attribution, the release tag and the SHA256 digests. Dates are origin service days in Asia/Shanghai. Convert times to minutes without wrapping at midnight. A slash separates train numbers used by the same service. Never join different editions by train number alone.

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the railway geometry, infrastructure and source coordinates under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep this derived database separate from the directory. Attribute the map and expose both the track files and the routing method when redistributing it. Track length sums physical sections, including parallel tracks. A line near a station does not establish passenger service. A named train route in the map does not establish the train's operating days or passenger stops.

## Rebuild

1. Download the chosen release with `gh release download TAG --repo wensimehrp/chinese-railway-gtfs --pattern output_gtfs.zip --dir INPUT`. Put `coordinates.csv` from the same tag in that folder. Verify the archive digest against the release before importing it with `pnpm refresh:rail TAG INPUT`. Keep the original archive outside the repository.
2. For a physical network refresh, obtain the [Geofabrik China extract](https://download.geofabrik.de/asia/china.html) for the reviewed date. Verify its digest and run `uv run web/rail.py PATH` with a built station directory. Use a clean output directory for the new extract. Resolve disagreements about station identity before using a new location.
3. Run `uv run web/rail-paths.py VERSION` for each changed timetable, using an ISO date. Pass `--stations FILE` to select a station file for a new edition. Regenerate paths after changing the track source. Do not fill missing segments with straight lines.
4. Run `pnpm run build`, `pnpm exec vp check`, `pnpm test` and `pnpm --filter atlas-web build`. Compare the published coverage counts and payload sizes with the previous edition. Reject an incomplete timetable or a route computed for a different sequence of calls.

## Using the files

Start at `catalog/rail/editions.json` under `/latest/`. Select one edition by the train's origin day using the inclusive `from` and `until` fields. At an intermediate station include earlier departures still in transit, even across an edition boundary. Use the service calendar for the selected edition. Never extrapolate service beyond the published dates.

Use the edition's `stations.json` for identities and `schedule.json` for service days and aliases. Use `railShard` in `pipeline/src/rail-calendar.ts` with a station ID for board files or an internal trip ID for train and path files. Null intervals have no reliable route. Show scheduled times separately from estimates. Do not present estimated positions or speeds as live telemetry or use them to calculate delays.

For a national overview, read `catalog/rail/network.json` and `overview.json`. At closer scales request only the track cells intersecting the viewport. Connect ways by shared node ID. Crossing lines may be on different levels. Use the edition's `traffic.json` index to request just the time and area windows required for playback. Missing windows do not establish a cancellation.

## Updates

Run `pnpm refresh:rail:latest` in a clean checkout with Node, pnpm, gh, unzip and uv available. The daily deployment checks the latest release before building, keeps the two checked editions for history and prepares the newer edition in the build workspace. A candidate must pass the release digest, date, size, stop coverage, service volume, geometry and asset checks. Publishing requires the full checks on main. Retain the last successful deployment when an input cannot be validated. A daily build does not write to the repository. A historical version that must stay available should be pinned in the repository with its matching path shards.

Use `pnpm check:rail` on the Worker output before publishing. Keep room for another daily edition when adjusting the station, timetable or traffic sharding. The timetable may update separately from physical track geometry. Replace the reviewed track extract separately, including its checksum and attribution.

An automated import must retain at least 90% of the prior stop codes, 80% of its trips and 8,000 origin departures on its release day. Require verified positions for at least 90% of stop codes. Review editions outside those thresholds manually. Reject a deployment with less than 65% complete paths, more than 12% missing segments or any rail file that differs from its build output. Keep the complete site within the 20,000 file deployment budget.
