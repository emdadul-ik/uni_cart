import { t } from "../../core/i18n";
import { CONTACT, banner, esc } from "../../core/ui";

const wrap = (inner: string) => `<section class="mx-auto max-w-4xl px-4 py-10">${inner}</section>`;

export function aboutPage() {
  return { html: `${banner(t("about_t"), t("hero_sub"), "bg-navy")}${wrap(`<p class="text-slate-700">${t("about_d")}</p><div class="mt-6 grid gap-4 md:grid-cols-2"><div class="card"><b>${t("mission_t")}</b><p class="mt-2 text-slate-600">${t("mission_d")}</p></div><div class="card"><b>${t("vision_t")}</b><p class="mt-2 text-slate-600">${t("vision_d")}</p></div></div>`)}` };
}
export function servicesPage() {
  const s = (href: string, name: string, title: string, desc: string, cta: string, color: string) => `<a href="#/${href}" class="card block transition hover:-translate-y-1 hover:shadow-md"><div class="text-sm font-semibold" style="color:${color}">${name}</div><h3 class="mt-1 text-xl font-bold">${t(title)}</h3><p class="mt-2 text-slate-600">${t(desc)}</p><span class="mt-3 inline-block font-semibold" style="color:${color}">${t(cta)} →</span></a>`;
  return { html: `${banner(t("f_services"), t("hero_sub"), "bg-navy")}${wrap(`<div class="grid gap-5 md:grid-cols-3">${s("unimart", "UniMart", "mart_t", "mart_d", "mart_c", "#2563EB")}${s("unitask", "UniTask", "task_t", "task_d", "task_c", "#7C3AED")}${s("unidelivery", "UniDelivery", "del_t", "del_d", "del_c", "#16A34A")}</div>`)}` };
}
export function contactPage() {
  return { html: `${banner(t("nav_contact"), t("contact_d"), "bg-navy")}${wrap(`<div class="card grid gap-2"><p><b>Email:</b> ${esc(CONTACT.email)}</p><p><b>${t("phone")}:</b> ${esc(CONTACT.phone)}</p><p>${esc(CONTACT.place)}</p></div>`)}` };
}
export function legalPage(kind: string) {
  const privacy = kind === "privacy";
  return { html: `${banner(t(privacy ? "f_privacy" : "f_terms"), "", "bg-navy")}${wrap(`<p class="text-slate-700">${t(privacy ? "priv_d" : "terms_d")}</p>`)}` };
}
