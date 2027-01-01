import { Converter } from 'opencc-js';
import type { RailStop, RailStation, Station, PageCity } from './formats.ts';
import { kilometers } from './distance.ts';
import { nearestCity } from './stations.ts';

const hant = Converter({ from: 'cn', to: 'hk' });
const knownCodes: Record<string, string> = {
  'UUH/': 'UUH',
  BAI: 'HBB',
  WWI: 'CXW',
  EEI: 'JNK',
  EII: 'JGK',
  NBI: 'EKN',
  EMS: 'XMS',
  HAI: 'ENH',
  FXA: 'FOQ',
  GAI: 'FZS',
  GZA: 'GBA',
  GBI: 'LYS',
  GGI: 'NXG',
  NCI: 'HAN',
  HBI: 'HFH',
  KEQ: 'HMQ',
  KBA: 'HUA',
  WEI: 'ICW',
  JUQ: 'SEQ',
  KAI: 'QHK',
  WNI: 'KQW',
  NDI: 'LFN',
  WFI: 'LUE',
  NOG: 'NCG',
  NEI: 'WCN',
  QAI: 'OTQ',
  TAI: 'SBT',
  ZQA: 'ZVQ',
};

export function railStations(stops: RailStop[], stations: Station[], cities: PageCity[]): RailStation[] {
  const existing = new Map(
    stations.filter((s) => s.region === 'cn' && s.type === 'railway' && s.code).map((s) => [s.code!, s]),
  );
  const byItem = Map.groupBy(
    stations.filter((s) => s.wikidata),
    (s) => s.wikidata!,
  );
  const inside = cities.filter((c) => c.region === 'cn');
  const groups = Map.groupBy(stops, (s) => knownCodes[s.code] ?? s.code);
  return [...groups]
    .map(([code, entries]) => {
      const stop = entries.find((s) => s.code === code) ?? entries[0];
      const own = existing.get(code);
      if (code !== stop.code && code !== 'UUH') throw new Error(`Missing primary station code ${code}`);
      if (
        (own && own.zh.replace(/站$/, '') !== stop.name) ||
        entries.some(
          (s) => s.name !== stop.name || (s.position && stop.position && kilometers(s.position, stop.position) > 1),
        )
      )
        throw new Error(`Conflicting railway names for ${code}`);
      const links = own ? (own.wikidata ? byItem.get(own.wikidata)! : [own]).map((s) => s.id) : [];
      const position =
        stop.position && own && kilometers(stop.position, own.position) > 1
          ? undefined
          : (own?.position ?? stop.position);
      const city = own?.city ?? (position && nearestCity(inside, position));
      const name = own?.name ?? (stop.pinyin ? stop.pinyin + ' Railway Station' : stop.name);
      const zh = own?.zh ?? stop.name + '站';
      return {
        id: own?.id ?? 'cn-' + code.toLowerCase(),
        name,
        zh,
        zhHant: own?.zhHant ?? hant(zh),
        codes: [stop, ...entries.filter((s) => s !== stop)].map((s) => s.code),
        links,
        city,
        position,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id, 'en'));
}
