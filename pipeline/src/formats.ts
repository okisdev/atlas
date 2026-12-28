/** The shapes of the published files, for everything that writes or reads them. This file imports nothing, so a page and a Worker can use it too. */

/** One name in each language of the directory. */
export interface Names {
  name: string;
  zh: string;
  zhHant: string;
}

export interface Owner extends Names {
  id: string;
}
export interface Service extends Names {
  id: string;
  owner?: string;
  category: string;
  subcategory?: string;
  region?: string;
  domains: string[];
}
export interface BrandType extends Names {
  id: string;
}
export interface Merchant {
  type: string;
  about?: string;
  aliases?: string[];
}
export interface Phone {
  region: string;
  /** As dialled inside the region. */
  number: string;
  /** Absent when the number works only inside its region. */
  international?: string;
  use: ('support' | 'outbound' | 'card-loss')[];
  source: string;
  checked: string;
}
export interface Brand extends Service, Partial<Merchant> {
  statements?: string[];
  icon?: string;
  phones?: Phone[];
}
export interface CallingCode {
  region: string;
  code: string;
  /** What its numbers start with when other places share the code. */
  areas: string[];
}

export interface Carrier {
  id: string;
  /** Null for a network without a territory, such as a satellite one. */
  region: string | null;
  access: ('mobile' | 'broadband' | 'satellite')[];
  virtual?: true;
  hosts?: string[];
  plmns: string[];
  asns: number[];
  sources: string[];
  checked: string;
}
export interface Airline {
  id: string;
  region: string;
  cargo?: true;
  iata: string[];
  icao: string[];
  sources: string[];
  checked: string;
}
export interface Airport extends Names {
  iata: string;
  icao?: string;
  region: string;
  type: 'hub' | 'large' | 'medium' | 'small' | 'heliport' | 'seaplane';
  city: Names;
  position: [longitude: number, latitude: number];
  /** The brand that runs it. */
  brand?: string;
}
export interface Bank {
  id: string;
  region: string;
  bics: string[];
}
export interface Institution {
  name: string;
  /** The legal name when it is not in Latin letters. */
  local?: string;
  lei: string;
}

/** Where a stretch of addresses starts, with its territory, its AS number and its service. */
export type LookupRow = [start: string, country: string | null, asn: string | null, service: string | null];
export interface LookupChunk {
  networks: Record<string, { name: string; carrier?: string }>;
  rows: LookupRow[];
}
/** The first address of each chunk. */
export type LookupIndex = Record<4 | 6, string[]>;

export interface Cards {
  books: Record<string, { ctag: string; ids: string[] }>;
  cards: Record<string, { etag: string; card: string }>;
}
