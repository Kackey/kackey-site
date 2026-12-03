# kackey-site

日本語 | [English](README.en.md)

Kackey のポートフォリオサイトです。#KackeyAI として AI と協業して作った作品と、その作り方を並べています。

## 構成

- `public/` … 公開するファイル一式（HTML / CSS / JavaScript）
  - `public/data/works.json` … 作品データ。作品の追加・更新はこのファイルを編集するだけで反映されます
- `wrangler.jsonc` … Cloudflare Workers（静的アセット）の設定

## ローカルで確認する

```sh
npm install
npm run dev
```

## デプロイ

```sh
npx wrangler login   # 初回のみ
npm run deploy
```

## Claude との協業について

このリポジトリは #KackeyAI の取り組みとして、Claude と協業して設計・実装しています。

- `CLAUDE.md` … Claude が作業時に最初に読む、使い方とルールのまとめ

## ライセンス

[MIT License](LICENSE)
