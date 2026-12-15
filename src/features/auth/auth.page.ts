import { continueWithGoogle, loginEmail, resetPassword, signUpEmail } from "./auth.service";
import { t } from "../../core/i18n";
import { $ } from "../../core/ui";

const err = (e: unknown) => { const el = $("#msg"); el.textContent = (e as { code?: string; message?: string }).code || String(e); el.className = "text-sm text-red-600"; };
const ok = (m: string) => { const el = $("#msg"); el.textContent = m; el.className = "text-sm text-green-700"; };
const gBtn = `<button type="button" id="gg" class="btn btn-ghost w-full border-slate-200 bg-white hover:border-blue-200 hover:bg-blue-50"><span class="grid h-6 w-6 place-items-center rounded-full border border-slate-200 text-sm font-extrabold text-slate-700">G</span>${t("google")}</button><div class="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-slate-400"><span class="h-px flex-1 bg-slate-200"></span>${t("or")}<span class="h-px flex-1 bg-slate-200"></span></div>`;
const field = (id: string, label: string, type = "text", extra = "") => `<label class="grid gap-1 text-sm font-medium">${label}<input id="${id}" type="${type}" class="input" required ${extra}></label>`;
const done = () => { location.hash = "#/dashboard"; };

export function loginPage() {
  return { html: `<section class="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16"><div class="grid overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_24px_70px_rgba(15,23,42,.09)] lg:grid-cols-[.9fr_1.1fr]"><aside class="relative isolate hidden overflow-hidden bg-gradient-to-br from-[#101d3a] via-blue-950 to-indigo-900 p-10 text-white lg:flex lg:flex-col lg:justify-between"><div class="soft-grid absolute inset-0 -z-10 opacity-60"></div><div><span class="text-2xl font-black tracking-tight">UniCart<span class="text-blue-400">.</span></span><div class="mt-16 inline-flex rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-blue-100">CITY UNIVERSITY</div><h2 class="mt-5 text-4xl font-extrabold leading-tight">${t("hero_title")}</h2><p class="mt-4 max-w-sm text-sm leading-7 text-slate-300">${t("hero_sub")}</p></div><div class="flex gap-3 text-xs font-semibold text-slate-300"><span>✓ UniMart</span><span>✓ UniTask</span><span>✓ UniDelivery</span></div></aside><div class="p-5 sm:p-9 lg:p-12"><div class="mx-auto max-w-md"><span class="section-kicker">WELCOME TO UNICART</span><h1 class="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">${t("welcome_back")}</h1><p class="mt-2 text-sm text-slate-500">Sign in to continue to your campus services.</p><div class="mt-6">${gBtn}
    <form id="f" class="grid gap-3">${field("em", t("email"), "email", 'autocomplete="email"')}${field("pw", t("password"), "password", 'autocomplete="current-password"')}
    <p id="msg" role="alert"></p><button class="btn btn-primary">${t("login")}</button></form>
    <button id="fp" class="mt-3 text-sm text-brand">${t("forgot")}</button>
    <p class="mt-4 text-sm text-slate-600">${t("no_account")} <a class="font-semibold text-brand" href="#/signup">${t("signup")}</a></p></div></div></div></section>`,
  bind() {
    $("#gg").addEventListener("click", () => continueWithGoogle().then(done).catch(err));
    $<HTMLFormElement>("#f").addEventListener("submit", (e) => { e.preventDefault(); loginEmail($<HTMLInputElement>("#em").value.trim(), $<HTMLInputElement>("#pw").value).then(done).catch(err); });
    $("#fp").addEventListener("click", () => { const em = $<HTMLInputElement>("#em").value.trim(); if (!em) return ok(t("enter_email")); resetPassword(em).then(() => ok(t("reset_sent"))).catch(err); });
  } };
}
export function signupPage() {
    return { html: `<section class="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16"><div class="grid overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_24px_70px_rgba(15,23,42,.09)] lg:grid-cols-[.9fr_1.1fr]"><aside class="relative isolate hidden overflow-hidden bg-gradient-to-br from-[#101d3a] via-violet-950 to-indigo-900 p-10 text-white lg:flex lg:flex-col lg:justify-between"><div class="soft-grid absolute inset-0 -z-10 opacity-60"></div><div><span class="text-2xl font-black tracking-tight">UniCart<span class="text-violet-300">.</span></span><div class="mt-16 inline-flex rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-violet-100">JOIN THE CAMPUS COMMUNITY</div><h2 class="mt-5 text-4xl font-extrabold leading-tight">${t("hero_title")}</h2><p class="mt-4 max-w-sm text-sm leading-7 text-violet-100/85">${t("hero_sub")}</p></div><div class="flex gap-3 text-xs font-semibold text-violet-100"><span>✓ UniMart</span><span>✓ UniTask</span><span>✓ UniDelivery</span></div></aside><div class="p-5 sm:p-9 lg:p-12"><div class="mx-auto max-w-md"><span class="section-kicker">GET STARTED</span><h1 class="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">${t("create_acc")}</h1><p class="mt-2 text-sm text-slate-500">Create one account for all campus services.</p><div class="mt-6">${gBtn}
    <form id="f" class="grid gap-3">${field("fn", t("full_name"), "text", 'autocomplete="name" maxlength="60"')}${field("em", t("email"), "email", 'autocomplete="email"')}${field("ph", t("phone"), "tel", 'autocomplete="tel"')}
    ${field("pw", t("password"), "password", 'minlength="6" autocomplete="new-password"')}${field("pw2", t("confirm_pw"), "password", 'minlength="6" autocomplete="new-password"')}
    <p class="text-xs text-slate-500">${t("verify_email_role_note")}</p>
    <p id="msg" role="alert"></p><button class="btn btn-primary">${t("signup")}</button></form>
    <p class="mt-4 text-sm text-slate-600">${t("have_account")} <a class="font-semibold text-brand" href="#/login">${t("login")}</a></p></div></div></div></section>`,
  bind() {
    const v = (id: string) => $<HTMLInputElement>("#" + id).value.trim();
    $("#gg").addEventListener("click", () => continueWithGoogle().then(done).catch(err));
    $<HTMLFormElement>("#f").addEventListener("submit", (e) => {
      e.preventDefault();
      if ($<HTMLInputElement>("#pw").value !== $<HTMLInputElement>("#pw2").value) return err(new Error(t("pw_mismatch")));
      signUpEmail({ fullName: v("fn"), email: v("em"), phone: v("ph"), password: $<HTMLInputElement>("#pw").value }).then(() => { location.hash = "#/dashboard"; }).catch(err);
    });
  } };
}
