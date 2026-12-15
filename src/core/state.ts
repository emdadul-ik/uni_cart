import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db, functions } from "./firebase";
import { httpsCallable } from "firebase/functions";
export type Profile = { suspended?: boolean; uid: string; fullName: string; email: string; phone: string; photoURL: string; roles: string[]; roleInterests?: string[]; preferredLanguage: string };

export const S: { user: User | null; profile: Profile | null; ready: boolean } = { user: null, profile: null, ready: false };
let onChange: () => void = () => {};
export const refresh = () => onChange();

export const flags = { creating: false };
export const hasRole = (r: string) => !!S.profile?.roles.includes(r);

export function initAuth(cb: () => void) {
  onChange = cb;
  onAuthStateChanged(auth, async (u) => {
    S.user = u; S.profile = null;
    if (u) {
      const ref = doc(db, "users", u.uid), s = await getDoc(ref).catch(() => null);
      if (s?.exists()) S.profile = s.data() as Profile;
      else if (s && !flags.creating) {
        const p: Profile = { uid: u.uid, fullName: u.displayName || "", email: u.email || "", phone: "", photoURL: u.photoURL || "", roles: ["customer"], preferredLanguage: "en" };
        await setDoc(ref, { ...p, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }).then(() => { S.profile = p; }).catch(() => {});
      }

      // Sync claims only for accounts that have (or had) privileged roles.
      // Claims are copied from Firestore, never accepted from client input.
      const privileged = ["seller", "task_provider", "delivery_partner", "service_provider"];
      if (S.profile?.roles.some((role) => privileged.includes(role)) || S.profile?.suspended) {
        const syncClaims = httpsCallable(functions, "syncMyAccessClaims");
        await syncClaims().catch(() => undefined);
        await u.getIdToken(true).catch(() => undefined);
      }
    }
    S.ready = true; cb();
  });
}
