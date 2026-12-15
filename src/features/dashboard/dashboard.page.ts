import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, setLang, t } from "../../core/i18n";
import { S, hasRole, refresh } from "../../core/state";
import { $, banner, esc, toast } from "../../core/ui";
import { uploadPublicImage } from "../../core/storage";
import { checkEmailVerified, resendVerificationEmail } from "../auth/auth.service";
import { addRole } from "../../core/notify";

const shrink = (file: File) => new Promise<Blob>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error("image_read_failed"));
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => reject(new Error("image_decode_failed"));
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) { reject(new Error("image_invalid")); return; }
      const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) { reject(new Error("image_encode_failed")); return; }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob || blob.size === 0 || blob.size > 3 * 1024 * 1024) reject(new Error("image_encode_failed"));
        else resolve(blob);
      }, "image/jpeg", 0.8);
    };
    image.src = String(reader.result || "");
  };
  reader.readAsDataURL(file);
});

const count = async (col: string, uid: string, field = "customerId") => {
  try {
    return (await getDocs(query(collection(db, col), where(field, "==", uid)))).size;
  } catch (error) {
    console.error("Could not load dashboard count:", { collection: col, error });
    throw error;
  }
};

export async function dashboardPage() {
  const uid = S.user!.uid, name = S.profile?.fullName || S.user!.displayName || "";
  let counts: [number, number, number];
  try {
    counts = await Promise.all([count("orders", uid), count("tasks", uid), count("deliveries", uid)]) as [number, number, number];
  } catch (error) {
    console.error("Could not load dashboard summary:", error);
    return {
      html: `${banner(t("dashboard"), t("recent"), "bg-navy")}<section class="mx-auto max-w-xl px-4 py-12"><div class="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900" role="alert"><h2 class="font-extrabold">${getLang() === "bn" ? "ড্যাশবোর্ড লোড করা যায়নি" : "Dashboard could not be loaded"}</h2><p class="mt-2 text-sm leading-6">${getLang() === "bn" ? "ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।" : "Check your connection and try again."}</p><button type="button" id="dashboard-retry" class="btn btn-primary mt-5">${getLang() === "bn" ? "আবার চেষ্টা করুন" : "Try again"}</button></div></section>`,
      bind() { $("#dashboard-retry")?.addEventListener("click", () => refresh()); }
    };
  }
  const [o, k, d] = counts;
  const links: [string, string][] = [["orders", "my_orders"], ["mytasks", "my_tasks"], ["deliveries", "my_deliveries"], ["notifications", "notifications"], ["profile", "profile"]];
  const roleChoices = ([["seller", t("become_seller")], ["task_provider", t("become_provider")], ["delivery_partner", t("become_partner")]] as [string, string][]).filter(([role]) => !hasRole(role));
  if (hasRole("seller")) links.push(["seller", "my_products"]);
  if (hasRole("admin")) links.push(["admin", "admin"]);
  const stat = (n: number, l: string) => `<div class="card"><div class="text-3xl font-extrabold">${n}</div><div class="text-slate-500">${t(l)}</div></div>`;
  const verificationNotice = S.user?.emailVerified ? "" : '<div class="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"><b>' + t("verify_email_title") + '</b><p class="mt-1 text-sm">' + t("verify_email_description") + '</p><div class="mt-3 flex flex-wrap gap-2"><button id="verify-resend" class="btn btn-primary">' + t("verify_email_resend") + '</button><button id="verify-check" class="btn btn-ghost">' + t("verify_email_check") + '</button></div></div>';
  return { html: `${banner(`${t("hello")}, ${esc(name)}`, t("recent"), "bg-navy")}<section class="mx-auto max-w-5xl px-4 py-8">${verificationNotice}${S.profile?.photoURL ? `<img src="${esc(S.profile.photoURL)}" alt="" class="mb-4 h-20 w-20 rounded-full object-cover">` : ""}
    <div class="grid gap-4 sm:grid-cols-3">${stat(o, "n_orders")}${stat(k, "n_tasks")}${stat(d, "n_deliv")}</div>
    <h2 class="mt-8 text-xl font-bold">${t("roles_l")}</h2><div class="mt-3 flex flex-wrap gap-2">${(S.profile?.roles || []).map((r) => `<span class="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold">${esc(r)}</span>`).join("")}</div>
    ${roleChoices.length ? `<div class="mt-5 rounded-2xl border border-blue-100 bg-blue-50/60 p-4"><h3 class="font-bold text-slate-900">${getLang() === "bn" ? "আরও সার্ভিসে যুক্ত হন" : "Join more UniCart services"}</h3><p class="mt-1 text-sm leading-6 text-slate-600">${getLang() === "bn" ? "ইমেইল যাচাই করার পর নিচের রোলগুলোর জন্য আবেদন করুন। অ্যাডমিন অনুমোদন প্রয়োজন।" : "After verifying your email, request access to these roles. Admin approval is required."}</p><div class="mt-3 flex flex-wrap gap-2">${roleChoices.map(([role, label]) => `<button type="button" data-role-request="${role}" class="btn btn-ghost !min-h-9 !px-3 !py-2 text-sm">${label}</button>`).join("")}</div></div>` : ""}
    <h2 class="mt-8 text-xl font-bold">${t("quick")}</h2><div class="mt-3 grid gap-3 sm:grid-cols-3">${links.map(([r, k2]) => `<a class="card font-semibold hover:shadow-md" href="#/${r}">${t(k2)} →</a>`).join("")}</div></section>`,
  bind() {
    $("#verify-resend")?.addEventListener("click", async () => {
      const button = $("#verify-resend") as HTMLButtonElement;
      if (button.disabled) return;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const verified = await resendVerificationEmail();
        toast(verified ? t("verify_email_verified") : t("verify_email_sent"));
      } catch (error) {
        console.error("Could not resend email verification:", error);
        toast(getLang() === "bn" ? "যাচাইকরণ ইমেইল পাঠানো যায়নি। আবার চেষ্টা করুন।" : "Could not send the verification email. Please try again.");
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    });
    document.querySelectorAll<HTMLButtonElement>("[data-role-request]").forEach((button) => button.addEventListener("click", async () => {
      const role = button.dataset.roleRequest;
      if (!role || button.disabled) return;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const status = await addRole(role);
        toast(status === "pending" ? t("role_pending") : status === "already-approved" ? t("role_already_approved") : String(status));
        refresh();
      } catch (error) {
        console.error("Could not submit role request:", error);
        toast(error instanceof Error && error.message === "email_verification_required"
          ? t("verify_email_required")
          : getLang() === "bn" ? "রোলের অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।" : "Could not submit the role request. Please try again.");
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    }));
    $("#verify-check")?.addEventListener("click", async () => {
      const button = $("#verify-check") as HTMLButtonElement;
      if (button.disabled) return;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const verified = await checkEmailVerified();
        toast(verified ? t("verify_email_verified") : t("verify_email_required"));
        if (verified) refresh();
      } catch (error) {
        console.error("Could not check email verification:", error);
        toast(getLang() === "bn" ? "ইমেইল যাচাইয়ের অবস্থা দেখা যায়নি। আবার চেষ্টা করুন।" : "Could not check email verification. Please try again.");
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    });
  } };
}

export function profilePage() {
  const p = S.profile;
  return { html: `${banner(t("profile"), t("settings"), "bg-navy")}<section class="mx-auto max-w-md px-4 py-8"><form id="pf" class="card grid gap-3">
    <div class="flex flex-col items-center gap-3 rounded-2xl bg-slate-50 px-4 py-5 text-center"><div class="relative"><img id="profile-preview" src="${esc(p?.photoURL || "")}" alt="${getLang() === "bn" ? "প্রোফাইল ছবি" : "Profile photo"}" class="h-24 w-24 rounded-full border-4 border-white bg-white object-cover shadow-md" ${p?.photoURL ? "" : "hidden"}><div id="profile-fallback" class="grid h-24 w-24 place-items-center rounded-full border-4 border-white bg-blue-100 text-3xl font-extrabold text-blue-700 shadow-md" ${p?.photoURL ? "hidden" : ""}>${esc((p?.fullName || S.user?.displayName || S.user?.email || "U").trim().charAt(0).toUpperCase())}</div><span class="absolute bottom-0 right-0 grid h-7 w-7 place-items-center rounded-full border-2 border-white bg-blue-600 text-xs text-white" aria-hidden="true">✎</span></div><div><p class="font-bold text-slate-900">${getLang() === "bn" ? "আপনার প্রোফাইল ছবি" : "Your profile photo"}</p><p class="mt-1 text-xs text-slate-500">${getLang() === "bn" ? "JPG, PNG অথবা WebP · সর্বোচ্চ ৩ MB" : "JPG, PNG or WebP · up to 3 MB"}</p></div></div>
    <label class="grid gap-1 text-sm font-medium">${t("full_name")}<input id="fn" class="input" required maxlength="60" value="${esc(p?.fullName || "")}"></label>
    <label class="grid gap-1 text-sm font-medium">${t("email")}<input class="input bg-slate-50" disabled value="${esc(p?.email || S.user?.email || "")}"></label>
    <label class="grid gap-1 text-sm font-medium">${t("phone")}<input id="ph" type="tel" maxlength="30" class="input" value="${esc(p?.phone || "")}"></label>
    <label class="grid gap-1 text-sm font-medium">${getLang() === "en" ? "Profile photo (optional)" : "প্রোফাইল ছবি (ঐচ্ছিক)"}<input id="pph" type="file" accept="image/jpeg,image/png,image/webp" class="input"></label>
    <label class="grid gap-1 text-sm font-medium">${t("pref_lang")}<select id="lg2" class="input"><option value="en" ${getLang() === "en" ? "selected" : ""}>English</option><option value="bn" ${getLang() === "bn" ? "selected" : ""}>বাংলা</option></select></label>
    <p id="pf-msg" role="alert" aria-live="polite" class="min-h-5 text-sm text-red-600"></p><button id="pf-save" class="btn btn-primary">${t("save")}</button></form></section>`,
  bind() {
    const photoInput = $<HTMLInputElement>("#pph");
    const message = $("#pf-msg");
    const saveButton = $<HTMLButtonElement>("#pf-save");
    photoInput.addEventListener("change", () => {
      const file = photoInput.files?.[0];
      if (!file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 3 * 1024 * 1024) {
        message.textContent = getLang() === "bn" ? "JPG, PNG বা WebP ছবি দিন (সর্বোচ্চ ৩ MB)" : "Choose a JPG, PNG or WebP image under 3 MB";
        photoInput.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const preview = $<HTMLImageElement>("#profile-preview");
        preview.onerror = () => {
          message.textContent = getLang() === "bn" ? "ছবিটি খোলা যায়নি। অন্য ছবি দিন।" : "This image could not be opened. Choose another file.";
          photoInput.value = "";
          if (p?.photoURL) {
            preview.src = p.photoURL;
            preview.classList.remove("hidden");
            $("#profile-fallback")?.classList.add("hidden");
          } else {
            preview.classList.add("hidden");
            $("#profile-fallback")?.classList.remove("hidden");
          }
          preview.onerror = null;
        };
        preview.src = String(reader.result || "");
        preview.classList.remove("hidden");
        $("#profile-fallback")?.classList.add("hidden");
      };
      reader.onerror = () => {
        message.textContent = getLang() === "bn" ? "ছবিটি preview করা যায়নি। অন্য ছবি দিন।" : "Could not preview this image. Choose another file.";
        photoInput.value = "";
      };
      reader.readAsDataURL(file);
    });
    $<HTMLFormElement>("#pf").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (saveButton.disabled) return;
      const fullName = $<HTMLInputElement>("#fn").value.trim();
      const phone = $<HTMLInputElement>("#ph").value.trim();
      const phoneDigits = phone.replace(/\D/g, "");
      const validPhone = !phone || (/^[0-9+() -]{6,30}$/.test(phone) && phoneDigits.length >= 6 && phoneDigits.length <= 15);
      if (!fullName || fullName.length > 60 || !validPhone || /[\u0000-\u001f]/.test(phone)) {
        message.textContent = getLang() === "bn"
          ? "নাম অবশ্যই দিতে হবে (সর্বোচ্চ ৬০ অক্ষর); ফোন নম্বর দিলে ৬–১৫টি সংখ্যা দিন।"
          : "Enter a name (up to 60 characters); if adding a phone, use 6–15 digits.";
        return;
      }
      saveButton.disabled = true;
      saveButton.textContent = getLang() === "bn" ? "সংরক্ষণ হচ্ছে..." : "Saving...";
      message.textContent = "";
      try {
        const data: Record<string, string> = { fullName, phone, preferredLanguage: $<HTMLSelectElement>("#lg2").value };
        const pic = $<HTMLInputElement>("#pph").files?.[0];
        if (pic) {
          if (!/^image\/(jpeg|png|webp)$/.test(pic.type) || pic.size > 3 * 1024 * 1024) throw new Error("invalid_image");
          data.photoURL = await uploadPublicImage("profiles", S.user!.uid, await shrink(pic), "profile.jpg");
        }
        await updateDoc(doc(db, "users", S.user!.uid), { ...data, updatedAt: serverTimestamp() });
        if (S.profile) Object.assign(S.profile, data);
        setLang(data.preferredLanguage as "en" | "bn"); toast(t("saved")); refresh();
      } catch (error) {
        console.error("Could not save profile:", error);
        const code = (error as { code?: string })?.code || (error as Error)?.message || "";
        message.textContent = code === "permission-denied"
          ? getLang() === "bn" ? "প্রোফাইল আপডেটের অনুমতি নেই। আবার লগইন করুন।" : "Profile update permission was denied. Sign in again and retry."
          : code === "storage_not_configured"
            ? getLang() === "bn" ? "ছবি সংরক্ষণের Storage সেটআপ নেই। পরে আবার চেষ্টা করুন।" : "Image storage is not configured yet. Please try again later."
            : code === "invalid_image" || code.startsWith("image_")
              ? getLang() === "bn" ? "ছবিটি প্রসেস করা যায়নি। অন্য JPG, PNG বা WebP ছবি দিন।" : "The image could not be processed. Choose another JPG, PNG or WebP file."
              : code === "unavailable" || code === "deadline-exceeded"
                ? getLang() === "bn" ? "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।" : "Network problem. Check your connection and retry."
                : getLang() === "bn" ? "প্রোফাইল সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।" : "Could not save your profile. Please try again.";
      } finally {
        saveButton.disabled = false;
        saveButton.textContent = t("save");
      }
    });
  } };
}

type N = {
  id: string;
  text: string;
  textBn?: string;
  read: boolean;
  sourceType?: string;
  sourceId?: string;
  createdAt?: { seconds: number; nanoseconds?: number };
};

const notificationTarget = (n: N) => {
  const id = encodeURIComponent(n.sourceId || "");
  switch (n.sourceType) {
    case "order": return "#/orders";
    case "task": return id ? `#/task?id=${id}` : "#/mytasks";
    case "taskApplication": return "#/mytasks";
    case "delivery": return "#/deliveries";
    case "review": return "#/seller";
    case "report": return "#/notifications";
    case "roleRequest": return "#/dashboard";
    default: return "#/dashboard";
  }
};

export async function notificationsPage() {
  let snapshot: Awaited<ReturnType<typeof getDocs>>;
  try {
    snapshot = await getDocs(query(collection(db, "notifications"), where("userId", "==", S.user!.uid)));
  } catch (error) {
    console.error("Could not load notifications:", error);
    return {
      html: `${banner(t("notifications"), "", "bg-navy")}<section class="mx-auto max-w-2xl px-4 py-8"><div class="card text-center"><p class="font-semibold">${getLang() === "bn" ? "নোটিফিকেশন লোড করা যায়নি" : "Notifications could not be loaded"}</p><p class="mt-2 text-sm text-slate-500">${getLang() === "bn" ? "ইন্টারনেট বা Firestore Rules পরীক্ষা করে আবার চেষ্টা করুন।" : "Check your connection or Firestore rules and try again."}</p><button id="notif-retry" class="btn btn-primary mt-4">${getLang() === "bn" ? "আবার চেষ্টা করুন" : "Try again"}</button></div></section>`,
      bind() { $("#notif-retry")?.addEventListener("click", () => refresh()); }
    };
  }

  const list = snapshot.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<N, "id">) }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const unread = list.filter((n) => !n.read).length;
  const dateLabel = (n: N) => n.createdAt?.seconds
    ? new Date(n.createdAt.seconds * 1000).toLocaleString(getLang() === "bn" ? "bn-BD" : "en-US", { dateStyle: "medium", timeStyle: "short" })
    : "";
  const typeLabel = (type?: string) => {
    const labels: Record<string, [string, string]> = {
      order: ["Order update", "অর্ডার আপডেট"],
      task: ["Task update", "টাস্ক আপডেট"],
      taskApplication: ["Task application", "টাস্ক আবেদন"],
      delivery: ["Parcel update", "পার্সেল আপডেট"],
      review: ["New review", "নতুন রিভিউ"],
      report: ["Report update", "রিপোর্ট আপডেট"],
      roleRequest: ["Role request", "রোল অনুরোধ"]
    };
    const pair = labels[type || ""] || ["Notification", "নোটিফিকেশন"];
    return pair[getLang() === "bn" ? 1 : 0];
  };
  const card = (n: N) => {
    const message = getLang() === "bn" && n.textBn ? n.textBn : n.text;
    return `<article data-notification-card data-read="${n.read ? "true" : "false"}" class="card group relative overflow-hidden border transition hover:-translate-y-0.5 hover:shadow-md ${n.read ? "border-slate-200 bg-white" : "border-blue-200 bg-blue-50/50"}">
      <div class="flex items-start gap-3">
        <span class="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl ${n.read ? "bg-slate-100 text-slate-500" : "bg-blue-100 text-blue-700"}" aria-hidden="true">
          <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-bold uppercase tracking-wide text-slate-500">${esc(typeLabel(n.sourceType))}</span>
            ${n.read ? "" : `<span class="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-700">${getLang() === "bn" ? "নতুন" : "NEW"}</span>`}
          </div>
          <p class="mt-1 whitespace-pre-line text-sm leading-6 ${n.read ? "text-slate-700" : "font-semibold text-slate-900"}">${esc(message)}</p>
          <p class="mt-2 text-xs text-slate-400">${esc(dateLabel(n))}</p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <a href="${notificationTarget(n)}" data-notification-open="${esc(n.id)}" class="btn btn-primary !min-h-9 !px-3 !py-1.5 text-xs">${getLang() === "bn" ? "বিস্তারিত দেখুন" : "View details"} <span aria-hidden="true">→</span></a>
            ${n.read ? "" : `<button type="button" data-mark-read="${esc(n.id)}" class="btn btn-ghost !min-h-9 !px-3 !py-1.5 text-xs">${getLang() === "bn" ? "পড়া হয়েছে" : "Mark as read"}</button>`}
          </div>
        </div>
      </div>
    </article>`;
  };

  return {
    html: `${banner(t("notifications"), getLang() === "bn" ? "আপনার অর্ডার, টাস্ক ও পার্সেলের আপডেট এক জায়গায়" : "Your order, task and parcel updates in one place", "bg-navy")}
      <section class="mx-auto max-w-3xl px-4 py-8 sm:py-10">
        <div class="mb-6 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div><p class="text-sm text-slate-500">${getLang() === "bn" ? "মোট নোটিফিকেশন" : "Total notifications"}</p><p class="mt-1 text-2xl font-extrabold text-slate-900">${list.length}</p><p class="mt-1 text-sm text-blue-700">${getLang() === "bn" ? `${unread}টি অপঠিত` : `${unread} unread`}</p></div>
          ${unread ? `<button id="notif-mark-all" class="btn btn-primary !min-h-10">${getLang() === "bn" ? "সব পড়া হয়েছে চিহ্নিত করুন" : "Mark all as read"}</button>` : `<span class="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700"><span aria-hidden="true">✓</span> ${getLang() === "bn" ? "সব পড়া হয়েছে" : "All caught up"}</span>`}
        </div>
        <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><h2 class="text-lg font-extrabold text-slate-900">${getLang() === "bn" ? "সাম্প্রতিক আপডেট" : "Recent activity"}</h2><div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="${getLang() === "bn" ? "নোটিফিকেশন ফিল্টার" : "Notification filters"}"><button type="button" data-notification-filter="all" aria-pressed="true" class="rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-sm">${getLang() === "bn" ? "সব" : "All"} <span class="ml-1 text-slate-400">${list.length}</span></button><button type="button" data-notification-filter="unread" aria-pressed="false" class="rounded-lg px-3 py-2 text-xs font-bold text-slate-500">${getLang() === "bn" ? "অপঠিত" : "Unread"} <span class="ml-1 text-slate-400">${unread}</span></button></div></div>
        <div class="grid gap-3">${list.map(card).join("") || `<div class="card py-12 text-center"><span class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-2xl">🔔</span><p class="mt-4 font-bold text-slate-800">${t("no_notif")}</p><p class="mt-1 text-sm text-slate-500">${getLang() === "bn" ? "নতুন আপডেট এলে এখানে দেখতে পাবেন।" : "New updates will appear here when available."}</p></div>`}</div><p id="notif-filter-empty" hidden class="mt-3 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">${getLang() === "bn" ? "এই ফিল্টারে কোনো নোটিফিকেশন নেই।" : "No notifications match this filter."}</p>
      </section>`,
    bind() {
      const filterNotifications = (mode: "all" | "unread") => {
        document.querySelectorAll<HTMLElement>("[data-notification-filter]").forEach((button) => {
          const active = button.dataset.notificationFilter === mode;
          button.setAttribute("aria-pressed", String(active));
          button.classList.toggle("bg-white", active);
          button.classList.toggle("shadow-sm", active);
          button.classList.toggle("text-slate-800", active);
          button.classList.toggle("text-slate-500", !active);
        });
        let visible = 0;
        document.querySelectorAll<HTMLElement>("[data-notification-card]").forEach((item) => {
          const show = mode === "all" || item.dataset.read !== "true";
          item.classList.toggle("hidden", !show);
          if (show) visible++;
        });
        const empty = $("#notif-filter-empty");
        if (empty) empty.hidden = visible > 0 || list.length === 0;
      };
      document.querySelectorAll<HTMLButtonElement>("[data-notification-filter]").forEach((button) => button.addEventListener("click", () => filterNotifications(button.dataset.notificationFilter === "unread" ? "unread" : "all")));
      document.querySelectorAll<HTMLAnchorElement>("[data-notification-open]").forEach((link) => {
        link.addEventListener("click", async (event) => {
          const id = link.dataset.notificationOpen;
          const item = list.find((notification) => notification.id === id);
          if (!id || !item || item.read || link.dataset.opening === "true") return;
          event.preventDefault();
          link.dataset.opening = "true";
          link.setAttribute("aria-disabled", "true");
          try {
            await updateDoc(doc(db, "notifications", id), { read: true });
          } catch (error) {
            console.error("Could not mark notification as read:", error);
            toast(getLang() === "bn" ? "নোটিফিকেশনটি পড়া হয়েছে হিসেবে সংরক্ষণ করা যায়নি।" : "Could not mark this notification as read.");
          }
          // Navigation remains available even if the read-state update fails.
          location.hash = link.getAttribute("href") || "#/dashboard";
        });
      });
      document.querySelectorAll<HTMLButtonElement>("[data-mark-read]").forEach((button) => {
        button.addEventListener("click", async () => {
          const id = button.dataset.markRead;
          if (!id) return;
          if (button.disabled) return;
          button.disabled = true;
          button.setAttribute("aria-busy", "true");
          try {
            await updateDoc(doc(db, "notifications", id), { read: true });
            refresh();
          } catch (error) {
            console.error("Could not mark notification as read:", error);
            button.disabled = false;
            button.removeAttribute("aria-busy");
            toast(getLang() === "bn" ? "নোটিফিকেশনটি পড়া হয়েছে হিসেবে সংরক্ষণ করা যায়নি।" : "Could not mark this notification as read.");
          }
        });
      });
      $("#notif-mark-all")?.addEventListener("click", async () => {
        const button = $<HTMLButtonElement>("#notif-mark-all");
        if (button.disabled) return;
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        try {
          const unreadItems = list.filter((n) => !n.read);
          for (let index = 0; index < unreadItems.length; index += 400) {
            const batch = writeBatch(db);
            unreadItems.slice(index, index + 400).forEach((n) => {
              batch.update(doc(db, "notifications", n.id), { read: true });
            });
            await batch.commit();
          }
          toast(getLang() === "bn" ? "সব নোটিফিকেশন পড়া হয়েছে" : "All notifications marked as read");
          refresh();
        } catch (error) {
          console.error("Could not mark all notifications as read:", error);
          button.disabled = false;
          button.removeAttribute("aria-busy");
          toast(getLang() === "bn" ? "সব নোটিফিকেশন পড়া হয়েছে হিসেবে সংরক্ষণ করা যায়নি।" : "Could not mark all notifications as read.");
        }
      });
    }
  };
}
