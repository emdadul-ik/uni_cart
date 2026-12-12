import { collection, doc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang } from "../../core/i18n";
import { S } from "../../core/state";
import { $, esc, reload, toast } from "../../core/ui";
import { notify } from "../../core/notify";

const D: Record<string, [string, string]> = {
  title: ["Reviews", "রিভিউ"], none: ["No reviews yet.", "এখনো কোনো রিভিউ নেই।"], of: ["out of 5", "৫ এর মধ্যে"], count: ["reviews", "টি রিভিউ"],
  write: ["Write a review", "রিভিউ লিখুন"], rating: ["Rating", "রেটিং"], comment: ["Your comment", "আপনার মন্তব্য"], send: ["Post review", "রিভিউ দিন"],
  only: ["Only buyers who ordered this product can review it.", "শুধু যারা এই পণ্য অর্ডার করেছেন তারাই রিভিউ দিতে পারবেন।"],
  done: ["You already reviewed this product. Thank you!", "আপনি এই পণ্যের রিভিউ দিয়েছেন। ধন্যবাদ!"], thanks: ["Review posted.", "রিভিউ দেওয়া হয়েছে।"], login: ["Log in to write a review.", "রিভিউ লিখতে লগইন করুন।"],
};
const rt = (k: string) => (D[k] ? D[k][getLang() === "en" ? 0 : 1] : esc(k));
type Review = { productId: string; sellerId: string; rating: number; comment: string; reviewerId: string; reviewerName: string; createdAt?: { seconds: number } };
const stars = (n: number) => { const rating = Math.max(0, Math.min(5, Math.trunc(Number(n) || 0))); return "★".repeat(rating) + "☆".repeat(5 - rating); };

export async function reviewsBlock(productId: string, sellerId: string) {
  const snap = await getDocs(query(collection(db, "reviews"), where("productId", "==", productId))).catch(() => null);
  const list = (snap?.docs.map((d) => d.data() as Review) ?? []).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const avg = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;
  const uid = S.user?.uid;
  let form = "";
  let purchaseOrderId: string | null = null;
  if (!uid) form = `<p class="text-slate-500">${rt("login")}</p>`;
  else if (uid !== sellerId) {
    if (list.some((r) => r.reviewerId === uid)) form = `<p class="font-semibold text-deliver">${rt("done")}</p>`;
    else {
      const os = await getDocs(query(collection(db, "orders"), where("customerId", "==", uid))).catch(() => null);
      const purchase = os?.docs.find((d) => d.data().status === "delivered" &&
        ((d.data().items || []) as { productId: string }[]).some((i) => i.productId === productId));
      const bought = !!purchase;
      purchaseOrderId = purchase?.id || null;
      form = bought ? `<form id="rv" class="card mt-4 grid gap-3"><b>${rt("write")}</b>
        <label class="grid gap-1 text-sm font-medium">${rt("rating")}<select id="rv-r" class="input">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${stars(n)} (${n})</option>`).join("")}</select></label>
        <label class="grid gap-1 text-sm font-medium">${rt("comment")}<textarea id="rv-c" class="input" rows="3" maxlength="400" required></textarea></label>
        <button class="btn btn-primary">${rt("send")}</button></form>` : `<p class="text-slate-500">${rt("only")}</p>`;
    }
  }
  const html = `<div class="mt-10"><div class="flex flex-wrap items-baseline gap-3"><h2 class="text-xl font-bold">${rt("title")}</h2>
    ${list.length ? `<span class="text-lg text-amber-500" aria-hidden="true">${stars(Math.round(avg))}</span><span class="text-sm text-slate-500">${avg.toFixed(1)} ${rt("of")} · ${list.length} ${rt("count")}</span>` : ""}</div>
    <div class="mt-4 grid gap-3">${list.map((r) => `<div class="card !p-3"><div class="flex items-center justify-between"><b>${esc(r.reviewerName || "")}</b><span class="text-amber-500" aria-label="${r.rating} / 5">${stars(r.rating)}</span></div><p class="mt-1 text-slate-700">${esc(r.comment)}</p></div>`).join("") || `<p class="text-slate-500">${rt("none")}</p>`}</div>${form}</div>`;
  return { html, bind() {
    $<HTMLFormElement>("#rv")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!purchaseOrderId) return;
      await setDoc(doc(db, "reviews", `${uid}_${productId}`), { orderId: purchaseOrderId, productId, sellerId, rating: +$<HTMLSelectElement>("#rv-r").value, comment: $<HTMLTextAreaElement>("#rv-c").value.trim(),
        reviewerId: uid, reviewerName: S.profile?.fullName || "", createdAt: serverTimestamp() });
      notify(sellerId, "A buyer left a review on your product.", "একজন ক্রেতা আপনার পণ্যে রিভিউ দিয়েছেন।", "review", `${uid}_${productId}`, "created"); toast(rt("thanks")); reload();
    });
  } };
}
