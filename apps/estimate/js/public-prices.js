// 公表資料から作った単価表（data/prices/）を、見積アプリの単価表の形に変える。DOM 非依存。
//   labor-rates.csv … 国交省 公共工事設計労務単価（令和8年3月適用）47都道府県 × 50職種
//   materials.csv   … 材料単価（2026年11月時点。出典は各行に記載）
import { parseCSV, rowsToObjects } from "./csv.js";
import { toPriceEntries, PRICE_COLUMNS } from "./matcher.js";

export const LABOR_CSV = "data/prices/labor-rates.csv";
export const MATERIALS_CSV = "data/prices/materials.csv";

const LABOR_COLUMNS = {
  prefCode: ["都道府県コード"],
  pref: ["都道府県"],
  jobNo: ["職種番号"],
  job: ["職種"],
  unit: ["単位"],
  base: ["労務単価"],
  withCost: ["必要経費込み参考値"],
  aliases: ["別名"],
  from: ["適用開始日"],
  source: ["出典"],
};

/** 労務単価 CSV のテキストを行オブジェクトにする */
export const parseLaborCSV = (text) => rowsToObjects(parseCSV(text), LABOR_COLUMNS);

/** 都道府県の一覧 [{ code, name }] */
export function prefecturesOf(laborRows) {
  const seen = new Map();
  for (const r of laborRows) if (!seen.has(r.prefCode)) seen.set(r.prefCode, r.pref);
  return [...seen].map(([code, name]) => ({ code, name }));
}

/**
 * 指定した都道府県の労務単価を単価表の行にする。
 * withCost = true なら「必要経費込み参考値」（法定福利費の事業主負担分・労務管理費・宿舎費等を含む）を使う。
 * 単価が設定されていない職種（表で「-」）は含めない。
 */
export function laborToEntries(laborRows, prefCode, { withCost = false } = {}) {
  return laborRows
    .filter((r) => r.prefCode === prefCode && String(withCost ? r.withCost : r.base).trim() !== "")
    .map((r) => ({
      code: `L-${r.prefCode}-${r.jobNo}${withCost ? "-E" : ""}`,
      section: "労務",
      name: r.job,
      spec: `${r.pref} ${withCost ? "必要経費込み参考値" : "設計労務単価"}（8時間）`,
      unit: r.unit || "人",
      price: Number(withCost ? r.withCost : r.base),
      aliases: String(r.aliases ?? "").split("|").filter(Boolean),
      source: r.source,
      updated: r.from,
    }));
}

/** 材料単価 CSV のテキストを単価表の行にする（見積アプリの単価表 CSV と同じ見出し） */
export const materialsToEntries = (text) => toPriceEntries(rowsToObjects(parseCSV(text), PRICE_COLUMNS));

/** 今の単価表に追加する。同じコードの行は新しい方で置き換える */
export function mergeEntries(current, added) {
  const codes = new Set(added.map((e) => e.code).filter(Boolean));
  return [...current.filter((e) => !e.code || !codes.has(e.code)), ...added];
}
