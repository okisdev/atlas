import {
  GraduationCapIcon,
  HelicopterIcon,
  HospitalIcon,
  LocomotiveIcon,
  MapPinIcon,
  PlaneIcon,
  ShapesIcon,
  ShipIcon,
  SubwayIcon,
  TramIcon,
} from '@mokiea/react/icon';
import type { Airport, OrganizationKind, PageStation as Station } from 'atlas-pipeline/formats';
import type { Kind } from './kinds.ts';
import { FLAGLESS, KIND, TYPE } from './signs.ts';

/** The sign of a category, or of a type within it. */
export function KindIcon({ kind, type }: { kind: string; type?: string }) {
  const Sign = (type !== undefined && TYPE[type]) || KIND[kind as Kind['id']] || ShapesIcon;
  return <Sign />;
}

export function AirportIcon({ airport: { type } }: { airport: Airport }) {
  if (type === 'heliport') return <HelicopterIcon />;
  return type === 'seaplane' ? <ShipIcon /> : <PlaneIcon />;
}

export function StationIcon({ station: { type } }: { station: Station }) {
  if (type === 'metro') return <SubwayIcon />;
  return type === 'light-rail' ? <TramIcon /> : <LocomotiveIcon />;
}

export function OrganizationIcon({ kind }: { kind: OrganizationKind }) {
  return kind === 'hospitals' ? <HospitalIcon /> : <GraduationCapIcon />;
}

export function Flag({ place }: { place: string }) {
  if (FLAGLESS.includes(place)) return <MapPinIcon />;
  return <img className="flag" src={`/flags/${place}.png`} alt="" loading="lazy" />;
}
