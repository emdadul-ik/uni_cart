import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../../core/firebase";
import { S, refresh } from "../../core/state";

export type CartItem = { id: string; name: string; price: number; imageURL: string; sellerId: string; qty: number };
const KEY_PREFIX = "unicart_cart";
const MAX_DISTINCT_ITEMS = 15;
const MAX_ITEM_QTY = 20;
const cartKey = () => S.user ? `${KEY_PREFIX}:${S.user.uid}` : `${KEY_PREFIX}:guest`;
const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(id);
const validQty = (qty: unknown): qty is number =>
  Number.isInteger(qty) && Number(qty) > 0 && Number(qty) <= MAX_ITEM_QTY;
const safeImage = (value: unknown) =>
  typeof value === "string" && value.startsWith("https://") ? value : "";

export const getCart = (): CartItem[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(cartKey()) || "[]");
    if (!Array.isArray(value)) return [];
    const unique = new Map<string, CartItem>();
    for (const raw of value) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as Partial<CartItem>;
      if (!validId(item.id) || typeof item.name !== "string" ||
          typeof item.price !== "number" || !Number.isFinite(item.price) || item.price <= 0 ||
          typeof item.sellerId !== "string" || !validQty(item.qty)) continue;
      const existing = unique.get(item.id);
      if (existing) {
        existing.qty = Math.min(MAX_ITEM_QTY, existing.qty + item.qty);
        continue;
      }
      if (unique.size >= MAX_DISTINCT_ITEMS) continue;
      unique.set(item.id, {
        id: item.id,
        name: item.name.slice(0, 80),
        price: item.price,
        sellerId: item.sellerId,
        imageURL: safeImage(item.imageURL),
        qty: item.qty
      });
    }
    return [...unique.values()];
  } catch {
    return [];
  }
};

const pushCloud = (items: CartItem[]) => {
  if (S.user) {
    void setDoc(doc(db, "carts", S.user.uid), {
      items: items.map(({ id, qty }) => ({ productId: id, qty })),
      updatedAt: serverTimestamp()
    }).catch((error) => {
      console.warn("Cart cloud sync failed; local cart is preserved:", error);
    });
  }
};

const save = (items: CartItem[]) => {
  const normalized = items.filter((item) => validId(item.id) && validQty(item.qty)).slice(0, MAX_DISTINCT_ITEMS);
  localStorage.setItem(cartKey(), JSON.stringify(normalized));
  pushCloud(normalized);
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

    // Do not replace a cart that the user changed while the cloud request was running.
    const current = getCart();
    if (current.length) {
      pushCloud(current);
      return;
    }

    if (!snapshot.exists()) return;
    const remote = snapshot.data().items;
    if (!Array.isArray(remote)) return;

    const quantities = new Map<string, number>();
    for (const raw of remote) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as { id?: string; productId?: string; qty?: number };
      const id = item.productId || item.id || "";
      if (!validId(id) || !validQty(item.qty)) continue;
      quantities.set(id, Math.min(MAX_ITEM_QTY, (quantities.get(id) || 0) + item.qty));
    }

    const restored = await Promise.all([...quantities.entries()].slice(0, MAX_DISTINCT_ITEMS).map(async ([id, qty]) => {
      const productSnap = await getDoc(doc(db, "products", id)).catch(() => null);
      if (!productSnap?.exists()) return null;
      const product = productSnap.data();
      if (typeof product.name !== "string" ||
          typeof product.price !== "number" || !Number.isFinite(product.price) || product.price <= 0 ||
          typeof product.sellerId !== "string") return null;

      return {
        id,
        name: product.name.slice(0, 80),
        price: product.price,
        sellerId: product.sellerId,
        imageURL: safeImage(product.imageURL),
        qty
      } satisfies CartItem;
    }));

    if (S.user?.uid !== user.uid) { syncedFor = ""; return; }
    // A user may add an item while product details are loading. Their current cart wins.
    const latest = getCart();
    if (latest.length) {
      pushCloud(latest);
      return;
    }
    const clean = restored.filter((item): item is CartItem => !!item);
    localStorage.setItem(cartKey(), JSON.stringify(clean));
    if (clean.length !== quantities.size) pushCloud(clean);
    refresh();
  } catch (error) {
    syncedFor = "";
    console.warn("Cart sync could not complete; retry will remain available:", error);
  }
}

export const cartCount = () => getCart().reduce((count, item) => count + item.qty, 0);

export function addToCart(product: { id: string; name: string; price: number; imageURL: string; sellerId: string }): boolean {
  if (!validId(product.id) || typeof product.name !== "string" ||
      typeof product.price !== "number" || !Number.isFinite(product.price) || product.price <= 0 ||
      typeof product.sellerId !== "string") return false;
  const items = getCart();
  const found = items.find((item) => item.id === product.id);
  if (found) {
    if (found.qty >= MAX_ITEM_QTY) return false;
    found.qty++;
  } else {
    if (items.length >= MAX_DISTINCT_ITEMS) return false;
    items.push({
      ...product,
      name: product.name.slice(0, 80),
      imageURL: safeImage(product.imageURL),
      qty: 1
    });
  }
  save(items);
  return true;
}

export function changeQty(id: string, delta: number) {
  if (!validId(id) || !Number.isInteger(delta) || delta === 0) return;
  const items = getCart();
  const found = items.find((item) => item.id === id);
  if (!found) return;
  const nextQty = Math.max(0, Math.min(MAX_ITEM_QTY, found.qty + delta));
  save(items.map((item) => item.id === id ? { ...item, qty: nextQty } : item).filter((item) => item.qty > 0));
}

export function updateCartDetails(
  products: Array<Pick<CartItem, "id" | "name" | "price" | "imageURL" | "sellerId">>
) {
  const latest = new Map(products.filter((product) => validId(product.id)).map((product) => [product.id, product]));
  const current = getCart();
  save(current.map((item) => {
    const product = latest.get(item.id);
    if (!product || typeof product.name !== "string" ||
        typeof product.price !== "number" || !Number.isFinite(product.price) || product.price <= 0 ||
        typeof product.sellerId !== "string") return item;
    return {
      ...item,
      name: product.name.slice(0, 80),
      price: product.price,
      imageURL: safeImage(product.imageURL),
      sellerId: product.sellerId
    };
  }));
}

export const clearCart = () => save([]);
