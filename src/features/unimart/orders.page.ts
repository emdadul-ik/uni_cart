import { collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { t } from "../../core/i18n";
import { S, hasRole } from "../../core/state";
import { $, esc, toast } from "../../core/ui";
import { money } from "./unimart.page";
import { bn, en, notify } from "../../core/notify";
import { rt } from "../reports/report.page";

export const STATUSES = ["placed", "confirmed", "preparing", "out", "delivered", "cancelled"];
type O = { id: string; customerId: string; items: { productId: string; name: string; qty: number }[]; totalAmount: number; status: string; customerName?: string; phone?: string; deliveryAddress?: string; createdAt?: { seconds: number } };

const load = async (field: string, uid: string): Promise<O[]> => {
  const s = await getDocs(query(collection(db, "orders"), where(field, "==", uid)));
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<O, "id">) })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
};
const row = (o: O, seller: boolean) => `<div class="card"><div class="flex flex-wrap items-center justify-between gap-2"><b>#${o.id.slice(0, 6).toUpperCase()}</b><span class="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-brand">${t("st_" + o.status)}</span></div>
  <p class="mt-2 text-sm text-slate-600">${o.items.map((x) => `${esc(x.name)} × ${x.qty}${seller ? "" : ` · <a class="text-red-600 underline" href="#/report?id=${encodeURIComponent(x.productId)}">${rt("report_btn")}</a>`}`).join("<br>")}</p><p class="mt-1 font-bold">${money(o.totalAmount)}</p>
  <p class="text-sm text-slate-500">${seller ? `${t("buyer")}: ${esc(o.customerName || "")} · ${esc(o.phone || "")} · ` : ""}${esc(o.deliveryAddress || "")}</p>
  ${seller ? `<div class="mt-3 flex gap-2"><select class="input !w-auto" data-st="${esc(o.id)}" aria-label="${t("update")}">${STATUSES.map((s) => `<option value="${s}" ${s === o.status ? "selected" : ""}>${t("st_" + s)}</option>`).join("")}</select><button class="btn btn-primary !py-2 text-sm" data-up="${esc(o.id)}" data-cid="${esc(o.customerId)}">${t("update")}</button></div>` : ""}</div>`;

export async function ordersPage() {
  const uid = S.user!.uid;
  const [mine, recv] = await Promise.all([load("customerId", uid).catch(() => [] as O[]), hasRole("seller") ? load("sellerId", uid).catch(() => [] as O[]) : Promise.resolve(null)]);
  const sec = (title: string, list: O[], seller: boolean) => `<h2 class="mt-8 text-xl font-bold first:mt-0">${title}</h2><div class="mt-3 grid gap-3">${list.map((o) => row(o, seller)).join("") || `<p class="text-slate-500">${t("no_orders")}</p>`}</div>`;
  return { html: `<section class="mx-auto max-w-3xl px-4 py-10">${sec(t("my_orders"), mine, false)}${recv ? sec(t("orders_recv"), recv, true) : ""}</section>`,
  bind() {
    document.querySelectorAll<HTMLElement>("[data-up]").forEach((b) => b.addEventListener("click", async () => {
      const id = b.dataset.up!;
      const statusControl = Array.from(document.querySelectorAll<HTMLSelectElement>("[data-st]")).find((item) => item.dataset.st === id);
      if (!statusControl) return;
      const v = statusControl.value;
      try { await updateDoc(doc(db, "orders", id), { status: v, updatedBy: S.user!.uid }); notify(b.dataset.cid!, `Your order #${id.slice(0, 6).toUpperCase()} is now: ${en(v)}`, `আপনার অর্ডার #${id.slice(0, 6).toUpperCase()} এখন: ${bn(v)}`, "order", id, v); toast(t("update")); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch { toast("error"); }
    }));
  } };
}
