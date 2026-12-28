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

  /* Coffee, bakeries and ice cream. */
  starbucks: {
    items: ['Q37158'],
    spiders: [
      'starbucks_us',
      'starbucks_cn',
      'starbucks_eu',
      'starbucks_jp',
      'starbucks_ca',
      'starbucks_mena',
      'starbucks_tw',
      'starbucks_th',
      'starbucks_ae',
      'starbucks_ar_cl',
      'starbucks_hk_mo',
      'starbucks_pe',
      'starbucks_sg',
      'starbucks_au',
      'starbucks_za',
      'starbucks_br',
    ],
  },
  tims: { items: ['Q175106'], spiders: ['tim_hortons', 'tim_hortons_gb'] },
  costa: {
    items: ['Q608845'],
    spiders: ['costa_coffee_gg_gb_im_je', 'costa_coffee', 'costa_coffee_pl', 'costa_coffee_cz'],
  },
  gongcha: { items: ['Q5581670'], spiders: ['gong_cha', 'gong_cha_kr'] },
  'mega-mgc-coffee': { items: ['Q120998343'], spiders: ['mega_mgc_coffee_kr'] },
  'smoothie-king': { items: ['Q5491421'], spiders: ['smoothie_king_ky_us_tt'] },
  komeda: { items: ['Q11302679'], spiders: ['komeda_jp'] },
  tullys: { items: ['Q3541983'], spiders: ['tullys_coffee_jp'] },
  jamba: { items: ['Q3088784'], spiders: ['jamba_juice'] },
  'joe-the-juice': { items: ['Q26221514'], spiders: ['joe_and_the_juice'] },
  'caribou-coffee': { items: ['Q5039494'], spiders: ['caribou_coffee_us'] },
  peets: { items: ['Q1094101'], spiders: ['peets_coffee_us'] },
  sharetea: { items: ['Q64827032'], spiders: ['sharetea'] },
  'blue-bottle-coffee': { items: ['Q4928917'], spiders: ['blue_bottle_coffee'] },
  philz: { items: ['Q18156812'], spiders: ['philz_coffee_us'] },
  'baskin-robbins': {
    items: ['Q584601'],
    spiders: [
      'baskin_robbins_us',
      'baskin_robbins_kr',
      'baskin_robbins_in',
      'baskin_robbins_jp',
      'baskin_robbins_ca',
      'baskin_robbins_gb_ie_je',
    ],
  },
  'paris-baguette': { items: ['Q62605260'], spiders: ['paris_baguette_kr', 'paris_baguette_us', 'paris_baguette_ca'] },
  cinnabon: { items: ['Q1092539'], spiders: ['cinnabon_us', 'cinnabon_sa'] },
  'auntie-annes': { items: ['Q4822010'], spiders: ['auntie_annes', 'auntie_annes_gb'] },
  'cold-stone': { items: ['Q1094923'], spiders: ['coldstone_creamery'] },
  'nothing-bundt': { items: ['Q62082526'], spiders: ['nothing_bundt_cakes_us_ca'] },
  'krispy-kreme': {
    items: ['Q1192805'],
    spiders: ['krispy_kreme_us', 'krispy_kreme_gb', 'krispy_kreme_jp'],
  },
  '85c': { items: ['Q4644852'], spiders: ['eighty_five_degrees_c_tw', 'eighty_five_degrees_c_us'] },
  paul: {
    items: ['Q3370417'],
    spiders: ['paul_fr', 'paul_arabia', 'paul_gb', 'paul_cz', 'paul_be', 'paul_ro', 'paul_za'],
  },
  'insomnia-cookies': { items: ['Q16997024'], spiders: ['insomnia_cookies'] },
  'sees-candies': { items: ['Q2103510'], spiders: ['sees_candies'] },
  menchies: { items: ['Q6816528'], spiders: ['menchies'] },
  yogurtland: { items: ['Q8054428'], spiders: ['yogurtland'] },
  'haagen-dazs': { items: ['Q1143333'], spiders: ['haagen_dazs_us'] },
};

/** Crawls whose names are lines for a search engine, such as `Soft Pretzels in Nashua`. */
export const nameless = new Set(['auntie_annes', 'cinnabon_us']);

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
