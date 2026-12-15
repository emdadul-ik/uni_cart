import { createUserWithEmailAndPassword, deleteUser, GoogleAuthProvider, reload, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile, User } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "../../core/firebase";
import { getLang } from "../../core/i18n";
import { Profile, flags, refresh, S } from "../../core/state";

async function createProfile(u: User, extra: { fullName?: string; phone?: string; roles: string[]; roleInterests?: string[] }) {
  const p: Profile = { uid: u.uid, fullName: extra.fullName || u.displayName || "", email: u.email || "", phone: extra.phone || "", photoURL: u.photoURL || "", roles: extra.roles, ...(extra.roleInterests?.length ? { roleInterests: extra.roleInterests } : {}), preferredLanguage: getLang() };
  await setDoc(doc(db, "users", u.uid), { ...p, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  S.profile = p; refresh();
}
export async function signUpEmail(f: { fullName: string; email: string; phone: string; password: string; roleInterests?: string[] }) {
  flags.creating = true;
  try {
    const c = await createUserWithEmailAndPassword(auth, f.email, f.password);
    try {
      await updateProfile(c.user, { displayName: f.fullName });
      const allowedInterests = ["seller", "task_provider", "delivery_partner"];
      const roleInterests = [...new Set((f.roleInterests || []).filter((role) => allowedInterests.includes(role)))];
      await createProfile(c.user, { fullName: f.fullName, phone: f.phone, roles: ["customer"], roleInterests });
    } catch (profileError) {
      // Avoid leaving an authenticated account with no usable Firestore profile.
      try { await deleteUser(c.user); }
      catch (cleanupError) {
        console.error("Could not roll back incomplete signup:", cleanupError);
        await signOut(auth).catch(() => undefined);
      }
      throw profileError;
    }
    // Keep the completed account, but return to the signed-out state if verification mail cannot be sent.
    try { await sendEmailVerification(c.user); }
    catch (verificationError) {
      await signOut(auth).catch(() => undefined);
      throw verificationError;
    }
  } finally { flags.creating = false; }
}
export const loginEmail = (email: string, pw: string) => signInWithEmailAndPassword(auth, email, pw);

export async function continueWithGoogle() {
  const c = await signInWithPopup(auth, new GoogleAuthProvider());
  try {
    const profile = await getDoc(doc(db, "users", c.user.uid));
    if (!profile.exists()) await createProfile(c.user, { roles: ["customer"] });
  } catch (error) {
    // Do not leave the browser in an authenticated-but-uninitialized state.
    await signOut(auth).catch(() => undefined);
    throw error;
  }
}
export async function resendVerificationEmail() {
  const user = auth.currentUser;
  if (!user) throw new Error("authentication_required");
  await reload(user);
  if (user.emailVerified) {
    await user.getIdToken(true);
    S.user = user;
    refresh();
    return true;
  }
  await sendEmailVerification(user);
  return false;
}

export async function checkEmailVerified() {
  const user = auth.currentUser;
  if (!user) throw new Error("authentication_required");
  await reload(user);
  await user.getIdToken(true);
  S.user = user;
  refresh();
  return user.emailVerified;
}

export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export const logout = () => signOut(auth);
