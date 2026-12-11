import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../../core/firebase";
import { S, refresh } from "../../core/state";

export type CartItem = { id: string; name: string; price: number; imageURL: string; sellerId: string; qty: number };
const KEY_PREFIX = "unicart_cart";
const cartKey = () => S.user ? `${KEY_PREFIX}:${S.user.uid}` : `${KEY_PREFIX}:guest`;

export const getCart = (): CartItem[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(cartKey()) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is CartItem =>
      !!item && typeof item.id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(item.id) &&
      typeof item.name === "string" &&
      typeof item.price === "number" && Number.isFinite(item.price) &&
      typeof item.sellerId === "string" &&
      Number.isInteger(item.qty) && item.qty > 0 && item.qty <= 20 &&
      typeof item.imageURL === "string"
    );
  } catch {
    return [];
  }
};

const pushCloud = (items: CartItem[]) => {
  if (S.user) {
    void setDoc(doc(db, "carts", S.user.uid), {
      items,
      updatedAt: serverTimestamp()
    }).catch(() => {});
  }
};

const save = (items: CartItem[]) => {
  localStorage.setItem(cartKey(), JSON.stringify(items));
  pushCloud(items);
  refresh();
};

let syncedFor = "";

export async function syncCart() {
  const user = S.user;
  if (!user || syncedFor === user.uid) return;
  syncedFor = user.uid;

  try {
    const snapshot = await getDoc(doc(db, "carts", user.uid));
    if (S.user?.uid !== user.uid) return;

    const local = getCart();
    if (!local.length && snapshot.exists()) {
      const remote = snapshot.data().items;
      if (Array.isArray(remote)) {
        const safe = remote.filter((item: unknown): item is CartItem =>
          !!item && typeof item === "object" &&
          typeof (item as CartItem).id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test((item as CartItem).id) &&
          typeof (item as CartItem).name === "string" &&
          typeof (item as CartItem).price === "number" &&
          typeof (item as CartItem).sellerId === "string" &&
          Number.isInteger((item as CartItem).qty) &&
          (item as CartItem).qty > 0 && (item as CartItem).qty <= 20 &&
          typeof (item as CartItem).imageURL === "string"
        );
        localStorage.setItem(cartKey(), JSON.stringify(safe));
      }
    } else if (local.length) {
      pushCloud(local);
    }
  } catch {
    syncedFor = "";
  }
}

export const cartCount = () => getCart().reduce((count, item) => count + item.qty, 0);

export function addToCart(product: { id: string; name: string; price: number; imageURL: string; sellerId: string }): boolean {
  const items = getCart();
  const found = items.find((item) => item.id === product.id);
  if (found) {
    if (found.qty < 20) found.qty++;
  } else {
    if (items.length >= 15) return false;
    items.push({ ...product, qty: 1 });
  }
  save(items);
  return true;
}

export function changeQty(id: string, delta: number) {
  if (!Number.isInteger(delta)) return;
  save(getCart()
    .map((item) => item.id === id
      ? { ...item, qty: Math.max(0, Math.min(20, item.qty + delta)) }
      : item)
    .filter((item) => item.qty > 0));
}

export const clearCart = () => save([]);
