import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { image } from "../../core/images";
import { S } from "../../core/state";
import { esc } from "../../core/ui";

const HERO_IMAGE = "hero";
const ABOUT_IMAGE = "about";
const SERVICE_IMAGES = { mart: "mart-hero", task: "task-hero", delivery: "delivery-hero" };
const tx = (en: string, bn: string) => (getLang() === "en" ? en : bn);

const ico = {
  cart: '<svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 8H6"/></svg>',
  task: '<svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M9 14l2 2 4-4"/></svg>',
  truck: '<svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6h11v10H2zM13 10h4l3 3v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/></svg>',
  check: '<svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  target: '<svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>',
  eye: '<svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  img: '<svg viewBox="0 0 24 24" class="h-8 w-8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
};
type P = { id: string; name: string; price: number; category: string; imageURL?: string; available?: boolean };

async function featured(): Promise<P[]> {
  try {
    const s = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc"), limit(8)));
    return s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<P, "id">) })).filter((p) => p.available !== false).slice(0, 4);
  } catch { return []; }
}

const head = (title: string, right = "") => `<div class="flex items-end justify-between gap-4"><h2 class="flex items-center gap-3 text-2xl font-extrabold tracking-tight sm:text-3xl"><span class="inline-block h-7 w-1.5 rounded-full bg-brand"></span>${title}</h2>${right}</div>`;

const svc = (href: string, color: string, icon: string, title: string, desc: string, cta: string, name: string, imgKey?: string) => {
  const u = imgKey && image(imgKey);
  const fallback = `<div class="dots absolute inset-0"></div><div class="absolute inset-0 grid place-items-center text-white/90 [&_svg]:h-16 [&_svg]:w-16">${icon}</div>`;
  return `<a href="#/${href}" class="group card card-hover overflow-hidden p-0">
    <div class="relative h-40 overflow-hidden" style="background:linear-gradient(135deg, ${color}, ${color}99)">${u
      ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false" class="h-full w-full object-cover transition duration-500 group-hover:scale-105"><div hidden>${fallback}</div>`
      : fallback}
      <span class="absolute left-4 top-4 rounded-full bg-black/30 px-3 py-1 text-xs font-bold text-white backdrop-blur">${name}</span></div>
    <div class="p-5"><div class="flex items-center gap-3"><span class="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white" style="background:${color}">${icon}</span><h3 class="text-xl font-bold">${t(title)}</h3></div>
      <p class="mt-3 text-slate-600">${t(desc)}</p>
      <span class="mt-4 inline-flex items-center gap-1 font-semibold transition-all group-hover:gap-2.5" style="color:${color}">${t(cta)} →</span></div></a>`;
};

const heroVisual = () => {
  const u = image(HERO_IMAGE);
  const row = (bg: string, icon: string, name: string, k: string, off = "") => `<div class="flex items-center gap-4 rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur ${off}"><span class="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white ${bg}">${icon}</span><div class="min-w-0"><div class="font-bold">${name}</div><div class="truncate text-sm text-white/70">${t(k)}</div></div></div>`;
  const fallback = `<div class="relative mx-auto grid h-72 w-full max-w-md content-center gap-3 rounded-3xl p-5 md:h-96" aria-hidden="true"><div class="absolute -inset-3 -z-10 rounded-[2rem] bg-gradient-to-tr from-brand/40 to-task/40 blur-2xl"></div>${row("bg-mart", ico.cart, "UniMart", "mart_t")}${row("bg-task", ico.task, "UniTask", "task_t", "sm:ml-8")}${row("bg-deliver", ico.truck, "UniDelivery", "del_t")}<div class="rounded-2xl bg-white/5 p-4 text-center text-sm font-semibold text-white/70 ring-1 ring-white/10">City University</div></div>`;
  return u
    ? `<div class="w-full">` + `<img src="${esc(u)}" alt="UniCart campus services" loading="eager" fetchpriority="high" onerror="this.hidden=true;this.nextElementSibling.hidden=false" class="h-72 w-full rounded-3xl object-cover shadow-2xl ring-1 ring-white/20 md:h-96"><div hidden>${fallback}</div></div>`
    : fallback;
};

const productCard = (p: P) => `<a href="#/product?id=${encodeURIComponent(p.id)}" class="group card card-hover overflow-hidden p-0">
  <div class="relative aspect-[4/3] overflow-hidden bg-slate-100">${p.imageURL
    ? `<img src="${esc(p.imageURL)}" alt="${esc(p.name)}" class="h-full w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><div hidden class="grid h-full w-full place-items-center text-slate-300">${ico.img}</div>`
    : `<div class="grid h-full w-full place-items-center text-slate-300">${ico.img}</div>`}</div>
  <div class="p-3.5"><div class="text-xs font-semibold text-mart">${esc(p.category || "")}</div><div class="mt-0.5 line-clamp-1 font-semibold">${esc(p.name)}</div><div class="mt-1 text-lg font-extrabold">৳${esc(String(p.price))}</div></div></a>`;

export async function homePage() {
  const ps = await featured();
  const prods = ps.length
    ? ps.map(productCard).join("")
    : `<p class="col-span-full rounded-2xl border border-dashed border-line bg-surface p-10 text-center text-slate-500">${t("feat_empty")}</p>`;
  const cta2 = S.user
    ? `<a href="#/profile" class="btn border border-white/40 text-white hover:bg-white/10">${tx("My profile", "আমার প্রোফাইল")}</a>`
    : `<a href="#/signup" class="btn border border-white/40 text-white hover:bg-white/10">${t("get_started")}</a>`;
  const hi = image(ABOUT_IMAGE);

  return { html: `
  <section class="relative overflow-hidden bg-gradient-to-br from-navy via-navy to-slate-950 text-white">
    <div class="dots pointer-events-none absolute inset-0 opacity-40"></div><div class="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-brand/30 blur-3xl"></div><div class="pointer-events-none absolute -right-24 bottom-0 h-72 w-72 rounded-full bg-task/30 blur-3xl"></div>
    <div class="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 md:grid-cols-2 md:py-24">
      <div><span class="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold ring-1 ring-white/20"><span class="h-2 w-2 rounded-full bg-deliver"></span>${tx("Made for campus life", "ক্যাম্পাস জীবনের জন্য তৈরি")}</span>
        <h1 class="mt-5 text-4xl font-extrabold leading-tight tracking-tight md:text-5xl lg:text-6xl">${t("hero_title")}</h1><p class="mt-5 max-w-xl text-lg text-white/75">${t("hero_sub")}</p>
        <div class="mt-8 flex flex-wrap gap-3"><a href="#/services" class="btn btn-lg bg-white text-navy shadow-lg hover:bg-white/90">${t("explore_services")}</a>${cta2.replace('class="btn ', 'class="btn btn-lg ')}</div></div>
      ${heroVisual()}
    </div></section>

  <section class="mx-auto max-w-6xl px-4 py-16"><div class="grid gap-6 md:grid-cols-3">
    ${svc("unimart", "#2563EB", ico.cart, "mart_t", "mart_d", "mart_c", "UniMart", SERVICE_IMAGES.mart)}${svc("unitask", "#7C3AED", ico.task, "task_t", "task_d", "task_c", "UniTask", SERVICE_IMAGES.task)}${svc("unidelivery", "#16A34A", ico.truck, "del_t", "del_d", "del_c", "UniDelivery", SERVICE_IMAGES.delivery)}</div></section>

  <section class="mx-auto max-w-6xl px-4 py-8">${head(t("how_t"))}<ol class="mt-8 grid gap-5 md:grid-cols-3">
    ${["how1", "how2", "how3"].map((k, i) => `<li class="card card-hover relative flex items-center gap-4 overflow-hidden"><span class="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand to-task text-lg font-extrabold text-white shadow-md">${i + 1}</span><b class="leading-snug">${t(k)}</b><span class="pointer-events-none absolute -right-2 -top-4 text-7xl font-black text-slate-100 select-none">${i + 1}</span></li>`).join("")}</ol></section>

  <section class="mx-auto max-w-6xl px-4 py-12">${head(t("why_t"))}<ul class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    ${["why1", "why2", "why3", "why4", "why5"].map((k) => `<li class="card flex items-start gap-3"><span class="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-deliver/15 text-deliver">${ico.check}</span><span class="font-medium">${t(k)}</span></li>`).join("")}</ul></section>

  <section class="mx-auto max-w-6xl px-4 py-12">${head(t("feat_t"), `<a href="#/unimart" class="link shrink-0">UniMart →</a>`)}<div class="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">${prods}</div></section>

  <section class="mx-auto max-w-6xl px-4 py-8">${head(t("pop_t"))}<div class="mt-6 flex flex-wrap gap-2.5">${["pop1", "pop2", "pop3", "pop4", "pop5", "pop6"].map((k) => `<a href="#/unimart" class="rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-brand hover:text-brand">${t(k)}</a>`).join("")}</div></section>

  <section class="mx-auto max-w-6xl px-4 py-12">${head(t("about_t"))}
    <div class="mt-6 grid items-center gap-8 ${hi ? "md:grid-cols-2" : ""}"><p class="max-w-3xl text-lg leading-relaxed text-slate-600">${t("about_d")}</p>${hi ? `<img src="${hi}" alt="" class="h-64 w-full rounded-3xl object-cover shadow-lg" loading="lazy">` : ""}</div>
    <div class="mt-8 grid gap-5 md:grid-cols-2">
      <div class="card"><span class="grid h-11 w-11 place-items-center rounded-xl bg-brand/10 text-brand">${ico.target}</span><b class="mt-4 block text-lg">${t("mission_t")}</b><p class="mt-2 text-slate-600">${t("mission_d")}</p></div>
      <div class="card"><span class="grid h-11 w-11 place-items-center rounded-xl bg-task/10 text-task">${ico.eye}</span><b class="mt-4 block text-lg">${t("vision_t")}</b><p class="mt-2 text-slate-600">${t("vision_d")}</p></div></div></section>

  <section class="mx-auto max-w-6xl px-4 pb-16 pt-4">
    <div class="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-navy via-blue-950 to-indigo-900 px-6 py-10 text-white shadow-xl sm:px-10 sm:py-14">
      <div class="dots pointer-events-none absolute inset-0 -z-10 opacity-40"></div>
      <div class="absolute -right-16 -top-20 -z-10 h-64 w-64 rounded-full bg-brand/30 blur-3xl"></div>
      <div class="grid items-center gap-7 md:grid-cols-[1fr_auto]">
        <div class="max-w-2xl">
          <span class="text-xs font-extrabold uppercase tracking-[.18em] text-blue-200">${tx("YOUR CAMPUS, CONNECTED", "আপনার ক্যাম্পাস, একসাথে")}</span>
          <h2 class="mt-3 text-2xl font-extrabold leading-tight sm:text-3xl">${tx("One campus. Three simple ways to get things done.", "এক ক্যাম্পাসে দৈনন্দিন কাজ সহজ করার তিনটি সেবা।")}</h2>
          <p class="mt-3 text-sm leading-7 text-blue-100/80">${tx("Shop essentials, find trusted student help, and send parcels—all from one place.", "প্রয়োজনীয় পণ্য কিনুন, শিক্ষার্থীদের সহায়তা নিন এবং এক জায়গা থেকেই পার্সেল পাঠান।")}</p>
        </div>
        <div class="flex flex-wrap gap-3 md:justify-end">
          <a href="#/services" class="btn bg-white text-navy shadow-lg hover:bg-blue-50">${t("explore_services")}</a>
          <a href="#/unimart" class="btn border border-white/30 bg-white/10 text-white hover:bg-white/15">${t("mart_c")}</a>
        </div>
      </div>
    </div>
  </section>` };
}