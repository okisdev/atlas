/** Short Chinese names that descriptions use instead of the official ones. */
const short = [
  '香港',
  '澳门',
  '台湾',
  '科索沃',
  '阿联酋',
  '波黑',
  '刚果金',
  '刚果布',
  '巴新',
  '沙特',
  '巴勒斯坦',
  '印尼',
  '内地',
];
const names = new Intl.DisplayNames('zh-Hans', { type: 'region' });
/** Codes that name a group or a test instead of a territory. */
const groups = ['eu', 'un', 'ez', 'zz', 'xa', 'xb', 'qo'];

const places = new Set<string>();
for (const letters of Array.from({ length: 676 }, (_, i) =>
  String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26)),
)) {
  const code = letters.toUpperCase();
  const name = names.of(code)!;
  const current = new Intl.Locale(`und-${letters}`).region === code;
  if (current && name !== code && !groups.includes(letters)) places.add(name);
}
for (const name of short) places.add(name);

/** What a brand does, without the territories that its description opens with: `美国的宽带` and `美国、加拿大的宽带` are both `宽带`. */
export function tradeOf(about: string): string {
  const at = about.indexOf('的');
  const opening = about.slice(0, Math.max(at, 0));
  const isPlace = places.has(opening) || opening.split(/[、和与]/).every((name) => places.has(name));
  return isPlace ? about.slice(at + 1).trim() : about;
}
