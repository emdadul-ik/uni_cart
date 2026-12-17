import { addDoc, arrayUnion, collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { image } from "../../core/images";
import { S, hasRole } from "../../core/state";
import { $, banner, esc, reload, toast } from "../../core/ui";
import { addRole, bn, en, notify, notifyParcel } from "../../core/notify";
import { money } from "../unimart/unimart.page";

export const DELIVERY_STEPS = ["booked", "pickup_confirmed", "picked_up", "in_transit", "out_for_delivery", "delivered"];

const FEES: Record<string, number> = { small: 40, medium: 70, large: 120 };

type Place = { text: string; lat: number | null; lng: number | null };
export type Delivery = {
  id: string; trackingId: string; sender: { name: string; phone: string }; receiver: { name: string; phone: string };
  pickupLocation: Place; destination: Place; parcelDetails: { type: string; size: string; description: string; instructions: string };
  deliveryFee: number; customerId: string; deliveryPartnerId: string | null; status: string; statusHistory: { status: string; at: number }[];
};
declare const L: any;

let mapsLoading: Promise<void> | null = null;
function loadMaps(): Promise<void> {
  if ((window as any).L) return Promise.resolve();
  if (!mapsLoading) mapsLoading = new Promise((ok, no) => {
    if (!document.querySelector('link[data-leaflet="true"]')) {
      const css = document.createElement("link"); css.rel = "stylesheet";
      css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; css.dataset.leaflet = "true";
      document.head.appendChild(css);
    }
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; script.async = true;
    script.onload = () => ok(); script.onerror = () => no(new Error("map library failed"));
    document.head.appendChild(script);
  });
  return mapsLoading;
}

const UD: Record<string, [string, string]> = {
  tip_pk: ["Pickup", "পিকআপ"], tip_ds: ["Destination", "গন্তব্য"],
  route_fail: ["The route could not be drawn right now. You can still book with the locations you chose.", "এখন রুট আঁকা যায়নি। আপনার বাছা লোকেশন দিয়েই বুক করতে পারবেন।"],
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
    <div id="map" class="h-72 w-full rounded-xl bg-slate-100"></div><p id="mapnote" hidden class="mt-2 text-sm text-slate-500">${t("no_map")}</p><p id="routenote" hidden class="mt-2 text-sm text-slate-500">${dt("route_fail")}</p></div>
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
      const map = L.map("map").setView([23.8103, 90.4125], 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: "© OpenStreetMap contributors"
      }).addTo(map);
      let route: any = null;
      const drawRoute = async () => {
        if (!pos.pk || !pos.ds) return;
        try {
          const url = `https://router.project-osrm.org/route/v1/driving/${pos.pk.lng},${pos.pk.lat};${pos.ds.lng},${pos.ds.lat}?overview=full&geometries=geojson`;
          const response = await fetch(url);
          if (!response.ok) throw new Error("route unavailable");
          const data = await response.json();
          if (data.code !== "Ok" || !data.routes?.[0]) throw new Error("route unavailable");
          if (route) map.removeLayer(route);
          route = L.geoJSON(data.routes[0].geometry, { style: { color: "#7c3aed", weight: 5 } }).addTo(map);
          map.fitBounds(route.getBounds(), { padding: [24, 24] });
          $("#routenote").hidden = true;
        } catch { $("#routenote").hidden = false; }
      };
      map.on("click", (e: any) => {
        const p = { lat: e.latlng.lat, lng: e.latlng.lng }; pos[mode] = p;
        if (!marks[mode]) marks[mode] = L.marker([p.lat, p.lng]).addTo(map).bindTooltip(mode === "pk" ? "A · " + dt("tip_pk") : "B · " + dt("tip_ds"));
        else marks[mode].setLatLng([p.lat, p.lng]);
        if (pos.pk && pos.ds) void drawRoute();
      });
      setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => { $("#mapnote").hidden = false; });

    $<HTMLFormElement>("#bk").addEventListener("submit", async (e) => {
      e.preventDefault(); const v = (id: string) => $<HTMLInputElement>("#" + id).value.trim(), size = $<HTMLSelectElement>("#sz").value;
      const trackingId = "UC-" + Math.random().toString(36).slice(2, 10).toUpperCase();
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
  const my = docsOf(mine).sort((a, b) => (b.statusHistory[0]?.at || 0) - (a.statusHistory[0]?.at || 0));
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

    const push = async (id: string, status: string, cid: string, extra: object = {}) => {
      try { await updateDoc(doc(db, "deliveries", id), { status, statusHistory: arrayUnion({ status, at: Date.now() }), ...extra }); notifyParcel(cid, status); reload(); } catch { toast("error"); }
    };
    $<HTMLFormElement>("#tr").addEventListener("submit", (e) => { e.preventDefault(); trackId = $<HTMLInputElement>("#tid").value.trim(); reload(); });
    document.querySelectorAll<HTMLElement>("[data-cancel]").forEach((b) => b.addEventListener("click", () => push(b.dataset.cancel!, "cancelled", b.dataset.cid!)));
    document.querySelectorAll<HTMLElement>("[data-acc]").forEach((b) => b.addEventListener("click", () => push(b.dataset.acc!, "pickup_confirmed", b.dataset.cid!, { deliveryPartnerId: uid })));
    document.querySelectorAll<HTMLElement>("[data-nx]").forEach((b) => b.addEventListener("click", () => push(b.dataset.nx!, DELIVERY_STEPS[Math.min(DELIVERY_STEPS.indexOf(b.dataset.cur!) + 1, 5)], b.dataset.cid!)));
    $("#bp")?.addEventListener("click", () => addRole("delivery_partner"));
  } };
}
