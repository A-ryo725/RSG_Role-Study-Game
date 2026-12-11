# 単位防衛スライド・レイド（SlideRaid）ボス別 UI＆アセット保存フォルダ

このディレクトリは、**ボス種別ごとのUIテーマ・キャラ立ち絵・ダンジョン背景・単体プレビュー**を管理するアセットフォルダです。  
フォルダ構造は **そのまま Google Cloud Storage (GCS) へアップロードして配信できる形** に統一しています。

---

## ディレクトリ構成

```text
UI/
├── index.html          # 4ボスのUIを一括比較できる総合ギャラリー
├── manifest.json       # 全ボスのテーマ＆アセット一覧（GCS移行用インデックス）
├── README.md           # この案内ドキュメント
├── dragon/             # ドラゴン（炎の古代遺跡）
│   ├── boss.jpg        # バトル用ボクセルボス立ち絵
│   ├── chibi.jpg       # 牧場用ゆるキャラ立ち絵
│   ├── bg-dungeon.jpg  # 専用ダンジョン背景
│   ├── theme.json      # カラーパレット＆設定
│   └── ui-preview.html # 単体バトルUIプレビュー
├── golem/              # ゴーレム（蒼の結晶要塞）
├── slime/              # スライム（幻想の魔導泉）
└── ghost/              # おばけ（月夜の幽霊図書館）
```

---

## Google Cloud Storage へ保存・配信する場合の手順

1. GCS バケット（例: `gs://slide-raid-ui-assets/`）を作成し、必要な公開読み取り／CORS設定を行います。
2. この `UI` フォルダごとアップロードします：
   ```bash
   gcloud storage cp -r ./* gs://slide-raid-ui-assets/UI/
   ```
3. Next.js アプリ側では `NEXT_PUBLIC_ASSET_BASE_URL=https://storage.googleapis.com/slide-raid-ui-assets/UI` を設定するだけで、`manifest.json` および各ボスの `assets` パス（例: `dragon/boss.jpg`）をそのまま参照できます。
