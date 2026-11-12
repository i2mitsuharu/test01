// ⑥ 見積書の出力：見積データから印刷用の HTML を作る。
// 書式は国交省「公共建築工事内訳書標準書式」の考え方を簡略化したもの。
//   1 枚目：表紙（宛先・見積金額・工事概要・発行者・工種別の内訳）
//   2 枚目以降：内訳明細書（工種ごとに 名称 / 規格 / 数量 / 単位 / 単価 / 金額 / 備考）
import { calcEstimate, formatYen, formatQty, formatDateJa } from "./calc.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** HTML エスケープ（入力値をそのまま埋め込まないため） */
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
/** 改行を <br> にする */
const multiline = (v) => esc(v).replace(/\r?\n/g, "<br>");

const ROUNDING_LABEL = { floor: "切り捨て", round: "四捨五入", ceil: "切り上げ" };

function row(label, value) {
  return value ? `<tr><th>${esc(label)}</th><td>${multiline(value)}</td></tr>` : "";
}

function coverPage(est, c) {
  const m = est.meta ?? {};
  const client = m.client ?? {};
  const issuer = m.issuer ?? {};
  const project = m.project ?? {};

  const summaryRows = [
    ...c.sections.map(
      (sec, i) =>
        `<tr><td class="no">${i + 1}</td><td>${esc(sec.name)}</td><td class="num">${formatYen(sec.subtotal)}</td><td>${esc(sec.note)}</td></tr>`,
    ),
    `<tr class="sum"><td></td><td>直接工事費 計</td><td class="num">${formatYen(c.direct)}</td><td></td></tr>`,
    ...c.expenses.map(
      (ex) =>
        `<tr><td></td><td>${esc(ex.name)}</td><td class="num">${formatYen(ex.amount)}</td><td>${
          ex.mode === "amount" ? "" : `直接工事費の ${esc(ex.rate)}%`
        }</td></tr>`,
    ),
    c.discount
      ? `<tr><td></td><td>出精値引き</td><td class="num">△${formatYen(c.discount)}</td><td></td></tr>`
      : "",
    `<tr class="sum"><td></td><td>工事価格（税抜）</td><td class="num">${formatYen(c.subtotal)}</td><td></td></tr>`,
    `<tr><td></td><td>消費税（${esc(c.taxRate)}%）</td><td class="num">${formatYen(c.tax)}</td><td></td></tr>`,
    `<tr class="total"><td></td><td>合計（税込）</td><td class="num">${formatYen(c.total)}</td><td></td></tr>`,
  ].join("");

  return `
  <section class="page cover">
    <div class="doc-head">
      <dl class="doc-no">
        ${m.number ? `<dt>見積番号</dt><dd>${esc(m.number)}</dd>` : ""}
        <dt>発行日</dt><dd>${esc(formatDateJa(m.date))}</dd>
      </dl>
    </div>
    <h1 class="doc-title">御 見 積 書</h1>

    <div class="cover-grid">
      <div class="cover-left">
        <p class="client"><span class="client-name">${esc(client.name)}</span><span class="honorific">${esc(client.honorific ?? "御中")}</span></p>
        <p class="greeting">下記の通り御見積申し上げます。</p>

        <div class="amount-box">
          <span class="amount-label">御見積金額</span>
          <span class="amount-value">¥${formatYen(c.total)}-</span>
          <span class="amount-tax">（税込）</span>
        </div>
        <p class="amount-breakdown">工事価格 ¥${formatYen(c.subtotal)} ／ 消費税（${esc(c.taxRate)}%）¥${formatYen(c.tax)}</p>

        <table class="info">
          ${row("工事名称", project.name)}
          ${row("工事場所", project.location)}
          ${row("工期", project.period)}
          ${row("見積有効期限", m.validUntil ? formatDateJa(m.validUntil) : "")}
          ${row("支払条件", m.paymentTerms)}
          ${row("備考", m.notes)}
        </table>
      </div>

      <div class="cover-right">
        <div class="issuer">
          <p class="issuer-company">${esc(issuer.company)}</p>
          ${issuer.representative ? `<p>${esc(issuer.representative)}</p>` : ""}
          ${issuer.address ? `<p>${multiline(issuer.address)}</p>` : ""}
          ${issuer.tel ? `<p>TEL ${esc(issuer.tel)}</p>` : ""}
          ${issuer.email ? `<p>${esc(issuer.email)}</p>` : ""}
          ${issuer.registrationNo ? `<p class="small">登録番号 ${esc(issuer.registrationNo)}</p>` : ""}
          ${issuer.person ? `<p class="small">担当：${esc(issuer.person)}</p>` : ""}
        </div>
        <table class="stamps">
          <tr><th>承認</th><th>審査</th><th>担当</th></tr>
          <tr><td></td><td></td><td></td></tr>
        </table>
      </div>
    </div>

    <h2 class="table-title">内訳</h2>
    <table class="grid summary">
      <colgroup><col class="c-no"><col><col class="c-amount"><col class="c-note"></colgroup>
      <thead><tr><th>No.</th><th>名称</th><th>金額（円）</th><th>備考</th></tr></thead>
      <tbody>${summaryRows}</tbody>
    </table>
  </section>`;
}

function detailPage(est, c) {
  const project = est.meta?.project ?? {};
  const body = c.sections
    .map((sec, i) => {
      const items = sec.items
        .map(
          (it, j) => `
        <tr>
          <td class="no">${i + 1}-${j + 1}</td>
          <td>${esc(it.name)}</td>
          <td>${esc(it.spec)}</td>
          <td class="num">${formatQty(it.qty)}</td>
          <td class="unit">${esc(it.unit)}</td>
          <td class="num">${it.unitPrice === "" || it.unitPrice == null ? "" : formatYen(it.unitPrice)}</td>
          <td class="num">${formatYen(it.amount)}</td>
          <td>${esc(it.note)}</td>
        </tr>`,
        )
        .join("");
      return `
        <tr class="section-head"><td class="no">${i + 1}</td><td colspan="7">${esc(sec.name)}</td></tr>
        ${items}
        <tr class="sum"><td></td><td colspan="5">${esc(sec.name)} 小計</td><td class="num">${formatYen(sec.subtotal)}</td><td></td></tr>`;
    })
    .join("");

  return `
  <section class="page detail">
    <h1 class="doc-title small">内 訳 明 細 書</h1>
    <p class="detail-project">${project.name ? `工事名称：${esc(project.name)}` : ""}</p>
    <table class="grid items">
      <colgroup>
        <col class="c-no"><col class="c-name"><col class="c-spec"><col class="c-qty">
        <col class="c-unit"><col class="c-price"><col class="c-amount"><col class="c-note">
      </colgroup>
      <thead>
        <tr><th>No.</th><th>名称</th><th>規格・仕様</th><th>数量</th><th>単位</th><th>単価（円）</th><th>金額（円）</th><th>備考</th></tr>
      </thead>
      <tbody>
        ${body}
        <tr class="total"><td></td><td colspan="5">直接工事費 計</td><td class="num">${formatYen(c.direct)}</td><td></td></tr>
      </tbody>
    </table>
    <p class="footnote">金額は数量×単価の円未満を${esc(ROUNDING_LABEL[est.settings?.rounding ?? "floor"])}、消費税は円未満を${esc(ROUNDING_LABEL[est.settings?.taxRounding ?? "floor"])}で計算しています。</p>
  </section>`;
}

/** 見積書全体の HTML を返す */
export function renderSheet(estimate) {
  const c = calcEstimate(estimate);
  return coverPage(estimate, c) + detailPage(estimate, c);
}
