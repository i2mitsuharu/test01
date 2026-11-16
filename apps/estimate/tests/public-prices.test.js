import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseLaborCSV, prefecturesOf, laborToEntries, materialsToEntries, mergeEntries } from "../js/public-prices.js";
import { findCandidates, pickAuto } from "../js/matcher.js";
import { parseCSV } from "../js/csv.js";

const read = (p) => readFileSync(new URL(`../data/prices/${p}`, import.meta.url), "utf8");
const labor = parseLaborCSV(read("labor-rates.csv"));
const materials = materialsToEntries(read("materials.csv"));

test("労務単価：47都道府県 × 50職種", () => {
  assert.equal(labor.length, 2350);
  const prefs = prefecturesOf(labor);
  assert.equal(prefs.length, 47);
  assert.deepEqual(prefs[0], { code: "01", name: "北海道" });
  assert.equal(new Set(labor.map((r) => r.job)).size, 50);
});

test("労務単価：原表の値と一致する（東京都・鳥取県）", () => {
  const tokyo = laborToEntries(labor, "13");
  const get = (rows, job) => rows.find((e) => e.name === job).price;
  assert.equal(get(tokyo, "特殊作業員"), 30700);
  assert.equal(get(tokyo, "普通作業員"), 27000);
  assert.equal(get(tokyo, "型わく工"), 33000);
  assert.equal(get(laborToEntries(labor, "13", { withCost: true }), "特殊作業員"), 45300);
  // 鳥取県の営繕単価に載っている労務単価とも一致する
  const tottori = laborToEntries(labor, "31");
  assert.equal(get(tottori, "特殊作業員"), 23600);
  assert.equal(get(tottori, "とび工"), 28000);
  // 単価が設定されていない職種は含めない
  assert.ok(!tokyo.some((e) => e.name === "屋根ふき工"));
  assert.ok(tokyo.every((e) => e.price > 0 && e.unit === "人"));
});

test("材料単価：すべての行に単価・単位・出典・時点がある", () => {
  assert.equal(materials.length, 45);
  for (const e of materials) {
    assert.ok(e.price > 0, e.name);
    assert.ok(e.unit && e.source && e.updated === "2026-11", e.name);
  }
  assert.equal(new Set(materials.map((e) => e.code)).size, materials.length);
});

test("種別：内訳書の科目と職種", () => {
  const rows = parseCSV(read("work-types.csv"));
  assert.equal(rows.length - 1, 34);
  const jobs = new Set(labor.map((r) => r.job));
  for (const r of rows.slice(1)) {
    for (const j of [...r[4].split("|"), ...r[5].split("|")].filter(Boolean)) {
      assert.ok(jobs.has(j) || j === "建築ブロック工", `${r[2]}: ${j}`);
    }
  }
});

test("見積の明細から公表単価を推定できる", () => {
  const table = mergeEntries(laborToEntries(labor, "13"), materials);
  const best = (item) => pickAuto(findCandidates(item, table), undefined, item).pick?.entry;
  assert.equal(best({ name: "型枠工", unit: "人" }).name, "型わく工");
  assert.equal(best({ name: "石膏ボード", unit: "m2" }).name, "せっこうボード");
  assert.equal(best({ name: "構造用合板 12mm", unit: "枚" }).name, "針葉樹合板");
});

test("同じコードの行は追加時に置き換える", () => {
  const a = laborToEntries(labor, "13");
  const merged = mergeEntries(mergeEntries([], a), a);
  assert.equal(merged.length, a.length);
});
