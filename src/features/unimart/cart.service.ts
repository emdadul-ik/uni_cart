import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../../core/firebase";
import { S, refresh } from "../../core/state";
export type CartItem = { id: string; name: string; price: number; imageURL: string; sellerId: string; qty: number };
const K = "unicart_cart";

export const getCart = (): CartItem[] => { try { return JSON.parse(localStorage.getItem(K) || "[]"); } catch { return []; } };

const pushCloud = (c: CartItem[]) => { if (S.user) setDoc(doc(db, "carts", S.user.uid), { items: c, updatedAt: serverTimestamp() }).catch(() => {}); };
const save = (c: CartItem[]) => { localStorage.setItem(K, JSON.stringify(c)); pushCloud(c); refresh(); };
let syncedFor = "";

export async function syncCart() {
  const u = S.user; if (!u || syncedFor === u.uid) return; syncedFor = u.uid;
  try {
    const s = await getDoc(doc(db, "carts", u.uid)), local = getCart();
    if (!local.length && s.exists()) localStorage.setItem(K, JSON.stringify(s.data().items || [])); else if (local.length) pushCloud(local);
  } catch {  }
}
export const cartCount = () => getCart().reduce((n, i) => n + i.qty, 0);

export function addToCart(p: { id: string; name: string; price: number; imageURL: string; sellerId: string }) {
  const c = getCart(), f = c.find((i) => i.id === p.id);
  if (f) f.qty++; else c.push({ id: p.id, name: p.name, price: p.price, imageURL: p.imageURL, sellerId: p.sellerId, qty: 1 });
  save(c);
}
export function changeQty(id: string, d: number) { save(getCart().map((i) => (i.id === id ? { ...i, qty: i.qty + d } : i)).filter((i) => i.qty > 0)); }
export const clearCart = () => save([]);
