import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCSV, rowsToObjects } from "../js/csv.js";
import { normalizeUnit, normalizeText, similarity, findCandidates, pickAuto, toPriceEntries, PRICE_COLUMNS } from "../js/matcher.js";

const table = toPriceEntries(
  rowsToObjects(parseCSV(readFileSync(new URL("../data/sample-unit-prices.csv", import.meta.url), "utf8")), PRICE_COLUMNS),
);
const best = (item, section = "") => pickAuto(findCandidates(item, table, { section }), undefined, item).pick?.entry.code ?? null;

test("サンプル単価表を読み込める", () => {
  assert.equal(table.length, 49);
  assert.deepEqual(table.find((e) => e.code === "N-003").aliases, ["LGS壁下地", "壁下地", "軽天壁", "間仕切下地"]);
});

test("単位・文字の表記ゆれをそろえる", () => {
  assert.equal(normalizeUnit("㎡"), "m2");
  assert.equal(normalizeUnit("平米"), "m2");
  assert.equal(normalizeUnit("ヶ所"), "箇所");
  assert.equal(normalizeUnit("一式"), "式");
  assert.equal(normalizeText("ＬＧＳ（壁）"), "lgs壁");
  assert.equal(normalizeText("はばき"), "ハバキ");
  assert.equal(similarity("幅木", "幅木"), 1);
  assert.equal(similarity("", "幅木"), 0);
});

test("表記ゆれのある名称から正しい単価を推定する", () => {
  assert.equal(best({ name: "ＬＧＳ壁下地", spec: "65型", unit: "㎡" }, "内装工事"), "N-003");
  assert.equal(best({ name: "天井ボード", spec: "化粧石膏ボード 9.5", unit: "平米" }), "N-005");
  assert.equal(best({ name: "石膏ボード張り（壁）", spec: "t12.5", unit: "m2" }), "N-007");
  assert.equal(best({ name: "巾木", spec: "H60", unit: "m" }), "N-014");
  assert.equal(best({ name: "スチールドア", spec: "", unit: "ヶ所" }), "G-003");
  assert.equal(best({ name: "生コン", spec: "Fc24", unit: "m3" }), "C-001");
});

test("単位で候補を選び分ける", () => {
  assert.equal(best({ name: "産廃処分", unit: "式" }), "D-005");
  assert.equal(best({ name: "産廃処分", unit: "m3" }), "D-004");
});

test("判断できないものは自動で採用しない", () => {
  assert.equal(pickAuto(findCandidates({ name: "ガラス清掃", unit: "m2" }, table)).reason, "候補が僅差");
  assert.equal(pickAuto(findCandidates({ name: "外構植栽", unit: "本" }, table)).reason, "候補なし");
  assert.deepEqual(findCandidates({ name: "" }, table), []);
});

test("同じ名称の規格違いしかなく、明細の規格と合わないときは自動で採用しない", () => {
  const t = [
    { code: "A", name: "生コンクリート", spec: "(水中用)30-18-20BB 町田市", unit: "m3", price: 25500 },
    { code: "B", name: "生コンクリート", spec: "中庸熱24-8-20M W/C55%以下", unit: "m3", price: 24000 },
  ];
  const item = { name: "生コンクリート", spec: "普通 24-18-20N", unit: "m3" };
  assert.equal(pickAuto(findCandidates(item, t), undefined, item).reason, "規格が合わない");
  const item2 = { name: "生コンクリート", spec: "水中用 30-18-20BB", unit: "m3" };
  assert.equal(pickAuto(findCandidates(item2, t), undefined, item2).pick.entry.code, "A");
  // 規格を書いていない明細はこれまでどおり
  const item3 = { name: "生コン", spec: "", unit: "m3" };
  assert.ok(pickAuto(findCandidates(item3, t), undefined, item3).pick);
});
