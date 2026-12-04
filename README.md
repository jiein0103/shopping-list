# 家族共用 買い物リスト Webアプリ

Google ToDoリスト（Google Tasks）風の白基調・超ミニマルな家族共用買い物リストアプリです。
フレームワークやビルドツールを使用せず、素の HTML / CSS / Vanilla JS + Firebase Realtime Database で軽量に動作します。

## ファイル構成

```text
shopping-list/
├── index.html          # 1画面構成のHTML
├── style.css           # ミニマル・アニメーションなしの軽量CSS
├── app.js              # Firebase Realtime Database 連携・UI制御
├── manifest.json       # PWA マニフェスト（ホーム画面追加・全画面表示）
├── sw.js               # Service Worker（オフラインキャッシュ）
├── icons/
│   ├── icon.svg        # アプリアイコン（SVG）
│   ├── icon-192.png    # PWA用アイコン（192x192）
│   └── icon-512.png    # PWA用アイコン（512x512）
└── README.md           # この手順書
```

## セットアップ手順

### 1. Firebase Realtime Database の準備
1. [Firebase コンソール](https://console.firebase.google.com/) で新しいプロジェクトを作成します。
2. 左メニューの **構築 > Realtime Database** を開き、「データベースを作成」を実行します（ロケーションは `asia-southeast1` など）。
3. **ルール** タブで、`/items` の読み書きができるように設定します（ログインなし構成のため、専用URLを知っている家族のみで共有して利用してください）。

```json
{
  "rules": {
    "items": {
      ".read": true,
      ".write": true
    }
  }
}
```

### 2. `firebaseConfig` の差し替え
1. Firebase コンソールの **プロジェクトの設定 > マイアプリ** から Web アプリ（`</>`）を追加し、表示された `firebaseConfig` をコピーします。
2. `app.js` の先頭にある `firebaseConfig` を差し替えます（`databaseURL` も必ず設定してください）。

> `firebaseConfig` が未設定のままでも、動作確認用にこの端末の `localStorage` に保存されるフォールバックモードで動作します。

### 3. GitHub Pages での公開
1. この `shopping-list` フォルダ一式を GitHub リポジトリへプッシュします。
2. リポジトリの **Settings > Pages** で公開ブランチ・フォルダを選択して保存します。
3. 発行された URL を家族のスマートフォンで開き、ブラウザメニューから「ホーム画面に追加」すると全画面のアプリのように使えます。
