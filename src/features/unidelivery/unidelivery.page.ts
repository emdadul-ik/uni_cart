import { addDoc, arrayUnion, collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, t } from "../../core/i18n";
import { image } from "../../core/images";
import { S, hasRole } from "../../core/state";
import { $, banner, esc, reload, toast } from "../../core/ui";
import { addRole, notifyParcel } from "../../core/notify";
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
const tx = (en: string, bn: string) => (getLang() === "en" ? en : bn);

const ic = (d: string, c = "h-5 w-5") => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const BOXP = `<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>`;
const I = {
  bolt: ic(`<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>`, "h-6 w-6"),
  pin: ic(`<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>`, "h-6 w-6"),
  shield: ic(`<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>`, "h-6 w-6"),
  boxS: ic(BOXP, "h-6 w-6"), boxM: ic(BOXP, "h-7 w-7"), boxL: ic(BOXP, "h-8 w-8"),
  search: ic(`<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>`),
  check: ic(`<path d="M20 6 9 17l-5-5"/>`, "h-3.5 w-3.5"),
  truck: ic(`<path d="M2 6h11v10H2zM13 10h4l3 3v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>`, "h-10 w-10"),
  spark: ic(`<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>`, "h-4 w-4"),
};

function deliveryHero() {
  const pic = image("delivery-hero");
  const art = pic ? `<img src="${pic}" alt="UniDelivery" class="w-full rounded-3xl shadow-2xl ring-1 ring-white/20">`
    : `<svg viewBox="0 0 400 260" role="img" aria-label="Parcel route from pickup A to destination B" class="w-full rounded-3xl bg-white/10 ring-1 ring-white/20 backdrop-blur">
        <path d="M60 200 C 130 60, 260 240, 340 70" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="3 12" stroke-linecap="round"/>
        <circle cx="60" cy="200" r="16" fill="#fff"/><text x="60" y="206" text-anchor="middle" font-size="16" font-weight="700" fill="#5B21B6">A</text>
        <circle cx="340" cy="70" r="16" fill="#FB923C"/><text x="340" y="76" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">B</text>
        <g transform="translate(168 108)"><rect width="64" height="52" rx="6" fill="#fff"/><path d="M0 18h64M32 0v18" stroke="#5B21B6" stroke-width="4"/></g></svg>`;
  const feat = (icon: string, tone: string, k: string) => `<div class="card card-hover flex items-start gap-4"><span class="grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${tone}">${icon}</span><div><b>${dt(k)}</b><p class="mt-0.5 text-sm text-slate-500">${dt(k + "d")}</p></div></div>`;
  return `<section class="relative overflow-hidden bg-gradient-to-br from-violet-950 via-violet-800 to-purple-700 text-white">
    <div class="dots pointer-events-none absolute inset-0 opacity-40"></div><div class="pointer-events-none absolute -left-20 top-10 h-64 w-64 rounded-full bg-orange-400/20 blur-3xl"></div><div class="pointer-events-none absolute -right-20 bottom-0 h-64 w-64 rounded-full bg-fuchsia-400/20 blur-3xl"></div>
    <div class="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-2 md:py-20"><div>
      <span class="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider ring-1 ring-white/20"><span class="text-orange-300">${I.spark}</span>${dt("eyebrow")}</span>
      <h1 class="mt-4 text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">${dt("h1")}</h1>
      <p class="mt-4 text-xl font-semibold">${dt("sub")}</p><p class="mt-3 max-w-xl text-violet-100">${dt("p")}</p>
      <div class="mt-7 flex flex-wrap gap-3"><button id="go-send" class="btn btn-lg bg-orange-400 text-slate-950 shadow-lg hover:bg-orange-300">${dt("cta1")} →</button><a href="#/deliveries" class="btn btn-lg border border-white/50 text-white hover:bg-white/10">${dt("cta2")}</a></div></div>
      <div>${art}</div></div></section>
    <section class="mx-auto max-w-6xl px-4 pt-8"><div class="grid gap-4 md:grid-cols-3">${feat(I.bolt, "bg-amber-500/15 text-amber-600", "f1")}${feat(I.pin, "bg-violet-500/15 text-violet-600", "f2")}${feat(I.shield, "bg-deliver/15 text-deliver", "f3")}</div><p class="mt-6 text-center text-sm text-slate-500">${dt("tag")}</p></section>`;
}

/* ---------- পার্সেল বুকিং ---------- */
export function unideliveryPage() {
  const sizeIcon: Record<string, string> = { small: I.boxS, medium: I.boxM, large: I.boxL };
  const fee = (s: string) => {
    const body = `<span class="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-violet-500/15 text-violet-600">${sizeIcon[s]}</span><span><b class="block">${t("sz_" + s)}</b><span class="text-2xl font-extrabold">${money(FEES[s])}</span></span>`;
    return S.user
      ? `<button type="button" data-size="${s}" aria-pressed="${s === "small"}" class="card card-hover flex items-center gap-3 text-left aria-pressed:border-violet-500 aria-pressed:bg-violet-500/10 aria-pressed:ring-2 aria-pressed:ring-violet-500/30">${body}</button>`
      : `<div class="card flex items-center gap-3">${body}</div>`;
  };
  const inp = (id: string, label: string, v = "", type = "text") => `<label class="grid gap-1 text-sm font-semibold">${label}<input id="${id}" type="${type}" class="input" required value="${esc(v)}" maxlength="80"></label>`;
  const sel = (id: string, label: string, opts: string[], pre: string) => `<label class="grid gap-1 text-sm font-semibold">${label}<select id="${id}" class="input">${opts.map((o) => `<option value="${o}">${t(pre + o)}</option>`).join("")}</select></label>`;
  const sh = (n: number, title: string) => `<div class="flex items-center gap-2.5"><span class="grid h-7 w-7 place-items-center rounded-full bg-violet-600 text-sm font-bold text-white">${n}</span><h3 class="font-bold">${title}</h3></div>`;
  const tog = "btn btn-ghost btn-sm aria-pressed:border-violet-600 aria-pressed:bg-violet-600 aria-pressed:text-white";
  const form = S.user ? `<form id="bk" class="card grid gap-6 p-5 sm:p-7"><h2 class="text-xl font-extrabold">${t("book_delivery")}</h2>
    <div class="grid gap-3">${sh(1, tx("Sender & receiver", "প্রেরক ও প্রাপক"))}<div class="grid gap-3 sm:grid-cols-2">${inp("sn", t("sender"), S.profile?.fullName)}${inp("sp", t("sender_ph"), S.profile?.phone, "tel")}${inp("rn", t("receiver"))}${inp("rp", t("receiver_ph"), "", "tel")}</div></div>
    <div class="grid gap-3">${sh(2, tx("Pickup & destination", "পিকআপ ও গন্তব্য"))}<div class="grid gap-3 sm:grid-cols-2">${inp("pk", t("pickup"))}${inp("dt", t("dest"))}</div>
      <div><p class="mb-2 text-sm text-slate-600">${t("map_hint")}</p><div class="mb-2 flex gap-2"><button type="button" id="m-pk" class="${tog}" aria-pressed="true">A · ${t("set_pickup")}</button><button type="button" id="m-ds" class="${tog}" aria-pressed="false">B · ${t("set_dest")}</button></div>
      <div id="map" class="z-0 h-72 w-full overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-line"></div><p id="mapnote" hidden class="mt-2 text-sm text-slate-500">${t("no_map")}</p><p id="routenote" hidden class="mt-2 text-sm text-slate-500">${dt("route_fail")}</p></div></div>
    <div class="grid gap-3">${sh(3, tx("Parcel details", "পার্সেলের তথ্য"))}<div class="grid gap-3 sm:grid-cols-2">${sel("ty", t("parcel_type"), ["documents", "food", "package", "other"], "pt_")}${sel("sz", t("size"), ["small", "medium", "large"], "sz_")}</div>
      <label class="grid gap-1 text-sm font-semibold">${t("desc")}<input id="ds" class="input" maxlength="120"></label>
      <label class="grid gap-1 text-sm font-semibold">${t("instructions")}<input id="ins" class="input" maxlength="160"></label></div>
    <div class="flex items-center justify-between rounded-2xl bg-violet-500/10 px-4 py-3"><span class="font-semibold">${t("est_fee")}</span><span id="fee" class="text-2xl font-extrabold text-violet-600">${money(FEES.small)}</span></div>
    <p id="msg" role="alert" class="text-sm text-red-600"></p><button id="bkb" class="btn btn-lg w-full bg-violet-700 text-white shadow-sm hover:bg-violet-800">${t("book")}</button></form>`
    : `<div class="card text-center"><span class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-violet-500/15 text-violet-600">${I.boxM}</span><p class="mt-4 font-semibold">${t("login_first")}</p><a class="btn btn-lg mt-4 w-full bg-violet-700 text-white hover:bg-violet-800" href="#/login">${t("login")}</a></div>`;
  return { html: `${deliveryHero()}<section class="mx-auto max-w-3xl px-4 py-8"><div class="mb-6 grid gap-3 sm:grid-cols-3">${["small", "medium", "large"].map(fee).join("")}</div>${form}</section>`,
  bind() {

    $("#go-send")?.addEventListener("click", () => { if (S.user) $("#bk").scrollIntoView({ behavior: "smooth", block: "start" }); else location.hash = "#/login"; });
    if (!S.user) return;

    const syncSize = () => {
      const v = $<HTMLSelectElement>("#sz").value; $("#fee").textContent = money(FEES[v]);
      document.querySelectorAll<HTMLElement>("[data-size]").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.size === v)));
    };
    $("#sz").addEventListener("change", syncSize);
    document.querySelectorAll<HTMLElement>("[data-size]").forEach((c) => c.addEventListener("click", () => { $<HTMLSelectElement>("#sz").value = c.dataset.size!; syncSize(); }));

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
      const btn = $<HTMLButtonElement>("#bkb"); btn.disabled = true;
      try {
        await addDoc(collection(db, "deliveries"), {
          trackingId, sender: { name: v("sn"), phone: v("sp") }, receiver: { name: v("rn"), phone: v("rp") },
          pickupLocation: { text: v("pk"), lat: pos.pk?.lat ?? null, lng: pos.pk?.lng ?? null }, destination: { text: v("dt"), lat: pos.ds?.lat ?? null, lng: pos.ds?.lng ?? null },
          parcelDetails: { type: $<HTMLSelectElement>("#ty").value, size, description: v("ds"), instructions: v("ins") }, deliveryFee: FEES[size],
          customerId: S.user!.uid, deliveryPartnerId: null, status: "booked", statusHistory: [{ status: "booked", at: Date.now() }], createdAt: serverTimestamp(),
        });
        toast(`${t("booked_ok")} ${trackingId}`); location.hash = "#/deliveries";
      } catch (er) { $("#msg").textContent = (er as { code?: string }).code || "error"; btn.disabled = false; }
    });
  } };
}

/* ---------- আমার ডেলিভারি / ট্র্যাকিং ---------- */
const docsOf = (s: { docs: { id: string; data: () => unknown }[] } | null) => (s ? s.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as Delivery) : []);
const DT: Record<string, string> = { booked: "badge-blue", pickup_confirmed: "badge-violet", picked_up: "badge-amber", in_transit: "badge-amber", out_for_delivery: "badge-amber", delivered: "badge-green", cancelled: "badge-red" };
const stamp = (at?: number) => (at ? new Date(at).toLocaleString(getLang() === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

const timeline = (d: Delivery) => {
  if (d.status === "cancelled") return `<div class="mt-4 rounded-xl bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-600">${t("ds_cancelled")}</div>`;
  const cur = DELIVERY_STEPS.indexOf(d.status), n = DELIVERY_STEPS.length;
  return `<ol class="mt-4" aria-label="${tx("Delivery progress", "ডেলিভারির অগ্রগতি")}">${DELIVERY_STEPS.map((s, i) => {
    const on = i <= cur, at = d.statusHistory?.find((h) => h.status === s)?.at;
    return `<li class="relative flex gap-3 ${i < n - 1 ? "pb-4" : ""}">${i < n - 1 ? `<span class="absolute bottom-0 left-[11px] top-6 w-0.5 ${i < cur ? "bg-violet-500" : "bg-slate-200"}"></span>` : ""}
      <span class="relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full ${on ? "bg-violet-600 text-white" : "bg-slate-200 text-slate-400"}">${on ? I.check : ""}</span>
      <div class="-mt-0.5 min-w-0"><div class="text-sm ${i === cur ? "font-bold text-ink" : on ? "font-medium" : "text-slate-400"}">${t("ds_" + s)}</div>${at ? `<div class="text-xs text-slate-500">${stamp(at)}</div>` : ""}</div></li>`;
  }).join("")}</ol>`;
};
let trackId = "";
const pt = (c: string, l: string, text: string) => `<div class="flex items-start gap-2.5"><span class="grid h-5 w-5 shrink-0 place-items-center rounded-full ${c} text-[10px] font-bold text-white">${l}</span><span class="min-w-0 break-words">${text}</span></div>`;
const dcard = (d: Delivery, actions = "") => `<article class="card"><div class="flex flex-wrap items-center justify-between gap-2"><b class="font-mono tracking-wide">${esc(d.trackingId)}</b><span class="badge ${DT[d.status] || ""}">${t("ds_" + d.status)}</span></div>
  <div class="mt-4 grid gap-2 text-sm">${pt("bg-violet-600", "A", esc(d.pickupLocation.text))}${pt("bg-orange-400", "B", esc(d.destination.text))}</div>
  <div class="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3"><span class="min-w-0 text-sm text-slate-500">${esc(d.receiver.name)} · ${esc(d.receiver.phone)}</span><b class="text-lg">${money(d.deliveryFee)}</b></div>
  ${timeline(d)}${actions ? `<div class="mt-4 flex flex-wrap gap-2">${actions}</div>` : ""}</article>`;

export async function deliveriesPage() {
  const uid = S.user!.uid, partner = hasRole("delivery_partner");
  const get = (...c: ReturnType<typeof where>[]) => getDocs(query(collection(db, "deliveries"), ...c)).catch(() => null);
  const [mine, avail, assigned] = await Promise.all([get(where("customerId", "==", uid)), partner ? get(where("status", "==", "booked"), where("deliveryPartnerId", "==", null)) : null, partner ? get(where("deliveryPartnerId", "==", uid)) : null]);
  const my = docsOf(mine).sort((a, b) => (b.statusHistory[0]?.at || 0) - (a.statusHistory[0]?.at || 0));
  const found = trackId ? my.find((d) => d.trackingId.toUpperCase() === trackId.toUpperCase()) : null;
  const sec = (title: string, items: string[]) => `<div class="mt-10"><h2 class="flex items-center gap-2 text-xl font-extrabold">${title}<span class="badge">${items.length}</span></h2><div class="mt-4 grid items-start gap-4 md:grid-cols-2">${items.join("") || `<div class="col-span-full rounded-2xl border border-dashed border-line bg-surface px-6 py-10 text-center"><span class="mx-auto grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-slate-300">${I.truck}</span><p class="mt-3 text-slate-500">${t("no_deliveries")}</p></div>`}</div></div>`;
  const vb = "btn btn-sm bg-violet-700 text-white hover:bg-violet-800";
  const cancelBtn = (d: Delivery) => d.status === "booked" ? `<button class="btn btn-ghost btn-sm" data-cancel="${d.id}" data-cid="${d.customerId}">${t("cancel_booking")}</button>` : "";
  const nextBtn = (d: Delivery) => d.status !== "delivered" && d.status !== "cancelled" ? `<button class="${vb}" data-nx="${d.id}" data-cid="${d.customerId}" data-cur="${d.status}">${t("next_step")} → ${t("ds_" + DELIVERY_STEPS[Math.min(DELIVERY_STEPS.indexOf(d.status) + 1, 5)])}</button>` : "";
  return { html: `${banner("UniDelivery", t("ud_sub"), "bg-violet-800")}<section class="mx-auto max-w-5xl px-4 py-8">
    <form id="tr" class="flex gap-2"><div class="relative flex-1"><span class="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-slate-400">${I.search}</span><input id="tid" class="input pl-11" placeholder="${t("track_id")} (UC-XXXXXXXX)" aria-label="${t("track_id")}" value="${esc(trackId)}"></div><button class="btn bg-violet-700 text-white hover:bg-violet-800">${t("track")}</button></form>
    ${trackId ? `<div class="mt-4 max-w-xl">${found ? dcard(found) : `<p class="rounded-2xl border border-dashed border-line bg-surface px-6 py-8 text-center text-slate-500">${t("not_found")}</p>`}</div>` : ""}
    ${sec(t("my_deliveries"), my.map((d) => dcard(d, cancelBtn(d))))}
    ${partner ? sec(t("avail_req"), docsOf(avail).map((d) => dcard(d, `<button class="${vb}" data-acc="${d.id}" data-cid="${d.customerId}">${t("accept")}</button>`))) + sec(t("assigned_me"), docsOf(assigned).map((d) => dcard(d, nextBtn(d))))
      : `<div class="card mt-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div class="flex items-center gap-3"><span class="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violet-500/15 text-violet-600">${I.boxM}</span><p class="font-semibold">${tx("Want to deliver parcels for others on campus?", "ক্যাম্পাসে অন্যদের পার্সেল পৌঁছে দিতে চান?")}</p></div><button id="bp" class="btn bg-violet-700 text-white hover:bg-violet-800">${t("become_partner")}</button></div>`}</section>`,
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
