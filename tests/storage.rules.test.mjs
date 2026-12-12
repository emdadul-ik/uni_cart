import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from "@firebase/rules-unit-testing";
import { doc, setDoc, Timestamp } from "firebase/firestore";
import { deleteObject, ref, uploadBytes } from "firebase/storage";

const projectId = "demo-unicart";
const now = Timestamp.now();
let env;

const profile = (uid, roles = ["customer"], suspended = false) => ({
  uid,
  fullName: uid,
  email: `${uid}@example.test`,
  phone: "01700000000",
  photoURL: "",
  roles,
  preferredLanguage: "en",
  suspended,
  createdAt: now,
  updatedAt: now
});

const dbFor = (uid) => env.authenticatedContext(uid).firestore();
const claimsFor = (uid) => ({
  roles: uid === "seller" || uid === "suspended" ? ["customer", "seller"] : ["customer"],
  suspended: uid === "suspended"
});
const storageFor = (uid) => env.authenticatedContext(uid, claimsFor(uid)).storage();
const image = new Blob(["small jpeg fixture"], { type: "image/jpeg" });

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: readFileSync("firebase-rules/firestore.rules", "utf8")
    },
    storage: {
      host: "127.0.0.1",
      port: 9199,
      rules: readFileSync("firebase-rules/storage.rules", "utf8")
    }
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "users", "seller"), profile("seller", ["customer", "seller"])),
      setDoc(doc(db, "users", "buyer"), profile("buyer")),
      setDoc(doc(db, "users", "suspended"), profile("suspended", ["customer", "seller"], true)),
      setDoc(doc(db, "users", "admin"), profile("admin", ["admin"]))
    ]);
  });
});

after(async () => {
  await env?.cleanup();
});

test("only active approved sellers can upload product images into their own UID folder", async () => {
  const sellerStorage = storageFor("seller");
  const buyerStorage = storageFor("buyer");
  const suspendedStorage = storageFor("suspended");
  await assertSucceeds(uploadBytes(ref(sellerStorage, "products/seller/item.jpg"), image));
  await assertFails(uploadBytes(ref(buyerStorage, "products/buyer/item.jpg"), image));
  await assertFails(uploadBytes(ref(buyerStorage, "products/seller/forged.jpg"), image));
  await assertFails(uploadBytes(ref(suspendedStorage, "products/suspended/item.jpg"), image));
});

test("a seller cannot upload into another seller's folder", async () => {
  const storage = storageFor("seller");
  await assertFails(uploadBytes(ref(storage, "products/another-seller/item.jpg"), image));
});

test("non-image uploads are rejected", async () => {
  const storage = storageFor("seller");
  const textFile = new Blob(["not an image"], { type: "text/plain" });
  await assertFails(uploadBytes(ref(storage, "products/seller/not-image.txt"), textFile));
});

test("report evidence Storage path stays closed until upload flow is migrated", async () => {
  const storage = storageFor("buyer");
  await assertFails(uploadBytes(ref(storage, "reports/buyer/report-1/evidence.jpg"), image));
});

test("users can upload their own profile photo but not another user's photo", async () => {
  const storage = storageFor("buyer");
  await assertSucceeds(uploadBytes(ref(storage, "profiles/buyer/profile.jpg"), image));
  await assertFails(uploadBytes(ref(storage, "profiles/buyer/second-profile.jpg"), image));
  await assertFails(uploadBytes(ref(storage, "profiles/seller/forged.jpg"), image));
});
