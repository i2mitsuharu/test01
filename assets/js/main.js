// 作品一覧を data/works.json から読み込んで表示します。
// 作品を追加・変更するときは、このファイルではなく data/works.json を編集してください。

const WORKS_URL = "data/works.json";

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

function renderWork(work) {
  const links = (work.links || []).map((link) => {
    const external = /^https?:\/\//.test(link.url);
    return el("a", {
      href: link.url,
      text: link.label,
      ...(external ? { target: "_blank", rel: "noopener" } : {}),
    });
  });

  // サムネイル（任意）：クリックすると最初のリンク先へ。リンクは下の「試してみる」と重複するので
  // スクリーンリーダーやキーボード操作では飛ばす（aria-hidden / tabindex=-1）
  const firstLink = (work.links || [])[0];
  const img = work.thumbnail
    ? el("img", { src: work.thumbnail, alt: "", width: "800", height: "500", loading: "lazy", decoding: "async" })
    : null;
  const thumb = img
    ? firstLink
      ? el("a", { class: "work-thumb", href: firstLink.url, "aria-hidden": "true", tabindex: "-1" }, [img])
      : el("div", { class: "work-thumb" }, [img])
    : null;

  return el("li", { class: "work" + (thumb ? " has-thumb" : "") }, [
    thumb,
    el("h3", { text: work.title }),
    work.date ? el("p", { class: "work-meta", text: work.date }) : null,
    el("p", { class: "work-desc", text: work.description }),
    el("ul", { class: "tags" }, (work.tags || []).map((t) => el("li", { text: t }))),
    el("div", { class: "work-links" }, links),
  ]);
}

function renderList(list, works) {
  list.replaceChildren(
    ...(works.length
      ? works.map(renderWork)
      : [el("li", { class: "work-empty", text: "該当する作品はありません。" })])
  );
}

function renderFilters(container, works, onChange) {
  const tags = [...new Set(works.flatMap((w) => w.tags || []))].sort();
  if (tags.length === 0) return;

  const buttons = ["すべて", ...tags].map((tag, i) =>
    el("button", { type: "button", class: "filter", "aria-pressed": String(i === 0), text: tag })
  );
  buttons.forEach((btn, i) => {
    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      onChange(i === 0 ? null : btn.textContent);
    });
  });
  container.replaceChildren(...buttons);
}

async function initWorks() {
  const list = document.getElementById("works-list");
  const filters = document.getElementById("work-filters");
  if (!list) return;

  try {
    const res = await fetch(WORKS_URL);
    if (!res.ok) throw new Error(res.status);
    // 新しい順に並べる（date は "YYYY-MM" 形式を想定）
    const works = (await res.json()).sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    renderList(list, works);
    renderFilters(filters, works, (tag) => {
      renderList(list, tag ? works.filter((w) => (w.tags || []).includes(tag)) : works);
    });
  } catch (err) {
    list.replaceChildren(el("li", { class: "work-empty", text: "作品一覧を読み込めませんでした。" }));
    console.error("works.json の読み込みに失敗しました:", err);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
  initWorks();
});
