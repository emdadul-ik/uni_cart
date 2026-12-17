import { addDoc, arrayUnion, collection, doc, onSnapshot, query, serverTimestamp, Unsubscribe, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { getLang } from "./i18n";
import { S, refresh } from "./state";

const BN: Record<string, string> = { placed: "অর্ডার হয়েছে", confirmed: "নিশ্চিত", preparing: "প্রস্তুত হচ্ছে", out: "ডেলিভারির পথে", delivered: "পৌঁছেছে", cancelled: "বাতিল", open: "খোলা", assigned: "নির্ধারিত",
  in_progress: "চলমান", completed: "সম্পন্ন", booked: "বুকিং তৈরি হয়েছে", pickup_confirmed: "পিকআপ নিশ্চিত", picked_up: "পার্সেল তোলা হয়েছে", in_transit: "পথে আছে", out_for_delivery: "ডেলিভারির জন্য বের হয়েছে" };
export const en = (s: string) => s.replace(/_/g, " ");
export const bn = (s: string) => BN[s] || s;

/* ---------- নোটিফিকেশন তৈরি ---------- */
export type NotifKind = "info" | "success" | "warning";

// আগের মতোই কাজ করে (userId, text, textBn)। চাইলে শেষে { kind, link } দেওয়া যায়।
export const notify = (userId: string, text: string, textBn = "", o: { kind?: NotifKind; link?: string } = {}) =>
  addDoc(collection(db, "notifications"), { userId, text, textBn, kind: o.kind || "info", link: o.link || "", read: false, createdAt: serverTimestamp() }).catch(() => {});

// পার্সেল: "delivered" হলে বিশেষ সফলতার বার্তা, বাকি ধাপে সাধারণ আপডেট
export function notifyParcel(userId: string, status: string) {
  const link = "#/deliveries";
  if (status === "delivered") return notify(userId, "Your parcel has been delivered. Thank you for using UniDelivery!", "আপনার পার্সেল পৌঁছে গেছে। UniDelivery ব্যবহার করার জন্য ধন্যবাদ!", { kind: "success", link });
  if (status === "cancelled") return notify(userId, "Your parcel booking was cancelled.", "আপনার পার্সেল বুকিং বাতিল হয়েছে।", { kind: "warning", link });
  return notify(userId, `Your parcel is now: ${en(status)}`, `আপনার পার্সেল এখন: ${bn(status)}`, { link });
}

// টাস্ক: "completed" হলে দুই পক্ষই সফলতার বার্তা পায়
export function notifyTask(userId: string, title: string, status: string, taskId: string) {
  const link = `#/task?id=${taskId}`;
  if (status === "completed") return notify(userId, `Task "${title}" has been completed.`, `টাস্ক "${title}" সম্পন্ন হয়েছে।`, { kind: "success", link });
  if (status === "cancelled") return notify(userId, `Task "${title}" was cancelled.`, `টাস্ক "${title}" বাতিল হয়েছে।`, { kind: "warning", link });
  return notify(userId, `Task "${title}" is now: ${en(status)}`, `টাস্ক "${title}" এখন: ${bn(status)}`, { link });
}

// অর্ডার: "delivered" হলে ক্রেতাকে পৌঁছানোর বার্তা
export function notifyOrder(userId: string, orderId: string, status: string) {
  const no = orderId.slice(0, 6).toUpperCase(), link = "#/orders";
  if (status === "delivered") return notify(userId, `Your order #${no} has been delivered. Enjoy! You can leave a review on the product page.`, `আপনার অর্ডার #${no} পৌঁছে গেছে। উপভোগ করুন! চাইলে পণ্যের পেজে রিভিউ দিতে পারেন।`, { kind: "success", link });
  if (status === "cancelled") return notify(userId, `Your order #${no} was cancelled.`, `আপনার অর্ডার #${no} বাতিল হয়েছে।`, { kind: "warning", link });
  return notify(userId, `Your order #${no} is now: ${en(status)}`, `আপনার অর্ডার #${no} এখন: ${bn(status)}`, { link });
}

export async function markRead(ids: string[]) {
  for (let i = 0; i < ids.length; i += 400) {
    const b = writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => b.update(doc(db, "notifications", id), { read: true }));
    await b.commit().catch(() => {});
  }
}

/* ---------- রিয়েল-টাইম: নতুন নোটিফিকেশন এলে সাথে সাথে ব্যাজ ও পপ-আপ ---------- */
export const NS = { unread: 0 };
let unsub: Unsubscribe | null = null, watching = "", first = true;

const paint = () => document.querySelectorAll<HTMLElement>("[data-nbadge]").forEach((b) => {
  b.textContent = NS.unread > 99 ? "99+" : String(NS.unread);
  b.classList.toggle("hidden", NS.unread === 0);
});

export function watchNotifications(onNew: (text: string, link: string) => void) {
  const uid = S.user?.uid || "";
  if (uid === watching) return;
  unsub?.(); unsub = null; watching = uid; NS.unread = 0; first = true; paint();
  if (!uid) return;
  unsub = onSnapshot(
    query(collection(db, "notifications"), where("userId", "==", uid), where("read", "==", false)),
    (snap) => {
      NS.unread = snap.size; paint();
      if (!first) snap.docChanges().forEach((c) => {
        if (c.type !== "added" || c.doc.metadata.hasPendingWrites) return;
        const d = c.doc.data();
        onNew(getLang() === "bn" && d.textBn ? d.textBn : d.text, d.link || "");
      });
      first = false;
    },
    () => {}
  );
}

export async function addRole(role: string) {
  await updateDoc(doc(db, "users", S.user!.uid), { roles: arrayUnion(role), updatedAt: serverTimestamp() });
  S.profile!.roles.push(role); refresh();
}
