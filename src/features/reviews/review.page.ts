import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang } from "../../core/i18n";
import { S } from "../../core/state";
import { $, esc, reload } from "../../core/ui";

const D: Record<string, [string, string]> = {
  title: ["Reviews", "রিভিউ"], none: ["No reviews yet.", "এখনো কোনো রিভিউ নেই।"], of: ["out of 5", "৫ এর মধ্যে"], count: ["reviews", "টি রিভিউ"],
  write: ["Write a review", "রিভিউ লিখুন"], rating: ["Rating", "রেটিং"], comment: ["Your comment", "আপনার মন্তব্য"], send: ["Post review", "রিভিউ দিন"],
  only: ["Only buyers who ordered this product can review it.", "শুধু যারা এই পণ্য অর্ডার করেছেন তারাই রিভিউ দিতে পারবেন।"],
  done: ["You already reviewed this product. Thank you!", "আপনি এই পণ্যের রিভিউ দিয়েছেন। ধন্যবাদ!"], login: ["Log in to see your review options.", "রিভিউ দিতে লগইন করুন।"],
  after_delivery: ["You can review this product after its order is delivered. Open My Orders to rate it and add a photo.", "অর্ডারটি ডেলিভারি হওয়ার পর My Orders থেকে রেটিং ও ছবি দিয়ে রিভিউ দিতে পারবেন।"],
  my_orders: ["Open My Orders", "আমার অর্ডার দেখুন"], load_error: ["Reviews could not be loaded. Please retry.", "রিভিউ লোড করা যায়নি। আবার চেষ্টা করুন।"], retry: ["Try again", "আবার চেষ্টা করুন"],
};
const rt = (k: string) => (D[k] ? D[k][getLang() === "en" ? 0 : 1] : esc(k));
type Review = { productId: string; sellerId: string; rating: number; comment: string; image?: string; reviewerId: string; reviewerName: string; createdAt?: { seconds: number } };
const stars = (n: number) => { const rating = Math.max(0, Math.min(5, Math.trunc(Number(n) || 0))); return "★".repeat(rating) + "☆".repeat(5 - rating); };

export async function reviewsBlock(productId: string, sellerId: string) {
  let loadFailed = false;
  const snap = await getDocs(query(collection(db, "reviews"), where("productId", "==", productId))).catch((error) => {
    loadFailed = true;
    console.error("Could not load product reviews:", error);
    return null;
  });
  const list = (snap?.docs.map((d) => d.data() as Review) ?? []).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const avg = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;
  const uid = S.user?.uid;
  let form = "";
  if (!uid) form = '<p class="text-slate-500">' + rt("login") + '</p>';
  else if (uid !== sellerId) {
    if (list.some((r) => r.reviewerId === uid)) form = '<p class="font-semibold text-deliver">' + rt("done") + '</p>';
    else form = '<div class="mt-4 flex flex-col gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 sm:flex-row sm:items-center sm:justify-between"><p class="max-w-xl text-sm leading-6 text-slate-600">' + rt("after_delivery") + '</p><a class="btn btn-primary shrink-0" href="#/orders">' + rt("my_orders") + '</a></div>';
  }
  const html = '<div class="mt-10"><div class="flex flex-wrap items-baseline gap-3"><h2 class="text-xl font-bold">' + rt("title") + '</h2>' +
    (list.length ? '<span class="text-lg text-amber-500" aria-hidden="true">' + stars(Math.round(avg)) + '</span><span class="text-sm text-slate-500">' + avg.toFixed(1) + ' ' + rt("of") + ' · ' + list.length + ' ' + rt("count") + '</span>' : '') +
    '</div>' +
    (loadFailed
      ? '<div class="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">' + rt("load_error") + ' <button type="button" id="reviews-retry" class="ml-2 font-bold underline">' + rt("retry") + '</button></div>'
      : '<div class="mt-4 grid gap-3">' + (list.map((r) => '<div class="card !p-3"><div class="flex items-center justify-between"><b>' + esc(r.reviewerName || "") + '</b><span class="text-amber-500" aria-label="' + r.rating + ' / 5">' + stars(r.rating) + '</span></div><p class="mt-1 text-slate-700">' + esc(r.comment) + '</p>' + (r.image ? '<img src="' + esc(r.image) + '" alt="Customer review photo" loading="lazy" class="mt-3 max-h-64 w-auto rounded-xl border border-slate-200 object-cover">' : '') + '</div>').join("") || '<p class="text-slate-500">' + rt("none") + '</p>') + '</div>') +
    form + '</div>';
  return { html, bind() { $("#reviews-retry")?.addEventListener("click", () => reload()); } };
}
