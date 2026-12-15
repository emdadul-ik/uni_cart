import { collection, doc, getDoc, getDocs, limit, orderBy, query } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../../core/firebase";
import { t } from "../../core/i18n";
import { $, esc, toast } from "../../core/ui";
import { addToCart, changeQty, clearCart, getCart, updateCartDetails } from "./cart.service";
import { S } from "../../core/state";
import { rt } from "../reports/report.page";
import { reviewsBlock } from "../reviews/review.page";

export type Product = { id: string; name: string; description: string; price: number; category: string; imageURL: string; sellerId: string; sellerName: string; condition: string; available: boolean; stockQty?: number };
export const CATS = ["Groceries", "Food & Snacks", "Beverages", "Personal Care", "Stationery", "Daily Essentials", "Second-Hand Products"];
export const catLabel = (c: string) => { const i = CATS.indexOf(c); return i < 0 ? esc(c) : t("c" + i); };
export const money = (n: number) => "৳" + (typeof n === "number" && Number.isFinite(n) ? n : 0);
let cache: { at: number; list: Product[] } | null = null;
export const clearCache = () => { cache = null; };

const normalizeProduct = (id: string, raw: Record<string, unknown>): Product | null => {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(id) ||
      typeof raw.name !== "string" || !raw.name.trim() || raw.name.length > 120 ||
      typeof raw.price !== "number" || !Number.isFinite(raw.price) || raw.price <= 0 ||
      typeof raw.category !== "string" || !CATS.includes(raw.category) ||
      typeof raw.sellerId !== "string" || !raw.sellerId.trim()) return null;
  const imageURL = typeof raw.imageURL === "string" && /^https:\/\//i.test(raw.imageURL) ? raw.imageURL : "";
  return {
    id, name: raw.name.trim(), price: raw.price,
    description: typeof raw.description === "string" ? raw.description.slice(0, 2000) : "",
    category: raw.category, imageURL, sellerId: raw.sellerId,
    sellerName: typeof raw.sellerName === "string" ? raw.sellerName.slice(0, 100) : "",
    condition: typeof raw.condition === "string" ? raw.condition : "good",
    available: raw.available === true,
    ...(Number.isInteger(raw.stockQty) && Number(raw.stockQty) >= 0 && Number(raw.stockQty) <= 100000
      ? { stockQty: Number(raw.stockQty) } : {})
  };
};

export async function allProducts(): Promise<Product[]> {
  if (cache && Date.now() - cache.at < 30000) return cache.list;
  const snapshot = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(200)));
  const list = snapshot.docs
    .map((document) => normalizeProduct(document.id, document.data()))
    .filter((product): product is Product => product !== null);
  cache = { at: Date.now(), list };
  return list;
}
export const img = (p: { imageURL?: string; name: string }, c = "aspect-[4/3] w-full rounded-xl object-cover") =>
  p.imageURL ? `<img src="${esc(p.imageURL)}" alt="${esc(p.name)}" class="${c}" loading="lazy" decoding="async">` : `<div role="img" aria-label="${esc(p.name)}" class="${c} grid place-items-center overflow-hidden bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-100 text-blue-300"><svg viewBox="0 0 64 64" class="h-16 w-16 opacity-70" fill="none" aria-hidden="true"><rect x="10" y="13" width="44" height="38" rx="7" stroke="currentColor" stroke-width="2.5"/><circle cx="24" cy="26" r="4" fill="currentColor"/><path d="m14 45 13-12 8 7 7-6 9 11" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="mt-1 text-[10px] font-bold tracking-wide text-blue-400">${t("image_coming_soon")}</span></div>`;

const F = { q: "", cat: "", min: "", max: "", sort: "new" };
const banner = (sub: string) => `<section class="bg-mart text-white"><div class="mx-auto max-w-6xl px-4 py-10"><h1 class="text-3xl font-extrabold">UniMart</h1><p class="mt-2 max-w-2xl text-blue-100">${sub}</p></div></section>`;

const hasVerifiedStock = (p: Product) => Number.isInteger(p.stockQty) && (p.stockQty as number) >= 0 && (p.stockQty as number) <= 100000 && p.available === ((p.stockQty as number) > 0);
const canPurchase = (p: Product) => hasVerifiedStock(p) && (p.stockQty as number) > 0 && p.available === true;
const productAvailabilityLabel = (p: Product) => !hasVerifiedStock(p) ? t("stock_unverified") : t(canPurchase(p) ? "in_stock" : "out_stock");

const card = (p: Product) => `<article class="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-[1.35rem] border border-slate-200/80 bg-white p-2.5 shadow-[0_5px_24px_rgba(15,23,42,.035)] transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-[0_20px_44px_rgba(15,23,42,.11)] sm:p-3.5">
  <a href="#/product?id=${encodeURIComponent(p.id)}" class="relative block overflow-hidden rounded-xl bg-slate-50">${img(p, "aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-[1.04]")}
    <span class="absolute left-2 top-2 max-w-[75%] truncate rounded-full border border-white/70 bg-white/95 px-2.5 py-1 text-[10px] font-extrabold text-slate-700 shadow-sm backdrop-blur">${catLabel(p.category)}</span><span class="absolute bottom-2 right-2 rounded-full px-2.5 py-1 text-[10px] font-extrabold shadow-sm backdrop-blur ${canPurchase(p) ? "bg-emerald-600/95 text-white" : "bg-amber-100/95 text-amber-900"}">${productAvailabilityLabel(p)}</span>
  </a>
  <div class="flex flex-1 flex-col px-1 pb-1 pt-3">
    <div class="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-slate-400"><svg viewBox="0 0 20 20" class="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true"><path d="M10 10a3.25 3.25 0 1 0 0-6.5A3.25 3.25 0 0 0 10 10Zm-6 6.2c0-2.55 2.69-4.2 6-4.2s6 1.65 6 4.2v.3H4v-.3Z"/></svg><span class="truncate">${t("sold_by")} ${esc(p.sellerName || t("campus_seller"))}</span></div>
    <a href="#/product?id=${encodeURIComponent(p.id)}" class="mt-2 line-clamp-2 min-h-10 text-[13px] font-extrabold leading-5 text-slate-900 transition group-hover:text-blue-700 sm:text-sm">${esc(p.name)}</a>
    ${p.category === CATS[6] ? `<div class="mt-1 text-xs text-slate-500">${t("cond")}: ${t("cn_" + (p.condition || "good"))}</div>` : ""}
    <div class="mt-auto flex items-end justify-between gap-2 pt-4"><span class="text-lg font-extrabold tracking-tight text-slate-950">${money(p.price)}</span><a href="#/product?id=${encodeURIComponent(p.id)}" class="text-xs font-bold text-blue-700 hover:text-blue-900">${t("details")} →</a></div>
    <button data-add="${esc(p.id)}" class="btn btn-primary mt-3 w-full !min-h-10 !py-2 text-xs" ${canPurchase(p) ? "" : "disabled"}>${t("add_cart")}</button>
  </div>
</article>`;

function bindAdd(list: Product[]) {
  document.querySelectorAll<HTMLElement>("[data-add]").forEach((b) => b.addEventListener("click", () => {
    const p = list.find((x) => x.id === b.dataset.add); if (p) { const added = addToCart(p); toast(added ? t("added") : "Cart limit reached or maximum quantity reached."); if (added) { b.textContent = t("added"); b.setAttribute("aria-live", "polite"); window.setTimeout(() => { if (b.isConnected) b.textContent = t("add_cart"); }, 1200); } }
  }));
}

export async function unimartPage() {
  let all: Product[];
  try {
    all = await allProducts();
  } catch (error) {
    console.error("UniMart product listing failed:", error);
    return {
      html: `<section class="mx-auto max-w-3xl px-5 py-20 text-center"><div class="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-rose-50 text-3xl text-rose-600" aria-hidden="true">!</div><h1 class="mt-5 text-2xl font-extrabold text-slate-900">${t("products_load_error")}</h1><p class="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">${t("products_load_help")}</p><button id="retry-products" type="button" class="btn btn-primary mt-6">${t("try_again")}</button></section>`,
      bind() { $("#retry-products").addEventListener("click", () => { clearCache(); window.dispatchEvent(new HashChangeEvent("hashchange")); }); }
    };
  }
  const q = F.q.toLowerCase(), min = F.min ? Number(F.min) : 0, max = F.max ? Number(F.max) : Infinity;
  const list = all.filter((p) => (!F.cat || p.category === F.cat) && p.price >= min && p.price <= max && (!q || (p.name + " " + (p.description || "")).toLowerCase().includes(q)));
  if (F.sort === "low") list.sort((a, b) => a.price - b.price); else if (F.sort === "high") list.sort((a, b) => b.price - a.price);
  const opt = (v: string, l: string, cur: string) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${l}</option>`;
  const categories = [`<button type="button" data-category="" aria-pressed="${!F.cat}" class="shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition ${!F.cat ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"}">${t("all_cat")}</button>`,
    ...CATS.map((category, i) => `<button type="button" data-category="${esc(category)}" aria-pressed="${F.cat === category}" class="shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition ${F.cat === category ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"}">${t("c" + i)}</button>`)].join("");
  const hasFilters = !!(F.q || F.cat || F.min || F.max);
  return { html: `
    <section class="relative isolate overflow-hidden bg-gradient-to-br from-[#0b1d3b] via-[#143b73] to-[#2563eb] text-white">
      <div class="absolute inset-0 -z-10 opacity-20" style="background-image:radial-gradient(circle at 1px 1px,#fff 1px,transparent 0);background-size:28px 28px"></div><div class="absolute -right-24 -top-32 -z-10 h-96 w-96 rounded-full bg-cyan-300/20 blur-3xl"></div><div class="absolute -bottom-40 left-1/3 -z-10 h-80 w-80 rounded-full bg-indigo-300/20 blur-3xl"></div>
      <div class="mx-auto grid max-w-7xl gap-8 px-5 py-11 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-center">
        <div class="max-w-3xl"><div class="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.18em] text-blue-100 backdrop-blur"><span class="h-1.5 w-1.5 rounded-full bg-emerald-300"></span>${t("marketplace_label")}</div>
          <h1 class="mt-4 text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">UniMart<span class="text-cyan-300">.</span><span class="mt-2 block text-2xl font-extrabold leading-tight text-white sm:text-3xl">${t("um_products_title")}</span></h1><p class="mt-4 max-w-2xl text-sm leading-7 text-blue-100 sm:text-base">${t("um_sub")}</p>
          <div class="mt-6 flex flex-wrap gap-2.5 text-xs font-bold text-white/90"><span class="rounded-full border border-white/15 bg-white/10 px-3 py-2">✓ ${t("campus_focused")}</span><span class="rounded-full border border-white/15 bg-white/10 px-3 py-2">✓ ${t("easy_discovery")}</span><span class="rounded-full border border-white/15 bg-white/10 px-3 py-2">✓ ${t("student_marketplace")}</span></div></div>
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-1"><div class="rounded-3xl border border-white/15 bg-white/10 p-5 shadow-2xl shadow-blue-950/20 backdrop-blur-xl sm:p-6"><div class="flex items-center justify-between"><span class="text-xs font-bold text-blue-100">${t("listed_products")}</span><span class="grid h-10 w-10 place-items-center rounded-2xl bg-white/10 text-xl" aria-hidden="true">▦</span></div><div class="mt-3 text-4xl font-black tracking-tight tabular-nums">${all.length}</div><p class="mt-1 text-xs text-blue-100">${t("products_in_market")}</p></div><button type="button" data-scroll-products class="group rounded-3xl border border-cyan-200/25 bg-cyan-300/10 p-5 text-left transition hover:bg-cyan-300/15 sm:p-6"><span class="flex items-center justify-between text-xs font-bold text-cyan-100">${t("start_exploring")}<span class="transition group-hover:translate-x-1" aria-hidden="true">↗</span></span><span class="mt-4 block text-2xl font-extrabold">${t("shop_now")}</span><span class="mt-1 block text-xs text-blue-100">${t("find_everyday")}</span></button></div>
      </div></section>
    <section class="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <div class="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_12px_40px_rgba(15,23,42,.055)] sm:p-5 lg:p-6"><div class="mb-4 flex flex-wrap items-center justify-between gap-2"><div><p class="text-[10px] font-black uppercase tracking-[.18em] text-blue-700">${t("refine_search")}</p><h2 class="mt-1 text-lg font-extrabold text-slate-950">${t("find_right_product")}</h2></div><span class="rounded-full bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-500">${t("smart_filters")}</span></div>
        <form id="flt" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.6fr)_minmax(150px,1fr)_minmax(110px,.7fr)_minmax(110px,.7fr)_minmax(160px,1fr)_auto]">
          <label class="relative block"><span class="sr-only">${t("search")}</span><svg viewBox="0 0 24 24" class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><input id="q" class="input pl-10" type="search" placeholder="${t("search")}" aria-label="${t("search")}" value="${esc(F.q)}"></label>
          <label><span class="sr-only">${t("p_cat")}</span><select id="cat" class="input" aria-label="${t("p_cat")}">${opt("", t("all_cat"), F.cat)}${CATS.map((category, i) => opt(category, t("c" + i), F.cat)).join("")}</select></label>
          <label><span class="sr-only">${t("min_p")}</span><input id="min" class="input" type="number" min="0" step="1" placeholder="${t("min_p")}" value="${esc(F.min)}"></label>
          <label><span class="sr-only">${t("max_p")}</span><input id="max" class="input" type="number" min="0" step="1" placeholder="${t("max_p")}" value="${esc(F.max)}"></label>
          <label><span class="sr-only">${t("sort_products")}</span><select id="sort" class="input" aria-label="${t("sort_products")}">${opt("new", t("s_new"), F.sort)}${opt("low", t("s_low"), F.sort)}${opt("high", t("s_high"), F.sort)}</select></label>
          <button class="btn btn-primary">${t("apply")}</button>
        </form>
        <div class="mt-5 border-t border-slate-100 pt-4"><div class="mb-3 text-xs font-extrabold text-slate-600">${t("browse_categories")}</div><div class="flex gap-2 overflow-x-auto pb-1" aria-label="${t("browse_categories")}">${categories}</div></div>
      </div>
      <div class="mt-8 flex flex-wrap items-end justify-between gap-3"><div><div class="text-xs font-extrabold uppercase tracking-[.16em] text-blue-700">${t("um_discover")}</div><h2 class="mt-1 text-2xl font-extrabold tracking-tight text-slate-950">${t("um_products_title")}</h2><p class="mt-1 text-sm text-slate-500">${list.length} ${t("um_found")}</p></div>
        ${hasFilters ? `<button id="clear-filters" class="text-xs font-bold text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-blue-700">${t("um_clear_filters")}</button>` : ""}
      </div>
      <div id="product-results" aria-live="polite" class="mt-5 grid grid-cols-2 gap-3 sm:mt-6 sm:gap-5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4">${list.map(card).join("") || `<div class="col-span-full rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-16 text-center"><div class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-2xl">⌕</div><p class="mt-4 font-bold text-slate-800">${t("no_products")}</p><p class="mt-1 text-sm text-slate-500">${t("um_try_filters")}</p></div>`}</div>
    </section>`,
  bind() {
    $<HTMLButtonElement>("[data-scroll-products]")?.addEventListener("click", () => {
      $("#product-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    const apply = () => {
      const minValue = $<HTMLInputElement>("#min").value.trim();
      const maxValue = $<HTMLInputElement>("#max").value.trim();
      const minNumber = minValue ? Number(minValue) : 0;
      const maxNumber = maxValue ? Number(maxValue) : Infinity;
      if ((minValue && (!Number.isFinite(minNumber) || minNumber < 0)) ||
          (maxValue && (!Number.isFinite(maxNumber) || maxNumber < 0)) || minNumber > maxNumber) {
        toast(t("um_price_error"));
        return;
      }
      F.q = $<HTMLInputElement>("#q").value.trim();
      F.cat = $<HTMLSelectElement>("#cat").value;
      F.min = minValue;
      F.max = maxValue;
      F.sort = $<HTMLSelectElement>("#sort").value;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    };
    $<HTMLFormElement>("#flt").addEventListener("submit", (e) => { e.preventDefault(); apply(); });
    ["cat", "sort"].forEach((id) => $("#" + id).addEventListener("change", apply));
    document.querySelectorAll<HTMLButtonElement>("[data-category]").forEach((button) => button.addEventListener("click", () => {
      F.cat = button.dataset.category || "";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }));
    $("#clear-filters")?.addEventListener("click", () => {
      F.q = ""; F.cat = ""; F.min = ""; F.max = ""; F.sort = "new";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    bindAdd(all);
  } };
}
export async function productPage(id: string) {
  let p: Product | undefined = (await allProducts().catch(() => [] as Product[])).find((x) => x.id === id);
  if (!p) { const s = await getDoc(doc(db, "products", id)).catch(() => null); if (s?.exists()) p = { id, ...(s.data() as Omit<Product, "id">) }; }
  if (!p) return { html: `<section class="mx-auto max-w-xl px-4 py-24 text-center"><p>${t("no_products")}</p><a class="btn btn-primary mt-6" href="#/unimart">UniMart</a></section>` };
  const pr = p;
  const rv = await reviewsBlock(pr.id, pr.sellerId);
  return { html: `${banner(t("um_sub"))}<section class="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-2">${img(pr, "w-full rounded-2xl object-cover aspect-square")}
    <div><div class="text-sm font-semibold text-mart">${catLabel(pr.category)}</div><h2 class="mt-1 text-3xl font-extrabold">${esc(pr.name)}</h2><div class="mt-3 text-3xl font-extrabold">${money(pr.price)}</div>
    <p class="mt-2 ${canPurchase(pr) ? "text-deliver" : "text-red-600"} font-semibold">${productAvailabilityLabel(pr)}</p>${!hasVerifiedStock(pr) ? `<p class="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">${t("stock_unverified_note")}</p>` : ""}
    <dl class="mt-4 grid gap-1 text-sm"><div><dt class="inline font-semibold">${t("sold_by")}:</dt> <dd class="inline">${esc(pr.sellerName || "")}</dd></div>${pr.category === CATS[6] ? `<div><dt class="inline font-semibold">${t("cond")}:</dt> <dd class="inline">${t("cn_" + (pr.condition || "good"))}</dd></div>` : ""}</dl>
    <h3 class="mt-5 font-bold">${t("desc")}</h3><p class="mt-1 whitespace-pre-line text-slate-600">${esc(pr.description || "")}</p>
    <button id="ad" class="btn btn-primary mt-6" ${canPurchase(pr) ? "" : "disabled"}>${t("add_cart")}</button>${S.user && S.user.uid !== pr.sellerId ? `<a href="#/report?id=${encodeURIComponent(pr.id)}" class="mt-4 block text-sm text-red-600 underline">${rt("report_btn")}</a>` : ""}</div></section><section class="mx-auto max-w-5xl px-4 pb-10">${rv.html}</section>`,
  bind() { $("#ad").addEventListener("click", () => { toast(addToCart(pr) ? t("added") : "Cart limit reached: 15 different products."); }); rv.bind(); } };
}
function checkoutRequestId(uid: string, fingerprint: string): string {
  const key = `unicart_checkout:${uid}`;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null") as
      { fingerprint?: string; id?: string } | null;
    if (saved?.fingerprint === fingerprint &&
        typeof saved.id === "string" &&
        /^[A-Za-z0-9_-]{20,64}$/.test(saved.id)) {
      return saved.id;
    }
  } catch {
    // Ignore malformed or unavailable local storage and create a fresh key.
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(key, JSON.stringify({ fingerprint, id }));
  } catch {
    // The current page can still retry with the in-memory ID.
  }
  return id;
}

export function cartPage() {
  const c = getCart();
  const total = c.reduce((sum, item) => sum + item.price * item.qty, 0);
  const itemCount = c.reduce((sum, item) => sum + item.qty, 0);
  const createCheckout = httpsCallable<{
    checkoutId: string;
    items: Array<{ productId: string; qty: number; expectedPrice: number }>;
    deliveryAddress: string;
    phone: string;
  }, { orderIds: string[]; totalAmount: number; replayed: boolean }>(functions, "createCheckout");

  const rows = c.map((item) => `<article class="group grid grid-cols-[5rem_minmax(0,1fr)] gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm transition hover:border-blue-200 hover:shadow-md sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:p-4">
    <a href="#/product?id=${encodeURIComponent(item.id)}" class="block overflow-hidden rounded-xl bg-slate-50">${img(item, "aspect-square h-20 w-20 object-cover transition duration-300 group-hover:scale-105 sm:h-24 sm:w-24")}</a>
    <div class="min-w-0">
      <a href="#/product?id=${encodeURIComponent(item.id)}" class="line-clamp-2 font-bold leading-5 text-slate-900 hover:text-blue-700">${esc(item.name)}</a>
      <p class="mt-1 text-sm font-semibold text-blue-700">${money(item.price)} <span class="font-normal text-slate-400">/ ${t("each")}</span></p>
      <p class="mt-1 text-xs text-slate-500">${t("sold_by")}: ${esc(item.sellerId)}</p>
      <div class="mt-3 flex flex-wrap items-center justify-between gap-3 sm:hidden">
        <div class="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button type="button" class="grid h-8 w-8 place-items-center rounded-lg text-lg font-semibold hover:bg-white disabled:opacity-40" data-q="${encodeURIComponent(item.id)}:-1" aria-label="Decrease quantity" ${item.qty <= 1 ? "disabled" : ""}>−</button>
          <span class="min-w-8 text-center text-sm font-bold tabular-nums">${item.qty}</span>
          <button type="button" class="grid h-8 w-8 place-items-center rounded-lg text-lg font-semibold hover:bg-white disabled:opacity-40" data-q="${encodeURIComponent(item.id)}:1" aria-label="Increase quantity" ${item.qty >= 20 ? "disabled" : ""}>+</button>
        </div>
        <b class="text-sm font-extrabold text-slate-900">${money(item.price * item.qty)}</b>
      </div>
      <button type="button" class="mt-2 text-xs font-semibold text-rose-600 underline decoration-rose-200 underline-offset-4 hover:text-rose-800 sm:hidden" data-q="${encodeURIComponent(item.id)}:${-item.qty}">${t("remove")}</button>
    </div>
    <div class="hidden min-w-28 flex-col items-end gap-2 sm:flex">
      <b class="text-base font-extrabold tabular-nums text-slate-900">${money(item.price * item.qty)}</b>
      <div class="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
        <button type="button" class="grid h-8 w-8 place-items-center rounded-lg text-lg font-semibold hover:bg-white disabled:opacity-40" data-q="${encodeURIComponent(item.id)}:-1" aria-label="Decrease quantity" ${item.qty <= 1 ? "disabled" : ""}>−</button>
        <span class="min-w-8 text-center text-sm font-bold tabular-nums">${item.qty}</span>
        <button type="button" class="grid h-8 w-8 place-items-center rounded-lg text-lg font-semibold hover:bg-white disabled:opacity-40" data-q="${encodeURIComponent(item.id)}:1" aria-label="Increase quantity" ${item.qty >= 20 ? "disabled" : ""}>+</button>
      </div>
      <button type="button" class="text-xs font-semibold text-rose-600 hover:text-rose-800" data-q="${encodeURIComponent(item.id)}:${-item.qty}">${t("remove")}</button>
    </div>
  </article>`).join("");

  const form = S.user ? `<form id="co" class="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
    <div><h2 class="text-lg font-extrabold text-slate-900">${t("addr")}</h2><p class="mt-1 text-xs leading-5 text-slate-500">Please provide accurate delivery details so the seller can complete your order.</p></div>
    <label class="grid gap-1.5 text-sm font-semibold">${t("addr")}<textarea id="ad" class="input min-h-20 resize-y" required minlength="5" maxlength="120" placeholder="Hall, building, room and nearby landmark"></textarea><span class="text-xs font-normal text-slate-500">5–120 characters</span></label>
    <label class="grid gap-1.5 text-sm font-semibold">${t("phone")}<input id="ph" type="tel" inputmode="tel" autocomplete="tel" class="input" required maxlength="30" value="${esc(S.profile?.phone || "")}" placeholder="+8801XXXXXXXXX"></label>
    <p id="msg" role="alert" aria-live="polite" class="hidden rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"></p>
    <button class="btn btn-primary w-full justify-center !py-3 text-sm font-bold shadow-lg shadow-blue-900/10" type="submit">${t("checkout")} · ${money(total)}</button>
    <p class="text-center text-xs leading-5 text-slate-500">Your final price and stock are checked securely before the order is confirmed.</p>
  </form>` : `<div class="rounded-2xl border border-blue-100 bg-blue-50/70 p-5"><h2 class="font-bold text-slate-900">${t("login_to_order")}</h2><p class="mt-1 text-sm text-slate-600">Sign in to provide delivery details and place your order.</p><a href="#/login" class="btn btn-primary mt-4 inline-flex">${t("login")}</a></div>`;

  return { html: `${banner(t("cart"))}<section class="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
    <div class="mb-7 flex flex-wrap items-end justify-between gap-3"><div><span class="section-kicker">YOUR SHOPPING BAG</span><h1 class="mt-2 text-3xl font-extrabold tracking-tight text-slate-950">${t("cart")}</h1><p class="mt-1 text-sm text-slate-500">${itemCount} items · ${c.length} different products</p></div><a href="#/unimart" class="text-sm font-bold text-blue-700 hover:text-blue-900">← ${t("continue_shop")}</a></div>
    ${c.length ? `<div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div class="grid gap-3">${rows}<div class="flex items-center justify-between rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm"><span class="text-slate-500"> ${itemCount} total units</span><a href="#/unimart" class="font-bold text-blue-700">${t("continue_shop")}</a></div></div>
      <aside class="grid gap-4 lg:sticky lg:top-5"><div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_12px_36px_rgba(15,23,42,.06)]"><h2 class="text-lg font-extrabold text-slate-900">Order summary</h2><div class="mt-4 flex items-center justify-between text-sm"><span class="text-slate-500">Subtotal (${itemCount} items)</span><b class="tabular-nums text-slate-900">${money(total)}</b></div><div class="mt-3 flex items-center justify-between border-t border-slate-100 pt-3"><span class="font-bold text-slate-800">${t("total")}</span><b class="text-2xl font-extrabold tracking-tight text-slate-950">${money(total)}</b></div><p class="mt-2 text-xs leading-5 text-slate-500">Delivery charges, if applicable, are confirmed separately.</p></div>${form}</aside>
    </div>` : `<div class="rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-16 text-center shadow-sm"><div class="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-blue-50 text-3xl text-blue-700" aria-hidden="true">🛒</div><h2 class="mt-5 text-xl font-extrabold text-slate-900">${t("cart_empty")}</h2><p class="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500">Explore products for your everyday campus needs and add your favourites here.</p><a href="#/unimart" class="btn btn-primary mt-6 inline-flex">${t("continue_shop")}</a></div>`}
  </section>`,
  bind() {
    document.querySelectorAll<HTMLElement>("[data-q]").forEach((button) => button.addEventListener("click", () => {
      const [encodedId, amount] = button.dataset.q!.split(":");
      try { changeQty(decodeURIComponent(encodedId), Number(amount)); }
      catch { toast("Could not update this cart item."); }
    }));

    $<HTMLFormElement>("#co")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const formElement = $<HTMLFormElement>("#co");
      const submit = formElement.querySelector<HTMLButtonElement>('button[type="submit"]');
      const message = $<HTMLElement>("#msg");
      const address = $<HTMLTextAreaElement>("#ad").value.trim();
      const phone = $<HTMLInputElement>("#ph").value.trim();
      const showError = (value: string) => {
        message.textContent = value;
        message.classList.remove("hidden");
      };
      message.textContent = "";
      message.classList.add("hidden");
      if (!address || address.length < 5 || address.length > 120 || !phone || phone.length > 30) {
        showError("Please enter a valid delivery address and phone number.");
        return;
      }
      if (!c.length || c.length > 15) {
        showError("Your cart is empty or exceeds the 15-product checkout limit.");
        return;
      }
      if (submit) { submit.disabled = true; submit.setAttribute("aria-busy", "true"); submit.textContent = "Checking stock and placing order…"; }
      try {
        // Re-read product documents; local cart values are never authoritative.
        const verified = await Promise.all(c.map(async (item) => {
          const productSnap = await getDoc(doc(db, "products", item.id));
          if (!productSnap.exists()) throw new Error("One or more products are no longer available.");
          const product = productSnap.data();
          if (product.available !== true || typeof product.price !== "number" ||
              !Number.isFinite(product.price) || product.price <= 0 ||
              typeof product.sellerId !== "string" || typeof product.name !== "string" ||
              !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 20) {
            throw new Error(`"${String(product.name || item.name)}" is currently unavailable.`);
          }
          if (!Number.isInteger(product.stockQty) || product.stockQty < 0) {
            throw new Error(`Stock is not configured for "${product.name}". Please contact the seller.`);
          }
          if (product.stockQty < item.qty) {
            throw new Error(`Not enough stock for "${product.name}". Available: ${product.stockQty}.`);
          }
          return { item, product };
        }));

        const refreshedDetails = verified.map(({ item, product }) => ({
          id: item.id, name: product.name, price: product.price,
          imageURL: typeof product.imageURL === "string" ? product.imageURL : "",
          sellerId: product.sellerId
        }));
        const cartNeedsReview = verified.some(({ item, product }) =>
          item.name !== product.name || item.price !== product.price || item.sellerId !== product.sellerId
        );
        if (cartNeedsReview) {
          updateCartDetails(refreshedDetails);
          showError("Product details or prices changed. Please review your cart and submit again.");
          if (submit) { submit.disabled = false; submit.removeAttribute("aria-busy"); submit.textContent = `${t("checkout")} · ${money(total)}`; }
          return;
        }

        const checkoutItems = verified.map(({ item, product }) => ({
          productId: item.id, qty: item.qty, expectedPrice: product.price
        }));
        const fingerprint = JSON.stringify({
          items: [...checkoutItems].sort((a, b) => a.productId.localeCompare(b.productId)),
          deliveryAddress: address, phone
        });
        const checkoutId = checkoutRequestId(S.user!.uid, fingerprint);
        await createCheckout({ checkoutId, items: checkoutItems, deliveryAddress: address, phone });
        try { localStorage.removeItem(`unicart_checkout:${S.user!.uid}`); } catch { /* non-fatal */ }
        clearCart();
        location.hash = "#/orders";
      } catch (error) {
        const value = error as { code?: string; message?: string };
        const code = value.code || "";
        showError(value.message || (code === "functions/resource-exhausted"
          ? "Stock changed while you were checking out. Please review your cart."
          : code === "functions/permission-denied"
            ? "You do not have permission to place this order. Please sign in again."
            : "Checkout failed. Check your connection and try again."));
        if (submit) { submit.disabled = false; submit.removeAttribute("aria-busy"); submit.textContent = `${t("checkout")} · ${money(total)}`; }
      }
    });
  } };
}
