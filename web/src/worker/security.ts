export const SECURITY_PATH = '/.well-known/security.txt';

const month = 30 * 24 * 60 * 60 * 1000;

export function securityText(now = Date.now()): string {
  return `Contact: https://github.com/okisdev/atlas/security/advisories/new
Policy: https://github.com/okisdev/atlas/blob/main/SECURITY.md
Canonical: https://atlas.harisfox.com${SECURITY_PATH}
Preferred-Languages: en, zh
Expires: ${new Date(now + 6 * month).toISOString()}
`;
}
