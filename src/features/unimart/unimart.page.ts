import { addDoc, collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { $, banner, esc, reload, toast } from "../../core/ui";
import { addToCart, changeQty, clearCart, getCart } from "./cart.service";
import { S } from "../../core/state";
import { rt } from "../reports/report.page";
import { reviewsBlock } from "../reviews/review.page";

export type Product = { id: string; name: string; description: string; price: number; category: string; imageURL: string; sellerId: string; sellerName: string; condition: string; available: boolean };
export const CATS = ["Groceries", "Food & Snacks", "Beverages", "Personal Care", "Stationery", "Daily Essentials", "Second-Hand Products"];
export const catLabel = (c: string) => { const i = CATS.indexOf(c); return i < 0 ? esc(c) : t("c" + i); };
export const money = (n: number) => "৳" + n;
let cache: { at: number; list: Product[] } | null = null;
export const clearCache = () => { cache = null; };

const tx = (en: string, bn: string) => (getLang() === "en" ? en : bn);
const ic = (d: string, c = "h-5 w-5") => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  search: ic(`<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>`),
  cart: ic(`<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.7 11.5a2 2 0 0 0 2 1.5h7.7a2 2 0 0 0 2-1.5L21 7H6"/>`, "h-4 w-4"),
  trash: ic(`<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>`, "h-4 w-4"),
  img: ic(`<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>`, "h-8 w-8"),
  bag: ic(`<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>`, "h-10 w-10"),
};

export async function allProducts(): Promise<Product[]> {
  if (cache && Date.now() - cache.at < 30000) return cache.list;
  const s = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(200)));
  const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, "id">) }));
  cache = { at: Date.now(), list }; return list;
}
export const img = (p: { imageURL?: string; name: string }, c = "aspect-[4/3] w-full rounded-xl object-cover") =>
  p.imageURL ? `<img src="${esc(p.imageURL)}" alt="${esc(p.name)}" class="${c}" loading="lazy">` : `<div class="${c} grid place-items-center bg-slate-100 text-slate-300">${I.img}</div>`;

const F = { q: "", cat: "", min: "", max: "", sort: "new" };

const card = (p: Product) => {
  const used = p.category === CATS[6];
  return `<article class="group card card-hover flex flex-col overflow-hidden p-0">
  <a href="#/product?id=${p.id}" class="relative block overflow-hidden bg-slate-100" aria-label="${esc(p.name)}">${img(p, `aspect-[4/3] w-full object-cover transition duration-300 group-hover:scale-105 ${p.available ? "" : "opacity-50 grayscale"}`)}
    ${p.available ? "" : `<span class="absolute left-2 top-2 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">${t("out_stock")}</span>`}${used ? `<span class="absolute right-2 top-2 rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-bold text-white">${t("cn_" + (p.condition || "good"))}</span>` : ""}</a>
  <div class="flex flex-1 flex-col p-3.5">
    <div class="text-xs font-semibold text-mart">${catLabel(p.category)}</div>
    <a href="#/product?id=${p.id}" class="mt-0.5 line-clamp-2 font-semibold transition hover:text-brand">${esc(p.name)}</a>
    <div class="mt-1 truncate text-xs text-slate-500">${t("sold_by")} ${esc(p.sellerName || "")}</div>
    <div class="mt-auto flex items-center justify-between gap-2 pt-3"><span class="text-lg font-extrabold">${money(p.price)}</span>
      <button data-add="${p.id}" class="btn btn-primary btn-sm gap-1.5" ${p.available ? "" : "disabled"} aria-label="${t("add_cart")}">${I.cart}<span class="hidden sm:inline">${t("add_cart")}</span></button></div></div></article>`;
};

function bindAdd(list: Product[]) {
  document.querySelectorAll<HTMLElement>("[data-add]").forEach((b) => b.addEventListener("click", () => {
    const p = list.find((x) => x.id === b.dataset.add); if (p) { addToCart(p); toast(t("added")); }
  }));
}

/* ---------- পণ্যের তালিকা ---------- */
export async function unimartPage() {
  const all = await allProducts().catch(() => [] as Product[]);
  const q = F.q.toLowerCase(), min = F.min ? +F.min : 0, max = F.max ? +F.max : Infinity;
  const list = all.filter((p) => (!F.cat || p.category === F.cat) && p.price >= min && p.price <= max && (!q || (p.name + " " + (p.description || "")).toLowerCase().includes(q)));
  if (F.sort === "low") list.sort((a, b) => a.price - b.price); else if (F.sort === "high") list.sort((a, b) => b.price - a.price);
  const opt = (v: string, l: string, cur: string) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  const chip = (v: string, l: string) => `<button type="button" data-chip="${esc(v)}" aria-pressed="${F.cat === v}" class="shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition ${F.cat === v ? "border-navy bg-navy text-white dark:border-brand dark:bg-brand" : "border-line bg-surface text-slate-600 hover:border-brand hover:text-brand"}">${l}</button>`;
  const filtered = !!(F.q || F.cat || F.min || F.max);
  const empty = `<div class="col-span-full rounded-2xl border border-dashed border-line bg-surface px-6 py-14 text-center"><span class="mx-auto grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-slate-300">${I.bag}</span><p class="mt-4 font-semibold">${t("no_products")}</p>${filtered ? `<button type="button" id="clr" class="btn btn-ghost mt-4">${tx("Clear filters", "ফিল্টার মুছুন")}</button>` : ""}</div>`;
  return { html: `${banner("UniMart", t("um_sub"))}<section class="mx-auto max-w-6xl px-4 py-8">
    <form id="flt" class="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
      <div class="relative lg:col-span-2"><span class="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-slate-400">${I.search}</span><input id="q" class="input pl-11" type="search" placeholder="${t("search")}" aria-label="${t("search")}" value="${esc(F.q)}"></div>
      <select id="cat" class="input" aria-label="${t("p_cat")}">${opt("", t("all_cat"), F.cat)}${CATS.map((c, i) => opt(c, t("c" + i), F.cat)).join("")}</select>
      <input id="min" class="input" type="number" min="0" placeholder="${t("min_p")}" aria-label="${t("min_p")}" value="${esc(F.min)}"><input id="max" class="input" type="number" min="0" placeholder="${t("max_p")}" aria-label="${t("max_p")}" value="${esc(F.max)}">
      <select id="sort" class="input" aria-label="Sort">${opt("new", t("s_new"), F.sort)}${opt("low", t("s_low"), F.sort)}${opt("high", t("s_high"), F.sort)}</select>
      <button class="btn btn-primary sm:col-span-2 lg:col-span-6">${t("apply")}</button></form>
    <div class="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="${t("p_cat")}">${chip("", t("all_cat"))}${CATS.map((c, i) => chip(c, t("c" + i))).join("")}</div>
    <p class="mt-4 text-sm text-slate-500" aria-live="polite">${list.length} ${tx("products", "টি পণ্য")}</p>
    <div class="mt-3 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">${list.map(card).join("") || empty}</div></section>`,
  bind() {
    const apply = () => { F.q = $<HTMLInputElement>("#q").value.trim(); F.cat = $<HTMLSelectElement>("#cat").value; F.min = $<HTMLInputElement>("#min").value; F.max = $<HTMLInputElement>("#max").value; F.sort = $<HTMLSelectElement>("#sort").value; reload(); };
    $<HTMLFormElement>("#flt").addEventListener("submit", (e) => { e.preventDefault(); apply(); });
    ["cat", "sort"].forEach((id) => $("#" + id).addEventListener("change", apply));
    document.querySelectorAll<HTMLElement>("[data-chip]").forEach((b) => b.addEventListener("click", () => { $<HTMLSelectElement>("#cat").value = b.dataset.chip!; apply(); }));
    $("#clr")?.addEventListener("click", () => { Object.assign(F, { q: "", cat: "", min: "", max: "", sort: "new" }); reload(); });
    bindAdd(all);
  } };
}

/* ---------- পণ্যের বিস্তারিত ---------- */
export async function productPage(id: string) {
  let p: Product | undefined = (await allProducts().catch(() => [] as Product[])).find((x) => x.id === id);
  if (!p) { const s = await getDoc(doc(db, "products", id)).catch(() => null); if (s?.exists()) p = { id, ...(s.data() as Omit<Product, "id">) }; }
  if (!p) return { html: `<section class="mx-auto max-w-xl px-4 py-24 text-center"><span class="mx-auto grid h-20 w-20 place-items-center rounded-full bg-slate-100 text-slate-300">${I.bag}</span><p class="mt-5 text-lg font-semibold">${t("no_products")}</p><a class="btn btn-primary mt-6" href="#/unimart">UniMart</a></section>` };
  const pr = p;
  const rv = await reviewsBlock(pr.id, pr.sellerId);
  const used = pr.category === CATS[6], sellerInit = (pr.sellerName || "?").trim().charAt(0).toUpperCase();
  return { html: `${banner("UniMart", t("um_sub"))}<section class="mx-auto max-w-5xl px-4 py-8">
    <nav class="mb-5 text-sm text-slate-500" aria-label="Breadcrumb"><a href="#/unimart" class="transition hover:text-brand">UniMart</a> <span class="mx-1">›</span> <span>${catLabel(pr.category)}</span></nav>
    <div class="grid gap-8 md:grid-cols-2">
      <div class="overflow-hidden rounded-3xl bg-slate-100 shadow-md">${img(pr, `aspect-square w-full object-cover ${pr.available ? "" : "opacity-60 grayscale"}`)}</div>
      <div class="card flex flex-col gap-4 p-6 sm:p-8">
        <div class="flex flex-wrap items-center gap-2"><span class="badge badge-blue">${catLabel(pr.category)}</span><span class="badge ${pr.available ? "badge-green" : "badge-red"}">${t(pr.available ? "in_stock" : "out_stock")}</span>${used ? `<span class="badge badge-amber">${t("cond")}: ${t("cn_" + (pr.condition || "good"))}</span>` : ""}</div>
        <h2 class="text-3xl font-extrabold tracking-tight">${esc(pr.name)}</h2>
        <div class="text-4xl font-extrabold text-brand">${money(pr.price)}</div>
        <div class="flex items-center gap-3 rounded-2xl bg-slate-50 p-3"><span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-navy font-bold text-white dark:bg-brand">${esc(sellerInit)}</span><div class="min-w-0"><div class="text-xs text-slate-500">${t("sold_by")}</div><div class="truncate font-semibold">${esc(pr.sellerName || "")}</div></div></div>
        <div><h3 class="font-bold">${t("desc")}</h3><p class="mt-1 whitespace-pre-line leading-relaxed text-slate-600">${esc(pr.description || "") || "—"}</p></div>
        <div class="mt-2 grid gap-3 sm:grid-cols-2"><button id="ad" class="btn btn-ghost btn-lg gap-2" ${pr.available ? "" : "disabled"}>${I.cart}${t("add_cart")}</button><button id="bn" class="btn btn-primary btn-lg" ${pr.available ? "" : "disabled"}>${tx("Buy now", "এখনই কিনুন")}</button></div>
        ${S.user && S.user.uid !== pr.sellerId ? `<a href="#/report?id=${pr.id}" class="text-sm text-red-600 underline">${rt("report_btn")}</a>` : ""}
      </div></div></section><section class="mx-auto max-w-5xl px-4 pb-10">${rv.html}</section>`,
  bind() {
    $("#ad").addEventListener("click", () => { addToCart(pr); toast(t("added")); });
    $("#bn").addEventListener("click", () => { addToCart(pr); location.hash = "#/cart"; });
    rv.bind();
  } };
}

/* ---------- কার্ট ও চেকআউট ---------- */
export function cartPage() {
  const c = getCart(), total = c.reduce((s, i) => s + i.price * i.qty, 0), qty = c.reduce((s, i) => s + i.qty, 0);
  const sellers = new Set(c.map((i) => i.sellerId)).size;
  const rows = c.map((i) => `<div class="card flex items-center gap-3 p-3 sm:gap-4 sm:p-4"><a href="#/product?id=${i.id}" class="shrink-0">${img(i, "h-20 w-20 rounded-xl object-cover")}</a>
    <div class="min-w-0 flex-1"><a href="#/product?id=${i.id}" class="line-clamp-2 font-semibold transition hover:text-brand">${esc(i.name)}</a><div class="text-sm text-slate-500">${money(i.price)}</div>
      <div class="mt-2 inline-flex items-center rounded-xl border border-line"><button class="grid h-8 w-8 place-items-center rounded-l-xl text-lg transition hover:bg-slate-100 hover:text-brand" data-q="${i.id}:-1" aria-label="−">−</button><span class="w-8 text-center text-sm font-semibold">${i.qty}</span><button class="grid h-8 w-8 place-items-center rounded-r-xl text-lg transition hover:bg-slate-100 hover:text-brand" data-q="${i.id}:1" aria-label="+">+</button></div></div>
    <div class="flex flex-col items-end justify-between gap-3 self-stretch"><b>${money(i.price * i.qty)}</b><button class="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-red-500/10 hover:text-red-600" data-q="${i.id}:${-i.qty}" aria-label="${t("remove")}" title="${t("remove")}">${I.trash}</button></div></div>`).join("");
  const form = S.user ? `<form id="co" class="mt-5 grid gap-3 border-t border-line pt-5"><label class="grid gap-1 text-sm font-semibold">${t("addr")}<input id="ad" class="input" required maxlength="120" autocomplete="street-address"></label>
    <label class="grid gap-1 text-sm font-semibold">${t("phone")}<input id="ph" type="tel" class="input" required autocomplete="tel" value="${esc(S.profile?.phone || "")}"></label><p id="msg" role="alert" class="text-sm text-red-600"></p><button id="cb" class="btn btn-primary btn-lg w-full">${t("checkout")}</button></form>`
    : `<div class="mt-5 border-t border-line pt-5"><p class="text-sm text-slate-600">${t("login_to_order")}</p><a href="#/login" class="btn btn-primary btn-lg mt-3 w-full">${t("login")}</a></div>`;
  const empty = `<div class="rounded-2xl border border-dashed border-line bg-surface px-6 py-16 text-center"><span class="mx-auto grid h-20 w-20 place-items-center rounded-full bg-slate-100 text-slate-300">${I.bag}</span><p class="mt-5 font-semibold">${t("cart_empty")}</p><a href="#/unimart" class="btn btn-primary mt-5">${t("continue_shop")}</a></div>`;
  return { html: `${banner(t("cart"), "")}<section class="mx-auto max-w-5xl px-4 py-8">${c.length ? `<div class="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
    <div class="grid gap-3">${rows}</div>
    <aside class="card lg:sticky lg:top-28"><h2 class="text-lg font-bold">${tx("Order summary", "অর্ডারের সারসংক্ষেপ")}</h2>
      <div class="mt-4 flex justify-between text-sm text-slate-600"><span>${tx("Items", "পণ্য")}</span><span>${qty}</span></div>
      <div class="mt-2 flex justify-between text-xl font-extrabold"><span>${t("total")}</span><span>${money(total)}</span></div>
      ${sellers > 1 ? `<p class="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">${tx("Items from different sellers are placed as separate orders.", "ভিন্ন বিক্রেতার পণ্য আলাদা অর্ডার হিসেবে যাবে।")}</p>` : ""}
      ${form}</aside></div>` : empty}</section>`,
  bind() {
    document.querySelectorAll<HTMLElement>("[data-q]").forEach((b) => b.addEventListener("click", () => { const [id, d] = b.dataset.q!.split(":"); changeQty(id, +d); }));
    $<HTMLFormElement>("#co")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $<HTMLButtonElement>("#cb"); btn.disabled = true;
      try {
        const by: Record<string, typeof c> = {}; c.forEach((i) => (by[i.sellerId] ??= []).push(i));
        for (const [sid, items] of Object.entries(by)) {
          await addDoc(collection(db, "orders"), { customerId: S.user!.uid, customerName: S.profile?.fullName || S.user!.displayName || "", sellerId: sid,
            items: items.map((i) => ({ productId: i.id, name: i.name, price: i.price, qty: i.qty })), totalAmount: items.reduce((s, i) => s + i.price * i.qty, 0),
            deliveryAddress: $<HTMLInputElement>("#ad").value.trim(), phone: $<HTMLInputElement>("#ph").value.trim(), status: "placed", createdAt: serverTimestamp() });
        }
        location.hash = "#/orders"; clearCart();
      } catch (er) { $("#msg").textContent = (er as { code?: string }).code || "error"; btn.disabled = false; }
    });
  } };
}
