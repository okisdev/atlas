/** Short Chinese names that descriptions use instead of the official ones. */
const short = {
  hk: '香港',
  mo: '澳门',
  tw: '台湾',
  xk: '科索沃',
  ae: '阿联酋',
  ba: '波黑',
  cd: '刚果金',
  cg: '刚果布',
  pg: '巴新',
  sa: '沙特',
};
const names = new Intl.DisplayNames('zh-Hans', { type: 'region' });
/** Codes that name a group or a test instead of a territory. */
const groups = ['eu', 'un', 'ez', 'zz', 'xa', 'xb', 'qo'];

const places = new Map<string, string>();
for (const letters of Array.from({ length: 676 }, (_, i) =>
  String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26)),
)) {
  const code = letters.toUpperCase();
  const name = names.of(code)!;
  const current = new Intl.Locale(`und-${letters}`).region === code;
  if (current && name !== code && !groups.includes(letters)) places.set(name, letters);
}
for (const [code, name] of Object.entries(short)) places.set(name, code);
places.set('印尼', 'id').set('内地', 'cn');

/** Splits a description into the territory it opens with and what the brand does there. */
export function partsOf(about: string): { place?: string; trade: string } {
  const at = about.indexOf('的');
  const place = places.get(about.slice(0, at));
  return place ? { place, trade: about.slice(at + 1).trim() } : { trade: about };
}
