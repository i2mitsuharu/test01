// 見積の計算と表示用の書式。DOM に依存しない純粋な関数だけを置く（node でテスト可能）。

/** 円未満の端数処理。mode: "floor"(切り捨て) | "round"(四捨五入) | "ceil"(切り上げ) */
export function roundYen(value, mode = "floor") {
  // 0.1 * 3 = 0.30000000000000004 のような誤差で 1 円ずれないよう、先に小数第 6 位で丸める
  const v = Math.round(value * 1e6) / 1e6;
  const sign = v < 0 ? -1 : 1;
  const abs = Math.abs(v);
  const r = mode === "ceil" ? Math.ceil(abs) : mode === "round" ? Math.round(abs) : Math.floor(abs);
  return sign * r;
}

/** 文字列や空欄も受け付けて数値にする（"1,200" → 1200、"" → 0） */
export function toNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value == null) return 0;
  const s = String(value).normalize("NFKC").replace(/[,\s¥円]/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** 明細 1 行の金額 = 数量 × 単価（円未満は端数処理）。金額直接入力（一式など）にも対応 */
export function itemAmount(item, mode = "floor") {
  if (item.amount != null && item.amount !== "" && (item.qty === "" || item.qty == null)) {
    return roundYen(toNumber(item.amount), mode);
  }
  return roundYen(toNumber(item.qty) * toNumber(item.unitPrice), mode);
}

/**
 * 見積全体を計算する。
 * 直接工事費 = 各工種の小計の合計
 * 諸経費     = 直接工事費 × 率（または金額指定）
 * 工事価格   = 直接工事費 + 諸経費 − 値引き（税抜）
 * 消費税     = 工事価格 × 税率（端数処理）
 * 見積金額   = 工事価格 + 消費税（税込）
 */
export function calcEstimate(estimate) {
  const s = estimate.settings ?? {};
  const mode = s.rounding ?? "floor";
  const taxRate = toNumber(s.taxRate ?? 10);

  const sections = (estimate.sections ?? []).map((sec) => {
    const items = (sec.items ?? []).map((it) => ({ ...it, amount: itemAmount(it, mode) }));
    const subtotal = items.reduce((sum, it) => sum + it.amount, 0);
    return { ...sec, items, subtotal };
  });
  const direct = sections.reduce((sum, sec) => sum + sec.subtotal, 0);

  const expenses = (s.expenses ?? []).map((ex) => {
    const amount =
      ex.mode === "amount" ? roundYen(toNumber(ex.amount), mode) : roundYen((direct * toNumber(ex.rate)) / 100, mode);
    return { ...ex, amount };
  });
  const expenseTotal = expenses.reduce((sum, ex) => sum + ex.amount, 0);

  const discount = roundYen(toNumber(s.discount), mode);
  const subtotal = direct + expenseTotal - discount;
  const tax = roundYen((subtotal * taxRate) / 100, s.taxRounding ?? "floor");
  const total = subtotal + tax;

  return { sections, direct, expenses, expenseTotal, discount, subtotal, taxRate, tax, total };
}

const yenFmt = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 0 });
const qtyFmt = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2 });

/** 金額表示（1234567 → "1,234,567"） */
export const formatYen = (n) => yenFmt.format(n);
/** 数量表示（小数第 2 位まで） */
export const formatQty = (n) => (n === "" || n == null ? "" : qtyFmt.format(toNumber(n)));

/** "2026-11-12" → "2026年11月12日" */
export function formatDateJa(iso) {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日`;
}
