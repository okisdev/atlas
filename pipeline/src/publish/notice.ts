import type { Upstream } from '../sources.ts';

/** The terms of the published files, for people who only have the files. */
export const renderNotice = (upstreams: Upstream[]) => `Atlas
https://atlas.harisfox.com/

The data and the routing rules are licensed under the Creative Commons Attribution 4.0 International License.
https://creativecommons.org/licenses/by/4.0/
Credit "Atlas" with a link to https://atlas.harisfox.com/. The data comes without any warranty.

The license does not cover the following.

Icons, names and logos
They are trademarks of their owners and appear only to identify them. Atlas grants no right to use them.
To have one corrected or removed, open an issue at https://github.com/okisdev/atlas/issues.

Data of others, which stays under its own terms

${upstreams.map(({ name, url, license, use }) => `${name}\n${url}\nLicense: ${license}\n${use}\n`).join('\n')}`;
