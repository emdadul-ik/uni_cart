import "./styles/style.css";
import { initAuth } from "./core/state";
import { render, startRouter } from "./core/router";
import { syncCart } from "./features/unimart/cart.service";
import { toast } from "./core/ui";
initAuth(async () => { await syncCart(); render(); });

window.addEventListener("unhandledrejection", (e) => {
  const code = (e.reason as { code?: string } | undefined)?.code;
  toast(code ? `Error: ${code}` : "Something went wrong. Please try again.");
});
startRouter();
