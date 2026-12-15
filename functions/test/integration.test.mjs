import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

const projectId = "demo-unicart";
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const functionsHost = process.env.FUNCTIONS_EMULATOR_HOST || "127.0.0.1:5001";
process.env.STORAGE_EMULATOR_HOST ||= "127.0.0.1:9199";

let app;
let auth;
let db;
let bucket;
const tokens = new Map();

function unique(prefix) {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

function profile(uid, fullName, roles = ["customer"]) {
  return {
    uid,
    fullName,
    email: `${uid}@example.test`,
    phone: "01700000000",
    photoURL: "",
    roles,
    preferredLanguage: "en",
    suspended: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  };
}

async function createUser(uid, roles = ["customer"]) {
  const email = `${uid}@example.test`;
  const password = `Test-${randomBytes(10).toString("hex")}!9`;
  await auth.createUser({ uid, email, password, emailVerified: true });
  await db.collection("users").doc(uid).set(profile(uid, uid, roles));

  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
      signal: AbortSignal.timeout(30000)
    }
  );
  const body = await response.json();
  assert.equal(response.ok, true, JSON.stringify(body));
  assert.equal(typeof body.idToken, "string");
  tokens.set(uid, body.idToken);
  return body.idToken;
}

async function callFunction(name, token, data) {
  const response = await fetch(
    `http://${functionsHost}/${projectId}/asia-south1/${name}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ data }),
      signal: AbortSignal.timeout(30000)
    }
  );
  return { httpStatus: response.status, body: await response.json() };
}

function assertCallableSuccess(result) {
  assert.equal(result.body.error, undefined, JSON.stringify(result.body));
  const value = result.body.result ?? result.body.data;
  assert.ok(value, JSON.stringify(result.body));
  return value;
}

function assertCallableError(result, status) {
  assert.equal(result.body.error?.status, status, JSON.stringify(result.body));
}

async function waitFor(check, message, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out waiting for ${message}`);
}

before(async () => {
  app = initializeApp({
    projectId,
    storageBucket: `${projectId}.appspot.com`
  }, `unicart-integration-${randomBytes(4).toString("hex")}`);
  auth = getAuth(app);
  db = getFirestore(app);
  bucket = getStorage(app).bucket();
});

after(async () => {
  if (app) await deleteApp(app);
});

test("trusted checkout validates price and stock, is atomic/idempotent, and emits a deduplicated seller notification", async () => {
  const buyerUid = unique("buyer");
  const sellerUid = unique("seller");
  const buyerToken = await createUser(buyerUid);
  await createUser(sellerUid, ["customer", "seller"]);

  const productId = unique("rice");
  const unavailableProductId = unique("out_of_stock");
  const unverifiedProductId = unique("stock_not_migrated");
  await db.collection("products").doc(productId).set({
    name: "Rice",
    price: 100,
    category: "Groceries",
    condition: "new",
    description: "Integration fixture",
    imageURL: "",
    sellerId: sellerUid,
    sellerName: sellerUid,
    stockQty: 5,
    available: true,
    createdAt: FieldValue.serverTimestamp()
  });
  await db.collection("products").doc(unavailableProductId).set({
    name: "Unavailable item",
    price: 50,
    category: "Groceries",
    condition: "new",
    description: "Integration fixture",
    imageURL: "",
    sellerId: sellerUid,
    sellerName: sellerUid,
    stockQty: 0,
    available: false,
    createdAt: FieldValue.serverTimestamp()
  });

  // Legacy listings without a seller-confirmed stock quantity must not be sold.
  await db.collection("products").doc(unverifiedProductId).set({
    name: "Legacy item",
    price: 75,
    category: "Groceries",
    condition: "new",
    description: "Legacy stock migration fixture",
    imageURL: "",
    sellerId: sellerUid,
    sellerName: sellerUid,
    available: true,
    createdAt: FieldValue.serverTimestamp()
  });

  const payload = {
    checkoutId: unique("checkout"),
    items: [{ productId, qty: 2, expectedPrice: 100 }],
    deliveryAddress: "City University, Hall 1",
    phone: "01700000000"
  };
  const first = assertCallableSuccess(await callFunction("createCheckout", buyerToken, payload));
  assert.equal(first.replayed, false);
  assert.equal(first.totalAmount, 200);
  assert.equal(first.orderIds.length, 1);

  const orderId = first.orderIds[0];
  const orderSnapshot = await db.collection("orders").doc(orderId).get();
  assert.equal(orderSnapshot.exists, true);
  assert.equal(orderSnapshot.get("customerId"), buyerUid);
  assert.equal(orderSnapshot.get("sellerId"), sellerUid);
  assert.equal(orderSnapshot.get("totalAmount"), 200);

  const afterPurchase = await db.collection("products").doc(productId).get();
  assert.equal(afterPurchase.get("stockQty"), 3);
  assert.equal(afterPurchase.get("available"), true);

  const replay = assertCallableSuccess(await callFunction("createCheckout", buyerToken, payload));
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.orderIds, first.orderIds);
  assert.equal((await db.collection("orders").where("customerId", "==", buyerUid).get()).size, 1);
  assert.equal((await db.collection("products").doc(productId).get()).get("stockQty"), 3);

  const changedPrice = {
    ...payload,
    checkoutId: unique("checkout"),
    items: [{ productId, qty: 1, expectedPrice: 1 }]
  };
  assertCallableError(await callFunction("createCheckout", buyerToken, changedPrice), "FAILED_PRECONDITION");
  assert.equal((await db.collection("products").doc(productId).get()).get("stockQty"), 3);

  const insufficient = {
    ...payload,
    checkoutId: unique("checkout"),
    items: [{ productId, qty: 4, expectedPrice: 100 }]
  };
  assertCallableError(await callFunction("createCheckout", buyerToken, insufficient), "RESOURCE_EXHAUSTED");
  assert.equal((await db.collection("products").doc(productId).get()).get("stockQty"), 3);

  const legacyStock = {
    ...payload,
    checkoutId: unique("checkout"),
    items: [{ productId: unverifiedProductId, qty: 1, expectedPrice: 75 }]
  };
  assertCallableError(await callFunction("createCheckout", buyerToken, legacyStock), "FAILED_PRECONDITION");
  assert.equal((await db.collection("products").doc(unverifiedProductId).get()).get("stockQty"), undefined);

  const atomicFailure = {
    ...payload,
    checkoutId: unique("checkout"),
    items: [
      { productId, qty: 1, expectedPrice: 100 },
      { productId: unavailableProductId, qty: 1, expectedPrice: 50 }
    ]
  };
  const orderCountBefore = (await db.collection("orders").where("customerId", "==", buyerUid).get()).size;
  assertCallableError(await callFunction("createCheckout", buyerToken, atomicFailure), "RESOURCE_EXHAUSTED");
  assert.equal((await db.collection("products").doc(productId).get()).get("stockQty"), 3);
  assert.equal((await db.collection("orders").where("customerId", "==", buyerUid).get()).size, orderCountBefore);

  const notificationId = createHashId("order", orderId, sellerUid, "placed");
  await waitFor(async () => {
    const notification = await db.collection("notifications").doc(notificationId).get();
    return notification.exists ? notification : null;
  }, "seller order notification");
  const notification = await db.collection("notifications").doc(notificationId).get();
  assert.equal(notification.get("actorId"), buyerUid);
  assert.equal(notification.get("sourceType"), "order");
  assert.equal(notification.get("sourceId"), orderId);

  await db.collection("orders").doc(orderId).update({
    status: "cancelled",
    updatedBy: sellerUid
  });
  await waitFor(async () => {
    const order = await db.collection("orders").doc(orderId).get();
    return order.get("stockRestoreStatus") === "completed" ? order : null;
  }, "cancelled order stock restoration");
  assert.equal((await db.collection("products").doc(productId).get()).get("stockQty"), 5);

  const cancellationId = createHashId("order", orderId, buyerUid, "cancelled");
  const cancellationNotice = await waitFor(async () => {
    const notice = await db.collection("notifications").doc(cancellationId).get();
    return notice.exists ? notice : null;
  }, "buyer cancellation notification");
  assert.equal(cancellationNotice.get("actorId"), sellerUid);
});

test("concurrent checkouts cannot reserve the same final unit twice", async () => {
  const buyerOneUid = unique("race_buyer_one");
  const buyerTwoUid = unique("race_buyer_two");
  const sellerUid = unique("race_seller");
  const buyerOneToken = await createUser(buyerOneUid);
  const buyerTwoToken = await createUser(buyerTwoUid);
  await createUser(sellerUid, ["customer", "seller"]);

  const productId = unique("last_unit");
  await db.collection("products").doc(productId).set({
    name: "Last unit item",
    price: 125,
    category: "Groceries",
    condition: "new",
    description: "Concurrent checkout fixture",
    imageURL: "",
    sellerId: sellerUid,
    sellerName: sellerUid,
    stockQty: 1,
    available: true,
    createdAt: FieldValue.serverTimestamp()
  });

  const makePayload = () => ({
    checkoutId: unique("race_checkout"),
    items: [{ productId, qty: 1, expectedPrice: 125 }],
    deliveryAddress: "City University",
    phone: "01700000000"
  });
  const results = await Promise.all([
    callFunction("createCheckout", buyerOneToken, makePayload()),
    callFunction("createCheckout", buyerTwoToken, makePayload())
  ]);

  const successes = results.filter((result) => result.body.error === undefined);
  const failures = results.filter((result) => result.body.error !== undefined);
  assert.equal(successes.length, 1, JSON.stringify(results));
  assert.equal(failures.length, 1, JSON.stringify(results));
  assert.equal(failures[0].body.error.status, "RESOURCE_EXHAUSTED");

  const product = await db.collection("products").doc(productId).get();
  assert.equal(product.get("stockQty"), 0);
  assert.equal(product.get("available"), false);
  const [ordersOne, ordersTwo] = await Promise.all([
    db.collection("orders").where("customerId", "==", buyerOneUid).get(),
    db.collection("orders").where("customerId", "==", buyerTwoUid).get()
  ]);
  assert.equal(ordersOne.size + ordersTwo.size, 1);
});

test("trusted event triggers notify task, delivery, review, report and role-request participants", async () => {
  const customerUid = unique("event_customer");
  const providerUid = unique("event_provider");
  const sellerUid = unique("event_seller");
  const partnerUid = unique("event_partner");
  const adminUid = unique("event_admin");

  const customerToken = await createUser(customerUid);
  await createUser(providerUid, ["customer", "task_provider"]);
  await createUser(sellerUid, ["customer", "seller"]);
  await createUser(partnerUid, ["customer", "delivery_partner"]);
  const adminToken = await createUser(adminUid, ["admin"]);

  const taskId = unique("task");
  await db.collection("tasks").doc(taskId).set({
    title: "Integration test task",
    customerId: customerUid,
    customerName: customerUid,
    providerId: null,
    status: "open",
    createdAt: FieldValue.serverTimestamp()
  });
  await db.collection("tasks").doc(taskId).update({
    providerId: providerUid,
    providerName: providerUid,
    status: "assigned",
    updatedBy: customerUid
  });
  await expectNotification("task", taskId, providerUid, "assigned", customerUid);

  const applicationId = taskId + "_" + providerUid;
  await db.collection("taskApplications").doc(applicationId).set({
    taskId,
    taskTitle: "Integration test task",
    customerId: customerUid,
    providerId: providerUid,
    providerName: providerUid,
    message: "I can do this task.",
    status: "pending",
    createdAt: FieldValue.serverTimestamp()
  });
  await expectNotification("taskApplication", applicationId, customerUid, "pending", providerUid);

  const deliveryId = unique("delivery");
  await db.collection("deliveries").doc(deliveryId).set({
    trackingId: "UC-" + deliveryId,
    customerId: customerUid,
    deliveryPartnerId: partnerUid,
    status: "booked",
    createdAt: FieldValue.serverTimestamp()
  });
  await db.collection("deliveries").doc(deliveryId).update({
    status: "pickup_confirmed",
    updatedBy: partnerUid
  });
  await expectNotification("delivery", deliveryId, customerUid, "pickup_confirmed", partnerUid);

  const productId = unique("reviewed_product");
  const reviewId = customerUid + "_" + productId;
  await db.collection("reviews").doc(reviewId).set({
    productId,
    sellerId: sellerUid,
    reviewerId: customerUid,
    reviewerName: customerUid,
    rating: 5,
    comment: "Good product",
    createdAt: FieldValue.serverTimestamp()
  });
  await expectNotification("review", reviewId, sellerUid, "created", customerUid);

  const reportId = customerUid + "_" + productId;
  await db.collection("reports").doc(reportId).set({
    productId,
    productName: "Integration test product",
    sellerId: sellerUid,
    sellerName: sellerUid,
    reporterId: customerUid,
    reporterName: customerUid,
    status: "open",
    reason: "other",
    details: "Integration test report",
    evidence: [],
    createdAt: FieldValue.serverTimestamp()
  });
  await expectNotification("report", reportId, adminUid, "opened", customerUid);
  await db.collection("reports").doc(reportId).update({
    status: "warned",
    updatedBy: adminUid
  });
  await expectNotification("report", reportId, customerUid, "warned", adminUid);
  await expectNotification("report", reportId, sellerUid, "warned", adminUid);

  const roleRequestId = customerUid + "_seller";
  await db.collection("roleRequests").doc(roleRequestId).set({
    uid: customerUid,
    role: "seller",
    status: "pending",
    createdAt: FieldValue.serverTimestamp()
  });
  await db.collection("roleRequests").doc(roleRequestId).update({
    status: "approved",
    reviewedBy: adminUid,
    reviewedAt: FieldValue.serverTimestamp()
  });
  await expectNotification("roleRequest", roleRequestId, customerUid, "approved", adminUid);

  assertCallableError(await callFunction("reviewLegacyRole", customerToken, {
    uid: sellerUid, role: "seller", decision: "retain"
  }), "PERMISSION_DENIED");
  const retained = assertCallableSuccess(await callFunction("reviewLegacyRole", adminToken, {
    uid: sellerUid, role: "seller", decision: "retain"
  }));
  assert.equal(retained.decision, "retain");
  assert.ok((await db.collection("users").doc(sellerUid).get()).get("roles").includes("seller"));
  assert.equal((await db.collection("legacyRoleReviews").doc(sellerUid + "_seller").get()).get("status"), "retained");

  const revoked = assertCallableSuccess(await callFunction("reviewLegacyRole", adminToken, {
    uid: partnerUid, role: "delivery_partner", decision: "revoke"
  }));
  assert.equal(revoked.decision, "revoke");
  assert.ok(!(await db.collection("users").doc(partnerUid).get()).get("roles").includes("delivery_partner"));
  assert.equal((await db.collection("legacyRoleReviews").doc(partnerUid + "_delivery_partner").get()).get("status"), "revoked");
});

test("seller product removal deletes unused products and atomically archives order history", async () => {
  const sellerUid = unique("seller_remove");
  const sellerToken = await createUser(sellerUid, ["customer", "seller"]);
  const otherSellerUid = unique("other_seller");
  const otherSellerToken = await createUser(otherSellerUid, ["customer", "seller"]);
  const buyerUid = unique("buyer_remove");
  await createUser(buyerUid);

  const removableId = unique("seller_removable");
  const removablePath = "products/" + sellerUid + "/removable.jpg";
  await bucket.file(removablePath).save(Buffer.from("seller image fixture"), {
    metadata: { contentType: "image/jpeg" }
  });
  const removableURL = "https://firebasestorage.googleapis.com/v0/b/" + projectId + ".appspot.com/o/" + encodeURIComponent(removablePath) + "?alt=media&token=unused";
  await db.collection("products").doc(removableId).set({
    name: "Unused product",
    price: 30,
    category: "Groceries",
    condition: "new",
    description: "No order history",
    imageURL: removableURL,
    sellerId: sellerUid,
    sellerName: sellerUid,
    stockQty: 2,
    available: true,
    createdAt: FieldValue.serverTimestamp()
  });

  const removed = assertCallableSuccess(await callFunction("deleteSellerProduct", sellerToken, { productId: removableId }));
  assert.equal(removed.deleted, true);
  assert.equal(removed.archived, false);
  assert.equal(removed.imageDeleted, true);
  assert.equal((await db.collection("products").doc(removableId).get()).exists, false);
  assert.equal((await bucket.file(removablePath).exists())[0], false);

  const historicalId = unique("seller_historical");
  const historicalPath = "products/" + sellerUid + "/historical.jpg";
  await bucket.file(historicalPath).save(Buffer.from("historical seller image"), {
    metadata: { contentType: "image/jpeg" }
  });
  const historicalURL = "https://firebasestorage.googleapis.com/v0/b/" + projectId + ".appspot.com/o/" + encodeURIComponent(historicalPath) + "?alt=media&token=unused";
  await db.collection("products").doc(historicalId).set({
    name: "Historical seller product",
    price: 45,
    category: "Groceries",
    condition: "new",
    description: "Keep its order photo",
    imageURL: historicalURL,
    sellerId: sellerUid,
    sellerName: sellerUid,
    stockQty: 4,
    available: true,
    createdAt: FieldValue.serverTimestamp()
  });
  const orderId = unique("seller_history_order");
  await db.collection("orders").doc(orderId).set({
    customerId: buyerUid,
    customerName: buyerUid,
    sellerId: sellerUid,
    items: [{ productId: historicalId, name: "Historical seller product", price: 45, qty: 1, imageURL: historicalURL }],
    totalAmount: 45,
    deliveryAddress: "City University",
    phone: "01700000000",
    status: "placed",
    createdAt: FieldValue.serverTimestamp()
  });

  const archived = assertCallableSuccess(await callFunction("deleteSellerProduct", sellerToken, { productId: historicalId }));
  assert.equal(archived.deleted, false);
  assert.equal(archived.archived, true);
  assert.equal(archived.imageDeleted, false);
  const product = await db.collection("products").doc(historicalId).get();
  assert.equal(product.exists, true);
  assert.equal(product.get("archived"), true);
  assert.equal(product.get("stockQty"), 0);
  assert.equal(product.get("available"), false);
  assert.equal(product.get("imageURL"), historicalURL);
  assert.equal((await bucket.file(historicalPath).exists())[0], true);

  assertCallableError(await callFunction("deleteSellerProduct", otherSellerToken, { productId: historicalId }), "PERMISSION_DENIED");

  await db.collection("orders").doc(orderId).update({ status: "cancelled" });
  const cancelled = await waitFor(async () => {
    const snapshot = await db.collection("orders").doc(orderId).get();
    return snapshot.get("stockRestoreStatus") === "archived_product" ? snapshot : null;
  }, "seller archived product cancellation handling");
  assert.equal(cancelled.get("stockRestoreStatus"), "archived_product");
  const stillArchived = await db.collection("products").doc(historicalId).get();
  assert.equal(stillArchived.get("archived"), true);
  assert.equal(stillArchived.get("stockQty"), 0);
  assert.equal(stillArchived.get("available"), false);
});

test("admin product removal deletes the Storage image and user deletion anonymizes related records", async () => {
  const adminUid = unique("admin");
  const adminToken = await createUser(adminUid, ["admin"]);
  const sellerUid = unique("seller_to_delete");
  await createUser(sellerUid, ["customer", "seller"]);

  const productId = unique("removable");
  const objectPath = `products/${sellerUid}/product.jpg`;
  await bucket.file(objectPath).save(Buffer.from("image fixture"), {
    metadata: { contentType: "image/jpeg" }
  });
  const imageURL = `https://firebasestorage.googleapis.com/v0/b/${projectId}.appspot.com/o/${encodeURIComponent(objectPath)}?alt=media&token=test`;
  await db.collection("products").doc(productId).set({
    name: "Remove me",
    price: 25,
    category: "Groceries",
    condition: "new",
    description: "Integration fixture",
    imageURL,
    sellerId: sellerUid,
    sellerName: sellerUid,
    stockQty: 2,
    available: true,
    createdAt: FieldValue.serverTimestamp()
  });

  const removal = assertCallableSuccess(await callFunction("adminDeleteProduct", adminToken, { productId }));
  assert.equal(removal.deleted, true);
  assert.equal((await db.collection("products").doc(productId).get()).exists, false);
  assert.equal((await bucket.file(objectPath).exists())[0], false);

  // A product referenced by historical orders must be archived, not deleted;
  // its image and order-item reference remain intact for the customer's history.
  const historicalProductId = unique("historical_product");
  const historicalImagePath = `products/${sellerUid}/historical.jpg`;
  await bucket.file(historicalImagePath).save(Buffer.from("historical image fixture"), {
    metadata: { contentType: "image/jpeg" }
  });
  const historicalImageURL = `https://firebasestorage.googleapis.com/v0/b/${projectId}.appspot.com/o/${encodeURIComponent(historicalImagePath)}?alt=media&token=test`;
  await db.collection("products").doc(historicalProductId).set({
    name: "Historical product",
    price: 40,
    category: "Groceries",
    condition: "new",
    description: "Must remain available in order history",
    imageURL: historicalImageURL,
    sellerId: sellerUid,
    sellerName: sellerUid,
    stockQty: 3,
    available: true,
    createdAt: FieldValue.serverTimestamp()
  });
  const historicalOrderId = unique("historical_order");
  await db.collection("orders").doc(historicalOrderId).set({
    customerId: adminUid,
    customerName: adminUid,
    sellerId: sellerUid,
    items: [{ productId: historicalProductId, name: "Historical product", price: 40, qty: 1, imageURL: historicalImageURL }],
    totalAmount: 40,
    deliveryAddress: "City University",
    phone: "01700000000",
    status: "placed",
    createdAt: FieldValue.serverTimestamp()
  });

  const archived = assertCallableSuccess(await callFunction("adminDeleteProduct", adminToken, {
    productId: historicalProductId
  }));
  assert.equal(archived.deleted, true);
  assert.equal(archived.archived, true);
  assert.equal(archived.imageDeleted, false);
  const archivedProduct = await db.collection("products").doc(historicalProductId).get();
  assert.equal(archivedProduct.exists, true);
  assert.equal(archivedProduct.get("stockQty"), 0);
  assert.equal(archivedProduct.get("available"), false);
  assert.equal(archivedProduct.get("archived"), true);
  assert.equal(archivedProduct.get("imageURL"), historicalImageURL);
  assert.equal((await bucket.file(historicalImagePath).exists())[0], true);
  const historicalOrder = await db.collection("orders").doc(historicalOrderId).get();
  assert.equal(historicalOrder.get("items")[0].productId, historicalProductId);
  assert.equal(historicalOrder.get("items")[0].imageURL, historicalImageURL);

  // Cancelling an old order must never reactivate an archived product.
  await db.collection("orders").doc(historicalOrderId).update({ status: "cancelled" });
  const archivedCancellation = await waitFor(async () => {
    const order = await db.collection("orders").doc(historicalOrderId).get();
    return order.get("stockRestoreStatus") === "archived_product" ? order : null;
  }, "archived product cancellation handling");
  assert.equal(archivedCancellation.get("stockRestoreStatus"), "archived_product");
  const stillArchived = await db.collection("products").doc(historicalProductId).get();
  assert.equal(stillArchived.get("stockQty"), 0);
  assert.equal(stillArchived.get("available"), false);
  assert.equal(stillArchived.get("archived"), true);

  const targetUid = unique("account_to_delete");
  const targetEmail = `${targetUid}@example.test`;
  const targetPassword = `Test-${randomBytes(10).toString("hex")}!9`;
  await auth.createUser({ uid: targetUid, email: targetEmail, password: targetPassword });
  await db.collection("users").doc(targetUid).set(profile(targetUid, "Former seller", ["customer", "seller"]));

  const ownedObject = `products/${targetUid}/owned.jpg`;
  await bucket.file(ownedObject).save(Buffer.from("owned image"), {
    metadata: { contentType: "image/jpeg" }
  });
  const ownedProductId = unique("owned_product");
  await db.collection("products").doc(ownedProductId).set({
    name: "Former seller product",
    price: 80,
    category: "Groceries",
    condition: "new",
    description: "Will be anonymized",
    imageURL: `https://firebasestorage.googleapis.com/v0/b/${projectId}.appspot.com/o/${encodeURIComponent(ownedObject)}?alt=media&token=test`,
    sellerId: targetUid,
    sellerName: "Former seller",
    stockQty: 4,
    available: true,
    createdAt: FieldValue.serverTimestamp()
  });
  const orderId = unique("customer_order");
  await db.collection("orders").doc(orderId).set({
    customerId: targetUid,
    customerName: "Former seller",
    sellerId: adminUid,
    items: [{ productId: ownedProductId, name: "Former seller product", price: 80, qty: 1 }],
    totalAmount: 80,
    deliveryAddress: "Private address",
    phone: "01700000000",
    status: "placed",
    createdAt: FieldValue.serverTimestamp()
  });
  await db.collection("deliveryPrivate").doc("private_" + targetUid).set({
    customerId: targetUid,
    receiver: { name: "Receiver", phone: "01800000000" }
  });

  const deleted = assertCallableSuccess(await callFunction("deleteUserAccount", adminToken, { uid: targetUid }));
  assert.equal(deleted.deleted, true);
  assert.equal((await db.collection("users").doc(targetUid).get()).exists, false);
  assert.equal((await db.collection("deliveryPrivate").doc("private_" + targetUid).get()).exists, false);
  const anonymizedProduct = await db.collection("products").doc(ownedProductId).get();
  assert.equal(anonymizedProduct.get("sellerId"), `deleted_${targetUid}`);
  assert.equal(anonymizedProduct.get("stockQty"), 0);
  assert.equal(anonymizedProduct.get("available"), false);
  const anonymizedOrder = await db.collection("orders").doc(orderId).get();
  assert.equal(anonymizedOrder.get("customerId"), `deleted_${targetUid}`);
  assert.equal(anonymizedOrder.get("deliveryAddress"), "Removed for privacy");
  assert.equal((await bucket.file(ownedObject).exists())[0], false);
  await assert.rejects(auth.getUser(targetUid), (error) => error?.code === "auth/user-not-found");

  const retry = assertCallableSuccess(await callFunction("deleteUserAccount", adminToken, { uid: targetUid }));
  assert.equal(retry.deleted, true);
});

async function expectNotification(sourceType, sourceId, userId, eventKey, actorId) {
  const notificationId = createHashId(sourceType, sourceId, userId, eventKey);
  const notification = await waitFor(async () => {
    const snapshot = await db.collection("notifications").doc(notificationId).get();
    return snapshot.exists ? snapshot : null;
  }, sourceType + " notification (" + eventKey + ")");
  assert.equal(notification.get("userId"), userId);
  assert.equal(notification.get("actorId"), actorId);
  assert.equal(notification.get("sourceType"), sourceType);
  assert.equal(notification.get("sourceId"), sourceId);
  return notification;
}

function createHashId(sourceType, sourceId, userId, eventKey) {
  return createHash("sha256")
    .update([sourceType, sourceId, userId, eventKey].join("|"))
    .digest("hex");
}
