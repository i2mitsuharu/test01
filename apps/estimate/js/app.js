// 画面全体のまとめ役。見積データ（state）を 1 か所に持ち、
// 各画面（見積情報・明細・見積書）に変更を伝える。
import { renderSheet } from "./sheet.js";
import { emptyEstimate, normalizeEstimate, saveLocal, loadLocal, download, safeFilename } from "./store.js";
import { mountItemsEditor, importItemRows } from "./editor.js";
import { mountMetaForm } from "./metaform.js";
import { parseCSV, toCSV, rowsToObjects, ITEM_COLUMNS } from "./csv.js";
import { calcEstimate } from "./calc.js";
import { mountPricing } from "./pricing.js";

const $ = (sel) => document.querySelector(sel);

let state = loadLocal() ?? emptyEstimate();

// ---------- 再描画と保存 ----------
let sheetTimer = null;
function renderSheetNow() {
  clearTimeout(sheetTimer);
  $("#sheet").innerHTML = renderSheet(state);
  document.title = `${state.meta.project.name || "建築見積アプリ"} | 見積`;
}

/** 入力のたびに呼ばれる。見積書の再描画と保存は少し待ってまとめて行う */
function changed({ totals = false } = {}) {
  if (totals) items.updateTotals();
  clearTimeout(sheetTimer);
  sheetTimer = setTimeout(() => {
    renderSheetNow();
    saveLocal(state);
  }, 250);
}

const ctx = { state: () => state, changed, rerenderItems: () => items.render() };
const items = mountItemsEditor($("#items-editor"), $("#totals"), ctx);
const meta = mountMetaForm($("#meta-form"), ctx);
const pricing = mountPricing({ panel: $("#panel-prices"), itemsTools: $("#panel-items") }, ctx);
ctx.decorateRow = pricing.decorateRow;
ctx.onItemEdit = pricing.onItemEdit;

/** 見積データを丸ごと入れ替える */
function setEstimate(data) {
  state = normalizeEstimate(data);
  meta.render();
  items.render();
  renderSheetNow();
  saveLocal(state);
}

async function loadSample() {
  const res = await fetch("data/sample-estimate.json");
  setEstimate(await res.json());
}

// ---------- タブ ----------
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab) {
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  });
  if (tab.id === "tab-preview") renderSheetNow();
  try { localStorage.setItem("estimate-app:tab", tab.id); } catch { /* 保存できなくてもよい */ }
}
tabs.forEach((t) => t.addEventListener("click", () => selectTab(t)));

// ---------- ツールバー ----------
$("#btn-new").addEventListener("click", () => {
  if (confirm("入力中の内容を消して新しい見積を作りますか？")) setEstimate(emptyEstimate());
});
$("#btn-sample").addEventListener("click", () => {
  if (confirm("入力中の内容をサンプルで置き換えますか？")) loadSample();
});
$("#btn-save").addEventListener("click", () => {
  const name = safeFilename(`見積_${state.meta.number || ""}_${state.meta.project.name || ""}`);
  download(`${name}.json`, JSON.stringify(state, null, 2));
});
$("#btn-print").addEventListener("click", () => {
  renderSheetNow();
  window.print();
});
$("#file-open").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    setEstimate(JSON.parse(await file.text()));
  } catch {
    alert("見積ファイル（JSON）として読み込めませんでした。");
  }
  e.target.value = "";
});

// ---------- 明細 CSV ----------
$("#btn-csv-export").addEventListener("click", () => {
  const c = calcEstimate(state);
  const rows = [["工種", "名称", "規格・仕様", "数量", "単位", "単価", "金額", "備考"]];
  c.sections.forEach((sec) =>
    sec.items.forEach((it) => rows.push([sec.name, it.name, it.spec, it.qty, it.unit, it.unitPrice, it.amount, it.note])),
  );
  download(`${safeFilename(`明細_${state.meta.project.name || ""}`)}.csv`, toCSV(rows), "text/csv");
});

$("#csv-import").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  const records = rowsToObjects(parseCSV(await file.text()), ITEM_COLUMNS);
  if (!records.length || !("name" in records[0])) {
    alert("1行目に「名称」「数量」「単位」などの見出しがある CSV を選んでください。");
    return;
  }
  const replace = confirm(`${records.length} 行を読み込みます。\n[OK] 今の明細を置き換える\n[キャンセル] 今の明細の後ろに追加する`);
  state.sections = importItemRows(records, state.sections, { replace });
  items.render();
  changed();
});

// ---------- 起動 ----------
meta.render();
items.render();
renderSheetNow();
let savedTab = null;
try { savedTab = localStorage.getItem("estimate-app:tab"); } catch { /* なし */ }
selectTab(document.getElementById(savedTab) ?? $("#tab-items"));
if (!loadLocal()) loadSample().catch(() => {});
window.addEventListener("beforeprint", renderSheetNow);
