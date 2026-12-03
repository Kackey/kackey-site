# kackey-site

[日本語](README.md) | English

Kackey's portfolio site. It showcases the things I've built together with AI under #KackeyAI, and how I built them.

## Layout

- `public/` — everything that gets served (HTML / CSS / JavaScript)
  - `public/data/works.json` — the works data; add or update a work by editing this file only
- `src/worker.js` — Worker that serves the work detail pages (`/works/<work id>`), with content loaded from Notion
- `src/notion.js` — converts Notion blocks to HTML
- `wrangler.jsonc` — Cloudflare Workers (static assets + Worker) configuration

## Work detail pages (Notion)

Each work's write-up is written in Notion and shown in the site's own design.

1. Create a Notion integration and add its token to the Worker as the secret `NOTION_TOKEN` (Cloudflare dashboard › Settings › Variables and Secrets)
2. Share each write-up page with that integration (the page's "…" menu › Connections)
3. Put the page URL or ID in `notion.ja` (and `notion.en` for an English version) of the work in `public/data/works.json`

Page content is cached for 30 minutes. Works with an empty `notion` show a "coming soon" note.

- Databases on a page are shown as tables (people, email, phone and file columns are hidden; up to the first 100 rows per database)
- Child pages and database rows open at `/works/<work id>/p/<page id>`. Only pages under the work's Notion page are served
- Each page view makes a limited number of Notion API calls (45 by default, to stay within the Workers Free plan limit of 50). Long pages are shown with some parts omitted. On a paid plan, raise the limit with the `NOTION_FETCH_BUDGET` variable

## Run locally

```sh
npm install
cp .dev.vars.example .dev.vars   # put NOTION_TOKEN here (never commit it)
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
