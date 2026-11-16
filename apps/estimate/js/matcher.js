// ④ 単価の推定：明細の「名称・規格・単位」に近い行を単価表から探す。DOM 非依存。
//
// 考え方
//  1. 表記ゆれをそろえる（全角/半角、ひらがな/カタカナ、記号、㎡/m2/平米 など）
//  2. 名称・規格それぞれの「文字のつながり（2 文字ずつ）」がどれだけ共通しているかで似ている度合いを出す
//  3. 単位が違う候補は単価の意味が違うので大きく減点、工種が同じなら少し加点
//  4. 0〜1 の一致度が高い順に候補を返す。一定以上なら自動で採用、それ未満は人が選ぶ
import { toNumber } from "./calc.js";

/** 自動で採用する一致度の下限 */
export const AUTO_APPLY_SCORE = 0.6;

const UNIT_ALIASES = [
  [/^(m2|㎡|平米|平方メートル|m\^2)$/, "m2"],
  [/^(m3|㎥|立米|立方メートル|m\^3)$/, "m3"],
  [/^(m|メートル|ｍ)$/, "m"],
  [/^(箇所|ヶ所|ケ所|カ所|か所|個所|ヵ所|所)$/, "箇所"],
  [/^(式|一式|1式)$/, "式"],
  [/^(t|トン|ton)$/, "t"],
  [/^(本)$/, "本"],
  [/^(枚)$/, "枚"],
  [/^(台|基)$/, "台"],
  [/^(個|ケ|ヶ|コ)$/, "個"],
  [/^(組|セット|set)$/, "組"],
  [/^(人工|人)$/, "人工"],
];

/** 単位の表記をそろえる（"㎡" "平米" → "m2"） */
export function normalizeUnit(u) {
  const s = String(u ?? "").normalize("NFKC").replace(/\s/g, "").toLowerCase();
  if (!s) return "";
  for (const [re, to] of UNIT_ALIASES) if (re.test(s)) return to;
  return s;
}

/** 文字の表記をそろえる（照合用。表示には使わない） */
export function normalizeText(t) {
  return String(t ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)) // ひらがな→カタカナ
    .replace(/[\s()（）［］\[\]「」『』【】・,，、。.:：;；/／\\'"＿_~〜-]/g, "")
    .replace(/[ー－―‐]/g, "ー");
}

/** 2 文字ずつの組の集合（1 文字なら 1 文字） */
function grams(s) {
  if (s.length <= 1) return s ? [s] : [];
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

/** 2 つの文字列の似ている度合い（0〜1）。片方がもう片方を含むときは高めに出す */
export function similarity(a, b) {
  const x = normalizeText(a), y = normalizeText(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const gx = grams(x), gy = grams(y);
  const counts = new Map();
  for (const g of gy) counts.set(g, (counts.get(g) ?? 0) + 1);
  let common = 0;
  for (const g of gx) {
    const n = counts.get(g);
    if (n) { common++; counts.set(g, n - 1); }
  }
  const dice = (2 * common) / (gx.length + gy.length);
  if (x.includes(y) || y.includes(x)) {
    const ratio = Math.min(x.length, y.length) / Math.max(x.length, y.length);
    return Math.max(dice, 0.55 + 0.4 * ratio);
  }
  return dice;
}

/**
 * 明細 1 行について単価表の候補を探す。
 * item = { name, spec, unit }、context = { section: "内装工事" }
 * 戻り値 = [{ entry, score, nameScore, specScore, unitMatch }]（score の高い順）
 */
export function findCandidates(item, priceTable, { section = "", limit = 5 } = {}) {
  if (!normalizeText(item.name)) return [];
  const unit = normalizeUnit(item.unit);
  const results = [];
  for (const entry of priceTable) {
    const names = [entry.name, ...(entry.aliases ?? [])];
    const nameScore = Math.max(...names.map((n) => similarity(item.name, n)));
    if (nameScore < 0.2) continue;

    // 規格は「明細の名称＋規格」と「単価表の規格」で比べる（名称に規格を書く人もいるため）
    const specScore = entry.spec ? similarity(`${item.name}${item.spec ?? ""}`, entry.spec) : item.spec ? 0 : 0.5;
    const eUnit = normalizeUnit(entry.unit);
    const unitMatch = !unit || !eUnit ? null : unit === eUnit;
    const sectionMatch = section && entry.section ? similarity(section, entry.section) >= 0.5 : false;

    let score = 0.7 * nameScore + 0.2 * specScore + (unitMatch ? 0.1 : 0) + (sectionMatch ? 0.05 : 0);
    if (unitMatch === false) score *= 0.5;
    results.push({ entry, score: Math.min(1, score), nameScore, specScore, unitMatch });
  }
  return results
    .filter((r) => r.score >= 0.25) // 明らかに別物は候補に出さない
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * 自動で採用してよい候補を 1 つ選ぶ。採用しないときは null と理由を返す。
 * 一致度が基準未満、別の項目が僅差で並んでいる、同じ名称の規格違いしかなく明細の規格と合わない、
 * のいずれかのときは人に選んでもらう。item を渡すと規格の判定も行う。
 */
export function pickAuto(candidates, threshold = AUTO_APPLY_SCORE, item = null) {
  const [first, second] = candidates;
  if (!first) return { pick: null, reason: "候補なし" };
  if (first.score < threshold) return { pick: null, reason: "一致度が低い" };
  if (second && first.score - second.score < 0.08 && normalizeText(first.entry.name) !== normalizeText(second.entry.name)) {
    return { pick: null, reason: "候補が僅差" };
  }
  // 同じ名称で規格違いの行が並んでいるときは、明細の規格に書かれた数値（強度・寸法など）がすべて含まれる行を選ぶ。
  // どれにも含まれなければ人に選んでもらう（例：24-18-20N の生コンに、水中用 30-18-20BB しかない）
  const want = numbersIn(item?.spec);
  const sameName = candidates.filter((c) => normalizeText(c.entry.name) === normalizeText(first.entry.name));
  if (want.length && sameName.length > 1) {
    const fits = (c) => {
      const have = numbersIn(`${c.entry.name} ${c.entry.spec}`);
      return want.every((n) => have.includes(n));
    };
    if (fits(first)) return { pick: first, reason: "" };
    const alt = sameName.find((c) => fits(c) && first.score - c.score < 0.1);
    if (alt) return { pick: alt, reason: "" };
    return { pick: null, reason: "規格が合わない" };
  }
  return { pick: first, reason: "" };
}

/** 文字列に含まれる数値の一覧（"t12.5 65形" → ["12.5", "65"]） */
function numbersIn(s) {
  return String(s ?? "").normalize("NFKC").match(/\d+(?:\.\d+)?/g) ?? [];
}

/** 一致度の目安 */
export const confidence = (score) => (score >= 0.8 ? "高" : score >= AUTO_APPLY_SCORE ? "中" : "低");

/** 単価表 CSV の見出し（別名も受け付ける） */
export const PRICE_COLUMNS = {
  code: ["コード", "番号", "no", "no.", "id"],
  section: ["工種", "分類", "区分", "種目", "科目"],
  name: ["名称", "品名", "項目", "項目名", "細目"],
  spec: ["規格・仕様", "規格", "仕様", "摘要", "規格仕様"],
  unit: ["単位"],
  price: ["単価", "単価(円)", "価格"],
  aliases: ["別名", "キーワード", "同義語", "別称"],
  source: ["出典", "参照", "根拠"],
  updated: ["更新日", "日付", "改定日", "時点"],
};

/** CSV から読んだ行を単価表の形にする（単価が数値でない行は除く） */
export function toPriceEntries(records) {
  return records
    .filter((r) => r.name && String(r.price ?? "").trim() !== "" && Number.isFinite(Number(String(r.price).normalize("NFKC").replace(/[,¥円\s]/g, ""))))
    .map((r) => ({
      code: r.code ?? "",
      section: r.section ?? "",
      name: r.name,
      spec: r.spec ?? "",
      unit: r.unit ?? "",
      price: toNumber(r.price),
      aliases: String(r.aliases ?? "").split(/[|｜;；、,]/).map((s) => s.trim()).filter(Boolean),
      source: r.source ?? "",
      updated: r.updated ?? "",
    }));
}
