# CLAUDE.md

Notes for Claude when working in this repository.

## What this is

Kackey's portfolio site for #KackeyAI. Plain static HTML / CSS / JavaScript, served by Cloudflare Workers static assets (`wrangler.jsonc`). No build step.

## Rules

- All text inside the repository (code comments, commit messages, file names) is in English. User-facing copy on the site is bilingual (JA / EN).
- README is kept in two versions: `README.md` (Japanese) and `README.en.md` (English). Update both together.
- Works data lives only in `public/data/works.json`. Every work needs `ja` and `en` descriptions.
- Do not list any work that is not in `works.json` without the owner's approval. Works related to the streamer "25" are not to be listed (exception: Spoon Awards Simp Tracker).
- Design follows "A — Quiet Grid": light background `#FAFAF7`, one accent `#2F4BFF`, Inter / Noto Sans JP / JetBrains Mono. Keep it simple and refined; no gradients or emoji.
- Never run `wrangler deploy` without the owner's explicit go-ahead.

## Planned

- Visitor counter backed by a Worker endpoint (KV or D1). The footer currently shows a placeholder (`renderCounter` in `public/app.js`).
- Screenshots for each work card.
- Link-exchange banner (88×31) as an image.
