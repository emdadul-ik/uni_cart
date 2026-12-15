import { addDoc, collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { S, hasRole } from "../../core/state";
import { $, banner, esc, reload, toast } from "../../core/ui";
import { money } from "../unimart/unimart.page";
import { addRole, bn, en, notify } from "../../core/notify";

export type Task = { id: string; title: string; description: string; category: string; budget: number; deadline: string; location: string; customerId: string; customerName: string; providerId: string | null; providerName?: string; status: string; createdAt?: { seconds: number } };
type App = { id: string; taskId: string; taskTitle: string; customerId: string; providerId: string; providerName: string; message: string; status: string };
export const TCATS = ["study", "printing", "documents", "shopping", "room", "errands", "other"];
const tcl = (c: string) => { const i = TCATS.indexOf(c); return i < 0 ? esc(c) : t("tc" + i); };
export const tbadge = (s: string) => `<span class="rounded-full bg-purple-50 px-3 py-1 text-xs font-semibold text-task">${t("ts_" + s)}</span>`;
const F = { q: "", cat: "" };
const ts = (x?: { seconds: number }) => x?.seconds || 0;
const tx = (en: string, bn: string) => getLang() === "en" ? en : bn;
const daysLeft = (date: string) => date ? Math.ceil((new Date(date + "T23:59:59").getTime() - Date.now()) / 864e5) : null;
const dueChip = (task: Task) => {
  if (!["open", "assigned", "in_progress"].includes(task.status)) return "";
  const days = daysLeft(task.deadline);
  if (days === null) return "";
  if (days < 0) return `<span class="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700">${tx("Overdue", "সময় পেরিয়েছে")}</span>`;
  if (days <= 2) return `<span class="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">${days === 0 ? tx("Due today", "আজই শেষ") : tx("Due soon", "শীঘ্রই শেষ")}</span>`;
  return "";
};
const avatar = (name: string, size = "h-10 w-10") => `<span class="${size} grid shrink-0 place-items-center rounded-full bg-violet-100 text-sm font-extrabold text-violet-700 ring-2 ring-white">${esc((name || "?").trim().charAt(0).toUpperCase())}</span>`;
const steps = (status: string) => {
  if (status === "cancelled") return `<div class="mt-5 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">${t("ts_cancelled")}</div>`;
  const flow = ["open", "assigned", "in_progress", "completed"], current = flow.indexOf(status);
  return `<ol class="mt-7 grid grid-cols-4 gap-1" aria-label="${tx("Task progress", "টাস্কের অগ্রগতি")}">${flow.map((step, index) => `<li class="relative flex min-w-0 flex-col items-center text-center">${index ? `<span class="absolute -left-1/2 top-3 h-0.5 w-full ${index <= current ? "bg-violet-500" : "bg-slate-200"}"></span>` : ""}<span class="relative z-10 grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold ${index <= current ? "bg-violet-600 text-white" : "bg-slate-200 text-slate-500"}">${index < current || (status === "completed" && index === current) ? "✓" : index + 1}</span><span class="mt-2 max-w-full text-[10px] leading-tight ${index === current ? "font-bold text-violet-700" : "text-slate-400"}">${t("ts_" + step)}</span></li>`).join("")}</ol>`;
};
const card = (k: Task) => `<a href="#/task?id=${encodeURIComponent(k.id)}" class="card card-interactive group block overflow-hidden !p-0"><div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-violet-50/80 to-white px-5 py-4"><div class="flex flex-wrap items-center gap-2">${tbadge(k.status)}${dueChip(k)}</div><span class="text-xl font-extrabold tracking-tight text-slate-950">${money(k.budget)}</span></div>
  <div class="p-5"><h3 class="text-base font-extrabold leading-6 text-slate-900 transition group-hover:text-violet-700">${esc(k.title)}</h3><p class="mt-2 line-clamp-2 text-sm leading-6 text-slate-500">${esc(k.description || "")}</p><div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-500"><span>◈ ${tcl(k.category)}</span><span>⌖ ${esc(k.location || "")}</span>${k.deadline ? `<span>◷ ${t("due")} ${esc(k.deadline)}</span>` : ""}</div><span class="mt-4 inline-flex items-center gap-2 text-sm font-bold text-violet-700">${k.status === "open" ? t("apply_task") : tx("View task details", "টাস্কের বিস্তারিত দেখুন")} <span class="transition group-hover:translate-x-1">→</span></span></div></a>`;
const docs = <T,>(s: { docs: { id: string; data: () => unknown }[] }) => s.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T);

export async function unitaskPage() {
  let loadFailed = false;
  const snapshot = await getDocs(query(collection(db, "tasks"), orderBy("createdAt", "desc"), limit(100))).catch((error) => {
    loadFailed = true;
    console.error("Could not load UniTask listings:", error);
    return null;
  });
  const all = snapshot ? docs<Task>(snapshot) : [];
  const q = F.q.toLowerCase();
  const list = all.filter((k) => k.status !== "cancelled" && (!F.cat || k.category === F.cat) &&
    (!q || (k.title + " " + (k.description || "") + " " + (k.location || "") + " " + tcl(k.category)).toLowerCase().includes(q)));
  const opt = (v: string, l: string, c: string) => `<option value="${v}" ${v === c ? "selected" : ""}>${l}</option>`;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const post = S.user ? `<form id="pt" class="card grid h-fit gap-4 border-slate-200/70 !p-5 shadow-[0_18px_55px_rgba(15,23,42,.07)] sm:!p-6"><div><span class="section-kicker">${tx("CREATE A REQUEST", "কাজের অনুরোধ দিন")}</span><h2 class="mt-2 text-xl font-extrabold tracking-tight text-slate-950">${t("post_task")}</h2><p class="mt-1 text-xs leading-5 text-slate-500">${tx("Share the details so a suitable student can help.", "বিস্তারিত লিখুন, যাতে উপযুক্ত শিক্ষার্থী আপনাকে সাহায্য করতে পারেন।")}</p></div>
    <label class="grid gap-1 text-sm font-medium">${t("t_title")}<input id="tt" class="input" required maxlength="80"></label>
    <label class="grid gap-1 text-sm font-medium">${t("desc")}<textarea id="td" class="input" rows="3" maxlength="500" required></textarea></label>
    <label class="grid gap-1 text-sm font-medium">${t("p_cat")}<select id="tc" class="input">${TCATS.map((c, i) => opt(c, t("tc" + i), "")).join("")}</select></label>
    <label class="grid gap-1 text-sm font-medium">${t("t_budget")}<input id="tb" type="number" min="20" max="1000000" step="1" inputmode="numeric" class="input" required></label>
    <label class="grid gap-1 text-sm font-medium">${t("t_deadline")}<input id="tl" type="date" min="${today}" class="input" required></label>
    <label class="grid gap-1 text-sm font-medium">${t("t_loc")}<input id="tp" class="input" required maxlength="80"></label>
    <p id="msg" role="alert" class="text-sm text-red-600"></p><button class="btn btn-primary bg-task hover:bg-purple-800">${t("post_task")}</button></form>`
    : `<div class="card h-fit"><p>${t("login_first")}</p><a class="btn btn-primary mt-3" href="#/login">${t("login")}</a></div>`;
  return { html: `<section class="relative isolate overflow-hidden bg-gradient-to-br from-violet-950 via-violet-800 to-indigo-900 text-white"><div class="soft-grid absolute inset-0 -z-10 opacity-50"></div><div class="mx-auto max-w-7xl px-5 py-12 sm:px-8 md:py-16"><span class="inline-flex rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-widest text-violet-100">${tx("Campus help, made simple", "ক্যাম্পাসের কাজ এখন আরও সহজ")}</span><h1 class="mt-5 max-w-3xl text-4xl font-extrabold tracking-tight sm:text-5xl">UniTask</h1><p class="mt-3 max-w-2xl text-sm leading-7 text-violet-100 sm:text-base">${t("ut_sub")}</p></div></section><section class="mx-auto max-w-7xl px-5 py-10 sm:px-8"><p class="mb-7 rounded-2xl border border-violet-200 bg-violet-50/80 p-4 text-sm leading-6 text-violet-900">${t("ut_note")}</p>
    <div class="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_380px]"><div class="min-w-0"><form id="fl" class="grid min-w-0 gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[minmax(0,1fr)_210px_auto]"><input id="fq" type="search" class="input min-w-0" placeholder="${t("search")}" aria-label="${t("search")}" value="${esc(F.q)}">
    <select id="fc" class="input min-w-0" aria-label="${t("p_cat")}">${opt("", t("all_cat"), F.cat)}${TCATS.map((c, i) => opt(c, t("tc" + i), F.cat)).join("")}</select><button class="btn btn-primary bg-task hover:bg-violet-800">${t("apply")}</button></form>
    <div class="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="${t("p_cat")}">${[["", t("all_cat")], ...TCATS.map((cat, i) => [cat, t("tc" + i)] as [string, string])].map(([value, label]) => `<button type="button" data-chip="${esc(value)}" aria-pressed="${F.cat === value}" class="shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition ${F.cat === value ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300 hover:text-violet-700"}">${label}</button>`).join("")}</div>
    <div class="mt-3 flex items-center justify-between"><p class="text-sm text-slate-500" aria-live="polite">${loadFailed ? tx("Task list unavailable", "টাস্ক তালিকা পাওয়া যাচ্ছে না") : `${list.length} ${tx("tasks", "টি টাস্ক")}`}</p>${S.user ? `<button type="button" id="go" class="btn btn-sm bg-task text-white hover:bg-violet-800 lg:hidden">+ ${t("post_task")}</button>` : ""}</div>
    <div class="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">${loadFailed
      ? `<div class="col-span-full rounded-2xl border border-rose-200 bg-rose-50 px-6 py-10 text-center text-rose-800" role="alert"><p class="font-semibold">${tx("Tasks could not be loaded.", "টাস্কগুলো লোড করা যায়নি।")}</p><p class="mt-1 text-sm">${tx("Check your connection and try again.", "ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")}</p><button type="button" id="task-retry" class="btn btn-primary mt-4 bg-task">${t("try_again")}</button></div>`
      : list.map(card).join("") || `<div class="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center text-slate-500"><p class="font-semibold">${t("no_tasks")}</p><p class="mt-1 text-sm">${tx("Try another category or search term.", "অন্য ক্যাটাগরি বা শব্দ দিয়ে খুঁজে দেখুন।")}</p></div>`}</div></div><aside class="min-w-0">${post}</aside></div></section>`,
  bind() {
    $("#task-retry")?.addEventListener("click", () => reload());
    const ap = () => { F.q = $<HTMLInputElement>("#fq").value.trim(); F.cat = $<HTMLSelectElement>("#fc").value; reload(); };
    $<HTMLFormElement>("#fl").addEventListener("submit", (e) => { e.preventDefault(); ap(); }); $("#fc").addEventListener("change", ap);
    document.querySelectorAll<HTMLElement>("[data-chip]").forEach((button) => button.addEventListener("click", () => { $<HTMLSelectElement>("#fc").value = button.dataset.chip || ""; ap(); }));
    $("#go")?.addEventListener("click", () => $("#pt")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    $<HTMLFormElement>("#pt")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = $<HTMLFormElement>("#pt");
      const button = $<HTMLButtonElement>("#pt button[type='submit'], #pt button:not([type])");
      const message = $("#msg");
      const title = $<HTMLInputElement>("#tt").value.trim();
      const description = $<HTMLTextAreaElement>("#td").value.trim();
      const budget = Number($<HTMLInputElement>("#tb").value);
      const deadline = $<HTMLInputElement>("#tl").value;
      const location = $<HTMLInputElement>("#tp").value.trim();
      if (!title || !description || !location || !deadline || !Number.isFinite(budget) || budget < 20 || budget > 1000000 || !Number.isInteger(budget) || deadline < today) {
        message.textContent = tx("Please check all fields. Budget must be between ৳20 and ৳1,000,000, and the deadline cannot be in the past.", "সব তথ্য ঠিকভাবে দিন। বাজেট ২০ থেকে ১০,০০,০০০ টাকার মধ্যে হতে হবে এবং অতীতের তারিখ দেওয়া যাবে না।");
        return;
      }
      if (button) { button.disabled = true; button.setAttribute("aria-busy", "true"); }
      message.textContent = "";
      try {
        await addDoc(collection(db, "tasks"), { title, description, category: $<HTMLSelectElement>("#tc").value,
          budget, deadline, location, customerId: S.user!.uid, customerName: S.profile?.fullName || "",
          providerId: null, status: "open", createdAt: serverTimestamp() });
        toast(t("saved")); reload();
      } catch (error) {
        message.textContent = tx("Could not post this task. Please check your connection and try again.", "টাস্ক পোস্ট করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
        console.error("Could not create UniTask:", error);
        if (button) { button.disabled = false; button.removeAttribute("aria-busy"); }
      }
    });
  } };
}

export async function taskPage(id: string) {
  let loadFailed = false;
  const s = await getDoc(doc(db, "tasks", id)).catch((error) => {
    loadFailed = true;
    console.error("Could not load UniTask details:", error);
    return null;
  });
  if (!s || !s.exists()) return { html: `<section class="mx-auto max-w-xl px-4 py-24 text-center"><p class="text-lg font-semibold">${loadFailed ? tx("Task details could not be loaded.", "টাস্কের বিস্তারিত লোড করা যায়নি।") : t("no_tasks")}</p>${loadFailed ? `<button type="button" id="task-detail-retry" class="btn btn-primary mt-6 bg-task">${t("try_again")}</button>` : ""}<a class="btn btn-ghost mt-6" href="#/unitask">UniTask</a></section>`, bind() { $("#task-detail-retry")?.addEventListener("click", () => reload()); } };
  const k = { id, ...(s.data() as Omit<Task, "id">) }, uid = S.user?.uid, owner = uid === k.customerId, prov = uid === k.providerId;
  let apps: App[] = [], applied = false;
  if (owner) apps = docs<App>(await getDocs(query(collection(db, "taskApplications"), where("taskId", "==", id), where("customerId", "==", uid))).catch(() => ({ docs: [] })));
  else if (uid && hasRole("task_provider")) applied = !(await getDocs(query(collection(db, "taskApplications"), where("taskId", "==", id), where("providerId", "==", uid))).catch(() => ({ empty: true }))).empty;
  const stBtn = (st: string, l: string, cls = "btn-primary") => `<button class="btn ${cls}" data-st="${st}">${l}</button>`;
  let act = "";
  if (!S.user) act = `<a class="btn btn-primary" href="#/login">${t("login_first")}</a>`;
  else if (owner) {
    act = `<div class="flex items-center justify-between gap-3"><h3 class="text-lg font-extrabold">${t("applicants")}</h3><span class="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">${apps.length}</span></div><div class="mt-4 grid gap-3">${apps.map((a, i) => `<div class="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"><div class="flex min-w-0 flex-1 items-start gap-3">${avatar(a.providerName)}<div class="min-w-0 flex-1"><b class="block truncate text-sm font-bold text-slate-900">${esc(a.providerName)}</b><p class="mt-1 break-words text-sm leading-6 text-slate-500">${esc(a.message)}</p>${a.status === "rejected" ? `<span class="mt-2 inline-flex rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700">${t("ts_rejected")}</span>` : a.status === "selected" ? `<span class="mt-2 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">${t("app_selected")}</span>` : ""}</div></div>${k.status === "open" ? `<button class="btn btn-primary bg-task hover:bg-violet-800 sm:shrink-0" data-sel="${i}">${t("select")}</button>` : ""}</div>`).join("") || `<p class="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">${t("no_applicants")}</p>`}</div>
      <div class="mt-5 flex flex-wrap gap-2">${k.status === "in_progress" ? stBtn("completed", t("mark_done")) : ""}${["open", "assigned", "in_progress"].includes(k.status) ? stBtn("cancelled", t("cancel_task"), "btn-ghost") : ""}</div>`;
  } else if (prov) act = k.status === "assigned" ? stBtn("in_progress", t("mark_start")) : k.status === "in_progress" ? stBtn("completed", t("mark_done")) : "";
  else if (k.status === "open") {
    if (!hasRole("task_provider")) act = `<p class="mb-3">${t("provider_only")}</p><button id="bp" class="btn btn-primary">${t("become_provider")}</button>`;
    else if (applied) act = `<p class="font-semibold text-deliver">${t("applied")}</p>`;
    else act = `<form id="ap" class="grid gap-3"><label class="grid gap-1 text-sm font-medium">${t("apply_msg")}<textarea id="am" class="input" rows="3" required maxlength="300"></textarea></label><p id="ap-msg" role="alert" aria-live="polite" class="text-sm text-rose-600"></p><button type="submit" class="btn btn-primary">${t("apply_task")}</button></form>`;
  }
  return { html: `${banner("UniTask", t("ut_sub"), "bg-task")}<section class="mx-auto max-w-4xl px-5 py-10 sm:px-8"><div class="card overflow-hidden !p-0 shadow-[0_18px_55px_rgba(15,23,42,.07)]"><div class="border-b border-slate-100 bg-gradient-to-r from-violet-50 to-white p-6 sm:p-8"><div class="flex flex-wrap items-center justify-between gap-3">${tbadge(k.status)}<span class="rounded-2xl bg-white px-4 py-2 text-2xl font-extrabold text-slate-950 shadow-sm">${money(k.budget)}</span></div>
    <h2 class="mt-5 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">${esc(k.title)}</h2><p class="mt-2 text-sm text-slate-500">${tcl(k.category)} · ${esc(k.location || "")} · ${t("due")} ${esc(k.deadline || "")}</p>${steps(k.status)}</div><div class="p-6 sm:p-8">
    <div class="grid gap-3 sm:grid-cols-2"><div class="flex min-w-0 items-center gap-3 rounded-xl bg-slate-50 p-3">${avatar(k.customerName)}<div class="min-w-0"><p class="text-xs text-slate-500">${t("posted_by")}</p><p class="truncate text-sm font-bold">${esc(k.customerName || "")}</p></div></div>${k.providerName ? `<div class="flex min-w-0 items-center gap-3 rounded-xl bg-slate-50 p-3">${avatar(k.providerName)}<div class="min-w-0"><p class="text-xs text-slate-500">${t("assigned_to")}</p><p class="truncate text-sm font-bold">${esc(k.providerName)}</p></div></div>` : ""}</div><p class="mt-5 whitespace-pre-line text-sm leading-7 text-slate-700">${esc(k.description || "")}</p><div class="mt-7 border-t border-slate-100 pt-6">${act}</div></div></div></section>`,
  bind() {
    const upd = async (button: HTMLElement, data: object): Promise<boolean> => {
      if (button.dataset.busy === "true") return false;
      button.dataset.busy = "true";
      button.setAttribute("aria-busy", "true");
      (button as HTMLButtonElement).disabled = true;
      try {
        await updateDoc(doc(db, "tasks", id), { ...data, updatedBy: S.user!.uid, updatedAt: serverTimestamp() });
        return true;
      } catch (error) {
        console.error("UniTask status update failed:", error);
        const code = (error as { code?: string })?.code || "";
        toast(code === "permission-denied"
          ? tx("You are not allowed to update this task.", "এই টাস্কটি আপডেট করার অনুমতি আপনার নেই।")
          : code === "unavailable" || code === "deadline-exceeded"
            ? tx("Network problem. Check your connection and try again.", "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")
            : tx("Could not update task status. Please try again.", "টাস্কের অবস্থা আপডেট করা যায়নি। আবার চেষ্টা করুন।"));
        return false;
      } finally {
        delete button.dataset.busy;
        button.removeAttribute("aria-busy");
        (button as HTMLButtonElement).disabled = false;
      }
    };
    document.querySelectorAll<HTMLElement>("[data-st]").forEach((b) => b.addEventListener("click", async () => {
      const st = b.dataset.st!;
      if (!(await upd(b, { status: st }))) return;
      const other = owner ? k.providerId : k.customerId;
      if (other) notify(other, `Task "${k.title}" is now: ${en(st)}`, `টাস্ক "${k.title}" এখন: ${bn(st)}`, "task", id, st);
      reload();
    }));
    document.querySelectorAll<HTMLElement>("[data-sel]").forEach((b) => b.addEventListener("click", async () => {
      if (b.dataset.busy === "true") return;
      const application = apps[+b.dataset.sel!];
      if (!application) return;
      b.dataset.busy = "true";
      b.setAttribute("aria-busy", "true");
      (b as HTMLButtonElement).disabled = true;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, "tasks", id), {
          providerId: application.providerId,
          providerName: application.providerName,
          status: "assigned",
          updatedBy: S.user!.uid,
          updatedAt: serverTimestamp()
        });
        for (const applicant of apps) {
          batch.update(doc(db, "taskApplications", applicant.id), {
            status: applicant.id === application.id ? "selected" : "rejected"
          });
        }
        await batch.commit();
        notify(application.providerId, `You were selected for "${k.title}".`, `আপনাকে "${k.title}" কাজের জন্য নির্বাচন করা হয়েছে।`, "task", id, "assigned");
        reload();
      } catch (error) {
        console.error("Could not assign UniTask applicant:", error);
        toast(tx("Could not select this applicant. Please try again.", "আবেদনকারী নির্বাচন করা যায়নি। আবার চেষ্টা করুন।"));
      } finally {
        delete b.dataset.busy;
        b.removeAttribute("aria-busy");
        (b as HTMLButtonElement).disabled = false;
      }
    }));
    $("#bp")?.addEventListener("click", async (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      if (button.disabled) return;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        const status = await addRole("task_provider");
        toast(status === "pending" ? t("role_pending") : status === "already-approved" ? t("role_already_approved") : String(status));
      } catch (error) {
        toast(error instanceof Error && error.message === "email_verification_required"
          ? t("verify_email_required")
          : tx("Could not send your role request. Please try again.", "রোলের অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।"));
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    });
    $<HTMLFormElement>("#ap")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = $<HTMLFormElement>("#ap");
      const button = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const message = $<HTMLTextAreaElement>("#am").value.trim();
      const feedback = $("#ap-msg");
      if (!message) { feedback.textContent = tx("Please add a short message with your application.", "আবেদনের সঙ্গে সংক্ষিপ্ত একটি বার্তা লিখুন।"); return; }
      if (button) { button.disabled = true; button.setAttribute("aria-busy", "true"); }
      try {
        await setDoc(doc(db, "taskApplications", `${id}_${S.user!.uid}`), {
          taskId: id, taskTitle: k.title, customerId: k.customerId, providerId: S.user!.uid,
          providerName: S.profile?.fullName || "", message, status: "pending", createdAt: serverTimestamp()
        });
        notify(k.customerId, `New application for "${k.title}".`, `"${k.title}" কাজে নতুন আবেদন এসেছে।`, "taskApplication", `${id}_${S.user!.uid}`, "pending");
        toast(t("applied")); reload();
      } catch (error) {
        console.error("Could not submit UniTask application:", error);
        feedback.textContent = tx("Your application could not be sent. Please try again.", "আপনার আবেদন পাঠানো যায়নি। আবার চেষ্টা করুন।");
        if (button) { button.disabled = false; button.removeAttribute("aria-busy"); }
      }
    });
  } };
}
export async function myTasksPage() {
  const uid = S.user!.uid, q = (c: string, f: string) => getDocs(query(collection(db, c), where(f, "==", uid))).catch(() => ({ docs: [] }));
  const [posted, assigned, apps] = await Promise.all([q("tasks", "customerId"), q("tasks", "providerId"), q("taskApplications", "providerId")]);
  const sort = (a: Task, b: Task) => ts(b.createdAt) - ts(a.createdAt);
  const applicationStatus = (status: string) => status === "selected" ? t("app_selected")
    : status === "rejected" ? t("ts_rejected") : t("app_pending");
  const sec = (title: string, body: string) => `<h2 class="mt-8 text-xl font-bold first:mt-0">${title}</h2><div class="mt-3 grid gap-3 sm:grid-cols-2">${body || `<p class="text-slate-500">${t("no_tasks")}</p>`}</div>`;
  return { html: `<section class="mx-auto max-w-5xl px-4 py-10">${sec(t("tasks_posted"), docs<Task>(posted).sort(sort).map(card).join(""))}${sec(t("tasks_assigned"), docs<Task>(assigned).sort(sort).map(card).join(""))}
    ${sec(t("my_apps"), docs<App>(apps).map((a) => `<a href="#/task?id=${encodeURIComponent(a.taskId)}" class="card block"><b>${esc(a.taskTitle)}</b><p class="text-sm text-slate-500">${applicationStatus(a.status)}</p></a>`).join(""))}</section>` };
}
