/** A chain: its items in Wikidata, one of which the crawl gives every store, and the crawls of its own site, the widest first. */
export interface Chain {
  items: string[];
  spiders: string[];
}

export const chains: Record<string, Chain> = {
  /* Fuel. */
  '76': { items: ['Q1658320'], spiders: ['phillips_66_conoco_76'] },
  arco: { items: ['Q304769'], spiders: ['marathon_petroleum_us'] },
  bp: { items: ['Q152057'], spiders: ['bp'] },
  caltex: { items: ['Q277470'], spiders: ['caltex', 'z_energy_nz'] },
  chevron: { items: ['Q319642'], spiders: ['chevron_us'] },
  conoco: { items: ['Q109341187'], spiders: ['phillips_66_conoco_76'] },
  eneos: { items: ['Q1640290'], spiders: ['eneos_jp'] },
  gulf: { items: ['Q5617505'], spiders: ['gulf_pr_us', 'gulf_gb', 'gulf_ge', 'gulf_ar'] },
  idemitsu: { items: ['Q114731101'], spiders: ['apollostation_jp'] },
  'marathon-petroleum': { items: ['Q458363'], spiders: ['marathon_petroleum_us'] },
  'phillips-66': { items: ['Q1656230'], spiders: ['phillips_66_conoco_76'] },
  shell: { items: ['Q110716465'], spiders: ['shell', 'shell_au'] },
  speedway: { items: ['Q7575683'], spiders: ['speedway_us'] },
  sunoco: { items: ['Q1423218'], spiders: ['sunoco_us'] },
  'total-energies': { items: ['Q154037'], spiders: ['total_energies'] },
  valero: { items: ['Q1283291'], spiders: ['valero', 'valero_gb_ie', 'valero_mx'] },

  /* Convenience stores. */
  ampm: { items: ['Q306960'], spiders: ['ampm_us'] },
  'buc-ees': { items: ['Q4982335'], spiders: ['bucees_us'] },
  'circle-k': {
    items: ['Q3268010'],
    spiders: [
      'circle_k',
      'circle_k_dk',
      'circle_k_ireland',
      'circle_k_no',
      'circle_k_pl',
      'circle_k_se',
      'circle_k_vn',
    ],
  },
  emart24: { items: ['Q16219674'], spiders: ['emart_24_kr'] },
  familymart: { items: ['Q11247682', 'Q10891564'], spiders: ['familymart_jp', 'familymart_my', 'familymart_tw'] },
  lawson: { items: ['Q1557223'], spiders: ['lawson_jp'] },
  ministop: { items: ['Q1038929'], spiders: ['ministop_jp'] },
  newdays: { items: ['Q11234763'], spiders: ['jr_cross_jp'] },
  racetrac: { items: ['Q735942'], spiders: ['race_trac_us'] },
  /* The crawls of the United States and Hong Kong miss nearly all of theirs. */
  'seven-eleven': {
    items: ['Q259340'],
    spiders: [
      'seven_eleven_au',
      'seven_eleven_dk',
      'seven_eleven_jp',
      'seven_eleven_mx',
      'seven_eleven_ph',
      'seven_eleven_se',
      'seven_eleven_th',
      'seven_eleven_tw',
    ],
  },
};

/** Stores that a site puts in the wrong territory, by crawl and code. `none` leaves out one whose position is wrong too. */
export const moved: Record<string, string> = Object.fromEntries(
  Object.entries({
    phillips_66_conoco_76: {
      mx: [
        893225, 893227, 894115, 895087, 895088, 895101, 895110, 895172, 895173, 895179, 895180, 895672, 895966, 899361,
        899668, 899669, 899670, 899900,
      ],
      none: [894004, 902283],
    },
  }).flatMap(([spider, places]) =>
    Object.entries(places).flatMap(([region, ids]) =>
      ids.map((id) => [`${spider} ${String(id).padStart(10, '0')}`, region]),
    ),
  ),
);
