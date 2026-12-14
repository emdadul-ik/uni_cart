import "./styles/style.css";

const appRoot = document.getElementById("app");

function showStartupError(title: string, message: string, setup = false) {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <main class="grid min-h-screen place-items-center bg-slate-50 px-4 py-10 text-slate-900">
      <section class="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p class="text-sm font-bold uppercase tracking-wider text-red-600">UniCart startup check</p>
        <h1 class="mt-3 text-2xl font-extrabold">${title}</h1>
        <p class="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">${message}</p>
        ${setup ? `
          <div class="mt-5 rounded-xl bg-slate-50 p-4 text-sm">
            <p class="font-bold">Setup steps</p>
            <ol class="mt-2 list-decimal space-y-1 pl-5 text-slate-600">
              <li>Project root-এর <code>.env.example</code> ফাইলটি কপি করে <code>.env</code> নামে রাখো।</li>
              <li>Firebase Console → Project settings → General → Your apps থেকে Web App config নিয়ে value পূরণ করো।</li>
              <li>ফাইল save করে Vite server বন্ধ করে আবার <code>npm run dev</code> চালাও।</li>
            </ol>
            <p class="mt-3 text-xs text-slate-500">Firebase values কখনো public chat বা GitHub-এ পাঠাবে না।</p>
          </div>` : ""}
      </section>
    </main>`;
}

const requiredEnv: Array<[string, string | undefined]> = [
  ["VITE_FB_API_KEY", import.meta.env.VITE_FB_API_KEY],
  ["VITE_FB_AUTH_DOMAIN", import.meta.env.VITE_FB_AUTH_DOMAIN],
  ["VITE_FB_PROJECT_ID", import.meta.env.VITE_FB_PROJECT_ID],
  ["VITE_FB_APP_ID", import.meta.env.VITE_FB_APP_ID]
];
const missingEnv = requiredEnv.filter(([, value]) => !value?.trim()).map(([name]) => name);

if (missingEnv.length) {
  showStartupError(
    "Firebase configuration is missing",
    `এই Firebase environment variable-গুলো পাওয়া যায়নি: ${missingEnv.join(", ")}। Firebase config ছাড়া UniCart চালু হতে পারবে না।`,
    true
  );
} else {
  void (async () => {
    try {
      const [{ initAuth }, { startRouter, render }, { syncCart }] = await Promise.all([
        import("./core/state"),
        import("./core/router"),
        import("./features/unimart/cart.service")
      ]);
      initAuth(async () => {
        try {
          await syncCart();
        } catch (error) {
          console.error("Cart initialization failed:", error);
        }
        await render();
      });
      startRouter();

      window.addEventListener("unhandledrejection", (event) => {
        console.error("Unhandled application promise rejection:", event.reason);
      });
    } catch (error) {
      console.error("UniCart startup failed:", error);
      showStartupError(
        "UniCart could not start",
        error instanceof Error ? error.message : "An unexpected startup error occurred. Open the browser console (F12) for details."
      );
    }
  })();
}
