import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

const storageBucket = import.meta.env.VITE_FB_STORAGE_BUCKET?.trim();

const app = initializeApp({
  apiKey: import.meta.env.VITE_FB_API_KEY,
  authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FB_PROJECT_ID,
  appId: import.meta.env.VITE_FB_APP_ID,
  ...(storageBucket ? { storageBucket } : {})
});

export const auth = getAuth(app);
export const db = getFirestore(app);
// Storage stays optional until the bucket name is configured in .env.
export const storage = storageBucket ? getStorage(app) : null;

// Callable backend for trusted order placement and inventory transactions.
export const functions = getFunctions(app, "asia-south1");
