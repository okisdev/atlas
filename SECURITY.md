# Security

Report a problem privately at [github.com/okisdev/atlas/security/advisories/new](https://github.com/okisdev/atlas/security/advisories/new). Do not open a public issue for it.

Profiles load the published lists without a review, so these matter most:

- A way to change what `atlas.harisfox.com` or `ruleset.harisfox.com` serves.
- A rule that sends traffic to the wrong policy on purpose, or blocks a host that people need to stay safe.
- A domain in the directory that now belongs to someone who abuses the name of the brand.
- A flaw in the Worker that serves the files, `/ip/` and the contacts.

A wrong entry without a risk belongs in a [public issue](https://github.com/okisdev/atlas/issues/new/choose). Only the newest version is supported, because the site always serves it.
