# CLAUDE.md

Notes for Claude when working in this repository.

## What this is

Kackey's portfolio site for #KackeyAI. Plain static HTML / CSS / JavaScript in `public/`. `npm run build` (`scripts/build.mjs`) copies it to `dist/` and renders the work detail pages from Notion (`src/notion.js`, Notion-Version `2026-03-11`): `/works/:id/` and `/works/:id/p/:pageId/`. The site is Japanese only; `public/_redirects` sends old `/en/` URLs to the Japanese pages. `dist/` is served by Cloudflare Workers static assets; there is no Worker script. GitHub Actions (`.github/workflows/deploy.yml`) builds and deploys on push to `main` and daily, and uploads preview versions for other branches.

## Rules

- All text inside the repository (code comments, commit messages, file names) is in English. User-facing copy on the site is Japanese only (the English version was retired on 2026-12-06).
- README is kept in two versions: `README.md` (Japanese) and `README.en.md` (English). Update both together.
- The works list comes from the Notion works database (data source `42b9abbb-b505-800f-a36d-000bc007ff8c`, one row per work). The build publishes rows with `掲載` checked and `公開範囲` = `公開`; a row's detail page is its own body, or the page in `外部ページURL` when `外部ページを使う` is checked. `public/data/works.json` is only the fallback when `NOTION_TOKEN` is missing, plus the `updates` list. Every work needs a Japanese description (`説明（日本語）`).
- Do not publish any work the owner has not marked `掲載` in the database. Works related to the streamer "25" are not to be listed (exception: Spoon Awards Simp Tracker).
- Design follows "A — Quiet Grid": light background `#FAFAF7`, one accent `#2F4BFF`, Inter / Noto Sans JP / JetBrains Mono. Keep it simple and refined; no gradients or emoji.
- Never run `wrangler deploy` without the owner's explicit go-ahead. Pushing to `main` deploys to production through GitHub Actions, so push work to a branch first unless the owner says otherwise.
- `NOTION_TOKEN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are GitHub Actions secrets (`NOTION_TOKEN` also goes in `.dev.vars` locally). Never commit them, print them, or ask for them in chat.
- Only pages under a work's Notion page are published. Do not add links or crawling that reach outside that tree.
- Card thumbnails come from the `サムネイル` property (falling back to the page cover). The build downloads them to `dist/thumbs/`.
- If `NOTION_TOKEN` is set but the database cannot be read, the build fails on purpose so stale data is never deployed.

## Planned

- Visitor counter backed by a Worker endpoint (KV or D1). The footer currently shows a placeholder (`renderCounter` in `public/app.js`).
- Link-exchange banner (88×31) as an image.
