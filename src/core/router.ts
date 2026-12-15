import { shell, bindShell } from "./ui";
import { S, hasRole } from "./state";
import { t } from "./i18n";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "./firebase";

type Page = { html: string; bind?: () => void };
let lastHash = "";
let notificationWatchUid: string | null = null;
let stopNotificationWatch: (() => void) | null = null;
let unreadNotificationCount = 0;

function renderUnreadBadge() {
  document.querySelectorAll<HTMLElement>("[data-notification-count]").forEach((el) => {
    el.textContent = unreadNotificationCount > 99 ? "99+" : String(unreadNotificationCount);
    el.classList.toggle("hidden", unreadNotificationCount === 0);
    el.classList.toggle("inline-grid", unreadNotificationCount > 0);
    el.setAttribute("aria-label", `${unreadNotificationCount} unread notifications`);
  });
}

function watchUnreadNotifications(uid: string | null) {
  if (notificationWatchUid === uid) {
    renderUnreadBadge();
    return;
  }
  notificationWatchUid = uid;
  stopNotificationWatch?.();
  stopNotificationWatch = null;
  if (!uid) {
    unreadNotificationCount = 0;
    renderUnreadBadge();
    return;
  }

  // Live unread count; the listener is replaced whenever the signed-in user changes.
  stopNotificationWatch = onSnapshot(
    query(collection(db, "notifications"), where("userId", "==", uid)),
    (snapshot) => {
      if (notificationWatchUid !== uid) return;
      unreadNotificationCount = snapshot.docs.reduce((total, item) => total + (item.data().read === true ? 0 : 1), 0);
      renderUnreadBadge();
    },
    (error) => console.error("Could not update notification badge:", error)
  );
}
const PRIVATE = ["dashboard", "profile", "orders", "mytasks", "deliveries", "notifications", "settings", "admin", "seller", "report"];
const soon = (): Page => ({ html: `<section class="mx-auto max-w-xl px-4 py-24 text-center"><p class="text-lg font-semibold">${t("soon_t")}</p><a class="btn btn-primary mt-6" href="#/">${t("back_home")}</a></section>` });

export async function render() {
  const app = document.getElementById("app")!;
  if (!S.ready) { app.innerHTML = '<div class="grid min-h-screen place-items-center"><div class="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-brand"></div></div>'; return; }
  let route = location.hash.replace(/^#\//, "").split("?")[0];
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  if (PRIVATE.includes(route) && !S.user) { location.hash = "#/login"; return; }
  if (route === "admin" && !hasRole("admin")) { location.hash = "#/"; return; }
  let page: Page;
  if (route === "") {
    const { homePage } = await import("../features/home/home.page");
    page = await homePage();
  } else if (route === "login" || route === "signup") {
    const authPages = await import("../features/auth/auth.page");
    page = route === "login" ? authPages.loginPage() : authPages.signupPage();
  } else if (route === "unimart") {
    const { unimartPage } = await import("../features/unimart/unimart.page");
    page = await unimartPage();
  } else if (route === "product") {
    const { productPage } = await import("../features/unimart/unimart.page");
    page = await productPage(params.get("id") || "");
  } else if (route === "cart") {
    const { cartPage } = await import("../features/unimart/unimart.page");
    page = cartPage();
  } else if (route === "orders") {
    const { ordersPage } = await import("../features/unimart/orders.page");
    page = await ordersPage();
  } else if (route === "seller") {
    const { sellerPage } = await import("../features/unimart/seller.page");
    page = await sellerPage();
  } else if (route === "unitask") {
    const { unitaskPage } = await import("../features/unitask/unitask.page");
    page = await unitaskPage();
  } else if (route === "task") {
    const { taskPage } = await import("../features/unitask/unitask.page");
    page = await taskPage(params.get("id") || "");
  } else if (route === "mytasks") {
    const { myTasksPage } = await import("../features/unitask/unitask.page");
    page = await myTasksPage();
  } else if (route === "unidelivery") {
    const { unideliveryPage } = await import("../features/unidelivery/unidelivery.page");
    page = unideliveryPage();
  } else if (route === "deliveries") {
    const { deliveriesPage } = await import("../features/unidelivery/unidelivery.page");
    page = await deliveriesPage();
  } else if (route === "dashboard") {
    const { dashboardPage } = await import("../features/dashboard/dashboard.page");
    page = await dashboardPage();
  } else if (route === "profile" || route === "settings") {
    const { profilePage } = await import("../features/dashboard/dashboard.page");
    page = profilePage();
  } else if (route === "notifications") {
    const { notificationsPage } = await import("../features/dashboard/dashboard.page");
    page = await notificationsPage();
  } else if (route === "admin") {
    const { adminPage } = await import("../features/admin/admin.page");
    page = await adminPage();
  } else if (route === "report") {
    const { reportPage } = await import("../features/reports/report.page");
    page = await reportPage(params.get("id") || "");
  } else if (route === "about" || route === "services" || route === "contact" || route === "privacy" || route === "terms") {
    const infoPages = await import("../features/info/info.page");
    page = route === "about" ? infoPages.aboutPage()
      : route === "services" ? infoPages.servicesPage()
      : route === "contact" ? infoPages.contactPage()
      : infoPages.legalPage(route);
  } else page = soon();
  app.innerHTML = shell(page.html, route);
  bindShell(); page.bind?.();
  watchUnreadNotifications(S.user?.uid || null);
  if (location.hash !== lastHash) window.scrollTo(0, 0);
  lastHash = location.hash;
}
export const startRouter = () => { window.addEventListener("hashchange", render); render(); };
