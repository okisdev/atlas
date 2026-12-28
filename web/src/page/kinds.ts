import type { PageBrand as Brand } from 'atlas-pipeline/formats';
import type { Words } from './words/en.ts';

export interface Kind {
  id: keyof Words['kind'];
  /** Merchant types of the catalog, in the order they are listed. */
  types: string[];
  /** Groups of map layers in `style.ts` that this kind brings forward. */
  layers?: ('rail' | 'airport')[];
}

/** What the map can be asked for. A new subject is one more entry here, with map layers of its own when it has lines or points. */
export const KINDS: Kind[] = [
  { id: 'telecom', types: ['telecom'] },
  {
    id: 'travel',
    types: [
      'airline',
      'airport',
      'railway',
      'public-transport',
      'ride-hailing',
      'car-rental',
      'bike-sharing',
      'cruise',
      'travel',
      'charging',
      'parking',
    ],
    layers: ['rail', 'airport'],
  },
  { id: 'stay', types: ['lodging'] },
  { id: 'money', types: ['bank', 'payment', 'credit', 'broker', 'fund', 'insurance', 'crypto'] },
  {
    id: 'food',
    types: ['restaurant', 'fast-food', 'cafe', 'bakery', 'bar', 'food-delivery', 'food-beverage', 'alcohol', 'tobacco'],
  },
  {
    id: 'shop',
    types: [
      'online-shopping',
      'supermarket',
      'fresh-food',
      'convenience-store',
      'mall',
      'duty-free',
      'clothing',
      'jewelry',
      'eyewear',
      'health-beauty',
      'electronics',
      'furniture',
      'household',
      'home-improvement',
      'sporting-goods',
      'toys',
      'baby',
      'books',
      'instruments',
      'gifts',
      'pet',
    ],
  },
  {
    id: 'fun',
    types: [
      'streaming',
      'gaming',
      'attraction',
      'ticketing',
      'cinema',
      'fitness',
      'entertainment',
      'news',
      'social',
      'dating',
      'lottery',
      'photography',
    ],
  },
  { id: 'software', types: ['software', 'ai'] },
  {
    id: 'public',
    types: ['government', 'healthcare', 'pharmacy', 'medicine', 'education', 'utility', 'courier', 'charity'],
  },
  {
    id: 'life',
    types: [
      'home-service',
      'property',
      'rental',
      'real-estate',
      'salon',
      'automaker',
      'car-dealer',
      'car-care',
      'motorcycle',
      'jobs',
      'professional-service',
      'industrial',
      'power-bank',
      'vending',
    ],
  },
];
/** Holds the airports of the directory next to its brands. */
export const TRAVEL = KINDS.find(({ id }) => id === 'travel')!;
export const AIRPORT = 'airport';
/** Lists the stations of the directory next to the companies that run trains. */
export const RAILWAY = 'railway';
/** Lists the universities and hospitals of the directory next to the brands of the same type. `part` is their part of the address. */
export const PUBLIC = KINDS.find(({ id }) => id === 'public')!;
export const ORGANIZATIONS = [
  { kind: 'universities', part: 'university', type: 'education' },
  { kind: 'hospitals', part: 'hospital', type: 'healthcare' },
] as const;
export type OrganizationSet = (typeof ORGANIZATIONS)[number];
/** Catches every type that has no kind yet, so nothing in the catalog goes missing. */
const OTHER: Kind = { id: 'other', types: [] };
export const ALL_KINDS = [...KINDS, OTHER];

const owner = new Map(KINDS.flatMap((kind) => kind.types.map((type) => [type, kind])));
export const kindOf = ({ type }: Brand): Kind => owner.get(type ?? '') ?? OTHER;
