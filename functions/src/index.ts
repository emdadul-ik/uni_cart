import { createHash } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { reserveStock, restoreStock } from "./inventory.js";
import { parseCheckoutPayload, type CheckoutPayload } from "./validation.js";

initializeApp();

const db = getFirestore();
const enforceCallableAppCheck = process.env.ENFORCE_APP_CHECK === "true";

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
    enforceAppCheck: enforceCallableAppCheck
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
        imageURL: string;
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

        if (typeof price !== "number" || !Number.isFinite(price) || price <= 0 ||
            typeof product.sellerId !== "string" ||
            typeof product.name !== "string") {
          throw new HttpsError("failed-precondition", "A product needs valid price and seller information before checkout.");
        }

        // Check the numeric stock before the availability flag. A concurrent
        // checkout may have just reduced the final unit to zero and marked the
        // product unavailable; report that as an inventory exhaustion, not as
        // a generic product precondition failure.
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
        if (product.available !== true) {
          throw new HttpsError("failed-precondition", `${product.name} is currently unavailable.`);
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
          imageURL: typeof product.imageURL === "string" ? product.imageURL : "",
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
            imageURL: item.imageURL,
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


// Notifications are generated by trusted Firestore triggers. Clients may only
// mark their own notification as read; they cannot choose recipients or text.
type NotificationSource =
  | "order" | "task" | "taskApplication" | "delivery"
  | "review" | "report" | "roleRequest";

async function sendNotification(args: {
  userId: unknown;
  actorId: unknown;
  sourceType: NotificationSource;
  sourceId: string;
  eventKey: string;
  text: string;
  textBn: string;
}) {
  if (typeof args.userId !== "string" || !args.userId ||
      typeof args.actorId !== "string" || !args.actorId ||
      args.sourceId.includes("/") || args.eventKey.includes("/")) return;

  const docId = createHash("sha256")
    .update([args.sourceType, args.sourceId, args.userId, args.eventKey].join("|"))
    .digest("hex");
  const ref = db.collection("notifications").doc(docId);

  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(ref);
    if (current.exists) return;

    transaction.create(ref, {
      userId: args.userId,
      actorId: args.actorId,
      sourceType: args.sourceType,
      sourceId: args.sourceId,
      eventKey: args.eventKey,
      text: args.text.slice(0, 500),
      textBn: args.textBn.slice(0, 500),
      read: false,
      createdAt: FieldValue.serverTimestamp()
    });
  });
}

const STATUS_EN: Record<string, string> = {
  confirmed: "confirmed", preparing: "being prepared", out: "out for delivery",
  delivered: "delivered", cancelled: "cancelled", assigned: "assigned",
  in_progress: "in progress", completed: "completed",
  pickup_confirmed: "pickup confirmed", picked_up: "picked up",
  in_transit: "in transit", out_for_delivery: "out for delivery"
};

const STATUS_BN: Record<string, string> = {
  confirmed: "নিশ্চিত হয়েছে", preparing: "প্রস্তুত হচ্ছে", out: "ডেলিভারির পথে",
  delivered: "পৌঁছে গেছে", cancelled: "বাতিল হয়েছে", assigned: "নির্ধারিত হয়েছে",
  in_progress: "কাজ শুরু হয়েছে", completed: "সম্পন্ন হয়েছে",
  pickup_confirmed: "পিকআপ নিশ্চিত হয়েছে", picked_up: "পার্সেল সংগ্রহ করা হয়েছে",
  in_transit: "পথে রয়েছে", out_for_delivery: "ডেলিভারির জন্য বের হয়েছে"
};

export const notifySellerOfNewOrder = onDocumentCreated(
  { document: "orders/{orderId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const order = event.data?.data();
    if (!order) return;
    await sendNotification({
      userId: order.sellerId,
      actorId: order.customerId,
      sourceType: "order",
      sourceId: event.params.orderId,
      eventKey: "placed",
      text: `You received a new order from ${String(order.customerName || "a customer")}.`,
      textBn: `${String(order.customerName || "একজন ক্রেতা")} আপনার কাছে নতুন অর্ডার করেছেন।`
    });
  }
);

export const notifyCustomerOfOrderUpdate = onDocumentUpdated(
  { document: "orders/{orderId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after || before.status === after.status) return;

    const status = String(after.status || "");
    await sendNotification({
      userId: after.customerId,
      actorId: after.updatedBy || after.sellerId,
      sourceType: "order",
      sourceId: event.params.orderId,
      eventKey: status,
      text: `Your order is now: ${STATUS_EN[status] || status.replace(/_/g, " ")}.`,
      textBn: `আপনার অর্ডারের অবস্থা: ${STATUS_BN[status] || status}।`
    });
  }
);

export const notifyTaskApplicant = onDocumentCreated(
  { document: "taskApplications/{applicationId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const application = event.data?.data();
    if (!application || application.status !== "pending") return;
    await sendNotification({
      userId: application.customerId,
      actorId: application.providerId,
      sourceType: "taskApplication",
      sourceId: event.params.applicationId,
      eventKey: "pending",
      text: `A student applied for your task "${String(application.taskTitle || "task")}".`,
      textBn: `আপনার "${String(application.taskTitle || "টাস্ক")}" কাজে একজন শিক্ষার্থী আবেদন করেছেন।`
    });
  }
);

export const notifyTaskParticipants = onDocumentUpdated(
  { document: "tasks/{taskId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;

    const providerChanged = before.providerId !== after.providerId &&
      typeof after.providerId === "string";
    const statusChanged = before.status !== after.status;
    if (!providerChanged && !statusChanged) return;

    const status = String(after.status || "");
    const actorId = String(after.updatedBy || after.customerId || "system");
    let recipient: unknown;
    if (providerChanged) {
      recipient = after.providerId;
    } else if (actorId === after.providerId) {
      recipient = after.customerId;
    } else {
      recipient = after.providerId || null;
    }
    if (!recipient) return;

    await sendNotification({
      userId: recipient,
      actorId,
      sourceType: "task",
      sourceId: event.params.taskId,
      eventKey: status,
      text: `Task "${String(after.title || "task")}" is now: ${STATUS_EN[status] || status}.`,
      textBn: `"${String(after.title || "টাস্ক")}" কাজের অবস্থা: ${STATUS_BN[status] || status}।`
    });
  }
);

export const notifyDeliveryCustomer = onDocumentUpdated(
  { document: "deliveries/{deliveryId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after || before.status === after.status) return;

    const status = String(after.status || "");
    await sendNotification({
      userId: after.customerId,
      actorId: after.updatedBy || after.deliveryPartnerId || "system",
      sourceType: "delivery",
      sourceId: event.params.deliveryId,
      eventKey: status,
      text: `Your parcel is now: ${STATUS_EN[status] || status}.`,
      textBn: `আপনার পার্সেলের অবস্থা: ${STATUS_BN[status] || status}।`
    });
  }
);

export const notifySellerOfReview = onDocumentCreated(
  { document: "reviews/{reviewId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const review = event.data?.data();
    if (!review) return;
    await sendNotification({
      userId: review.sellerId,
      actorId: review.reviewerId,
      sourceType: "review",
      sourceId: event.params.reviewId,
      eventKey: "created",
      text: "A buyer left a review on your product.",
      textBn: "একজন ক্রেতা আপনার পণ্যে রিভিউ দিয়েছেন।"
    });
  }
);

export const notifyAdminsOfReport = onDocumentCreated(
  { document: "reports/{reportId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const report = event.data?.data();
    if (!report) return;
    const admins = await db.collection("users")
      .where("roles", "array-contains", "admin")
      .get();
    await Promise.all(admins.docs
      .filter((admin) => admin.data().suspended !== true)
      .map((admin) => sendNotification({
      userId: admin.id,
      actorId: report.reporterId,
      sourceType: "report",
      sourceId: event.params.reportId,
      eventKey: "opened",
      text: `A product report was submitted for "${String(report.productName || "a product")}".`,
      textBn: `"${String(report.productName || "একটি পণ্য")}" নিয়ে নতুন রিপোর্ট জমা হয়েছে।`
    })));
  }
);

export const notifyUsersOfReportDecision = onDocumentUpdated(
  { document: "reports/{reportId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after || before.status === after.status) return;
    if (!["dismissed", "warned", "removed"].includes(String(after.status))) return;

    const status = String(after.status);
    const productName = String(after.productName || "your product");
    const reporterText = status === "dismissed"
      ? "Your product report was reviewed. No action was needed."
      : status === "warned"
        ? "Your product report was reviewed and the seller was warned."
        : "Your product report was reviewed and the product was removed.";
    const reporterTextBn = status === "dismissed"
      ? "আপনার পণ্যের রিপোর্ট পর্যালোচনা করা হয়েছে। কোনো ব্যবস্থা প্রয়োজন হয়নি।"
      : status === "warned"
        ? "আপনার রিপোর্ট পর্যালোচনা করে সেলারকে সতর্ক করা হয়েছে।"
        : "আপনার রিপোর্ট পর্যালোচনা করে পণ্যটি সরানো হয়েছে।";

    await sendNotification({
      userId: after.reporterId,
      actorId: after.updatedBy || "system",
      sourceType: "report",
      sourceId: event.params.reportId,
      eventKey: status,
      text: reporterText,
      textBn: reporterTextBn
    });

    if (status === "warned" || status === "removed") {
      await sendNotification({
        userId: after.sellerId,
        actorId: after.updatedBy || "system",
        sourceType: "report",
        sourceId: event.params.reportId,
        eventKey: status,
        text: status === "warned"
          ? `A report about your product "${productName}" was reviewed. Please follow marketplace rules.`
          : `Your product "${productName}" was removed after a report.`,
        textBn: status === "warned"
          ? `আপনার "${productName}" পণ্য নিয়ে রিপোর্ট পর্যালোচনা করা হয়েছে। অনুগ্রহ করে নিয়ম মেনে চলুন।`
          : `রিপোর্টের পর আপনার "${productName}" পণ্যটি সরানো হয়েছে।`
      });
    }
  }
);

export const notifyUserOfRoleDecision = onDocumentUpdated(
  { document: "roleRequests/{requestId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after || before.status === after.status ||
        !["approved", "rejected"].includes(String(after.status))) return;

    const approved = after.status === "approved";
    await sendNotification({
      userId: after.uid,
      actorId: after.reviewedBy || "system",
      sourceType: "roleRequest",
      sourceId: event.params.requestId,
      eventKey: String(after.status),
      text: approved
        ? `Your request for the ${String(after.role).replace(/_/g, " ")} role was approved.`
        : `Your request for the ${String(after.role).replace(/_/g, " ")} role was rejected.`,
      textBn: approved
        ? `${String(after.role)} রোলের জন্য আপনার আবেদন অনুমোদিত হয়েছে।`
        : `${String(after.role)} রোলের জন্য আপনার আবেদন বাতিল হয়েছে।`
    });
  }
);


type PendingWrite = {
  ref: DocumentReference;
  patch: Record<string, unknown>;
};

async function collectMatchingDocuments(
  collectionName: string,
  field: string,
  uid: string,
  writes: Map<string, PendingWrite>,
  patchFor: (data: Record<string, unknown>) => Record<string, unknown>
) {
  const snapshot = await db.collection(collectionName).where(field, "==", uid).get();
  for (const document of snapshot.docs) {
    const current = writes.get(document.ref.path);
    const patch = patchFor(document.data());
    writes.set(document.ref.path, {
      ref: document.ref,
      patch: { ...(current?.patch || {}), ...patch }
    });
  }
  return snapshot.size;
}

function ownedStoragePath(
  downloadUrl: unknown,
  folder: "products" | "profiles",
  uid: string
): string | null {
  if (typeof downloadUrl !== "string" ||
      !downloadUrl.startsWith("https://firebasestorage.googleapis.com/")) return null;

  try {
    const parsed = new URL(downloadUrl);
    const objectMarker = parsed.pathname.indexOf("/o/");
    if (objectMarker < 0) return null;
    const objectPath = decodeURIComponent(parsed.pathname.slice(objectMarker + 3));
    return objectPath.startsWith(`${folder}/${uid}/`) ? objectPath : null;
  } catch {
    return null;
  }
}

async function collectDeleteDocuments(
  collectionName: string,
  field: string,
  uid: string,
  deletes: Map<string, DocumentReference>
) {
  const snapshot = await db.collection(collectionName).where(field, "==", uid).get();
  for (const document of snapshot.docs) deletes.set(document.ref.path, document.ref);
  return snapshot.size;
}

export const deleteUserAccount = onCall(
  { region: "asia-south1", maxInstances: 2, enforceAppCheck: enforceCallableAppCheck },
  async (request) => {
    const adminUid = request.auth?.uid;
    if (!adminUid) throw new HttpsError("unauthenticated", "Sign in as an administrator.");

    const targetUid = request.data?.uid;
    if (typeof targetUid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(targetUid)) {
      throw new HttpsError("invalid-argument", "A valid user ID is required.");
    }
    if (targetUid === adminUid) {
      throw new HttpsError("failed-precondition", "You cannot delete your own administrator account.");
    }

    const adminRef = db.collection("users").doc(adminUid);
    const adminSnapshot = await adminRef.get();
    const adminRoles = adminSnapshot.get("roles");
    if (!adminSnapshot.exists || adminSnapshot.get("suspended") === true ||
        !Array.isArray(adminRoles) || !adminRoles.includes("admin")) {
      throw new HttpsError("permission-denied", "Administrator access is required.");
    }

    const targetRef = db.collection("users").doc(targetUid);
    const targetSnapshot = await targetRef.get();
    const targetRoles = targetSnapshot.get("roles");
    if (Array.isArray(targetRoles) && targetRoles.includes("admin")) {
      throw new HttpsError("failed-precondition", "Administrator accounts cannot be deleted from this screen.");
    }

    // Suspend first. If cleanup fails, the account remains blocked and an admin
    // can safely retry this operation.
    if (targetSnapshot.exists) {
      await targetRef.set({
        suspended: true,
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
    }

    const writes = new Map<string, PendingWrite>();
    const deletes = new Map<string, DocumentReference>();
    const deletedReference = `deleted_${targetUid}`;

    // Delete known owned objects individually before anonymizing their URLs.
    // This avoids a prefix-list operation that can stall on some Storage emulators.
    // If an image deletion fails, the profile remains suspended and all source
    // URLs remain available so an administrator can safely retry.
    const ownedProducts = await db.collection("products")
      .where("sellerId", "==", targetUid).get();
    const imagePaths = new Set<string>();
    const profileImagePath = ownedStoragePath(
      targetSnapshot.get("photoURL"), "profiles", targetUid
    );
    if (profileImagePath) imagePaths.add(profileImagePath);
    for (const product of ownedProducts.docs) {
      const imagePath = ownedStoragePath(product.get("imageURL"), "products", targetUid);
      if (imagePath) imagePaths.add(imagePath);
    }

    const bucket = getStorage().bucket();
    const paths = [...imagePaths];
    for (let index = 0; index < paths.length; index += 20) {
      try {
        await Promise.all(paths.slice(index, index + 20).map((objectPath) =>
          bucket.file(objectPath).delete({ ignoreNotFound: true })
        ));
      } catch (error) {
        throw new HttpsError(
          "internal",
          "Could not remove owned images. The account is suspended and deletion can be retried.",
          error
        );
      }
    }

    const productCount = ownedProducts.size;
    for (const product of ownedProducts.docs) {
      writes.set(product.ref.path, {
        ref: product.ref,
        patch: {
          sellerId: deletedReference,
          sellerName: "Former seller",
          imageURL: "",
          available: false,
          stockQty: 0,
          archived: true,
          updatedAt: FieldValue.serverTimestamp()
        }
      });
    }

    await collectMatchingDocuments("orders", "customerId", targetUid, writes, () => ({
      customerId: deletedReference,
      customerName: "Deleted user",
      deliveryAddress: "Removed for privacy",
      phone: ""
    }));
    await collectMatchingDocuments("orders", "sellerId", targetUid, writes, () => ({
      sellerId: deletedReference
    }));

    await collectMatchingDocuments("tasks", "customerId", targetUid, writes, (task) => ({
      customerId: deletedReference,
      customerName: "Deleted user",
      providerId: null,
      providerName: FieldValue.delete(),
      status: ["open", "assigned", "in_progress"].includes(String(task.status))
        ? "cancelled" : task.status,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: "system"
    }));
    await collectMatchingDocuments("tasks", "providerId", targetUid, writes, (task) => ({
      providerId: null,
      providerName: FieldValue.delete(),
      status: ["assigned", "in_progress"].includes(String(task.status))
        ? "cancelled" : task.status,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: "system"
    }));

    await collectMatchingDocuments("deliveries", "customerId", targetUid, writes, () => ({
      customerId: deletedReference,
      status: "cancelled",
      partnerVisible: false,
      updatedBy: "system",
      statusHistory: FieldValue.arrayUnion({ status: "cancelled", at: Date.now() })
    }));
    await collectMatchingDocuments("deliveries", "deliveryPartnerId", targetUid, writes, () => ({
      deliveryPartnerId: null,
      partnerVisible: false,
      status: "cancelled",
      updatedBy: "system",
      statusHistory: FieldValue.arrayUnion({ status: "cancelled", at: Date.now() })
    }));

    const reviewCount = await collectDeleteDocuments("reviews", "reviewerId", targetUid, deletes);
    const reportCount = await collectDeleteDocuments("reports", "reporterId", targetUid, deletes);
    await collectMatchingDocuments("reports", "sellerId", targetUid, writes, () => ({
      sellerId: deletedReference,
      sellerName: "Former seller"
    }));
    await collectDeleteDocuments("taskApplications", "providerId", targetUid, deletes);
    await collectDeleteDocuments("taskApplications", "customerId", targetUid, deletes);
    await collectDeleteDocuments("roleRequests", "uid", targetUid, deletes);
    await collectDeleteDocuments("deliveryPrivate", "customerId", targetUid, deletes);
    await collectDeleteDocuments("notifications", "userId", targetUid, deletes);
    await collectMatchingDocuments("notifications", "actorId", targetUid, writes, () => ({
      actorId: "deleted"
    }));

    // Use bounded write batches instead of BulkWriter/recursiveDelete. This
    // keeps account cleanup deterministic in the Firestore emulator and lets
    // retries resume safely after the profile has been suspended.
    let batch = db.batch();
    let pendingWrites = 0;
    const flushBatch = async () => {
      if (pendingWrites === 0) return;
      await batch.commit();
      batch = db.batch();
      pendingWrites = 0;
    };
    for (const write of writes.values()) {
      batch.update(write.ref, write.patch);
      pendingWrites++;
      if (pendingWrites >= 450) await flushBatch();
    }
    for (const ref of deletes.values()) {
      batch.delete(ref);
      pendingWrites++;
      if (pendingWrites >= 450) await flushBatch();
    }
    batch.delete(db.collection("carts").doc(targetUid));
    pendingWrites++;
    await flushBatch();

    try {
      await getAuth().deleteUser(targetUid);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "auth/user-not-found") throw error;
    }

    // The user's known related records were cleaned up above. Remove the
    // remaining profile document directly; avoid recursive collection scans.
    if (targetSnapshot.exists) await targetRef.delete();

    return {
      deleted: true,
      deactivatedProducts: productCount,
      deletedReviews: reviewCount,
      deletedReports: reportCount
    };
  }
);


export const deleteSellerProduct = onCall(
  { region: "asia-south1", maxInstances: 3, enforceAppCheck: enforceCallableAppCheck },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in before managing products.");

    const productId = request.data?.productId;
    if (typeof productId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(productId)) {
      throw new HttpsError("invalid-argument", "A valid product ID is required.");
    }

    const productRef = db.collection("products").doc(productId);
    const outcome = await db.runTransaction(async (transaction) => {
      const profileRef = db.collection("users").doc(uid);
      const [profileSnapshot, productSnapshot] = await Promise.all([
        transaction.get(profileRef),
        transaction.get(productRef)
      ]);
      const roles = profileSnapshot.get("roles");
      if (!profileSnapshot.exists || profileSnapshot.get("suspended") === true ||
          !Array.isArray(roles) || !roles.includes("seller")) {
        throw new HttpsError("permission-denied", "Approved seller access is required.");
      }
      if (!productSnapshot.exists) {
        return { deleted: true, archived: false, imageURL: "" };
      }
      if (productSnapshot.get("sellerId") !== uid) {
        throw new HttpsError("permission-denied", "You can only manage your own products.");
      }

      const sellerOrders = await transaction.get(
        db.collection("orders").where("sellerId", "==", uid)
      );
      const hasOrderHistory = sellerOrders.docs.some((order) => {
        const items = order.get("items");
        return Array.isArray(items) && items.some((item) =>
          item && typeof item === "object" &&
          (item as { productId?: unknown }).productId === productId
        );
      });

      if (hasOrderHistory) {
        transaction.update(productRef, {
          stockQty: 0,
          available: false,
          archived: true,
          updatedAt: FieldValue.serverTimestamp()
        });
        return { deleted: false, archived: true, imageURL: "" };
      }

      const imageURL = productSnapshot.get("imageURL");
      transaction.delete(productRef);
      return { deleted: true, archived: false, imageURL: typeof imageURL === "string" ? imageURL : "" };
    });

    if (outcome.archived) {
      return { deleted: false, archived: true, imageDeleted: false };
    }

    if (!outcome.imageURL.startsWith("https://firebasestorage.googleapis.com/")) {
      return { deleted: true, archived: false, imageDeleted: true };
    }

    try {
      const parsed = new URL(outcome.imageURL);
      const objectMarker = parsed.pathname.indexOf("/o/");
      if (objectMarker < 0) return { deleted: true, archived: false, imageDeleted: false };
      const objectPath = decodeURIComponent(parsed.pathname.slice(objectMarker + 3));
      if (!objectPath.startsWith(`products/${uid}/`)) {
        return { deleted: true, archived: false, imageDeleted: false };
      }
      await getStorage().bucket().file(objectPath).delete({ ignoreNotFound: true });
      return { deleted: true, archived: false, imageDeleted: true };
    } catch (error) {
      console.error("Seller product was deleted but its image cleanup failed:", error);
      return { deleted: true, archived: false, imageDeleted: false };
    }
  }
);


export const adminDeleteProduct = onCall(
  { region: "asia-south1", maxInstances: 3, enforceAppCheck: enforceCallableAppCheck },
  async (request) => {
    const adminUid = request.auth?.uid;
    if (!adminUid) throw new HttpsError("unauthenticated", "Sign in as an administrator.");

    const admin = await db.collection("users").doc(adminUid).get();
    const roles = admin.get("roles");
    if (!admin.exists || admin.get("suspended") === true ||
        !Array.isArray(roles) || !roles.includes("admin")) {
      throw new HttpsError("permission-denied", "Administrator access is required.");
    }

    const productId = request.data?.productId;
    if (typeof productId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(productId)) {
      throw new HttpsError("invalid-argument", "A valid product ID is required.");
    }

    const productRef = db.collection("products").doc(productId);
    const product = await productRef.get();
    if (!product.exists) return { deleted: true, imageDeleted: false };

    const sellerId = product.get("sellerId");
    const imageUrl = product.get("imageURL");

    if (typeof sellerId === "string") {
      const sellerOrders = await db.collection("orders").where("sellerId", "==", sellerId).get();
      const hasOrderHistory = sellerOrders.docs.some((order) => {
        const items = order.get("items");
        return Array.isArray(items) && items.some((item) =>
          item && typeof item === "object" && (item as { productId?: unknown }).productId === productId
        );
      });
      if (hasOrderHistory) {
        await productRef.update({
          stockQty: 0,
          available: false,
          archived: true,
          updatedAt: FieldValue.serverTimestamp()
        });
        return { deleted: true, imageDeleted: false, archived: true };
      }
    }

    let imageDeleted = false;

    if (typeof sellerId === "string" && typeof imageUrl === "string" &&
        imageUrl.startsWith("https://firebasestorage.googleapis.com/")) {
      try {
        const parsed = new URL(imageUrl);
        const objectMarker = parsed.pathname.indexOf("/o/");
        if (objectMarker >= 0) {
          const objectPath = decodeURIComponent(parsed.pathname.slice(objectMarker + 3));
          if (objectPath.startsWith(`products/${sellerId}/`)) {
            await getStorage().bucket().file(objectPath).delete({ ignoreNotFound: true });
            imageDeleted = true;
          }
        }
      } catch (error) {
        throw new HttpsError("internal", "Could not remove the product image. The product record was not deleted.", error);
      }
    }

    await productRef.delete();
    return { deleted: true, imageDeleted };
  }
);


export const restockCancelledOrder = onDocumentUpdated(
  { document: "orders/{orderId}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after ||
        before.status === "cancelled" ||
        after.status !== "cancelled" ||
        !["placed", "confirmed", "preparing"].includes(String(before.status))) return;

    const orderRef = db.collection("orders").doc(event.params.orderId);
    await db.runTransaction(async (transaction) => {
      const currentOrder = await transaction.get(orderRef);
      if (!currentOrder.exists ||
          currentOrder.get("status") !== "cancelled" ||
          currentOrder.get("stockRestoredAt")) return;

      const items = currentOrder.get("items");
      if (!Array.isArray(items) || items.length !== 1) {
        transaction.update(orderRef, {
          stockRestoredAt: FieldValue.serverTimestamp(),
          stockRestoreStatus: "manual_review"
        });
        return;
      }

      const item = items[0] as { productId?: unknown; qty?: unknown };
      if (typeof item.productId !== "string" ||
          typeof item.qty !== "number" ||
          !Number.isInteger(item.qty)) {
        transaction.update(orderRef, {
          stockRestoredAt: FieldValue.serverTimestamp(),
          stockRestoreStatus: "manual_review"
        });
        return;
      }

      const productRef = db.collection("products").doc(item.productId);
      const productSnapshot = await transaction.get(productRef);
      if (!productSnapshot.exists) {
        transaction.update(orderRef, {
          stockRestoredAt: FieldValue.serverTimestamp(),
          stockRestoreStatus: "product_missing"
        });
        return;
      }

      if (productSnapshot.get("archived") === true) {
        transaction.update(orderRef, {
          stockRestoredAt: FieldValue.serverTimestamp(),
          stockRestoreStatus: "archived_product"
        });
        return;
      }

      let restored: ReturnType<typeof restoreStock>;
      try {
        restored = restoreStock(productSnapshot.get("stockQty"), item.qty);
      } catch {
        transaction.update(orderRef, {
          stockRestoredAt: FieldValue.serverTimestamp(),
          stockRestoreStatus: "manual_review"
        });
        return;
      }

      transaction.update(productRef, {
        stockQty: restored.stockQty,
        available: restored.available,
        updatedAt: FieldValue.serverTimestamp()
      });
      transaction.update(orderRef, {
        stockRestoredAt: FieldValue.serverTimestamp(),
        stockRestoreStatus: "completed"
      });
    });
  }
);


// Mirror approved roles and suspension state into Firebase Auth custom claims so
// Cloud Storage Rules can enforce seller permissions without cross-service reads.
export const syncUserAccessClaims = onDocumentWritten(
  { document: "users/{uid}", region: "asia-south1", maxInstances: 5 },
  async (event) => {
    const uid = event.params.uid;
    const after = event.data?.after;
    const profile = after?.exists ? after.data() : null;

    try {
      const authUser = await getAuth().getUser(uid);
      const existing = authUser.customClaims || {};
      const roles = profile && Array.isArray(profile.roles)
        ? profile.roles.filter((role: unknown): role is string => typeof role === "string")
        : [];

      await getAuth().setCustomUserClaims(uid, {
        ...existing,
        roles,
        suspended: profile?.suspended === true
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "auth/user-not-found") return;
      throw error;
    }
  }
);


// Self-service claim refresh: roles are copied only from the protected Firestore
// profile. This does not accept client-supplied roles and helps existing users
// obtain the correct Storage permissions after deployment.
export const syncMyAccessClaims = onCall(
  { region: "asia-south1", maxInstances: 10, enforceAppCheck: enforceCallableAppCheck },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");

    const profile = await db.collection("users").doc(uid).get();
    if (!profile.exists) {
      throw new HttpsError("failed-precondition", "Your user profile is not ready.");
    }

    const rawRoles = profile.get("roles");
    const roles = Array.isArray(rawRoles)
      ? rawRoles.filter((role: unknown): role is string => typeof role === "string")
      : [];
    const suspended = profile.get("suspended") === true;
    const authUser = await getAuth().getUser(uid);
    const existing = authUser.customClaims || {};

    await getAuth().setCustomUserClaims(uid, {
      ...existing,
      roles,
      suspended
    });

    return { roles, suspended };
  }
);

type LegacyPrivilegedRole = "seller" | "task_provider" | "delivery_partner" | "service_provider";

export const reviewLegacyRole = onCall(
  { region: "asia-south1", maxInstances: 3, enforceAppCheck: enforceCallableAppCheck },
  async (request) => {
    const adminUid = request.auth?.uid;
    if (!adminUid) throw new HttpsError("unauthenticated", "Sign in as an administrator.");

    const uid = request.data?.uid;
    const roleValue = request.data?.role;
    const decisionValue = request.data?.decision;
    const allowedRoles: LegacyPrivilegedRole[] = ["seller", "task_provider", "delivery_partner", "service_provider"];
    if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
        !allowedRoles.includes(roleValue) ||
        !["retain", "revoke"].includes(decisionValue)) {
      throw new HttpsError("invalid-argument", "A valid user, privileged role and decision are required.");
    }
    if (uid === adminUid) {
      throw new HttpsError("failed-precondition", "Administrators cannot review their own legacy role.");
    }

    const adminSnapshot = await db.collection("users").doc(adminUid).get();
    const adminRoles = adminSnapshot.get("roles");
    if (!adminSnapshot.exists || adminSnapshot.get("suspended") === true ||
        !Array.isArray(adminRoles) || !adminRoles.includes("admin")) {
      throw new HttpsError("permission-denied", "Administrator access is required.");
    }

    const role = roleValue as LegacyPrivilegedRole;
    const decision = decisionValue as "retain" | "revoke";
    const userRef = db.collection("users").doc(uid);
    const reviewRef = db.collection("legacyRoleReviews").doc(uid + "_" + role);
    return db.runTransaction(async (transaction) => {
      const [userSnapshot, reviewSnapshot] = await Promise.all([
        transaction.get(userRef),
        transaction.get(reviewRef)
      ]);

      if (reviewSnapshot.exists) {
        if (reviewSnapshot.get("decision") === decision) {
          return { reviewed: true, decision, replayed: true };
        }
        throw new HttpsError("already-exists", "This legacy role has already been reviewed.");
      }
      if (!userSnapshot.exists) throw new HttpsError("not-found", "The user profile does not exist.");
      const roles = userSnapshot.get("roles");
      if (!Array.isArray(roles) || !roles.includes(role)) {
        throw new HttpsError("failed-precondition", "The user no longer has this legacy role.");
      }

      if (decision === "revoke") {
        transaction.update(userRef, {
          roles: roles.filter((existingRole: unknown) => existingRole !== role),
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: adminUid
        });
      }
      transaction.create(reviewRef, {
        uid,
        role,
        decision,
        status: decision === "retain" ? "retained" : "revoked",
        reviewedBy: adminUid,
        reviewedAt: FieldValue.serverTimestamp()
      });
      return { reviewed: true, decision, replayed: false };
    });
  }
);
