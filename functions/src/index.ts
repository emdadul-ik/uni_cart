import { createHash } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { reserveStock } from "./inventory.js";
import { parseCheckoutPayload, type CheckoutPayload } from "./validation.js";

initializeApp();

const db = getFirestore();

function fingerprint(payload: CheckoutPayload): string {
  const normalized = {
    items: [...payload.items]
      .sort((a, b) => a.productId.localeCompare(b.productId))
      .map(({ productId, qty, expectedPrice }) => ({ productId, qty, expectedPrice })),
    deliveryAddress: payload.deliveryAddress,
    phone: payload.phone
  };
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export const createCheckout = onCall(
  {
    region: "asia-south1",
    maxInstances: 5,
    enforceAppCheck: false
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Please sign in before checkout.");
    }

    let payload: CheckoutPayload;
    try {
      payload = parseCheckoutPayload(request.data);
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid_checkout_payload";
      throw new HttpsError("invalid-argument", message);
    }

    const profileRef = db.collection("users").doc(uid);
    const checkoutRef = db.collection("checkoutRequests").doc(`${uid}_${payload.checkoutId}`);
    const productRefs = payload.items.map((item) => db.collection("products").doc(item.productId));
    const orderRefs = payload.items.map(() => db.collection("orders").doc());
    const requestFingerprint = fingerprint(payload);

    return db.runTransaction(async (transaction) => {
      const [profileSnapshot, checkoutSnapshot] = await Promise.all([
        transaction.get(profileRef),
        transaction.get(checkoutRef)
      ]);

      if (!profileSnapshot.exists || profileSnapshot.get("suspended") === true) {
        throw new HttpsError("permission-denied", "This account is not allowed to place orders.");
      }

      const fullName = profileSnapshot.get("fullName");
      const roles = profileSnapshot.get("roles");
      if (typeof fullName !== "string" || !fullName.trim() ||
          !Array.isArray(roles) || !roles.includes("customer")) {
        throw new HttpsError("failed-precondition", "Your account profile is incomplete.");
      }

      // Repeated calls with the same checkout ID return the original result.
      if (checkoutSnapshot.exists) {
        if (checkoutSnapshot.get("fingerprint") !== requestFingerprint) {
          throw new HttpsError("already-exists", "This checkout ID has already been used.");
        }
        return {
          orderIds: checkoutSnapshot.get("orderIds") as string[],
          totalAmount: checkoutSnapshot.get("totalAmount") as number,
          replayed: true
        };
      }

      const productSnapshots = await Promise.all(
        productRefs.map((productRef) => transaction.get(productRef))
      );

      const sellerIds = [...new Set(productSnapshots
        .filter((snapshot) => snapshot.exists)
        .map((snapshot) => snapshot.get("sellerId"))
        .filter((sellerId): sellerId is string => typeof sellerId === "string"))];
      const sellerRefs = sellerIds.map((sellerId) => db.collection("users").doc(sellerId));
      const sellerSnapshots = await Promise.all(
        sellerRefs.map((sellerRef) => transaction.get(sellerRef))
      );
      const sellers = new Map(sellerIds.map((sellerId, index) => [
        sellerId,
        sellerSnapshots[index]
      ]));

      let totalAmount = 0;
      const verified: Array<{
        productId: string;
        sellerId: string;
        name: string;
        price: number;
        qty: number;
        stockQty: number;
        remainingStock: number;
        available: boolean;
      }> = [];

      for (let index = 0; index < payload.items.length; index++) {
        const item = payload.items[index];
        const snapshot = productSnapshots[index];

        if (!snapshot.exists) {
          throw new HttpsError("not-found", `Product ${item.productId} is no longer available.`);
        }

        const product = snapshot.data()!;
        const stockQty = product.stockQty;
        const price = product.price;

        if (product.available !== true || typeof price !== "number" ||
            !Number.isFinite(price) || price <= 0 ||
            typeof product.sellerId !== "string" ||
            typeof product.name !== "string") {
          throw new HttpsError("failed-precondition", "A product needs valid price, availability and seller information before checkout.");
        }

        let reservation: ReturnType<typeof reserveStock>;
        try {
          reservation = reserveStock(stockQty, item.qty);
        } catch (error) {
          const reason = error instanceof Error ? error.message : "invalid_stock_quantity";
          if (reason === "insufficient_stock") {
            throw new HttpsError("resource-exhausted", `Not enough stock for ${product.name}.`);
          }
          throw new HttpsError("failed-precondition", `Inventory for ${product.name} is invalid.`);
        }

        if (product.sellerId === uid) {
          throw new HttpsError("permission-denied", "You cannot purchase your own product.");
        }

        const sellerSnapshot = sellers.get(product.sellerId);
        const sellerRoles = sellerSnapshot?.get("roles");
        if (!sellerSnapshot?.exists || sellerSnapshot.get("suspended") === true ||
            !Array.isArray(sellerRoles) || !sellerRoles.includes("seller")) {
          throw new HttpsError("failed-precondition", "This seller is not currently approved to sell.");
        }

        if (price !== item.expectedPrice) {
          throw new HttpsError("failed-precondition", `The price of ${product.name} changed. Review your cart and try again.`);
        }

        totalAmount += price * item.qty;
        if (!Number.isFinite(totalAmount) || totalAmount > Number.MAX_SAFE_INTEGER) {
          throw new HttpsError("invalid-argument", "The checkout total is too large.");
        }

        verified.push({
          productId: item.productId,
          sellerId: product.sellerId,
          name: product.name,
          price,
          qty: item.qty,
          stockQty,
          remainingStock: reservation.remainingStock,
          available: reservation.available
        });
      }

      for (let index = 0; index < verified.length; index++) {
        const item = verified[index];
        const orderRef = orderRefs[index];
        transaction.update(productRefs[index], {
          stockQty: item.remainingStock,
          available: item.available,
          updatedAt: FieldValue.serverTimestamp()
        });

        transaction.create(orderRef, {
          customerId: uid,
          customerName: fullName.trim(),
          sellerId: item.sellerId,
          items: [{
            productId: item.productId,
            name: item.name,
            price: item.price,
            qty: item.qty
          }],
          totalAmount: item.price * item.qty,
          deliveryAddress: payload.deliveryAddress,
          phone: payload.phone,
          status: "placed",
          createdAt: FieldValue.serverTimestamp()
        });
      }

      const orderIds = orderRefs.map((orderRef) => orderRef.id);
      transaction.create(checkoutRef, {
        uid,
        fingerprint: requestFingerprint,
        orderIds,
        totalAmount,
        createdAt: FieldValue.serverTimestamp()
      });

      return { orderIds, totalAmount, replayed: false };
    });
  }
);
