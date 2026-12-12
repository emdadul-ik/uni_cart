import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
export type Profile = { suspended?: boolean; uid: string; fullName: string; email: string; phone: string; photoURL: string; roles: string[]; preferredLanguage: string };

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
      // Fetch the latest role/suspension custom claims before entering protected features.
      await u.getIdToken(true).catch(() => undefined);
      else if (s && !flags.creating) {

        const p: Profile = { uid: u.uid, fullName: u.displayName || "", email: u.email || "", phone: "", photoURL: u.photoURL || "", roles: ["customer"], preferredLanguage: "en" };
        await setDoc(ref, { ...p, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }).then(() => { S.profile = p; }).catch(() => {});
      }
    }
    S.ready = true; cb();
  });
}
