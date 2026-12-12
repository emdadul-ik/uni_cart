import { collection, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { S } from "./state";

const BN: Record<string, string> = { placed: "অর্ডার হয়েছে", confirmed: "নিশ্চিত", preparing: "প্রস্তুত হচ্ছে", out: "ডেলিভারির পথে", delivered: "পৌঁছেছে", cancelled: "বাতিল", open: "খোলা", assigned: "নির্ধারিত",
  in_progress: "চলমান", completed: "সম্পন্ন", booked: "বুকিং তৈরি হয়েছে", pickup_confirmed: "পিকআপ নিশ্চিত", picked_up: "পার্সেল তোলা হয়েছে", in_transit: "পথে আছে", out_for_delivery: "ডেলিভারির জন্য বের হয়েছে" };
export const en = (s: string) => s.replace(/_/g, " ");
export const bn = (s: string) => BN[s] || s;

// Notifications are written by trusted Firestore triggers after a verified
// order/task/delivery/review/report event. Client-supplied messages are ignored.
export const notify = (
  _userId: string,
  _text: string,
  _textBn: string,
  _sourceType: "order" | "task" | "taskApplication" | "delivery" | "review" | "report",
  _sourceId: string,
  _eventKey: string
): Promise<void> => Promise.resolve();

export async function addRole(role: string) {
  if (!S.user) throw new Error("authentication_required");
  if (!S.user.emailVerified) throw new Error("email_verification_required");
  const allowed = ["seller", "task_provider", "delivery_partner", "service_provider"];
  if (!allowed.includes(role)) throw new Error("invalid_role_request");
  if (S.profile?.roles.includes(role)) return "already-approved";

  const requestRef = doc(db, "roleRequests", `${S.user.uid}_${role}`);
  const existing = await getDoc(requestRef);
  if (existing.exists()) {
    const status = String(existing.data().status || "pending");
    if (status !== "rejected") return status;
    await updateDoc(requestRef, { status: "pending", createdAt: serverTimestamp() });
    return "pending";
  }

  await setDoc(requestRef, {
    uid: S.user.uid,
    role,
    status: "pending",
    createdAt: serverTimestamp()
  });
  return "pending";
}
