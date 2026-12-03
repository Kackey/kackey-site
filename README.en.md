# kackey-site

[日本語](README.md) | English

Kackey's portfolio site. It showcases the things I've built together with AI under #KackeyAI, and how I built them.

## Layout

- `public/` — everything that gets served (HTML / CSS / JavaScript)
  - `public/data/works.json` — the works data; add or update a work by editing this file only
- `wrangler.jsonc` — Cloudflare Workers (static assets) configuration

## Run locally

```sh
npm install
npm run dev
```

## Deploy

```sh
npx wrangler login   # first time only
npm run deploy
```

## Working with Claude

This repository is designed and built in collaboration with Claude, as part of #KackeyAI.

- `CLAUDE.md` — usage notes and rules Claude reads first when working here

## License

[MIT License](LICENSE)
