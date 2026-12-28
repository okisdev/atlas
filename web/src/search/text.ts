/** Letters without case and accents, so that `Mexico` finds `México`. */
export const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
export const wordsOf = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const isHan = (text: string) => /^\p{Script=Han}/u.test(text);
/** Parts a word where Han meets another script, as in `Nain机场`. */
export const byScript = (word: string) => word.match(/\p{Script=Han}+|\P{Script=Han}+/gu) ?? [];
/** Whether there is anything to look for yet. */
export const isQuery = (text: string) => /[\p{L}\p{N}]/u.test(text);

/** Marks the part of a code that was typed. */
export const marked = (text: string, from: number, length: number) => ({ text, from, to: from + length });

/** Marks digits in a number that is written with spaces and signs. */
export function markedDigits(text: string, from: number, length: number) {
  const at = [...text.matchAll(/\d/g)].map(({ index }) => index);
  return { text, from: at[from] ?? 0, to: (at[from + length - 1] ?? -1) + 1 };
}
