import { continueWithGoogle, loginEmail, resetPassword, signUpEmail } from "./auth.service";
import { getLang, t } from "../../core/i18n";
import { $ } from "../../core/ui";

const tx = (en: string, bn: string) => (getLang() === "en" ? en : bn);
const done = () => { location.hash = "#/profile"; }; // লগইন/সাইনআপের পর প্রোফাইলে যায়

/* ---------- বার্তা ---------- */
const MSG: Record<string, [string, string]> = {
  "auth/invalid-credential": ["Wrong email or password.", "ইমেইল বা পাসওয়ার্ড ভুল।"],
  "auth/wrong-password": ["Wrong email or password.", "ইমেইল বা পাসওয়ার্ড ভুল।"],
  "auth/user-not-found": ["No account found with this email.", "এই ইমেইলে কোনো অ্যাকাউন্ট নেই।"],
  "auth/invalid-email": ["Please enter a valid email address.", "সঠিক ইমেইল ঠিকানা দিন।"],
  "auth/email-already-in-use": ["This email already has an account. Try logging in.", "এই ইমেইলে আগেই অ্যাকাউন্ট আছে। লগইন করুন।"],
  "auth/weak-password": ["Password is too weak. Use at least 6 characters.", "পাসওয়ার্ড দুর্বল। কমপক্ষে ৬ অক্ষর দিন।"],
  "auth/too-many-requests": ["Too many attempts. Please wait a bit and try again.", "অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।"],
  "auth/network-request-failed": ["Network problem. Check your internet connection.", "নেটওয়ার্ক সমস্যা। ইন্টারনেট সংযোগ দেখুন।"],
  "auth/popup-blocked": ["The sign-in popup was blocked. Allow popups and try again.", "সাইন-ইন পপআপ আটকে গেছে। পপআপ চালু করে আবার চেষ্টা করুন।"],
};
const show = (m: string, bad: boolean) => {
  const el = document.getElementById("msg"); if (!el) return;
  el.textContent = m;
  el.className = `rounded-xl px-3.5 py-2.5 text-sm font-medium ${bad ? "bg-red-500/10 text-red-600" : "bg-green-500/10 text-green-700 dark:text-green-400"}`;
};
const err = (e: unknown) => {
  const x = e as { code?: string; message?: string };
  if (x.code === "auth/popup-closed-by-user" || x.code === "auth/cancelled-popup-request") return;
  const m = x.code && MSG[x.code];
  show(m ? tx(m[0], m[1]) : x.message || x.code || String(e), true);
};
const ok = (m: string) => show(m, false);
const busy = (on: boolean) => {
  const b = document.getElementById("sb") as HTMLButtonElement | null; if (!b) return;
  b.disabled = on; b.querySelector("[data-sp]")?.classList.toggle("hidden", !on);
};

/* ---------- UI অংশ ---------- */
const svg = (d: string, c = "h-5 w-5") => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const GOOGLE = `<svg viewBox="0 0 24 24" class="h-5 w-5" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.2 21.3 7.27 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.27 0 3.2 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"/></svg>`;
const EYE = svg(`<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>`, "h-5 w-5");
const SPIN = `<svg data-sp class="hidden h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" opacity=".25"/><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;
const CHECK = svg(`<path d="M20 6 9 17l-5-5"/>`, "h-4 w-4");

const gBtn = `<button type="button" id="gg" class="btn btn-ghost w-full gap-3">${GOOGLE}${t("google")}</button>
  <div class="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-slate-400"><span class="h-px flex-1 bg-line"></span>${t("or")}<span class="h-px flex-1 bg-line"></span></div>`;

const field = (id: string, label: string, type = "text", extra = "") => {
  const pw = type === "password";
  return `<label class="grid gap-1.5 text-sm font-semibold">${label}<span class="relative block"><input id="${id}" type="${type}" class="input ${pw ? "pr-11" : ""}" required ${extra}>${pw ? `<button type="button" data-eye class="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-slate-400 transition hover:text-brand" aria-label="${tx("Show password", "পাসওয়ার্ড দেখুন")}">${EYE}</button>` : ""}</span></label>`;
};

const submit = (label: string) => `<button id="sb" class="btn btn-primary btn-lg w-full">${SPIN}${label}</button>`;

const perks = () => [
  tx("Buy & sell safely inside your campus", "ক্যাম্পাসের ভেতরেই নিরাপদে কিনুন ও বেচুন"),
  tx("Get small tasks done by fellow students", "সহপাঠীদের দিয়ে ছোট কাজ করিয়ে নিন"),
  tx("Send parcels with live status updates", "লাইভ আপডেটসহ পার্সেল পাঠান"),
].map((p) => `<li class="flex items-start gap-3"><span class="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/20">${CHECK}</span><span>${p}</span></li>`).join("");

const shellPage = (title: string, sub: string, form: string) => `<section class="mx-auto grid max-w-5xl gap-0 px-4 py-8 sm:py-12 lg:grid-cols-5">
  <aside class="relative hidden flex-col justify-between overflow-hidden rounded-l-3xl bg-gradient-to-br from-navy via-brand to-task p-10 text-white lg:col-span-2 lg:flex">
    <div class="dots pointer-events-none absolute inset-0 opacity-60"></div><div class="pointer-events-none absolute -bottom-16 -right-10 h-60 w-60 rounded-full bg-white/15 blur-2xl"></div>
    <div class="relative"><div class="text-2xl font-extrabold tracking-tight">UniCart</div><h2 class="mt-8 text-3xl font-extrabold leading-tight">${tx("Your campus, in one app.", "আপনার ক্যাম্পাস, এক অ্যাপে।")}</h2></div>
    <ul class="relative mt-8 grid gap-4 text-white/90">${perks()}</ul>
  </aside>
  <div class="card rounded-3xl p-6 shadow-xl sm:p-10 lg:col-span-3 lg:rounded-l-none"><h1 class="text-2xl font-extrabold tracking-tight sm:text-3xl">${title}</h1><p class="mt-1 text-sm text-slate-500">${sub}</p><div class="mt-6">${form}</div></div></section>`;

const bindCommon = () => {
  $("#gg").addEventListener("click", () => continueWithGoogle().then(done).catch(err));
  document.querySelectorAll<HTMLElement>("[data-eye]").forEach((b) => b.addEventListener("click", () => {
    const i = b.parentElement!.querySelector("input")!, s = i.type === "password";
    i.type = s ? "text" : "password"; b.classList.toggle("text-brand", s);
    b.setAttribute("aria-label", s ? tx("Hide password", "পাসওয়ার্ড লুকান") : tx("Show password", "পাসওয়ার্ড দেখুন"));
  }));
};

/* ---------- লগইন ---------- */
export function loginPage() {
  return { html: shellPage(t("welcome_back"), tx("Log in to continue to your account.", "আপনার অ্যাকাউন্টে ঢুকতে লগইন করুন।"), `${gBtn}
    <form id="f" class="grid gap-4">${field("em", t("email"), "email", 'autocomplete="email"')}${field("pw", t("password"), "password", 'autocomplete="current-password"')}
    <div class="-mt-1 text-right"><button type="button" id="fp" class="text-sm font-semibold text-brand hover:underline">${t("forgot")}</button></div>
    <p id="msg" role="alert"></p>${submit(t("login"))}</form>
    <p class="mt-6 text-center text-sm text-slate-600">${t("no_account")} <a class="link" href="#/signup">${t("signup")}</a></p>`),
  bind() {
    bindCommon();
    $<HTMLFormElement>("#f").addEventListener("submit", (e) => {
      e.preventDefault(); busy(true);
      loginEmail($<HTMLInputElement>("#em").value.trim(), $<HTMLInputElement>("#pw").value).then(done).catch(err).finally(() => busy(false));
    });
    $("#fp").addEventListener("click", () => { const em = $<HTMLInputElement>("#em").value.trim(); if (!em) return ok(t("enter_email")); resetPassword(em).then(() => ok(t("reset_sent"))).catch(err); });
  } };
}

/* ---------- সাইনআপ ---------- */
export function signupPage() {
  const ROLEI: Record<string, string> = {
    seller: svg(`<path d="M3 9l1-5h16l1 5"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>`, "h-4 w-4"),
    task_provider: svg(`<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>`, "h-4 w-4"),
    delivery_partner: svg(`<path d="M2 6h11v10H2zM13 10h4l3 3v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>`, "h-4 w-4"),
  };
  const roles = ["seller", "task_provider", "delivery_partner"].map((r) => `<label class="cursor-pointer"><input type="checkbox" value="${r}" class="role peer sr-only"><span class="flex items-center gap-2.5 rounded-xl border border-line px-3.5 py-2.5 text-sm font-medium transition hover:border-brand/50 peer-checked:border-brand peer-checked:bg-brand/10 peer-checked:text-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">${ROLEI[r]}${t("r_" + r)}</span></label>`).join("");
  return { html: shellPage(t("create_acc"), tx("Join in less than a minute.", "এক মিনিটেরও কম সময়ে যোগ দিন।"), `${gBtn}
    <form id="f" class="grid gap-4">
      <div class="grid gap-4 sm:grid-cols-2">${field("fn", t("full_name"), "text", 'autocomplete="name" maxlength="60"')}${field("ph", t("phone"), "tel", 'autocomplete="tel"')}</div>
      ${field("em", t("email"), "email", 'autocomplete="email"')}
      <div class="grid gap-4 sm:grid-cols-2">${field("pw", t("password"), "password", 'minlength="6" autocomplete="new-password"')}${field("pw2", t("confirm_pw"), "password", 'minlength="6" autocomplete="new-password"')}</div>
      <fieldset class="grid gap-2"><legend class="mb-1 text-sm font-semibold">${t("also_i_want")}</legend><div class="grid gap-2 sm:grid-cols-3">${roles}</div></fieldset>
      <p id="msg" role="alert"></p>${submit(t("signup"))}
      <p class="text-center text-xs text-slate-500">${tx("By signing up you agree to our", "সাইনআপ করে আপনি আমাদের")} <a class="link" href="#/terms">${tx("Terms", "শর্তাবলী")}</a> ${tx("and", "ও")} <a class="link" href="#/privacy">${tx("Privacy Policy", "গোপনীয়তা নীতি")}</a>${tx(".", " মেনে নিচ্ছেন।")}</p></form>
    <p class="mt-6 text-center text-sm text-slate-600">${t("have_account")} <a class="link" href="#/login">${t("login")}</a></p>`),
  bind() {
    bindCommon();
    const v = (id: string) => $<HTMLInputElement>("#" + id).value.trim();
    $<HTMLFormElement>("#f").addEventListener("submit", (e) => {
      e.preventDefault();
      if ($<HTMLInputElement>("#pw").value !== $<HTMLInputElement>("#pw2").value) return err(new Error(t("pw_mismatch")));
      const extraRoles = Array.from(document.querySelectorAll<HTMLInputElement>(".role:checked")).map((c) => c.value);
      busy(true);
      signUpEmail({ fullName: v("fn"), email: v("em"), phone: v("ph"), password: $<HTMLInputElement>("#pw").value, extraRoles }).then(done).catch(err).finally(() => busy(false));
    });
  } };
}
