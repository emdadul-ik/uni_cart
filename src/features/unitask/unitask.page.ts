import { addDoc, collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "../../core/firebase";
import { t } from "../../core/i18n";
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
const card = (k: Task) => `<a href="#/task?id=${encodeURIComponent(k.id)}" class="card card-interactive group block overflow-hidden !p-0"><div class="flex items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-violet-50/80 to-white px-5 py-4">${tbadge(k.status)}<span class="text-xl font-extrabold tracking-tight text-slate-950">${money(k.budget)}</span></div>
  <div class="p-5"><h3 class="text-base font-extrabold leading-6 text-slate-900 transition group-hover:text-violet-700">${esc(k.title)}</h3><p class="mt-2 line-clamp-2 text-sm leading-6 text-slate-500">${esc(k.description || "")}</p><div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-500"><span>◈ ${tcl(k.category)}</span><span>⌖ ${esc(k.location || "")}</span>${k.deadline ? `<span>◷ ${t("due")} ${esc(k.deadline)}</span>` : ""}</div><span class="mt-4 inline-flex items-center gap-2 text-sm font-bold text-violet-700">${t("apply_task")} <span class="transition group-hover:translate-x-1">→</span></span></div></a>`;
const docs = <T,>(s: { docs: { id: string; data: () => unknown }[] }) => s.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T);

export async function unitaskPage() {
  const all = docs<Task>(await getDocs(query(collection(db, "tasks"), orderBy("createdAt", "desc"), limit(100))).catch(() => ({ docs: [] })));
  const q = F.q.toLowerCase();
  const list = all.filter((k) => k.status !== "cancelled" && (!F.cat || k.category === F.cat) && (!q || (k.title + " " + (k.description || "")).toLowerCase().includes(q)));
  const opt = (v: string, l: string, c: string) => `<option value="${v}" ${v === c ? "selected" : ""}>${l}</option>`;
  const post = S.user ? `<form id="pt" class="card grid h-fit gap-4 border-slate-200/70 !p-5 shadow-[0_18px_55px_rgba(15,23,42,.07)] sm:!p-6"><div><span class="section-kicker">CREATE A REQUEST</span><h2 class="mt-2 text-xl font-extrabold tracking-tight text-slate-950">${t("post_task")}</h2><p class="mt-1 text-xs leading-5 text-slate-500">Share the details so a suitable student can help.</p></div>
    <label class="grid gap-1 text-sm font-medium">${t("t_title")}<input id="tt" class="input" required maxlength="80"></label>
    <label class="grid gap-1 text-sm font-medium">${t("desc")}<textarea id="td" class="input" rows="3" maxlength="500" required></textarea></label>
    <label class="grid gap-1 text-sm font-medium">${t("p_cat")}<select id="tc" class="input">${TCATS.map((c, i) => opt(c, t("tc" + i), "")).join("")}</select></label>
    <label class="grid gap-1 text-sm font-medium">${t("t_budget")}<input id="tb" type="number" min="20" class="input" required></label>
    <label class="grid gap-1 text-sm font-medium">${t("t_deadline")}<input id="tl" type="date" class="input" required></label>
    <label class="grid gap-1 text-sm font-medium">${t("t_loc")}<input id="tp" class="input" required maxlength="80"></label>
    <p id="msg" role="alert" class="text-sm text-red-600"></p><button class="btn btn-primary bg-task hover:bg-purple-800">${t("post_task")}</button></form>`
    : `<div class="card h-fit"><p>${t("login_first")}</p><a class="btn btn-primary mt-3" href="#/login">${t("login")}</a></div>`;
  return { html: `<section class="relative isolate overflow-hidden bg-gradient-to-br from-violet-950 via-violet-800 to-indigo-900 text-white"><div class="soft-grid absolute inset-0 -z-10 opacity-50"></div><div class="mx-auto max-w-7xl px-5 py-12 sm:px-8 md:py-16"><span class="inline-flex rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-widest text-violet-100">Campus help, made simple</span><h1 class="mt-5 max-w-3xl text-4xl font-extrabold tracking-tight sm:text-5xl">UniTask</h1><p class="mt-3 max-w-2xl text-sm leading-7 text-violet-100 sm:text-base">${t("ut_sub")}</p></div></section><section class="mx-auto max-w-7xl px-5 py-10 sm:px-8"><p class="mb-7 rounded-2xl border border-violet-200 bg-violet-50/80 p-4 text-sm leading-6 text-violet-900">${t("ut_note")}</p>
    <div class="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_380px]"><div><form id="fl" class="grid gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[minmax(0,1fr)_210px_auto]"><input id="fq" type="search" class="input" placeholder="${t("search")}" aria-label="${t("search")}" value="${esc(F.q)}">
    <select id="fc" class="input" aria-label="${t("p_cat")}">${opt("", t("all_cat"), F.cat)}${TCATS.map((c, i) => opt(c, t("tc" + i), F.cat)).join("")}</select><button class="btn btn-primary bg-task hover:bg-violet-800">${t("apply")}</button></form>
    <div class="mt-5 grid gap-4 sm:grid-cols-2">${list.map(card).join("") || `<p class="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">${t("no_tasks")}</p>`}</div></div>${post}</div></section>`,
  bind() {
    const ap = () => { F.q = $<HTMLInputElement>("#fq").value.trim(); F.cat = $<HTMLSelectElement>("#fc").value; reload(); };
    $<HTMLFormElement>("#fl").addEventListener("submit", (e) => { e.preventDefault(); ap(); }); $("#fc").addEventListener("change", ap);
    $<HTMLFormElement>("#pt")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await addDoc(collection(db, "tasks"), { title: $<HTMLInputElement>("#tt").value.trim(), description: $<HTMLTextAreaElement>("#td").value.trim(), category: $<HTMLSelectElement>("#tc").value,
          budget: +$<HTMLInputElement>("#tb").value, deadline: $<HTMLInputElement>("#tl").value, location: $<HTMLInputElement>("#tp").value.trim(), customerId: S.user!.uid,
          customerName: S.profile?.fullName || "", providerId: null, status: "open", createdAt: serverTimestamp() });
        toast(t("saved")); reload();
      } catch (er) { $("#msg").textContent = (er as { code?: string }).code || "error"; }
    });
  } };
}

export async function taskPage(id: string) {
  const s = await getDoc(doc(db, "tasks", id)).catch(() => null);
  if (!s || !s.exists()) return { html: `<section class="mx-auto max-w-xl px-4 py-24 text-center"><p>${t("no_tasks")}</p><a class="btn btn-primary mt-6" href="#/unitask">UniTask</a></section>` };
  const k = { id, ...(s.data() as Omit<Task, "id">) }, uid = S.user?.uid, owner = uid === k.customerId, prov = uid === k.providerId;
  let apps: App[] = [], applied = false;
  if (owner) apps = docs<App>(await getDocs(query(collection(db, "taskApplications"), where("taskId", "==", id), where("customerId", "==", uid))).catch(() => ({ docs: [] })));
  else if (uid && hasRole("task_provider")) applied = !(await getDocs(query(collection(db, "taskApplications"), where("taskId", "==", id), where("providerId", "==", uid))).catch(() => ({ empty: true }))).empty;
  const stBtn = (st: string, l: string, cls = "btn-primary") => `<button class="btn ${cls}" data-st="${st}">${l}</button>`;
  let act = "";
  if (!S.user) act = `<a class="btn btn-primary" href="#/login">${t("login_first")}</a>`;
  else if (owner) {
    act = `<h3 class="mt-6 text-lg font-bold">${t("applicants")}</h3><div class="mt-3 grid gap-3">${apps.map((a, i) => `<div class="card flex items-center justify-between gap-3 !p-3"><div><b>${esc(a.providerName)}</b><p class="text-sm text-slate-500">${esc(a.message)}</p></div>${k.status === "open" ? `<button class="btn btn-primary" data-sel="${i}">${t("select")}</button>` : a.status === "selected" ? tbadge("assigned") : a.status === "rejected" ? `<span class="text-xs text-slate-500">${t("ts_rejected")}</span>` : ""}</div>`).join("") || `<p class="text-slate-500">${t("no_applicants")}</p>`}</div>
      <div class="mt-5 flex flex-wrap gap-2">${k.status === "in_progress" ? stBtn("completed", t("mark_done")) : ""}${["open", "assigned", "in_progress"].includes(k.status) ? stBtn("cancelled", t("cancel_task"), "btn-ghost") : ""}</div>`;
  } else if (prov) act = k.status === "assigned" ? stBtn("in_progress", t("mark_start")) : k.status === "in_progress" ? stBtn("completed", t("mark_done")) : "";
  else if (k.status === "open") {
    if (!hasRole("task_provider")) act = `<p class="mb-3">${t("provider_only")}</p><button id="bp" class="btn btn-primary">${t("become_provider")}</button>`;
    else if (applied) act = `<p class="font-semibold text-deliver">${t("applied")}</p>`;
    else act = `<form id="ap" class="grid gap-3"><label class="grid gap-1 text-sm font-medium">${t("apply_msg")}<textarea id="am" class="input" rows="3" required maxlength="300"></textarea></label><button class="btn btn-primary">${t("apply_task")}</button></form>`;
  }
  return { html: `${banner("UniTask", t("ut_sub"), "bg-task")}<section class="mx-auto max-w-4xl px-5 py-10 sm:px-8"><div class="card overflow-hidden !p-0 shadow-[0_18px_55px_rgba(15,23,42,.07)]"><div class="border-b border-slate-100 bg-gradient-to-r from-violet-50 to-white p-6 sm:p-8"><div class="flex flex-wrap items-center justify-between gap-3">${tbadge(k.status)}<span class="rounded-2xl bg-white px-4 py-2 text-2xl font-extrabold text-slate-950 shadow-sm">${money(k.budget)}</span></div>
    <h2 class="mt-5 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">${esc(k.title)}</h2><p class="mt-2 text-sm text-slate-500">${tcl(k.category)} · ${esc(k.location || "")} · ${t("due")} ${esc(k.deadline || "")}</p></div><div class="p-6 sm:p-8">
    <p class="mt-1 text-sm text-slate-500">${t("posted_by")} ${esc(k.customerName || "")}${k.providerName ? ` · ${t("assigned_to")}: ${esc(k.providerName)}` : ""}</p><p class="mt-5 whitespace-pre-line text-sm leading-7 text-slate-700">${esc(k.description || "")}</p><div class="mt-7 border-t border-slate-100 pt-6">${act}</div></div></div></section>`,
  bind() {
    const upd = async (data: object): Promise<boolean> => {
      try {
        await updateDoc(doc(db, "tasks", id), { ...data, updatedBy: S.user!.uid, updatedAt: serverTimestamp() });
        return true;
      } catch {
        toast("error");
        return false;
      }
    };
    document.querySelectorAll<HTMLElement>("[data-st]").forEach((b) => b.addEventListener("click", async () => {
      const st = b.dataset.st!;
      if (!(await upd({ status: st }))) return;
      const other = owner ? k.providerId : k.customerId;
      if (other) notify(other, `Task "${k.title}" is now: ${en(st)}`, `টাস্ক "${k.title}" এখন: ${bn(st)}`, "task", id, st);
      reload();
    }));
    document.querySelectorAll<HTMLElement>("[data-sel]").forEach((b) => b.addEventListener("click", async () => {
      const application = apps[+b.dataset.sel!];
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
      } catch {
        toast("error");
      }
    }));
    $("#bp")?.addEventListener("click", async () => { try { const status = await addRole("task_provider"); toast(status === "pending" ? t("role_pending") : status === "already-approved" ? t("role_already_approved") : String(status)); } catch (error) { toast(error instanceof Error && error.message === "email_verification_required" ? t("verify_email_required") : "error"); } });
    $<HTMLFormElement>("#ap")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      await setDoc(doc(db, "taskApplications", `${id}_${S.user!.uid}`), { taskId: id, taskTitle: k.title, customerId: k.customerId, providerId: S.user!.uid, providerName: S.profile?.fullName || "", message: $<HTMLTextAreaElement>("#am").value.trim(), status: "pending", createdAt: serverTimestamp() });
      notify(k.customerId, `New application for "${k.title}".`, `"${k.title}" কাজে নতুন আবেদন এসেছে।`, "taskApplication", `${id}_${S.user!.uid}`, "pending"); toast(t("applied")); reload();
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
