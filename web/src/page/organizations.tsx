import {
  CalendarIcon,
  ChevronRightIcon,
  EllipsisIcon,
  GlobeIcon,
  GraduationCapIcon,
  MapPinIcon,
} from '@mokiea/react/icon';
import type { Organization, PageDirectory as Directory } from 'atlas-pipeline/formats';
import { type OrganizationKind, organizationsAt } from '../search/read.ts';
import { type Asked, Waiting } from './address.tsx';
import { isTerritoryItself, placeName } from './directory.ts';
import { EDUCATION, PUBLIC } from './kinds.ts';
import { useWords } from './language.ts';
import { Sign } from './mark.tsx';
import { None } from './none.tsx';
import { writtenName } from './number.tsx';
import { useMore } from './stores.tsx';
import { BrandRow, CityRow, Fact, FEW, Go, Head, type Shared } from './panel.tsx';

/** Reads the organizations of a place, written as `universities hk`. */
export function readOrganizations(key: string): Promise<Organization[]> {
  const [kind, place] = key.split(' ');
  return organizationsAt(kind as OrganizationKind, place);
}

/** The universities of a place, the best known first. A list among others shows a few and leads to the rest. */
export function UniversityRows({
  asked,
  total,
  whole,
  go,
  place,
}: Pick<Shared, 'go'> & {
  asked: Asked<Organization[]>;
  total: number;
  whole: boolean;
  place: string;
}) {
  const words = useWords();
  /* A brand of the directory is listed as one. */
  const listed = asked.value?.filter(({ brand }) => !brand);
  const { shown: most, more } = useMore(listed?.length ?? 0);
  if (!listed)
    return whole ? (
      <li>
        <Waiting {...asked} />
      </li>
    ) : null;
  const shown = whole ? listed.slice(0, most) : listed.length <= FEW + 1 ? listed : listed.slice(0, FEW);
  return (
    <>
      {shown.map((organization) => (
        <li key={organization.id}>
          <Go to={{ place, university: organization.id }} go={go}>
            <i aria-hidden>
              <GraduationCapIcon />
            </i>
            <b>{writtenName(organization, words)}</b>
            <small>{organization.place}</small>
          </Go>
        </li>
      ))}
      {whole && more && <li>{more}</li>}
      {!whole && shown.length < listed.length && (
        <li>
          <Go to={{ place, kind: PUBLIC.id, type: EDUCATION }} go={go}>
            <i aria-hidden>
              <EllipsisIcon />
            </i>
            <b>{words.universities(total)}</b>
            <ChevronRightIcon />
          </Go>
        </li>
      )}
    </>
  );
}

export function UniversityCard({
  id,
  place,
  asked,
  directory,
  go,
}: Pick<Shared, 'go'> & { id: string; place: string; asked: Asked<Organization[]>; directory: Directory }) {
  const words = useWords();
  const found = asked.value?.find((organization) => organization.id === id);
  const title = found ? writtenName(found, words) : words.university;
  const city = directory.cities.find((city) => city.id === found?.city);
  const brand = directory.brands.find((brand) => brand.id === found?.brand);
  return (
    <>
      <Head
        title={title}
        mark={
          <Sign>
            <GraduationCapIcon />
          </Sign>
        }
        note={[found?.name, found?.local, placeName(place, words)]
          .filter((part, index, all) => part && part !== title && all.indexOf(part) === index)
          .join(' · ')}
        back={{ place, kind: PUBLIC.id, type: EDUCATION }}
        go={go}
      />
      {!asked.value ? (
        <Waiting {...asked} />
      ) : !found ? (
        <None>{words.missing}</None>
      ) : (
        <dl className="facts">
          <Fact
            sign={<GlobeIcon />}
            label={words.website}
            values={found.url ? [found.url] : []}
            href={(address) => address}
            show={(address) => new URL(address).hostname.replace(/^www\./, '')}
          />
          <Fact
            sign={<CalendarIcon />}
            label={words.founded}
            values={found.established ? [String(found.established)] : []}
          />
          <Fact
            sign={<MapPinIcon />}
            label={words.city}
            values={city || found.place === placeName(place, words) ? [] : [found.place]}
          />
          <Fact
            sign={<MapPinIcon />}
            label={words.position}
            values={found.near ? [] : [found.position.toReversed().join(', ')]}
          />
        </dl>
      )}
      <ul className="rows">
        {brand && <BrandRow brand={brand} directory={directory} go={go} />}
        {city && !isTerritoryItself(city) && <CityRow city={city} go={go} />}
      </ul>
    </>
  );
}
