// ⑤ 単価×数量の一覧表：明細の入力・並べ替え・合計の表示。
// 入力のたびに表全体を作り直すとカーソルが外れるので、
// 文字入力では計算結果のセルだけを書き換え、行の追加・削除などのときだけ表を作り直す。
import { calcEstimate, formatYen, toNumber } from "./calc.js";
import { esc } from "./sheet.js";

/** 入力欄の文字を保存用の値にする（空欄は ""、それ以外は数値） */
export const inputNumber = (v) => (String(v).trim() === "" ? "" : toNumber(v));

/** CSV の行（工種・名称・数量…）を工種ごとにまとめて明細に入れる */
export function importItemRows(records, sections, { replace }) {
  const out = replace ? [] : sections;
  for (const r of records) {
    if (!r.name && !r.qty) continue;
    const secName = r.section || "（工種未設定）";
    let sec = out.find((s) => s.name === secName);
    if (!sec) out.push((sec = { name: secName, note: "", items: [] }));
    sec.items.push({
      name: r.name ?? "",
      spec: r.spec ?? "",
      qty: inputNumber(r.qty ?? ""),
      unit: r.unit ?? "",
      unitPrice: inputNumber(r.unitPrice ?? ""),
      note: r.note ?? "",
    });
  }
  return out;
}

const newItem = () => ({ name: "", spec: "", qty: "", unit: "", unitPrice: "", note: "" });

function itemRow(it, s, i) {
  const cell = (field, cls = "", attrs = "") =>
    `<td class="${cls}"><input data-field="${field}" value="${esc(it[field])}" aria-label="${field}" ${attrs}></td>`;
  return `
    <tr data-s="${s}" data-i="${i}">
      <td class="no">${s + 1}-${i + 1}</td>
      ${cell("name", "c-name")}
      ${cell("spec", "c-spec")}
      ${cell("qty", "c-qty num", 'inputmode="decimal"')}
      ${cell("unit", "c-unit", 'list="unit-list"')}
      <td class="c-price num"><input data-field="unitPrice" value="${esc(it.unitPrice)}" aria-label="unitPrice" inputmode="numeric"><span class="ref-slot"></span></td>
      <td class="c-amount num" data-out="amount-${s}-${i}"></td>
      ${cell("note", "c-note")}
      <td class="c-ops">
        <span class="price-slot" data-slot="${s}-${i}"></span>
        <button class="btn btn-small" type="button" data-act="item-up" title="上へ">↑</button>
        <button class="btn btn-small" type="button" data-act="item-down" title="下へ">↓</button>
        <button class="btn btn-small btn-danger" type="button" data-act="item-del" title="行を削除">✕</button>
      </td>
    </tr>`;
}

function sectionCard(sec, s) {
  return `
  <div class="section-card" data-s="${s}">
    <div class="section-bar">
      <span class="section-no">${s + 1}</span>
      <input class="section-name" data-sfield="name" value="${esc(sec.name)}" placeholder="工種名（例：内装工事）" aria-label="工種名">
      <input class="section-note" data-sfield="note" value="${esc(sec.note)}" placeholder="備考" aria-label="工種の備考">
      <span class="section-sub">小計 <strong data-out="sub-${s}"></strong> 円</span>
      <span class="section-ops">
        <button class="btn btn-small" type="button" data-act="sec-up" title="工種を上へ">↑</button>
        <button class="btn btn-small" type="button" data-act="sec-down" title="工種を下へ">↓</button>
        <button class="btn btn-small btn-danger" type="button" data-act="sec-del">工種を削除</button>
      </span>
    </div>
    <div class="table-scroll">
      <table class="edit-table">
        <thead><tr>
          <th>No.</th><th>名称</th><th>規格・仕様</th><th>数量</th><th>単位</th><th>単価（円）</th><th>金額（円）</th><th>備考</th><th></th>
        </tr></thead>
        <tbody>${sec.items.map((it, i) => itemRow(it, s, i)).join("")}</tbody>
      </table>
    </div>
    <button class="btn btn-small" type="button" data-act="item-add">＋ 行を追加</button>
  </div>`;
}

const move = (arr, from, to) => {
  if (to < 0 || to >= arr.length) return;
  const [x] = arr.splice(from, 1);
  arr.splice(to, 0, x);
};

/**
 * 明細エディタを root に取り付ける。
 * ctx.state()   … 現在の見積データ
 * ctx.changed() … データが変わったことを知らせる（見積書の再描画・保存）
 * ctx.decorateRow?(tr, item, s, i) … 行ごとの追加表示（④ 単価推定で使う）
 * ctx.onItemEdit?(tr, item, field)  … 明細の文字入力のたびに呼ばれる（④ 単価推定で使う）
 */
export function mountItemsEditor(root, totalsEl, ctx) {
  function render() {
    const st = ctx.state();
    root.innerHTML =
      st.sections.map(sectionCard).join("") +
      `<button class="btn" type="button" data-act="sec-add">＋ 工種を追加</button>`;
    root.querySelectorAll("tr[data-i]").forEach((tr) => {
      const s = Number(tr.dataset.s), i = Number(tr.dataset.i);
      ctx.decorateRow?.(tr, st.sections[s].items[i], s, i);
    });
    updateTotals();
  }

  /** 計算結果（金額・小計・合計）だけを書き換える */
  function updateTotals() {
    const c = calcEstimate(ctx.state());
    c.sections.forEach((sec, s) => {
      const sub = root.querySelector(`[data-out="sub-${s}"]`);
      if (sub) sub.textContent = formatYen(sec.subtotal);
      sec.items.forEach((it, i) => {
        const out = root.querySelector(`[data-out="amount-${s}-${i}"]`);
        if (out) out.textContent = formatYen(it.amount);
      });
    });
    const expenses = c.expenses.map((e) => `<span>${esc(e.name)} <b>${formatYen(e.amount)}</b></span>`).join("");
    totalsEl.innerHTML = `
      <span>直接工事費 <b>${formatYen(c.direct)}</b></span>
      ${expenses}
      ${c.discount ? `<span>値引き <b>△${formatYen(c.discount)}</b></span>` : ""}
      <span>税抜 <b>${formatYen(c.subtotal)}</b></span>
      <span>消費税 <b>${formatYen(c.tax)}</b></span>
      <span class="grand">合計（税込） <b>${formatYen(c.total)}</b> 円</span>`;
  }

  root.addEventListener("input", (e) => {
    const el = e.target;
    const st = ctx.state();
    const card = el.closest(".section-card");
    if (!card) return;
    const s = Number(card.dataset.s);
    if (el.dataset.sfield) {
      st.sections[s][el.dataset.sfield] = el.value;
    } else if (el.dataset.field) {
      const i = Number(el.closest("tr").dataset.i);
      const f = el.dataset.field;
      st.sections[s].items[i][f] = f === "qty" || f === "unitPrice" ? inputNumber(el.value) : el.value;
      ctx.onItemEdit?.(el.closest("tr"), st.sections[s].items[i], f);
    } else return;
    updateTotals();
    ctx.changed();
  });

  root.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const st = ctx.state();
    const card = btn.closest(".section-card");
    const s = card ? Number(card.dataset.s) : -1;
    const tr = btn.closest("tr[data-i]");
    const i = tr ? Number(tr.dataset.i) : -1;
    const items = s >= 0 ? st.sections[s].items : null;
    let focus = null;

    switch (btn.dataset.act) {
      case "item-add":
        items.push(newItem());
        focus = `.section-card[data-s="${s}"] tr[data-i="${items.length - 1}"] input[data-field="name"]`;
        break;
      case "item-del":
        items.splice(i, 1);
        break;
      case "item-up": move(items, i, i - 1); break;
      case "item-down": move(items, i, i + 1); break;
      case "sec-add":
        st.sections.push({ name: "", note: "", items: [newItem()] });
        focus = `.section-card[data-s="${st.sections.length - 1}"] .section-name`;
        break;
      case "sec-del":
        if (st.sections[s].items.length && !confirm(`「${st.sections[s].name || "（無題）"}」と、その明細 ${st.sections[s].items.length} 行を削除しますか？`)) return;
        st.sections.splice(s, 1);
        break;
      case "sec-up": move(st.sections, s, s - 1); break;
      case "sec-down": move(st.sections, s, s + 1); break;
      default: return;
    }
    render();
    if (focus) root.querySelector(focus)?.focus();
    ctx.changed();
  });

  // 数量・単価の欄で Enter を押すと次の行へ（最終行なら行を追加）
  root.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.dataset.field || e.isComposing) return;
    e.preventDefault();
    const tr = e.target.closest("tr");
    const next = tr.nextElementSibling;
    const field = e.target.dataset.field;
    if (next) next.querySelector(`input[data-field="${field}"]`)?.focus();
    else tr.closest(".section-card").querySelector('[data-act="item-add"]').click();
  });

  return { render, updateTotals };
}
