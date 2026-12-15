import { addDoc, collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { S, refresh } from "../../core/state";
import { addRole } from "../../core/notify";
import { removePublicImage, uploadPublicImage } from "../../core/storage";
import { $, banner, esc, toast } from "../../core/ui";
import { CATS, Product, catLabel, clearCache, img, money } from "./unimart.page";

let editing: Product | null = null;
const COND = ["new", "like_new", "good", "fair"];
const shrink = (file: File) => new Promise<Blob>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error("image_read_failed"));
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => reject(new Error("image_decode_failed"));
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) { reject(new Error("image_invalid")); return; }
      const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) { reject(new Error("image_encode_failed")); return; }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob || blob.size === 0 || blob.size > 3 * 1024 * 1024) reject(new Error("image_encode_failed"));
        else resolve(blob);
      }, "image/jpeg", 0.75);
    };
    image.src = String(reader.result || "");
  };
  reader.readAsDataURL(file);
});
const tx = (en: string, bn: string) => getLang() === "en" ? en : bn;

async function upload(f: File): Promise<string> {
  return uploadPublicImage("products", S.user!.uid, await shrink(f));
}
const reload = () => { clearCache(); refresh(); };

export async function sellerPage() {
  if (!S.profile?.roles.includes("seller")) {
    return { html: `<section class="mx-auto max-w-xl px-4 py-20 text-center"><p class="text-lg">${t("seller_only")}</p><button id="bs" class="btn btn-primary mt-6">${t("become_seller")}</button></section>`,
    bind() { $("#bs").addEventListener("click", async () => {
      const button = $("#bs") as HTMLButtonElement;
      if (button.disabled) return;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const status = await addRole("seller");
        toast(status === "pending" ? t("role_pending") : status === "already-approved" ? t("role_already_approved") : String(status));
        refresh();
      } catch (error) {
        console.error("Could not request seller access:", error);
        toast(error instanceof Error && error.message === "email_verification_required"
          ? t("verify_email_required")
          : tx("Could not submit seller access request. Please try again.", "সেলার হওয়ার অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।"));
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    }); } };
  }
  let s;
  try {
    s = await getDocs(query(collection(db, "products"), where("sellerId", "==", S.user!.uid)));
  } catch (error) {
    console.error("Could not load seller products:", error);
    return {
      html: `${banner(t("my_products"), tx("Manage your listings and stock.", "আপনার পণ্য ও স্টক পরিচালনা করুন।"), "bg-navy")}<section class="mx-auto max-w-xl px-4 py-12"><div class="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900" role="alert"><h2 class="font-extrabold">${tx("Products could not be loaded", "পণ্য লোড করা যায়নি")}</h2><p class="mt-2 text-sm">${tx("Check your connection and try again.", "ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")}</p><button type="button" id="seller-retry" class="btn btn-primary mt-5">${tx("Try again", "আবার চেষ্টা করুন")}</button></div></section>`,
      bind() { $("#seller-retry")?.addEventListener("click", () => reload()); }
    };
  }
  const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, "id">) }));
  const e = editing, opt = (v: string, l: string, cur?: string) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  const rows = list.map((p) => {
    const archived = (p as Product & { archived?: boolean }).archived === true;
    return `<article class="card card-interactive flex flex-wrap items-center gap-4 !p-4">${img(p, "h-20 w-20 rounded-2xl border border-slate-100 bg-slate-50 object-cover")}<div class="min-w-0 flex-1"><div class="font-extrabold text-slate-900">${esc(p.name)}</div><div class="mt-1 text-sm font-bold text-blue-700">${money(p.price)}</div><div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500"><span>${catLabel(p.category)}</span><span>${Number.isInteger(p.stockQty) ? tx("Stock: " + p.stockQty, "স্টক: " + p.stockQty) : tx("Stock not configured", "স্টক সেট করা হয়নি")}</span><span class="rounded-full px-2 py-1 font-semibold ${archived ? "bg-amber-50 text-amber-800" : p.available ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}">${archived ? tx("Archived · order history retained", "আর্কাইভ · অর্ডারের ইতিহাস সংরক্ষিত") : t(p.available ? "in_stock" : "out_stock")}</span></div></div>
      ${archived ? "" : `<div class="flex gap-2 text-sm"><button type="button" class="btn btn-ghost !px-3 !py-2" data-ed="${esc(p.id)}">${t("edit")}</button><button type="button" class="btn btn-ghost !px-3 !py-2 text-red-600" data-dl="${esc(p.id)}">${t("delete")}</button></div>`}
    </article>`;
  }).join("");
  return { html: `<section class="mx-auto max-w-7xl px-5 py-10 sm:px-8"><div class="mb-8"><span class="section-kicker">SELLER STUDIO</span><h1 class="mt-2 text-3xl font-extrabold tracking-tight text-slate-950">${t("my_products")}</h1><p class="mt-2 text-sm text-slate-500">${tx("Manage your listings, pricing and available stock.", "আপনার পণ্য, দাম ও স্টক পরিচালনা করুন।")}</p></div><div class="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_400px]"><div><div class="mb-4 flex items-center justify-between"><h2 class="text-lg font-extrabold text-slate-900">${t("my_products")}</h2><span class="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">${tx(`${list.length} items`, `${list.length}টি পণ্য`)}</span></div><div class="grid gap-4">${rows || `<p class="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">${t("no_my_products")}</p>`}</div></div>
    <form id="pf" class="card grid h-fit gap-4 border-slate-200/70 !p-5 shadow-[0_18px_55px_rgba(15,23,42,.07)] sm:!p-6"><div><span class="section-kicker">PRODUCT EDITOR</span><h2 class="mt-2 text-xl font-extrabold tracking-tight text-slate-950">${t(e ? "edit_product" : "add_product")}</h2><p class="mt-1 text-xs leading-5 text-slate-500">${tx("Add clear details and a good photo to help buyers.", "ক্রেতাদের জন্য পরিষ্কার বিবরণ ও ভালো ছবি যোগ করুন।")}</p></div>
    <label class="grid gap-1 text-sm font-medium">${t("p_name")}<input id="pn" class="input" required maxlength="80" value="${esc(e?.name || "")}"></label>
    <label class="grid gap-1 text-sm font-medium">${t("p_price")}<input id="pp" type="number" min="1" max="1000000000" step="0.01" class="input" required value="${e?.price ?? ""}"></label>
    <label class="grid gap-1 text-sm font-medium">${tx("Stock quantity (enter the actual available quantity)", "স্টকের পরিমাণ (বর্তমানে যতটি আছে লিখুন)")}<input id="ps" type="number" min="0" max="100000" step="1" class="input" required value="${Number.isInteger(e?.stockQty) ? e!.stockQty : ""}"></label>
    <label class="grid gap-1 text-sm font-medium">${t("p_cat")}<select id="pc" class="input">${CATS.map((c, i) => opt(c, t("c" + i), e?.category)).join("")}</select></label>
    <label class="grid gap-1 text-sm font-medium">${t("cond")}<select id="pd" class="input">${COND.map((c) => opt(c, t("cn_" + c), e?.condition || "new")).join("")}</select></label>
    <label class="grid gap-1 text-sm font-medium">${t("desc")}<textarea id="px" class="input" rows="3" maxlength="500">${esc(e?.description || "")}</textarea></label>
    <label class="grid gap-1 text-sm font-medium">${t("p_photo")}<input id="pi" type="file" accept="image/jpeg,image/png,image/webp" class="input" ${e ? "" : "required"}></label>
    <div id="photo-preview-wrap" class="${e?.imageURL ? "" : "hidden"} rounded-2xl border border-slate-200 bg-slate-50 p-3"><div class="mb-2 text-xs font-bold text-slate-500">${tx("IMAGE PREVIEW", "ছবির প্রিভিউ")}</div><img id="photo-preview" src="${e?.imageURL ? esc(e.imageURL) : ""}" alt="Product image preview" class="mx-auto max-h-48 w-full rounded-xl object-contain"><p id="photo-preview-note" class="mt-2 text-center text-xs text-slate-500">${e?.imageURL ? tx("Current product photo. Choose another image to replace it.", "বর্তমান পণ্যের ছবি। পরিবর্তন করতে নতুন ছবি নির্বাচন করুন।") : tx("Selected product photo preview.", "নির্বাচিত পণ্যের ছবির প্রিভিউ।")}</p></div>
    <p id="msg" role="alert" aria-live="polite" class="text-sm text-red-600"></p><div class="flex gap-2"><button class="btn btn-primary flex-1">${t("save")}</button>${e ? `<button type="button" id="cx" class="btn btn-ghost">${t("cancel")}</button>` : ""}</div></form></section>`,
  bind() {
    let previewURL: string | null = null;
    const photoInput = $<HTMLInputElement>("#pi");
    photoInput.addEventListener("change", () => {
      const file = photoInput.files?.[0];
      const msg = $("#msg");
      const wrap = $("#photo-preview-wrap");
      const preview = $<HTMLImageElement>("#photo-preview");
      const note = $("#photo-preview-note");
      if (previewURL) { URL.revokeObjectURL(previewURL); previewURL = null; }
      if (!file) {
        if (editing?.imageURL) { preview.src = editing.imageURL; wrap.classList.remove("hidden"); note.textContent = tx("Current product photo. Choose another image to replace it.", "বর্তমান পণ্যের ছবি। পরিবর্তন করতে নতুন ছবি নির্বাচন করুন।"); }
        else wrap.classList.add("hidden");
        return;
      }
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 3 * 1024 * 1024) {
        photoInput.value = "";
        msg.textContent = t("bad_img");
        if (editing?.imageURL) { preview.src = editing.imageURL; wrap.classList.remove("hidden"); }
        else wrap.classList.add("hidden");
        return;
      }
      previewURL = URL.createObjectURL(file);
      preview.onerror = () => {
        msg.textContent = tx("This image could not be previewed. Choose another file.", "ছবিটি প্রিভিউ করা যায়নি। অন্য ছবি দিন।");
        photoInput.value = "";
        if (previewURL) { URL.revokeObjectURL(previewURL); previewURL = null; }
        if (editing?.imageURL) { preview.src = editing.imageURL; wrap.classList.remove("hidden"); }
        else wrap.classList.add("hidden");
        preview.onerror = null;
      };
      preview.src = previewURL;
      note.textContent = `${file.name} · ${(file.size / 1024).toFixed(0)} KB`;
      wrap.classList.remove("hidden");
      msg.textContent = "";
    });
    document.querySelectorAll<HTMLElement>("[data-ed]").forEach((b) => b.addEventListener("click", () => { if (previewURL) { URL.revokeObjectURL(previewURL); previewURL = null; } editing = list.find((x) => x.id === b.dataset.ed)!; refresh(); window.scrollTo(0, 0); }));
    document.querySelectorAll<HTMLButtonElement>("[data-dl]").forEach((button) => button.addEventListener("click", async () => {
      if (button.disabled || !confirm(t("confirm_del"))) return;
      const product = list.find((item) => item.id === button.dataset.dl);
      if (!product) { toast(tx("Product not found. Refresh and try again.", "পণ্যটি পাওয়া যায়নি। রিফ্রেশ করে আবার চেষ্টা করুন।")); return; }
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const removeSellerProduct = httpsCallable<
          { productId: string },
          { deleted: boolean; archived: boolean; imageDeleted: boolean }
        >(functions, "deleteSellerProduct");
        const result = await removeSellerProduct({ productId: product.id });
        if (result.data.archived) {
          toast(getLang() === "bn"
            ? "আগের অর্ডার সংরক্ষণের জন্য পণ্যটি আর্কাইভ করা হয়েছে; ছবি ও অর্ডারের ইতিহাস অক্ষত আছে।"
            : "Product archived to preserve previous orders and photos.");
        } else if (!result.data.imageDeleted) {
          toast(getLang() === "bn"
            ? "পণ্য মুছে ফেলা হয়েছে, তবে ছবিটি Storage থেকে সরানো যায়নি।"
            : "Product deleted, but its image could not be cleaned up.");
        } else {
          toast(getLang() === "bn" ? "পণ্যটি মুছে ফেলা হয়েছে।" : "Product deleted successfully.");
        }
        reload();
      } catch (error) {
        console.error("Could not remove seller product:", error);
        const code = (error as { code?: string })?.code || "";
        toast(code === "permission-denied"
          ? getLang() === "bn" ? "শুধু নিজের অনুমোদিত পণ্য মুছতে পারবেন।" : "You can only remove your own approved seller products."
          : code === "unavailable" || code === "deadline-exceeded"
            ? getLang() === "bn" ? "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।" : "Network problem. Check your connection and retry."
            : getLang() === "bn" ? "পণ্যটি সরানো যায়নি। আবার চেষ্টা করুন।" : "Could not remove the product. Please try again.");
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    }));
    $("#cx")?.addEventListener("click", () => { if (previewURL) { URL.revokeObjectURL(previewURL); previewURL = null; } editing = null; refresh(); });
    $<HTMLFormElement>("#pf").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget as HTMLFormElement;
      const file = $<HTMLInputElement>("#pi").files?.[0];
      const msg = $("#msg");
      const submit = form.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])');
      msg.textContent = "";
      if (submit?.disabled) return;

      const name = $<HTMLInputElement>("#pn").value.trim();
      const description = $<HTMLTextAreaElement>("#px").value.trim();
      const category = $<HTMLSelectElement>("#pc").value;
      const condition = $<HTMLSelectElement>("#pd").value;
      const stockQty = Number($<HTMLInputElement>("#ps").value);
      const price = Number($<HTMLInputElement>("#pp").value);
      const fail = (message: string) => { msg.textContent = message; };

      if (!name || name.length > 80) { fail(tx("Product name is required (maximum 80 characters).", "পণ্যের নাম দিতে হবে (সর্বোচ্চ ৮০ অক্ষর)।")); return; }
      if (!Number.isFinite(price) || price <= 0 || price > 1000000000) { fail(tx("Enter a valid price greater than 0.", "০-এর বেশি সঠিক দাম লিখুন।")); return; }
      if (!Number.isInteger(stockQty) || stockQty < 0 || stockQty > 100000) { fail(tx("Enter a whole stock quantity between 0 and 100,000.", "০ থেকে ১,০০,০০০-এর মধ্যে পূর্ণসংখ্যা স্টক লিখুন।")); return; }
      if (!(CATS as readonly string[]).includes(category)) { fail(tx("Please select a valid product category.", "সঠিক পণ্যের ক্যাটাগরি নির্বাচন করুন।")); return; }
      if (!COND.includes(condition)) { fail(tx("Please select a valid product condition.", "পণ্যের সঠিক অবস্থা নির্বাচন করুন।")); return; }
      if (description.length > 500) { fail(tx("Description must be 500 characters or fewer.", "বিবরণ সর্বোচ্চ ৫০০ অক্ষরের হতে পারবে।")); return; }
      if (!editing && !file) { fail(t("bad_img")); return; }
      if (file && (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 3 * 1024 * 1024)) { fail(t("bad_img")); return; }

      let pendingImageURL: string | undefined;
      let productSaved = false;
      if (submit) { submit.disabled = true; submit.setAttribute("aria-busy", "true"); }
      try {
        const oldImageURL = editing?.imageURL;
        const imageURL = file ? await upload(file) : editing!.imageURL;
        if (file) pendingImageURL = imageURL;
        const data = { name, price, stockQty, available: stockQty > 0, category, condition,
          description, imageURL, sellerId: S.user!.uid, sellerName: S.profile!.fullName };
        if (editing) await updateDoc(doc(db, "products", editing.id), { ...data, updatedAt: serverTimestamp() });
        else await addDoc(collection(db, "products"), { ...data, createdAt: serverTimestamp() });
        productSaved = true;
        if (file && oldImageURL && editing) {
          try {
            const sellerOrders = await getDocs(query(collection(db, "orders"), where("sellerId", "==", S.user!.uid)));
            const imageUsedInHistory = sellerOrders.docs.some((order) => {
              const items = order.data().items;
              return Array.isArray(items) && items.some((item: { productId?: string; imageURL?: string }) =>
                item?.productId === editing!.id && item?.imageURL === oldImageURL
              );
            });
            if (!imageUsedInHistory) await removePublicImage(oldImageURL);
          } catch (cleanupError) {
            // Keep the previous image if history cannot be checked; an order may still reference it.
            console.warn("Preserved previous product image because order history could not be checked:", cleanupError);
            toast(tx("Product saved; previous order photos were kept safely.", "পণ্য সংরক্ষিত হয়েছে; আগের অর্ডারের ছবি নিরাপদে রাখা হয়েছে।"));
          }
        }
        pendingImageURL = undefined;
        if (previewURL) { URL.revokeObjectURL(previewURL); previewURL = null; }
        editing = null; toast(t("save")); reload();
      } catch (er) {
        if (pendingImageURL && !productSaved) {
          try { await removePublicImage(pendingImageURL); } catch { /* Preserve the original save error. */ }
        }
        const code = (er as { code?: string }).code || "";
        msg.textContent = code === "permission-denied"
          ? tx("Save blocked by permissions. Confirm your seller role is approved and your profile is current.", "অনুমতি না থাকায় সংরক্ষণ করা যায়নি। সেলার রোল অনুমোদিত এবং প্রোফাইল সঠিক কি না দেখুন।")
          : code === "storage/unauthorized"
            ? tx("Image upload was blocked by Storage permissions.", "Storage অনুমতির কারণে ছবি আপলোড করা যায়নি।")
            : code === "storage/quota-exceeded" || code === "storage/retry-limit-exceeded" || code === "unavailable"
              ? tx("Image upload could not finish. Check your connection and try again.", "ছবি আপলোড সম্পন্ন হয়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")
              : code === "invalid_image" || (er instanceof Error && er.message.startsWith("image_"))
                ? tx("The image could not be processed. Choose another JPG, PNG or WebP file.", "ছবিটি প্রসেস করা যায়নি। অন্য JPG, PNG বা WebP ছবি দিন।")
                : tx("Could not save this product. Please try again.", "পণ্য সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।");
        if (submit) { submit.disabled = false; submit.removeAttribute("aria-busy"); }
      }
    });
  } };
}
