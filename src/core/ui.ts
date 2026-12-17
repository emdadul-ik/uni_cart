import logo from "../assets/images/logo.png";
import { getLang, setLang, t } from "./i18n";
import { logout } from "../features/auth/auth.service";
import { hasRole, refresh, S } from "./state";
import { cartCount } from "../features/unimart/cart.service";
import { NS } from "./notify";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s: string) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
export const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

export const CONTACT = { email: "hellounicart@gmail.com", phone: "+8801866133240", place: "City University, Bangladesh" };
// সোশ্যাল লিংক: নিজের আসল পেজের লিংক বসান। খালি "" থাকলে আইকন দেখাবে না।
const SOCIAL = { facebook: "", instagram: "" };

const links: [string, string][] = [["", "nav_home"], ["unimart", "UniMart"], ["unitask", "UniTask"], ["unidelivery", "UniDelivery"], ["about", "nav_about"], ["contact", "nav_contact"]];
const lbl = (k: string) => t(k);
const tx = (en: string, bn: string) => (getLang() === "en" ? en : bn);

/* ---------- Theme (dark / light) ---------- */
const THEME_KEY = "unicart_theme";
const toggleTheme = () => {
  const d = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", d);
  try { localStorage.setItem(THEME_KEY, d ? "dark" : "light"); } catch { /* ignore */ }
};

/* ---------- Icons ---------- */
const svg = (inner: string, cls = "h-5 w-5", sw = "2") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const MAIL = `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>`;
const PHONE = `<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>`;
const USER = `<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>`;
const ic = {  
  bell: svg(`<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>`),
  mail: svg(MAIL, "h-3.5 w-3.5 shrink-0"),
  mailL: svg(MAIL, "h-4 w-4 shrink-0"),
  phone: svg(PHONE, "h-3.5 w-3.5 shrink-0"),
  phoneL: svg(PHONE, "h-4 w-4 shrink-0"),
  pin: svg(`<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>`, "h-4 w-4 shrink-0"),
  cart: svg(`<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.7 11.5a2 2 0 0 0 2 1.5h7.7a2 2 0 0 0 2-1.5L21 7H6"/>`),
  menu: svg(`<path d="M4 6h16M4 12h16M4 18h16"/>`, "h-5 w-5", "2.2"),
  close: svg(`<path d="M6 6l12 12M18 6 6 18"/>`, "h-5 w-5", "2.2"),
  globe: svg(`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>`, "h-4 w-4"),
  sun: svg(`<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`, "h-4 w-4"),
  moon: svg(`<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>`, "h-4 w-4"),
  warn: svg(`<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>`, "h-4 w-4 shrink-0"),
  chev: svg(`<path d="m6 9 6 6 6-6"/>`, "h-4 w-4 text-slate-400"),
  chevR: svg(`<path d="m9 6 6 6-6 6"/>`, "h-4 w-4 opacity-60"),
  arrow: svg(`<path d="M5 12h14M13 6l6 6-6 6"/>`, "h-4 w-4"),
  home: svg(`<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>`),
  bag: svg(`<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>`),
  user: svg(USER),
  userS: svg(USER, "h-4 w-4"),
  dash: svg(`<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>`, "h-4 w-4"),
  orders: svg(`<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>`, "h-4 w-4"),
  logout: svg(`<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>`, "h-4 w-4"),
  fb: svg(`<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>`, "h-4 w-4"),
  ig: svg(`<rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.4A4 4 0 1 1 12.6 8 4 4 0 0 1 16 11.4z"/><path d="M17.5 6.5h.01"/>`, "h-4 w-4"),
};

/* ---------- Shell (header + main + footer + bottom nav) ---------- */
let shownKey = "";

export function shell(inner: string, route: string) {
  // শুধু পেজ বদলালে fade-in হবে; কার্ট/ভাষা বদলে রি-রেন্ডার হলে ঝলকাবে না
  const fresh = location.hash !== shownKey; shownKey = location.hash;

  const extra: [string, string][] = S.user ? [["orders", "my_orders"], ["seller", hasRole("seller") ? "my_products" : "become_seller"] as [string, string]] : [];
  const all = [...links, ...extra];
  const count = cartCount();
  const u = S.user, p = S.profile;
  const name = p?.fullName || u?.displayName || u?.email || "User";
  const photo = p?.photoURL || u?.photoURL || "";
  const initial = name.trim().charAt(0).toUpperCase() || "U";
  const onAccount = ["profile", "dashboard", "settings"].includes(route);

  const avatar = (size: string, txt: string) => photo
    ? `<img src="${esc(photo)}" alt="" referrerpolicy="no-referrer" class="${size} shrink-0 rounded-full object-cover ring-2 ring-brand/20">`
    : `<span class="${size} ${txt} flex shrink-0 items-center justify-center rounded-full bg-navy font-bold text-white dark:bg-brand">${esc(initial)}</span>`;

  const pill = ([r, k]: [string, string]) => `<a href="#/${r}"${r === route ? ' aria-current="page"' : ""} class="whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-all duration-200 ${r === route ? "bg-navy text-white shadow-md shadow-navy/25 dark:bg-brand dark:shadow-brand/30" : "text-slate-600 hover:bg-slate-100 hover:text-brand"}">${lbl(k)}</a>`;
  const dItem = ([r, k]: [string, string]) => `<a href="#/${r}"${r === route ? ' aria-current="page"' : ""} class="flex items-center justify-between rounded-xl px-4 py-3 text-base font-semibold transition-colors ${r === route ? "bg-navy text-white shadow-md shadow-navy/20 dark:bg-brand" : "text-slate-700 hover:bg-slate-100"}"><span>${lbl(k)}</span>${ic.chevR}</a>`;
  const nav = all.map(pill).join("");
  const navM = all.map(dItem).join("");

  const langBtn = (cls: string) => `<button type="button" data-lg class="${cls}" aria-label="${tx("Language", "ভাষা")}">${ic.globe}${getLang() === "en" ? "বাংলা" : "EN"}</button>`;
  const themeBtn = (cls: string) => `<button type="button" data-th class="${cls}" aria-label="${tx("Toggle theme", "থিম পরিবর্তন")}"><span class="dark:hidden">${ic.moon}</span><span class="hidden dark:inline-flex">${ic.sun}</span></button>`;
  const topBtn = (pad: string) => `inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 ${pad} py-1 text-xs font-bold text-white transition hover:bg-white/20`;
  const drawBtn = "inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100";

  const miBase = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition";
  const mi = `${miBase} text-slate-700 hover:bg-slate-100`;
  const miOut = `${miBase} text-red-600 hover:bg-red-500/10`;

  const userMenu = `<div class="relative">
    <button type="button" id="um" class="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-2.5 shadow-sm transition hover:border-brand hover:shadow-md" aria-haspopup="true" aria-expanded="false" aria-label="${t("profile")}">
      ${avatar("h-8 w-8", "text-sm")}<span class="hidden max-w-[7rem] truncate text-sm font-semibold text-slate-700 xl:inline">${esc(name)}</span>${ic.chev}
    </button>
    <div id="ud" class="absolute right-0 z-50 mt-2 hidden w-60 animate-pop rounded-2xl border border-line bg-surface p-1.5 shadow-xl" role="menu">
      <a href="#/profile" role="menuitem" class="mb-1 flex items-center gap-3 rounded-xl p-2.5 transition hover:bg-slate-100">${avatar("h-11 w-11", "text-base")}<span class="min-w-0"><span class="block truncate text-sm font-bold text-ink">${esc(name)}</span><span class="block text-xs font-semibold text-brand">${tx("View profile", "প্রোফাইল দেখুন")}</span></span></a>
      <div class="border-t border-line pt-1">
        <a class="${mi}" href="#/profile" role="menuitem">${ic.userS}${t("profile")}</a>
        <a class="${mi}" href="#/dashboard" role="menuitem">${ic.dash}${t("dashboard")}</a>
        <a class="${mi}" href="#/orders" role="menuitem">${ic.orders}${t("my_orders")}</a>
        <button type="button" data-lo class="${miOut}" role="menuitem">${ic.logout}${t("logout")}</button>
      </div>
    </div></div>`;
  const authLinks = `<a class="btn btn-ghost btn-sm rounded-full px-4" href="#/login">${t("login")}</a><a class="btn btn-primary btn-sm rounded-full px-5" href="#/signup">${t("signup")}</a>`;
  const authDesktop = S.user ? userMenu : authLinks;

  const drawerTop = S.user
    ? `<a href="#/profile" class="mb-3 flex items-center gap-3 rounded-2xl bg-slate-50 p-3 transition hover:bg-slate-100">${avatar("h-12 w-12", "text-lg")}<span class="min-w-0 flex-1"><span class="block truncate text-sm font-bold text-ink">${esc(name)}</span><span class="block text-xs font-semibold text-brand">${tx("View profile", "প্রোফাইল দেখুন")}</span></span>${ic.chevR}</a>`
    : "";
  const drawerFoot = S.user
    ? `<button type="button" data-lo class="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/10 px-4 py-3 text-sm font-bold text-red-600 transition hover:bg-red-500/20">${ic.logout}${t("logout")}</button>`
    : `<div class="grid grid-cols-2 gap-2"><a class="btn btn-ghost rounded-xl" href="#/login">${t("login")}</a><a class="btn btn-primary rounded-xl" href="#/signup">${t("signup")}</a></div>`;

    const bell = S.user ? `<a href="#/notifications" class="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-slate-700 shadow-sm transition hover:border-brand hover:text-brand hover:shadow-md" aria-label="${t("notifications")}">${ic.bell}<span data-nbadge class="absolute -right-1.5 -top-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold text-white ring-2 ring-surface ${NS.unread ? "" : "hidden"}">${NS.unread > 99 ? "99+" : NS.unread}</span></a>` : "";
    const cart = `<a href="#/cart" class="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-slate-700 shadow-sm transition hover:border-brand hover:text-brand hover:shadow-md" aria-label="${t("cart")}">${ic.cart}<span class="absolute -right-1.5 -top-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white ring-2 ring-surface">${count}</span></a>`;

  const suspended = S.profile?.suspended
    ? `<div class="flex items-center justify-center gap-2 bg-gradient-to-r from-red-700 via-red-600 to-red-700 px-4 py-2.5 text-center text-sm font-medium text-white">${ic.warn}<span>${tx("Your account is suspended. You can browse, but you cannot post or order.", "আপনার অ্যাকাউন্ট স্থগিত। আপনি দেখতে পারবেন, কিন্তু পোস্ট বা অর্ডার করতে পারবেন না।")}</span></div>`
    : "";

  const bItem = (href: string, label: string, icon: string, active: boolean, badge = 0) => `<a href="${href}"${active ? ' aria-current="page"' : ""} class="relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition-colors ${active ? "text-brand" : "text-slate-500"}">${active ? `<span class="absolute top-0 h-0.5 w-8 rounded-full bg-brand"></span>` : ""}<span class="relative">${icon}${badge > 0 ? `<span class="absolute -right-2.5 -top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">${badge}</span>` : ""}</span>${label}</a>`;
  const bottomNav = `<nav class="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden" aria-label="${tx("Quick navigation", "দ্রুত নেভিগেশন")}">
    ${bItem("#/", lbl("nav_home"), ic.home, route === "")}${bItem("#/unimart", "UniMart", ic.bag, route === "unimart")}${bItem("#/cart", t("cart"), ic.cart, route === "cart", count)}${bItem(S.user ? "#/profile" : "#/login", S.user ? t("profile") : t("login"), ic.user, S.user ? onAccount : route === "login" || route === "signup")}
  </nav>`;

  const fl = "inline-block text-white/70 transition hover:translate-x-1 hover:text-white";
  const fh = "text-sm font-bold uppercase tracking-wider text-white";
  const soc = (url: string, label: string, icon: string) => url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${label}" class="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:-translate-y-0.5 hover:bg-white hover:text-navy">${icon}</a>` : "";
  const socials = soc(SOCIAL.facebook, "Facebook", ic.fb) + soc(SOCIAL.instagram, "Instagram", ic.ig);

  const cta = S.user ? "" : `<div class="mx-auto max-w-6xl px-4 pt-12"><div class="relative overflow-hidden rounded-3xl bg-gradient-to-r from-brand to-task p-8 text-white shadow-xl sm:p-10">
      <div class="dots pointer-events-none absolute inset-0 opacity-60"></div><div class="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/15 blur-2xl"></div>
      <div class="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div><h3 class="text-2xl font-extrabold tracking-tight sm:text-3xl">${tx("Your campus, in one app.", "আপনার ক্যাম্পাস, এক অ্যাপে।")}</h3><p class="mt-2 max-w-xl text-white/85">${tx("Buy, sell, get tasks done and send parcels — all within your university.", "কিনুন, বেচুন, কাজ করান আর পার্সেল পাঠান — সব আপনার বিশ্ববিদ্যালয়ের ভেতরেই।")}</p></div>
        <a href="#/signup" class="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-navy shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl">${tx("Create free account", "ফ্রি অ্যাকাউন্ট খুলুন")}${ic.arrow}</a>
      </div></div></div>`;

  return `<header id="hd" class="sticky top-0 z-30 shadow-sm transition-shadow">
    <div id="tb" class="max-h-12 overflow-hidden bg-navy text-white/90 transition-all duration-300"><div class="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-1.5 text-xs">
      <div class="flex min-w-0 items-center gap-4"><a href="mailto:${esc(CONTACT.email)}" class="inline-flex min-w-0 items-center gap-1.5 transition hover:text-white">${ic.mail}<span class="truncate">${esc(CONTACT.email)}</span></a><a href="tel:${esc(CONTACT.phone.replace(/\s/g, ""))}" class="hidden items-center gap-1.5 transition hover:text-white md:inline-flex">${ic.phone}${esc(CONTACT.phone)}</a></div>
      <div class="flex shrink-0 items-center gap-2">${themeBtn(topBtn("px-2"))}${langBtn(topBtn("px-3"))}</div>
    </div></div>
    <div class="border-b border-line/80 bg-surface/85 backdrop-blur-xl"><div class="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
      <a href="#/" aria-label="UniCart" class="shrink-0 transition-transform hover:scale-[1.03]"><img id="lgo" src="${logo}" alt="UniCart" class="h-11 w-auto rounded-lg transition-all duration-300 dark:bg-white dark:px-1.5 dark:py-0.5"></a>
      <nav class="hidden items-center gap-1 lg:flex" aria-label="${tx("Main", "প্রধান")}">${nav}</nav>
      <div class="flex items-center gap-2.5">${bell}${cart}<span class="hidden items-center gap-2 sm:flex">${authDesktop}</span><button type="button" id="mn" class="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-slate-700 shadow-sm transition hover:border-brand hover:text-brand lg:hidden" aria-label="Menu" aria-expanded="false" aria-controls="mm">${ic.menu}</button></div>
    </div></div>
  </header>
  <div id="mo" class="fixed inset-0 z-40 hidden bg-slate-900/50 backdrop-blur-sm lg:hidden"></div>
  <aside id="mm" inert aria-hidden="true" class="fixed right-0 top-0 z-50 flex h-full w-[86%] max-w-sm translate-x-full flex-col bg-surface shadow-2xl transition-transform duration-300 ease-out lg:hidden">
    <div class="flex items-center justify-between border-b border-line px-4 py-3"><img src="${logo}" alt="UniCart" class="h-9 w-auto rounded-lg dark:bg-white dark:px-1.5 dark:py-0.5"><button type="button" id="mc" class="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line text-slate-700 transition hover:bg-slate-100" aria-label="Close">${ic.close}</button></div>
    <div class="flex-1 overflow-y-auto px-4 py-4">${drawerTop}<nav class="grid gap-1" aria-label="${tx("Mobile", "মোবাইল")}">${navM}</nav></div>
    <div class="space-y-3 border-t border-line px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">${drawerFoot}<div class="flex gap-2">${langBtn(drawBtn)}${themeBtn(drawBtn)}</div></div>
  </aside>
  <main class="min-h-[70vh] ${fresh ? "animate-fade-up motion-reduce:animate-none" : ""}">${suspended}${inner}</main>
  <footer class="mt-16 bg-gradient-to-b from-navy to-slate-950 text-white/70">
    ${cta}
    <div class="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 md:grid-cols-4">
      <div><div class="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-white"><span class="inline-block h-6 w-1.5 rounded-full bg-white/80"></span>UniCart</div><p class="mt-3 text-sm leading-relaxed text-white/60">${t("mission_d")}</p>${socials ? `<div class="mt-4 flex gap-2">${socials}</div>` : ""}</div>
      <div><b class="${fh}">${t("f_services")}</b><ul class="mt-3 space-y-2 text-sm"><li><a class="${fl}" href="#/unimart">UniMart</a></li><li><a class="${fl}" href="#/unitask">UniTask</a></li><li><a class="${fl}" href="#/unidelivery">UniDelivery</a></li></ul></div>
      <div><b class="${fh}">${t("nav_about")}</b><ul class="mt-3 space-y-2 text-sm"><li><a class="${fl}" href="#/about">${t("nav_about")}</a></li><li><a class="${fl}" href="#/contact">${t("nav_contact")}</a></li><li><a class="${fl}" href="#/privacy">${t("f_privacy")}</a></li><li><a class="${fl}" href="#/terms">${t("f_terms")}</a></li></ul></div>
      <div><b class="${fh}">${t("f_contact")}</b><ul class="mt-3 space-y-2.5 text-sm"><li class="flex items-center gap-2">${ic.mailL}<span class="break-all">${esc(CONTACT.email)}</span></li><li class="flex items-center gap-2">${ic.phoneL}${esc(CONTACT.phone)}</li><li class="flex items-center gap-2">${ic.pin}${esc(CONTACT.place)}</li></ul></div>
    </div>
    <div class="border-t border-white/10 pb-24 pt-5 text-center text-xs text-white/50 lg:pb-5">© ${new Date().getFullYear()} UniCart. ${t("f_rights")}</div>
  </footer>
  ${bottomNav}`;
}

/* ---------- Bindings ---------- */
const setDrawer = (o: boolean) => {
  const mm = $("#mm");
  mm?.classList.toggle("translate-x-full", !o);
  mm?.setAttribute("aria-hidden", String(!o));
  if (mm) mm.inert = !o;
  $("#mo")?.classList.toggle("hidden", !o);
  $("#mn")?.setAttribute("aria-expanded", String(o));
  document.body.classList.toggle("overflow-hidden", o);
  if (o) $("#mc")?.focus();
};
const setMenu = (o: boolean) => {
  $("#ud")?.classList.toggle("hidden", !o);
  $("#um")?.setAttribute("aria-expanded", String(o));
};
const onScroll = () => {
  const s = window.scrollY > 48;
  const tb = $("#tb"), lg = $("#lgo"), hd = $("#hd");
  tb?.classList.toggle("max-h-0", s); tb?.classList.toggle("opacity-0", s); tb?.classList.toggle("max-h-12", !s);
  lg?.classList.toggle("h-9", s); lg?.classList.toggle("h-11", !s);
  hd?.classList.toggle("shadow-md", s); hd?.classList.toggle("shadow-sm", !s);
};
let globalBound = false;

export function bindShell() {
  document.body.classList.remove("overflow-hidden");
  document.documentElement.lang = getLang();
  document.querySelectorAll("[data-lg]").forEach((b) => b.addEventListener("click", () => { setLang(getLang() === "en" ? "bn" : "en"); refresh(); }));
  document.querySelectorAll("[data-th]").forEach((b) => b.addEventListener("click", toggleTheme));
  document.querySelectorAll("[data-lo]").forEach((b) => b.addEventListener("click", () => logout()));

  $("#mn")?.addEventListener("click", () => setDrawer($("#mm").classList.contains("translate-x-full")));
  $("#mo")?.addEventListener("click", () => setDrawer(false));
  $("#mc")?.addEventListener("click", () => setDrawer(false));
  document.querySelectorAll("#mm a").forEach((a) => a.addEventListener("click", () => setDrawer(false)));
  $("#um")?.addEventListener("click", (e) => { e.stopPropagation(); setMenu($("#ud").classList.contains("hidden")); });

  if (!globalBound) {
    globalBound = true;
    document.addEventListener("click", () => setMenu(false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { setMenu(false); setDrawer(false); } });
    window.addEventListener("scroll", onScroll, { passive: true });
  }
  onScroll();
}

export function toast(m: string, href = "") {
  const d = document.createElement("div"); d.textContent = m; d.setAttribute("role", "status");
  const go = /^#\//.test(href);
  d.className = `fixed bottom-24 left-1/2 z-[60] max-w-[90vw] -translate-x-1/2 rounded-full bg-navy px-5 py-2.5 text-center text-sm font-semibold text-white shadow-xl shadow-navy/30 ring-1 ring-white/15 dark:bg-brand lg:bottom-6 ${go ? "cursor-pointer hover:brightness-110" : ""}`;
  if (go) d.addEventListener("click", () => { location.hash = href; d.remove(); });
  document.body.appendChild(d);
  d.animate([{ opacity: 0, transform: "translate(-50%, 12px)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 250, easing: "ease-out" });
  setTimeout(() => d.remove(), go ? 5000 : 2200);
}

export const banner = (title: string, sub: string, bg = "bg-mart") => `<section class="relative overflow-hidden ${bg} text-white"><div class="dots pointer-events-none absolute inset-0 opacity-50"></div><div class="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl"></div><div class="pointer-events-none absolute -bottom-20 left-1/3 h-56 w-56 rounded-full bg-black/10 blur-2xl"></div><div class="relative mx-auto max-w-6xl px-4 py-12"><h1 class="text-3xl font-extrabold tracking-tight sm:text-4xl">${title}</h1>${sub ? `<p class="mt-3 max-w-2xl text-base leading-relaxed text-white/85">${sub}</p>` : ""}</div></section>`;
export const reload = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
