import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { roundYen, toNumber, itemAmount, calcEstimate, formatDateJa } from "../js/calc.js";
import { renderSheet, esc } from "../js/sheet.js";

test("端数処理", () => {
  assert.equal(roundYen(1234.5), 1234);
  assert.equal(roundYen(1234.5, "round"), 1235);
  assert.equal(roundYen(1234.1, "ceil"), 1235);
  assert.equal(roundYen(0.1 * 3 * 10), 3); // 浮動小数点誤差で 2 にならない
  assert.equal(roundYen(-1234.5), -1234);
});

test("数値変換", () => {
  assert.equal(toNumber("1,200"), 1200);
  assert.equal(toNumber("１２．５"), 12.5);
  assert.equal(toNumber("¥3,000円"), 3000);
  assert.equal(toNumber(""), 0);
  assert.equal(toNumber("abc"), 0);
});

test("明細の金額", () => {
  assert.equal(itemAmount({ qty: 85.5, unitPrice: 3800 }), 324900);
  assert.equal(itemAmount({ qty: 152.3, unitPrice: 4500 }), 685350);
  assert.equal(itemAmount({ qty: 1.333, unitPrice: 1000 }), 1333);
  assert.equal(itemAmount({ qty: "", amount: 50000 }), 50000); // 金額を直接入力（一式など）
});

test("見積全体の計算", () => {
  const est = {
    settings: { taxRate: 10, discount: 500, expenses: [{ name: "諸経費", mode: "rate", rate: 10 }, { name: "運搬費", mode: "amount", amount: 2000 }] },
    sections: [
      { name: "A", items: [{ qty: 10, unitPrice: 1000 }] },
      { name: "B", items: [{ qty: 2.5, unitPrice: 333 }] },
    ],
  };
  const c = calcEstimate(est);
  assert.equal(c.sections[1].subtotal, 832);
  assert.equal(c.direct, 10832);
  assert.deepEqual(c.expenses.map((e) => e.amount), [1083, 2000]);
  assert.equal(c.subtotal, 10832 + 1083 + 2000 - 500);
  assert.equal(c.tax, Math.floor(c.subtotal * 0.1));
  assert.equal(c.total, c.subtotal + c.tax);
});

test("サンプル見積の合計", () => {
  const est = JSON.parse(readFileSync(new URL("../data/sample-estimate.json", import.meta.url)));
  const c = calcEstimate(est);
  assert.equal(c.direct, 3376876); // 手計算と一致
  assert.equal(c.total, 4369984);
  assert.equal(c.total, c.subtotal + c.tax);
});

test("日付表示", () => {
  assert.equal(formatDateJa("2026-11-12"), "2026年11月12日");
  assert.equal(formatDateJa(""), "");
});

test("見積書の HTML は入力値をエスケープする", () => {
  assert.equal(esc('<b>"&'), "&lt;b&gt;&quot;&amp;");
  const html = renderSheet({ meta: { client: { name: "<script>x</script>" } }, settings: {}, sections: [] });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("御 見 積 書"));
});

import { parseCSV, toCSV, rowsToObjects, ITEM_COLUMNS } from "../js/csv.js";
import { importItemRows, inputNumber } from "../js/editor.js";

test("CSV の読み書き（引用符・カンマ・改行）", () => {
  const rows = [["名称", "規格"], ["石膏ボード", 't12.5, "準不燃"'], ["複数行", "1行目\n2行目"]];
  const text = toCSV(rows);
  assert.ok(text.startsWith("﻿"));
  assert.deepEqual(parseCSV(text), rows);
});

test("明細 CSV を工種ごとに取り込む（見出しの別名を受け付ける）", () => {
  const recs = rowsToObjects(parseCSV("種目,品名,摘要,数量,単位,単価\n内装,幅木,H60,\"1,200\",m,780\n内装,天井,,10,m2,\n塗装,EP,,5,m2,1250"), ITEM_COLUMNS);
  const secs = importItemRows(recs, [], { replace: true });
  assert.deepEqual(secs.map((s) => [s.name, s.items.length]), [["内装", 2], ["塗装", 1]]);
  assert.equal(secs[0].items[0].qty, 1200);
  assert.equal(secs[0].items[1].unitPrice, "");
  const appended = importItemRows(recs, secs, { replace: false });
  assert.equal(appended[0].items.length, 4);
});

test("入力欄の数値", () => {
  assert.equal(inputNumber(""), "");
  assert.equal(inputNumber("  "), "");
  assert.equal(inputNumber("1,500"), 1500);
});
