import { MapIcon } from '@mokiea/react/icon';
import { areaRegions, type AreaFile } from '../areas.ts';
import { type Asked, useAsked, Waiting } from './address.tsx';
import { areasAt, citiesIn, readAreas } from './area-map.ts';
import { placeName } from './directory.ts';
import { useWords } from './language.ts';
import { Sign } from './mark.tsx';
import { None } from './none.tsx';
import { AreaRow, CityRow, Head, PlaceRow, type Shared } from './panel.tsx';
import { useMore } from './stores.tsx';

export function useAreas(region?: string) {
  return useAsked(region && areaRegions.has(region) ? region : undefined, readAreas);
}

export function AreaCard({ route, directory, go, areas }: Shared & { areas: Asked<AreaFile> }) {
  const words = useWords();
  const { place, area } = route;
  const { value } = areas;
  const all = area === 'all';
  const current = value?.features.find(({ properties }) => properties.id === area)?.properties;
  const center =
    route.city && all ? directory.cities.find((c) => c.id === route.city && c.region === place) : undefined;
  const list = all && value ? areasAt(value, route.city) : [];
  const cities = current ? citiesIn(current, directory.cities) : [];
  const parent = current?.level === 'district' ? cities[0] : center;
  const district = Boolean(route.city) || list[0]?.level === 'district';
  const rows = [...list, ...cities].sort((a, b) => a[words.field].localeCompare(b[words.field], words.tag));
  const { shown, more } = useMore(rows.length);
  const supported = place && areaRegions.has(place);
  const title = current?.[words.field] ?? (all && value ? (district ? words.districts : words.divisions) : words.areas);
  return (
    <>
      <Head
        title={title}
        mark={
          <Sign>
            <MapIcon />
          </Sign>
        }
        note={parent?.[words.field] ?? (supported && placeName(place, words))}
        back={parent ? { place, city: parent.id } : { place, area: current ? 'all' : undefined }}
        go={go}
      />
      {!supported || (value && ((!all && !current) || (all && route.city && !center))) ? (
        <None>{words.missing}</None>
      ) : !value ? (
        <Waiting {...areas} />
      ) : (
        <>
          {!rows.length && <None>{words.empty}</None>}
          <ul className="rows">
            {rows
              .slice(0, shown)
              .map((row) =>
                'level' in row ? (
                  <AreaRow key={row.id} area={row} go={go} />
                ) : (
                  <CityRow key={row.id} city={row} go={go} />
                ),
              )}
            {more && <li>{more}</li>}
            {current && <PlaceRow place={place} go={go} />}
          </ul>
          <small className="credit">
            <a href="/areas/NOTICE.txt" target="_blank" rel="noreferrer">
              {words.guide.source}
            </a>
          </small>
        </>
      )}
    </>
  );
}
