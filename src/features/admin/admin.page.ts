import { arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { S, hasRole } from "../../core/state";
import { $, banner, esc, reload, toast } from "../../core/ui";
import { money } from "../unimart/unimart.page";
import { Report, adminReportAction, reportRow, rt } from "../reports/report.page";
import { STATUSES as ORDER_STATUSES } from "../unimart/orders.page";
import { DELIVERY_STEPS } from "../unidelivery/unidelivery.page";

const L = (en: string, bn: string) => (getLang() === "en" ? en : bn);
const TASK_STATUSES = ["open", "assigned", "in_progress", "completed", "cancelled"];

type Row = { id: string; [k: string]: any };
let tab = "over";

const load = async (c: string): Promise<Row[]> => {
  try {
    const snapshot = await getDocs(collection(db, c));
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    console.error(`Admin could not load ${c}:`, error);
    throw error;
  }
};
const select = (id: string, list: string[], cur: string, prefix: string) => `<select class="input !w-auto min-w-36" aria-label="${L("Change status", "অবস্থা পরিবর্তন")}" data-sel="${esc(id)}">${list.map((s) => `<option value="${s}" ${s === cur ? "selected" : ""}>${t(prefix + s)}</option>`).join("")}</select>`;
const btn = (act: string, id: string, label: string, cls = "btn-ghost") => `<button type="button" class="btn ${cls} !px-3 !py-1.5 text-sm" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
const row = (left: string, right: string) => `<div class="card flex flex-wrap items-center justify-between gap-3 !p-3"><div class="min-w-0">${left}</div><div class="flex flex-wrap items-center gap-2">${right}</div></div>`;

export async function adminPage() {
  if (!hasRole("admin")) return { html: `<section class="mx-auto max-w-xl px-4 py-24 text-center"><p>${t("not_admin")}</p></section>` };
  let datasets: Row[][];
  try {
    datasets = await Promise.all(["users", "products", "orders", "tasks", "deliveries", "reports", "roleRequests", "legacyRoleReviews"].map(load));
  } catch (error) {
    const code = (error as { code?: string })?.code || "";
    const message = code === "permission-denied"
      ? L("Your administrator session cannot access all management data. Sign in again or contact the project owner.", "আপনার অ্যাডমিন সেশন সব ব্যবস্থাপনা তথ্য দেখতে পারছে না। আবার লগইন করুন অথবা প্রজেক্ট মালিকের সঙ্গে যোগাযোগ করুন।")
      : L("Management data could not be loaded. Check your connection and try again.", "ব্যবস্থাপনার তথ্য লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
    return {
      html: `${banner(t("admin"), L("Management workspace", "ব্যবস্থাপনা"), "bg-navy")}<section class="mx-auto max-w-2xl px-4 py-12"><div class="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900" role="alert"><h2 class="font-extrabold">${L("Dashboard unavailable", "ড্যাশবোর্ড পাওয়া যাচ্ছে না")}</h2><p class="mt-2 text-sm leading-6">${message}</p><button type="button" id="admin-retry" class="btn btn-primary mt-5">${L("Try again", "আবার চেষ্টা করুন")}</button></div></section>`,
      bind() { $("#admin-retry")?.addEventListener("click", () => reload()); }
    };
  }
  const [users, products, orders, tasks, deliveries, reports, roleRequests, legacyReviews] = datasets;
  const tabs: [string, string][] = [["over", "a_over"], ["users", "a_users"], ["products", "a_products"], ["orders", "a_orders"], ["tasks", "a_tasks"], ["deliv", "a_deliv"], ["reports", "a_reports"], ["roles", "a_roles"], ["legacy", "a_legacy_roles"]];
  const card = (n: number, l: string) => `<div class="card relative isolate overflow-hidden border border-slate-200 bg-white p-5 shadow-sm"><div class="absolute -right-5 -top-5 -z-10 h-20 w-20 rounded-full bg-blue-50"></div><div class="text-3xl font-extrabold tracking-tight text-slate-950">${n}</div><div class="mt-1 text-sm font-medium text-slate-500">${t(l)}</div></div>`;
  let body = "";
  if (tab === "over") body = `<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">${card(users.length, "total_users")}${card(products.length, "total_products")}${card(orders.length, "total_orders")}${card(tasks.filter((k) => ["open", "assigned", "in_progress"].includes(k.status)).length, "active_tasks")}${card(deliveries.length, "total_deliv")}</div>`;
  if (tab === "users") body = `<div class="grid gap-3">${users.map((u) => { const adm = (u.roles || []).includes("admin"); return row(`<b>${esc(u.fullName || "")}</b>${u.suspended ? ` <span class="rounded-full bg-red-50 px-2 text-xs font-semibold text-red-700">${L("Suspended", "স্থগিত")}</span>` : ""}<div class="text-sm text-slate-500">${esc(u.email || "")} · ${esc((u.roles || []).join(", "))}</div>`,
    u.id === S.user!.uid ? "" : btn(u.suspended ? "unsusp" : "susp", u.id, u.suspended ? L("Reactivate", "সক্রিয় করুন") : L("Suspend", "স্থগিত করুন")) + btn(adm ? "unadmin" : "admin", u.id, t(adm ? "remove_admin" : "make_admin")) + (!adm ? btn("deluser", u.id, t("delete"), "btn-ghost text-red-600") : "")); }).join("")}</div>`;
  if (tab === "products") {
    const unverified = products.filter((p) => !Number.isInteger(p.stockQty) || p.stockQty < 0 || p.stockQty > 100000 || p.available !== (p.stockQty > 0));
    body = `${unverified.length ? `<div class="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"><b>${t("stock_audit_title")}: ${unverified.length}</b><div class="mt-2 grid gap-2">${unverified.map((p) => `<div class="text-sm">${esc(p.name || "Untitled product")} · ${esc(p.sellerName || "")} · ${t("sold_by")}: ${esc(p.sellerId || "")}</div>`).join("")}</div><p class="mt-2 text-sm">${t("stock_unverified_note")}</p></div>` : `<p class="mb-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">${t("stock_audit_empty")}</p>`}<div class="grid gap-3">${products.map((p) => row(`<b>${esc(p.name)}</b><div class="text-sm text-slate-500">${money(p.price)} · ${esc(p.sellerName || "")} · ${Number.isInteger(p.stockQty) ? `${t("stock_count_label")}: ${p.stockQty}` : t("stock_unverified")}</div>`, btn("delprod", p.id, t("delete")))).join("")}</div>`;
  }
  if (tab === "orders") body = `<div class="grid gap-3">${orders.map((o) => row(`<b>#${o.id.slice(0, 6).toUpperCase()}</b> ${money(o.totalAmount)}<div class="text-sm text-slate-500">${esc(o.customerName || "")}</div>`, select(o.id, ORDER_STATUSES, o.status, "st_") + btn("ordst", o.id, t("update"), "btn-primary"))).join("")}</div>`;
  if (tab === "tasks") body = `<div class="grid gap-3">${tasks.map((k) => row(`<b>${esc(k.title)}</b><div class="text-sm text-slate-500">${money(k.budget)} · ${esc(k.customerName || "")}</div>`, select(k.id, TASK_STATUSES, k.status, "ts_") + btn("taskst", k.id, t("update"), "btn-primary") + btn("deltask", k.id, t("delete")))).join("")}</div>`;
  if (tab === "deliv") body = `<div class="grid gap-3">${deliveries.map((d) => row(`<b>${esc(d.trackingId)}</b> ${money(d.deliveryFee)}<div class="text-sm text-slate-500">${esc(d.pickupApprox || "")} → ${esc(d.destinationApprox || "")}</div>`, select(d.id, [...DELIVERY_STEPS, "cancelled"], d.status, "ds_") + btn("delst", d.id, t("update"), "btn-primary"))).join("")}</div>`;

  if (tab === "roles") body = `<div class="grid gap-3">${roleRequests.filter((r) => r.status === "pending").map((r) => {
    const user = users.find((u) => u.uid === r.uid);
    return row(`<b>${esc(user?.fullName || r.uid)}</b><div class="text-sm text-slate-500">${esc(user?.email || "")} · ${esc(String(r.role || ""))}</div>`,
      btn("role-approve", r.id, L("Approve", "অনুমোদন")) + btn("role-reject", r.id, L("Reject", "প্রত্যাখ্যান")));
  }).join("") || `<p class="text-slate-500">${L("No pending role requests.", "কোনো pending role request নেই।")}</p>`}</div>`;
  if (tab === "legacy") {
    const privilegedRoles = ["seller", "task_provider", "delivery_partner", "service_provider"];
    const reviewed = new Set(legacyReviews.map((r) => r.id));
    const approvedRequests = new Set(roleRequests.filter((r) => r.status === "approved").map((r) => r.uid + "_" + r.role));
    const candidates = users.flatMap((u) => (u.roles || [])
      .filter((role: string) => privilegedRoles.includes(role) && !reviewed.has(u.uid + "_" + role) && !approvedRequests.has(u.uid + "_" + role))
      .map((role: string) => ({ user: u, role })));
    body = `${candidates.length ? `<div class="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">${L("These roles existed before role approval. Confirm each one before launch.", "Role approval চালুর আগের privileged role-গুলো যাচাই করুন। Launch-এর আগে প্রতিটি অনুমোদন করুন বা বাতিল করুন।")}</div><div class="grid gap-3">${candidates.map(({ user, role }) => row(`<b>${esc(user.fullName || user.uid)}</b><div class="text-sm text-slate-500">${esc(user.email || "")} · ${esc(role)}</div>`, `<button class="btn btn-ghost !px-3 !py-1.5 text-sm" data-act="legacy-retain" data-id="${esc(user.uid)}" data-role="${role}">${L("Retain role", "রোল বহাল রাখুন")}</button><button class="btn btn-ghost !px-3 !py-1.5 text-sm text-red-600" data-act="legacy-revoke" data-id="${esc(user.uid)}" data-role="${role}">${L("Revoke role", "রোল বাতিল করুন")}</button>`)).join("")}</div>` : `<p class="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">${L("No legacy privileged roles need review.", "যাচাইয়ের জন্য কোনো পুরোনো privileged role বাকি নেই।")}</p>`}`;
  }
  if (tab === "reports") body = `<div class="grid gap-3">${(reports as unknown as Report[]).sort((a, b) => Number(b.status === "open") - Number(a.status === "open")).map(reportRow).join("") || `<p class="text-slate-500">${rt("no_reports")}</p>`}</div>`;
  return { html: `${banner(t("admin"), L("Manage campus services, accounts and marketplace activity.", "ক্যাম্পাসের সেবা, অ্যাকাউন্ট ও মার্কেটপ্লেস পরিচালনা করুন।"), "bg-navy")}<section class="mx-auto max-w-6xl px-4 py-8"><div class="-mx-1 mb-6 overflow-x-auto pb-2"><div role="tablist" aria-label="${L("Admin sections", "অ্যাডমিন বিভাগ")}" class="flex min-w-max gap-2 px-1">${tabs.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === tab}" class="btn ${k === tab ? "btn-primary shadow-sm" : "btn-ghost"} min-h-10 shrink-0 !py-2 text-sm" data-tab="${k}">${l === "a_reports" ? rt("tab") : l === "a_roles" ? L("Role requests", "রোল অনুরোধ") : l === "a_legacy_roles" ? L("Legacy role audit", "পুরোনো রোল যাচাই") : t(l)}</button>`).join("")}</div></div><div id="adm" aria-live="polite">${body}</div></section>`,
  bind() {
    document.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab!; reload(); }));

    $("#adm").addEventListener("click", async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]"); if (!b || b.disabled) return;
      b.disabled = true;
      b.setAttribute("aria-busy", "true");
      const id = b.dataset.id!, act = b.dataset.act!;
      const val = () => {
        const control = Array.from(document.querySelectorAll<HTMLSelectElement>("[data-sel]")).find((item) => item.dataset.sel === id);
        if (!control) throw new Error("status_control_not_found");
        return control.value;
      };
      try {
        if (act === "admin") await updateDoc(doc(db, "users", id), { roles: arrayUnion("admin"), updatedAt: serverTimestamp() });
        if (act === "unadmin") await updateDoc(doc(db, "users", id), { roles: arrayRemove("admin"), updatedAt: serverTimestamp() });
        if (act === "susp") await updateDoc(doc(db, "users", id), { suspended: true, updatedAt: serverTimestamp() });
        if (act === "unsusp") await updateDoc(doc(db, "users", id), { suspended: false, updatedAt: serverTimestamp() });
        if (act === "deluser" && confirm(L(
          "Permanently delete this account and anonymize related personal data?",
          "এই অ্যাকাউন্ট স্থায়ীভাবে মুছে সংশ্লিষ্ট ব্যক্তিগত তথ্য anonymize করবেন?"
        ))) {
          const deleteAccount = httpsCallable<{ uid: string }, {
            deleted: boolean;
            deactivatedProducts: number;
            deletedReviews: number;
            deletedReports: number;
          }>(functions, "deleteUserAccount");
          await deleteAccount({ uid: id });
        }
        if (act === "legacy-retain" || act === "legacy-revoke") {
          const decision = act === "legacy-retain" ? "retain" : "revoke";
          if (decision === "revoke" && !confirm(L("Revoke this legacy role?", "এই পুরোনো রোলটি বাতিল করবেন?"))) return;
          const reviewLegacyRole = httpsCallable<{ uid: string; role: string; decision: "retain" | "revoke" }, { reviewed: boolean; decision: string; replayed: boolean }>(functions, "reviewLegacyRole");
          await reviewLegacyRole({ uid: id, role: b.dataset.role || "", decision });
        }
        if (act === "role-approve" || act === "role-reject") {
          const request = roleRequests.find((r) => r.id === id);
          if (!request || request.status !== "pending") throw new Error("role_request_not_pending");
          const batch = writeBatch(db);
          if (act === "role-approve") {
            batch.update(doc(db, "users", request.uid), {
              roles: arrayUnion(request.role),
              updatedAt: serverTimestamp()
            });
          }
          batch.update(doc(db, "roleRequests", id), {
            status: act === "role-approve" ? "approved" : "rejected",
            reviewedBy: S.user!.uid,
            reviewedAt: serverTimestamp()
          });
          await batch.commit();
        }
        if (act === "delprod" && confirm(t("delete") + "?")) {
          const removeProduct = httpsCallable<{ productId: string }, { deleted: boolean; imageDeleted: boolean }>(
            functions,
            "adminDeleteProduct"
          );
          await removeProduct({ productId: id });
        }
        if (act === "ordst") await updateDoc(doc(db, "orders", id), { status: val(), updatedBy: S.user!.uid });
        if (act === "taskst") await updateDoc(doc(db, "tasks", id), { status: val(), updatedBy: S.user!.uid, updatedAt: serverTimestamp() });
        if (act === "deltask" && confirm(t("delete") + "?")) await deleteDoc(doc(db, "tasks", id));
        if (act === "delst") await updateDoc(doc(db, "deliveries", id), { status: val(), updatedBy: S.user!.uid, statusHistory: arrayUnion({ status: val(), at: Date.now() }) });
        if (act.startsWith("rp-")) {
          const noteInput = Array.from(document.querySelectorAll<HTMLInputElement>("[data-note]")).find((item) => item.dataset.note === id);
          await adminReportAction(act, id, reports as unknown as Report[], noteInput?.value.trim() || "");
        }
        toast(t("saved")); reload();
      } catch (error) {
        console.error("Admin action failed:", { action: act, id, error });
        const code = (error as { code?: string })?.code || "";
        toast(code === "permission-denied"
          ? L("Permission denied. Your admin access may have changed.", "অনুমতি নেই। আপনার অ্যাডমিন অ্যাক্সেস পরিবর্তিত হয়ে থাকতে পারে।")
          : code === "unavailable" || code === "deadline-exceeded"
            ? L("Network problem. Check your connection and retry.", "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")
            : code === "failed-precondition"
              ? L("This action is no longer valid for the current record. Refresh and review it.", "বর্তমান রেকর্ডে এই কাজটি আর বৈধ নয়। রিফ্রেশ করে আবার যাচাই করুন।")
              : L("The action could not be completed. Please try again.", "কাজটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।"));
      } finally {
        b.disabled = false;
        b.removeAttribute("aria-busy");
      }
    });
  } };
}
