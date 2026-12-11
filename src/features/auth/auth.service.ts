import { createUserWithEmailAndPassword, GoogleAuthProvider, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile, User } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "../../core/firebase";
import { getLang } from "../../core/i18n";
import { Profile, flags, refresh, S } from "../../core/state";

async function createProfile(u: User, extra: { fullName?: string; phone?: string; roles: string[] }) {
  const p: Profile = { uid: u.uid, fullName: extra.fullName || u.displayName || "", email: u.email || "", phone: extra.phone || "", photoURL: u.photoURL || "", roles: extra.roles, preferredLanguage: getLang() };
  await setDoc(doc(db, "users", u.uid), { ...p, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  S.profile = p; refresh();
}
export async function signUpEmail(f: { fullName: string; email: string; phone: string; password: string; extraRoles: string[] }) {
  flags.creating = true;
  try {
    const c = await createUserWithEmailAndPassword(auth, f.email, f.password);
    await updateProfile(c.user, { displayName: f.fullName });
    await createProfile(c.user, { fullName: f.fullName, phone: f.phone, roles: ["customer"] });
    const requestedRoles = [...new Set(f.extraRoles)].filter((role) =>
      ["seller", "task_provider", "delivery_partner", "service_provider"].includes(role)
    );
    await Promise.all(requestedRoles.map((role) =>
      setDoc(doc(db, "roleRequests", `${c.user.uid}_${role}`), {
        uid: c.user.uid,
        role,
        status: "pending",
        createdAt: serverTimestamp()
      })
    ));
  } finally { flags.creating = false; }
}
export const loginEmail = (email: string, pw: string) => signInWithEmailAndPassword(auth, email, pw);

export async function continueWithGoogle() {
  const c = await signInWithPopup(auth, new GoogleAuthProvider());
  const s = await getDoc(doc(db, "users", c.user.uid));
  if (!s.exists()) await createProfile(c.user, { roles: ["customer"] });
}
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export const logout = () => signOut(auth);
