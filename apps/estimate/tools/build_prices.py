"""公表資料から単価表（労務単価・材料単価・種別）の CSV を作る。

使い方（取得のしかたは data/prices/README.md を参照）:
    python3 tools/build_prices.py <取得した資料のフォルダ> data/prices

フォルダに置くファイル（ファイル名は固定）:
    labor.txt     国交省「令和8年3月から適用する公共工事設計労務単価」PDF を pdftotext -layout したもの
    sekisan.txt   国交省「公共建築工事標準単価積算基準 第2編 建築工事（令和8年改定）」PDF を pdftotext -layout したもの
    tottori.txt   鳥取県「営繕工事設計標準単価 建築（新営）令和8年10月」PDF を pdftotext -layout したもの
    wood.xlsx     農水省「木材価格統計調査 木材価格（令和8年10月）」統計表（e-Stat）
    meti.xlsx     経産省「生産動態統計 共通集計表（令和8年8月）」（e-Stat）

出力（UTF-8 BOM 付き CSV。Excel でそのまま開ける）:
    labor-rates.csv  47 都道府県 × 50 職種の労務単価（円/人日）と必要経費込みの参考値
    work-types.csv   種別（内訳書標準書式の科目）と、その種別で使う主な職種
    materials.csv    材料単価（2026年11月時点）。見積アプリの「単価表」にそのまま読み込める形式
"""
import csv
import json
import re
import sys
from pathlib import Path

import openpyxl

PRICE_DATE = "2026-11"  # 単価表の時点
SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)


def write_csv(name, header, rows):
    with open(OUT / name, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, lineterminator="\r\n")
        w.writerow(header)
        w.writerows(rows)
    print(f"{name}: {len(rows)} 行")


# ---------------------------------------------------------------------------
# 1. 労務単価（国交省 令和8年3月適用）
# ---------------------------------------------------------------------------
JOBS = [
    "特殊作業員", "普通作業員", "軽作業員", "造園工", "法面工", "とび工", "石工", "ブロック工", "電工", "鉄筋工",
    "鉄骨工", "塗装工", "溶接工", "運転手（特殊）", "運転手（一般）", "潜かん工", "潜かん世話役", "さく岩工",
    "トンネル特殊工", "トンネル作業員", "トンネル世話役", "橋りょう特殊工", "橋りょう塗装工", "橋りょう世話役",
    "土木一般世話役", "高級船員", "普通船員", "潜水士", "潜水連絡員", "潜水送気員", "山林砂防工", "軌道工",
    "型わく工", "大工", "左官", "配管工", "はつり工", "防水工", "板金工", "タイル工", "サッシ工", "屋根ふき工",
    "内装工", "ガラス工", "建具工", "ダクト工", "保温工", "設備機械工", "交通誘導警備員Ａ", "交通誘導警備員Ｂ",
]
# 国交省「調査対象職種の定義・作業内容」の番号（48 建築ブロック工は今回の単価表に設定なし）
JOB_NO = {j: (i + 1 if i < 47 else i + 2) for i, j in enumerate(JOBS)}
JOB_ALIASES = {
    "特殊作業員": "特作", "普通作業員": "普作|手元|雑工", "軽作業員": "軽作業|片付け作業員",
    "とび工": "鳶工|足場工", "電工": "電気工", "型わく工": "型枠工|型枠大工", "大工": "造作大工",
    "左官": "左官工", "内装工": "ボード工|クロス工|床工|内装仕上工", "運転手（特殊）": "重機オペレーター|オペ",
    "運転手（一般）": "ドライバー|トラック運転手", "交通誘導警備員Ａ": "ガードマン|交通誘導員",
    "交通誘導警備員Ｂ": "ガードマン|交通誘導員", "はつり工": "斫り工", "設備機械工": "設備工",
}


def build_labor():
    txt = (SRC / "labor.txt").read_text(encoding="utf-8").splitlines()
    # 後半の「必要経費込み参考値」付きの表（空欄が「-」で示される）を使う
    start = next(i for i, l in enumerate(txt) if "都道府県名" in l and "特殊作業員" in l and "-" in txt[i + 2])
    lines = txt[start:]
    blocks = [JOBS[0:20], JOBS[20:40], JOBS[40:50]]
    tok = re.compile(r"\(?[\d,]+\)?|-")
    data, block = {}, -1
    for i, l in enumerate(lines):
        if "都道府県名" in l:
            block += 1
        m = re.match(r"^\s*(\d{2}) (\S+)\s*$", l)
        if not m or not 0 <= block <= 2:
            continue
        code, pref = m.groups()
        cols = blocks[block]
        prev = next(lines[j] for j in range(i - 1, i - 4, -1) if lines[j].strip())
        nxt = next(lines[j] for j in range(i + 1, i + 4) if lines[j].strip())
        base = [t for t in tok.findall(prev) if not t.startswith("(")][-len(cols):]
        cost = tok.findall(nxt)[-len(cols):]
        assert len(base) == len(cols) == len(cost), (pref, block)
        for j, c in enumerate(cols):
            b = None if base[j] == "-" else int(base[j].replace(",", ""))
            w = None if cost[j] == "-" else int(cost[j].strip("()").replace(",", ""))
            data.setdefault((code, pref), {})[c] = (b, w)
    assert len(data) == 47 and all(len(v) == 50 for v in data.values())
    # 照合用：原表の東京都の値（特殊作業員・普通作業員）
    assert data[("13", "東京都")]["特殊作業員"] == (30700, 45300)
    assert data[("13", "東京都")]["普通作業員"] == (27000, 39900)

    rows = []
    for (code, pref), jobs in sorted(data.items()):
        for j in JOBS:
            b, w = jobs[j]
            rows.append([code, pref, f"{JOB_NO[j]:02d}", j, "人", "" if b is None else b, "" if w is None else w,
                         JOB_ALIASES.get(j, ""), "2026-03-01", "国交省 公共工事設計労務単価（令和8年3月適用）"])
    write_csv("labor-rates.csv",
              ["都道府県コード", "都道府県", "職種番号", "職種", "単位", "労務単価", "必要経費込み参考値", "別名", "適用開始日", "出典"],
              rows)
    return data


# ---------------------------------------------------------------------------
# 2. 種別（内訳書標準書式の科目）と主な職種（積算基準の標準歩掛りから抽出）
# ---------------------------------------------------------------------------
# (区分, 科目, 積算基準の節キー, 歩掛りに出てこない場合に職種定義から補う職種)
WORK_TYPES = [
    ("新営", "直接仮設", "1-1", ""), ("新営", "土工", "1-2", "特殊作業員|運転手（特殊）"),
    ("新営", "地業", "1-3", "特殊作業員"), ("新営", "鉄筋", "1-4", ""),
    ("新営", "コンクリート", "1-5", "特殊作業員|普通作業員|左官"), ("新営", "型枠", "1-6", ""),
    ("新営", "鉄骨", "1-7", ""), ("新営", "既製コンクリート", "1-8", ""), ("新営", "防水", "1-9", ""),
    ("新営", "石", "1-10", "石工|普通作業員"), ("新営", "タイル", "1-11", ""), ("新営", "木", "1-12", ""),
    ("新営", "屋根及びとい", "1-13", "屋根ふき工"), ("新営", "金属", "1-14", "内装工|板金工"),
    ("新営", "左官", "1-15", "左官|普通作業員"), ("新営", "建具", "1-16", "サッシ工|ガラス工"),
    ("新営", "カーテンウォール", "", "サッシ工|ガラス工|溶接工|とび工"), ("新営", "塗装", "1-17", "塗装工"),
    ("新営", "内外装", "1-18", ""), ("新営", "ユニット及びその他", "1-19", "大工|設備機械工"),
    ("新営", "発生材処理", "", "普通作業員|運転手（一般）"),
    ("屋外", "排水", "1-20", "配管工|普通作業員|特殊作業員"), ("屋外", "舗装", "1-21", ""), ("屋外", "植栽", "1-22", ""),
    ("改修", "直接仮設", "2-1", ""), ("改修", "撤去", "2-2", ""), ("改修", "防水改修", "1-9", ""),
    ("改修", "外壁改修", "2-3", "左官|タイル工|塗装工|防水工"), ("改修", "建具改修", "1-16", "サッシ工|ガラス工"),
    ("改修", "内装改修", "1-18", ""), ("改修", "塗装改修", "1-17", "塗装工"),
    ("改修", "耐震（躯体）改修", "", "鉄筋工|型わく工|特殊作業員|はつり工|溶接工"),
    ("改修", "環境配慮改修", "", "保温工|設備機械工|電工"), ("改修", "発生材処理", "", "普通作業員|運転手（一般）"),
]


def build_work_types():
    txt = (SRC / "sekisan.txt").read_text(encoding="utf-8").splitlines()
    marks, chap = [], 0
    for i, l in enumerate(txt):
        if re.match(r"^第 *\d+ *章", l):
            chap = int(re.findall(r"\d+", l)[0])
        m = re.match(r"^ *第 *(\d+) *節 *(.+)$", l)
        if m:
            marks.append((f"{chap}-{m.group(1)}", re.sub(r"\s+", "", m.group(2)), i))
    sections = {}
    for k, (key, name, start) in enumerate(marks):
        end = marks[k + 1][2] if k + 1 < len(marks) else len(txt)
        counts = {}
        for l in txt[start:end]:
            m = re.match(r"^(.+?)人[\d.]", re.sub(r"[ 　]", "", l))  # 「職種名 人 0.05」の行
            if not m:
                continue
            part = m.group(1)
            for j in JOBS + ["建築ブロック工"]:
                if part.endswith(j):
                    counts[j] = counts.get(j, 0) + 1
        sections[key] = (name, sorted(counts, key=lambda j: -counts[j]))

    rows = []
    for n, (kind, name, key, extra) in enumerate(WORK_TYPES, 1):
        sec_name, jobs = sections.get(key, ("", []))
        extra_jobs = [j for j in extra.split("|") if j and j not in jobs]
        chapter = {"1": "第1章 新営工事", "2": "第2章 改修工事"}.get(key[:1], "")
        rows.append([f"{n:02d}", kind, name, f"{chapter} 第{key[2:]}節 {sec_name}" if key else "（標準歩掛りなし）",
                     "|".join(jobs), "|".join(extra_jobs)])
    write_csv("work-types.csv",
              ["番号", "区分", "種別", "積算基準の該当節", "主な職種（標準歩掛りに出てくる順）", "補足の職種（職種定義から設定）"],
              rows)


# ---------------------------------------------------------------------------
# 3. 材料単価
# ---------------------------------------------------------------------------
MATERIAL_HEADER = ["コード", "工種", "名称", "規格・仕様", "単位", "単価", "別名", "出典", "更新日",
                   "価格の種類", "地域", "元データの時点", "時点補正率"]


def yen(v):
    return int(round(v / 10) * 10) if v >= 1000 else int(round(v))


def tottori_materials():
    """鳥取県 営繕工事設計標準単価（令和8年10月）のうち、県が独自に調査して金額を公表している資材。
    物価資料（有料）に由来する単価は県の公表版でも空欄になっているため使わない。"""
    txt = (SRC / "tottori.txt").read_text(encoding="utf-8").splitlines()
    areas = {"1": "鳥取県 鳥取地区", "6": "鳥取県 倉吉地区", "9": "鳥取県 米子地区"}
    src = "鳥取県 営繕工事設計標準単価 建築（新営）令和8年10月"
    rows = []

    def block(title):
        s = next(i for i, l in enumerate(txt) if l.strip().startswith(title) and "材料 B" in l)
        e = next(i for i in range(s + 1, len(txt)) if "材料 B" in txt[i] or "R0810_" in txt[i])
        return txt[s:e]

    def nums(l):
        return [int(x.replace(",", "")) if x not in ("－", "-") else None for x in re.findall(r"[\d,]{3,}|－", l)]

    # 生コンクリート（S-18 を採用）
    area = None
    for l in block("生ｺﾝｸﾘｰﾄ(材料)"):
        m = re.search(r"土木事務所 ?(\d+)", l)
        if m:
            area = m.group(1)
        f = re.search(r"(\d+)\(N/mm2 \)\s+([\d,]+)\s+([\d,]+)", l)
        if f and area in areas:
            fc, s18 = f.group(1), int(f.group(3).replace(",", ""))
            rows.append([f"T-RMC-{area}-{fc}", "コンクリート", "生コンクリート", f"普通 Fc{fc} S18 粗骨材20",
                         "m3", s18, "生コン|レディーミクストコンクリート", src, PRICE_DATE, "現場渡し（県調査）",
                         areas[area], "2026-10", "1.000"])
    specs = [
        ("砂(材料)", "地業", ["砂", "再生砂"], ["", ""], "山砂|埋戻し砂"),
        ("砕石(材料)", "地業", ["砕石", "砕石", "再生砕石"], ["粒度調整砕石 ～40mm", "クラッシャーラン ～40mm", "再生クラッシャーラン ～40mm"], "砕石|RC-40|C-40|M-40"),
        ("割石(材料)", "地業", ["割石"], [""], "割栗石|割ぐり石"),
        ("真砂土(材料)", "土工", ["真砂土"], ["CBR≧12"], "まさ土|埋戻し土"),
    ]
    for title, kind, names, spec, alias in specs:
        for l in block(title):
            m = re.match(r"^\S+土木事務所 ?(\d+)\s+(.*)$", l.strip())
            if not m or m.group(1) not in areas:
                continue
            for k, v in enumerate(nums(m.group(2))[:len(names)]):
                if v:
                    code = {"砂(材料)": "SND", "砕石(材料)": "CRS", "割石(材料)": "SPL", "真砂土(材料)": "MSD"}[title]
                    rows.append([f"T-{code}-{m.group(1)}-{k + 1}", kind, names[k], spec[k], "m3", v, alias,
                                 src, PRICE_DATE, "現場渡し（県調査）", areas[m.group(1)], "2026-10", "1.000"])
    return rows


def wood_materials():
    """農水省 木材価格統計（全国平均）。各品目の最新月の値を使う（2026年9〜10月）。"""
    wb = openpyxl.load_workbook(SRC / "wood.xlsx", data_only=True)
    src = "農林水産省 木材価格統計調査（令和8年10月公表分・全国平均）"
    rows = []

    sheet = wb["木材製品価格（製材品・間柱・普通合板）"]
    cur_year = None
    globals()["cur_year"] = None
    # 列（値の列。対前月差の列を飛ばす）: 1,3,5,...
    # 列番号は表の左端を 1 とした値の列（3 列目が年月、対前月差の列は飛ばす）
    items = [
        (6, "すぎ正角（乾燥材）", "10.5×10.5cm 長3.0m 2級", "m3", "すぎ角材|杉正角|すぎ柱"),
        (8, "すぎ正角（乾燥材）", "12.0×12.0cm 長3.0m 2級", "m3", "すぎ角材|杉正角"),
        (10, "すぎ正角（乾燥材）", "10.5×10.5cm 長4.0m 2級", "m3", "すぎ角材|杉正角"),
        (14, "ひのき正角（乾燥材）", "10.5×10.5cm 長3.0m 2級", "m3", "ひのき角材|桧正角|ひのき柱"),
        (16, "ひのき正角（乾燥材）", "12.0×12.0cm 長3.0m 2級", "m3", "ひのき角材|桧正角"),
        (18, "ひのき正角（乾燥材）", "10.5×10.5cm 長3.65～4.0m 2級", "m3", "ひのき角材|桧正角"),
        (20, "すぎ間柱（乾燥材）", "3.0×10.5cm 長3.0m 特等", "m3", "間柱|杉間柱"),
        (22, "ホワイトウッド間柱", "3.0×10.5cm 長3.0m 特等", "m3", "間柱|WW間柱"),
        (24, "針葉樹合板", "厚12mm 910×1820mm 1類", "枚", "構造用合板|コンパネ|合板"),
    ]
    for col, name, spec, unit, alias in items:
        v, month = latest_value(sheet, col)
        rows.append([f"W-{col:02d}", "木", name, spec, unit, yen(v), alias, src, PRICE_DATE,
                     "市場・卸売価格（統計）", "全国平均", month, "1.000"])
    sheet = wb["木材製品価格（集成管柱）"]
    for col, name, alias in [(4, "すぎ集成管柱", "集成柱|集成材"), (6, "ホワイトウッド集成管柱", "集成柱|集成材|WW集成材")]:
        v, month = latest_value(sheet, col)
        rows.append([f"W-G{col}", "木", name, "10.5×10.5cm 長2.98～3.0m 1等", "本", yen(v), alias,
                     "農林水産省 木材価格統計調査（集成管柱工場出荷価格・全国平均）", PRICE_DATE,
                     "工場出荷価格（統計）", "全国平均", month, "1.000"])
    return rows


def latest_value(ws, col):
    """「令和8年1月」「２月」…と並ぶ月次の行から、指定列の最新の数値とその年月を返す。"""
    zen = str.maketrans("０１２３４５６７８９", "0123456789")
    year, best = None, (None, None)
    for r in ws.iter_rows(values_only=True):
        label = str(next((x for x in r[:3] if isinstance(x, str) and x.strip()), "")).strip().translate(zen)
        if label.startswith("対前月"):
            break
        y = re.match(r"^令和(\d+)年(\d+)月$", label)
        m = re.match(r"^(\d+)月$", label)
        if y:
            year, month = 2018 + int(y.group(1)), int(y.group(2))
        elif m and year:
            month = int(m.group(1))
        else:
            continue
        v = r[col - 1]
        if isinstance(v, (int, float)):
            best = (v, f"{year}-{month:02d}")
    assert best[0], (ws.title, col)
    return best


# 生産動態統計の品目 → 見積用の品目（ (表番号, 品目名, 工種, 名称, 規格, 単位換算, 単位, 別名) ）
METI_ITEMS = [
    ("7340", "普通ポルトランドセメント", "コンクリート", "普通ポルトランドセメント", "バラ・袋の平均", 1, "t", "セメント"),
    ("7340", "高炉セメント", "コンクリート", "高炉セメント", "", 1, "t", "セメント|BB"),
    ("7340", "空洞コンクリートブロック", "既製コンクリート", "空洞コンクリートブロック", "全規格の平均", 1, "個", "CB|ブロック"),
    ("7340", "気泡コンクリート製品", "既製コンクリート", "ALCパネル", "軽量気泡コンクリート製品の平均", 1, "m3", "ALC|気泡コンクリート"),
    ("7340", "木毛･木片セメント板", "内外装", "木毛セメント板", "全規格の平均", 1, "枚", "木毛板"),
    ("7290", "せっこうボード", "内外装", "せっこうボード", "全厚さ・種類の平均", 1, "m2", "石膏ボード|PB|プラスターボード"),
    ("7290", "パーティクルボード", "木", "パーティクルボード", "全規格の平均", 1, "m2", "PB板|チップボード"),
    ("7290", "繊維板(中質)", "木", "MDF（中質繊維板）", "全規格の平均", 1, "m2", "MDF|繊維板"),
    ("5130", "外装タイル(５０ｃｍ２をこえるもの)", "タイル", "外装タイル", "50cm²超", 1, "m2", "外壁タイル"),
    ("5130", "内装タイル(５０ｃｍ２をこえるもの)", "タイル", "内装タイル", "50cm²超", 1, "m2", "内壁タイル"),
    ("5130", "床タイル(５０ｃｍ２をこえるもの)", "タイル", "床タイル", "50cm²超", 1, "m2", "床用タイル"),
    ("5130", "モザイクタイル(陶片)(５０ｃｍ２以下のもの)", "タイル", "モザイクタイル", "50cm²以下", 1, "m2", "モザイク"),
    ("5130", "衛生用陶磁器(水洗式大便器)", "ユニット及びその他", "水洗式大便器（陶器）", "便器本体", 1, "個", "便器|洋便器"),
    ("5130", "衛生用陶磁器(水洗式小便器)", "ユニット及びその他", "水洗式小便器（陶器）", "便器本体", 1, "個", "小便器"),
    ("5130", "衛生用陶磁器(洗面手洗器)", "ユニット及びその他", "洗面器・手洗器（陶器）", "", 1, "個", "洗面器|手洗器"),
    ("7230", "板ガラス", "建具", "板ガラス", "厚2mm換算（1換算箱=9.29m2）", 1 / 9.29, "m2", "フロートガラス|FL"),
    ("7230", "強化ガラス", "建具", "強化ガラス", "", 1, "m2", "テンパーガラス"),
    ("7230", "複層ガラス", "建具", "複層ガラス", "", 1, "m2", "ペアガラス|複層"),
    ("7230", "その他の合わせガラス", "建具", "合わせガラス", "自動車用以外", 1, "m2", "合せガラス|防犯ガラス"),
    ("7230", "ガラス短繊維(フェルト)", "内外装", "グラスウール断熱材（フェルト）", "", 1, "kg", "グラスウール|GW|断熱材"),
    ("7230", "ガラス短繊維(ボード)", "内外装", "グラスウール断熱材（ボード）", "", 1, "kg", "グラスウールボード|GWボード|断熱材"),
    ("6180", "調合ペイント", "塗装", "合成樹脂調合ペイント", "", 1 / 1000, "kg", "SOP|OP|調合ペイント"),
    ("6180", "さび止ペイント", "塗装", "さび止めペイント", "", 1 / 1000, "kg", "錆止め|さび止め"),
    ("6180", "エマルションペイント", "塗装", "合成樹脂エマルションペイント", "", 1 / 1000, "kg", "EP|エマルション"),
    ("6180", "厚膜型エマルションペイント", "塗装", "厚膜型エマルションペイント", "", 1 / 1000, "kg", "厚付け塗材|吹付材"),
    ("6180", "アクリル樹脂系塗料(常温乾燥型)", "塗装", "アクリル樹脂系塗料", "常温乾燥型", 1 / 1000, "kg", "AE|アクリル塗料"),
    ("6180", "ウレタン樹脂系塗料", "塗装", "ウレタン樹脂系塗料", "", 1 / 1000, "kg", "UE|ウレタン塗料"),
    ("6180", "エポキシ樹脂系塗料", "塗装", "エポキシ樹脂系塗料", "", 1 / 1000, "kg", "エポキシ塗料"),
    ("6180", "シンナー", "塗装", "塗料用シンナー", "", 1 / 1000, "kg", "うすめ液"),
    ("6210", "プラスチック製雨どい及び同付属品", "屋根及びとい", "塩ビ雨どい・付属品", "", 1 / 1000, "kg", "雨樋|とい|樋"),
    ("6210", "プラスチック製床材料", "内外装", "プラスチック床材", "ビニル床シート・タイル等の平均", 1 / 1000, "kg", "ビニル床|長尺シート|Pタイル"),
    ("6210", "プラスチック製パイプ", "排水", "プラスチック管", "塩ビ管等の平均", 1 / 1000, "kg", "塩ビ管|VP|VU"),
    ("2320", "ＬＥＤ器具（自動車用を除く）", "電気設備", "LED照明器具", "全種類の平均", 1, "台", "LED照明|照明器具"),
    ("2320", "ＬＥＤランプ(直管)", "電気設備", "直管形LEDランプ", "", 1, "個", "LED蛍光灯|直管LED"),
]


def meti_materials():
    """経産省 生産動態統計（販売・出荷金額 ÷ 数量 ＝ 工場出荷の平均単価）。
    2026年3〜8月の6か月平均（時点の中央 ≒ 2026年6月）を、2025年平均からの伸び率で 2026年11月時点へ補正する。"""
    wb = openpyxl.load_workbook(SRC / "meti.xlsx", read_only=True, data_only=True)
    src = "経済産業省 生産動態統計（共通集計表 令和8年8月分）"
    found = {}
    for ws in wb.worksheets:
        if not re.fullmatch(r"\d{4}", ws.title):
            continue
        rows = list(ws.iter_rows(values_only=True))
        h = next(i for i, r in enumerate(rows) if r[1] == "品目名称")
        names, items, units = rows[h], rows[h + 2], rows[h + 4]
        data = [r for r in rows[h + 6:] if r[0] and re.fullmatch(r"\d{10}", str(r[0]))]
        cols = {}
        for c in range(2, len(names)):
            if names[c]:
                cols.setdefault(names[c], {})[items[c]] = c
        for name, m in cols.items():
            qk = next((k for k in m if k and ("販売数量" in k or "出荷数量" in k)), None)
            vk = next((k for k in m if k and ("販売金額" in k or "出荷金額" in k)), None)
            if qk and vk:
                found[(ws.title, name)] = (data, m[qk], m[vk], str(units[m[qk]]), str(units[m[vk]]))

    rows = []
    for sheet, name, kind, label, spec, conv, unit, alias in METI_ITEMS:
        data, qc, vc, qu, vu = found[(sheet, name)]
        k = (1e6 if "百万円" in vu else 1e3 if "千円" in vu else 1) / (1e3 if qu.startswith("千") else 1)
        monthly = [(str(r[0]), r[qc], r[vc]) for r in data
                   if str(r[0])[6:8] != "00" and isinstance(r[qc], (int, float)) and isinstance(r[vc], (int, float)) and r[qc] > 0]
        annual = {str(r[0])[:4]: r[vc] * k / r[qc] for r in data
                  if str(r[0]).endswith("000000") and isinstance(r[qc], (int, float)) and isinstance(r[vc], (int, float)) and r[qc] > 0}
        last6 = monthly[-6:]
        assert last6[-1][0] == "2026000808", (name, last6[-1])  # 時間軸コード：年4桁+00+月+月
        p6 = sum(x[2] for x in last6) * k / sum(x[1] for x in last6)
        # 2025年平均（時点の中央 2025年7月）→ 2026年3〜8月平均（中央 2026年6月）の 11 か月の伸びを年率にし、
        # 2026年6月 → 11月の 5 か月分を補正する。年率は -10%〜+15% の範囲に収める。
        annual_rate = (p6 / annual["2025"]) ** (12 / 11)
        annual_rate = min(max(annual_rate, 0.90), 1.15)
        factor = annual_rate ** (5 / 12)
        price = p6 * factor * conv
        rows.append([f"M-{sheet}-{len(rows) + 1:02d}", kind, label, spec, unit, yen(price), alias, src, PRICE_DATE,
                     "工場出荷の平均単価（統計・参考）", "全国平均", "2026-03〜2026-08 平均", f"{factor:.3f}"])
    return rows


def build_materials():
    rows = tottori_materials() + wood_materials() + meti_materials()
    write_csv("materials.csv", MATERIAL_HEADER, rows)


if __name__ == "__main__":
    build_labor()
    build_work_types()
    build_materials()
