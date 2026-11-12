// 見積情報（宛先・工事概要・発行者・計算条件）の入力フォーム。
// HTML 側の data-bind="meta.client.name" のような属性と見積データを結び付ける。
import { esc } from "./sheet.js";
import { inputNumber } from "./editor.js";

const getPath = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = value;
}

function expenseRow(ex, i) {
  const isAmount = ex.mode === "amount";
  return `
    <div class="expense-row" data-x="${i}">
      <input data-xfield="name" value="${esc(ex.name)}" placeholder="名称" aria-label="諸経費の名称">
      <select data-xfield="mode" aria-label="計算方法">
        <option value="rate" ${isAmount ? "" : "selected"}>直接工事費 × 率</option>
        <option value="amount" ${isAmount ? "selected" : ""}>金額を指定</option>
      </select>
      <input class="num" data-xfield="${isAmount ? "amount" : "rate"}" value="${esc(isAmount ? ex.amount : ex.rate)}" inputmode="decimal" aria-label="${isAmount ? "金額" : "率"}">
      <span>${isAmount ? "円" : "%"}</span>
      <button class="btn btn-small btn-danger" type="button" data-xact="del" title="削除">✕</button>
    </div>`;
}

export function mountMetaForm(form, ctx) {
  const expensesEl = form.querySelector("#expenses");

  function renderExpenses() {
    expensesEl.innerHTML = ctx.state().settings.expenses.map(expenseRow).join("");
  }

  /** データの内容をフォームに書き込む */
  function render() {
    const st = ctx.state();
    form.querySelectorAll("[data-bind]").forEach((el) => {
      el.value = getPath(st, el.dataset.bind) ?? "";
    });
    renderExpenses();
  }

  form.addEventListener("input", (e) => {
    const el = e.target;
    const st = ctx.state();
    if (el.dataset.bind) {
      setPath(st, el.dataset.bind, el.dataset.type === "number" ? inputNumber(el.value) : el.value);
    } else if (el.dataset.xfield) {
      const ex = st.settings.expenses[Number(el.closest(".expense-row").dataset.x)];
      const f = el.dataset.xfield;
      ex[f] = f === "rate" || f === "amount" ? inputNumber(el.value) : el.value;
      if (f === "mode") renderExpenses();
    } else return;
    ctx.changed({ totals: true });
  });

  form.addEventListener("click", (e) => {
    const st = ctx.state();
    if (e.target.closest("#expense-add")) {
      st.settings.expenses.push({ name: "", mode: "rate", rate: 0 });
    } else if (e.target.closest('[data-xact="del"]')) {
      st.settings.expenses.splice(Number(e.target.closest(".expense-row").dataset.x), 1);
    } else return;
    renderExpenses();
    ctx.changed({ totals: true });
  });

  return { render };
}
