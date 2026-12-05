# CLAUDE.md

Notes for Claude when working in this repository.

## What this is

Kackey's portfolio site for #KackeyAI. Plain static HTML / CSS / JavaScript in `public/`. `npm run build` (`scripts/build.mjs`) copies it to `dist/` and renders the work detail pages from Notion (`src/notion.js`, Notion-Version `2026-03-11`): `/works/:id/`, `/works/:id/p/:pageId/`, and the same under `/en/`. `dist/` is served by Cloudflare Workers static assets; there is no Worker script. GitHub Actions (`.github/workflows/deploy.yml`) builds and deploys on push to `main` and daily, and uploads preview versions for other branches.

## Rules

- All text inside the repository (code comments, commit messages, file names) is in English. User-facing copy on the site is bilingual (JA / EN).
- README is kept in two versions: `README.md` (Japanese) and `README.en.md` (English). Update both together.
- Works data lives only in `public/data/works.json`. Every work needs `ja` and `en` descriptions.
- Do not list any work that is not in `works.json` without the owner's approval. Works related to the streamer "25" are not to be listed (exception: Spoon Awards Simp Tracker).
- Design follows "A — Quiet Grid": light background `#FAFAF7`, one accent `#2F4BFF`, Inter / Noto Sans JP / JetBrains Mono. Keep it simple and refined; no gradients or emoji.
- Never run `wrangler deploy` without the owner's explicit go-ahead. Pushing to `main` deploys to production through GitHub Actions, so push work to a branch first unless the owner says otherwise.
- `NOTION_TOKEN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are GitHub Actions secrets (`NOTION_TOKEN` also goes in `.dev.vars` locally). Never commit them, print them, or ask for them in chat.
- Only pages under a work's Notion page are published. Do not add links or crawling that reach outside that tree.
- Each work's Notion page goes in `notion.ja` / `notion.en` in `works.json` (URL or ID).
- Card thumbnails come from the Notion works database (data source `42b9abbb-b505-800f-a36d-000bc007ff8c`, property `サムネイル`, falling back to the page cover). The build matches rows to works by `作品ID`, downloads the image to `dist/thumbs/`, and adds `thumbnail` to `dist/data/works.json`. Do not add `thumbnail` to `public/data/works.json` by hand.

## Planned

- Visitor counter backed by a Worker endpoint (KV or D1). The footer currently shows a placeholder (`renderCounter` in `public/app.js`).
- Link-exchange banner (88×31) as an image.
