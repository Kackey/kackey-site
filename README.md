# kackey-site

日本語 | [English](README.en.md)

Kackey のポートフォリオサイトです。#KackeyAI として AI と協業して作った作品と、その作り方を並べています。

## 構成

- `public/` … サイトの元になるファイル一式（HTML / CSS / JavaScript）
  - `public/data/works.json` … 作品データ。作品の追加・更新はこのファイルを編集するだけで反映されます
- `scripts/build.mjs` … サイトを `dist/` に組み立てるスクリプト。各作品の詳細ページを Notion から読み込んで HTML にします
- `src/notion.js` … Notion のブロックとデータベースを HTML に変換する処理
- `.github/workflows/deploy.yml` … GitHub Actions でビルドして Cloudflare に公開する設定
- `wrangler.jsonc` … Cloudflare Workers（静的アセットのみ）の設定

## 作品の詳細ページ（Notion連携）

各作品の説明は Notion で書き、ビルド時に HTML にしてサイトのデザインで表示します。表示のたびに Notion を読みに行かないので、長いページでも省略されません。

1. Notion でインテグレーションを作成する（権限は「コンテンツを読み取る」だけ）
2. 説明を書いた Notion ページを、そのインテグレーションに接続する（ページ右上の「…」›「接続」）。親ページに接続すれば、配下のページとデータベースにも効きます
3. `public/data/works.json` の該当作品の `notion.ja`（英語版があれば `notion.en`）に、ページのURLかIDを書く

- URL：日本語は `/works/〈作品ID〉/`、英語は `/en/works/〈作品ID〉/`
- ページ内のデータベースは表として表示します（人物・メール・電話番号・ファイルの列は出しません。1つのデータベースにつき先頭100件まで）
- 子ページとデータベースの各行は `/works/〈作品ID〉/p/〈ページID〉/` に出力します。作品のNotionページの配下にあるページだけを出力し、配下の外へのリンクは表示しません
- Notion に置いた画像とファイルは、ビルド時にダウンロードして `/notion-assets/` から配信します
- `notion` が空の作品や、読み込めなかった作品は「準備中」などの案内を表示します

## 作品カードのサムネイル

トップのカードの画像は、Notion の「ポートフォリオ詳細ページ管理」データベースの「サムネイル」（未設定ならページのカバー画像）から、ビルド時にダウンロードして配信します。レコードの「作品ID」が `works.json` の `id` と一致する作品に付きます。画像は横長 16:10 を想定しています。

## 公開（GitHub Actions）

| きっかけ | 動き |
| --- | --- |
| `main` への push、毎日 5:00（日本時間）、手動実行 | ビルドして本番に公開 |
| `main` 以外のブランチへの push | ビルドしてプレビュー版だけアップロード（本番は変わりません） |

Notion を直した内容は、次の毎日の更新で反映されます。すぐ反映したいときは、GitHub の Actions タブで「Build and deploy」を手動実行します。

GitHub のリポジトリに、次のシークレットを登録してください（Settings › Secrets and variables › Actions）。

- `NOTION_TOKEN` … Notion インテグレーションのトークン
- `CLOUDFLARE_API_TOKEN` … Cloudflare の API トークン（テンプレート「Edit Cloudflare Workers」で作成）
- `CLOUDFLARE_ACCOUNT_ID` … Cloudflare のアカウントID

Cloudflare のシークレットが未登録のとき（fork など）は、ビルドだけ行ってデプロイは飛ばします（実行は失敗扱いになりません）。`NOTION_TOKEN` が未登録のときは、詳細ページが「準備中」表示になります。

## ローカルで確認する

```sh
npm install
cp .dev.vars.example .dev.vars   # NOTION_TOKEN を書く（コミットしない）
npm run dev                      # ビルドしてから wrangler dev で起動
```

## Claude との協業について

このリポジトリは #KackeyAI の取り組みとして、Claude と協業して設計・実装しています。

- `CLAUDE.md` … Claude が作業時に最初に読む、使い方とルールのまとめ

## ライセンス

[MIT License](LICENSE)
