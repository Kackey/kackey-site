# kackey-site

日本語 | [English](README.en.md)

Kackey のポートフォリオサイトです。#KackeyAI として AI と協業して作った作品と、その作り方を並べています。

## 構成

- `public/` … 公開するファイル一式（HTML / CSS / JavaScript）
  - `public/data/works.json` … 作品データ。作品の追加・更新はこのファイルを編集するだけで反映されます
- `src/worker.js` … 作品の詳細ページ（`/works/〈作品ID〉`）を表示する Worker。本文は Notion から読み込みます
- `src/notion.js` … Notion のブロックを HTML に変換する処理
- `wrangler.jsonc` … Cloudflare Workers（静的アセット＋Worker）の設定

## 作品の詳細ページ（Notion連携）

各作品の説明は Notion で書き、サイトのデザインで表示します。

1. Notion でインテグレーションを作成し、トークンを Cloudflare の Worker にシークレット `NOTION_TOKEN` として登録する（ダッシュボードの Settings › Variables and Secrets）
2. 説明を書いた Notion ページを、そのインテグレーションに共有する（ページ右上の「…」›「接続」）
3. `public/data/works.json` の該当作品の `notion.ja`（英語版があれば `notion.en`）に、ページのURLかIDを書く

ページの内容は30分キャッシュされます。`notion` が空の作品は「準備中」と表示されます。

- ページ内のデータベースは表として表示します（人物・メール・電話番号・ファイルの列は出しません。1つのデータベースにつき先頭100件まで）
- 子ページとデータベースの各行は `/works/〈作品ID〉/p/〈ページID〉` で開けます。作品のNotionページの配下にあるページだけを表示します
- 1回の表示で呼ぶNotion APIの回数に上限があります（既定45回。Workersの無料プランの上限50回に収めるため）。長いページは一部を省略して表示します。有料プランでは環境変数 `NOTION_FETCH_BUDGET` で上限を上げられます

## ローカルで確認する

```sh
npm install
cp .dev.vars.example .dev.vars   # NOTION_TOKEN を書く（コミットしない）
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
