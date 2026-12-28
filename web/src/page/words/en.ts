import type { KitProvider } from '@mokiea/react/provider';
import type { ComponentProps } from 'react';

const number = new Intl.NumberFormat('en');
const plural = new Intl.PluralRules('en');
const count = (total: number, one: string, other: string) =>
  `${number.format(total)} ${plural.select(total) === 'one' ? one : other}`;

export const en = {
  /** Also the locale of dates, numbers and the names of territories. */
  tag: 'en',
  /** Its own name for itself, so that anyone can find the way back. */
  self: 'English',
  /** Which of the catalog's names to read. */
  field: 'name' as 'name' | 'zh' | 'zhHant',
  /** Fonts of the script, when the Latin one does not cover it. */
  fonts: undefined as undefined | (() => Promise<unknown>),
  stack: ['Mokiea Sans', 'Helvetica Neue', 'Arial', 'sans-serif'] as string[],
  description:
    'A map of the brands, carriers, airlines and airports of every country. Look up who a domain, a phone number, a network code or an IP address belongs to.',

  search: 'Search',
  hint: 'Country, brand, domain, phone or IP',
  clear: 'Clear',
  back: 'Back',
  close: 'Close',
  language: 'Language',
  map: 'World map',
  failed: 'The data did not load.',
  mapFailed: 'The map did not load.',
  reload: 'Reload',
  retry: 'Try again',
  looking: 'Looking up…',
  unlisted: 'Nobody announces this address. It may be private or reserved.',

  kinds: 'Categories',
  category: 'Category',
  types: 'Subcategories',
  empty: 'Nothing listed here yet.',
  results: 'Results',
  missing: 'No match.',
  /** An address that is too short to list its networks. */
  wide: 'Many networks start like this. Keep typing.',
  region: 'Country or region',
  brands: (total: number) => count(total, 'brand', 'brands'),
  airports: (total: number) => count(total, 'airport', 'airports'),
  station: 'Station',
  stations: (total: number) => count(total, 'station', 'stations'),
  hotels: (total: number) => count(total, 'hotel', 'hotels'),
  stores: (total: number) => count(total, 'location', 'locations'),
  more: 'Show more',
  regions: (total: number) => count(total, 'region', 'regions'),

  website: 'Website',
  phone: 'Phone',
  airlineCode: 'Airline code',
  airportCode: 'Airport code',
  stationCode: 'Station code',
  swiftCode: 'SWIFT code',
  swiftCodes: (total: number) => count(total, 'SWIFT code', 'SWIFT codes'),
  givenOutIn: 'Issued in',
  givenOutTo: 'Issued to',
  moves: 'A number can move to another carrier or place and keep its digits.',
  unknownNumber: 'No record of where this number was issued.',
  legalName: 'Legal name',
  unknownCode: 'Nobody listed uses this code. Check it with the bank.',
  address: 'Address',
  position: 'Position',
  city: 'City',
  near: 'Likely city',
  currency: 'Currency',
  emergency: 'Emergency',
  sockets: 'Sockets',
  traffic: 'Traffic',
  drives: { left: 'Left side', right: 'Right side' },
  services: { police: 'police', ambulance: 'ambulance', fire: 'fire' },
  comma: ', ',
  localTime: 'Local time',
  population: 'Population',
  about: (total: number) => `about ${number.format(total)}`,
  networkCode: 'Network code',
  asNumber: 'AS number',
  network: 'Network',
  networkKind: 'Network type',
  networkKinds: {
    isp: 'Internet provider',
    hosting: 'Cloud or hosting',
    business: 'Company',
    education: 'Education or research',
    government: 'Government',
  },
  addresses: 'IP addresses',
  ranges: (total: number) => count(total, 'IP range', 'IP ranges'),
  copy: (value: string) => `Copy ${value}`,
  copied: (value: string) => `Copied ${value}`,
  copyFailed: 'Could not copy',

  data: {
    title: 'Data',
    brands: 'Brands',
    carriers: 'Carriers',
    airlines: 'Airlines',
    airports: 'Airports',
    cities: 'Cities',
    stations: 'Stations',
    callingCodes: 'Calling codes',
    domains: 'Domains',
    link: 'link',
    command: 'curl command',
    download: 'Download',
    view: 'Open in new tab',
    contacts: 'Contacts',
    calls: 'Names and icons on incoming calls',
    license: 'License',
    anyone: 'Any name and password',
    signIn: 'Sign in',
    file: 'File',
    book: 'Region',
    books: { all: 'All', cn: 'Mainland China', hk: 'Hong Kong' },
  },

  kind: {
    telecom: 'Telecom',
    travel: 'Travel',
    stay: 'Stays',
    money: 'Finance',
    food: 'Food and drink',
    shop: 'Shopping',
    fun: 'Entertainment',
    software: 'Software',
    public: 'Public services',
    life: 'Daily life',
    other: 'Other',
  },
  /** Merchant types name what a payment was for. The map names who runs it. */
  type: {
    telecom: 'Carriers',
    airline: 'Airlines',
    railway: 'Railways',
    streaming: 'Streaming',
    'online-shopping': 'Online stores',
    parking: 'Parking and tolls',
  },
  /** Territories whose standard name is too long for a map. */
  place: {
    hk: 'Hong Kong',
    mo: 'Macao',
    cn: 'Mainland China',
    cd: 'DR Congo',
    cg: 'Congo',
    mm: 'Myanmar',
    ps: 'Palestine',
    none: 'No region',
  },

  /** The text of the component library, which is English on its own. */
  kit: {} as NonNullable<ComponentProps<typeof KitProvider>['messages']>,
};
export type Words = typeof en;
