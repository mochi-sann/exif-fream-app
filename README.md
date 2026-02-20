# EXIF Frame App

画像をアップロードすると EXIF 情報を読み取り、下部情報帯と画像枠を合成した JPEG を生成する Web アプリです。

## 主な機能

- 複数画像アップロードと順次生成
- EXIF 読み取り（撮影機材・焦点距離・F値・シャッター速度・ISO など）
- 画像下部への EXIF フレーム描画
- 画像周囲の `Image Border` サイズ調整
- `Frame Style`（黒帯 / 白余白）切り替え
- 生成中のスライダー変更で旧生成を中断し、最新設定で再生成
- 1枚保存 / 全件一括保存（JPEG）
- `Frame Style` と `Image Border` 設定のブラウザ保存（localStorage）

## 技術スタック

- React 19
- TanStack Router
- Vite
- Tailwind CSS
- TypeScript
- Vitest

## セットアップ

```bash
pnpm install
pnpm run dev
```

- 開発サーバー: `http://localhost:3000`

## 使い方

1. 「画像を選択（複数可）」で写真をアップロード
2. `Frame Style` と `Image Border` を調整
3. プレビューを確認
4. `JPEG保存`（個別）または `全件JPEG保存`（一括）

## スクリプト

```bash
pnpm run dev      # 開発サーバー
pnpm run build    # 本番ビルド
pnpm run preview  # ビルド確認
pnpm run test     # テスト
pnpm run check    # Biome チェック
pnpm run lint     # Biome lint
pnpm run format   # Biome format
```

## Cloudflare Pages デプロイ

Cloudflare Pages の管理画面（Dashboard）からデプロイする前提の設定です。

### Build settings

- Framework preset: `None`
- Build command: `pnpm run build`
- Build output directory: `dist`
- Root directory: `/`（リポジトリルート）

### Environment variables

- `NODE_VERSION=22`

### 運用メモ

- GitHub 連携で `main` を Production branch に設定すると、push で自動デプロイされます。
- 現在は `_redirects` を追加していません。将来、直接URLアクセスで404が出る場合は `public/_redirects` を追加してください。
  - `/* /index.html 200`

### Wrangler Deploy を使う場合

- `wrangler.toml` を追加済みです（`name` / `compatibility_date`）。
- Deploy command 例:
  - `npx wrangler deploy --assets=./dist`

## 実装メモ

- EXIF フレーム描画: `src/lib/image-compose.ts`
- EXIF 抽出: `src/lib/exif.ts`
- 画面UI: `src/routes/index.tsx`
- 型定義: `src/types/exif-frame.ts`

## 注意事項

- 画像によっては EXIF が欠損している場合があり、その項目は `N/A` 表示になります。
- ブラウザのダウンロード制限により、一括保存時は保存確認が複数回表示される場合があります。
