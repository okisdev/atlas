const names = new Intl.DisplayNames('zh-Hans', { type: 'region' });
const SHORT = { hk: '香港', mo: '澳门', tw: '台湾', xk: '科索沃', ae: '阿联酋', ba: '波黑', cd: '刚果金', cg: '刚果布', pg: '巴新', sa: '沙特' };
const CITIES = {
  cn: '中国 内地 北京 上海 天津 重庆 广州 深圳 杭州 南京 苏州 成都 武汉 西安 长沙 厦门 青岛 大连 宁波 无锡 郑州 珠海 佛山 东莞 福州 济南 合肥 昆明 三亚 海南 广东 浙江 江苏 四川 湖南 湖北 福建 山东 云南 贵州 广西 河南 河北 江西 安徽 陕西 新疆 西藏 哈尔滨 沈阳 长春 南昌 南宁 贵阳 兰州 太原 石家庄 温州 绍兴 顺德 桂林 丽江 黄山',
  us: '纽约 洛杉矶 华盛顿 旧金山 芝加哥 波士顿 西雅图 加州 夏威夷 拉斯维加斯 佛罗里达 得州 迈阿密 费城 奥兰多',
  gb: '伦敦 英格兰 苏格兰 曼彻斯特 爱丁堡', jp: '东京 大阪 京都 北海道 冲绳 名古屋 福冈', fr: '巴黎', kr: '首尔 济州', it: '米兰 罗马 意大利', de: '柏林 慕尼黑',
  ae: '迪拜 阿布扎比', th: '曼谷', au: '悉尼 墨尔本', ca: '多伦多 温哥华 魁北克', tw: '台北', nl: '荷兰 阿姆斯特丹', ru: '莫斯科', es: '马德里 巴塞罗那',
};
/** Endings that sell to everyone say nothing about a place. */
const GENERIC = new Set('ac ai am app cc cd cm co cx dj eu fm gd gg gl gs im io is la li ly me ms mu nu pn pw sc sh si so st su tk tl to tv vc vg ws'.split(' '));

export const regionName = (code) => SHORT[code] ?? names.of(code.toUpperCase());

const places = new Map();
for (const letters of Array.from({ length: 676 }, (_, i) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26)))) {
  const name = names.of(letters.toUpperCase());
  const current = new Intl.Locale(`und-${letters}`).region === letters.toUpperCase();
  if (current && name !== letters.toUpperCase() && !['eu', 'un', 'ez', 'zz', 'xa', 'xb', 'qo'].includes(letters)) places.set(name, letters);
}
for (const [code, name] of Object.entries(SHORT)) places.set(name, code);
places.set('印尼', 'id').set('内地', 'cn');
const territories = new Map(places);
for (const [code, cities] of Object.entries(CITIES)) for (const city of cities.split(' ')) places.set(city, code);

const ordered = [...places.keys()].sort((a, b) => b.length - a.length);

const plain = (text) => text.toLowerCase().replace(/[^a-z\d]/g, '');

function endings({ id, name, domains }) {
  const labels = domains.map((domain) => {
    const parts = domain.split('.');
    const ending = parts.at(-1);
    if (parts.length > 2 && /^(com?|net|org|gov|edu|ne|or|go|ac)$/.test(parts.at(-2))) parts.splice(-2, 1);
    return { ending, label: plain(parts.at(-2) ?? '') };
  });
  const own = new Set([plain(id), plain(name), ...labels.filter(({ ending }) => ending.length > 2).map(({ label }) => label)]);
  return labels.filter(({ ending, label }) => ending.length === 2 && !GENERIC.has(ending) && (domains.length === 1 || own.has(label)))
    .map(({ ending }) => (ending === 'uk' ? 'gb' : ending));
}

/** Splits a description into the territory it opens with and what the brand does there. */
export function partsOf(about) {
  const at = about.indexOf('的');
  const place = territories.get(about.slice(0, at));
  return place ? { place, trade: about.slice(at + 1).trim() } : { trade: about };
}

/** Where the catalog itself places a brand: its networks, its numbers, its own description, or a national domain. */
export function regionsOf(brand, carried) {
  const found = new Set(carried);
  if (brand.region) found.add(brand.region);
  for (const { region } of brand.phones ?? []) found.add(region);
  const phrase = /^(.{2,9}?)的/.exec(brand.about ?? '')?.[1];
  for (const part of phrase?.split(/[和、与]/) ?? []) {
    const place = ordered.find((name) => part.startsWith(name));
    if (place) found.add(places.get(place));
  }
  for (const ending of endings(brand)) found.add(ending);
  return [...found];
}
