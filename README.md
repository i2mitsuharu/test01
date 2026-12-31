# イソップの学習倉庫

AIとプログラミングの学習用に作ったものを置いている、趣味のサイトです（仕事の依頼は受け付けていません）。
自己紹介・作ったもの・連絡先（X）だけのシンプルな構成です。

- **ビルド不要**：HTML / CSS / JavaScript だけで動きます（npm などのインストール不要）
- **作品の追加は JSON を1か所編集するだけ**
- **自作プログラムをそのまま置ける**（`apps/` 以下）
- スマホ対応・ダークモード対応
- GitHub Pages に自動公開（GitHub Actions）

## フォルダ構成

```
.
├── index.html            トップページ（見出し・自己紹介・Contact の文章はここ）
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
│       ├── works/        作品のサムネイル画像（works.json の thumbnail で指定）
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
  "thumbnail": "assets/img/works/my-app.webp",
  "tags": ["Python", "自動化"],
  "links": [
    { "label": "GitHub", "url": "https://github.com/your-account/repo" },
    { "label": "試してみる", "url": "apps/my-app/" }
  ]
}
```

タグはボタンとして自動で表示され、絞り込みに使えます。

`thumbnail` は省略できます。指定するとカードの上にサムネイル画像が出て、クリックすると最初のリンク先へ移動します。画像は `assets/img/works/` に置き、横:縦 = 16:10（例：800×500px）にするときれいに収まります。WebP・JPEG・PNG のどれでも構いません。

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
| `--font-sans` / `--font-heading` | 本文と見出しの書体（トップページはどちらもゴシック。`apps/` 以下の見出しは `--font-serif` の明朝） |

ダークモード用の色はそのすぐ下にあります。文字は Google Fonts の Noto Sans JP を `index.html` の `<head>` で読み込んでいます（トップページは `<body class="home">` で見出しもゴシックに切り替えています）。
セクション見出しの「01 ——」の番号は自動で振られるので、セクションを増やしても書き換え不要です。

### 5. 背景画像を差し替える

背景画像は `assets/img/bg/` にあります。どれも AI で生成した写真風の画像です。同じ名前の `.svg` は前のイラスト版で、`--bg-hero` などを戻せばいつでも元に戻せます。

| ファイル | 使われている場所 | テーマ |
| --- | --- | --- |
| `hero.jpg` | ページ上部（ヘッダー下の大きな領域） | 建設中のビルを無数の小さなロボットがよじ登り、作業員が見守る現場（AI で生成した写真風画像・縦長）。見せる高さは `style.css` の `--bg-hero-position` で調整 |
| `about.jpg` | About | 木の家具と植物のあるリビングから庭を望む部屋（ChatGPT で生成した写真風画像。About だけ重ね色を薄めにしています） |
| `works.jpg` | Works | 工具・自転車・苗が並ぶ木造の作業小屋（AI で生成した写真風画像。Works だけ重ね色を 80% に薄めています） |
| `services.svg` | （いまは未使用） | ガーデニング |
| `contact.jpg` | Contact | 花のフェスティバルの庭（AI で生成した写真風画像。深緑の帯の重ね色を Contact だけ 84% に薄めています） |

- **写真に変えたいとき**：画像を `assets/img/bg/` に置き、`assets/css/style.css` 先頭の `--bg-hero` などのファイル名を書き換えます（例：`url("../img/bg/hero.jpg")`）。写真は横1600px程度・JPEG/WebPで300KB以下が目安です。
- **画像を濃く／薄く見せたいとき**：同じく先頭の `--overlay-section`（大きいほど画像が薄くなる）を調整します。
- **あるセクションだけ画像をなくしたいとき**：`index.html` の該当 `<section>` から `section-bg` と `style="..."` を消します。

## 公開する（GitHub Pages）

1. GitHub のリポジトリで **Settings → Pages → Source** を **GitHub Actions** にする
2. `main` ブランチに push すると自動で公開されます
3. 独自ドメインを使う場合は Settings → Pages → Custom domain で設定します
