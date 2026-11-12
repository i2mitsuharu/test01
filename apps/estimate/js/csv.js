// CSV の読み書き（Excel で開ける UTF-8 BOM 付き）。DOM 非依存。

/** CSV テキストを 2 次元配列にする（"..." 内のカンマ・改行・"" に対応） */
export function parseCSV(text) {
  const s = String(text).replace(/^﻿/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** 2 次元配列を CSV テキストにする（先頭に BOM を付けると Excel で文字化けしない） */
export function toCSV(rows, { bom = true } = {}) {
  const cell = (v) => {
    const t = String(v ?? "");
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return (bom ? "﻿" : "") + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/**
 * 1 行目を見出しとして、各行をオブジェクトにする。
 * aliases = { key: ["見出し名", "別名", ...] } で見出しの表記ゆれを吸収する。
 */
export function rowsToObjects(rows, aliases) {
  if (!rows.length) return [];
  const norm = (h) => String(h).normalize("NFKC").replace(/\s/g, "").toLowerCase();
  const header = rows[0].map(norm);
  const index = {};
  for (const [key, names] of Object.entries(aliases)) {
    const i = header.findIndex((h) => names.some((n) => norm(n) === h));
    if (i >= 0) index[key] = i;
  }
  return rows.slice(1).map((r) => {
    const o = {};
    for (const [key, i] of Object.entries(index)) o[key] = (r[i] ?? "").trim();
    return o;
  });
}

/** 明細 CSV の見出し（読み込み時はこれらの別名も受け付ける） */
export const ITEM_COLUMNS = {
  section: ["工種", "種目", "科目", "区分"],
  name: ["名称", "品名", "項目", "項目名", "細目"],
  spec: ["規格・仕様", "規格", "仕様", "摘要", "規格仕様"],
  qty: ["数量"],
  unit: ["単位"],
  unitPrice: ["単価", "単価(円)"],
  amount: ["金額", "金額(円)"],
  note: ["備考"],
};
