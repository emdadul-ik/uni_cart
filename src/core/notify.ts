import { addDoc, arrayUnion, collection, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { S, refresh } from "./state";

const BN: Record<string, string> = { placed: "অর্ডার হয়েছে", confirmed: "নিশ্চিত", preparing: "প্রস্তুত হচ্ছে", out: "ডেলিভারির পথে", delivered: "পৌঁছেছে", cancelled: "বাতিল", open: "খোলা", assigned: "নির্ধারিত",
  in_progress: "চলমান", completed: "সম্পন্ন", booked: "বুকিং তৈরি হয়েছে", pickup_confirmed: "পিকআপ নিশ্চিত", picked_up: "পার্সেল তোলা হয়েছে", in_transit: "পথে আছে", out_for_delivery: "ডেলিভারির জন্য বের হয়েছে" };
export const en = (s: string) => s.replace(/_/g, " ");
export const bn = (s: string) => BN[s] || s;

export const notify = (userId: string, text: string, textBn = "") =>
  addDoc(collection(db, "notifications"), { userId, text, textBn, read: false, createdAt: serverTimestamp() }).catch(() => {});

export async function addRole(role: string) {
  await updateDoc(doc(db, "users", S.user!.uid), { roles: arrayUnion(role), updatedAt: serverTimestamp() });
  S.profile!.roles.push(role); refresh();
}
