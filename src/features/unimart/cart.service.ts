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
      !!item && typeof item.id === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(item.id) &&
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
      items: items.map(({ id, qty }) => ({ productId: id, qty })),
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
  if (!user) { syncedFor = ""; return; }
  if (syncedFor === user.uid) return;
  syncedFor = user.uid;

  try {
    const snapshot = await getDoc(doc(db, "carts", user.uid));
    if (S.user?.uid !== user.uid) { syncedFor = ""; return; }

    const local = getCart();
    if (!local.length && snapshot.exists()) {
      const remote = snapshot.data().items;
      if (Array.isArray(remote)) {
        const restored = await Promise.all(remote.slice(0, 15).map(async (raw: unknown) => {
          if (!raw || typeof raw !== "object") return null;
          const item = raw as { id?: string; productId?: string; qty?: number };
          const id = item.productId || item.id || "";
          if (!/^[A-Za-z0-9_-]{1,160}$/.test(id) ||
              !Number.isInteger(item.qty) || (item.qty || 0) < 1 || (item.qty || 0) > 20) return null;

          const productSnap = await getDoc(doc(db, "products", id));
          if (!productSnap.exists()) return null;
          const product = productSnap.data();
          if (typeof product.name !== "string" ||
              typeof product.price !== "number" ||
              typeof product.sellerId !== "string") return null;

          return {
            id,
            name: product.name,
            price: product.price,
            sellerId: product.sellerId,
            imageURL: typeof product.imageURL === "string" && product.imageURL.startsWith("https://")
              ? product.imageURL : "",
            qty: item.qty
          } as CartItem;
        }));
        if (S.user?.uid !== user.uid) return;
        localStorage.setItem(cartKey(), JSON.stringify(restored.filter((item): item is CartItem => !!item)));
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
    items.push({
      ...product,
      imageURL: product.imageURL.startsWith("https://") ? product.imageURL : "",
      qty: 1
    });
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

export function updateCartDetails(
  products: Array<Pick<CartItem, "id" | "name" | "price" | "imageURL" | "sellerId">>
) {
  const latest = new Map(products.map((product) => [product.id, product]));
  const current = getCart();
  save(current.map((item) => {
    const product = latest.get(item.id);
    if (!product) return item;
    return {
      ...item,
      name: product.name,
      price: product.price,
      imageURL: product.imageURL.startsWith("https://") ? product.imageURL : "",
      sellerId: product.sellerId
    };
  }));
}

export const clearCart = () => save([]);
