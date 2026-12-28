import type { PageDirectory as Directory } from 'atlas-pipeline/formats';
import { callingCode } from '../page/directory.ts';
import { AROUND, type Hit, INSIDE, START, WHOLE, WORD } from './hit.ts';
import { brandKey, brandRoute, brandWeight, placeKey } from './names.ts';
import { marked, markedDigits } from './text.ts';

/** Finds the holder of a phone number and the place of a calling code, from the first digits on. */
export function numberReader({ brands, callingCodes }: Directory) {
  const codes = new Map(callingCodes.map(({ region, code }) => [region, code]));
  /* A short number has no international form, but people still write the calling code before it: `+86 95580`. */
  const phones = brands.flatMap((brand) =>
    (brand.phones ?? []).map((phone) => {
      if (phone.international)
        return { brand, phone, full: phone.international.slice(1), shown: phone.shown, least: 1 };
      const code = codes.get(phone.region);
      return {
        brand,
        phone,
        full: code && code + phone.number,
        shown: `+${code} ${phone.number}`,
        least: (code?.length ?? 0) + 1,
      };
    }),
  );

  /** The places that a full number, or the start of one, can belong to. */
  const placesOf = (digits: string, abroad: boolean) => {
    const sharing = callingCodes.filter(({ code }) => digits.startsWith(code));
    const inside = sharing.filter(({ code, areas }) => areas.some((area) => digits.startsWith(code + area)));
    const found = inside.length ? inside : sharing.filter(({ code, areas }) => !areas.length || digits === code);
    const ahead = callingCodes.filter(({ code }) => code !== digits && code.startsWith(digits));
    return [...(abroad ? found : callingCodes.filter(({ code }) => code === digits)), ...ahead];
  };

  return (text: string): Hit[] => {
    if (!/^\s*\+?[\d\s()-]+$/.test(text)) return [];
    const written = text.replace(/\D/g, '');
    const abroad = /^\s*(\+|00)/.test(text);
    const digits = abroad ? written.replace(/^00/, '') : written;
    if (!digits) return [];
    const places = placesOf(digits, abroad).map((entry, index): Hit => ({
      key: placeKey(entry.region),
      to: { place: entry.region },
      subject: { place: entry.region },
      fit: entry.code === digits && !entry.areas.length ? WHOLE : digits.startsWith(entry.code) ? START : WORD,
      weight: 3000 - index,
      evidence: markedDigits(callingCode(entry), 0, Math.min(digits.length, entry.code.length)),
    }));
    const numbers = phones.flatMap(({ brand, phone, full, shown, least }): Hit[] => {
      const local = !text.trim().startsWith('+') && phone.number.startsWith(written);
      const whole = digits.length >= least && Boolean(full?.startsWith(digits));
      if (!local && !whole) return [];
      const same = (local && phone.number === written) || full === digits;
      return [
        {
          key: brandKey(brand),
          to: brandRoute(brand, phone.region),
          subject: { brand, place: phone.region },
          /* The first two digits fit too many long numbers to mean one. */
          fit: same
            ? WHOLE
            : written.length < 3 && phone.number.length > 6
              ? INSIDE
              : local
                ? START
                : abroad
                  ? WORD
                  : AROUND,
          weight: brandWeight(brand) + (same ? 950 : 0),
          evidence: local ? marked(phone.number, 0, written.length) : markedDigits(shown, 0, digits.length),
        },
      ];
    });
    return [...places, ...numbers];
  };
}
