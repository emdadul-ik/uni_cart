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

export async function allProducts(): Promise<Product[]> {
  if (cache && Date.now() - cache.at < 30000) return cache.list;
  const s = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(200)));
  const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, "id">) }));
  cache = { at: Date.now(), list }; return list;
}
export const img = (p: { imageURL?: string; name: string }, c = "aspect-[4/3] w-full rounded-xl object-cover") =>
  p.imageURL ? `<img src="${esc(p.imageURL)}" alt="${esc(p.name)}" class="${c}" loading="lazy">` : `<div class="${c} bg-slate-100"></div>`;

const F = { q: "", cat: "", min: "", max: "", sort: "new" };
const banner = (sub: string) => `<section class="bg-mart text-white"><div class="mx-auto max-w-6xl px-4 py-10"><h1 class="text-3xl font-extrabold">UniMart</h1><p class="mt-2 max-w-2xl text-blue-100">${sub}</p></div></section>`;

const hasVerifiedStock = (p: Product) => Number.isInteger(p.stockQty) && (p.stockQty as number) >= 0 && (p.stockQty as number) <= 100000 && p.available === ((p.stockQty as number) > 0);
const canPurchase = (p: Product) => hasVerifiedStock(p) && (p.stockQty as number) > 0 && p.available === true;
const productAvailabilityLabel = (p: Product) => !hasVerifiedStock(p) ? t("stock_unverified") : t(canPurchase(p) ? "in_stock" : "out_stock");

const card = (p: Product) => `<div class="card flex flex-col !p-3">${img(p)}
  <div class="mt-3 flex items-center justify-between text-xs"><span class="font-semibold text-mart">${catLabel(p.category)}</span><span class="${canPurchase(p) ? "text-deliver" : "text-red-600"}">${productAvailabilityLabel(p)}</span></div>
  <div class="mt-1 font-semibold">${esc(p.name)}</div>
  <div class="text-xs text-slate-500">${t("sold_by")} ${esc(p.sellerName || "")}${p.category === CATS[6] ? ` · ${t("cn_" + (p.condition || "good"))}` : ""}</div>
  <div class="mt-1 text-lg font-extrabold">${money(p.price)}</div>
  <div class="mt-auto flex gap-2 pt-3"><a href="#/product?id=${encodeURIComponent(p.id)}" class="btn btn-ghost !px-3 !py-2 flex-1 text-sm">${t("details")}</a><button data-add="${esc(p.id)}" class="btn btn-primary !px-3 !py-2 flex-1 text-sm" ${canPurchase(p) ? "" : "disabled"}>${t("add_cart")}</button></div></div>`;

function bindAdd(list: Product[]) {
  document.querySelectorAll<HTMLElement>("[data-add]").forEach((b) => b.addEventListener("click", () => {
    const p = list.find((x) => x.id === b.dataset.add); if (p) { toast(addToCart(p) ? t("added") : "Cart limit reached: 15 different products."); }
  }));
}

export async function unimartPage() {
  const all = await allProducts().catch(() => [] as Product[]);
  const q = F.q.toLowerCase(), min = F.min ? +F.min : 0, max = F.max ? +F.max : Infinity;
  const list = all.filter((p) => (!F.cat || p.category === F.cat) && p.price >= min && p.price <= max && (!q || (p.name + " " + (p.description || "")).toLowerCase().includes(q)));
  if (F.sort === "low") list.sort((a, b) => a.price - b.price); else if (F.sort === "high") list.sort((a, b) => b.price - a.price);
  const opt = (v: string, l: string, cur: string) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  return { html: `${banner(t("um_sub"))}<section class="mx-auto max-w-6xl px-4 py-8">
    <form id="flt" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"><input id="q" class="input lg:col-span-2" type="search" placeholder="${t("search")}" aria-label="${t("search")}" value="${esc(F.q)}">
    <select id="cat" class="input" aria-label="${t("p_cat")}">${opt("", t("all_cat"), F.cat)}${CATS.map((c, i) => opt(c, t("c" + i), F.cat)).join("")}</select>
    <input id="min" class="input" type="number" min="0" placeholder="${t("min_p")}" value="${esc(F.min)}"><input id="max" class="input" type="number" min="0" placeholder="${t("max_p")}" value="${esc(F.max)}">
    <select id="sort" class="input">${opt("new", t("s_new"), F.sort)}${opt("low", t("s_low"), F.sort)}${opt("high", t("s_high"), F.sort)}</select>
    <button class="btn btn-primary sm:col-span-2 lg:col-span-6">${t("apply")}</button></form>
    <div class="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">${list.map(card).join("") || `<p class="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">${t("no_products")}</p>`}</div></section>`,
  bind() {
    const apply = () => { F.q = $<HTMLInputElement>("#q").value.trim(); F.cat = $<HTMLSelectElement>("#cat").value; F.min = $<HTMLInputElement>("#min").value; F.max = $<HTMLInputElement>("#max").value; F.sort = $<HTMLSelectElement>("#sort").value; window.dispatchEvent(new HashChangeEvent("hashchange")); };
    $<HTMLFormElement>("#flt").addEventListener("submit", (e) => { e.preventDefault(); apply(); });
    ["cat", "sort"].forEach((id) => $("#" + id).addEventListener("change", apply));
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
  const c = getCart(), total = c.reduce((s, i) => s + i.price * i.qty, 0);
  const createCheckout = httpsCallable<{
    checkoutId: string;
    items: Array<{ productId: string; qty: number; expectedPrice: number }>;
    deliveryAddress: string;
    phone: string;
  }, { orderIds: string[]; totalAmount: number; replayed: boolean }>(functions, "createCheckout");
  const rows = c.map((i) => `<div class="card flex items-center gap-3 !p-3">${img(i, "h-16 w-16 rounded-lg object-cover")}<div class="flex-1"><div class="font-semibold">${esc(i.name)}</div><div class="text-sm text-slate-500">${money(i.price)}</div></div>
    <div class="flex items-center gap-2"><button class="btn btn-ghost !px-3 !py-1" data-q="${encodeURIComponent(i.id)}:-1" aria-label="-">−</button><span>${i.qty}</span><button class="btn btn-ghost !px-3 !py-1" data-q="${encodeURIComponent(i.id)}:1" aria-label="+">+</button></div>
    <button class="text-sm text-red-600" data-q="${encodeURIComponent(i.id)}:${-i.qty}">${t("remove")}</button></div>`).join("");
  const form = S.user ? `<form id="co" class="card grid gap-3"><label class="grid gap-1 text-sm font-medium">${t("addr")}<input id="ad" class="input" required maxlength="120"></label>
    <label class="grid gap-1 text-sm font-medium">${t("phone")}<input id="ph" type="tel" class="input" required value="${esc(S.profile?.phone || "")}"></label><p id="msg" role="alert" class="text-sm text-red-600"></p><button class="btn btn-primary">${t("checkout")}</button></form>`
    : `<div class="card"><p>${t("login_to_order")}</p><a href="#/login" class="btn btn-primary mt-3">${t("login")}</a></div>`;
  return { html: `${banner(t("cart"))}<section class="mx-auto max-w-3xl px-4 py-8">${c.length ? `<div class="grid gap-3">${rows}</div><div class="my-5 flex justify-between text-xl font-extrabold"><span>${t("total")}</span><span>${money(total)}</span></div>${form}` : `<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><p class="text-slate-500">${t("cart_empty")}</p><a href="#/unimart" class="btn btn-primary mt-4">${t("continue_shop")}</a></div>`}</section>`,
  bind() {
    document.querySelectorAll<HTMLElement>("[data-q]").forEach((b) => b.addEventListener("click", () => { const [encodedId, d] = b.dataset.q!.split(":"); try { changeQty(decodeURIComponent(encodedId), +d); } catch { return; } }));
    $<HTMLFormElement>("#co")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {

        const address = $<HTMLInputElement>("#ad").value.trim();
        const phone = $<HTMLInputElement>("#ph").value.trim();
        if (!address || address.length > 120 || !phone || phone.length > 30) throw new Error("invalid_delivery_details");

        if (c.length > 15) throw new Error("Please place up to 15 different products per order batch.");
        // Never trust localStorage prices or seller IDs: re-read every product before checkout.
        const verified = await Promise.all(c.map(async (item) => {
          const productSnap = await getDoc(doc(db, "products", item.id));
          if (!productSnap.exists()) throw new Error("product_unavailable");
          const product = productSnap.data();
          if (product.available !== true || typeof product.price !== "number" ||
              product.price <= 0 || typeof product.sellerId !== "string" ||
              typeof product.name !== "string" || !Number.isInteger(item.qty) ||
              item.qty < 1 || item.qty > 20) throw new Error("product_unavailable");
          if (!Number.isInteger(product.stockQty) || product.stockQty < 0) {
            throw new Error(`Inventory is not configured for "${product.name}". Ask the seller to set the actual stock count.`);
          }
          if (product.stockQty < item.qty) {
            throw new Error(`Not enough stock for "${product.name}". Available: ${product.stockQty}.`);
          }
          return { item, product };
        }));

        const refreshedDetails = verified.map(({ item, product }) => ({
          id: item.id,
          name: product.name,
          price: product.price,
          imageURL: typeof product.imageURL === "string" ? product.imageURL : "",
          sellerId: product.sellerId
        }));
        const cartNeedsReview = verified.some(({ item, product }) =>
          item.name !== product.name || item.price !== product.price || item.sellerId !== product.sellerId
        );
        if (cartNeedsReview) {
          updateCartDetails(refreshedDetails);
          toast(t("cart_prices_updated"));
          return;
        }

        // Final price and stock checks, inventory decrement, and order creation
        // run inside one trusted Firestore transaction on the server.
        const checkoutItems = verified.map(({ item, product }) => ({
          productId: item.id,
          qty: item.qty,
          expectedPrice: product.price
        }));
        const fingerprint = JSON.stringify({
          items: [...checkoutItems].sort((a, b) => a.productId.localeCompare(b.productId)),
          deliveryAddress: address,
          phone
        });
        const checkoutId = checkoutRequestId(S.user!.uid, fingerprint);

        await createCheckout({
          checkoutId,
          items: checkoutItems,
          deliveryAddress: address,
          phone
        });
        try { localStorage.removeItem(`unicart_checkout:${S.user!.uid}`); } catch { /* non-fatal */ }
        location.hash = "#/orders"; clearCart();
      } catch (er) { const error = er as { code?: string; message?: string }; $("#msg").textContent = error.message || error.code || "error"; }
    });
  } };
}
