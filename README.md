# ポートフォリオサイト

自己紹介・作品（自作プログラム）・提供サービス・連絡先をまとめた、シンプルな個人サイトです。

- **ビルド不要**：HTML / CSS / JavaScript だけで動きます（npm などのインストール不要）
- **作品の追加は JSON を1か所編集するだけ**
- **自作プログラムをそのまま置ける**（`apps/` 以下）
- スマホ対応・ダークモード対応
- GitHub Pages に自動公開（GitHub Actions）

## フォルダ構成

```
.
├── index.html            トップページ（自己紹介・Services・Contact の文章はここ）
├── 404.html              ページが見つからないとき
├── data/
│   └── works.json        作品一覧のデータ ← 作品を追加するときはここだけ
├── apps/
│   └── shiki-ikou/       式のお引っこし（移項を覚えるアプリ）
├── assets/
│   ├── css/style.css     デザイン（色は先頭の :root で一括変更）
│   ├── js/main.js        作品一覧の表示処理
│   └── img/
│       ├── favicon.svg   ブラウザのタブに出るアイコン
│       └── bg/           背景画像（hero / about / works / services / contact）
└── .github/workflows/pages.yml   自動公開の設定
```

## 手元で確認する

`fetch` で JSON を読み込むため、ファイルを直接ダブルクリックするのではなく簡易サーバーで開いてください。

```bash
python3 -m http.server 8000
# → http://localhost:8000 を開く
```

## よくある更新

### 1. 自分の情報に書き換える

`Your Name`、`hello@example.com`、`your-account` を自分のものに置き換えます。

```bash
grep -rn "Your Name\|example.com\|your-account" --include=*.html --include=*.json .
```

### 2. 作品を追加する

`data/works.json` に1件追加します。並び順は `date` の新しい順に自動で整列されます。

```json
{
  "title": "作品名",
  "date": "2026-12",
  "description": "どんな課題を、どう解決したか を1〜2文で。",
  "tags": ["Python", "自動化"],
  "links": [
    { "label": "GitHub", "url": "https://github.com/your-account/repo" },
    { "label": "試してみる", "url": "apps/my-app/" }
  ]
}
```

タグはボタンとして自動で表示され、絞り込みに使えます。

### 3. ブラウザで動くプログラムを置く

1. `apps/<アプリ名>/index.html` を作る（`apps/shiki-ikou/` の `<head>` 部分をまねすると楽です）
2. `data/works.json` に `"url": "apps/<アプリ名>/"` のリンクを追加

共通の見た目を使いたい場合は `../../assets/css/style.css` を読み込んでください。
ダウンロード配布するもの（zip など）は `apps/<アプリ名>/` に置いてリンクすればOKです。

### 4. 色・文字を変える

デザインは「ナチュラル（生成り × 深緑 × 木の色）」です。`assets/css/style.css` の先頭にまとまっています。

| 設定 | 役割 |
| --- | --- |
| `--color-bg` / `--color-bg-alt` | ページの地色（生成り） |
| `--color-accent` | ボタンなどの強調色（深緑） |
| `--color-wood` | 番号・小見出しの差し色（木の色） |
| `--color-dark` | Contact とフッターの濃い面 |
| `--font-serif` / `--font-sans` | 見出し（明朝）と本文（ゴシック） |

ダークモード用の色はそのすぐ下にあります。文字は Google Fonts の Noto Serif JP / Noto Sans JP を `index.html` の `<head>` で読み込んでいます。
セクション見出しの「01 ——」の番号は自動で振られるので、セクションを増やしても書き換え不要です。

### 5. 背景画像を差し替える

背景画像は `assets/img/bg/` にあります（建設・建築・ガーデニング・ジョギング・水泳をテーマにしたSVGイラスト）。

| ファイル | 使われている場所 | テーマ |
| --- | --- | --- |
| `hero.svg` | ページ上部（ヘッダー下の大きな領域） | 街・クレーン・ジョギングコース・池・花壇 |
| `about.svg` | About | 建築の設計図 |
| `works.svg` | Works | 建設現場（クレーン・足場） |
| `services.svg` | Services | ガーデニング |
| `contact.svg` | Contact | プール・陸上トラック |

- **写真に変えたいとき**：画像を `assets/img/bg/` に置き、`assets/css/style.css` 先頭の `--bg-hero` などのファイル名を書き換えます（例：`url("../img/bg/hero.jpg")`）。写真は横1600px程度・JPEG/WebPで300KB以下が目安です。
- **画像を濃く／薄く見せたいとき**：同じく先頭の `--overlay-section`（大きいほど画像が薄くなる）を調整します。
- **あるセクションだけ画像をなくしたいとき**：`index.html` の該当 `<section>` から `section-bg` と `style="..."` を消します。

## 公開する（GitHub Pages）

1. GitHub のリポジトリで **Settings → Pages → Source** を **GitHub Actions** にする
2. `main` ブランチに push すると自動で公開されます
3. 独自ドメインを使う場合は Settings → Pages → Custom domain で設定します
   （独立後は独自ドメインにしておくと、名刺や見積書に載せやすくなります）

## 独立に向けて今後足すとよいもの

- 作品ごとの詳細ページ（課題 → 工夫 → 成果 を書くと依頼者に伝わりやすい）
- 料金の目安・制作の流れ
- お問い合わせフォーム（Formspree / Google フォームなど、サーバー不要のもの）
- ブログ・技術メモ（量が増えてきたら Astro や Eleventy などの静的サイトジェネレーターへの移行を検討）
