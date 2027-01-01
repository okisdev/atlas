import { serial } from 'atlas-pipeline/airframes';
import type { PageDirectory as Directory } from 'atlas-pipeline/formats';
import { type Hit, START, WHOLE, WORD } from './hit.ts';
import { airportKey, airportRoute, airportWeight, brandKey, brandRoute, brandWeight } from './names.ts';
import { marked } from './text.ts';

/** Finds the holder of a network code, an AS number, a flight or airport code and a SWIFT code. */
export function codeReader(directory: Directory) {
  const brands = new Map(directory.brands.map((brand) => [brand.id, brand]));
  const aircraft = new Map(directory.equipment.map((t) => [t.id, t]));
  const hold = (
    id: string,
    place: string | null,
    code: string,
    typed: number,
    fit: number,
    prominence: number,
  ): Hit[] => {
    const brand = brands.get(id);
    return brand
      ? [
          {
            key: brandKey(brand),
            to: brandRoute(brand, place ?? undefined),
            subject: { brand, place: place ?? undefined },
            fit,
            weight: brandWeight(brand) + (fit === WHOLE ? prominence : 0),
            evidence: marked(code, 0, typed),
          },
        ]
      : [];
  };
  const fitOf = (code: string, typed: string) => (code === typed ? WHOLE : START);

  return (text: string): Hit[] => {
    const query = text.trim().toUpperCase();
    const hits: Hit[] = [];

    const compact = query.replace(/[ -]/g, '');
    if (compact.length >= 3) {
      for (const t of directory.equipment) {
        const code = [t.icao, ...(t.iata ?? [])].find((c) => c === compact);
        const name = t.name.toUpperCase().replace(/[ -]/g, '');
        if (
          !code &&
          !name.startsWith(compact) &&
          !t.name
            .toUpperCase()
            .split(/[^A-Z0-9-]+/)
            .some((part) => part.replaceAll('-', '').startsWith(compact))
        )
          continue;
        hits.push({
          key: 'model ' + t.id,
          to: { model: t.id },
          subject: { model: t.name },
          fit: code || compact === name ? WHOLE : WORD,
          weight: code ? 310 : 100,
          evidence: code ? marked(code, 0, code.length) : undefined,
        });
      }
      if (/^[A-Z0-9]{3,16}$/.test(compact))
        for (const r of directory.registrations) {
          const reg = r.marks.find((m) => m.replaceAll('-', '') === compact);
          const label =
            reg ??
            (r.hex.includes(compact)
              ? compact
              : compact.startsWith('MSN') && serial(compact.slice(3)) === serial(r.msn)
                ? 'MSN ' + r.msn
                : undefined);
          const type = aircraft.get(r.aircraftType);
          if (type && label)
            hits.push({
              key: 'airframe ' + r.id,
              to: { airframe: r.id },
              subject: { model: type.name, mark: reg ?? r.marks.at(-1) },
              fit: WHOLE,
              weight: 620,
              evidence: marked(label, 0, label.length),
            });
        }
    }
    const asn = /^AS\s?(\d+)$/.exec(query)?.[1];
    /* A network code is often written with a space after the country: `454 00`. */
    const digits = /^(\d+|\d{3}[ -]\d{0,3})$/.test(query) ? query.replace(/\D/, '') : undefined;
    for (const { id, region, plmns, asns } of directory.carriers) {
      if (digits && digits.length > 2)
        for (const plmn of plmns)
          if (plmn.startsWith(digits)) hits.push(...hold(id, region, plmn, digits.length, fitOf(plmn, digits), 900));
      if (asn)
        for (const number of asns)
          if (String(number).startsWith(asn))
            hits.push(...hold(id, region, `AS${number}`, asn.length + 2, fitOf(String(number), asn), 900));
      if (digits && asns.includes(Number(digits)))
        hits.push(...hold(id, region, `AS${digits}`, digits.length + 2, START, 0));
    }

    const flight = /^((?=.?[A-Z])[A-Z\d]{2}|[A-Z]{3})(?:[ -]?\d{1,4}[A-Z]?)?$/.exec(query)?.[1];
    const ticket = /^(\d{3})(?:[ -]?\d{10})?$/.exec(query)?.[1];
    const dot = /^(?:DOT\s*)?(\d{5})$/.exec(query)?.[1];
    if (flight || ticket || dot || /^[A-Z][A-Z0-9 '-]{2,}$/.test(query))
      for (const { id, region, iata, icao, prefixes, callsigns, cargo, dot: certificates } of directory.airlines) {
        if (dot && certificates?.includes(dot)) hits.push(...hold(id, region, dot, 5, WHOLE, 400));
        if (ticket && prefixes?.includes(ticket)) hits.push(...hold(id, region, ticket, 3, WHOLE, 450));
        if (callsigns && Object.values(callsigns).includes(query))
          hits.push(...hold(id, region, query, query.length, WHOLE, 350));
        if (flight && (iata.includes(flight) || icao.includes(flight))) {
          if (cargo && flight !== query && iata.includes(flight)) continue;
          const found = hold(id, region, flight, flight.length, flight === query || !asn ? WHOLE : WORD, 400);
          if (query !== flight && iata.includes(flight))
            for (const hit of found) hit.to.flight = query.replace(/[ -]/g, '');
          hits.push(...found);
        }
      }

    if (/^[A-Z][A-Z\d]{2,3}$/.test(query))
      for (const airport of directory.airports) {
        const code =
          airport.iata === query
            ? airport.iata
            : airport.metro === query
              ? query
              : airport.icao?.startsWith(query)
                ? airport.icao
                : undefined;
        if (!code) continue;
        const fit = fitOf(code, query);
        hits.push({
          key: airportKey(airport),
          to: airportRoute(airport),
          subject: { airport },
          fit: fit === WHOLE ? WHOLE : WORD,
          weight: airportWeight(airport) + (fit === WHOLE ? 500 : 0),
          evidence: marked(code, 0, query.length),
        });
      }

    const swift = query.replaceAll(' ', '').slice(0, 8);
    if (/^[A-Z\d]{4}([A-Z]([A-Z][A-Z\d]{0,2})?)?$/.test(swift))
      for (const { id, region, bics } of directory.banks) {
        for (const bic of bics)
          if (bic.startsWith(swift)) hits.push(...hold(id, region, bic, swift.length, fitOf(bic, swift), 1000));
      }
    return hits;
  };
}
