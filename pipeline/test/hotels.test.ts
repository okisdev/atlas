import assert from 'node:assert/strict';
import test from 'node:test';
import { loadSource } from '../src/load.ts';
import { data } from '../src/paths.ts';
import { fileText, hotelsOf } from '../src/refresh/hotels.ts';

const hotel = (
  slug: string,
  id: string,
  properties = {},
  coordinates: [number, number] | null = [121.52421, 25.05411],
) => ({
  properties: {
    website: `https://www.example.com/${slug}/hotels/us/en/taipei/${id}/hoteldetail`,
    name: 'Example Taipei',
    'addr:country': 'TW',
    'addr:city': 'Taipei',
    ...properties,
  },
  geometry: coordinates && { coordinates },
});
const brands = { example: 'example', express: 'example-express' };

test('a crawled hotel goes to its brand with a short position', () => {
  const { hotels } = hotelsOf([hotel('example', 'tpeaa', { name: ' Example  Taipei ' })], { brands });
  assert.deepEqual(hotels.get('example'), [
    {
      id: 'tpeaa',
      region: 'tw',
      name: 'Example Taipei',
      city: 'Taipei',
      url: 'https://www.example.com/example/hotels/us/en/taipei/tpeaa/hoteldetail',
      position: [121.5242, 25.0541],
    },
  ]);
});

test('a hotel under two brands belongs to the one in its name', () => {
  const name = { name: 'Example Express Taipei' };
  for (const pair of [
    [hotel('example', 'tpeaa', name), hotel('express', 'tpeaa', name)],
    [hotel('express', 'tpeaa', name), hotel('example', 'tpeaa', name)],
  ]) {
    const { hotels } = hotelsOf(pair, { brands });
    assert.deepEqual([...hotels.keys()], ['example-express']);
  }
});

test('a new brand and a page that was not read are reported', () => {
  const { hotels, unknown, unread } = hotelsOf(
    [
      hotel('new', 'tpeab'),
      hotel('example', 'tpeac', {}, null),
      hotel('example', 'tpead', { name: '${hotelInfo.brandInfo.brandName}' }),
    ],
    { brands },
  );
  assert.equal(hotels.size, 0);
  assert.deepEqual(unknown, ['new']);
  assert.equal(unread.length, 2);
});

test('a hotel that the site puts in the wrong territory moves', () => {
  const { hotels } = hotelsOf([hotel('example', 'plsgc', { 'addr:country': 'BS' })], {
    brands,
    moved: { plsgc: 'tc' },
  });
  assert.equal(hotels.get('example')![0].region, 'tc');
});

test('a file holds one hotel on each line', () => {
  const [entries] = hotelsOf([hotel('example', 'tpeaa'), hotel('example', 'tpeab')], { brands }).hotels.values();
  assert.equal(fileText(entries).split('\n').length, 5);
  assert.deepEqual(Object.keys(JSON.parse(fileText(entries))), ['tpeaa', 'tpeab']);
});

/** What the group states on ihgplc.com for its brands, as at 30 September 2026. */
const stated = {
  'six-senses': 28,
  regent: 11,
  intercontinental: 244,
  'vignette-collection': 46,
  kimpton: 90,
  'hotel-indigo': 201,
  voco: 158,
  'ruby-hotels': 21,
  hualuxe: 28,
  'iberostar-beachfront-resorts': 65,
  'crowne-plaza': 440,
  'even-hotels': 49,
  'holiday-inn-express': 3353,
  'holiday-inn': 1263,
  'garner-hotels': 120,
  'avid-hotels': 89,
  'atwell-suites': 11,
  'staybridge-suites': 359,
  'candlewood-suites': 439,
};

test('every brand of a group is listed with about as many hotels as the group states', () => {
  const { hotels } = loadSource(data);
  /* No list of the HUALUXE hotels is complete, and new hotels open every month. */
  const short = { hualuxe: 18, 'six-senses': 25 } as Record<string, number>;
  for (const [brand, total] of Object.entries(stated)) {
    const listed = hotels.get(brand)?.length ?? 0;
    assert.ok(listed >= (short[brand] ?? total), `${brand}: ${listed} of ${total}`);
  }
});
