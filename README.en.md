# kackey-site

[日本語](README.md) | English

Kackey's portfolio site. It showcases the things I've built together with AI under #KackeyAI, and how I built them.

## Layout

- `public/` — the source files of the site (HTML / CSS / JavaScript)
  - `public/data/works.json` — the updates list, and fallback works data used when Notion can't be read (no `NOTION_TOKEN`)
- `scripts/build.mjs` — builds the site into `dist/`, rendering each work's detail page from Notion
- `src/notion.js` — converts Notion blocks and databases to HTML
- `.github/workflows/deploy.yml` — GitHub Actions workflow that builds and publishes to Cloudflare
- `wrangler.jsonc` — Cloudflare Workers configuration (static assets only)

## Works data and detail pages (Notion)

The works list comes from the Notion database "ポートフォリオ詳細ページ管理" (one row per work). Write-ups are turned into HTML at build time, in the site's own design. Pages don't call Notion on every view, so long pages are never cut short.

1. Create a Notion integration (the "Read content" capability is enough) and connect it to the database and to any page used as an external page (the page's "…" menu › Connections)
2. Only rows with "掲載" (publish) checked and "公開範囲" (access) set to "公開" (public) are published. Email-only and password rows wait until access control is in place
3. A work's detail page is the row's own body, or the page in "外部ページURL" when "外部ページを使う" is checked. An English version goes in "英語版ページURL"
4. Cards are sorted by "並び順" (order). Works with "注目" (featured) checked come first as a wide card

- URLs: `/works/<work id>/` in Japanese, `/en/works/<work id>/` in English
- Databases on a page are shown as tables (people, email, phone and file columns are hidden; up to the first 100 rows per database)
- Child pages and database rows are written to `/works/<work id>/p/<page id>/`. Only pages under the work's Notion page are published; links to pages outside it are not shown
- Images and files stored in Notion are downloaded at build time and served from `/notion-assets/`
- Works whose page couldn't be read show a short note. If `NOTION_TOKEN` is set but the database can't be read, the build fails so stale content is never published

## Card thumbnails

Card images on the top page come from the "サムネイル" (thumbnail) property of the Notion works database, or the page cover when it is empty. The build downloads them and serves them from the site. Images are expected to be landscape, 16:10.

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
