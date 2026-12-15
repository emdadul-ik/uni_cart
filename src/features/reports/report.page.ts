import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../../core/firebase";
import { getLang } from "../../core/i18n";
import { S } from "../../core/state";
import { $, banner, esc, reload, toast } from "../../core/ui";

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
  not_found: ["Product not found.", "পণ্য পাওয়া যায়নি।"],
  load_error: ["We could not load this report page. Check your connection and retry.", "রিপোর্ট পেজ লোড করা যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।"],
  order_error: ["Your order history could not be checked. Please retry.", "আপনার অর্ডারের ইতিহাস যাচাই করা যায়নি। আবার চেষ্টা করুন।"],
  retry: ["Try again", "আবার চেষ্টা করুন"],
  details_required: ["Please describe the issue in 1 to 500 characters.", "সমস্যাটি ১ থেকে ৫০০ অক্ষরের মধ্যে লিখুন।"],
  submit_error: ["The report could not be submitted. Please try again.", "রিপোর্ট পাঠানো যায়নি। আবার চেষ্টা করুন।"],
  submit_network: ["Network problem. Check your connection and retry.", "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।"],
  submit_permission: ["This report is not eligible or has already been submitted.", "এই রিপোর্টটি গ্রহণযোগ্য নয় অথবা আগেই পাঠানো হয়েছে।"],
  report_btn: ["Report this product", "এই পণ্য রিপোর্ট করুন"],
  tab: ["Reports", "রিপোর্ট"], dismiss: ["Dismiss", "খারিজ করুন"], remove: ["Remove product", "পণ্য সরান"], warn: ["Warn seller", "সেলারকে সতর্ক করুন"],
  by: ["Reported by", "রিপোর্টকারী"], seller: ["Seller", "সেলার"], note: ["Admin note (optional)", "অ্যাডমিনের নোট (ঐচ্ছিক)"], no_reports: ["No reports.", "কোনো রিপোর্ট নেই।"],
  st_open: ["Open", "খোলা"], st_dismissed: ["Dismissed", "খারিজ"], st_removed: ["Product removed", "পণ্য সরানো হয়েছে"], st_warned: ["Seller warned", "সেলারকে সতর্ক করা হয়েছে"],
};

export const rt = (k: string) => D[k] ? D[k][getLang() === "en" ? 0 : 1] : esc(k);

export type Report = { id: string; productId: string; productName: string; sellerId: string; sellerName: string; reporterId: string; reporterName: string; reason: string; details: string; evidence: string[]; status: string; adminNote?: string };
const REASONS = ["bad", "wrong", "fake", "scam", "other"];

const shrink = (f: File) => new Promise<string>((ok, no) => {
  const reader = new FileReader();
  reader.onerror = () => no(new Error("evidence_file_read_failed"));
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => no(new Error("evidence_image_decode_failed"));
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) { no(new Error("evidence_image_invalid")); return; }
      const scale = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) { no(new Error("evidence_image_processing_failed")); return; }
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        const encoded = canvas.toDataURL("image/jpeg", 0.55);
        if (encoded.length > 450000) { no(new Error("evidence_image_too_large")); return; }
        ok(encoded);
      } catch { no(new Error("evidence_image_processing_failed")); }
    };
    img.src = String(reader.result || "");
  };
  reader.readAsDataURL(f);
});
const message = (text: string, retry = false) => ({
  html: banner(rt("title"), rt("sub"), "bg-red-600") +
    '<section class="mx-auto max-w-xl px-4 py-16 text-center"><p role="alert">' + text + '</p>' +
    (retry ? '<button type="button" id="report-retry" class="btn btn-primary mt-6">' + rt("retry") + '</button>' : '') +
    '<a class="btn btn-ghost mt-6" href="#/unimart">UniMart</a></section>',
  bind() { $("#report-retry")?.addEventListener("click", () => reload()); }
});

export async function reportPage(productId: string) {
  const uid = S.user!.uid;
  let productLoadFailed = false;
  const ps = await getDoc(doc(db, "products", productId)).catch((error) => {
    productLoadFailed = true;
    console.error("Could not load product for report:", error);
    return null;
  });
  if (productLoadFailed) return message(rt("load_error"), true);
  if (!ps?.exists()) return message(rt("not_found"));
  const p = ps.data() as { name: string; sellerId: string; sellerName?: string };

  let previousReportLoadFailed = false;
  const old = await getDoc(doc(db, "reports", uid + "_" + productId)).catch((error) => {
    previousReportLoadFailed = true;
    console.error("Could not check previous product report:", error);
    return null;
  });
  if (previousReportLoadFailed) return message(rt("load_error"), true);
  if (old?.exists()) return message(rt("already") + " <b>" + rt("st_" + (old.data() as Report).status) + "</b>");

  let ordersLoadFailed = false;
  const os = await getDocs(query(collection(db, "orders"), where("customerId", "==", uid))).catch((error) => {
    ordersLoadFailed = true;
    console.error("Could not verify order history for report:", error);
    return null;
  });
  if (ordersLoadFailed) return message(rt("order_error"), true);
  const purchase = os?.docs.find((d) => d.data().status === "delivered" &&
    ((d.data().items || []) as { productId: string }[]).some((i) => i.productId === productId));
  if (!purchase) return message(rt("only_buyers"));
  return { html: `${banner(rt("title"), rt("sub"), "bg-red-600")}<section class="mx-auto max-w-xl px-4 py-8"><form id="rf" class="card grid gap-3"><p class="font-bold">${esc(p.name)}</p>
    <label class="grid gap-1 text-sm font-medium">${rt("reason")}<select id="rr" class="input">${REASONS.map((r) => `<option value="${r}">${rt("r_" + r)}</option>`).join("")}</select></label>
    <label class="grid gap-1 text-sm font-medium">${rt("details")}<textarea id="rd" class="input" rows="4" required maxlength="500"></textarea></label>
    <label class="grid gap-1 text-sm font-medium">${rt("proof")}<input id="ev" type="file" multiple accept="image/jpeg,image/png,image/webp" class="input" required></label>
    <p id="msg" role="alert" aria-live="polite" class="text-sm text-red-600"></p><button id="report-submit" type="submit" class="btn btn-primary bg-red-600 hover:bg-red-700">${rt("send")}</button></form></section>`,
  bind() {
    $<HTMLFormElement>("#rf").addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $("#msg"), button = $<HTMLButtonElement>("#report-submit");
      if (button.disabled) return;
      msg.textContent = "";
      const details = $<HTMLTextAreaElement>("#rd").value.trim();
      const reason = $<HTMLSelectElement>("#rr").value;
      const files = Array.from($<HTMLInputElement>("#ev").files || []);
      if (!details || details.length > 500) { msg.textContent = rt("details_required"); return; }
      if (!REASONS.includes(reason)) { msg.textContent = rt("submit_error"); return; }
      if (files.length < 1 || files.length > 2 || files.some((f) => !/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 3 * 1024 * 1024)) { msg.textContent = rt("bad_img"); return; }
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const evidence = await Promise.all(files.map(shrink));
        await setDoc(doc(db, "reports", uid + "_" + productId), { orderId: purchase.id, productId, productName: p.name, sellerId: p.sellerId, sellerName: p.sellerName || "", reporterId: uid, reporterName: S.profile?.fullName || "",
          reason, details, evidence, status: "open", adminNote: "", createdAt: serverTimestamp() });
        toast(rt("sent")); location.hash = "#/product?id=" + encodeURIComponent(productId);
      } catch (error) {
        console.error("Product report submission failed:", error);
        const code = (error as { code?: string })?.code || "";
        const errorMessage = (error as Error)?.message || "";
        const imageError = errorMessage.startsWith("evidence_image") || errorMessage.startsWith("evidence_file");
        msg.textContent = imageError ? rt("bad_img")
          : code === "permission-denied" || code === "already-exists" ? rt("submit_permission")
            : code === "unavailable" || code === "deadline-exceeded" ? rt("submit_network")
              : rt("submit_error");
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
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
  const r = reports.find((x) => x.id === id);
  if (!r || r.status !== "open" || !["rp-dismiss", "rp-warn", "rp-remove"].includes(act)) {
    throw new Error("report_not_open");
  }
  const status = act === "rp-dismiss" ? "dismissed" : act === "rp-warn" ? "warned" : "removed";
  if (act === "rp-remove") {
    const removeProduct = httpsCallable<
      { productId: string },
      { deleted: boolean; imageDeleted: boolean }
    >(functions, "adminDeleteProduct");
    await removeProduct({ productId: r.productId });
  }
  await updateDoc(doc(db, "reports", id), { status, adminNote: note, updatedBy: S.user!.uid, updatedAt: serverTimestamp() });
  // Trusted Firestore triggers create deduplicated reporter/seller notifications after this status update.
}
