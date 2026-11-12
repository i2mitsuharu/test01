// 見積データの作成・保存・読み込み

const STORAGE_KEY = "estimate-app:current";

/** 何も入っていない見積データ */
export function emptyEstimate() {
  const today = new Date();
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const valid = new Date(today);
  valid.setMonth(valid.getMonth() + 1);
  return {
    meta: {
      number: "",
      date: iso(today),
      validUntil: iso(valid),
      client: { name: "", honorific: "御中" },
      project: { name: "", location: "", period: "" },
      paymentTerms: "",
      notes: "",
      issuer: { company: "", representative: "", address: "", tel: "", email: "", registrationNo: "", person: "" },
    },
    settings: {
      taxRate: 10,
      rounding: "floor",
      taxRounding: "floor",
      discount: 0,
      expenses: [
        { name: "共通仮設費", mode: "rate", rate: 0 },
        { name: "現場管理費", mode: "rate", rate: 0 },
        { name: "一般管理費等", mode: "rate", rate: 0 },
      ],
    },
    sections: [{ name: "仮設工事", items: [] }],
  };
}

/** 足りない項目を空の値で補う（古いファイルや手書きの JSON を開いたとき用） */
export function normalizeEstimate(data) {
  const base = emptyEstimate();
  const d = data && typeof data === "object" ? data : {};
  const meta = { ...base.meta, ...d.meta };
  meta.client = { ...base.meta.client, ...d.meta?.client };
  meta.project = { ...base.meta.project, ...d.meta?.project };
  meta.issuer = { ...base.meta.issuer, ...d.meta?.issuer };
  const settings = { ...base.settings, ...d.settings };
  if (!Array.isArray(settings.expenses)) settings.expenses = base.settings.expenses;
  const sections = Array.isArray(d.sections)
    ? d.sections.map((s) => ({ name: s.name ?? "", note: s.note ?? "", items: Array.isArray(s.items) ? s.items : [] }))
    : base.sections;
  return { meta, settings, sections };
}

/** ブラウザに一時保存（使えない環境では何もしない） */
export function saveLocal(estimate) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(estimate));
  } catch {
    /* プライベートモードなどで保存できなくても動作は続ける */
  }
}

export function loadLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeEstimate(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** ファイルとしてダウンロードさせる */
export function download(filename, content, type = "application/json") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** ファイル名に使えない文字を除く */
export const safeFilename = (s) => String(s || "見積書").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 60);
