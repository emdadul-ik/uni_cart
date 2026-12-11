import { shell, bindShell } from "./ui";
import { S, hasRole } from "./state";
import { t } from "./i18n";
import { homePage } from "../features/home/home.page";
import { loginPage, signupPage } from "../features/auth/auth.page";
import { cartPage, productPage, unimartPage } from "../features/unimart/unimart.page";
import { ordersPage } from "../features/unimart/orders.page";
import { sellerPage } from "../features/unimart/seller.page";
import { myTasksPage, taskPage, unitaskPage } from "../features/unitask/unitask.page";
import { deliveriesPage, unideliveryPage } from "../features/unidelivery/unidelivery.page";
import { dashboardPage, notificationsPage, profilePage } from "../features/dashboard/dashboard.page";
import { adminPage } from "../features/admin/admin.page";
import { reportPage } from "../features/reports/report.page";
import { aboutPage, contactPage, legalPage, servicesPage } from "../features/info/info.page";

type Page = { html: string; bind?: () => void };
let lastHash = "";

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
  if (route === "") page = await homePage();
  else if (route === "login") page = loginPage();
  else if (route === "signup") page = signupPage();
  else if (route === "unimart") page = await unimartPage();
  else if (route === "product") page = await productPage(params.get("id") || "");
  else if (route === "cart") page = cartPage();
  else if (route === "orders") page = await ordersPage();
  else if (route === "seller") page = await sellerPage();
  else if (route === "unitask") page = await unitaskPage();
  else if (route === "task") page = await taskPage(params.get("id") || "");
  else if (route === "mytasks") page = await myTasksPage();
  else if (route === "unidelivery") page = unideliveryPage();
  else if (route === "deliveries") page = await deliveriesPage();
  else if (route === "dashboard") page = await dashboardPage();
  else if (route === "profile" || route === "settings") page = profilePage();
  else if (route === "notifications") page = await notificationsPage();
  else if (route === "admin") page = await adminPage();
  else if (route === "report") page = await reportPage(params.get("id") || "");
  else if (route === "about") page = aboutPage();
  else if (route === "services") page = servicesPage();
  else if (route === "contact") page = contactPage();
  else if (route === "privacy" || route === "terms") page = legalPage(route);
  else page = soon();
  app.innerHTML = shell(page.html, route);
  bindShell(); page.bind?.();
  if (location.hash !== lastHash) window.scrollTo(0, 0);
  lastHash = location.hash;
}
export const startRouter = () => { window.addEventListener("hashchange", render); render(); };
