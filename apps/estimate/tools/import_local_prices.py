"""自治体が公表している設計単価表を、手元で見積アプリの単価表 CSV に変換する。

東京都・埼玉県・鳥取県の単価表は、各サイトの利用規約で許可のない複製・転載が認められていないため、
このリポジトリには単価そのものを含めない。各自が公式サイトから資料をダウンロードし、
このスクリプトで変換して、自分のブラウザの見積アプリに読み込んで使う（公開・再配布はしない）。

使い方:
    python3 tools/import_local_prices.py <ダウンロードしたフォルダ> data/prices/local

フォルダに置くファイル（あるものだけ変換する。ファイル名は固定）:
    tokyo-r0811.xlsx   東京都財務局「令和8年度 東京都工事設計単価表【11月1日公表版】」エクセル版
    tokyo-r0805.xlsx   同【5月1日公表版】エクセル版（共通資材だけを使う。11月版に共通資材がないため）
    saitama-r0810.pdf  埼玉県「建築工事設計材料単価表」令和8年10月
    tottori-r0810.pdf  鳥取県「営繕工事設計標準単価 建築（新営）」令和8年10月

出力（data/prices/local/ は .gitignore 済み。コミットしないこと）:
    tokyo.csv / saitama.csv / tottori.csv   見積アプリの単価表 CSV と同じ見出し
"""
import csv
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
HEADER = ["コード", "工種", "名称", "規格・仕様", "単位", "単価", "別名", "出典", "更新日", "価格の種類", "地域"]


def norm(s):
    """半角カナ・全角英数をそろえ、改行や連続する空白を 1 つの空白にする"""
    s = unicodedata.normalize("NFKC", str(s or ""))
    return re.sub(r"\s+", " ", s).strip()


def kind_of(note):
    if "材工共" in note:
        return "材工共"
    if "手間" in note:
        return "手間"
    return "材料・その他"


def write(name, rows):
    with open(OUT / name, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, lineterminator="\r\n")
        w.writerow(HEADER)
        w.writerows(rows)
    print(f"{name}: {len(rows)} 行")


# ---------------------------------------------------------------------------
# 東京都工事設計単価表（エクセル版）
# ---------------------------------------------------------------------------
TOKYO_SHEETS = [
    # (ファイル, シート名の一部, 工種として表示する名前, コード接頭辞, 品名で絞り込む正規表現)
    ("tokyo-r0811.xlsx", "建築資材(財務)", "建築（東京都 財務局）", "TKY-Z", None),
    ("tokyo-r0811.xlsx", "建築資材（都営住宅）", "建築（東京都 都営住宅）", "TKY-J", None),
    ("tokyo-r0811.xlsx", "建設資材", "コンクリート・骨材（東京都）", "TKY-K",
     r"生コン|^砂$|砕石|再生骨材|セメント|アスファルト混合物"),
    ("tokyo-r0805.xlsx", "共通資材", "共通（東京都）", "TKY-C", None),
]


def tokyo():
    import openpyxl

    rows = []
    for file, sheet_key, kind, prefix, name_filter in TOKYO_SHEETS:
        path = SRC / file
        if not path.exists():
            continue
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        ws = next((s for s in wb.worksheets if sheet_key in s.title and "電波" not in s.title), None)
        if ws is None:
            continue
        title = next(c for c in next(ws.iter_rows(max_row=1, values_only=True)) if c)
        issued = "2026-11-01" if "１１月" in title or "11月" in title else "2026-05-01"
        source = f"東京都工事設計単価表 {sheet_key}（{issued}発行）"
        n = 0
        for r in ws.iter_rows(min_row=3, values_only=True):
            cells = [c for c in r[:6]]
            # 先頭が空の列があるシートと、ないシートがある
            if cells and cells[0] is None:
                cells = cells[1:]
            name, spec, unit, price, note = (cells + [None] * 5)[:5]
            if not name or not isinstance(price, (int, float)):
                continue
            name, spec, unit, note = norm(name), norm(spec), norm(unit), norm(note)
            if name_filter and not re.search(name_filter, name):
                continue
            n += 1
            full_spec = f"{spec}（{note}）" if note else spec
            rows.append([f"{prefix}-{n:04d}", kind, name, full_spec, unit, int(price), "", source, issued,
                         kind_of(note), "東京都"])
    if rows:
        write("tokyo.csv", rows)


# ---------------------------------------------------------------------------
# 埼玉県 建築工事設計材料単価表（PDF）
# ---------------------------------------------------------------------------
def saitama():
    path = SRC / "saitama-r0810.pdf"
    if not path.exists():
        return
    import pdfplumber

    rows, section = [], ""
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for r in table:
                    if not r or not r[0]:
                        continue
                    if all(c in (None, "") for c in r[1:4]):  # 工種の見出し行（例：「仮 設」）
                        section = norm(r[0]).replace(" ", "")
                        continue
                    if norm(r[0]) == "細目" or section in ("労務単価", "技術者単価", "工種"):
                        continue  # 労務単価は国交省の表（labor-rates.csv）を使う
                    name, spec, unit, price = (norm(c) for c in r[:4])
                    p = price.replace(",", "")
                    if not re.fullmatch(r"\d+(\.\d+)?", p):
                        continue
                    rows.append([f"STM-{len(rows) + 1:04d}", section or "建築（埼玉県）", name, spec, unit, round(float(p)), "",
                                 "埼玉県設計材料単価表 建築 令和8年10月", "2026-10-01", "材料・その他", "埼玉県"])
    write("saitama.csv", rows)


# ---------------------------------------------------------------------------
# 鳥取県 営繕工事設計標準単価（PDF。県が独自調査した資材のみ金額が載っている）
# ---------------------------------------------------------------------------
def tottori():
    path = SRC / "tottori-r0810.pdf"
    if not path.exists():
        return
    txt = subprocess.run(["pdftotext", "-layout", str(path), "-"], capture_output=True, text=True).stdout.splitlines()
    areas = {"1": "鳥取県 鳥取地区", "6": "鳥取県 倉吉地区", "9": "鳥取県 米子地区"}
    src = "鳥取県 営繕工事設計標準単価 建築（新営）令和8年10月"
    rows = []

    def block(title):
        s = next(i for i, l in enumerate(txt) if l.strip().startswith(title) and "材料 B" in l)
        e = next(i for i in range(s + 1, len(txt)) if "材料 B" in txt[i] or "R0810_" in txt[i])
        return txt[s:e]

    area = None
    for l in block("生ｺﾝｸﾘｰﾄ(材料)"):
        m = re.search(r"土木事務所 ?(\d+)", l)
        if m:
            area = m.group(1)
        f = re.search(r"(\d+)\(N/mm2 \)\s+([\d,]+)\s+([\d,]+)", l)
        if f and area in areas:
            rows.append([f"TTR-RMC-{area}-{f.group(1)}", "コンクリート", "生コンクリート", f"普通 Fc{f.group(1)} S18 粗骨材20",
                         "m3", int(f.group(3).replace(",", "")), "生コン", src, "2026-10-01", "材料・その他", areas[area]])
    specs = [("砂(材料)", "SND", "地業", ["砂", "再生砂"], ["", ""]),
             ("砕石(材料)", "CRS", "地業", ["砕石", "砕石", "再生砕石"],
              ["粒度調整砕石 ～40mm", "クラッシャーラン ～40mm", "再生クラッシャーラン ～40mm"]),
             ("割石(材料)", "SPL", "地業", ["割石"], [""]),
             ("真砂土(材料)", "MSD", "土工", ["真砂土"], ["CBR≧12"])]
    for title, code, kind, names, spec in specs:
        for l in block(title):
            m = re.match(r"^\S+土木事務所 ?(\d+)\s+(.*)$", l.strip())
            if not m or m.group(1) not in areas:
                continue
            vals = [int(x.replace(",", "")) if x != "－" else None for x in re.findall(r"[\d,]{3,}|－", m.group(2))]
            for k, v in enumerate(vals[:len(names)]):
                if v:
                    rows.append([f"TTR-{code}-{m.group(1)}-{k + 1}", kind, names[k], spec[k], "m3", v, "", src,
                                 "2026-10-01", "材料・その他", areas[m.group(1)]])
    write("tottori.csv", rows)


if __name__ == "__main__":
    tokyo()
    saitama()
    tottori()
