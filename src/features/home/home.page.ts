import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../core/firebase";
import { t } from "../../core/i18n";
import { image } from "../../core/images";

import { esc } from "../../core/ui";

const HERO_IMAGE = "hero";
const ABOUT_IMAGE = "about";
const SERVICE_IMAGES = { mart: "mart-hero", task: "task-hero", delivery: "delivery-hero" };

const pic = (k?: string) => { const u = k && image(k); return u ? `<img src="${u}" alt="" class="mb-4 aspect-video w-full rounded-xl object-cover" loading="lazy">` : ""; };
const ico = {
  cart: '<svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 8H6"/></svg>',
  task: '<svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M9 14l2 2 4-4"/></svg>',
  truck: '<svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 6h11v10H2zM13 10h4l3 3v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/></svg>',
};
type P = { name: string; price: number; category: string; imageURL?: string; available?: boolean };

async function featured(): Promise<P[]> {
  try { const s = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(8))); return s.docs.map((d) => d.data() as P).filter((p) => p.available !== false).slice(0, 4); } catch { return []; }
}
const svc = (href: string, color: string, icon: string, title: string, desc: string, cta: string, name: string, imgKey?: string) =>
  `<a href="#/${href}" class="group card transition hover:-translate-y-1 hover:shadow-md">${pic(imgKey)}<div class="grid h-12 w-12 place-items-center rounded-xl text-white" style="background:${color}">${icon}</div>
  <div class="mt-4 text-sm font-semibold" style="color:${color}">${name}</div><h3 class="mt-1 text-xl font-bold">${t(title)}</h3><p class="mt-2 text-slate-600">${t(desc)}</p>
  <span class="mt-4 inline-block font-semibold" style="color:${color}">${t(cta)} →</span></a>`;
const list = (keys: string[]) => keys.map((k) => `<li class="flex gap-2"><span class="text-deliver">✓</span>${t(k)}</li>`).join("");

export async function homePage() {
  const ps = await featured();
  const prods = ps.length
    ? ps.map((p) => `<div class="card !p-3">${p.imageURL ? `<img src="${esc(p.imageURL)}" alt="${esc(p.name)}" class="aspect-[4/3] w-full rounded-xl object-cover" loading="lazy">` : '<div class="aspect-[4/3] rounded-xl bg-slate-100"></div>'}
      <div class="mt-3 text-xs font-semibold text-mart">${esc(p.category || "")}</div><div class="font-semibold">${esc(p.name)}</div><div class="text-lg font-extrabold">৳${typeof p.price === "number" && Number.isFinite(p.price) ? p.price : 0}</div></div>`).join("")
    : `<p class="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">${t("feat_empty")}</p>`;
    return { html: `
  <section class="bg-navy text-white"><div class="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
    <div><h1 class="text-4xl font-extrabold leading-tight md:text-5xl">${t("hero_title")}</h1><p class="mt-4 max-w-xl text-lg text-slate-300">${t("hero_sub")}</p>
    <div class="mt-8 flex flex-wrap gap-3"><a href="#/services" class="btn bg-white text-navy hover:bg-slate-100">${t("explore_services")}</a><a href="#/signup" class="btn border border-white/40 text-white hover:bg-white/10">${t("get_started")}</a></div></div>
    ${image(HERO_IMAGE) ? `<img src="${image(HERO_IMAGE)}" alt="UniCart" class="h-72 w-full rounded-2xl object-cover md:h-96">` : ""}<div class="grid grid-cols-3 gap-3 ${image(HERO_IMAGE) ? "hidden" : ""}" aria-hidden="true"><div class="col-span-2 rounded-2xl bg-mart p-6">${ico.cart}<div class="mt-8 text-lg font-bold">UniMart</div></div><div class="rounded-2xl bg-task p-6">${ico.task}<div class="mt-8 font-bold">UniTask</div></div><div class="rounded-2xl bg-deliver p-6">${ico.truck}<div class="mt-8 font-bold">UniDelivery</div></div><div class="col-span-2 rounded-2xl bg-white/10 p-6 text-sm text-slate-200">City University</div></div></div></section>
  <section class="mx-auto max-w-6xl px-4 py-14"><div class="grid gap-5 md:grid-cols-3">
    ${svc("unimart", "#2563EB", ico.cart, "mart_t", "mart_d", "mart_c", "UniMart", SERVICE_IMAGES.mart)}${svc("unitask", "#7C3AED", ico.task, "task_t", "task_d", "task_c", "UniTask", SERVICE_IMAGES.task)}${svc("unidelivery", "#16A34A", ico.truck, "del_t", "del_d", "del_c", "UniDelivery", SERVICE_IMAGES.delivery)}</div></section>
  <section class="mx-auto max-w-6xl px-4 py-6"><h2 class="text-2xl font-bold">${t("how_t")}</h2><ol class="mt-5 grid gap-4 md:grid-cols-3">
    ${["how1", "how2", "how3"].map((k, i) => `<li class="card flex items-center gap-4"><span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand font-bold text-white">${i + 1}</span><b>${t(k)}</b></li>`).join("")}</ol></section>
  <section class="mx-auto max-w-6xl px-4 py-10"><h2 class="text-2xl font-bold">${t("why_t")}</h2><ul class="mt-5 grid gap-3 md:grid-cols-2">${list(["why1", "why2", "why3", "why4", "why5"])}</ul></section>
  <section class="mx-auto max-w-6xl px-4 py-10"><div class="flex items-center justify-between"><h2 class="text-2xl font-bold">${t("feat_t")}</h2><a href="#/unimart" class="font-semibold text-brand">UniMart →</a></div><div class="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">${prods}</div></section>
  <section class="mx-auto max-w-6xl px-4 py-10"><h2 class="text-2xl font-bold">${t("pop_t")}</h2><div class="mt-5 flex flex-wrap gap-2">${["pop1", "pop2", "pop3", "pop4", "pop5", "pop6"].map((k) => `<span class="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium">${t(k)}</span>`).join("")}</div></section>
  <section class="mx-auto max-w-6xl px-4 py-10"><h2 class="text-2xl font-bold">${t("about_t")}</h2><p class="mt-3 max-w-3xl text-slate-600">${t("about_d")}</p>${image(ABOUT_IMAGE) ? `<img src="${image(ABOUT_IMAGE)}" alt="" class="mt-5 h-64 w-full rounded-2xl object-cover" loading="lazy">` : ""}
    <div class="mt-6 grid gap-4 md:grid-cols-2"><div class="card"><b>${t("mission_t")}</b><p class="mt-2 text-slate-600">${t("mission_d")}</p></div><div class="card"><b>${t("vision_t")}</b><p class="mt-2 text-slate-600">${t("vision_d")}</p></div></div></section>` };
}
