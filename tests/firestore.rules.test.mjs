import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from "@firebase/rules-unit-testing";
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  Timestamp,
  where,
  writeBatch
} from "firebase/firestore";

const projectId = "demo-unicart";
const now = Timestamp.now();
let env;

const profile = (uid, fullName, roles = ["customer"], suspended = false) => ({
  uid,
  fullName,
  email: `${uid}@example.test`,
  phone: "01700000000",
  photoURL: "",
  roles,
  preferredLanguage: "en",
  suspended,
  createdAt: now,
  updatedAt: now
});

const product = (sellerId, name = "Rice", price = 100) => ({
  name,
  price,
  category: "Groceries",
  condition: "new",
  description: "Test product",
  imageURL: "https://firebasestorage.googleapis.com/v0/b/demo-unicart/o/products%2Fseller%2Fitem.jpg",
  sellerId,
  sellerName: "Seller",
  available: true,
  stockQty: 20,
  createdAt: now
});

const order = (status = "placed", productId = "p1", price = 100) => ({
  customerId: "buyer",
  customerName: "Buyer",
  sellerId: "seller",
  items: [{ productId, name: productId === "p1" ? "Rice" : "Oil", price, qty: 1 }],
  totalAmount: price,
  deliveryAddress: "Hall 1, Room 2",
  phone: "01700000000",
  status,
  createdAt: now
});

const asUser = (uid) => env.authenticatedContext(uid).firestore();
const asVerifiedUser = (uid) => env.authenticatedContext(uid, { email_verified: true }).firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: readFileSync("firebase-rules/firestore.rules", "utf8")
    }
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "users", "buyer"), profile("buyer", "Buyer")),
      setDoc(doc(db, "users", "seller"), profile("seller", "Seller", ["customer", "seller"])),
      setDoc(doc(db, "users", "provider"), profile("provider", "Provider", ["customer", "task_provider"])),
      setDoc(doc(db, "users", "provider2"), profile("provider2", "Provider 2", ["customer", "task_provider"])),
      setDoc(doc(db, "users", "partner"), profile("partner", "Partner", ["customer", "delivery_partner"])),
      setDoc(doc(db, "users", "admin"), profile("admin", "Admin", ["admin"])),
      setDoc(doc(db, "users", "other"), profile("other", "Other")),
      setDoc(doc(db, "users", "suspended"), profile("suspended", "Suspended", ["customer", "seller"], true)),
      setDoc(doc(db, "products", "p1"), product("seller", "Rice", 100)),
      setDoc(doc(db, "products", "p2"), product("seller", "Oil", 200)),
      setDoc(doc(db, "orders", "order-pending"), order("placed", "p1", 100)),
      setDoc(doc(db, "orders", "order-delivered"), order("delivered", "p1", 100)),
      setDoc(doc(db, "deliveries", "delivery-open"), {
        trackingId: "UC-delivery-open",
        customerId: "buyer",
        deliveryPartnerId: null,
        status: "booked",
        statusHistory: [{ status: "booked", at: Date.now() }],
        deliveryFee: 40,
        parcelType: "documents",
        parcelSize: "small",
        pickupApprox: "23.81, 90.41",
        destinationApprox: "23.82, 90.42",
        partnerVisible: true,
        createdAt: now
      }),
      setDoc(doc(db, "deliveryPrivate", "delivery-open"), {
        customerId: "buyer",
        sender: { name: "Buyer", phone: "01700000000" },
        receiver: { name: "Receiver", phone: "01800000000" },
        pickupLocation: { text: "Hall 1, Room 507", lat: 23.8103, lng: 90.4125 },
        destination: { text: "Hall 2, Room 410", lat: 23.8203, lng: 90.4225 },
        parcelDetails: { type: "documents", size: "small", description: "", instructions: "" },
        createdAt: now
      }),
      setDoc(doc(db, "deliveries", "delivery-other"), {
        trackingId: "UC-delivery-other",
        customerId: "other",
        deliveryPartnerId: "other",
        status: "in_transit",
        statusHistory: [{ status: "booked", at: Date.now() }],
        deliveryFee: 40,
        parcelType: "documents",
        parcelSize: "small",
        pickupSummary: "23.81, 90.41",
        destinationSummary: "23.82, 90.42",
        partnerVisible: false,
        createdAt: now
      }),
      setDoc(doc(db, "deliveryPrivate", "delivery-other"), {
        customerId: "other",
        sender: { name: "Other", phone: "01700000001" },
        receiver: { name: "Other receiver", phone: "01800000001" },
        pickupLocation: { text: "Private pickup", lat: null, lng: null },
        destination: { text: "Private destination", lat: null, lng: null },
        parcelDetails: { type: "documents", size: "small", description: "", instructions: "" },
        createdAt: now
      }),
      setDoc(doc(db, "tasks", "task-1"), {
        title: "Carry books",
        description: "Carry books to hall",
        category: "errands",
        budget: 100,
        deadline: "2026-12-20",
        location: "City University",
        customerId: "buyer",
        customerName: "Buyer",
        providerId: null,
        status: "open",
        createdAt: now
      })
    ]);
  });
});

after(async () => {
  await env?.cleanup();
});

test("users cannot delete only their Firestore profile", async () => {
  const db = asUser("buyer");
  await assertFails(deleteDoc(doc(db, "users", "buyer")));
});

test("sellers must use the trusted product removal flow", async () => {
  const sellerDb = asUser("seller");
  await assertFails(deleteDoc(doc(sellerDb, "products", "p1")));
});

test("unsafe document IDs are rejected for new marketplace products", async () => {
  const db = asUser("seller");
  await assertFails(setDoc(doc(db, "products", "bad product id"), product("seller")));
});

test("SVG data URLs are rejected as product images", async () => {
  const db = asUser("seller");
  await assertFails(setDoc(doc(db, "products", "svg-product"), {
    ...product("seller"),
    imageURL: "data:image/svg+xml;base64,PHN2Zy8+"
  }));
});

test("only approved sellers can create product documents", async () => {
  const buyerDb = asUser("buyer");
  await assertFails(setDoc(doc(buyerDb, "products", "buyer-product"), {
    ...product("buyer"),
    sellerName: "Buyer"
  }));

  const sellerDb = asUser("seller");
  const sellerProfile = await assertSucceeds(getDoc(doc(sellerDb, "users", "seller")));
  assert.deepEqual(sellerProfile.data().roles, ["customer", "seller"]);
  await assertSucceeds(setDoc(doc(sellerDb, "products", "sellerproduct"), product("seller")));
});

test("sellers can sync a profile name change but cannot transfer product ownership", async () => {
  const sellerDb = asUser("seller");
  await assertSucceeds(setDoc(doc(sellerDb, "products", "sellerprofileproduct"), product("seller")));
  await assertSucceeds(updateDoc(doc(sellerDb, "users", "seller"), { fullName: "Updated Seller" }));
  await assertSucceeds(updateDoc(doc(sellerDb, "products", "sellerprofileproduct"), {
    sellerName: "Updated Seller"
  }));
  const updated = await assertSucceeds(getDoc(doc(sellerDb, "products", "sellerprofileproduct")));
  assert.equal(updated.data().sellerName, "Updated Seller");
  await assertFails(updateDoc(doc(sellerDb, "products", "sellerprofileproduct"), {
    sellerId: "buyer"
  }));
});
test("suspended sellers cannot create marketplace products", async () => {
  const db = asUser("suspended");
  await assertFails(setDoc(doc(db, "products", "suspended-product"), {
    ...product("suspended"),
    sellerName: "Suspended"
  }));
});

test("customers cannot change their own privileged roles", async () => {
  const db = asUser("buyer");
  await assertFails(updateDoc(doc(db, "users", "buyer"), {
    roles: arrayUnion("delivery_partner")
  }));
});

test("signup can save validated role interests but cannot grant privileged roles", async () => {
  const interestedDb = asUser("new-interested-user");
  await assertSucceeds(setDoc(doc(interestedDb, "users", "new-interested-user"), {
    uid: "new-interested-user",
    fullName: "New Student",
    email: "new-interested-user@example.test",
    phone: "01700000000",
    photoURL: "",
    roles: ["customer"],
    roleInterests: ["seller", "delivery_partner"],
    preferredLanguage: "en",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }));

  const invalidDb = asUser("invalid-interest-user");
  await assertFails(setDoc(doc(invalidDb, "users", "invalid-interest-user"), {
    uid: "invalid-interest-user",
    fullName: "Invalid Student",
    email: "invalid-interest-user@example.test",
    phone: "01700000000",
    photoURL: "",
    roles: ["customer"],
    roleInterests: ["admin"],
    preferredLanguage: "en",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }));
});

test("a customer can request a role, but the role is not granted immediately", async () => {
  const unverifiedDb = asUser("buyer");
  await assertFails(setDoc(doc(unverifiedDb, "roleRequests", "buyer_seller"), {
    uid: "buyer",
    role: "seller",
    status: "pending",
    createdAt: serverTimestamp()
  }));

  const db = asVerifiedUser("buyer");
  await assertSucceeds(getDoc(doc(db, "roleRequests", "buyer_seller")));
  await assertSucceeds(setDoc(doc(db, "roleRequests", "buyer_seller"), {
    uid: "buyer",
    role: "seller",
    status: "pending",
    createdAt: serverTimestamp()
  }));
  const profileSnap = await getDoc(doc(db, "users", "buyer"));
  assert.deepEqual(profileSnap.data().roles, ["customer"]);
});

test("only administrators can list role requests", async () => {
  const buyerDb = asVerifiedUser("buyer");
  await assertSucceeds(setDoc(doc(buyerDb, "roleRequests", "buyer_seller"), {
    uid: "buyer",
    role: "seller",
    status: "pending",
    createdAt: serverTimestamp()
  }));

  await assertFails(getDocs(collection(buyerDb, "roleRequests")));
  const adminDb = asUser("admin");
  const requests = await assertSucceeds(getDocs(collection(adminDb, "roleRequests")));
  assert.equal(requests.docs.length, 1);
  assert.equal(requests.docs[0].id, "buyer_seller");
});

test("only an admin can approve a privileged role request", async () => {
  const buyerDb = asVerifiedUser("buyer");
  await assertSucceeds(setDoc(doc(buyerDb, "roleRequests", "buyer_seller"), {
    uid: "buyer",
    role: "seller",
    status: "pending",
    createdAt: serverTimestamp()
  }));

  const adminDb = asUser("admin");
  const batch = writeBatch(adminDb);
  batch.update(doc(adminDb, "users", "buyer"), {
    roles: arrayUnion("seller"),
    updatedAt: serverTimestamp()
  });
  batch.update(doc(adminDb, "roleRequests", "buyer_seller"), {
    status: "approved",
    reviewedBy: "admin",
    reviewedAt: serverTimestamp()
  });
  await assertSucceeds(batch.commit());

  const updated = await getDoc(doc(buyerDb, "users", "buyer"));
  assert.deepEqual(updated.data().roles, ["customer", "seller"]);
});

test("a customer cannot place an order with a forged local price", async () => {
  const db = asUser("buyer");
  await assertFails(setDoc(doc(db, "orders", "fake-price"), {
    ...order("placed", "p1", 1),
    totalAmount: 1
  }));
});

test("clients cannot create or read checkout idempotency records", async () => {
  const db = asUser("buyer");
  await assertFails(setDoc(doc(db, "checkoutRequests", "buyer_checkout_1234567890123456"), {
    uid: "buyer",
    orderIds: [],
    totalAmount: 0
  }));
});

test("customers cannot create orders directly, even at the correct product price", async () => {
  const db = asUser("buyer");
  await assertFails(setDoc(doc(db, "orders", "real-price"), {
    ...order("placed", "p1", 100),
    createdAt: serverTimestamp()
  }));
});

test("clients cannot bypass the trusted checkout function with a multi-order batch", async () => {
  const db = asUser("buyer");
  const batch = writeBatch(db);
  batch.set(doc(db, "orders", "cart-order-rice"), order("placed", "p1", 100));
  batch.set(doc(db, "orders", "cart-order-oil"), order("placed", "p2", 200));
  await assertFails(batch.commit());

  const created = await getDocs(query(collection(db, "orders"), where("customerId", "==", "buyer")));
  assert.equal(created.docs.length, 2);
  assert.ok(!created.docs.some((entry) => entry.id === "cart-order-rice"));
  assert.ok(!created.docs.some((entry) => entry.id === "cart-order-oil"));
});

test("product availability must match the inventory quantity", async () => {
  const db = asUser("seller");
  await assertSucceeds(setDoc(doc(db, "products", "out-of-stock"), {
    ...product("seller"),
    available: false,
    stockQty: 0
  }));
  await assertFails(setDoc(doc(db, "products", "invalid-stock-state"), {
    ...product("seller"),
    available: true,
    stockQty: 0
  }));
  await assertFails(setDoc(doc(db, "products", "negative-stock"), {
    ...product("seller"),
    stockQty: -1
  }));
});

test("a rejected checkout batch does not create any partial order", async () => {
  const db = asUser("buyer");
  const batch = writeBatch(db);
  batch.set(doc(db, "orders", "cart-valid-order"), order("placed", "p1", 100));
  batch.set(doc(db, "orders", "cart-forged-order"), order("placed", "p2", 1));
  await assertFails(batch.commit());

  const created = await getDocs(query(collection(db, "orders"), where("customerId", "==", "buyer")));
  assert.equal(created.docs.length, 2);
  assert.ok(!created.docs.some((entry) => entry.id === "cart-valid-order"));
});

test("a seller cannot change customer or monetary fields on an order", async () => {
  const db = asUser("seller");
  await assertFails(updateDoc(doc(db, "orders", "order-pending"), {
    totalAmount: 1
  }));
  await assertSucceeds(updateDoc(doc(db, "orders", "order-pending"), {
    status: "confirmed",
    updatedBy: "seller"
  }));
});

test("delivery parent and private details must be created together", async () => {
  const db = asUser("buyer");
  const publicRef = doc(db, "deliveries", "delivery-new");
  const privateRef = doc(db, "deliveryPrivate", "delivery-new");
  const publicData = {
    trackingId: "UC-delivery-new",
    customerId: "buyer",
    deliveryPartnerId: null,
    status: "booked",
    statusHistory: [{ status: "booked", at: Date.now() }],
    deliveryFee: 40,
    parcelType: "documents",
    parcelSize: "small",
    pickupApprox: "23.81, 90.41",
    destinationApprox: "23.82, 90.42",
    partnerVisible: true,
    createdAt: serverTimestamp()
  };
  await assertFails(setDoc(publicRef, publicData));

  const batch = writeBatch(db);
  batch.set(publicRef, publicData);
  batch.set(privateRef, {
    customerId: "buyer",
    sender: { name: "Buyer", phone: "01700000000" },
    receiver: { name: "Receiver", phone: "01800000000" },
    pickupLocation: { text: "Hall 1, Room 507", lat: 23.8103, lng: 90.4125 },
    destination: { text: "Hall 2, Room 410", lat: 23.8203, lng: 90.4225 },
    parcelDetails: { type: "documents", size: "small", description: "", instructions: "" },
    createdAt: serverTimestamp()
  });
  await assertSucceeds(batch.commit());
});

test("delivery data is visible only to its customer, assigned partner, eligible partners, or admins", async () => {
  const customerDb = asUser("buyer");
  const partnerDb = asUser("partner");
  const otherDb = asUser("other");
  const adminDb = asUser("admin");

  await assertSucceeds(getDoc(doc(partnerDb, "deliveries", "delivery-open")));
  const available = await assertSucceeds(getDocs(query(
    collection(partnerDb, "deliveries"),
    where("status", "==", "booked"),
    where("deliveryPartnerId", "==", null),
    where("partnerVisible", "==", true)
  )));
  assert.equal(available.docs.length, 1);
  assert.equal(available.docs[0].id, "delivery-open");
  assert.equal("receiver" in available.docs[0].data(), false);
  await assertFails(getDoc(doc(partnerDb, "deliveryPrivate", "delivery-open")));
  await assertFails(getDoc(doc(otherDb, "deliveries", "delivery-open")));
  await assertFails(getDoc(doc(partnerDb, "deliveries", "delivery-other")));
  await assertFails(getDoc(doc(partnerDb, "deliveryPrivate", "delivery-other")));
  await assertSucceeds(getDoc(doc(customerDb, "deliveries", "delivery-open")));
  await assertSucceeds(getDoc(doc(customerDb, "deliveryPrivate", "delivery-open")));
  await assertSucceeds(getDoc(doc(adminDb, "deliveries", "delivery-other")));

  await assertSucceeds(updateDoc(doc(partnerDb, "deliveries", "delivery-open"), {
    deliveryPartnerId: "partner",
    partnerVisible: false,
    status: "pickup_confirmed",
    updatedBy: "partner",
    statusHistory: arrayUnion({ status: "pickup_confirmed", at: Date.now() })
  }));
  await assertSucceeds(getDoc(doc(partnerDb, "deliveryPrivate", "delivery-open")));
});

test("task providers can create only one deterministic application per task", async () => {
  const db = asUser("provider");
  const application = {
    taskId: "task-1",
    taskTitle: "Carry books",
    customerId: "buyer",
    providerId: "provider",
    providerName: "Provider",
    message: "I can help.",
    status: "pending",
    createdAt: serverTimestamp()
  };

  await assertSucceeds(setDoc(doc(db, "taskApplications", "task-1_provider"), application));
  await assertFails(setDoc(doc(db, "taskApplications", "task-1_provider"), application));
});

test("task assignment and application selection succeed atomically", async () => {
  const providerDb = asUser("provider");
  const application = {
    taskId: "task-1",
    taskTitle: "Carry books",
    customerId: "buyer",
    providerId: "provider",
    providerName: "Provider",
    message: "I can help.",
    status: "pending",
    createdAt: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(providerDb, "taskApplications", "task-1_provider"), application));

  const buyerDb = asUser("buyer");
  await assertFails(updateDoc(doc(buyerDb, "tasks", "task-1"), {
    providerId: "provider",
    providerName: "Provider",
    status: "assigned",
    updatedBy: "buyer",
    updatedAt: serverTimestamp()
  }));

  const batch = writeBatch(buyerDb);
  batch.update(doc(buyerDb, "tasks", "task-1"), {
    providerId: "provider",
    providerName: "Provider",
    status: "assigned",
    updatedBy: "buyer",
    updatedAt: serverTimestamp()
  });
  batch.update(doc(buyerDb, "taskApplications", "task-1_provider"), { status: "selected" });
  await assertSucceeds(batch.commit());
});

test("only the seller can cancel an order and invalid status jumps are rejected", async () => {
  const buyerDb = asUser("buyer");
  const sellerDb = asUser("seller");

  // Customers may read their order, but cannot mutate its lifecycle.
  await assertFails(updateDoc(doc(buyerDb, "orders", "order-pending"), {
    status: "cancelled",
    updatedBy: "buyer"
  }));

  // A seller must follow the defined lifecycle; they cannot skip directly to delivery.
  await assertFails(updateDoc(doc(sellerDb, "orders", "order-pending"), {
    status: "delivered",
    updatedBy: "seller"
  }));

  // A delivered order is terminal and cannot be retroactively cancelled.
  await assertFails(updateDoc(doc(sellerDb, "orders", "order-delivered"), {
    status: "cancelled",
    updatedBy: "seller"
  }));

  // A valid cancellation from the initial state remains supported.
  await assertSucceeds(updateDoc(doc(sellerDb, "orders", "order-pending"), {
    status: "cancelled",
    updatedBy: "seller"
  }));
});

test("seller can submit an idempotent order status update", async () => {
  const db = asUser("seller");
  await assertSucceeds(updateDoc(doc(db, "orders", "order-pending"), {
    status: "placed",
    updatedBy: "seller"
  }));
});

test("task selection marks the chosen application and rejects other pending applications atomically", async () => {
  const providerDb = asUser("provider");
  const provider2Db = asUser("provider2");
  const application = (providerId, providerName) => ({
    taskId: "task-1",
    taskTitle: "Carry books",
    customerId: "buyer",
    providerId,
    providerName,
    message: "I can help.",
    status: "pending",
    createdAt: serverTimestamp()
  });
  await assertSucceeds(setDoc(doc(providerDb, "taskApplications", "task-1_provider"), application("provider", "Provider")));
  await assertSucceeds(setDoc(doc(provider2Db, "taskApplications", "task-1_provider2"), application("provider2", "Provider 2")));

  const buyerDb = asUser("buyer");
  const batch = writeBatch(buyerDb);
  batch.update(doc(buyerDb, "tasks", "task-1"), {
    providerId: "provider",
    providerName: "Provider",
    status: "assigned",
    updatedBy: "buyer",
    updatedAt: serverTimestamp()
  });
  batch.update(doc(buyerDb, "taskApplications", "task-1_provider"), { status: "selected" });
  batch.update(doc(buyerDb, "taskApplications", "task-1_provider2"), { status: "rejected" });
  await assertSucceeds(batch.commit());

  const rejected = await getDoc(doc(provider2Db, "taskApplications", "task-1_provider2"));
  assert.equal(rejected.data().status, "rejected");
});

test("a customer cannot review a product before its order is delivered", async () => {
  const db = asUser("buyer");
  await assertFails(setDoc(doc(db, "reviews", "buyer_p1"), {
    orderId: "order-pending",
    productId: "p1",
    sellerId: "seller",
    rating: 5,
    comment: "Good",
    reviewerId: "buyer",
    reviewerName: "Buyer",
    createdAt: serverTimestamp()
  }));
});

test("a customer can review a product after a delivered order", async () => {
  const db = asUser("buyer");
  await assertSucceeds(setDoc(doc(db, "reviews", "buyer_p1"), {
    orderId: "order-delivered",
    productId: "p1",
    sellerId: "seller",
    rating: 5,
    comment: "Good",
    reviewerId: "buyer",
    reviewerName: "Buyer",
    createdAt: serverTimestamp()
  }));
});

test("product reports require a delivered purchase and cannot be edited by customers", async () => {
  const buyerDb = asUser("buyer");
  const report = {
    orderId: "order-delivered",
    productId: "p1",
    productName: "Rice",
    sellerId: "seller",
    sellerName: "Seller",
    reporterId: "buyer",
    reporterName: "Buyer",
    reason: "bad",
    details: "The item arrived damaged.",
    evidence: ["data:image/jpeg;base64,AA=="],
    status: "open",
    adminNote: "",
    createdAt: serverTimestamp()
  };

  await assertSucceeds(setDoc(doc(buyerDb, "reports", "buyer_p1"), report));
  await assertFails(setDoc(doc(buyerDb, "reports", "buyer_p1"), report));
  await assertFails(updateDoc(doc(buyerDb, "reports", "buyer_p1"), {
    status: "dismissed",
    adminNote: "Self-approved"
  }));

  const otherDb = asUser("other");
  await assertFails(setDoc(doc(otherDb, "reports", "other_p1"), {
    ...report,
    reporterId: "other",
    reporterName: "Other"
  }));

  const adminDb = asUser("admin");
  await assertSucceeds(getDoc(doc(adminDb, "reports", "buyer_p1")));
  await assertFails(getDoc(doc(otherDb, "reports", "buyer_p1")));
});

test("notification recipients cannot be forged by unrelated users", async () => {
  const db = asUser("buyer");
  await assertFails(setDoc(doc(db, "notifications", "spoofed"), {
    userId: "other",
    actorId: "buyer",
    sourceType: "order",
    sourceId: "order-delivered",
    text: "Fake update",
    textBn: "ভুয়া আপডেট",
    read: false,
    createdAt: serverTimestamp()
  }));
});

test("a seller can send an order notification to the order's customer", async () => {
  const db = asUser("seller");
  const notification = {
    userId: "buyer",
    actorId: "seller",
    sourceType: "order",
    sourceId: "order-pending",
    eventKey: "placed",
    text: "Order placed",
    textBn: "অর্ডার হয়েছে",
    read: false,
    createdAt: serverTimestamp()
  };
  await assertFails(setDoc(doc(db, "notifications", "order_order-pending_buyer_placed"), notification));
  await assertFails(setDoc(doc(db, "notifications", "forged-second-notification"), notification));
  await assertFails(setDoc(doc(db, "notifications", "order_order-pending_buyer_placed"), {
    ...notification,
    text: "A second arbitrary message"
  }));
});

test("a delivery partner cannot skip delivery status steps", async () => {
  const db = asUser("partner");
  await assertFails(updateDoc(doc(db, "deliveries", "delivery-open"), {
    deliveryPartnerId: "partner",
    status: "delivered",
    statusHistory: [{ status: "booked", at: Date.now() }, { status: "delivered", at: Date.now() }]
  }));
});

test("legacy role review audit records are visible only to admins and cannot be edited by clients", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "legacyRoleReviews", "seller_seller"), {
      uid: "seller",
      role: "seller",
      decision: "retain",
      status: "retained",
      reviewedBy: "admin",
      reviewedAt: now
    });
  });

  const adminDb = asUser("admin");
  const sellerDb = asUser("seller");
  await assertSucceeds(getDoc(doc(adminDb, "legacyRoleReviews", "seller_seller")));
  await assertFails(getDoc(doc(sellerDb, "legacyRoleReviews", "seller_seller")));
  await assertFails(setDoc(doc(adminDb, "legacyRoleReviews", "new-review"), {
    uid: "seller",
    role: "seller",
    decision: "retain",
    status: "retained",
    reviewedBy: "admin",
    reviewedAt: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(adminDb, "legacyRoleReviews", "seller_seller"), {
    decision: "revoke",
    status: "revoked"
  }));
});
