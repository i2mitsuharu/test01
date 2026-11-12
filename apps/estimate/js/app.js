// 画面の操作。見積データ（state）を 1 か所に持ち、変更のたびに見積書を描き直す。
import { renderSheet } from "./sheet.js";
import { emptyEstimate, normalizeEstimate, saveLocal, loadLocal, download, safeFilename } from "./store.js";

const $ = (sel) => document.querySelector(sel);

let state = loadLocal() ?? emptyEstimate();

/** 見積書を描き直して一時保存する */
function refresh() {
  $("#sheet").innerHTML = renderSheet(state);
  document.title = `${state.meta.project.name || "建築見積アプリ"} | 見積`;
  saveLocal(state);
}

/** 見積データを丸ごと入れ替える */
function setEstimate(data) {
  state = normalizeEstimate(data);
  refresh();
}

async function loadSample() {
  const res = await fetch("data/sample-estimate.json");
  setEstimate(await res.json());
}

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
$("#btn-print").addEventListener("click", () => window.print());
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

// 初回は保存データがなければサンプルを表示する
if (loadLocal()) refresh();
else loadSample().catch(refresh);
