import { addDoc, arrayUnion, collection, deleteDoc, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { S, refresh } from "../../core/state";
import { $, banner, esc, toast } from "../../core/ui";
import { CATS, Product, catLabel, clearCache, img, money } from "./unimart.page";

let editing: Product | null = null;
const COND = ["new", "like_new", "good", "fair"];
const tx = (en: string, bn: string) => (getLang() === "en" ? en : bn);
const ic = (d: string) => `<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  edit: ic(`<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>`),
  trash: ic(`<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>`),
  eye: ic(`<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>`),
  plus: ic(`<path d="M12 5v14M5 12h14"/>`),
};
const shrink = (f: File) => new Promise<string>((ok, no) => {
  const r = new FileReader(); r.onerror = no;
  r.onload = () => { const i = new Image(); i.onerror = no; i.onload = () => {
    const k = Math.min(1, 640 / Math.max(i.width, i.height)), c = document.createElement("canvas");
    c.width = i.width * k; c.height = i.height * k; c.getContext("2d")!.drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", 0.75)); }; i.src = r.result as string; };
  r.readAsDataURL(f);
});

async function upload(f: File): Promise<string> {
  return shrink(f);
}
const reload = () => { clearCache(); refresh(); };

export async function sellerPage() {
  if (!S.profile?.roles.includes("seller")) {
    return { html: `<section class="mx-auto max-w-xl px-4 py-20 text-center"><div class="card p-8 sm:p-10"><span class="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-mart/10 text-mart"><svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1-5h16l1 5"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/></svg></span>
      <p class="mt-5 text-lg font-semibold">${t("seller_only")}</p><button id="bs" class="btn btn-primary btn-lg mt-6">${t("become_seller")}</button></div></section>`,
    bind() { $("#bs").addEventListener("click", async () => { await updateDoc(doc(db, "users", S.user!.uid), { roles: arrayUnion("seller"), updatedAt: serverTimestamp() }); S.profile!.roles.push("seller"); refresh(); }); } };
  }
  const s = await getDocs(query(collection(db, "products"), where("sellerId", "==", S.user!.uid)));
  const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, "id">) }));
  const e = editing, opt = (v: string, l: string, cur?: string) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  const ib = "grid h-9 w-9 place-items-center rounded-lg border border-line text-slate-600 transition hover:border-brand hover:text-brand";
  const rows = list.map((p) => `<div class="card flex flex-wrap items-center gap-3 p-3 sm:p-4">${img(p, "h-16 w-16 shrink-0 rounded-xl object-cover")}<div class="min-w-0 flex-1"><div class="truncate font-semibold">${esc(p.name)}</div><div class="text-sm text-slate-500">${money(p.price)} · ${catLabel(p.category)}</div><span class="badge mt-1 ${p.available ? "badge-green" : "badge-red"}">${t(p.available ? "in_stock" : "out_stock")}</span></div>
    <div class="flex items-center gap-2"><button type="button" role="switch" aria-checked="${p.available}" aria-label="${t("toggle_av")}" title="${t("toggle_av")}" data-tg="${p.id}" class="relative h-6 w-11 shrink-0 rounded-full transition ${p.available ? "bg-deliver" : "bg-slate-300"}"><span class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${p.available ? "translate-x-5" : ""}"></span></button>
      <a href="#/product?id=${p.id}" class="${ib}" aria-label="${tx("View", "দেখুন")}">${I.eye}</a><button type="button" class="${ib}" data-ed="${p.id}" aria-label="${t("edit")}" title="${t("edit")}">${I.edit}</button><button type="button" class="${ib} hover:!border-red-500 hover:!text-red-600" data-dl="${p.id}" aria-label="${t("delete")}" title="${t("delete")}">${I.trash}</button></div></div>`).join("");
  return { html: `${banner(t("my_products"), "")}<section class="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[1fr_400px]"><div><div class="flex items-center justify-between gap-3"><h2 class="flex items-center gap-2 text-xl font-extrabold">${t("my_products")}<span class="badge">${list.length}</span></h2><button type="button" id="go" class="btn btn-primary btn-sm gap-1.5 lg:hidden">${I.plus}${t("add_product")}</button></div>
    <div class="mt-4 grid gap-3">${rows || `<div class="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center text-slate-500">${t("no_my_products")}</div>`}</div></div>
    <form id="pf" class="card grid h-fit gap-3.5 lg:sticky lg:top-28 ${e ? "ring-2 ring-brand/40" : ""}"><h2 class="text-lg font-bold">${t(e ? "edit_product" : "add_product")}</h2>
    <label class="grid gap-1 text-sm font-semibold">${t("p_name")}<input id="pn" class="input" required maxlength="80" value="${esc(e?.name || "")}"></label>
    <div class="grid gap-3.5 sm:grid-cols-2"><label class="grid gap-1 text-sm font-semibold">${t("p_price")}<input id="pp" type="number" min="1" class="input" required value="${e?.price ?? ""}"></label>
    <label class="grid gap-1 text-sm font-semibold">${t("p_cat")}<select id="pc" class="input">${CATS.map((c, i) => opt(c, t("c" + i), e?.category)).join("")}</select></label></div>
    <label class="grid gap-1 text-sm font-semibold">${t("cond")}<select id="pd" class="input">${COND.map((c) => opt(c, t("cn_" + c), e?.condition || "new")).join("")}</select></label>
    <label class="grid gap-1 text-sm font-semibold">${t("desc")}<textarea id="px" class="input" rows="3" maxlength="500">${esc(e?.description || "")}</textarea></label>
    <div class="grid gap-1 text-sm font-semibold"><label for="pi">${t("p_photo")}</label><div id="ipv" class="${e?.imageURL ? "" : "hidden"} overflow-hidden rounded-xl bg-slate-100">${e?.imageURL ? `<img src="${esc(e.imageURL)}" alt="" class="h-40 w-full object-cover">` : ""}</div><input id="pi" type="file" accept="image/jpeg,image/png,image/webp" class="input file:mr-3 file:rounded-lg file:border-0 file:bg-brand/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-brand" ${e ? "" : "required"}></div>
    <p id="msg" role="alert" class="text-sm text-red-600"></p><div class="flex gap-2"><button id="sv" class="btn btn-primary flex-1">${t("save")}</button>${e ? `<button type="button" id="cx" class="btn btn-ghost">${t("cancel")}</button>` : ""}</div></form></section>`,
  bind() {
    document.querySelectorAll<HTMLElement>("[data-tg]").forEach((b) => b.addEventListener("click", async () => { const p = list.find((x) => x.id === b.dataset.tg)!; await updateDoc(doc(db, "products", p.id), { available: !p.available }); reload(); }));
    document.querySelectorAll<HTMLElement>("[data-ed]").forEach((b) => b.addEventListener("click", () => { editing = list.find((x) => x.id === b.dataset.ed)!; refresh(); window.scrollTo(0, 0); }));
    document.querySelectorAll<HTMLElement>("[data-dl]").forEach((b) => b.addEventListener("click", async () => { if (confirm(t("confirm_del"))) { await deleteDoc(doc(db, "products", b.dataset.dl!)); reload(); } }));
    $("#cx")?.addEventListener("click", () => { editing = null; refresh(); });
    $("#go")?.addEventListener("click", () => $("#pf").scrollIntoView({ behavior: "smooth" }));
    $<HTMLInputElement>("#pi").addEventListener("change", (ev) => {
      const f = (ev.target as HTMLInputElement).files?.[0], box = $("#ipv"); if (!f) return;
      box.classList.remove("hidden"); box.innerHTML = `<img src="${URL.createObjectURL(f)}" alt="" class="h-40 w-full object-cover">`;
    });
    $<HTMLFormElement>("#pf").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const file = $<HTMLInputElement>("#pi").files?.[0], msg = $("#msg"), sv = $<HTMLButtonElement>("#sv"); msg.textContent = "";
      if (file && (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 3 * 1024 * 1024)) { msg.textContent = t("bad_img"); return; }
      sv.disabled = true;
      try {
        const imageURL = file ? await upload(file) : editing!.imageURL;
        const data = { name: $<HTMLInputElement>("#pn").value.trim(), price: +$<HTMLInputElement>("#pp").value, category: $<HTMLSelectElement>("#pc").value, condition: $<HTMLSelectElement>("#pd").value,
          description: $<HTMLTextAreaElement>("#px").value.trim(), imageURL, sellerId: S.user!.uid, sellerName: S.profile!.fullName };
        if (editing) await updateDoc(doc(db, "products", editing.id), { ...data, updatedAt: serverTimestamp() });
        else await addDoc(collection(db, "products"), { ...data, available: true, createdAt: serverTimestamp() });
        editing = null; toast(t("save")); reload();
      } catch (er) { msg.textContent = (er as { code?: string }).code || "error"; sv.disabled = false; }
    });
  } };
}
