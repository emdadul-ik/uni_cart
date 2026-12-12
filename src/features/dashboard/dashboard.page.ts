import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, setLang, t } from "../../core/i18n";
import { S, hasRole, refresh } from "../../core/state";
import { $, banner, esc, toast } from "../../core/ui";
import { uploadPublicImage } from "../../core/storage";
import { checkEmailVerified, resendVerificationEmail } from "../auth/auth.service";

const shrink = (f: File) => new Promise<Blob>((ok, no) => {
  const r = new FileReader(); r.onerror = no;
  r.onload = () => { const i = new Image(); i.onerror = no; i.onload = () => {
    const k = Math.min(1, 256 / Math.max(i.width, i.height)), c = document.createElement("canvas");
    c.width = i.width * k; c.height = i.height * k; c.getContext("2d")!.drawImage(i, 0, 0, c.width, c.height);
    c.toBlob((blob) => blob ? ok(blob) : no(new Error("image_encode_failed")), "image/jpeg", 0.8);
  }; i.src = r.result as string; };
  r.readAsDataURL(f);
});

const count = async (col: string, uid: string, field = "customerId") => (await getDocs(query(collection(db, col), where(field, "==", uid))).catch(() => null))?.size ?? 0;

export async function dashboardPage() {
  const uid = S.user!.uid, name = S.profile?.fullName || S.user!.displayName || "";
  const [o, k, d] = await Promise.all([count("orders", uid), count("tasks", uid), count("deliveries", uid)]);
  const links: [string, string][] = [["orders", "my_orders"], ["mytasks", "my_tasks"], ["deliveries", "my_deliveries"], ["notifications", "notifications"], ["profile", "profile"]];
  if (hasRole("seller")) links.push(["seller", "my_products"]);
  if (hasRole("admin")) links.push(["admin", "admin"]);
  const stat = (n: number, l: string) => `<div class="card"><div class="text-3xl font-extrabold">${n}</div><div class="text-slate-500">${t(l)}</div></div>`;
  const verificationNotice = S.user?.emailVerified ? "" : '<div class="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"><b>' + t("verify_email_title") + '</b><p class="mt-1 text-sm">' + t("verify_email_description") + '</p><div class="mt-3 flex flex-wrap gap-2"><button id="verify-resend" class="btn btn-primary">' + t("verify_email_resend") + '</button><button id="verify-check" class="btn btn-ghost">' + t("verify_email_check") + '</button></div></div>';
  return { html: `${banner(`${t("hello")}, ${esc(name)}`, t("recent"), "bg-navy")}<section class="mx-auto max-w-5xl px-4 py-8">${verificationNotice}${S.profile?.photoURL ? `<img src="${esc(S.profile.photoURL)}" alt="" class="mb-4 h-20 w-20 rounded-full object-cover">` : ""}
    <div class="grid gap-4 sm:grid-cols-3">${stat(o, "n_orders")}${stat(k, "n_tasks")}${stat(d, "n_deliv")}</div>
    <h2 class="mt-8 text-xl font-bold">${t("roles_l")}</h2><div class="mt-3 flex flex-wrap gap-2">${(S.profile?.roles || []).map((r) => `<span class="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold">${esc(r)}</span>`).join("")}</div>
    <h2 class="mt-8 text-xl font-bold">${t("quick")}</h2><div class="mt-3 grid gap-3 sm:grid-cols-3">${links.map(([r, k2]) => `<a class="card font-semibold hover:shadow-md" href="#/${r}">${t(k2)} →</a>`).join("")}</div></section>`,
  bind() {
    $("#verify-resend")?.addEventListener("click", async () => {
      try {
        const verified = await resendVerificationEmail();
        toast(verified ? t("verify_email_verified") : t("verify_email_sent"));
      } catch {
        toast("error");
      }
    });
    $("#verify-check")?.addEventListener("click", async () => {
      try {
        const verified = await checkEmailVerified();
        toast(verified ? t("verify_email_verified") : t("verify_email_required"));
        if (verified) refresh();
      } catch {
        toast("error");
      }
    });
  } };
}

export function profilePage() {
  const p = S.profile;
  return { html: `${banner(t("profile"), t("settings"), "bg-navy")}<section class="mx-auto max-w-md px-4 py-8"><form id="pf" class="card grid gap-3">
    <label class="grid gap-1 text-sm font-medium">${t("full_name")}<input id="fn" class="input" required maxlength="60" value="${esc(p?.fullName || "")}"></label>
    <label class="grid gap-1 text-sm font-medium">${t("email")}<input class="input bg-slate-50" disabled value="${esc(p?.email || S.user?.email || "")}"></label>
    <label class="grid gap-1 text-sm font-medium">${t("phone")}<input id="ph" type="tel" class="input" value="${esc(p?.phone || "")}"></label>
    <label class="grid gap-1 text-sm font-medium">${getLang() === "en" ? "Profile photo (optional)" : "প্রোফাইল ছবি (ঐচ্ছিক)"}<input id="pph" type="file" accept="image/jpeg,image/png,image/webp" class="input"></label>
    <label class="grid gap-1 text-sm font-medium">${t("pref_lang")}<select id="lg2" class="input"><option value="en" ${getLang() === "en" ? "selected" : ""}>English</option><option value="bn" ${getLang() === "bn" ? "selected" : ""}>বাংলা</option></select></label>
    <button class="btn btn-primary">${t("save")}</button></form></section>`,
  bind() {
    $<HTMLFormElement>("#pf").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const data: Record<string, string> = { fullName: $<HTMLInputElement>("#fn").value.trim(), phone: $<HTMLInputElement>("#ph").value.trim(), preferredLanguage: $<HTMLSelectElement>("#lg2").value };
        const pic = $<HTMLInputElement>("#pph").files?.[0];
        if (pic) {
          if (!/^image\/(jpeg|png|webp)$/.test(pic.type) || pic.size > 3 * 1024 * 1024) { toast("JPG, PNG or WebP, under 3 MB"); return; }
          data.photoURL = await uploadPublicImage("profiles", S.user!.uid, await shrink(pic), "profile.jpg");
        }
        await updateDoc(doc(db, "users", S.user!.uid), { ...data, updatedAt: serverTimestamp() });
        if (S.profile) Object.assign(S.profile, data);
        setLang(data.preferredLanguage as "en" | "bn"); toast(t("saved")); refresh();
      } catch (error) {
        toast(error instanceof Error ? error.message : "error");
      }
    });
  } };
}

type N = { id: string; text: string; textBn?: string; read: boolean; createdAt?: { seconds: number } };
export async function notificationsPage() {
  const s = await getDocs(query(collection(db, "notifications"), where("userId", "==", S.user!.uid))).catch(() => null);
  const list = (s?.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<N, "id">) })) ?? []).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  list.filter((n) => !n.read).forEach((n) => updateDoc(doc(db, "notifications", n.id), { read: true }).catch(() => {}));
  return { html: `${banner(t("notifications"), "", "bg-navy")}<section class="mx-auto max-w-2xl px-4 py-8"><div class="grid gap-3">${list.map((n) => `<div class="card ${n.read ? "" : "border-brand"}"><p class="${n.read ? "" : "font-semibold"}">${esc(getLang() === "bn" && n.textBn ? n.textBn : n.text)}</p><p class="text-xs text-slate-400">${n.createdAt ? new Date(n.createdAt.seconds * 1000).toLocaleString() : ""}</p></div>`).join("") || `<p class="text-slate-500">${t("no_notif")}</p>`}</div></section>` };
}
