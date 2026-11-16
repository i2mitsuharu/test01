// ④ 単価の推定（画面側）：単価表の管理と、明細への単価の当てはめ。
import { findCandidates, pickAuto, confidence, toPriceEntries, PRICE_COLUMNS } from "./matcher.js";
import { parseCSV, toCSV, rowsToObjects } from "./csv.js";
import { formatYen } from "./calc.js";
import { esc } from "./sheet.js";
import { download } from "./store.js";
import { LABOR_CSV, MATERIALS_CSV, parseLaborCSV, prefecturesOf, laborToEntries, materialsToEntries, mergeEntries } from "./public-prices.js";

const STORAGE_KEY = "estimate-app:prices";

function loadPrices() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function savePrices(table) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(table));
  } catch {
    /* 保存できなくても、開いている間は使える */
  }
}

/** 単価表から採った単価であることを明細に記録する（画面表示用。見積書には印刷しない） */
const refOf = (cand) => ({
  code: cand.entry.code,
  name: cand.entry.name,
  spec: cand.entry.spec,
  unit: cand.entry.unit,
  price: cand.entry.price,
  score: Math.round(cand.score * 100) / 100,
});

function applyCandidate(item, cand) {
  item.unitPrice = cand.entry.price;
  if (!String(item.unit ?? "").trim()) item.unit = cand.entry.unit;
  item.priceRef = refOf(cand);
}

/**
 * ctx.state() / ctx.changed() は app.js から。
 * ctx.rerenderItems() で明細表を描き直す。
 */
export function mountPricing({ panel, itemsTools }, ctx) {
  let table = loadPrices() ?? [];
  const listEl = panel.querySelector("#price-list");
  const countEl = panel.querySelector("#price-count");
  const filterEl = panel.querySelector("#price-filter");
  const resultEl = itemsTools.querySelector("#estimate-result");

  // ---------- 単価表タブ ----------
  function renderTable() {
    const isSample = table.length > 0 && table.every((e) => /サンプル/.test(e.source ?? ""));
    const q = filterEl.value.trim().toLowerCase();
    const rows = q
      ? table.filter((e) => [e.code, e.section, e.name, e.spec, ...(e.aliases ?? [])].join(" ").toLowerCase().includes(q))
      : table;
    countEl.textContent = `${table.length} 件${q ? `（表示 ${rows.length} 件）` : ""}${isSample ? "・サンプル（架空の単価）" : ""}`;
    listEl.innerHTML = rows.length
      ? rows
          .map(
            (e) => `<tr>
          <td>${esc(e.code)}</td><td>${esc(e.section)}</td><td>${esc(e.name)}</td><td>${esc(e.spec)}</td>
          <td class="unit">${esc(e.unit)}</td><td class="num">${formatYen(e.price)}</td>
          <td class="small">${esc((e.aliases ?? []).join("、"))}</td><td class="small">${esc(e.source)}${e.updated ? `<br>${esc(e.updated)}` : ""}</td>
        </tr>`,
          )
          .join("")
      : `<tr><td colspan="8" class="empty">${table.length ? "該当する行がありません" : "単価表がありません。CSV を読み込むか、サンプルを読み込んでください。"}</td></tr>`;
  }

  function setTable(entries) {
    table = entries;
    savePrices(table);
    renderTable();
    ctx.rerenderItems();
  }

  async function loadSamplePrices() {
    const res = await fetch("data/sample-unit-prices.csv");
    const entries = toPriceEntries(rowsToObjects(parseCSV(await res.text()), PRICE_COLUMNS));
    setTable(entries);
  }

  filterEl.addEventListener("input", renderTable);

  panel.querySelector("#price-import").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const entries = toPriceEntries(rowsToObjects(parseCSV(await file.text()), PRICE_COLUMNS));
    if (!entries.length) {
      alert("1行目に「名称」「単位」「単価」の見出しがあり、単価が数値の行がある CSV を選んでください。");
      return;
    }
    const replace = !table.length || confirm(`${entries.length} 件を読み込みます。\n[OK] 今の単価表を置き換える\n[キャンセル] 今の単価表に追加する`);
    setTable(replace ? entries : [...table, ...entries]);
  });
  panel.querySelector("#price-sample").addEventListener("click", () => {
    if (!table.length || confirm("今の単価表をサンプル（架空の単価）で置き換えますか？")) loadSamplePrices();
  });
  // ---------- 公表資料の単価（労務単価・材料単価） ----------
  const statusEl = panel.querySelector("#public-status");
  const prefEl = panel.querySelector("#labor-pref");
  let laborRows = null;

  async function fetchText(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.text();
  }
  async function ensureLabor() {
    if (!laborRows) laborRows = parseLaborCSV(await fetchText(LABOR_CSV));
    return laborRows;
  }
  /** 公表資料の行を単価表に足す。今の表がサンプルだけなら置き換える */
  function addPublic(entries, label) {
    const isSample = table.length > 0 && table.every((e) => /サンプル/.test(e.source ?? ""));
    setTable(isSample ? entries : mergeEntries(table, entries));
    statusEl.textContent = `${label}を ${entries.length} 件読み込みました${isSample ? "（サンプル単価表は外しました）" : ""}。`;
  }

  ensureLabor()
    .then((rows) => {
      prefEl.innerHTML = prefecturesOf(rows)
        .map((p) => `<option value="${esc(p.code)}" ${p.code === "13" ? "selected" : ""}>${esc(p.name)}</option>`)
        .join("");
    })
    .catch(() => { statusEl.textContent = "労務単価の表を読み込めませんでした。"; });

  panel.querySelector("#labor-load").addEventListener("click", async () => {
    const withCost = panel.querySelector("#labor-kind").value === "withCost";
    const rows = await ensureLabor();
    const pref = prefEl.selectedOptions[0]?.textContent ?? "";
    addPublic(laborToEntries(rows, prefEl.value, { withCost }), `${pref}の労務単価（${withCost ? "必要経費込み参考値" : "設計労務単価"}）`);
  });
  panel.querySelector("#materials-load").addEventListener("click", async () => {
    try {
      addPublic(materialsToEntries(await fetchText(MATERIALS_CSV)), "材料単価（2026年11月）");
    } catch {
      statusEl.textContent = "材料単価の表を読み込めませんでした。";
    }
  });

  panel.querySelector("#price-export").addEventListener("click", () => {
    const rows = [["コード", "工種", "名称", "規格・仕様", "単位", "単価", "別名", "出典", "更新日"]];
    table.forEach((e) => rows.push([e.code, e.section, e.name, e.spec, e.unit, e.price, (e.aliases ?? []).join("|"), e.source, e.updated]));
    download("単価表.csv", toCSV(rows), "text/csv");
  });
  panel.querySelector("#price-clear").addEventListener("click", () => {
    if (table.length && confirm("単価表をすべて削除しますか？")) setTable([]);
  });

  // ---------- 明細への当てはめ ----------
  /** 単価表から推定する。overwrite=false なら単価が空欄の行だけ */
  function estimateAll({ overwrite }) {
    if (!table.length) {
      alert("先に「単価表」タブで単価表を読み込んでください。");
      return;
    }
    let applied = 0, skipped = 0, none = 0;
    for (const sec of ctx.state().sections) {
      for (const item of sec.items) {
        if (!String(item.name ?? "").trim()) continue;
        if (!overwrite && item.unitPrice !== "" && item.unitPrice != null) continue;
        const cands = findCandidates(item, table, { section: sec.name });
        const { pick } = pickAuto(cands, undefined, item);
        if (pick) { applyCandidate(item, pick); applied++; }
        else if (cands.length) skipped++;
        else none++;
      }
    }
    resultEl.textContent =
      `単価を入れた行：${applied} 行` +
      (skipped ? ` ／ 要確認（候補が近い・一致度が低い）：${skipped} 行` : "") +
      (none ? ` ／ 候補なし：${none} 行` : "") +
      (skipped || none ? "　→ 黄色の行の「候補」から選んでください。" : "");
    ctx.rerenderItems();
    ctx.changed();
  }

  itemsTools.querySelector("#btn-estimate-empty").addEventListener("click", () => estimateAll({ overwrite: false }));
  itemsTools.querySelector("#btn-estimate-all").addEventListener("click", () => {
    if (confirm("入力済みの単価も含めて、すべての行の単価を単価表から推定し直しますか？")) estimateAll({ overwrite: true });
  });

  /** 明細の 1 行に「候補」ボタンと推定元の表示を付ける（editor.js から呼ばれる） */
  function decorateRow(tr, item, s) {
    const slot = tr.querySelector(".price-slot");
    const empty = item.unitPrice === "" || item.unitPrice == null;
    tr.classList.toggle("needs-price", empty && !!String(item.name ?? "").trim());
    const ref = item.priceRef;
    const badge = ref
      ? `<span class="price-ref" title="単価表 ${esc(ref.code)}：${esc(ref.name)} ${esc(ref.spec)}（${esc(ref.unit)}）">推定 ${esc(ref.code || ref.name)}・${Math.round(ref.score * 100)}%</span>`
      : "";
    tr.querySelector(".ref-slot").innerHTML = badge;
    slot.innerHTML = `<button class="btn btn-small" type="button" data-price-cands title="単価表から候補を表示">候補</button>`;
    slot.querySelector("[data-price-cands]").addEventListener("click", () => toggleCandidates(tr, item, s));
  }

  function toggleCandidates(tr, item, s) {
    const open = tr.nextElementSibling?.classList.contains("cand-row");
    tr.parentElement.querySelectorAll(".cand-row").forEach((r) => r.remove());
    if (open) return;
    const sec = ctx.state().sections[s];
    const cands = table.length ? findCandidates(item, table, { section: sec.name, limit: 5 }) : [];
    const row = document.createElement("tr");
    row.className = "cand-row";
    row.innerHTML = `<td></td><td colspan="8">${
      !table.length
        ? "単価表がありません。「単価表」タブで読み込んでください。"
        : !cands.length
          ? "似ている項目が単価表にありません。単価を直接入力してください。"
          : `<div class="cands">${cands
              .map(
                (c, k) => `<button type="button" class="cand" data-k="${k}">
                  <span class="cand-score cand-${confidence(c.score)}">${Math.round(c.score * 100)}%</span>
                  <span class="cand-name">${esc(c.entry.name)} <small>${esc(c.entry.spec)}</small></span>
                  <span class="cand-price">${formatYen(c.entry.price)} 円/${esc(c.entry.unit)}${c.unitMatch === false ? ' <em class="warn">単位が違います</em>' : ""}</span>
                </button>`,
              )
              .join("")}</div>`
    }</td>`;
    row.addEventListener("click", (e) => {
      const btn = e.target.closest(".cand");
      if (!btn) return;
      applyCandidate(item, cands[Number(btn.dataset.k)]);
      ctx.rerenderItems();
      ctx.changed();
    });
    tr.after(row);
  }

  /** 単価を手で書き換えたら、推定元の表示を消す */
  function onItemEdit(tr, item, field) {
    if (field === "unitPrice" && item.priceRef) {
      delete item.priceRef;
      decorateRow(tr, item, Number(tr.dataset.s));
    } else if (field === "unitPrice" || field === "name") {
      tr.classList.toggle("needs-price", (item.unitPrice === "" || item.unitPrice == null) && !!String(item.name ?? "").trim());
    }
  }

  renderTable();
  if (!table.length && loadPrices() == null) loadSamplePrices().catch(() => {});

  return { decorateRow, onItemEdit };
}
