import type {
  JpHub,
  JpOperator,
  JpRailStation,
  JpRailTrack,
  JpServiceLine,
  RailPoint,
  Viewport,
} from 'atlas-pipeline/formats';
import { useEffect, useMemo, useState } from 'react';
import type { JpLiveLine, JpStatusBoard, JpTrainBoard } from '../jp-board.ts';
import {
  isJpRail,
  jpCore,
  jpExits,
  jpLiveStatus,
  jpLiveTrains,
  jpNetwork,
  jpOverview,
  jpScheduleFeed,
  jpServiceShapes,
  jpTrackCell,
  jpWalks,
  planJpJourney,
  resolveJpStation,
  toeiLiveLineOf,
  type JpCore,
  type JpRoutePlan,
} from '../search/jp-rail.ts';
import { useAsked } from './address.tsx';
import type { MapPoint } from './points.ts';
import type { Playback } from './rail-player.tsx';
import type { Route } from './route.ts';

type Frame = [number, number, number, number];

function frameOf(points: RailPoint[]): Frame | undefined {
  if (!points.length) return undefined;
  let w = 180;
  let s = 90;
  let e = -180;
  let n = -90;
  for (const [x, y] of points) {
    if (x < w) w = x;
    if (y < s) s = y;
    if (x > e) e = x;
    if (y > n) n = y;
  }
  return w === 180 ? undefined : [w, s, e, n];
}

function bearingOf(a: RailPoint, b: RailPoint): number {
  const dx = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) * Math.PI) / 360);
  const dy = b[1] - a[1];
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

async function loadCells(key: string): Promise<JpRailTrack[]> {
  const files = key.split(',').filter(Boolean);
  const out: JpRailTrack[] = [];
  let idx = 0;
  async function worker() {
    while (idx < files.length) out.push(...(await jpTrackCell(files[idx++])));
  }
  await Promise.all(Array.from({ length: Math.min(files.length, 3) }, worker));
  return out;
}

async function loadCoreKey() {
  return jpCore();
}
async function loadOverviewKey() {
  return jpOverview();
}
async function loadNetworkKey() {
  return jpNetwork();
}
async function loadWalksKey() {
  return jpWalks();
}
async function loadExitsKey() {
  return jpExits();
}
async function loadShapesKey(shard: string) {
  return jpServiceShapes(Number(shard));
}

export interface JpRailView {
  active: boolean;
  core: ReturnType<typeof useAsked<JpCore>>;
  operator?: JpOperator;
  service?: JpServiceLine;
  hub?: JpHub;
  station?: JpRailStation;
  liveLine?: JpLiveLine;
  liveStatus?: JpStatusBoard;
  liveTrains?: JpTrainBoard;
  liveFailed?: boolean;
  walks: ReturnType<typeof useAsked<Awaited<ReturnType<typeof jpWalks>>>>;
  exits: ReturnType<typeof useAsked<Awaited<ReturnType<typeof jpExits>>>>;
  plan?: JpRoutePlan;
  tracks?: GeoJSON.FeatureCollection;
  journey?: GeoJSON.FeatureCollection;
  playback?: Playback;
  bounds?: Frame;
  spot?: { name: string; zh?: string; zhHant?: string; position: RailPoint };
  pins: MapPoint[];
  failed?: { retry: () => void };
}

export function useJpRail(route: Route, viewport?: Viewport): JpRailView {
  const active = isJpRail(route);
  const core = useAsked(active ? 'jp' : undefined, loadCoreKey);
  const overview = useAsked(active ? 'jp' : undefined, loadOverviewKey);
  const net = useAsked(active ? 'jp' : undefined, loadNetworkKey);
  const needWalks =
    active &&
    (Boolean(route.hub || route.station) || (Boolean(route.from) && Boolean(route.to)) || route.layer === 'route');
  const walks = useAsked(needWalks ? 'jp' : undefined, loadWalksKey);
  const needExits = active && Boolean(route.hub || route.station);
  const exits = useAsked(needExits ? 'jp' : undefined, loadExitsKey);

  const data = core.value;
  const operator = data && route.operator ? data.operatorById.get(route.operator) : undefined;
  const service = data && route.line ? data.serviceById.get(route.line) : undefined;
  const hub = data && route.hub ? data.hubById.get(route.hub) : undefined;
  const station = data ? resolveJpStation(data, route.station) : undefined;

  const shapes = useAsked(service ? String(service.shapeShard) : undefined, loadShapesKey);
  const liveLine = service ? toeiLiveLineOf(service) : undefined;
  const toeiSched = useAsked(liveLine ? 'toei' : undefined, jpScheduleFeed);

  // Poll keyless Toei live status when active, and live trains when viewing a Toei live line
  const [liveStatus, setLiveStatus] = useState<JpStatusBoard>();
  const [liveTrains, setLiveTrains] = useState<JpTrainBoard>();
  const [liveFailed, setLiveFailed] = useState(false);

  useEffect(() => {
    if (!active) return;
    let stop = false;
    const poll = () => {
      jpLiveStatus().then(
        (board) => {
          if (!stop) {
            setLiveStatus(board);
            setLiveFailed(false);
          }
        },
        () => {
          if (!stop) setLiveFailed(true);
        },
      );
    };
    poll();
    const timer = setInterval(poll, 45_000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [active]);

  useEffect(() => {
    if (!active || !liveLine) {
      setLiveTrains(undefined);
      return;
    }
    let stop = false;
    const poll = () => {
      jpLiveTrains(liveLine).then(
        (board) => {
          if (!stop) setLiveTrains(board);
        },
        () => {
          if (!stop) setLiveTrains(undefined);
        },
      );
    };
    poll();
    const timer = setInterval(poll, 20_000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [active, liveLine]);

  // Load high-zoom physical KD-tree track cells intersecting the current viewport
  const cells = useMemo(() => {
    if (!active || !net.value || !viewport || viewport.zoom < 9 || route.layer === 'ridership') return [];
    return net.value.cells.filter(
      ({ frame: [w, s, e, n] }) =>
        viewport.west <= e && viewport.east >= w && viewport.north >= s && viewport.south <= n,
    );
  }, [active, net.value, viewport, route.layer]);

  const cellTracks = useAsked(
    cells.length > 0 && cells.length <= 10 ? cells.map((c) => c.file).join(',') : undefined,
    loadCells,
  );

  const plan = useMemo(() => {
    if (!data || !walks.value || !route.from || !route.to) return undefined;
    return planJpJourney(data, walks.value, route.from, route.to);
  }, [data, walks.value, route.from, route.to]);

  // Build map railways GeoJSON (overview / physical KD-tree tracks / service shape / ridership heatmap)
  const tracks = useMemo<GeoJSON.FeatureCollection | undefined>(() => {
    if (!active || !data) return undefined;
    const features: GeoJSON.Feature[] = [];

    // 1. S12-25 nationwide daily ridership heatmap
    if (route.layer === 'ridership') {
      for (const st of data.stations) {
        if (!st.ridership || st.ridership < 1000) continue;
        features.push({
          type: 'Feature',
          properties: {
            volume: true,
            count: st.ridership,
            code: st.id,
            name: st.name,
            zh: st.zh,
            zhHant: st.zhHant,
          },
          geometry: { type: 'Point', coordinates: st.position },
        });
      }
      return { type: 'FeatureCollection', features };
    }

    // 2. Highlighted single service line with stopping-tier support
    if (service) {
      const segs = shapes.value?.[service.id];
      if (segs?.length) {
        for (const coordinates of segs) {
          features.push({
            type: 'Feature',
            properties: { line: service.id, color: service.color, service: false },
            geometry: { type: 'LineString', coordinates },
          });
        }
      } else {
        const coords = service.stops
          .map((id) => data.stationById.get(id)?.position)
          .filter((p): p is RailPoint => Boolean(p));
        if (coords.length >= 2) {
          features.push({
            type: 'Feature',
            properties: { line: service.id, color: service.color, sketch: true },
            geometry: { type: 'LineString', coordinates: coords },
          });
        }
      }
      const activeTier = route.tier ? service.tiers?.find((t) => t.id === route.tier) : undefined;
      const stopIds = activeTier?.stops.length ? activeTier.stops : service.stops;
      const tierColor = activeTier?.color ?? service.color;
      for (let i = 0; i < stopIds.length; i++) {
        const st = data.stationById.get(stopIds[i]);
        if (!st) continue;
        features.push({
          type: 'Feature',
          properties: {
            urban: true,
            color: tierColor,
            code: st.id,
            rank: i === 0 || i === stopIds.length - 1 ? 0 : 1,
            name: st.name,
            zh: st.zh,
            zhHant: st.zhHant,
          },
          geometry: { type: 'Point', coordinates: st.position },
        });
      }
      return { type: 'FeatureCollection', features };
    }

    // 3. Operator filter or general Japan network view
    const opServices = operator
      ? new Set(
          data.services
            .filter((s) => s.operator === operator.id || s.operators?.includes(operator.id))
            .map((s) => s.id),
        )
      : undefined;
    const modeFilter = route.tier && route.tier !== 'all' ? route.tier : undefined;

    if (cellTracks.value && !opServices && !modeFilter) {
      for (const tr of cellTracks.value) {
        const firstSvc = tr.services[0] ? data.serviceById.get(tr.services[0]) : undefined;
        features.push({
          type: 'Feature',
          properties: {
            line: tr.services[0] ?? '',
            color: firstSvc?.color,
            kind: tr.mode === 'shinkansen' ? 'high-speed' : tr.mode === 'subway' ? 'intercity' : 'conventional',
            service: Boolean(tr.service),
          },
          geometry: { type: 'LineString', coordinates: tr.path },
        });
      }
    } else if (overview.value) {
      for (const [id, color, mode, paths] of overview.value) {
        if (opServices && !opServices.has(id)) continue;
        if (modeFilter && mode !== modeFilter) continue;
        features.push({
          type: 'Feature',
          properties: { line: id, color, service: false },
          geometry: { type: 'MultiLineString', coordinates: paths },
        });
      }
    }

    // Low-zoom major transfer hub markers
    for (const h of data.hubs) {
      if (h.stations.length < 3 && h.id.startsWith('jp-hub-0')) continue;
      if (operator && !h.operators.includes(operator.id)) continue;
      features.push({
        type: 'Feature',
        properties: {
          code: h.stations[0],
          rank: -h.stations.length,
          name: h.name.replace(/ Complex$/i, ''),
          zh: h.zh,
          zhHant: h.zhHant,
        },
        geometry: { type: 'Point', coordinates: h.position },
      });
    }

    return { type: 'FeatureCollection', features };
  }, [active, data, route.layer, route.tier, service, shapes.value, operator, cellTracks.value, overview.value]);

  // Planned journey overlay on the `journey` source
  const journey = useMemo<GeoJSON.FeatureCollection | undefined>(() => {
    if (!data || !plan) return undefined;
    const features: GeoJSON.Feature[] = [];
    const shownStops = new Set<string>();
    for (const leg of plan.legs) {
      const ids = leg.kind === 'ride' && leg.stops?.length ? leg.stops : [leg.from, leg.to];
      const coords = ids.map((id) => data.stationById.get(id)?.position).filter((p): p is RailPoint => Boolean(p));
      if (coords.length >= 2) {
        features.push({
          type: 'Feature',
          properties: { color: leg.color },
          geometry: { type: 'LineString', coordinates: coords },
        });
      }
      for (const sid of [leg.from, leg.to]) {
        if (shownStops.has(sid)) continue;
        shownStops.add(sid);
        const st = data.stationById.get(sid);
        if (st) {
          features.push({
            type: 'Feature',
            properties: {
              name: st.name,
              zh: st.zh,
              zhHant: st.zhHant,
              rank: sid === plan.from || sid === plan.to ? 0 : 1,
            },
            geometry: { type: 'Point', coordinates: st.position },
          });
        }
      }
    }
    return { type: 'FeatureCollection', features };
  }, [data, plan]);

  // Live Toei in-service train markers on `vehicles` source
  const playback = useMemo<Playback | undefined>(() => {
    if (!liveTrains?.trains.length || !toeiSched.value) return undefined;
    const stops = toeiSched.value.stops;
    const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
    for (const tr of liveTrains.trains) {
      const fromPos = stops[tr.from]?.position;
      if (!fromPos) continue;
      const toPos = tr.to ? stops[tr.to]?.position : undefined;
      const coords: RailPoint = toPos ? [(fromPos[0] + toPos[0]) / 2, (fromPos[1] + toPos[1]) / 2] : fromPos;
      features.push({
        type: 'Feature',
        properties: {
          number: tr.number,
          solo: true,
          stopped: !toPos,
          bearing: toPos ? bearingOf(fromPos, toPos) : 0,
        },
        geometry: { type: 'Point', coordinates: coords },
      });
    }
    return features.length ? { data: { type: 'FeatureCollection', features } } : undefined;
  }, [liveTrains, toeiSched.value]);

  // Clickable pins for stations / hubs / exits at high zoom
  const pins = useMemo<MapPoint[]>(() => {
    if (!active || !data) return [];
    const list: MapPoint[] = [];
    if (station) {
      list.push({ ...station, type: 'railway', region: 'jp' });
      const stExits = exits.value?.[station.id];
      if (stExits) {
        for (const ex of stExits.slice(0, 60)) {
          const label = ex.ref || ex.name || ex.local || 'Exit';
          list.push({
            id: 'jp-exit-' + ex.id,
            name: label,
            zh: ex.local || label,
            zhHant: ex.local || label,
            position: ex.position,
            type: 'entrance',
            region: 'jp',
          });
        }
      }
      return list;
    }
    if (hub) {
      for (const sid of hub.stations) {
        const st = data.stationById.get(sid);
        if (st) list.push({ ...st, type: 'railway', region: 'jp' });
      }
      return list;
    }
    if (service) {
      for (const sid of service.stops) {
        const st = data.stationById.get(sid);
        if (st) list.push({ ...st, type: 'railway', region: 'jp' });
      }
      return list;
    }
    if (viewport && viewport.zoom >= 10) {
      let count = 0;
      for (const st of data.stations) {
        if (operator && st.operator !== operator.id) continue;
        const [x, y] = st.position;
        if (x < viewport.west || x > viewport.east || y < viewport.south || y > viewport.north) continue;
        list.push({ ...st, type: 'railway', region: 'jp' });
        if (++count >= 250) break;
      }
    }
    return list;
  }, [active, data, station, hub, service, operator, viewport, exits.value]);

  const bounds = useMemo<Frame | undefined>(() => {
    if (!active || !data) return undefined;
    if (plan) {
      const pts = plan.legs
        .flatMap((l) => (l.stops?.length ? l.stops : [l.from, l.to]))
        .map((id) => data.stationById.get(id)?.position)
        .filter((p): p is RailPoint => Boolean(p));
      return frameOf(pts);
    }
    if (service) {
      const pts = service.stops
        .map((id) => data.stationById.get(id)?.position)
        .filter((p): p is RailPoint => Boolean(p));
      return frameOf(pts);
    }
    if (operator) {
      const pts = data.stations.filter((s) => s.operator === operator.id).map((s) => s.position);
      return frameOf(pts);
    }
    if (hub) {
      const pts = hub.stations
        .map((id) => data.stationById.get(id)?.position)
        .filter((p): p is RailPoint => Boolean(p));
      return frameOf(pts);
    }
    return undefined;
  }, [active, data, plan, service, operator, hub]);

  const spot = useMemo(() => {
    if (station) return { name: station.name, zh: station.zh, zhHant: station.zhHant, position: station.position };
    if (hub) return { name: hub.name, zh: hub.zh, zhHant: hub.zhHant, position: hub.position };
    return undefined;
  }, [station, hub]);

  const failed = [core, overview, net, cellTracks].find((s) => s.failed);

  return {
    active,
    core,
    operator,
    service,
    hub,
    station,
    liveLine,
    liveStatus,
    liveTrains,
    liveFailed,
    walks,
    exits,
    plan,
    tracks,
    journey,
    playback,
    bounds,
    spot,
    pins,
    failed,
  };
}
