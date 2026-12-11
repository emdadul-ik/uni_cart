import logo from "../assets/images/logo.png";
import { getLang, setLang, t } from "./i18n";
import { logout } from "../features/auth/auth.service";
import { hasRole, refresh, S } from "./state";
import { cartCount } from "../features/unimart/cart.service";
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
export const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

export const CONTACT = { email: "hello@unicart.example", phone: "+880 1XXX-XXXXXX", place: "City University, Bangladesh" };
const links: [string, string][] = [["", "nav_home"], ["unimart", "UniMart"], ["unitask", "UniTask"], ["unidelivery", "UniDelivery"], ["about", "nav_about"], ["contact", "nav_contact"]];
const lbl = (k: string) => t(k);

export function shell(inner: string, route: string) {
  const extra: [string, string][] = S.user ? [["orders", "my_orders"], ["seller", hasRole("seller") ? "my_products" : "become_seller"] as [string, string]] : [];
  const nav = [...links, ...extra].map(([r, k]) => `<a href="#/${r}" class="rounded-lg px-3 py-2 text-sm font-medium ${r === route ? "bg-navy text-white" : "text-slate-700 hover:bg-slate-100"}">${lbl(k)}</a>`).join("");
  const auth = S.user
    ? `<a class="btn btn-ghost !py-1.5 text-sm" href="#/dashboard">${t("dashboard")}</a><button id="lo" class="btn btn-ghost !py-1.5 text-sm">${t("logout")}</button>`
    : `<a class="btn btn-ghost !py-1.5 text-sm" href="#/login">${t("login")}</a><a class="btn btn-primary !py-1.5 text-sm" href="#/signup">${t("signup")}</a>`;
  const lang = `<button id="lg" class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-semibold" aria-label="Language">${getLang() === "en" ? "বাংলা" : "EN"}</button>`;
  return `<header class="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur"><div class="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
    <a href="#/" aria-label="UniCart" class="shrink-0"><img src="${logo}" alt="UniCart" class="h-11 w-auto"></a>
    <nav class="hidden items-center gap-1 lg:flex">${nav}</nav>
    <div class="flex items-center gap-2"><a href="#/cart" class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-semibold" aria-label="${t("cart")}">🛒 ${cartCount()}</a>${lang}<span class="hidden items-center gap-2 sm:flex">${auth}</span><button id="mn" class="rounded-lg border border-slate-300 px-2.5 py-1.5 lg:hidden" aria-label="Menu" aria-expanded="false">☰</button></div></div>
    <div id="mm" class="hidden border-t border-slate-200 bg-white px-4 py-3 lg:hidden"><nav class="grid gap-1">${nav}</nav><div class="mt-3 flex gap-2 sm:hidden">${auth}</div></div></header>
  <main class="min-h-[70vh]">${S.profile?.suspended ? `<div class="bg-red-600 px-4 py-2 text-center text-sm text-white">${getLang() === "en" ? "Your account is suspended. You can browse, but you cannot post or order." : "আপনার অ্যাকাউন্ট স্থগিত। আপনি দেখতে পারবেন, কিন্তু পোস্ট বা অর্ডার করতে পারবেন না।"}</div>` : ""}${inner}</main>
  <footer class="mt-16 bg-navy text-slate-300"><div class="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-4">
    <div><div class="text-xl font-extrabold text-white">UniCart</div><p class="mt-2 text-sm">${t("mission_d")}</p></div>
    <div><b class="text-white">${t("f_services")}</b><ul class="mt-2 space-y-1 text-sm"><li><a href="#/unimart">UniMart</a></li><li><a href="#/unitask">UniTask</a></li><li><a href="#/unidelivery">UniDelivery</a></li></ul></div>
    <div><b class="text-white">${t("nav_about")}</b><ul class="mt-2 space-y-1 text-sm"><li><a href="#/about">${t("nav_about")}</a></li><li><a href="#/contact">${t("nav_contact")}</a></li><li><a href="#/privacy">${t("f_privacy")}</a></li><li><a href="#/terms">${t("f_terms")}</a></li></ul></div>
    <div><b class="text-white">${t("f_contact")}</b><ul class="mt-2 space-y-1 text-sm"><li>${esc(CONTACT.email)}</li><li>${esc(CONTACT.phone)}</li><li>${esc(CONTACT.place)}</li></ul></div></div>
    <div class="border-t border-white/10 py-4 text-center text-xs">© ${new Date().getFullYear()} UniCart. ${t("f_rights")}</div></footer>`;
}

export function bindShell() {
  $("#lg")?.addEventListener("click", () => { setLang(getLang() === "en" ? "bn" : "en"); refresh(); });
  $("#lo")?.addEventListener("click", () => logout());
  const mn = $("#mn"), mm = $("#mm");
  mn?.addEventListener("click", () => { const o = mm.classList.toggle("hidden") === false; mn.setAttribute("aria-expanded", String(o)); });
}

export function toast(m: string) {
  const d = document.createElement("div"); d.textContent = m; d.setAttribute("role", "status");
  d.className = "fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-navy px-4 py-2 text-white shadow-lg";
  document.body.appendChild(d); setTimeout(() => d.remove(), 2200);
}

export const banner = (title: string, sub: string, bg = "bg-mart") => `<section class="${bg} text-white"><div class="mx-auto max-w-6xl px-4 py-10"><h1 class="text-3xl font-extrabold">${title}</h1><p class="mt-2 max-w-2xl text-white/85">${sub}</p></div></section>`;
export const reload = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
