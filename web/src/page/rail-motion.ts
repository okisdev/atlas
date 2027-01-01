import { kilometers } from 'atlas-pipeline/distance';
import type { RailPath, RailPoint, RailStation, RailTrip } from 'atlas-pipeline/formats';

export interface TrainSample {
  index: number;
  position?: RailPoint;
  speed?: number;
  bearing?: number;
  status: 'before' | 'stopped' | 'moving' | 'gap' | 'arrived' | 'after';
}

export function measure(path: RailPoint[]) {
  const distances = [0];
  for (let i = 1; i < path.length; i++) distances.push(distances[i - 1] + kilometers(path[i - 1], path[i]));
  const length = distances.at(-1)!;
  if (!Number.isFinite(length) || length <= 0) return;
  return (progress: number, duration: number) => {
    const ramp = Math.min(0.2, 2 / duration);
    const cruise = length / (1 - ramp);
    const elapsed = Math.min(progress, 1 - progress);
    const fraction = elapsed < ramp ? elapsed ** 2 / (2 * ramp) : elapsed - ramp / 2;
    const distance = progress > 0.5 ? length - cruise * fraction : cruise * fraction;
    let low = 0,
      high = path.length - 1;
    while (high - low > 1) {
      const middle = (high + low) >>> 1;
      if (distances[middle] <= distance) low = middle;
      else high = middle;
    }
    const [x, y] = path[low],
      [u, v] = path[high];
    const ratio = (distance - distances[low]) / (distances[high] - distances[low] || 1);
    const position: RailPoint = [x + ratio * (u - x), y + ratio * (v - y)];
    const bearing = (Math.atan2((u - x) * Math.cos((y * Math.PI) / 180), v - y) * 180) / Math.PI;
    const speed = ((cruise * 60) / duration) * Math.min(1, elapsed / ramp);
    return { position, bearing, speed };
  };
}

export function railMotion(trip: RailTrip, path: RailPath | undefined, stations: ReadonlyMap<string, RailStation>) {
  const { stops } = trip;
  const legs =
    path?.id === trip.id
      ? path.segments.map((segment, index) =>
          segment && segment.from === stops[index]?.[0] && segment.to === stops[index + 1]?.[0]
            ? measure(segment.path)
            : undefined,
        )
      : [];
  return (minute: number): TrainSample => {
    const last = stops.length - 1;
    if (minute < stops[0][2]) return { index: 0, status: 'before' };
    if (minute > stops[last][1]) return { index: last, status: 'after' };
    const index = stops.findLastIndex(([, arrival]) => arrival <= minute);
    if (index < 0) return { index: 0, status: 'gap' };
    const [code, , depart] = stops[index];
    if (index === last || minute <= depart)
      return {
        index,
        status: index === last ? 'arrived' : 'stopped',
        speed: 0,
        position: stations.get(code)?.position,
      };
    const duration = stops[index + 1][1] - depart;
    const sample = legs[index];
    if (!sample || duration <= 0) return { index, status: 'gap' };
    return { index, status: 'moving', ...sample((minute - depart) / duration, duration) };
  };
}
