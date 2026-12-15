import { arrayUnion, collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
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
type DeliveryPrivate = {
  customerId: string;
  sender: { name: string; phone: string };
  receiver: { name: string; phone: string };
  pickupLocation: Place;
  destination: Place;
  parcelDetails: { type: string; size: string; description: string; instructions: string };
};
export type Delivery = {
  id: string; trackingId: string; customerId: string; deliveryPartnerId: string | null;
  status: string; statusHistory: { status: string; at: number }[];
  deliveryFee: number; parcelType: string; parcelSize: string;
  pickupApprox: string; destinationApprox: string; partnerVisible: boolean;
  // Optional fields support older records that predate deliveryPrivate separation.
  sender?: DeliveryPrivate["sender"];
  receiver?: DeliveryPrivate["receiver"];
  pickupLocation?: Place;
  destination?: Place;
  parcelDetails?: DeliveryPrivate["parcelDetails"];
};
declare const L: any;

let mapsLoading: Promise<void> | null = null;
function loadMaps(): Promise<void> {
  if (typeof L !== "undefined") return Promise.resolve();
  if (!mapsLoading) mapsLoading = new Promise((resolve, reject) => {
    if (!document.querySelector<HTMLLinkElement>('link[data-leaflet-css="true"]')) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      css.dataset.leafletCss = "true";
      document.head.appendChild(css);
    }
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;
    script.dataset.leafletJs = "true";
    script.onload = () => resolve();
    script.onerror = () => {
      mapsLoading = null;
      reject(new Error("leaflet_load_failed"));
    };
    document.head.appendChild(script);
  });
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
  approx_area: ["Approx. area", "আনুমানিক এলাকা"],
  details_after_accept: ["Exact location is shared after acceptance.", "গ্রহণ করার পর সঠিক ঠিকানা দেখানো হবে।"],
  contact_after_accept: ["Contact details are shared after acceptance.", "গ্রহণ করার পর যোগাযোগের তথ্য দেখানো হবে।"],
};
const dt = (k: string) => UD[k][getLang() === "en" ? 0 : 1];

function deliveryHero() {
  const pic = image("delivery-hero");
  const art = pic ? `<img src="${esc(pic)}" alt="UniDelivery" class="w-full rounded-2xl shadow-lg">`
    : `<svg viewBox="0 0 400 260" role="img" aria-label="Parcel route from pickup A to destination B" class="w-full rounded-2xl bg-white/10">
        <path d="M60 200 C 130 60, 260 240, 340 70" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="3 12" stroke-linecap="round"/>
        <circle cx="60" cy="200" r="16" fill="#fff"/><text x="60" y="206" text-anchor="middle" font-size="16" font-weight="700" fill="#5B21B6">A</text>
        <circle cx="340" cy="70" r="16" fill="#FB923C"/><text x="340" y="76" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">B</text>
        <g transform="translate(168 108)"><rect width="64" height="52" rx="6" fill="#fff"/><path d="M0 18h64M32 0v18" stroke="#5B21B6" stroke-width="4"/></g></svg>`;
  const feat = (icon: string, k: string) => `<div class="card flex items-start gap-3"><span class="text-2xl" aria-hidden="true">${icon}</span><div><b>${dt(k)}</b><p class="text-sm text-slate-500">${dt(k + "d")}</p></div></div>`;
  return `<section class="relative isolate overflow-hidden bg-gradient-to-br from-violet-950 via-violet-800 to-indigo-900 text-white">
    <div class="soft-grid absolute inset-0 -z-10 opacity-50"></div><div class="absolute -right-28 -top-32 -z-10 h-96 w-96 rounded-full bg-fuchsia-400/20 blur-3xl"></div>
    <div class="mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 sm:px-8 md:grid-cols-[1.05fr_.95fr] md:py-24">
      <div class="relative z-10"><span class="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold tracking-wide text-violet-100"><span class="h-2 w-2 rounded-full bg-emerald-400"></span>${dt("eyebrow")}</span>
        <h1 class="mt-6 max-w-2xl text-balance text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">${dt("h1")}</h1>
        <p class="mt-5 text-lg font-bold text-violet-100 sm:text-xl">${dt("sub")}</p><p class="mt-4 max-w-xl text-sm leading-7 text-violet-100/85 sm:text-base">${dt("p")}</p>
        <div class="mt-8 flex flex-wrap gap-3"><button id="go-send" class="btn bg-orange-400 text-slate-950 shadow-xl shadow-black/15 hover:-translate-y-0.5 hover:bg-orange-300">${dt("cta1")} <span>→</span></button><a href="#/deliveries" class="btn border border-white/25 bg-white/5 text-white hover:bg-white/10">${dt("cta2")}</a></div>
        <div class="mt-9 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/15 pt-5 text-xs font-semibold text-violet-100"><span>✓ Secure booking</span><span>✓ Live status updates</span><span>✓ Campus-friendly pricing</span></div>
      </div><div class="relative mx-auto w-full max-w-xl"><div class="rounded-[2rem] border border-white/15 bg-white/10 p-3 shadow-2xl shadow-black/25 backdrop-blur">${art}</div><div class="absolute -bottom-5 -left-4 hidden rounded-2xl border border-white/15 bg-violet-950/90 px-4 py-3 shadow-xl sm:block"><div class="text-[10px] font-bold uppercase tracking-widest text-violet-200">Powered by</div><div class="mt-1 text-sm font-extrabold">UniCart Campus Network</div></div></div>
    </div></section>
    <section class="mx-auto max-w-7xl px-5 pt-9 sm:px-8"><div class="grid gap-4 md:grid-cols-3">${feat("⚡", "f1")}${feat("📍", "f2")}${feat("🛡️", "f3")}</div><p class="mt-6 text-center text-xs font-medium text-slate-400">${dt("tag")}</p></section>`;
}

export function unideliveryPage() {
  const fee = (s: string) => `<div class="card card-interactive relative overflow-hidden !p-5"><div class="absolute right-0 top-0 h-20 w-20 rounded-bl-full bg-violet-50"></div><div class="relative"><span class="text-xs font-bold uppercase tracking-wider text-violet-600">Parcel size</span><b class="mt-2 block text-base text-slate-800">${t("sz_" + s)}</b><div class="mt-2 text-3xl font-extrabold tracking-tight text-slate-950">${money(FEES[s])}</div><p class="mt-1 text-xs text-slate-500">Estimated starting fee</p></div></div>`;
  const inp = (id: string, label: string, v = "", type = "text") => `<label class="grid gap-1 text-sm font-medium">${label}<input id="${id}" type="${type}" class="input" required value="${esc(v)}" maxlength="80"></label>`;
  const sel = (id: string, label: string, opts: string[], pre: string) => `<label class="grid gap-1 text-sm font-medium">${label}<select id="${id}" class="input">${opts.map((o) => `<option value="${o}">${t(pre + o)}</option>`).join("")}</select></label>`;
  const form = S.user ? `<form id="bk" class="card grid gap-5 border-slate-200/70 !p-5 shadow-[0_18px_55px_rgba(15,23,42,.07)] sm:!p-7"><div><span class="section-kicker">BOOK A DELIVERY</span><h2 class="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">${t("book_delivery")}</h2><p class="mt-1 text-sm text-slate-500">Enter parcel details and choose your pickup and destination.</p></div>
    <div class="grid gap-3 sm:grid-cols-2">${inp("sn", t("sender"), S.profile?.fullName)}${inp("sp", t("sender_ph"), S.profile?.phone, "tel")}${inp("rn", t("receiver"))}${inp("rp", t("receiver_ph"), "", "tel")}${inp("pk", t("pickup"))}${inp("dt", t("dest"))}
    ${sel("ty", t("parcel_type"), ["documents", "food", "package", "other"], "pt_")}${sel("sz", t("size"), ["small", "medium", "large"], "sz_")}</div>
    <label class="grid gap-1 text-sm font-medium">${t("desc")}<input id="ds" class="input" maxlength="120"></label>
    <label class="grid gap-1 text-sm font-medium">${t("instructions")}<input id="ins" class="input" maxlength="160"></label>
    <div><p class="mb-2 text-sm text-slate-600">${t("map_hint")}</p><div class="mb-2 flex gap-2"><button type="button" id="m-pk" class="btn btn-ghost !py-1.5 text-sm" aria-pressed="true">A · ${t("set_pickup")}</button><button type="button" id="m-ds" class="btn btn-ghost !py-1.5 text-sm" aria-pressed="false">B · ${t("set_dest")}</button></div>
    <div id="map" class="z-0 h-72 w-full overflow-hidden rounded-xl bg-slate-100 sm:h-80"></div><p id="mapstate" aria-live="polite" class="mt-2 text-xs text-slate-500">${getLang() === "bn" ? "ম্যাপে ক্লিক করে প্রথমে পিকআপ, পরে গন্তব্য নির্বাচন করুন।" : "Click the map to set pickup first, then choose the destination."}</p><p id="route-meta" hidden class="mt-2 rounded-lg bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800"></p><p id="mapnote" hidden class="mt-2 text-sm text-rose-600">${t("no_map")}</p></div>
    <div class="flex items-center justify-between text-lg font-bold"><span>${t("est_fee")}</span><span id="fee">${money(FEES.small)}</span></div>
    <p id="msg" role="alert" class="text-sm text-red-600"></p><button class="btn btn-primary bg-violet-700 hover:bg-violet-800">${t("book")}</button></form>`
    : `<div class="card"><p>${t("login_first")}</p><a class="btn btn-primary mt-3" href="#/login">${t("login")}</a></div>`;
  return { html: `${deliveryHero()}<section class="mx-auto max-w-5xl px-5 py-12 sm:px-8"><div class="mb-8"><span class="section-kicker">SIMPLE, TRANSPARENT PRICING</span><h2 class="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">Choose your parcel size</h2><p class="mt-2 text-sm text-slate-500">Clear estimated fees before you book. Final availability may depend on the delivery route.</p></div><div class="mb-8 grid gap-4 sm:grid-cols-3">${["small", "medium", "large"].map(fee).join("")}</div><div class="mx-auto max-w-4xl">${form}</div></section>`,
  bind() {

    $("#go-send")?.addEventListener("click", () => { if (S.user) $("#bk").scrollIntoView({ behavior: "smooth", block: "start" }); else location.hash = "#/login"; });
    if (!S.user) return;

    $<HTMLSelectElement>("#sz").addEventListener("change", () => { $("#fee").textContent = money(FEES[$<HTMLSelectElement>("#sz").value]); });

    let mode: "pk" | "ds" = "pk";
    const pos: Record<string, { lat: number; lng: number } | null> = { pk: null, ds: null };
    const marks: Record<string, any> = {};
    let map: any = null, routeLine: any = null, routeRequest = 0;
    const setMode = (next: "pk" | "ds") => {
      mode = next;
      $("#m-pk").setAttribute("aria-pressed", String(next === "pk"));
      $("#m-ds").setAttribute("aria-pressed", String(next === "ds"));
    };
    const updateMapState = () => {
      const pickup = pos.pk ? `${pos.pk.lat.toFixed(5)}, ${pos.pk.lng.toFixed(5)}` : "";
      const destination = pos.ds ? `${pos.ds.lat.toFixed(5)}, ${pos.ds.lng.toFixed(5)}` : "";
      const labels = [
        pickup ? `${getLang() === "bn" ? "পিকআপ" : "Pickup"}: ${pickup}` : "",
        destination ? `${getLang() === "bn" ? "গন্তব্য" : "Destination"}: ${destination}` : ""
      ].filter(Boolean);
      $("#mapstate").textContent = labels.length ? labels.join("  •  ") : (getLang() === "bn" ? "ম্যাপে ক্লিক করে প্রথমে পিকআপ, পরে গন্তব্য নির্বাচন করুন।" : "Click the map to set pickup first, then choose the destination.");
    };
    const drawRoute = async () => {
      if (!pos.pk || !pos.ds) return;
      const requestId = ++routeRequest;
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${pos.pk.lng},${pos.pk.lat};${pos.ds.lng},${pos.ds.lat}?overview=full&geometries=geojson`;
        const response = await fetch(url);
        if (!response.ok) throw new Error("route_request_failed");
        const result = await response.json() as { routes?: Array<{ distance: number; duration: number; geometry?: { coordinates?: [number, number][] } }> };
        if (requestId !== routeRequest) return;
        const route = result.routes?.[0], coordinates = route?.geometry?.coordinates;
        if (!route || !coordinates?.length) throw new Error("route_not_found");
        const points = coordinates.map(([lng, lat]) => [lat, lng]);
        if (routeLine) map.removeLayer(routeLine);
        routeLine = L.polyline(points, { color: "#7c3aed", weight: 5, opacity: 0.88, lineCap: "round" }).addTo(map);
        map.fitBounds(routeLine.getBounds(), { padding: [24, 24] });
        const km = (route.distance / 1000).toFixed(1), minutes = Math.max(1, Math.round(route.duration / 60));
        $("#route-meta").textContent = getLang() === "bn"
          ? `আনুমানিক দূরত্ব: ${km} কিমি · ড্রাইভিং সময়: ${minutes} মিনিট`
          : `Estimated route: ${km} km · Driving time: ${minutes} min`;
        $("#route-meta").hidden = false;
      } catch (error) {
        console.warn("Could not draw delivery route:", error);
        if (requestId === routeRequest) {
          $("#route-meta").textContent = getLang() === "bn" ? "রুটের হিসাব এখন পাওয়া যাচ্ছে না; দুইটি পিন সংরক্ষিত আছে।" : "Route preview is temporarily unavailable; both selected points are saved.";
          $("#route-meta").hidden = false;
        }
      }
    };
    $("#m-pk").addEventListener("click", () => setMode("pk"));
    $("#m-ds").addEventListener("click", () => setMode("ds"));
    loadMaps().then(() => {
      map = L.map("map", { scrollWheelZoom: false }).setView([23.8103, 90.4125], 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
      }).addTo(map);
      map.on("click", (event: any) => {
        const point = { lat: Number(event.latlng.lat), lng: Number(event.latlng.lng) };
        pos[mode] = point;
        const label = mode === "pk" ? "A" : "B";
        if (!marks[mode]) marks[mode] = L.marker([point.lat, point.lng], { title: mode === "pk" ? "Pickup" : "Destination" }).addTo(map);
        else marks[mode].setLatLng([point.lat, point.lng]);
        marks[mode].bindPopup(mode === "pk" ? "A · Pickup" : "B · Destination").openPopup();
        updateMapState();
        if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
        $("#route-meta").hidden = true;
        if (pos.pk && pos.ds) void drawRoute();
      });
      map.whenReady(() => map.invalidateSize());
      updateMapState();
    }).catch(() => { $("#mapnote").hidden = false; });

    let bookingInProgress = false;
    $<HTMLFormElement>("#bk").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (bookingInProgress) return;
      const form = $<HTMLFormElement>("#bk");
      if (!form.reportValidity()) return;

      const v = (id: string) => $<HTMLInputElement>("#" + id).value.trim();
      const size = $<HTMLSelectElement>("#sz").value;
      const phoneDigits = (value: string) => value.replace(/\\D/g, "");
      const validPhone = (value: string) => /^[0-9+() -]{6,30}$/.test(value) &&
        phoneDigits(value).length >= 6 && phoneDigits(value).length <= 15;
      if (!validPhone(v("sp")) || !validPhone(v("rp"))) {
        $("#msg").textContent = getLang() === "en"
          ? "Enter valid sender and receiver phone numbers (6–15 digits)."
          : "প্রেরক ও প্রাপকের সঠিক ফোন নম্বর দিন (৬–১৫ সংখ্যা)।";
        return;
      }

      $("#msg").textContent = "";
      bookingInProgress = true;
      const submitButton = $<HTMLButtonElement>('#bk button[type="submit"]');
      submitButton.disabled = true;
      submitButton.setAttribute("aria-busy", "true");
      const deliveryRef = doc(collection(db, "deliveries"));
      const trackingId = "UC-" + deliveryRef.id;
      try {
        const batch = writeBatch(db);
        batch.set(deliveryRef, {
          trackingId,
          customerId: S.user!.uid,
          deliveryPartnerId: null,
          status: "booked",
          statusHistory: [{ status: "booked", at: Date.now() }],
          deliveryFee: FEES[size],
          parcelType: $<HTMLSelectElement>("#ty").value,
          parcelSize: size,
          pickupApprox: pos.pk ? `${pos.pk.lat.toFixed(2)}, ${pos.pk.lng.toFixed(2)}` : "",
          destinationApprox: pos.ds ? `${pos.ds.lat.toFixed(2)}, ${pos.ds.lng.toFixed(2)}` : "",
          partnerVisible: true,
          createdAt: serverTimestamp()
        });
        batch.set(doc(db, "deliveryPrivate", deliveryRef.id), {
          customerId: S.user!.uid,
          sender: { name: v("sn"), phone: v("sp") },
          receiver: { name: v("rn"), phone: v("rp") },
          pickupLocation: { text: v("pk"), lat: pos.pk?.lat ?? null, lng: pos.pk?.lng ?? null },
          destination: { text: v("dt"), lat: pos.ds?.lat ?? null, lng: pos.ds?.lng ?? null },
          parcelDetails: {
            type: $<HTMLSelectElement>("#ty").value,
            size,
            description: v("ds"),
            instructions: v("ins")
          },
          createdAt: serverTimestamp()
        });
        await batch.commit();
        toast(`${t("booked_ok")} ${trackingId}`); location.hash = "#/deliveries";
      } catch (er) {
        console.error("Delivery booking failed:", er);
        const code = (er as { code?: string })?.code || "";
        $("#msg").textContent = code === "permission-denied"
          ? (getLang() === "en" ? "You do not have permission to book a delivery." : "ডেলিভারি বুক করার অনুমতি আপনার নেই।")
          : code === "unavailable" || code === "deadline-exceeded"
            ? (getLang() === "en" ? "Network problem. Check your connection and try again." : "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")
            : (getLang() === "en" ? "Booking failed. Please review the details and try again." : "বুকিং সম্পন্ন হয়নি। তথ্য যাচাই করে আবার চেষ্টা করুন।");
        bookingInProgress = false;
        submitButton.disabled = false;
        submitButton.removeAttribute("aria-busy");
      }
    });
  } };
}

const docsOf = (s: { docs: { id: string; data: () => unknown }[] } | null) => (s ? s.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as Delivery) : []);
const timeline = (d: Delivery) => d.status === "cancelled" ? `<span class="rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-700">${t("ds_cancelled")}</span>`
  : `<ol class="mt-3 grid gap-1 text-sm">${DELIVERY_STEPS.map((s, i) => { const on = i <= DELIVERY_STEPS.indexOf(d.status); return `<li class="flex items-center gap-2 ${on ? "font-semibold text-violet-700" : "text-slate-400"}"><span aria-hidden="true">${on ? "✓" : "○"}</span>${t("ds_" + s)}</li>`; }).join("")}</ol>`;
let trackId = "";
const dcard = (d: Delivery, actions = "", privateInfo: DeliveryPrivate | null = null) => {
  const pickup = privateInfo?.pickupLocation.text
    || (d.pickupApprox ? `${dt("approx_area")}: ${d.pickupApprox}` : dt("details_after_accept"));
  const destination = privateInfo?.destination.text
    || (d.destinationApprox ? `${dt("approx_area")}: ${d.destinationApprox}` : dt("details_after_accept"));
  const receiver = privateInfo
    ? `${privateInfo.receiver.name} · ${privateInfo.receiver.phone}`
    : dt("contact_after_accept");
  return `<article class="card card-interactive overflow-hidden !p-0"><div class="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-violet-50/80 to-white px-5 py-4"><div><span class="text-[10px] font-extrabold uppercase tracking-[.16em] text-violet-600">TRACKING ID</span><b class="mt-1 block font-mono text-sm tracking-wide text-slate-900">${esc(d.trackingId)}</b></div><span class="rounded-xl bg-white px-3 py-2 text-base font-extrabold text-slate-950 shadow-sm">${money(d.deliveryFee)}</span></div>
  <div class="p-5"><div class="grid gap-3 sm:grid-cols-2"><div class="rounded-xl bg-slate-50 p-3"><span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">PICKUP</span><p class="mt-1 text-sm font-semibold leading-6 text-slate-700">${esc(pickup)}</p></div><div class="rounded-xl bg-slate-50 p-3"><span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">DESTINATION</span><p class="mt-1 text-sm font-semibold leading-6 text-slate-700">${esc(destination)}</p></div></div><p class="mt-3 text-sm text-slate-500">${esc(receiver)}</p>${timeline(d)}<div class="mt-4 flex flex-wrap gap-2">${actions}</div></div></article>`;
};

export async function deliveriesPage() {
  const uid = S.user!.uid, partner = hasRole("delivery_partner");
  const get = (...c: ReturnType<typeof where>[]) => getDocs(query(collection(db, "deliveries"), ...c)).catch(() => null);
  const [mine, avail, assigned] = await Promise.all([
    get(where("customerId", "==", uid)),
    partner ? get(where("status", "==", "booked"), where("deliveryPartnerId", "==", null), where("partnerVisible", "==", true)) : null,
    partner ? get(where("deliveryPartnerId", "==", uid)) : null
  ]);
  const fetchPrivate = async (delivery: Delivery): Promise<DeliveryPrivate | null> => {
    const legacyDetails = (): DeliveryPrivate | null => {
      if (!delivery.sender || !delivery.receiver ||
          !delivery.pickupLocation || !delivery.destination || !delivery.parcelDetails) return null;
      return {
        customerId: delivery.customerId,
        sender: delivery.sender,
        receiver: delivery.receiver,
        pickupLocation: delivery.pickupLocation,
        destination: delivery.destination,
        parcelDetails: delivery.parcelDetails
      };
    };
    try {
      const snapshot = await getDoc(doc(db, "deliveryPrivate", delivery.id));
      return snapshot.exists()
        ? snapshot.data() as DeliveryPrivate
        : legacyDetails();
    } catch {
      // Existing assigned/customer-owned records can still contain their private
      // details on the legacy parent document. The Rules already restrict that read.
      return legacyDetails();
    }
  };
  const myRows = docsOf(mine).sort((a, b) => (b.statusHistory[0]?.at || 0) - (a.statusHistory[0]?.at || 0));
  const assignedRows = docsOf(assigned);
  const [myDetails, assignedDetails] = await Promise.all([
    Promise.all(myRows.map(fetchPrivate)),
    Promise.all(assignedRows.map(fetchPrivate))
  ]);
  const my = myRows.map((delivery, i) => ({ delivery, privateInfo: myDetails[i] }));
  const assignedMine = assignedRows.map((delivery, i) => ({ delivery, privateInfo: assignedDetails[i] }));
  const found = trackId ? my.find((row) => row.delivery.trackingId.toUpperCase() === trackId.toUpperCase()) : null;
  const sec = (title: string, body: string) => `<h2 class="mt-8 text-xl font-bold">${title}</h2><div class="mt-3 grid gap-3 md:grid-cols-2">${body || `<p class="text-slate-500">${t("no_deliveries")}</p>`}</div>`;
  const cancelBtn = (d: Delivery) => d.status === "booked" ? `<button class="btn btn-ghost !py-1.5 text-sm" data-cancel="${esc(d.id)}" data-cid="${esc(d.customerId)}">${t("cancel_booking")}</button>` : "";
  const nextBtn = (d: Delivery) => d.status !== "delivered" && d.status !== "cancelled" ? `<button class="btn btn-primary !py-1.5 text-sm" data-nx="${esc(d.id)}" data-cid="${esc(d.customerId)}" data-cur="${esc(d.status)}">${t("next_step")}</button>` : "";
  return { html: `${banner("UniDelivery", t("ud_sub"), "bg-violet-800")}<section class="mx-auto max-w-5xl px-4 py-8">
    <form id="tr" class="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row"><label class="sr-only" for="tid">${t("track_id")}</label><input id="tid" class="input flex-1" placeholder="${t("track_id")} (UC-...)" aria-label="${t("track_id")}" value="${esc(trackId)}"><button class="btn btn-primary bg-violet-700 hover:bg-violet-800 sm:min-w-32">${t("track")} <span>→</span></button></form>
    ${trackId ? `<div class="mt-4">${found ? dcard(found.delivery, "", found.privateInfo) : `<p class="text-slate-500">${t("not_found")}</p>`}</div>` : ""}
    ${sec(t("my_deliveries"), my.map(({ delivery, privateInfo }) => dcard(delivery, cancelBtn(delivery), privateInfo)).join(""))}
    ${partner ? sec(t("avail_req"), docsOf(avail).map((d) => dcard(d, `<button class="btn btn-primary !py-1.5 text-sm" data-acc="${esc(d.id)}" data-cid="${esc(d.customerId)}">${t("accept")}</button>`)).join("")) + sec(t("assigned_me"), assignedMine.map(({ delivery, privateInfo }) => dcard(delivery, nextBtn(delivery), privateInfo)).join(""))
      : `<div class="card mt-8"><button id="bp" class="btn btn-primary">${t("become_partner")}</button></div>`}</section>`,
  bind() {

    const push = async (button: HTMLElement, id: string, status: string, cid: string, expected: string, extra: object = {}) => {
      if (button.dataset.busy === "true") return;
      button.dataset.busy = "true";
      button.setAttribute("aria-busy", "true");
      button.setAttribute("aria-disabled", "true");
      (button as HTMLButtonElement).disabled = true;
      try {
        await updateDoc(doc(db, "deliveries", id), {
          status,
          statusHistory: arrayUnion({ status, at: Date.now() }),
          updatedBy: uid,
          ...extra
        });
        if (status !== "cancelled") notify(cid, `Your parcel is now: ${en(status)}`, `আপনার পার্সেল এখন: ${bn(status)}`, "delivery", id, status);
        reload();
      } catch (error) {
        console.error("Delivery status update failed:", error);
        const code = (error as { code?: string })?.code || "";
        const message = code === "permission-denied"
          ? (getLang() === "en" ? "You are not allowed to update this delivery." : "এই ডেলিভারিটি আপডেট করার অনুমতি আপনার নেই।")
          : code === "unavailable" || code === "deadline-exceeded"
            ? (getLang() === "en" ? "Network problem. Check your connection and try again." : "নেটওয়ার্ক সমস্যা। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।")
            : (getLang() === "en" ? "Could not update delivery status. Please try again." : "ডেলিভারির অবস্থা আপডেট করা যায়নি। আবার চেষ্টা করুন।");
        toast(message);
        delete button.dataset.busy;
        button.removeAttribute("aria-busy");
        button.removeAttribute("aria-disabled");
        (button as HTMLButtonElement).disabled = false;
      }
    };
    $<HTMLFormElement>("#tr").addEventListener("submit", (e) => { e.preventDefault(); trackId = $<HTMLInputElement>("#tid").value.trim(); reload(); });
    document.querySelectorAll<HTMLElement>("[data-cancel]").forEach((b) => b.addEventListener("click", () => push(b, b.dataset.cancel!, "cancelled", b.dataset.cid!, "booked")));
    document.querySelectorAll<HTMLElement>("[data-acc]").forEach((b) => b.addEventListener("click", () => push(b, b.dataset.acc!, "pickup_confirmed", b.dataset.cid!, "booked", { deliveryPartnerId: uid, partnerVisible: false })));
    document.querySelectorAll<HTMLElement>("[data-nx]").forEach((b) => b.addEventListener("click", () => {
      const current = b.dataset.cur!;
      const nextIndex = DELIVERY_STEPS.indexOf(current) + 1;
      const next = DELIVERY_STEPS[nextIndex];
      if (!next || nextIndex < 1) return;
      push(b, b.dataset.nx!, next, b.dataset.cid!, current);
    }));
    $("#bp")?.addEventListener("click", async () => { try { const status = await addRole("delivery_partner"); toast(status === "pending" ? t("role_pending") : status === "already-approved" ? t("role_already_approved") : String(status)); } catch (error) { toast(error instanceof Error && error.message === "email_verification_required" ? t("verify_email_required") : "error"); } });
  } };
}
