import { addDoc, arrayUnion, collection, doc, getDocs, query, runTransaction, serverTimestamp, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { image } from "../../core/images";
import { S, hasRole } from "../../core/state";
import { $, banner, esc, reload, toast } from "../../core/ui";
import { addRole, bn, en, notify } from "../../core/notify";
import { money } from "../unimart/unimart.page";

export const DELIVERY_STEPS = ["booked", "pickup_confirmed", "picked_up", "in_transit", "out_for_delivery", "delivered"];

const FEES: Record<string, number> = { small: 40, medium: 70, large: 120 };

type Place = { text: string; lat: number | null; lng: number | null };
export type Delivery = {
  id: string; trackingId: string; sender: { name: string; phone: string }; receiver: { name: string; phone: string };
  pickupLocation: Place; destination: Place; parcelDetails: { type: string; size: string; description: string; instructions: string };
  deliveryFee: number; customerId: string; deliveryPartnerId: string | null; status: string; statusHistory: { status: string; at: number }[];
};
declare const google: any;

let mapsLoading: Promise<void> | null = null;
function loadMaps(): Promise<void> {
  const key = import.meta.env.VITE_GMAPS_KEY;
  if (!key) return Promise.reject(new Error("no key"));
  if (!mapsLoading) {
    const pending = new Promise<void>((ok, no) => {
      const s = document.createElement("script"); s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async`; s.async = true;
      s.onload = () => ok(); s.onerror = () => { s.remove(); no(new Error("maps")); }; document.head.appendChild(s);
    });
    mapsLoading = pending.catch((error) => { mapsLoading = null; throw error; });
  }
  return mapsLoading;
}

const UD: Record<string, [string, string]> = {
  eyebrow: ["Fast & Reliable", "দ্রুত ও নির্ভরযোগ্য"], h1: ["Your Parcel, Our Priority!", "আপনার পার্সেল, আমাদের অগ্রাধিকার!"],
  sub: ["Fast Delivery. Easy Tracking. Complete Peace of Mind.", "দ্রুত ডেলিভারি। সহজ ট্র্যাকিং। সম্পূর্ণ নিশ্চিন্ততা।"],
  p: ["Send parcels effortlessly and stay updated every step of the way. UniDelivery makes sending and receiving packages simple, safe, and reliable.", "সহজে পার্সেল পাঠান এবং প্রতিটি ধাপে আপডেট জানুন। ইউনিডেলিভারি পার্সেল পাঠানো ও গ্রহণ সহজ, নিরাপদ ও নির্ভরযোগ্য করে।"],
  cta1: ["Send a Parcel", "পার্সেল পাঠান"], cta2: ["Track Your Parcel", "আপনার পার্সেল ট্র্যাক করুন"],
  f1: ["Fast Delivery", "দ্রুত ডেলিভারি"], f1d: ["Quick and timely delivery", "দ্রুত ও সময়মতো ডেলিভারি"],
  f2: ["Easy Tracking", "সহজ ট্র্যাকিং"], f2d: ["Track every delivery", "প্রতিটি ডেলিভারি ট্র্যাক করুন"],
  f3: ["Reliable Service", "নির্ভরযোগ্য সেবা"], f3d: ["Careful parcel handling", "যত্নের সঙ্গে পার্সেল সামলানো"],
  tag: ["Powered by UniMart – Making Everyday Delivery Easier.", "ইউনিমার্ট-এর পক্ষ থেকে – প্রতিদিনের ডেলিভারি আরও সহজ।"],
};
const dt = (k: string) => UD[k][getLang() === "en" ? 0 : 1];

function deliveryHero() {
  const pic = image("delivery-hero");
  const art = pic ? `<img src="${pic}" alt="UniDelivery" class="w-full rounded-2xl shadow-lg">`
    : `<svg viewBox="0 0 400 260" role="img" aria-label="Parcel route from pickup A to destination B" class="w-full rounded-2xl bg-white/10">
        <path d="M60 200 C 130 60, 260 240, 340 70" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="3 12" stroke-linecap="round"/>
        <circle cx="60" cy="200" r="16" fill="#fff"/><text x="60" y="206" text-anchor="middle" font-size="16" font-weight="700" fill="#5B21B6">A</text>
        <circle cx="340" cy="70" r="16" fill="#FB923C"/><text x="340" y="76" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">B</text>
        <g transform="translate(168 108)"><rect width="64" height="52" rx="6" fill="#fff"/><path d="M0 18h64M32 0v18" stroke="#5B21B6" stroke-width="4"/></g></svg>`;
  const feat = (icon: string, k: string) => `<div class="card flex items-start gap-3"><span class="text-2xl" aria-hidden="true">${icon}</span><div><b>${dt(k)}</b><p class="text-sm text-slate-500">${dt(k + "d")}</p></div></div>`;
  return `<section class="bg-violet-800 text-white"><div class="mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 md:grid-cols-2"><div>
    <p class="text-sm font-semibold uppercase tracking-wide text-violet-100">${dt("eyebrow")}</p><h1 class="mt-2 text-4xl font-extrabold leading-tight md:text-5xl">${dt("h1")}</h1>
    <p class="mt-3 text-xl font-semibold">${dt("sub")}</p><p class="mt-3 max-w-xl text-violet-100">${dt("p")}</p>
    <div class="mt-6 flex flex-wrap gap-3"><button id="go-send" class="btn bg-orange-400 text-slate-900 hover:bg-orange-300">${dt("cta1")} →</button><a href="#/deliveries" class="btn border border-white/60 text-white hover:bg-white/10">${dt("cta2")}</a></div></div>
    <div>${art}</div></div></section>
    <section class="mx-auto max-w-6xl px-4 pt-8"><div class="grid gap-4 md:grid-cols-3">${feat("⚡", "f1")}${feat("📍", "f2")}${feat("🛡️", "f3")}</div><p class="mt-6 text-center text-sm text-slate-500">${dt("tag")}</p></section>`;
}

export function unideliveryPage() {
  const fee = (s: string) => `<div class="card"><b>${t("sz_" + s)}</b><div class="text-2xl font-extrabold">${money(FEES[s])}</div></div>`;
  const inp = (id: string, label: string, v = "", type = "text") => `<label class="grid gap-1 text-sm font-medium">${label}<input id="${id}" type="${type}" class="input" required value="${esc(v)}" maxlength="80"></label>`;
  const sel = (id: string, label: string, opts: string[], pre: string) => `<label class="grid gap-1 text-sm font-medium">${label}<select id="${id}" class="input">${opts.map((o) => `<option value="${o}">${t(pre + o)}</option>`).join("")}</select></label>`;
  const form = S.user ? `<form id="bk" class="card grid gap-3"><h2 class="text-lg font-bold">${t("book_delivery")}</h2>
    <div class="grid gap-3 sm:grid-cols-2">${inp("sn", t("sender"), S.profile?.fullName)}${inp("sp", t("sender_ph"), S.profile?.phone, "tel")}${inp("rn", t("receiver"))}${inp("rp", t("receiver_ph"), "", "tel")}${inp("pk", t("pickup"))}${inp("dt", t("dest"))}
    ${sel("ty", t("parcel_type"), ["documents", "food", "package", "other"], "pt_")}${sel("sz", t("size"), ["small", "medium", "large"], "sz_")}</div>
    <label class="grid gap-1 text-sm font-medium">${t("desc")}<input id="ds" class="input" maxlength="120"></label>
    <label class="grid gap-1 text-sm font-medium">${t("instructions")}<input id="ins" class="input" maxlength="160"></label>
    <div><p class="mb-2 text-sm text-slate-600">${t("map_hint")}</p><div class="mb-2 flex gap-2"><button type="button" id="m-pk" class="btn btn-ghost !py-1.5 text-sm" aria-pressed="true">A · ${t("set_pickup")}</button><button type="button" id="m-ds" class="btn btn-ghost !py-1.5 text-sm" aria-pressed="false">B · ${t("set_dest")}</button></div>
    <div id="map" class="h-72 w-full rounded-xl bg-slate-100"></div><p id="mapnote" hidden class="mt-2 text-sm text-slate-500">${t("no_map")}</p></div>
    <div class="flex items-center justify-between text-lg font-bold"><span>${t("est_fee")}</span><span id="fee">${money(FEES.small)}</span></div>
    <p id="msg" role="alert" class="text-sm text-red-600"></p><button class="btn btn-primary bg-violet-700 hover:bg-violet-800">${t("book")}</button></form>`
    : `<div class="card"><p>${t("login_first")}</p><a class="btn btn-primary mt-3" href="#/login">${t("login")}</a></div>`;
  return { html: `${deliveryHero()}<section class="mx-auto max-w-3xl px-4 py-8"><div class="mb-6 grid gap-3 sm:grid-cols-3">${["small", "medium", "large"].map(fee).join("")}</div>${form}</section>`,
  bind() {

    $("#go-send")?.addEventListener("click", () => { if (S.user) $("#bk").scrollIntoView({ behavior: "smooth", block: "start" }); else location.hash = "#/login"; });
    if (!S.user) return;

    $<HTMLSelectElement>("#sz").addEventListener("change", () => { $("#fee").textContent = money(FEES[$<HTMLSelectElement>("#sz").value]); });

    let mode: "pk" | "ds" = "pk"; const pos: Record<string, { lat: number; lng: number } | null> = { pk: null, ds: null }; const marks: Record<string, any> = {};
    const setMode = (m: "pk" | "ds") => { mode = m; $("#m-pk").setAttribute("aria-pressed", String(m === "pk")); $("#m-ds").setAttribute("aria-pressed", String(m === "ds")); };
    $("#m-pk").addEventListener("click", () => setMode("pk")); $("#m-ds").addEventListener("click", () => setMode("ds"));
    loadMaps().then(() => {
      const map = new google.maps.Map($("#map"), { center: { lat: 23.8103, lng: 90.4125 }, zoom: 13, mapTypeControl: false });
      const dir = new google.maps.DirectionsService(), draw = new google.maps.DirectionsRenderer({ map, suppressMarkers: true });
      map.addListener("click", (e: any) => {
        const p = { lat: e.latLng.lat(), lng: e.latLng.lng() }; pos[mode] = p;
        if (!marks[mode]) marks[mode] = new google.maps.Marker({ map, label: mode === "pk" ? "A" : "B" });
        marks[mode].setPosition(p);
        if (pos.pk && pos.ds) dir.route({ origin: pos.pk, destination: pos.ds, travelMode: "DRIVING" }, (r: any, st: string) => { if (st === "OK") draw.setDirections(r); });
      });
    }).catch(() => { $("#mapnote").hidden = false; });

    $<HTMLFormElement>("#bk").addEventListener("submit", async (e) => {
      e.preventDefault(); const v = (id: string) => $<HTMLInputElement>("#" + id).value.trim(), size = $<HTMLSelectElement>("#sz").value;
      const trackingId = "UC-" + Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => n.toString(16).padStart(2, "0")).join("").toUpperCase();
      try {
        await addDoc(collection(db, "deliveries"), {
          trackingId, sender: { name: v("sn"), phone: v("sp") }, receiver: { name: v("rn"), phone: v("rp") },
          pickupLocation: { text: v("pk"), lat: pos.pk?.lat ?? null, lng: pos.pk?.lng ?? null }, destination: { text: v("dt"), lat: pos.ds?.lat ?? null, lng: pos.ds?.lng ?? null },
          parcelDetails: { type: $<HTMLSelectElement>("#ty").value, size, description: v("ds"), instructions: v("ins") }, deliveryFee: FEES[size],
          customerId: S.user!.uid, deliveryPartnerId: null, status: "booked", statusHistory: [{ status: "booked", at: Date.now() }], createdAt: serverTimestamp(),
        });
        toast(`${t("booked_ok")} ${trackingId}`); location.hash = "#/deliveries";
      } catch (er) { $("#msg").textContent = (er as { code?: string }).code || "error"; }
    });
  } };
}

const docsOf = (s: { docs: { id: string; data: () => unknown }[] } | null) => (s ? s.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as Delivery) : []);
const timeline = (d: Delivery) => d.status === "cancelled" ? `<span class="rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-700">${t("ds_cancelled")}</span>`
  : `<ol class="mt-3 grid gap-1 text-sm">${DELIVERY_STEPS.map((s, i) => { const on = i <= DELIVERY_STEPS.indexOf(d.status); return `<li class="flex items-center gap-2 ${on ? "font-semibold text-violet-700" : "text-slate-400"}"><span aria-hidden="true">${on ? "✓" : "○"}</span>${t("ds_" + s)}</li>`; }).join("")}</ol>`;
let trackId = "";
const dcard = (d: Delivery, actions = "") => `<div class="card"><div class="flex flex-wrap items-center justify-between gap-2"><b>${esc(d.trackingId)}</b><span class="font-bold">${money(d.deliveryFee)}</span></div>
  <p class="mt-1 text-sm text-slate-600">${esc(d.pickupLocation.text)} → ${esc(d.destination.text)}</p><p class="text-sm text-slate-500">${esc(d.receiver.name)} · ${esc(d.receiver.phone)}</p>${timeline(d)}<div class="mt-3 flex gap-2">${actions}</div></div>`;

export async function deliveriesPage() {
  const uid = S.user!.uid, partner = hasRole("delivery_partner");
  const get = (...c: ReturnType<typeof where>[]) => getDocs(query(collection(db, "deliveries"), ...c)).catch(() => null);
  const [mine, avail, assigned] = await Promise.all([get(where("customerId", "==", uid)), partner ? get(where("status", "==", "booked"), where("deliveryPartnerId", "==", null)) : null, partner ? get(where("deliveryPartnerId", "==", uid)) : null]);
  const my = docsOf(mine).sort((a, b) => (b.statusHistory.at(-1)?.at || 0) - (a.statusHistory.at(-1)?.at || 0));
  const found = trackId ? my.find((d) => d.trackingId.toUpperCase() === trackId.toUpperCase()) : null;
  const sec = (title: string, body: string) => `<h2 class="mt-8 text-xl font-bold">${title}</h2><div class="mt-3 grid gap-3 md:grid-cols-2">${body || `<p class="text-slate-500">${t("no_deliveries")}</p>`}</div>`;
  const cancelBtn = (d: Delivery) => d.status === "booked" ? `<button class="btn btn-ghost !py-1.5 text-sm" data-cancel="${d.id}" data-cid="${d.customerId}">${t("cancel_booking")}</button>` : "";
  const nextBtn = (d: Delivery) => d.status !== "delivered" && d.status !== "cancelled" ? `<button class="btn btn-primary !py-1.5 text-sm" data-nx="${d.id}" data-cid="${d.customerId}" data-cur="${d.status}">${t("next_step")}</button>` : "";
  return { html: `${banner("UniDelivery", t("ud_sub"), "bg-violet-800")}<section class="mx-auto max-w-5xl px-4 py-8">
    <form id="tr" class="flex gap-2"><input id="tid" class="input" placeholder="${t("track_id")} (UC-XXXXXXXX)" aria-label="${t("track_id")}" value="${esc(trackId)}"><button class="btn btn-primary bg-violet-700 hover:bg-violet-800">${t("track")}</button></form>
    ${trackId ? `<div class="mt-4">${found ? dcard(found) : `<p class="text-slate-500">${t("not_found")}</p>`}</div>` : ""}
    ${sec(t("my_deliveries"), my.map((d) => dcard(d, cancelBtn(d))).join(""))}
    ${partner ? sec(t("avail_req"), docsOf(avail).map((d) => dcard(d, `<button class="btn btn-primary !py-1.5 text-sm" data-acc="${d.id}" data-cid="${d.customerId}">${t("accept")}</button>`)).join("")) + sec(t("assigned_me"), docsOf(assigned).map((d) => dcard(d, nextBtn(d))).join(""))
      : `<div class="card mt-8"><button id="bp" class="btn btn-primary">${t("become_partner")}</button></div>`}</section>`,
  bind() {

    const transition = async (id: string, action: "cancel" | "accept" | "advance", expectedStatus?: string) => {
      if (!S.user) { toast(t("login_first")); return; }
      try {
        const result = await runTransaction(db, async (tx) => {
          const ref = doc(db, "deliveries", id);
          const snap = await tx.get(ref);
          if (!snap.exists()) throw new Error("delivery-not-found");
          const current = snap.data() as Delivery;
          let status: string;
          const extra: Record<string, unknown> = {};

          if (action === "cancel") {
            if (current.customerId !== uid || current.status !== "booked") throw new Error("cancel-not-allowed");
            status = "cancelled";
          } else {
            if (!partner) throw new Error("partner-role-required");
            if (action === "accept") {
              if (current.status !== "booked" || current.deliveryPartnerId) throw new Error("already-assigned");
              status = "pickup_confirmed";
              extra.deliveryPartnerId = uid;
            } else {
              if (current.deliveryPartnerId !== uid || current.status !== expectedStatus) throw new Error("delivery-state-changed");
              const index = DELIVERY_STEPS.indexOf(current.status);
              if (index < 1 || index >= DELIVERY_STEPS.length - 1) throw new Error("invalid-delivery-state");
              status = DELIVERY_STEPS[index + 1];
            }
          }

          tx.update(ref, { status, statusHistory: arrayUnion({ status, at: Date.now() }), ...extra });
          return { customerId: current.customerId, status };
        });
        await notify(result.customerId, `Your parcel is now: ${en(result.status)}`, `আপনার পার্সেল এখন: ${bn(result.status)}`);
        reload();
      } catch (error) {
        const code = (error as { code?: string; message?: string }).code || (error as Error).message || "error";
        toast(code === "already-assigned" ? "This parcel has already been accepted." : code === "cancel-not-allowed" ? "This booking can no longer be cancelled." : code === "delivery-state-changed" ? "The delivery status changed. Please refresh and try again." : code === "partner-role-required" ? "Delivery partner access is required." : "Unable to update this delivery. Please try again.");
      }
    };
    $<HTMLFormElement>("#tr").addEventListener("submit", (e) => { e.preventDefault(); trackId = $<HTMLInputElement>("#tid").value.trim().toUpperCase(); reload(); });
    document.querySelectorAll<HTMLElement>("[data-cancel]").forEach((b) => b.addEventListener("click", () => void transition(b.dataset.cancel!, "cancel")));
    document.querySelectorAll<HTMLElement>("[data-acc]").forEach((b) => b.addEventListener("click", () => void transition(b.dataset.acc!, "accept")));
    document.querySelectorAll<HTMLElement>("[data-nx]").forEach((b) => b.addEventListener("click", () => void transition(b.dataset.nx!, "advance", b.dataset.cur!)));
    $("#bp")?.addEventListener("click", () => addRole("delivery_partner"));
  } };
}
