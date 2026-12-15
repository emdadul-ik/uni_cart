import logo from "../assets/images/logo.png";
import { getLang, setLang, t } from "./i18n";
import { logout } from "../features/auth/auth.service";
import { hasRole, refresh, S } from "./state";
import { cartCount } from "../features/unimart/cart.service";

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
export const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

export const CONTACT = { email: "hello@unicart.example", phone: "+880 1XXX-XXXXXX", place: "City University, Bangladesh" };
const links: [string, string][] = [["", "nav_home"], ["unimart", "UniMart"], ["unitask", "UniTask"], ["unidelivery", "UniDelivery"]];
const lbl = (k: string) => t(k);

const cartIcon = '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 8H6"/></svg>';
const menuIcon = '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
const closeIcon = '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';

function navLink(route: string, key: string, activeRoute: string, mobile = false) {
  const active = route === activeRoute || (route !== "" && activeRoute.startsWith(route + "/"));
  const label = route === "notifications" ? `${lbl(key)}<span data-notification-count class="ml-auto hidden min-h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white"></span>` : lbl(key);
  return `<a href="#/${route}" class="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"} ${mobile ? "w-full" : ""}" ${active ? 'aria-current="page"' : ""}>${label}</a>`;
}

export function shell(inner: string, route: string) {
  const primaryNav = links.map(([r, k]) => navLink(r, k, route)).join("");
  const mobileNav = links.map(([r, k]) => navLink(r, k, route, true)).join("");
  const privateLinks: [string, string][] = S.user
    ? [["dashboard", "dashboard"], ["profile", "profile"], ["notifications", "notifications"], ["orders", "my_orders"], ["mytasks", "my_tasks"], ["deliveries", "my_deliveries"], ...(hasRole("seller") ? [["seller", "my_products"] as [string, string]] : [])]
    : [];
  const accountNav = privateLinks.map(([r, k]) => navLink(r, k, route, true)).join("");
  const authDesktop = S.user
    ? `<a href="#/notifications" aria-label="${t("notifications")}" title="${t("notifications")}" class="relative grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"><svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span data-notification-count class="absolute -right-1 -top-1 hidden min-h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white shadow-sm"></span></a><a href="#/dashboard" class="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700">${S.profile?.photoURL ? `<img src="${esc(S.profile.photoURL)}" alt="" class="h-7 w-7 rounded-full object-cover">` : `<span class="grid h-7 w-7 place-items-center rounded-full bg-blue-100 text-xs font-extrabold text-blue-700">${esc((S.profile?.fullName || S.user.displayName || S.user.email || "U").trim().charAt(0).toUpperCase())}</span>`}<span class="max-w-28 truncate">${esc(S.profile?.fullName || S.user.displayName || t("dashboard"))}</span></a><button data-action="logout" class="btn btn-ghost !min-h-10 !px-3.5 !py-2 text-sm">${t("logout")}</button>`
    : `<a class="btn btn-ghost !min-h-10 !px-3.5 !py-2" href="#/login">${t("login")}</a><a class="btn btn-primary !min-h-10 !px-4 !py-2" href="#/signup">${t("signup")}</a>`;
  const authMobile = S.user
    ? `<a class="btn btn-ghost flex-1" href="#/dashboard">${t("dashboard")}</a><button data-action="logout" class="btn btn-primary flex-1">${t("logout")}</button>`
    : `<a class="btn btn-ghost flex-1" href="#/login">${t("login")}</a><a class="btn btn-primary flex-1" href="#/signup">${t("signup")}</a>`;
  const lang = `<button id="lg" class="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-extrabold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50" aria-label="Switch language">${getLang() === "en" ? "বাং" : "EN"}</button>`;

  return `
  <header class="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 shadow-[0_3px_18px_rgba(15,23,42,.035)] backdrop-blur-xl">
    <div class="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
      <a href="#/" aria-label="UniCart home" class="flex shrink-0 items-center gap-2.5 rounded-lg">
        <img src="${logo}" alt="UniCart" class="h-10 w-auto object-contain sm:h-11">
      </a>
      <nav aria-label="Main navigation" class="hidden items-center gap-1 xl:flex">${primaryNav}<a href="#/about" class="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-950">${t("nav_about")}</a></nav>
      <div class="flex shrink-0 items-center gap-2">
        <a href="#/cart" class="relative inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700" aria-label="${t("cart")}">
          ${cartIcon}<span class="hidden sm:inline">${t("cart")}</span><span class="grid min-h-5 min-w-5 place-items-center rounded-full bg-blue-600 px-1 text-[10px] font-extrabold text-white">${cartCount()}</span>
        </a>
        <span class="hidden sm:inline-flex">${lang}</span>
        <div class="hidden items-center gap-2 lg:flex">${authDesktop}</div>
        <button id="mn" class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 xl:hidden" aria-label="Open navigation menu" aria-expanded="false" aria-controls="mm">${menuIcon}</button>
      </div>
    </div>
    <div id="mm" class="hidden border-t border-slate-100 bg-white px-4 pb-5 pt-3 shadow-lg shadow-slate-900/5 xl:hidden">
      <nav aria-label="Mobile navigation" class="grid gap-1">${mobileNav}<a href="#/about" class="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">${t("nav_about")}</a><a href="#/contact" class="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">${t("nav_contact")}</a>${accountNav}</nav>
      <div class="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4 sm:hidden">${lang}<div class="flex flex-1 gap-2">${authMobile}</div></div>
      <div class="mt-3 hidden justify-end sm:flex lg:hidden">${authDesktop}</div>
    </div>
  </header>
  <main id="main-content" class="min-h-[70vh]" tabindex="-1">
    ${S.profile?.suspended ? `<div class="bg-red-600 px-4 py-2.5 text-center text-sm font-semibold text-white">${getLang() === "en" ? "Your account is suspended. You can browse, but you cannot post or order." : "আপনার অ্যাকাউন্ট স্থগিত। আপনি দেখতে পারবেন, কিন্তু পোস্ট বা অর্ডার করতে পারবেন না।"}</div>` : ""}
    ${inner}
  </main>
  <footer class="mt-10 bg-[#101d3a] text-slate-300">
    <div class="mx-auto grid max-w-7xl gap-9 px-5 py-12 sm:px-8 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
      <div>
        <a href="#/" class="inline-flex items-center gap-2 text-2xl font-black tracking-tight text-white">UniCart<span class="text-blue-400">.</span></a>
        <p class="mt-4 max-w-xs text-sm leading-7 text-slate-400">${t("mission_d")}</p>
        <div class="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300"><span class="h-2 w-2 rounded-full bg-emerald-400"></span> City University, Bangladesh</div>
      </div>
      <div><h2 class="text-sm font-extrabold text-white">${t("f_services")}</h2><ul class="mt-4 space-y-3 text-sm"><li><a class="transition hover:text-white" href="#/unimart">UniMart</a></li><li><a class="transition hover:text-white" href="#/unitask">UniTask</a></li><li><a class="transition hover:text-white" href="#/unidelivery">UniDelivery</a></li></ul></div>
      <div><h2 class="text-sm font-extrabold text-white">${t("nav_about")}</h2><ul class="mt-4 space-y-3 text-sm"><li><a class="transition hover:text-white" href="#/about">${t("nav_about")}</a></li><li><a class="transition hover:text-white" href="#/services">${t("f_services")}</a></li><li><a class="transition hover:text-white" href="#/contact">${t("nav_contact")}</a></li></ul></div>
      <div><h2 class="text-sm font-extrabold text-white">${t("f_contact")}</h2><ul class="mt-4 space-y-3 text-sm"><li>${esc(CONTACT.place)}</li><li><a class="transition hover:text-white" href="#/contact">${t("nav_contact")}</a></li><li class="pt-1"><a class="transition hover:text-white" href="#/privacy">${t("f_privacy")}</a></li><li><a class="transition hover:text-white" href="#/terms">${t("f_terms")}</a></li></ul></div>
    </div>
    <div class="border-t border-white/10"><div class="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-5 text-center text-xs text-slate-500 sm:px-8 md:flex-row md:items-center md:justify-between md:text-left"><span>© ${new Date().getFullYear()} UniCart. ${t("f_rights")}</span><span>Made for a better campus experience.</span></div></div>
  </footer>`;
}

export function bindShell() {
  $("#lg")?.addEventListener("click", () => { setLang(getLang() === "en" ? "bn" : "en"); refresh(); });
  document.querySelectorAll<HTMLButtonElement>('[data-action="logout"]').forEach((button) => button.addEventListener("click", () => logout()));
  const mn = $("#mn"), mm = $("#mm");
  mn?.addEventListener("click", () => {
    const open = mm.classList.toggle("hidden") === false;
    mn.setAttribute("aria-expanded", String(open));
    mn.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
    mn.innerHTML = open ? closeIcon : menuIcon;
  });
  mm?.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
    mm.classList.add("hidden");
    mn?.setAttribute("aria-expanded", "false");
    mn?.setAttribute("aria-label", "Open navigation menu");
    if (mn) mn.innerHTML = menuIcon;
  }));
  mm?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      mm.classList.add("hidden");
      mn?.setAttribute("aria-expanded", "false");
      mn?.setAttribute("aria-label", "Open navigation menu");
      if (mn) mn.innerHTML = menuIcon;
      mn?.focus();
    }
  });
}

export function toast(m: string) {
  const d = document.createElement("div"); d.textContent = m; d.setAttribute("role", "status");
  d.className = "fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-navy px-4 py-2 text-white shadow-lg";
  document.body.appendChild(d); setTimeout(() => d.remove(), 2200);
}

export const banner = (title: string, sub: string, bg = "bg-mart") => `<section class="${bg} text-white"><div class="mx-auto max-w-6xl px-4 py-10"><h1 class="text-3xl font-extrabold">${title}</h1><p class="mt-2 max-w-2xl text-white/85">${sub}</p></div></section>`;
export const reload = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
