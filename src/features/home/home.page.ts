import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../core/firebase";
import { t } from "../../core/i18n";
import { image } from "../../core/images";
import { esc } from "../../core/ui";

const HERO_IMAGE = "hero";
const ABOUT_IMAGE = "about";
const SERVICE_IMAGES = { mart: "mart-hero", task: "task-hero", delivery: "delivery-hero" };

const ico = {
  cart: '<svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 8H6"/></svg>',
  task: '<svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M9 14l2 2 4-4"/></svg>',
  truck: '<svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 6h11v10H2zM13 10h4l3 3v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/></svg>',
};
type P = { name: string; price: number; category: string; imageURL?: string; available?: boolean };

async function featured(): Promise<P[]> {
  try {
    const s = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(8)));
    return s.docs.map((d) => d.data() as P).filter((p) => p.available !== false).slice(0, 4);
  } catch { return []; }
}

const service = (href: string, color: string, icon: string, title: string, desc: string, cta: string, name: string, imgKey: string) => {
  const photo = image(imgKey);
  return `<a href="#/${href}" class="group relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_10px_35px_rgba(15,23,42,.045)] transition duration-300 hover:-translate-y-1.5 hover:shadow-[0_20px_45px_rgba(15,23,42,.10)] sm:p-6">
    ${photo ? `<div class="mb-5 overflow-hidden rounded-2xl bg-slate-100"><img src="${photo}" alt="" class="aspect-[16/9] w-full object-cover transition duration-500 group-hover:scale-[1.04]" loading="lazy"></div>` : `<div class="mb-5 flex aspect-[16/9] items-center justify-center overflow-hidden rounded-2xl" style="background:linear-gradient(135deg,${color}18,${color}08)"><div class="grid h-20 w-20 place-items-center rounded-3xl text-white shadow-lg" style="background:${color}">${icon}</div></div>`}
    <div class="flex items-center justify-between gap-3"><span class="text-xs font-extrabold uppercase tracking-[.16em]" style="color:${color}">${name}</span><span class="grid h-10 w-10 place-items-center rounded-xl transition group-hover:translate-x-1" style="background:${color}12;color:${color}">${icon}</span></div>
    <h3 class="mt-3 text-xl font-extrabold tracking-tight text-slate-900">${t(title)}</h3><p class="mt-2 min-h-12 text-sm leading-6 text-slate-500">${t(desc)}</p>
    <span class="mt-5 inline-flex items-center gap-2 text-sm font-bold" style="color:${color}">${t(cta)} <span class="transition group-hover:translate-x-1">→</span></span>
  </a>`;
};
const list = (keys: string[]) => keys.map((k) => `<li class="flex items-start gap-3 text-sm leading-6 text-slate-600"><span class="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-600">✓</span><span>${t(k)}</span></li>`).join("");

export async function homePage() {
  const ps = await featured();
  const prods = ps.length
    ? ps.map((p) => `<article class="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3 transition hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/5">${p.imageURL ? `<img src="${esc(p.imageURL)}" alt="${esc(p.name)}" class="aspect-[4/3] w-full rounded-xl bg-slate-50 object-cover" loading="lazy">` : '<div class="aspect-[4/3] rounded-xl bg-gradient-to-br from-slate-100 to-slate-50"></div>'}
      <div class="px-1 pb-1 pt-3"><div class="text-[11px] font-bold uppercase tracking-wider text-brand">${esc(p.category || "")}</div><div class="mt-1 line-clamp-2 min-h-10 text-sm font-bold text-slate-800">${esc(p.name)}</div><div class="mt-2 text-lg font-extrabold text-slate-950">৳${typeof p.price === "number" && Number.isFinite(p.price) ? p.price : 0}</div></div></article>`).join("")
    : `<p class="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">${t("feat_empty")}</p>`;

  return { html: `
  <section class="relative isolate overflow-hidden bg-[#101d3a] text-white">
    <div class="soft-grid absolute inset-0 -z-10 opacity-60"></div><div class="absolute -right-32 -top-40 -z-10 h-[28rem] w-[28rem] rounded-full bg-blue-500/20 blur-3xl"></div><div class="absolute -bottom-48 left-1/4 -z-10 h-96 w-96 rounded-full bg-violet-500/15 blur-3xl"></div>
    <div class="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 md:grid-cols-[1.05fr_.95fr] md:py-24 lg:gap-16">
      <div class="relative z-10">
        <div class="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.08] px-4 py-2 text-xs font-semibold tracking-wide text-blue-100"><span class="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_#34d399]"></span> CITY UNIVERSITY • CAMPUS SERVICES</div>
        <h1 class="max-w-2xl text-balance text-4xl font-extrabold leading-[1.12] tracking-tight sm:text-5xl lg:text-6xl">${t("hero_title")}</h1>
        <p class="mt-6 max-w-xl text-base leading-8 text-slate-300 sm:text-lg">${t("hero_sub")}</p>
        <div class="mt-8 flex flex-wrap gap-3"><a href="#/services" class="btn bg-white text-slate-950 shadow-xl shadow-black/10 hover:-translate-y-0.5 hover:bg-blue-50">${t("explore_services")} <span>→</span></a><a href="#/signup" class="btn border border-white/25 bg-white/5 text-white hover:bg-white/10">${t("get_started")}</a></div>
        <div class="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-6 text-xs font-medium text-slate-300"><span class="flex items-center gap-2"><span class="text-emerald-400">✓</span> UniMart</span><span class="flex items-center gap-2"><span class="text-violet-300">✓</span> UniTask</span><span class="flex items-center gap-2"><span class="text-sky-300">✓</span> UniDelivery</span></div>
      </div>
      <div class="relative mx-auto w-full max-w-xl">
        ${image(HERO_IMAGE) ? `<div class="animate-float relative overflow-hidden rounded-[2rem] border border-white/15 bg-white/10 p-2 shadow-2xl shadow-black/30"><img src="${image(HERO_IMAGE)}" alt="UniCart campus services" class="aspect-[5/4] w-full rounded-[1.5rem] object-cover"></div>` : `<div class="relative grid grid-cols-2 gap-3 rounded-[2rem] border border-white/10 bg-white/[.06] p-4 shadow-2xl shadow-black/20 backdrop-blur-sm"><div class="col-span-2 rounded-3xl bg-gradient-to-br from-blue-500 to-blue-700 p-6 sm:p-8"><div class="flex items-center justify-between"><span class="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">01 / SHOP</span>${ico.cart}</div><div class="mt-10 text-2xl font-extrabold">UniMart</div><p class="mt-1 text-sm text-blue-100">Everyday essentials, made easy.</p></div><div class="rounded-3xl bg-gradient-to-br from-violet-500 to-purple-700 p-5"><div class="flex justify-between"><span class="text-xs font-bold text-violet-100">02 / TASK</span>${ico.task}</div><div class="mt-9 text-xl font-extrabold">UniTask</div><p class="mt-1 text-xs text-violet-100">A helping hand on campus.</p></div><div class="rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-700 p-5"><div class="flex justify-between"><span class="text-xs font-bold text-emerald-100">03 / SEND</span>${ico.truck}</div><div class="mt-9 text-xl font-extrabold">UniDelivery</div><p class="mt-1 text-xs text-emerald-100">Send parcels with ease.</p></div><div class="col-span-2 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[.07] px-5 py-4"><div><div class="text-sm font-bold">One campus. One connected hub.</div><div class="mt-1 text-xs text-slate-300">Your everyday campus companion.</div></div><span class="text-2xl">✦</span></div></div>`}
        <div class="absolute -bottom-5 -left-4 hidden rounded-2xl border border-white/15 bg-[#1b2b4c]/90 px-4 py-3 shadow-xl backdrop-blur md:block"><div class="text-xs font-semibold text-slate-300">MADE FOR</div><div class="mt-0.5 text-sm font-extrabold">City University students</div></div>
      </div>
    </div>
  </section>

  <section class="mx-auto max-w-7xl px-5 pb-8 pt-16 sm:px-8 md:pt-20">
    <div class="mx-auto mb-9 max-w-2xl text-center"><div class="text-xs font-extrabold uppercase tracking-[.2em] text-brand">ONE PLATFORM · THREE SERVICES</div><h2 class="mt-3 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">${t("explore_services")}</h2><p class="mt-3 text-sm leading-7 text-slate-500">Everything you need for everyday campus life, brought together in one place.</p></div>
    <div class="grid gap-5 md:grid-cols-3">${service("unimart", "#2563eb", ico.cart, "mart_t", "mart_d", "mart_c", "UniMart", SERVICE_IMAGES.mart)}${service("unitask", "#7c3aed", ico.task, "task_t", "task_d", "task_c", "UniTask", SERVICE_IMAGES.task)}${service("unidelivery", "#059669", ico.truck, "del_t", "del_d", "del_c", "UniDelivery", SERVICE_IMAGES.delivery)}</div>
  </section>

  <section class="mx-auto max-w-7xl px-5 py-14 sm:px-8">
    <div class="overflow-hidden rounded-[2rem] bg-white p-6 shadow-[0_12px_45px_rgba(15,23,42,.05)] sm:p-9"><div class="grid gap-8 md:grid-cols-[.8fr_1.2fr] md:items-center"><div><div class="text-xs font-extrabold uppercase tracking-[.18em] text-brand">SIMPLE BY DESIGN</div><h2 class="mt-3 text-3xl font-extrabold tracking-tight text-slate-950">${t("how_t")}</h2><p class="mt-3 text-sm leading-7 text-slate-500">A straightforward experience from discovering a service to getting things done.</p></div><ol class="grid gap-3 sm:grid-cols-3">${["how1", "how2", "how3"].map((k, i) => `<li class="rounded-2xl bg-slate-50 p-5"><span class="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-sm font-extrabold text-white shadow-lg shadow-blue-600/20">${String(i + 1).padStart(2, "0")}</span><b class="mt-5 block text-sm leading-6 text-slate-800">${t(k)}</b></li>`).join("")}</ol></div></div>
  </section>

  <section class="mx-auto max-w-7xl px-5 py-8 sm:px-8"><div class="grid gap-10 rounded-[2rem] bg-slate-100/80 p-7 sm:p-10 md:grid-cols-[.8fr_1.2fr] md:items-center"><div><div class="text-xs font-extrabold uppercase tracking-[.18em] text-emerald-700">WHY UNICART</div><h2 class="mt-3 text-3xl font-extrabold tracking-tight text-slate-950">${t("why_t")}</h2></div><ul class="grid gap-x-8 gap-y-4 sm:grid-cols-2">${list(["why1", "why2", "why3", "why4", "why5"])}</ul></div></section>

  <section class="mx-auto max-w-7xl px-5 py-14 sm:px-8"><div class="flex flex-wrap items-end justify-between gap-4"><div><div class="text-xs font-extrabold uppercase tracking-[.18em] text-brand">FRESH FINDS</div><h2 class="mt-2 text-3xl font-extrabold tracking-tight text-slate-950">${t("feat_t")}</h2></div><a href="#/unimart" class="btn btn-ghost">Explore UniMart <span>→</span></a></div><div class="mt-7 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">${prods}</div></section>

  <section class="mx-auto max-w-7xl px-5 py-5 sm:px-8"><div class="rounded-[2rem] border border-slate-200 bg-white p-6 sm:p-9"><div class="text-xs font-extrabold uppercase tracking-[.18em] text-brand">CAMPUS ESSENTIALS</div><h2 class="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">${t("pop_t")}</h2><div class="mt-5 flex flex-wrap gap-2">${["pop1", "pop2", "pop3", "pop4", "pop5", "pop6"].map((k) => `<span class="rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700">${t(k)}</span>`).join("")}</div></div></section>

  <section class="mx-auto max-w-7xl px-5 pb-16 pt-14 sm:px-8"><div class="grid gap-8 md:grid-cols-2 md:items-center"><div>${image(ABOUT_IMAGE) ? `<img src="${image(ABOUT_IMAGE)}" alt="About UniCart" class="aspect-[5/4] w-full rounded-[2rem] object-cover shadow-xl shadow-slate-900/10" loading="lazy">` : `<div class="grid aspect-[5/4] place-items-center rounded-[2rem] bg-gradient-to-br from-blue-100 via-indigo-50 to-violet-100"><div class="text-center"><div class="text-5xl font-black tracking-tighter text-blue-700">UniCart<span class="text-violet-600">.</span></div><div class="mt-2 text-sm font-semibold text-slate-500">Your campus, connected.</div></div></div>`}</div><div><div class="text-xs font-extrabold uppercase tracking-[.18em] text-brand">GET TO KNOW US</div><h2 class="mt-3 text-3xl font-extrabold tracking-tight text-slate-950">${t("about_t")}</h2><p class="mt-4 text-sm leading-7 text-slate-600">${t("about_d")}</p><div class="mt-6 grid gap-4 sm:grid-cols-2"><div class="rounded-2xl border border-slate-200 bg-white p-5"><b class="text-sm text-slate-900">${t("mission_t")}</b><p class="mt-2 text-sm leading-6 text-slate-500">${t("mission_d")}</p></div><div class="rounded-2xl border border-slate-200 bg-white p-5"><b class="text-sm text-slate-900">${t("vision_t")}</b><p class="mt-2 text-sm leading-6 text-slate-500">${t("vision_d")}</p></div></div></div></div></section>
  ` };
}
