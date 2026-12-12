import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../../core/firebase";
import { getLang } from "../../core/i18n";
import { S } from "../../core/state";
import { $, banner, esc, toast } from "../../core/ui";
import { notify } from "../../core/notify";

const D: Record<string, [string, string]> = {
  title: ["Report a product", "পণ্য রিপোর্ট করুন"],
  sub: ["Tell us what went wrong and add a photo as proof. Only admins can see your report.", "কী সমস্যা হয়েছে জানান এবং প্রমাণ হিসেবে ছবি দিন। শুধু অ্যাডমিন আপনার রিপোর্ট দেখতে পাবে।"],
  reason: ["Reason", "কারণ"], r_bad: ["Bad quality", "খারাপ মান"], r_wrong: ["Not as described / wrong item", "বিবরণের সঙ্গে মেলে না / ভুল পণ্য"],
  r_fake: ["Fake or counterfeit", "নকল পণ্য"], r_scam: ["Scam or fraud", "প্রতারণা"], r_other: ["Other", "অন্যান্য"],
  details: ["What happened?", "কী ঘটেছে?"], proof: ["Proof photos (1 to 2)", "প্রমাণের ছবি (১ থেকে ২টি)"], send: ["Send report", "রিপোর্ট পাঠান"],
  only_buyers: ["Only buyers who ordered this product can report it.", "শুধু যারা এই পণ্য অর্ডার করেছেন তারাই রিপোর্ট করতে পারবেন।"],
  already: ["You already reported this product. Status:", "আপনি এই পণ্য আগেই রিপোর্ট করেছেন। অবস্থা:"],
  sent: ["Report sent. An admin will review it.", "রিপোর্ট পাঠানো হয়েছে। অ্যাডমিন দেখবেন।"],
  bad_img: ["Add 1 to 2 JPG, PNG or WebP photos, each under 3 MB.", "১ থেকে ২টি JPG, PNG বা WebP ছবি দিন, প্রতিটি ৩ এমবির কম।"],
  not_found: ["Product not found.", "পণ্য পাওয়া যায়নি।"], report_btn: ["Report this product", "এই পণ্য রিপোর্ট করুন"],
  tab: ["Reports", "রিপোর্ট"], dismiss: ["Dismiss", "খারিজ করুন"], remove: ["Remove product", "পণ্য সরান"], warn: ["Warn seller", "সেলারকে সতর্ক করুন"],
  by: ["Reported by", "রিপোর্টকারী"], seller: ["Seller", "সেলার"], note: ["Admin note (optional)", "অ্যাডমিনের নোট (ঐচ্ছিক)"], no_reports: ["No reports.", "কোনো রিপোর্ট নেই।"],
  st_open: ["Open", "খোলা"], st_dismissed: ["Dismissed", "খারিজ"], st_removed: ["Product removed", "পণ্য সরানো হয়েছে"], st_warned: ["Seller warned", "সেলারকে সতর্ক করা হয়েছে"],
};

export const rt = (k: string) => D[k] ? D[k][getLang() === "en" ? 0 : 1] : esc(k);

export type Report = { id: string; productId: string; productName: string; sellerId: string; sellerName: string; reporterId: string; reporterName: string; reason: string; details: string; evidence: string[]; status: string; adminNote?: string };
const REASONS = ["bad", "wrong", "fake", "scam", "other"];

const shrink = (f: File) => new Promise<string>((ok, no) => {
  const r = new FileReader(); r.onerror = no;
  r.onload = () => { const i = new Image(); i.onerror = no; i.onload = () => {
    const k = Math.min(1, 600 / Math.max(i.width, i.height)), c = document.createElement("canvas");
    c.width = i.width * k; c.height = i.height * k; c.getContext("2d")!.drawImage(i, 0, 0, c.width, c.height);
    const encoded = c.toDataURL("image/jpeg", 0.55);
    if (encoded.length > 450000) { no(new Error("evidence_image_too_large")); return; }
    ok(encoded); }; i.src = r.result as string; };
  r.readAsDataURL(f);
});
const message = (text: string) => ({ html: `${banner(rt("title"), rt("sub"), "bg-red-600")}<section class="mx-auto max-w-xl px-4 py-16 text-center"><p>${text}</p><a class="btn btn-primary mt-6" href="#/unimart">UniMart</a></section>` });

export async function reportPage(productId: string) {
  const uid = S.user!.uid;
  const ps = await getDoc(doc(db, "products", productId)).catch(() => null);
  if (!ps || !ps.exists()) return message(rt("not_found"));
  const p = ps.data() as { name: string; sellerId: string; sellerName?: string };

  const old = await getDoc(doc(db, "reports", `${uid}_${productId}`)).catch(() => null);
  if (old?.exists()) return message(`${rt("already")} <b>${rt("st_" + (old.data() as Report).status)}</b>`);

  const os = await getDocs(query(collection(db, "orders"), where("customerId", "==", uid))).catch(() => null);
  const purchase = os?.docs.find((d) => d.data().status === "delivered" &&
    ((d.data().items || []) as { productId: string }[]).some((i) => i.productId === productId));
  if (!purchase) return message(rt("only_buyers"));
  return { html: `${banner(rt("title"), rt("sub"), "bg-red-600")}<section class="mx-auto max-w-xl px-4 py-8"><form id="rf" class="card grid gap-3"><p class="font-bold">${esc(p.name)}</p>
    <label class="grid gap-1 text-sm font-medium">${rt("reason")}<select id="rr" class="input">${REASONS.map((r) => `<option value="${r}">${rt("r_" + r)}</option>`).join("")}</select></label>
    <label class="grid gap-1 text-sm font-medium">${rt("details")}<textarea id="rd" class="input" rows="4" required maxlength="500"></textarea></label>
    <label class="grid gap-1 text-sm font-medium">${rt("proof")}<input id="ev" type="file" multiple accept="image/jpeg,image/png,image/webp" class="input" required></label>
    <p id="msg" role="alert" class="text-sm text-red-600"></p><button class="btn btn-primary bg-red-600 hover:bg-red-700">${rt("send")}</button></form></section>`,
  bind() {
    $<HTMLFormElement>("#rf").addEventListener("submit", async (e) => {
      e.preventDefault(); const msg = $("#msg"); msg.textContent = "";
      const files = Array.from($<HTMLInputElement>("#ev").files || []);
      if (files.length < 1 || files.length > 2 || files.some((f) => !/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 3 * 1024 * 1024)) { msg.textContent = rt("bad_img"); return; }
      try {
        const evidence = await Promise.all(files.map(shrink));
        await setDoc(doc(db, "reports", `${uid}_${productId}`), { orderId: purchase.id, productId, productName: p.name, sellerId: p.sellerId, sellerName: p.sellerName || "", reporterId: uid, reporterName: S.profile?.fullName || "",
          reason: $<HTMLSelectElement>("#rr").value, details: $<HTMLTextAreaElement>("#rd").value.trim(), evidence, status: "open", adminNote: "", createdAt: serverTimestamp() });
        toast(rt("sent")); location.hash = `#/product?id=${encodeURIComponent(productId)}`;
      } catch (er) { msg.textContent = (er as { code?: string }).code || "error"; }
    });
  } };
}

export const reportRow = (r: Report) => `<div class="card"><div class="flex flex-wrap items-center justify-between gap-2"><b>${esc(r.productName)}</b><span class="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">${rt("st_" + r.status)}</span></div>
  <p class="mt-1 text-sm text-slate-500">${rt("seller")}: ${esc(r.sellerName)} · ${rt("by")}: ${esc(r.reporterName)}</p>
  <p class="mt-2 font-semibold">${rt("r_" + r.reason)}</p><p class="whitespace-pre-line text-slate-700">${esc(r.details)}</p>
  <div class="mt-3 flex flex-wrap gap-2">${(r.evidence || []).map((src) => `<img src="${esc(src)}" alt="" class="h-40 w-40 rounded-lg object-cover">`).join("")}</div>
  ${r.status === "open" ? `<input data-note="${esc(r.id)}" class="input mt-3" maxlength="200" placeholder="${rt("note")}"><div class="mt-3 flex flex-wrap gap-2">
    <button class="btn btn-ghost !py-1.5 text-sm" data-act="rp-dismiss" data-id="${esc(r.id)}">${rt("dismiss")}</button><button class="btn btn-ghost !py-1.5 text-sm" data-act="rp-warn" data-id="${r.id}">${rt("warn")}</button>
    <button class="btn btn-primary bg-red-600 !py-1.5 text-sm hover:bg-red-700" data-act="rp-remove" data-id="${esc(r.id)}">${rt("remove")}</button></div>` : r.adminNote ? `<p class="mt-2 text-sm text-slate-500">${esc(r.adminNote)}</p>` : ""}</div>`;

export async function adminReportAction(act: string, id: string, reports: Report[], note: string) {
  const r = reports.find((x) => x.id === id); if (!r) return;
  const status = act === "rp-dismiss" ? "dismissed" : act === "rp-warn" ? "warned" : "removed";
  if (act === "rp-remove") {
    const removeProduct = httpsCallable<
      { productId: string },
      { deleted: boolean; imageDeleted: boolean }
    >(functions, "adminDeleteProduct");
    await removeProduct({ productId: r.productId });
  }
  await updateDoc(doc(db, "reports", id), { status, adminNote: note, updatedBy: S.user!.uid, updatedAt: serverTimestamp() });
  const outcome = { dismissed: "no action was needed", warned: "the seller was warned", removed: "the product was removed" }[status];
  const outcomeBn = { dismissed: "কোনো পদক্ষেপের দরকার হয়নি", warned: "সেলারকে সতর্ক করা হয়েছে", removed: "পণ্যটি সরানো হয়েছে" }[status];
  notify(r.reporterId, `Your report about "${r.productName}" was reviewed: ${outcome}.`, `"${r.productName}" নিয়ে আপনার রিপোর্ট দেখা হয়েছে: ${outcomeBn}।`, "report", id, status);
  if (act === "rp-warn") notify(r.sellerId, `A report about your product "${r.productName}" was reviewed by an admin. Please follow the marketplace rules.`, `আপনার "${r.productName}" পণ্য নিয়ে একটি রিপোর্ট অ্যাডমিন দেখেছেন। অনুগ্রহ করে মার্কেটপ্লেসের নিয়ম মেনে চলুন।`, "report", id, status);
  if (act === "rp-remove") notify(r.sellerId, `Your product "${r.productName}" was removed after a report.`, `রিপোর্টের পর আপনার "${r.productName}" পণ্যটি সরানো হয়েছে।`, "report", id, status);
}
