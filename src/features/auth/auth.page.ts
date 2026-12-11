import { continueWithGoogle, loginEmail, resetPassword, signUpEmail } from "./auth.service";
import { t } from "../../core/i18n";
import { $ } from "../../core/ui";

const err = (e: unknown) => { const el = $("#msg"); el.textContent = (e as { code?: string; message?: string }).code || String(e); el.className = "text-sm text-red-600"; };
const ok = (m: string) => { const el = $("#msg"); el.textContent = m; el.className = "text-sm text-green-700"; };
const gBtn = `<button type="button" id="gg" class="btn btn-ghost w-full">${t("google")}</button><div class="my-4 text-center text-sm text-slate-500">${t("or")}</div>`;
const field = (id: string, label: string, type = "text", extra = "") => `<label class="grid gap-1 text-sm font-medium">${label}<input id="${id}" type="${type}" class="input" required ${extra}></label>`;
const done = () => { location.hash = "#/dashboard"; };

export function loginPage() {
  return { html: `<section class="mx-auto max-w-md px-4 py-14"><div class="card"><h1 class="text-2xl font-bold">${t("welcome_back")}</h1><div class="mt-5">${gBtn}
    <form id="f" class="grid gap-3">${field("em", t("email"), "email", 'autocomplete="email"')}${field("pw", t("password"), "password", 'autocomplete="current-password"')}
    <p id="msg" role="alert"></p><button class="btn btn-primary">${t("login")}</button></form>
    <button id="fp" class="mt-3 text-sm text-brand">${t("forgot")}</button>
    <p class="mt-4 text-sm text-slate-600">${t("no_account")} <a class="font-semibold text-brand" href="#/signup">${t("signup")}</a></p></div></div></section>`,
  bind() {
    $("#gg").addEventListener("click", () => continueWithGoogle().then(done).catch(err));
    $<HTMLFormElement>("#f").addEventListener("submit", (e) => { e.preventDefault(); loginEmail($<HTMLInputElement>("#em").value.trim(), $<HTMLInputElement>("#pw").value).then(done).catch(err); });
    $("#fp").addEventListener("click", () => { const em = $<HTMLInputElement>("#em").value.trim(); if (!em) return ok(t("enter_email")); resetPassword(em).then(() => ok(t("reset_sent"))).catch(err); });
  } };
}
export function signupPage() {
  const roles = ["seller", "task_provider", "delivery_partner"].map((r) => `<label class="flex items-center gap-2 text-sm"><input type="checkbox" value="${r}" class="role h-4 w-4"> ${t("r_" + r)}</label>`).join("");
  return { html: `<section class="mx-auto max-w-md px-4 py-14"><div class="card"><h1 class="text-2xl font-bold">${t("create_acc")}</h1><div class="mt-5">${gBtn}
    <form id="f" class="grid gap-3">${field("fn", t("full_name"), "text", 'autocomplete="name" maxlength="60"')}${field("em", t("email"), "email", 'autocomplete="email"')}${field("ph", t("phone"), "tel", 'autocomplete="tel"')}
    ${field("pw", t("password"), "password", 'minlength="6" autocomplete="new-password"')}${field("pw2", t("confirm_pw"), "password", 'minlength="6" autocomplete="new-password"')}
    <fieldset class="grid gap-2"><legend class="text-sm font-medium">${t("also_i_want")}</legend>${roles}<p class="text-xs text-slate-500">${t("role_approval_note")}</p></fieldset>
    <p id="msg" role="alert"></p><button class="btn btn-primary">${t("signup")}</button></form>
    <p class="mt-4 text-sm text-slate-600">${t("have_account")} <a class="font-semibold text-brand" href="#/login">${t("login")}</a></p></div></div></section>`,
  bind() {
    const v = (id: string) => $<HTMLInputElement>("#" + id).value.trim();
    $("#gg").addEventListener("click", () => continueWithGoogle().then(done).catch(err));
    $<HTMLFormElement>("#f").addEventListener("submit", (e) => {
      e.preventDefault();
      if ($<HTMLInputElement>("#pw").value !== $<HTMLInputElement>("#pw2").value) return err(new Error(t("pw_mismatch")));
      const extraRoles = Array.from(document.querySelectorAll<HTMLInputElement>(".role:checked")).map((c) => c.value);
      signUpEmail({ fullName: v("fn"), email: v("em"), phone: v("ph"), password: $<HTMLInputElement>("#pw").value, extraRoles }).then(done).catch(err);
    });
  } };
}
