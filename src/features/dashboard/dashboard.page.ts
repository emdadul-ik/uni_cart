import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../core/firebase";
import { getLang, setLang, t } from "../../core/i18n";
import { NS, markRead } from "../../core/notify";
import { S, hasRole, refresh } from "../../core/state";
import { $, banner, esc, toast } from "../../core/ui";

const tx = (en: string, bn: string) => (getLang() === "en" ? en : bn);

const ic = (d: string, c = "h-5 w-5") =>
  `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const I = {
  orders: ic(`<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>`),
  tasks: ic(`<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>`),
  parcel: ic(`<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>`),
  bell: ic(`<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>`),
  store: ic(`<path d="M3 9l1-5h16l1 5"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>`),
  shield: ic(`<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>`),
  user: ic(`<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>`),
  dash: ic(`<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>`),
  check: ic(`<path d="M20 6 9 17l-5-5"/>`),
  warn: ic(`<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>`),
  camera: ic(`<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>`, "h-4 w-4"),
};

const shrink = (f: File) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onerror = no;
    r.onload = () => {
      const i = new Image();
      i.onerror = no;
      i.onload = () => {
        const k = Math.min(1, 256 / Math.max(i.width, i.height));
        const c = document.createElement("canvas");
        c.width = i.width * k;
        c.height = i.height * k;
        c.getContext("2d")!.drawImage(i, 0, 0, c.width, c.height);
        ok(c.toDataURL("image/jpeg", 0.8));
      };
      i.src = r.result as string;
    };
    r.readAsDataURL(f);
  });

const count = async (col: string, uid: string, field = "customerId") =>
  (await getDocs(query(collection(db, col), where(field, "==", uid))).catch(() => null))?.size ?? 0;

const ROLE: Record<string, [string, string]> = {
  customer: ["Customer", "গ্রাহক"],
  seller: ["Seller", "বিক্রেতা"],
  task_provider: ["Task provider", "টাস্ক প্রদানকারী"],
  delivery_partner: ["Delivery partner", "ডেলিভারি পার্টনার"],
  service_provider: ["Service provider", "সেবা প্রদানকারী"],
  admin: ["Admin", "অ্যাডমিন"],
};

const roleLabel = (r: string) =>
  ROLE[r] ? tx(ROLE[r][0], ROLE[r][1]) : r.replace(/_/g, " ");

const roleChips = () =>
  (S.profile?.roles || [])
    .map((r) => `<span class="badge badge-blue">${esc(roleLabel(r))}</span>`)
    .join("");

type L = [string, string, string];

const quick = (): L[] => {
  const links: L[] = [
    ["orders", "my_orders", I.orders],
    ["mytasks", "my_tasks", I.tasks],
    ["deliveries", "my_deliveries", I.parcel],
    ["notifications", "notifications", I.bell],
  ];

  if (hasRole("seller")) links.push(["seller", "my_products", I.store]);
  if (hasRole("admin")) links.push(["admin", "admin", I.shield]);

  return links;
};

const tile = ([r, k, icon]: L, badge = 0) =>
  `<a href="#/${r}" class="card card-hover group flex items-center gap-3 p-4">
    <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand transition group-hover:bg-brand group-hover:text-white">${icon}</span>
    <span class="min-w-0 flex-1 font-semibold">${t(k)}</span>
    ${badge > 0 ? `<span class="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-white">${badge}</span>` : ""}
    <span class="text-slate-400 transition group-hover:translate-x-0.5">›</span>
  </a>`;

const stat = (n: number, l: string, href: string, icon: string, tone: string) =>
  `<a href="${href}" class="card card-hover flex items-center gap-4">
    <span class="flex h-12 w-12 items-center justify-center rounded-2xl ${tone}">${icon}</span>
    <div>
      <div class="text-3xl font-extrabold leading-none">${n}</div>
      <div class="mt-1 text-sm text-slate-500">${t(l)}</div>
    </div>
  </a>`;

/* ---------- Dashboard ---------- */
export async function dashboardPage() {
  const uid = S.user!.uid;
  const name = S.profile?.fullName || S.user!.displayName || "";

  const [o, k, d] = await Promise.all([
    count("orders", uid),
    count("tasks", uid),
    count("deliveries", uid),
  ]);

  const links: L[] = [...quick(), ["profile", "profile", I.user]];

  return {
    html: `${banner(`${t("hello")}, ${esc(name)}`, t("recent"), "bg-navy")}
      <section class="mx-auto max-w-5xl px-4 py-8">
        <div class="grid gap-4 sm:grid-cols-3">
          ${stat(o, "n_orders", "#/orders", I.orders, "bg-mart/10 text-mart")}
          ${stat(k, "n_tasks", "#/mytasks", I.tasks, "bg-task/10 text-task")}
          ${stat(d, "n_deliv", "#/deliveries", I.parcel, "bg-deliver/10 text-deliver")}
        </div>

        <h2 class="mt-10 text-xl font-bold">${t("quick")}</h2>
        <div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          ${links.map((l) => tile(l, l[0] === "notifications" ? NS.unread : 0)).join("")}
        </div>

        <h2 class="mt-10 text-xl font-bold">${t("roles_l")}</h2>
        <div class="mt-3 flex flex-wrap gap-2">${roleChips()}</div>
      </section>`,
  };
}

/* ---------- Profile ---------- */
export function profilePage() {
  const p = S.profile;
  const name = p?.fullName || S.user?.displayName || "";
  const email = p?.email || S.user?.email || "";
  const photo = p?.photoURL || S.user?.photoURL || "";
  const initial = (name || email || "U").trim().charAt(0).toUpperCase();

  const avatar = photo
    ? `<img
        src="${esc(photo)}"
        alt=""
        referrerpolicy="no-referrer"
        style="display:block;width:100%;height:100%;object-fit:contain;"
      >`
    : `<span style="display:flex;width:100%;height:100%;align-items:center;justify-content:center;background:#0f172a;color:white;font-size:2.25rem;font-weight:800;">${esc(initial)}</span>`;

  const links: L[] = [...quick(), ["dashboard", "dashboard", I.dash]];

  return {
    html: `<section class="mx-auto max-w-5xl px-4 py-8">
      <div class="grid gap-6 lg:grid-cols-3">
        <aside class="lg:col-span-1">
          <div class="card !p-0">
            <div class="relative h-28 bg-gradient-to-r from-navy via-brand to-task">
              <div class="dots absolute inset-0 opacity-60"></div>
            </div>

            <div class="px-5 pb-6 text-center">
              <div
                id="pv"
                style="position:relative;z-index:10;margin:-48px auto 0;width:96px;height:96px;overflow:hidden;border-radius:16px;background:#f1f5f9;box-shadow:0 10px 15px -3px rgb(0 0 0 / 0.15);"
              >${avatar}</div>

              <h1 class="mt-3 break-words text-xl font-extrabold">${esc(name || email)}</h1>
              <p class="break-all text-sm text-slate-500">${esc(email)}</p>

              <div class="mt-3 flex flex-wrap justify-center gap-1.5">
                ${roleChips()}
              </div>

              ${
                NS.unread > 0
                  ? `<a href="#/notifications" class="mt-4 flex items-center justify-center gap-2 rounded-xl bg-brand/10 px-3 py-2 text-sm font-semibold text-brand transition hover:bg-brand/15">
                      ${I.bell}${NS.unread} ${tx("new notifications", "টি নতুন নোটিফিকেশন")}
                    </a>`
                  : ""
              }
            </div>
          </div>
        </aside>

        <div class="grid gap-6 lg:col-span-2">
          <div>
            <h2 class="text-lg font-bold">${t("quick")}</h2>
            <div class="mt-3 grid gap-3 sm:grid-cols-2">
              ${links.map((l) => tile(l, l[0] === "notifications" ? NS.unread : 0)).join("")}
            </div>
          </div>

          <form id="pf" class="card grid gap-4">
            <div>
              <h2 class="text-lg font-bold">${t("settings")}</h2>
              <p class="text-sm text-slate-500">
                ${tx("Keep your details up to date.", "আপনার তথ্য হালনাগাদ রাখুন।")}
              </p>
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <label class="grid gap-1 text-sm font-medium">
                ${t("full_name")}
                <input id="fn" class="input" required maxlength="60" value="${esc(p?.fullName || "")}">
              </label>

              <label class="grid gap-1 text-sm font-medium">
                ${t("phone")}
                <input id="ph" type="tel" class="input" value="${esc(p?.phone || "")}">
              </label>
            </div>

            <label class="grid gap-1 text-sm font-medium">
              ${t("email")}
              <input class="input" disabled value="${esc(email)}">
            </label>

            <div class="grid gap-4 sm:grid-cols-2">
              <label class="grid gap-1 text-sm font-medium">
                <span class="inline-flex items-center gap-1.5">
                  ${I.camera}${getLang() === "en" ? "Profile photo (optional)" : "প্রোফাইল ছবি (ঐচ্ছিক)"}
                </span>
                <input
                  id="pph"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  class="input file:mr-3 file:rounded-lg file:border-0 file:bg-brand/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-brand"
                >
              </label>

              <label class="grid gap-1 text-sm font-medium">
                ${t("pref_lang")}
                <select id="lg2" class="input">
                  <option value="en" ${getLang() === "en" ? "selected" : ""}>English</option>
                  <option value="bn" ${getLang() === "bn" ? "selected" : ""}>বাংলা</option>
                </select>
              </label>
            </div>

            <button class="btn btn-primary w-full sm:w-auto sm:justify-self-end">
              ${t("save")}
            </button>
          </form>
        </div>
      </div>
    </section>`,

    bind() {
      let previewUrl: string | null = null;

      $<HTMLInputElement>("#pph").addEventListener("change", (e) => {
        const f = (e.target as HTMLInputElement).files?.[0];
        if (!f) return;

        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(f);

        $("#pv").innerHTML = `<img
          src="${previewUrl}"
          alt=""
          style="display:block;width:100%;height:100%;object-fit:contain;"
        >`;
      });

      $<HTMLFormElement>("#pf").addEventListener("submit", async (e) => {
        e.preventDefault();

        const data: Record<string, string> = {
          fullName: $<HTMLInputElement>("#fn").value.trim(),
          phone: $<HTMLInputElement>("#ph").value.trim(),
          preferredLanguage: $<HTMLSelectElement>("#lg2").value,
        };

        const pic = $<HTMLInputElement>("#pph").files?.[0];

        if (pic) {
          if (!/^image\/(jpeg|png|webp)$/.test(pic.type) || pic.size > 3 * 1024 * 1024) {
            toast("JPG, PNG or WebP, under 3 MB");
            return;
          }

          data.photoURL = await shrink(pic);
        }

        await updateDoc(doc(db, "users", S.user!.uid), {
          ...data,
          updatedAt: serverTimestamp(),
        });

        if (S.profile) Object.assign(S.profile, data);

        setLang(data.preferredLanguage as "en" | "bn");
        toast(t("saved"));
        refresh();
      });
    },
  };
}

/* ---------- Notifications ---------- */
type N = {
  id: string;
  text: string;
  textBn?: string;
  kind?: string;
  link?: string;
  read: boolean;
  createdAt?: { seconds: number };
};

const KIND = {
  success: { icon: I.check, tone: "bg-green-500/10 text-green-600 dark:text-green-400" },
  warning: { icon: I.warn, tone: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  info: { icon: I.bell, tone: "bg-brand/10 text-brand" },
};

const safeLink = (l?: string) => (l && /^#\/[\w\-./?=&%]*$/.test(l) ? l : "");

const ago = (sec?: number) => {
  if (!sec) return tx("Just now", "এইমাত্র");

  const d = Math.round(sec - Date.now() / 1000);
  const a = Math.abs(d);
  const rtf = new Intl.RelativeTimeFormat(getLang(), { numeric: "auto" });

  if (a < 45) return tx("Just now", "এইমাত্র");
  if (a < 3600) return rtf.format(Math.round(d / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(d / 3600), "hour");
  if (a < 2592000) return rtf.format(Math.round(d / 86400), "day");

  return new Date(sec * 1000).toLocaleDateString(
    getLang() === "bn" ? "bn-BD" : "en-GB",
    { day: "numeric", month: "short", year: "numeric" },
  );
};

const ON = "rounded-full bg-navy px-4 py-1.5 text-sm font-semibold text-white transition dark:bg-brand";
const OFF = "rounded-full border border-line px-4 py-1.5 text-sm font-semibold text-slate-600 transition hover:border-brand hover:text-brand";

export async function notificationsPage() {
  const s = await getDocs(
    query(collection(db, "notifications"), where("userId", "==", S.user!.uid)),
  ).catch(() => null);

  const list = (s?.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<N, "id">) })) ?? [])
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  const unreadIds = list.filter((n) => !n.read).map((n) => n.id);
  if (unreadIds.length) markRead(unreadIds);

  const item = (n: N) => {
    const k = KIND[(n.kind as keyof typeof KIND) || "info"] || KIND.info;
    const link = safeLink(n.link);
    const msg = getLang() === "bn" && n.textBn ? n.textBn : n.text;
    const cls = `card card-hover flex items-start gap-3 p-4 ${n.read ? "" : "border-brand/40 bg-brand/5"}`;

    const body = `
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${k.tone}">
        ${k.icon}
      </span>
      <span class="min-w-0 flex-1">
        <span class="block break-words ${n.read ? "text-slate-700" : "font-semibold text-ink"}">${esc(msg)}</span>
        <span class="mt-0.5 block text-xs text-slate-400">${ago(n.createdAt?.seconds)}</span>
      </span>
      ${n.read ? "" : `<span class="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-brand" aria-label="${tx("Unread", "অপঠিত")}"></span>`}`;

    return link
      ? `<a href="${esc(link)}" data-n="${n.read ? "r" : "u"}" class="${cls}">${body}</a>`
      : `<div data-n="${n.read ? "r" : "u"}" class="${cls}">${body}</div>`;
  };

  const empty = `
    <div class="card py-14 text-center">
      <span class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400">${I.bell}</span>
      <p class="mt-4 font-semibold">${t("no_notif")}</p>
      <p class="mt-1 text-sm text-slate-500">
        ${tx("We'll tell you when a task, order or parcel is completed.", "টাস্ক, অর্ডার বা পার্সেল সম্পন্ন হলে আমরা জানিয়ে দেব।")}
      </p>
    </div>`;

  const tabs = `
    <div class="mb-4 flex gap-2" role="group" aria-label="${tx("Filter", "ফিল্টার")}">
      <button type="button" data-f="all" aria-pressed="true" class="${ON}">
        ${tx("All", "সব")} (${list.length})
      </button>
      <button type="button" data-f="u" aria-pressed="false" class="${OFF}">
        ${tx("Unread", "অপঠিত")} (${unreadIds.length})
      </button>
    </div>`;

  return {
    html: `${banner(
      t("notifications"),
      unreadIds.length ? `${unreadIds.length} ${tx("unread", "অপঠিত")}` : "",
      "bg-navy",
    )}
    <section class="mx-auto max-w-2xl px-4 py-8">
      ${
        list.length
          ? `${tabs}
            <div class="grid gap-3">${list.map(item).join("")}</div>
            <p id="ne" class="hidden py-10 text-center text-slate-500">
              ${tx("You're all caught up.", "সব দেখা হয়ে গেছে।")}
            </p>`
          : empty
      }
    </section>`,

    bind() {
      const btns = document.querySelectorAll<HTMLElement>("[data-f]");

      btns.forEach((b) =>
        b.addEventListener("click", () => {
          const onlyUnread = b.dataset.f === "u";

          btns.forEach((x) => {
            x.className = x === b ? ON : OFF;
            x.setAttribute("aria-pressed", String(x === b));
          });

          let shown = 0;

          document.querySelectorAll<HTMLElement>("[data-n]").forEach((el) => {
            const hide = onlyUnread && el.dataset.n === "r";
            el.classList.toggle("hidden", hide);
            if (!hide) shown++;
          });

          $("#ne")?.classList.toggle("hidden", shown > 0);
        }),
      );
    },
  };
}
