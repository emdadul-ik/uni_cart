import { continueWithGoogle, loginEmail, resetPassword, signUpEmail } from "./auth.service";
import { getLang, t } from "../../core/i18n";
import { $ } from "../../core/ui";

const tx = (en: string, bn: string) => getLang() === "en" ? en : bn;
const MSG: Record<string, [string, string]> = {
  "auth/invalid-credential": ["Wrong email or password.", "ইমেইল বা পাসওয়ার্ড ভুল।"],
  "auth/wrong-password": ["Wrong email or password.", "ইমেইল বা পাসওয়ার্ড ভুল।"],
  "auth/user-not-found": ["No account found with this email.", "এই ইমেইলে কোনো অ্যাকাউন্ট নেই।"],
  "auth/invalid-email": ["Please enter a valid email address.", "সঠিক ইমেইল ঠিকানা দিন।"],
  "auth/email-already-in-use": ["This email already has an account. Try logging in.", "এই ইমেইলে আগেই অ্যাকাউন্ট আছে। লগইন করুন।"],
  "auth/weak-password": ["Password is too weak. Use at least 6 characters.", "পাসওয়ার্ড দুর্বল। কমপক্ষে ৬ অক্ষর দিন।"],
  "auth/too-many-requests": ["Too many attempts. Please wait a bit and try again.", "অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।"],
  "auth/network-request-failed": ["Network problem. Check your internet connection.", "নেটওয়ার্ক সমস্যা। ইন্টারনেট সংযোগ দেখুন।"],
  "auth/popup-blocked": ["The sign-in popup was blocked. Allow popups and try again.", "সাইন-ইন পপআপ আটকে গেছে। পপআপ চালু করে আবার চেষ্টা করুন।"]
};
const show = (message: string, bad: boolean) => {
  const el = document.getElementById("msg");
  if (!el) return;
  el.textContent = message;
  el.className = `rounded-xl px-3.5 py-2.5 text-sm font-medium ${bad ? "bg-red-500/10 text-red-600" : "bg-green-500/10 text-green-700"}`;
};
const err = (e: unknown) => {
  const error = e as { code?: string; message?: string };
  if (error.code === "auth/popup-closed-by-user" || error.code === "auth/cancelled-popup-request") return;
  const message = error.code && MSG[error.code];
  const fallback = error.code
    ? tx("Sign-in could not be completed. Please try again.", "সাইন-ইন সম্পন্ন হয়নি। আবার চেষ্টা করুন।")
    : error.message === t("pw_mismatch") ? error.message
      : tx("Sign-in could not be completed. Please try again.", "সাইন-ইন সম্পন্ন হয়নি। আবার চেষ্টা করুন।");
  show(message ? tx(message[0], message[1]) : fallback, true);
};
const ok = (message: string) => show(message, false);
const busy = (on: boolean) => {
  const button = document.getElementById("sb") as HTMLButtonElement | null;
  if (!button) return;
  button.disabled = on;
  button.setAttribute("aria-busy", String(on));
  button.querySelector("[data-sp]")?.classList.toggle("hidden", !on);
};
const SPIN = `<svg data-sp class="hidden h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" opacity=".25"/><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;
const gBtn = `<button type="button" id="gg" class="btn btn-ghost w-full gap-3 border-slate-200 bg-white hover:border-blue-200 hover:bg-blue-50"><span class="grid h-6 w-6 place-items-center rounded-full border border-slate-200 text-sm font-extrabold text-slate-700">G</span>${t("google")}</button><div class="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-slate-400"><span class="h-px flex-1 bg-slate-200"></span>${t("or")}<span class="h-px flex-1 bg-slate-200"></span></div>`;
const field = (id: string, label: string, type = "text", extra = "") => {
  const password = type === "password";
  return `<label class="grid gap-1.5 text-sm font-semibold">${label}<span class="relative block"><input id="${id}" type="${type}" class="input ${password ? "pr-11" : ""}" required ${extra}>${password ? `<button type="button" data-eye class="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-slate-400 transition hover:text-brand" aria-label="${tx("Show password", "পাসওয়ার্ড দেখুন")}"><svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg></button>` : ""}</span></label>`;
};
const done = () => { location.hash = "#/profile"; };
const ROLE_OPTIONS = ["seller", "task_provider", "delivery_partner"];
const roleChoices = () => ROLE_OPTIONS.map((role) => `<label class="group cursor-pointer">
  <input type="checkbox" value="${role}" class="role peer sr-only">
  <span class="flex min-h-12 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-blue-300 peer-checked:border-blue-500 peer-checked:bg-blue-50 peer-checked:text-blue-700 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-500">
    <span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-black text-slate-500">${role === "seller" ? "S" : role === "task_provider" ? "T" : "D"}</span>
    ${t("r_" + role)}
  </span>
</label>`).join("");

const bindCommon = () => {
  const googleButton = $("#gg") as HTMLButtonElement;
  googleButton.addEventListener("click", async () => {
    if (googleButton.disabled) return;
    googleButton.disabled = true;
    googleButton.setAttribute("aria-busy", "true");
    try { await continueWithGoogle(); done(); }
    catch (error) { err(error); }
    finally {
      googleButton.disabled = false;
      googleButton.removeAttribute("aria-busy");
    }
  });
  document.querySelectorAll<HTMLElement>("[data-eye]").forEach((button) => button.addEventListener("click", () => {
    const input = button.parentElement?.querySelector("input");
    if (!input) return;
    const showPassword = input.type === "password";
    input.type = showPassword ? "text" : "password";
    button.classList.toggle("text-brand", showPassword);
    button.setAttribute("aria-label", showPassword ? tx("Hide password", "পাসওয়ার্ড লুকান") : tx("Show password", "পাসওয়ার্ড দেখুন"));
  }));
};

export function loginPage() {
  return { html: `<section class="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16"><div class="grid overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_24px_70px_rgba(15,23,42,.09)] lg:grid-cols-[.9fr_1.1fr]"><aside class="relative isolate hidden overflow-hidden bg-gradient-to-br from-[#101d3a] via-blue-950 to-indigo-900 p-10 text-white lg:flex lg:flex-col lg:justify-between"><div class="soft-grid absolute inset-0 -z-10 opacity-60"></div><div><span class="text-2xl font-black tracking-tight">UniCart<span class="text-blue-400">.</span></span><div class="mt-16 inline-flex rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-blue-100">CITY UNIVERSITY</div><h2 class="mt-5 text-4xl font-extrabold leading-tight">${t("hero_title")}</h2><p class="mt-4 max-w-sm text-sm leading-7 text-slate-300">${t("hero_sub")}</p></div><div class="flex gap-3 text-xs font-semibold text-slate-300"><span>✓ UniMart</span><span>✓ UniTask</span><span>✓ UniDelivery</span></div></aside><div class="p-5 sm:p-9 lg:p-12"><div class="mx-auto max-w-md"><span class="section-kicker">WELCOME TO UNICART</span><h1 class="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">${t("welcome_back")}</h1><p class="mt-2 text-sm text-slate-500">Sign in to continue to your campus services.</p><div class="mt-6">${gBtn}
    <form id="f" class="grid gap-3">${field("em", t("email"), "email", 'autocomplete="email"')}${field("pw", t("password"), "password", 'autocomplete="current-password"')}
    <p id="msg" role="alert" aria-live="polite"></p><button id="sb" class="btn btn-primary">${SPIN}${t("login")}</button></form>
    <button id="fp" class="mt-3 text-sm text-brand">${t("forgot")}</button>
    <p class="mt-4 text-sm text-slate-600">${t("no_account")} <a class="font-semibold text-brand" href="#/signup">${t("signup")}</a></p></div></div></div></section>`,
  bind() {
    bindCommon();
    let submitting = false;
    $<HTMLFormElement>("#f").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submitting) return;
      submitting = true;
      busy(true);
      try { await loginEmail($<HTMLInputElement>("#em").value.trim(), $<HTMLInputElement>("#pw").value); done(); }
      catch (error) { err(error); }
      finally { submitting = false; busy(false); }
    });
    const resetButton = $("#fp") as HTMLButtonElement;
    resetButton.addEventListener("click", async () => {
      const email = $<HTMLInputElement>("#em").value.trim();
      if (!email || resetButton.disabled) return ok(t("enter_email"));
      resetButton.disabled = true;
      resetButton.setAttribute("aria-busy", "true");
      try { await resetPassword(email); ok(t("reset_sent")); }
      catch (error) { err(error); }
      finally {
        resetButton.disabled = false;
        resetButton.removeAttribute("aria-busy");
      }
    });
  } };
}
export function signupPage() {
    return { html: `<section class="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16"><div class="grid overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_24px_70px_rgba(15,23,42,.09)] lg:grid-cols-[.9fr_1.1fr]"><aside class="relative isolate hidden overflow-hidden bg-gradient-to-br from-[#101d3a] via-violet-950 to-indigo-900 p-10 text-white lg:flex lg:flex-col lg:justify-between"><div class="soft-grid absolute inset-0 -z-10 opacity-60"></div><div><span class="text-2xl font-black tracking-tight">UniCart<span class="text-violet-300">.</span></span><div class="mt-16 inline-flex rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-violet-100">JOIN THE CAMPUS COMMUNITY</div><h2 class="mt-5 text-4xl font-extrabold leading-tight">${t("hero_title")}</h2><p class="mt-4 max-w-sm text-sm leading-7 text-violet-100/85">${t("hero_sub")}</p></div><div class="flex gap-3 text-xs font-semibold text-violet-100"><span>✓ UniMart</span><span>✓ UniTask</span><span>✓ UniDelivery</span></div></aside><div class="p-5 sm:p-9 lg:p-12"><div class="mx-auto max-w-md"><span class="section-kicker">GET STARTED</span><h1 class="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">${t("create_acc")}</h1><p class="mt-2 text-sm text-slate-500">Create one account for all campus services.</p><div class="mt-6">${gBtn}
    <form id="f" class="grid gap-3">${field("fn", t("full_name"), "text", 'autocomplete="name" maxlength="60"')}${field("em", t("email"), "email", 'autocomplete="email"')}${field("ph", t("phone"), "tel", 'autocomplete="tel"')}
    ${field("pw", t("password"), "password", 'minlength="6" autocomplete="new-password"')}${field("pw2", t("confirm_pw"), "password", 'minlength="6" autocomplete="new-password"')}
    <fieldset class="grid gap-2">
      <legend class="text-sm font-semibold text-slate-700">${t("also_i_want")}</legend>
      <div class="grid gap-2 sm:grid-cols-3">${roleChoices()}</div>
      <p class="text-xs leading-5 text-slate-500">${t("verify_email_role_note")}</p>
    </fieldset>
    <p id="msg" role="alert" aria-live="polite"></p><button id="sb" class="btn btn-primary">${SPIN}${t("signup")}</button>
    <p class="text-center text-xs leading-5 text-slate-500">${tx("By signing up you agree to our", "সাইনআপ করে আপনি আমাদের")} <a class="font-semibold text-brand hover:underline" href="#/terms">${tx("Terms", "শর্তাবলী")}</a> ${tx("and", "ও")} <a class="font-semibold text-brand hover:underline" href="#/privacy">${tx("Privacy Policy", "গোপনীয়তা নীতি")}</a>.</p></form>
    <p class="mt-4 text-sm text-slate-600">${t("have_account")} <a class="font-semibold text-brand" href="#/login">${t("login")}</a></p></div></div></div></section>`,
  bind() {
    bindCommon();
    const value = (id: string) => $<HTMLInputElement>("#" + id).value.trim();
    let submitting = false;
    $<HTMLFormElement>("#f").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submitting) return;
      const fullName = value("fn");
      if (!fullName || fullName.length > 60) {
        show(tx("Enter your name (up to 60 characters).", "আপনার নাম লিখুন (সর্বোচ্চ ৬০ অক্ষর)।"), true);
        return;
      }
      if ($<HTMLInputElement>("#pw").value !== $<HTMLInputElement>("#pw2").value) return err(new Error(t("pw_mismatch")));
      const phone = value("ph");
      const digits = phone.replace(/\D/g, "");
      if (!/^[0-9+() -]{6,30}$/.test(phone) || digits.length < 6 || digits.length > 15) {
        show(tx("Enter a valid phone number with 6–15 digits.", "৬–১৫ সংখ্যার একটি সঠিক ফোন নম্বর দিন।"), true);
        return;
      }
      const roleInterests = Array.from(document.querySelectorAll<HTMLInputElement>(".role:checked")).map((checkbox) => checkbox.value);
      submitting = true;
      busy(true);
      try {
        await signUpEmail({ fullName, email: value("em"), phone, password: $<HTMLInputElement>("#pw").value, roleInterests });
        done();
      } catch (error) { err(error); }
      finally { submitting = false; busy(false); }
    });
  } };
}
