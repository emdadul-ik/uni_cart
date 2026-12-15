import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";

const storageBucket = import.meta.env.VITE_FB_STORAGE_BUCKET?.trim();

const app = initializeApp({
  apiKey: import.meta.env.VITE_FB_API_KEY,
  authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FB_PROJECT_ID,
  appId: import.meta.env.VITE_FB_APP_ID,
  ...(storageBucket ? { storageBucket } : {})
});

const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_V3_SITE_KEY?.trim();
if (recaptchaSiteKey) {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(recaptchaSiteKey),
    isTokenAutoRefreshEnabled: true
  });
}

export const auth = getAuth(app);
export const db = getFirestore(app);
// Storage stays optional until the bucket name is configured in .env.
export const storage = storageBucket ? getStorage(app) : null;

// Callable backend for trusted order placement and inventory transactions.
export const functions = getFunctions(app, "asia-south1");
