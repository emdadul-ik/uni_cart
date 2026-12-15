import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { S, hasRole } from "../../core/state";
import { $, esc, reload, toast } from "../../core/ui";
import { money } from "./unimart.page";

import { rt } from "../reports/report.page";

export const STATUSES = ["placed", "confirmed", "preparing", "out", "delivered", "cancelled"];
const NEXT_STATUSES: Record<string, string[]> = {
  placed: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["out", "cancelled"],
  out: ["delivered"],
  delivered: [],
  cancelled: []
};
type Item = { productId: string; name: string; qty: number; imageURL?: string; reviewed?: boolean; reviewCheckFailed?: boolean };
type O = { id: string; customerId: string; items: Item[]; totalAmount: number; status: string; customerName?: string; phone?: string; deliveryAddress?: string; createdAt?: { seconds: number } };

const tx = (enText: string, bnText: string) => getLang() === "en" ? enText : bnText;
const load = async (field: string, uid: string): Promise<O[]> => {
  const s = await getDocs(query(collection(db, "orders"), where(field, "==", uid)));
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<O, "id">) })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
};

const enrichCustomerOrders = async (orders: O[], uid: string): Promise<O[]> => Promise.all(orders.map(async (order) => ({
  ...order,
  items: await Promise.all(order.items.map(async (item) => {
    let reviewCheckFailed = false;
    const [product, review] = await Promise.all([
      getDoc(doc(db, "products", item.productId)).catch((error) => {
        console.error("Could not load product image for order:", error);
        return null;
      }),
      getDoc(doc(db, "reviews", `${uid}_${item.productId}`)).catch((error) => {
        reviewCheckFailed = true;
        console.error("Could not check existing product review:", error);
        return null;
      })
    ]);
    return {
      ...item,
      imageURL: item.imageURL || (product?.exists() ? String(product.data().imageURL || "") : ""),
      reviewed: !!review?.exists(),
      reviewCheckFailed
    };
  }))
})));

const shrinkPhoto = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error("photo_read_failed"));
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => reject(new Error("photo_invalid"));
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) { reject(new Error("photo_invalid")); return; }
      const scale = Math.min(1, 600 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) { reject(new Error("photo_process_failed")); return; }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      try {
        const result = canvas.toDataURL("image/jpeg", 0.55);
        if (result.length > 450000) { reject(new Error("photo_too_large_after_compression")); return; }
        resolve(result);
      } catch { reject(new Error("photo_process_failed")); }
    };
    image.src = String(reader.result || "");
  };
  reader.readAsDataURL(file);
});

const itemRow = (o: O, item: Item, seller: boolean) => `<div class="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm transition hover:border-slate-300 sm:flex-row sm:items-center">
  <a href="#/product?id=${encodeURIComponent(item.productId)}" class="flex min-w-0 flex-1 items-center gap-3">
    ${item.imageURL ? `<img src="${esc(item.imageURL)}" alt="${esc(item.name)}" loading="lazy" class="h-20 w-20 shrink-0 rounded-xl bg-slate-100 object-cover">` : `<div class="grid h-20 w-20 shrink-0 place-items-center rounded-xl bg-slate-100 text-2xl text-slate-400" aria-label="No product image">▧</div>`}
    <span class="min-w-0"><b class="block truncate text-sm text-ink">${esc(item.name)}</b><span class="mt-1 block text-xs text-slate-500">${tx("Quantity", "পরিমাণ")}: ${item.qty}</span></span>
  </a>
  ${seller ? "" : `<div class="flex flex-wrap items-center gap-3 text-xs">${o.status === "delivered" ? item.reviewCheckFailed
    ? `<span class="text-amber-700">${tx("Review status unavailable.", "রিভিউয়ের অবস্থা যাচাই করা যায়নি।")} <button type="button" class="font-bold underline" data-review-retry> ${tx("Retry", "আবার চেষ্টা")}</button></span>`
    : item.reviewed
      ? `<span class="font-semibold text-emerald-700">✓ ${tx("Reviewed", "রিভিউ দিয়েছেন")}</span>`
      : `<button type="button" class="link" data-review-scroll="review-${esc(o.id)}-${esc(item.productId)}">${tx("Write review", "রিভিউ দিন")}</button>` : ""}
    <a class="text-red-600 underline" href="#/report?id=${encodeURIComponent(item.productId)}">${rt("report_btn")}</a></div>`}
  </div>
  ${!seller && o.status === "delivered" && !item.reviewed && !item.reviewCheckFailed ? `<form id="review-${esc(o.id)}-${esc(item.productId)}" class="mt-3 grid gap-3 rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50/70 to-white p-4" data-review-form data-order="${esc(o.id)}" data-product="${esc(item.productId)}">
    <b class="text-sm">${tx("Share your experience", "আপনার অভিজ্ঞতা জানান")}</b>
    <label class="grid gap-1 text-xs font-semibold">${tx("Rating", "রেটিং")}
      <select class="input" name="rating" required>${[5,4,3,2,1].map(n => `<option value="${n}">${"★".repeat(n)}${"☆".repeat(5-n)} (${n})</option>`).join("")}</select>
    </label>
    <label class="grid gap-1 text-xs font-semibold">${tx("Comment", "মন্তব্য")}
      <textarea class="input" name="comment" rows="2" maxlength="400" placeholder="${tx("How was the product?", "পণ্যটি কেমন ছিল?")}" required></textarea>
    </label>
    <label class="grid gap-1 text-xs font-semibold">${tx("Add a product photo (optional)", "পণ্যের ছবি যোগ করুন (ঐচ্ছিক)")}
      <input class="input" name="photo" type="file" accept="image/jpeg,image/png,image/webp">
      <span class="font-normal text-slate-500">${tx("JPG, PNG or WebP; up to 3 MB.", "JPG, PNG বা WebP; সর্বোচ্চ ৩ MB।")}</span>
    </label>
    <p data-review-error role="alert" class="text-xs text-red-600"></p>
    <button class="btn btn-primary justify-self-start" type="submit">${tx("Post review", "রিভিউ পোস্ট করুন")}</button>
  </form>` : ""}`;

const row = (o: O, seller: boolean) => `<article class="card overflow-hidden !p-0 shadow-[0_12px_38px_rgba(15,23,42,.055)]">
  <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-blue-50/80 to-white px-5 py-4"><div><span class="text-[10px] font-extrabold uppercase tracking-[.16em] text-blue-600">ORDER ID</span><b class="mt-1 block text-base tracking-wide text-slate-900">#${o.id.slice(0, 6).toUpperCase()}</b><span class="mt-1 block text-xs text-slate-500">${o.createdAt?.seconds ? new Date(o.createdAt.seconds * 1000).toLocaleDateString(getLang() === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""}</span></div><span class="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-brand">${t("st_" + o.status)}</span></div>
  <div class="grid gap-3 p-4 sm:p-5">${o.items.map((item) => itemRow(o, item, seller)).join("")}</div>
  <div class="mx-4 flex items-center justify-between border-t border-slate-100 py-4 sm:mx-5"><span class="text-sm text-slate-500">${t("total")}</span><b class="text-xl">${money(o.totalAmount)}</b></div>
  <p class="mx-4 mb-4 rounded-xl bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-500 sm:mx-5">${seller ? `${t("buyer")}: <b class="text-ink">${esc(o.customerName || "")}</b> · ${esc(o.phone || "")}<br>` : ""}${esc(o.deliveryAddress || "")}</p>
  ${seller && NEXT_STATUSES[o.status]?.length ? `<div class="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50/70 p-4 sm:px-5"><select class="input !w-auto min-w-[10rem] flex-1 sm:flex-none" data-st="${esc(o.id)}" aria-label="${t("update")}">${NEXT_STATUSES[o.status].map((s) => `<option value="${s}">${t("st_" + s)}</option>`).join("")}</select><button class="btn btn-primary !py-2 text-sm" data-up="${esc(o.id)}" data-cid="${esc(o.customerId)}">${t("update")}</button></div>` : ""}
</article>`;

export async function ordersPage() {
  const uid = S.user!.uid;
  let myOrdersFailed = false, sellerOrdersFailed = false;
  const [rawMine, recv] = await Promise.all([
    load("customerId", uid).catch((error) => {
      myOrdersFailed = true;
      console.error("Could not load customer orders:", error);
      return [] as O[];
    }),
    hasRole("seller") ? load("sellerId", uid).catch((error) => {
      sellerOrdersFailed = true;
      console.error("Could not load seller orders:", error);
      return [] as O[];
    }) : Promise.resolve(null)
  ]);
  const mine = await enrichCustomerOrders(rawMine, uid);
  const sec = (title: string, list: O[], seller: boolean, failed = false) => `<div class="${seller ? "mt-12" : ""}"><h2 class="mt-8 text-xl font-bold first:mt-0">${title}${failed ? "" : `<span class="ml-2 rounded-full bg-slate-100 px-2 py-1 text-xs">${list.length}</span>`}</h2>${failed
    ? `<div class="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">${tx("Orders could not be loaded. Check your connection and retry.", "অর্ডার লোড করা যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")} <button type="button" class="ml-2 font-bold underline" data-orders-retry>${tx("Try again", "আবার চেষ্টা করুন")}</button></div>`
    : `<div class="mt-3 grid gap-3">${list.map((o) => row(o, seller)).join("") || `<p class="text-slate-500">${t("no_orders")}</p>`}</div>`}</div>`;
  return { html: `<section class="mx-auto max-w-5xl px-5 py-10 sm:px-8"><div class="mb-8"><span class="section-kicker">${tx("ORDER MANAGEMENT", "অর্ডার ব্যবস্থাপনা")}</span><h1 class="mt-2 text-3xl font-extrabold tracking-tight text-slate-950">${t("my_orders")}</h1><p class="mt-2 text-sm text-slate-500">${tx("Track your purchases, product reviews and order updates in one place.", "আপনার কেনাকাটা, পণ্যের রিভিউ ও অর্ডারের আপডেট এক জায়গায় দেখুন।")}</p></div>${sec(t("my_orders"), mine, false, myOrdersFailed)}${recv ? sec(t("orders_recv"), recv, true, sellerOrdersFailed) : ""}</section>`,
  bind() {
    document.querySelectorAll<HTMLElement>("[data-orders-retry]").forEach((button) => button.addEventListener("click", () => reload()));
    document.querySelectorAll<HTMLElement>("[data-up]").forEach((b) => b.addEventListener("click", async () => {
      const id = b.dataset.up!;
      const statusControl = Array.from(document.querySelectorAll<HTMLSelectElement>("[data-st]")).find((item) => item.dataset.st === id);
      if (!statusControl) return;
      const v = statusControl.value;
      const button = b as HTMLButtonElement;
      const allowed = NEXT_STATUSES[recv?.find((order) => order.id === id)?.status || ""] || [];
      if (!allowed.includes(v)) { toast(tx("This status change is not allowed. Refresh and try again.", "এই স্ট্যাটাস পরিবর্তনটি অনুমোদিত নয়। রিফ্রেশ করে আবার চেষ্টা করুন।")); return; }
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      statusControl.disabled = true;
      try {
        await updateDoc(doc(db, "orders", id), { status: v, updatedBy: S.user!.uid });
        notify(b.dataset.cid!, `Your order #${id.slice(0, 6).toUpperCase()} is now: ${en(v)}`, `আপনার অর্ডার #${id.slice(0, 6).toUpperCase()} এখন: ${bn(v)}`, "order", id, v);
        toast(t("update"));
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      } catch (err) {
        console.error("Order status update failed:", err);
        const code = (err as { code?: string }).code || "";
        toast(code === "permission-denied"
          ? tx("Update blocked by order permissions. Confirm you are the approved seller for this order.", "অর্ডার আপডেটের অনুমতি নেই। আপনি এই অর্ডারের অনুমোদিত বিক্রেতা কি না নিশ্চিত করুন।")
          : code === "unavailable" || code === "deadline-exceeded"
            ? tx("Network issue. Check your connection and try again.", "নেটওয়ার্ক সমস্যা হয়েছে। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")
            : tx("Could not update this order. Please try again.", "অর্ডার আপডেট করা যায়নি। আবার চেষ্টা করুন।"));
        button.disabled = false;
        button.removeAttribute("aria-busy");
        statusControl.disabled = false;
      }
    }));

    document.querySelectorAll<HTMLElement>("[data-review-retry]").forEach((button) => button.addEventListener("click", () => reload()));

    document.querySelectorAll<HTMLElement>("[data-review-scroll]").forEach((button) => button.addEventListener("click", () => {
      const target = document.getElementById(button.dataset.reviewScroll || "");
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    }));

    document.querySelectorAll<HTMLFormElement>("[data-review-form]").forEach((form) => form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const error = form.querySelector<HTMLElement>("[data-review-error]");
      const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (button?.disabled) return;
      if (error) error.textContent = "";
      const comment = (form.elements.namedItem("comment") as HTMLTextAreaElement).value.trim();
      const rating = Number((form.elements.namedItem("rating") as HTMLSelectElement).value);
      const photo = (form.elements.namedItem("photo") as HTMLInputElement).files?.[0];
      if (!comment || comment.length > 400 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
        if (error) error.textContent = tx("Please enter a comment and a valid rating.", "মন্তব্য ও সঠিক রেটিং দিন।");
        return;
      }
      if (photo && (!/^image\/(jpeg|png|webp)$/.test(photo.type) || photo.size > 3 * 1024 * 1024)) {
        if (error) error.textContent = tx("Choose a JPG, PNG or WebP image under 3 MB.", "৩ MB-এর কম JPG, PNG বা WebP ছবি দিন।");
        return;
      }
      const productId = form.dataset.product || "";
      const orderId = form.dataset.order || "";
      if (!productId || !orderId) {
        if (error) error.textContent = tx("This order is missing review details. Refresh and try again.", "এই অর্ডারের রিভিউ তথ্য পাওয়া যায়নি। রিফ্রেশ করে আবার চেষ্টা করুন।");
        return;
      }
      if (button) {
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        button.textContent = tx("Posting...", "পোস্ট হচ্ছে...");
      }
      try {
        let productLoadFailed = false;
        const product = await getDoc(doc(db, "products", productId)).catch((loadError) => {
          productLoadFailed = true;
          console.error("Could not verify product before review:", loadError);
          return null;
        });
        if (productLoadFailed) {
          if (error) error.textContent = tx("Network problem. Check your connection and try again.", "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
          return;
        }
        if (!product?.exists()) {
          if (error) error.textContent = tx("This product is no longer available.", "পণ্যটি আর পাওয়া যাচ্ছে না।");
          return;
        }
        if (product.data().sellerId === uid) {
          if (error) error.textContent = tx("You cannot review your own product.", "নিজের পণ্যে রিভিউ দিতে পারবেন না।");
          return;
        }
        const image = photo ? await shrinkPhoto(photo) : "";
        const reviewId = uid + "_" + productId;
        await setDoc(doc(db, "reviews", reviewId), {
          productId, sellerId: product.data().sellerId, rating, comment,
          reviewerId: uid, reviewerName: S.profile?.fullName || "",
          ...(image ? { image } : {}), orderId, createdAt: serverTimestamp()
        });
        toast(tx("Review posted successfully.", "রিভিউ সফলভাবে পোস্ট হয়েছে।"));
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      } catch (reviewError) {
        console.error("Product review submission failed:", reviewError);
        const code = (reviewError as { code?: string })?.code || "";
        const message = (reviewError as Error)?.message || "";
        if (error) error.textContent = message.startsWith("photo_")
          ? tx("The photo could not be processed. Choose another JPG, PNG or WebP image.", "ছবিটি প্রসেস করা যায়নি। অন্য JPG, PNG বা WebP ছবি দিন।")
          : code === "permission-denied" || code === "already-exists"
            ? tx("This order is not eligible for review or you have already reviewed this product.", "এই অর্ডারে রিভিউ দেওয়া যাবে না অথবা আপনি আগেই রিভিউ দিয়েছেন।")
            : code === "unavailable" || code === "deadline-exceeded"
              ? tx("Network problem. Check your connection and try again.", "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")
              : tx("Could not post review. Please try again.", "রিভিউ পোস্ট করা যায়নি। আবার চেষ্টা করুন।");
      } finally {
        if (button) {
          button.disabled = false;
          button.removeAttribute("aria-busy");
          button.textContent = tx("Post review", "রিভিউ পোস্ট করুন");
        }
      }
    }));
  } };
}
