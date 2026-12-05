# kackey-site

[日本語](README.md) | English

Kackey's portfolio site. It showcases the things I've built together with AI under #KackeyAI, and how I built them.

## Layout

- `public/` — the source files of the site (HTML / CSS / JavaScript)
  - `public/data/works.json` — the works data; add or update a work by editing this file only
- `scripts/build.mjs` — builds the site into `dist/`, rendering each work's detail page from Notion
- `src/notion.js` — converts Notion blocks and databases to HTML
- `.github/workflows/deploy.yml` — GitHub Actions workflow that builds and publishes to Cloudflare
- `wrangler.jsonc` — Cloudflare Workers configuration (static assets only)

## Work detail pages (Notion)

Each work's write-up is written in Notion and turned into HTML at build time, in the site's own design. Pages don't call Notion on every view, so long pages are never cut short.

1. Create a Notion integration (the "Read content" capability is enough)
2. Connect each write-up page to that integration (the page's "…" menu › Connections). Connecting a parent page also covers the pages and databases under it
3. Put the page URL or ID in `notion.ja` (and `notion.en` for an English version) of the work in `public/data/works.json`

- URLs: `/works/<work id>/` in Japanese, `/en/works/<work id>/` in English
- Databases on a page are shown as tables (people, email, phone and file columns are hidden; up to the first 100 rows per database)
- Child pages and database rows are written to `/works/<work id>/p/<page id>/`. Only pages under the work's Notion page are published; links to pages outside it are not shown
- Images and files stored in Notion are downloaded at build time and served from `/notion-assets/`
- Works with an empty `notion`, or whose page couldn't be read, show a short note instead

## Card thumbnails

Card images on the top page come from the "サムネイル" (thumbnail) property of the Notion works database, or the page cover when it is empty. The build downloads them and serves them from the site. A row is matched to a work when its "作品ID" equals the work's `id` in `works.json`. Images are expected to be landscape, 16:10.

## Publishing (GitHub Actions)

| Trigger | What happens |
| --- | --- |
| Push to `main`, daily at 05:00 JST, manual run | Build and deploy to production |
| Push to any other branch | Build and upload a preview version only (production is untouched) |

Notion edits show up after the next daily build. To publish them right away, run "Build and deploy" from the Actions tab on GitHub.

Add these repository secrets on GitHub (Settings › Secrets and variables › Actions):

- `NOTION_TOKEN` — the Notion integration token
- `CLOUDFLARE_API_TOKEN` — a Cloudflare API token (created from the "Edit Cloudflare Workers" template)
- `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID

If the Cloudflare secrets are missing (on a fork, for example), the workflow only builds and skips the deploy, so the run does not fail. Without `NOTION_TOKEN`, detail pages show a coming-soon note.

## Run locally

```sh
npm install
cp .dev.vars.example .dev.vars   # put NOTION_TOKEN here (never commit it)
npm run dev                      # builds, then starts wrangler dev
```

## Working with Claude

This repository is designed and built in collaboration with Claude, as part of #KackeyAI.

- `CLAUDE.md` — usage notes and rules Claude reads first when working here

## License

[MIT License](LICENSE)
