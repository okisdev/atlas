# Contributing

Open an issue to report a wrong entry or to ask for a removal. Open a pull request to change one yourself. [data/README.md](data/README.md) describes every file and what a source must be.

## What an entry needs

- A public source: the brand, its regulator or the standards body that assigns the code. A search result, another directory or a guess is not a source.
- Facts about companies and networks. Never add a person, a private number, or a name known only from someone's own payments.
- Data that may be passed on. Read the terms of a new source first and add it to [`data/sources.json`](data/sources.json). Data under terms that forbid redistribution stays out.
- An `id` that stays. Other projects refer to it, so never rename or reuse one. Published paths and fields are only ever added.

## Removals

The owner of a brand can ask for its icon or a wrong entry to be removed. Say who you are and which entry it is. Public facts, such as a domain or a support number, stay when they are correct.

## Before a pull request

```sh
pnpm install
pnpm build && pnpm exec vp check && pnpm test
```

Your contribution is licensed as the files it changes are: [CC BY 4.0](data/LICENSE) in `data/`, [MIT](LICENSE) elsewhere.
