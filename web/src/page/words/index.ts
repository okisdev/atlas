import { en, type Words } from './en.ts';
import { zhHans } from './zh-hans.ts';
import { zhHant } from './zh-hant.ts';

/** The first one serves every reader whose own language is missing. Another language is one more file and one more entry. */
export const LANGUAGES: readonly Words[] = [en, zhHans, zhHant];
