import "./styles/style.css";
import { initAuth } from "./core/state";
import { render, startRouter } from "./core/router";
import { syncCart } from "./features/unimart/cart.service";
import { reload, toast } from "./core/ui";
import { watchNotifications } from "./core/notify";
initAuth(async () => {
  await syncCart(); render();
  // নতুন নোটিফিকেশন এলে পপ-আপ দেখায়; নোটিফিকেশন পেজ খোলা থাকলে তালিকাও নতুন হয়
  watchNotifications((msg, link) => { toast(msg, link); if (location.hash === "#/notifications") reload(); });
});

window.addEventListener("unhandledrejection", (e) => {
  const code = (e.reason as { code?: string } | undefined)?.code;
  toast(code ? `Error: ${code}` : "Something went wrong. Please try again.");
});
startRouter();
