import { addDoc, collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { S, hasRole } from "../../core/state";
import { $, banner, esc, reload, toast } from "../../core/ui";
import { money } from "../unimart/unimart.page";
import { addRole, notify, notifyTask } from "../../core/notify";

export type Task = { id: string; title: string; description: string; category: string; budget: number; deadline: string; location: string; customerId: string; customerName: string; providerId: string | null; providerName?: string; status: string; createdAt?: { seconds: number } };
type App = { id: string; taskId: string; taskTitle: string; customerId: string; providerId: string; providerName: string; message: string; status: string };
export const TCATS = ["study", "printing", "documents", "shopping", "room", "errands", "other"];

const tx = (en: string, bn: string) => (getLang() === "en" ? en : bn);
const tcl = (c: string) => { const i = TCATS.indexOf(c); return i < 0 ? esc(c) : t("tc" + i); };
const TT: Record<string, string> = { open: "badge-blue", assigned: "badge-violet", in_progress: "badge-amber", completed: "badge-green", cancelled: "badge-red" };
export const tbadge = (s: string) => `<span class="badge ${TT[s] || ""}">${t("ts_" + s)}</span>`;
const F = { q: "", cat: "" };
const ts = (x?: { seconds: number }) => x?.seconds || 0;

const ic = (d: string, c = "h-4 w-4") => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  search: ic(`<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>`, "h-5 w-5"),
  pin: ic(`<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>`),
  cal: ic(`<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>`),
  tag: ic(`<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><path d="M7 7h.01"/>`),
  check: ic(`<path d="M20 6 9 17l-5-5"/>`, "h-3.5 w-3.5"),
  info: ic(`<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>`, "h-5 w-5"),
  plus: ic(`<path d="M12 5v14M5 12h14"/>`),
  clip: ic(`<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>`, "h-10 w-10"),
};
const av = (n: string, c = "h-10 w-10") => `<span class="${c} grid shrink-0 place-items-center rounded-full bg-task font-bold text-white">${esc((n || "?").trim().charAt(0).toUpperCase())}</span>`;
const daysLeft = (d: string) => (d ? Math.ceil((new Date(d + "T23:59:59").getTime() - Date.now()) / 864e5) : null);
const dueChip = (k: Task) => {
  if (!["open", "assigned", "in_progress"].includes(k.status)) return "";
  const n = daysLeft(k.deadline);
  if (n === null) return "";
  if (n < 0) return `<span class="badge badge-red">${tx("Overdue", "সময় পেরিয়েছে")}</span>`;
  if (n <= 2) return `<span class="badge badge-amber">${n === 0 ? tx("Due today", "আজই শেষ") : tx("Due soon", "শীঘ্রই শেষ")}</span>`;
  return "";
};

const card = (k: Task) => `<a href="#/task?id=${k.id}" class="group card card-hover flex flex-col gap-2 p-4">
  <div class="flex flex-wrap items-center justify-between gap-2"><span class="flex items-center gap-1.5">${tbadge(k.status)}${dueChip(k)}</span><span class="text-lg font-extrabold text-task">${money(k.budget)}</span></div>
  <h3 class="line-clamp-2 text-lg font-bold transition group-hover:text-task">${esc(k.title)}</h3>
  <div class="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm text-slate-500"><span class="inline-flex items-center gap-1.5">${I.tag}${tcl(k.category)}</span>${k.location ? `<span class="inline-flex items-center gap-1.5">${I.pin}${esc(k.location)}</span>` : ""}${k.deadline ? `<span class="inline-flex items-center gap-1.5">${I.cal}${esc(k.deadline)}</span>` : ""}</div></a>`;
const docs = <T,>(s: { docs: { id: string; data: () => unknown }[] }) => s.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T);

const steps = (st: string) => {
  if (st === "cancelled") return `<div class="mt-5 rounded-xl bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-600">${t("ts_cancelled")}</div>`;
  const flow = ["open", "assigned", "in_progress", "completed"], cur = flow.indexOf(st);
  return `<ol class="mt-6 flex items-start" aria-label="${tx("Task progress", "টাস্কের অগ্রগতি")}">${flow.map((s, i) => `<li class="relative flex flex-1 flex-col items-center text-center">${i > 0 ? `<span class="absolute -left-1/2 top-3 h-0.5 w-full -translate-y-1/2 ${i <= cur ? "bg-task" : "bg-slate-200"}"></span>` : ""}
    <span class="relative z-10 grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold ${i <= cur ? "bg-task text-white" : "bg-slate-200 text-slate-500"}">${i < cur || (st === "completed" && i === cur) ? I.check : i + 1}</span>
    <span class="mt-1.5 text-[10px] leading-tight sm:text-xs ${i === cur ? "font-bold text-ink" : i < cur ? "text-slate-600" : "text-slate-400"}">${t("ts_" + s)}</span></li>`).join("")}</ol>`;
};

/* ---------- টাস্ক তালিকা + নতুন টাস্ক ---------- */
export async function unitaskPage() {
  const all = docs<Task>(await getDocs(query(collection(db, "tasks"), orderBy("createdAt", "desc"), limit(100))).catch(() => ({ docs: [] })));
  const q = F.q.toLowerCase();
  const list = all.filter((k) => k.status !== "cancelled" && (!F.cat || k.category === F.cat) && (!q || (k.title + " " + (k.description || "")).toLowerCase().includes(q)));
  const opt = (v: string, l: string, c: string) => `<option value="${v}" ${v === c ? "selected" : ""}>${l}</option>`;
  const chip = (v: string, l: string) => `<button type="button" data-chip="${esc(v)}" aria-pressed="${F.cat === v}" class="shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition ${F.cat === v ? "border-task bg-task text-white" : "border-line bg-surface text-slate-600 hover:border-task hover:text-task"}">${l}</button>`;
  const today = new Date().toISOString().slice(0, 10);
  const post = S.user ? `<form id="pt" class="card grid h-fit gap-3.5 lg:sticky lg:top-28"><div><h2 class="text-lg font-bold">${t("post_task")}</h2><p class="text-sm text-slate-500">${tx("Describe what you need and set a fair budget.", "কী লাগবে লিখুন আর ন্যায্য বাজেট দিন।")}</p></div>
    <label class="grid gap-1 text-sm font-semibold">${t("t_title")}<input id="tt" class="input" required maxlength="80"></label>
    <label class="grid gap-1 text-sm font-semibold">${t("desc")}<textarea id="td" class="input" rows="3" maxlength="500" required></textarea></label>
    <div class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"><label class="grid gap-1 text-sm font-semibold">${t("p_cat")}<select id="tc" class="input">${TCATS.map((c, i) => opt(c, t("tc" + i), "")).join("")}</select></label>
    <label class="grid gap-1 text-sm font-semibold">${t("t_budget")}<input id="tb" type="number" min="20" class="input" required></label></div>
    <div class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"><label class="grid gap-1 text-sm font-semibold">${t("t_deadline")}<input id="tl" type="date" min="${today}" class="input" required></label>
    <label class="grid gap-1 text-sm font-semibold">${t("t_loc")}<input id="tp" class="input" required maxlength="80"></label></div>
    <p id="msg" role="alert" class="text-sm text-red-600"></p><button id="pb" class="btn btn-lg w-full bg-task text-white shadow-sm hover:brightness-110">${t("post_task")}</button></form>`
    : `<div class="card h-fit text-center"><span class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-task/10 text-task">${I.plus}</span><p class="mt-4 font-semibold">${t("login_first")}</p><a class="btn btn-lg mt-4 w-full bg-task text-white hover:brightness-110" href="#/login">${t("login")}</a></div>`;
  const empty = `<div class="col-span-full rounded-2xl border border-dashed border-line bg-surface px-6 py-14 text-center"><span class="mx-auto grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-slate-300">${I.clip}</span><p class="mt-4 font-semibold">${t("no_tasks")}</p></div>`;
  return { html: `${banner("UniTask", t("ut_sub"), "bg-task")}<section class="mx-auto max-w-6xl px-4 py-8">
    <div class="mb-6 flex items-start gap-3 rounded-2xl border border-task/30 bg-task/10 p-4 text-sm"><span class="mt-0.5 shrink-0 text-task">${I.info}</span><p>${t("ut_note")}</p></div>
    <div class="grid items-start gap-8 lg:grid-cols-[1fr_360px]"><div>
      <form id="fl" class="grid gap-3 sm:grid-cols-[1fr_220px_auto]"><div class="relative"><span class="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-slate-400">${I.search}</span><input id="fq" type="search" class="input pl-11" placeholder="${t("search")}" aria-label="${t("search")}" value="${esc(F.q)}"></div>
      <select id="fc" class="input" aria-label="${t("p_cat")}">${opt("", t("all_cat"), F.cat)}${TCATS.map((c, i) => opt(c, t("tc" + i), F.cat)).join("")}</select><button class="btn btn-primary">${t("apply")}</button></form>
      <div class="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="${t("p_cat")}">${chip("", t("all_cat"))}${TCATS.map((c, i) => chip(c, t("tc" + i))).join("")}</div>
      <div class="mt-3 flex items-center justify-between"><p class="text-sm text-slate-500" aria-live="polite">${list.length} ${tx("tasks", "টি টাস্ক")}</p>${S.user ? `<button type="button" id="go" class="btn btn-sm gap-1.5 bg-task text-white hover:brightness-110 lg:hidden">${I.plus}${t("post_task")}</button>` : ""}</div>
      <div class="mt-3 grid gap-4 sm:grid-cols-2">${list.map(card).join("") || empty}</div></div>${post}</div></section>`,
  bind() {
    const ap = () => { F.q = $<HTMLInputElement>("#fq").value.trim(); F.cat = $<HTMLSelectElement>("#fc").value; reload(); };
    $<HTMLFormElement>("#fl").addEventListener("submit", (e) => { e.preventDefault(); ap(); }); $("#fc").addEventListener("change", ap);
    document.querySelectorAll<HTMLElement>("[data-chip]").forEach((b) => b.addEventListener("click", () => { $<HTMLSelectElement>("#fc").value = b.dataset.chip!; ap(); }));
    $("#go")?.addEventListener("click", () => $("#pt").scrollIntoView({ behavior: "smooth" }));
    $<HTMLFormElement>("#pt")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $<HTMLButtonElement>("#pb"); btn.disabled = true;
      try {
        await addDoc(collection(db, "tasks"), { title: $<HTMLInputElement>("#tt").value.trim(), description: $<HTMLTextAreaElement>("#td").value.trim(), category: $<HTMLSelectElement>("#tc").value,
          budget: +$<HTMLInputElement>("#tb").value, deadline: $<HTMLInputElement>("#tl").value, location: $<HTMLInputElement>("#tp").value.trim(), customerId: S.user!.uid,
          customerName: S.profile?.fullName || "", providerId: null, status: "open", createdAt: serverTimestamp() });
        toast(t("saved")); reload();
      } catch (er) { $("#msg").textContent = (er as { code?: string }).code || "error"; btn.disabled = false; }
    });
  } };
}

/* ---------- টাস্কের বিস্তারিত ---------- */
export async function taskPage(id: string) {
  const s = await getDoc(doc(db, "tasks", id)).catch(() => null);
  if (!s || !s.exists()) return { html: `<section class="mx-auto max-w-xl px-4 py-24 text-center"><span class="mx-auto grid h-20 w-20 place-items-center rounded-full bg-slate-100 text-slate-300">${I.clip}</span><p class="mt-5 text-lg font-semibold">${t("no_tasks")}</p><a class="btn btn-primary mt-6" href="#/unitask">UniTask</a></section>` };
  const k = { id, ...(s.data() as Omit<Task, "id">) }, uid = S.user?.uid, owner = uid === k.customerId, prov = uid === k.providerId;
  let apps: App[] = [], applied = false;
  if (owner) apps = docs<App>(await getDocs(query(collection(db, "taskApplications"), where("taskId", "==", id), where("customerId", "==", uid))).catch(() => ({ docs: [] })));
  else if (uid && hasRole("task_provider")) applied = !(await getDocs(query(collection(db, "taskApplications"), where("taskId", "==", id), where("providerId", "==", uid))).catch(() => ({ empty: true }))).empty;
  const stBtn = (st: string, l: string, cls = "bg-task text-white hover:brightness-110") => `<button class="btn btn-lg ${cls}" data-st="${st}">${l}</button>`;
  let act = "";
  if (!S.user) act = `<a class="btn btn-lg bg-task text-white hover:brightness-110" href="#/login">${t("login_first")}</a>`;
  else if (owner) {
    act = `<h3 class="flex items-center gap-2 text-lg font-bold">${t("applicants")}<span class="badge">${apps.length}</span></h3><div class="mt-3 grid gap-3">${apps.map((a, i) => `<div class="flex items-start gap-3 rounded-2xl border border-line p-3">${av(a.providerName)}<div class="min-w-0 flex-1"><b>${esc(a.providerName)}</b><p class="mt-0.5 break-words text-sm text-slate-500">${esc(a.message)}</p></div>${k.status === "open" ? `<button class="btn btn-sm bg-task text-white hover:brightness-110" data-sel="${i}">${t("select")}</button>` : a.status === "selected" ? tbadge("assigned") : ""}</div>`).join("") || `<p class="rounded-2xl border border-dashed border-line p-6 text-center text-slate-500">${t("no_applicants")}</p>`}</div>
      <div class="mt-5 flex flex-wrap gap-2">${k.status === "in_progress" ? stBtn("completed", t("mark_done")) : ""}${["open", "assigned", "in_progress"].includes(k.status) ? stBtn("cancelled", t("cancel_task"), "btn-ghost") : ""}</div>`;
  } else if (prov) act = k.status === "assigned" ? stBtn("in_progress", t("mark_start")) : k.status === "in_progress" ? stBtn("completed", t("mark_done")) : "";
  else if (k.status === "open") {
    if (!hasRole("task_provider")) act = `<p class="mb-3">${t("provider_only")}</p><button id="bp" class="btn btn-lg bg-task text-white hover:brightness-110">${t("become_provider")}</button>`;
    else if (applied) act = `<p class="inline-flex items-center gap-2 rounded-xl bg-deliver/10 px-4 py-2.5 font-semibold text-deliver">${I.check}${t("applied")}</p>`;
    else act = `<form id="ap" class="grid gap-3"><label class="grid gap-1 text-sm font-semibold">${t("apply_msg")}<textarea id="am" class="input" rows="3" required maxlength="300"></textarea></label><button class="btn btn-lg bg-task text-white hover:brightness-110">${t("apply_task")}</button></form>`;
  }
  const meta = (icon: string, v: string) => (v ? `<span class="inline-flex items-center gap-1.5">${icon}${v}</span>` : "");
  return { html: `${banner("UniTask", t("ut_sub"), "bg-task")}<section class="mx-auto max-w-3xl px-4 py-8">
    <nav class="mb-4 text-sm text-slate-500" aria-label="Breadcrumb"><a href="#/unitask" class="transition hover:text-task">UniTask</a> <span class="mx-1">›</span> <span>${tcl(k.category)}</span></nav>
    <div class="card p-6 sm:p-8"><div class="flex flex-wrap items-center justify-between gap-2"><span class="flex items-center gap-1.5">${tbadge(k.status)}${dueChip(k)}</span><span class="text-3xl font-extrabold text-task">${money(k.budget)}</span></div>
    <h2 class="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">${esc(k.title)}</h2>
    <div class="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-slate-500">${meta(I.tag, tcl(k.category))}${meta(I.pin, esc(k.location || ""))}${meta(I.cal, `${t("due")} ${esc(k.deadline || "")}`)}</div>
    ${steps(k.status)}
    <div class="mt-6 grid gap-3 sm:grid-cols-2"><div class="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">${av(k.customerName)}<div class="min-w-0"><div class="text-xs text-slate-500">${t("posted_by")}</div><div class="truncate font-semibold">${esc(k.customerName || "")}</div></div></div>
    ${k.providerName ? `<div class="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">${av(k.providerName)}<div class="min-w-0"><div class="text-xs text-slate-500">${t("assigned_to")}</div><div class="truncate font-semibold">${esc(k.providerName)}</div></div></div>` : ""}</div>
    <p class="mt-6 whitespace-pre-line leading-relaxed text-slate-700">${esc(k.description || "")}</p>
    <div class="mt-8 border-t border-line pt-6">${act}</div></div></section>`,
  bind() {
    const upd = async (data: object) => { try { await updateDoc(doc(db, "tasks", id), { ...data, updatedAt: serverTimestamp() }); reload(); return true; } catch { toast("error"); return false; } };
    document.querySelectorAll<HTMLElement>("[data-st]").forEach((b) => b.addEventListener("click", async () => {
      const st = b.dataset.st!; if (!(await upd({ status: st }))) return; const other = owner ? k.providerId : k.customerId; if (other) notifyTask(other, k.title, st, id);
    }));
    document.querySelectorAll<HTMLElement>("[data-sel]").forEach((b) => b.addEventListener("click", async () => {
      const a = apps[+b.dataset.sel!]; if (!(await upd({ providerId: a.providerId, providerName: a.providerName, status: "assigned" }))) return;
      await updateDoc(doc(db, "taskApplications", a.id), { status: "selected" }).catch(() => {}); notify(a.providerId, `You were selected for "${k.title}".`, `আপনাকে "${k.title}" কাজের জন্য নির্বাচন করা হয়েছে।`, { kind: "success", link: `#/task?id=${id}` });
    }));
    $("#bp")?.addEventListener("click", async () => { await addRole("task_provider"); });
    $<HTMLFormElement>("#ap")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      await addDoc(collection(db, "taskApplications"), { taskId: id, taskTitle: k.title, customerId: k.customerId, providerId: S.user!.uid, providerName: S.profile?.fullName || "", message: $<HTMLTextAreaElement>("#am").value.trim(), status: "pending", createdAt: serverTimestamp() });
      notify(k.customerId, `New application for "${k.title}".`, `"${k.title}" কাজে নতুন আবেদন এসেছে।`, { link: `#/task?id=${id}` }); toast(t("applied")); reload();
    });
  } };
}

/* ---------- আমার টাস্ক ---------- */
export async function myTasksPage() {
  const uid = S.user!.uid, q = (c: string, f: string) => getDocs(query(collection(db, c), where(f, "==", uid))).catch(() => ({ docs: [] }));
  const [posted, assigned, apps] = await Promise.all([q("tasks", "customerId"), q("tasks", "providerId"), q("taskApplications", "providerId")]);
  const sort = (a: Task, b: Task) => ts(b.createdAt) - ts(a.createdAt);
  const AS: Record<string, [string, string, string]> = { pending: ["Pending", "অপেক্ষমাণ", "badge-amber"], selected: ["Selected", "নির্বাচিত", "badge-green"] };
  const sec = (title: string, items: string[], first = false) => `<div class="${first ? "" : "mt-10"}"><h2 class="flex items-center gap-2 text-xl font-extrabold">${title}<span class="badge">${items.length}</span></h2><div class="mt-4 grid gap-4 sm:grid-cols-2">${items.join("") || `<p class="col-span-full rounded-2xl border border-dashed border-line bg-surface px-6 py-8 text-center text-slate-500">${t("no_tasks")}</p>`}</div></div>`;
  const appCard = (a: App) => { const m = AS[a.status]; return `<a href="#/task?id=${a.taskId}" class="card card-hover flex items-center justify-between gap-3 p-4"><b class="line-clamp-2">${esc(a.taskTitle)}</b><span class="badge shrink-0 ${m ? m[2] : ""}">${m ? tx(m[0], m[1]) : esc(a.status)}</span></a>`; };
  return { html: `${banner("UniTask", t("my_tasks"), "bg-task")}<section class="mx-auto max-w-5xl px-4 py-8">${sec(t("tasks_posted"), docs<Task>(posted).sort(sort).map(card), true)}${sec(t("tasks_assigned"), docs<Task>(assigned).sort(sort).map(card))}${sec(t("my_apps"), docs<App>(apps).map(appCard))}</section>` };
}
