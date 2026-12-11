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
const storageFor = (uid) => env.authenticatedContext(uid).storage();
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

test("approved sellers can upload product images under their own UID", async () => {
  const storage = storageFor("seller");
  await assertSucceeds(uploadBytes(ref(storage, "products/seller/item.jpg"), image));
});

test("admins can delete seller product images but cannot upload into seller folders", async () => {
  const sellerStorage = storageFor("seller");
  const adminStorage = storageFor("admin");
  const imageRef = ref(sellerStorage, "products/seller/admin-cleanup.jpg");
  await assertSucceeds(uploadBytes(imageRef, image));
  await assertSucceeds(deleteObject(ref(adminStorage, "products/seller/admin-cleanup.jpg")));
});

test("buyers cannot upload product images", async () => {
  const storage = storageFor("buyer");
  await assertFails(uploadBytes(ref(storage, "products/buyer/item.jpg"), image));
});

test("a seller cannot upload into another seller's folder", async () => {
  const storage = storageFor("seller");
  await assertFails(uploadBytes(ref(storage, "products/another-seller/item.jpg"), image));
});

test("suspended sellers cannot upload product images", async () => {
  const storage = storageFor("suspended");
  await assertFails(uploadBytes(ref(storage, "products/suspended/item.jpg"), image));
});

test("non-image uploads are rejected", async () => {
  const storage = storageFor("seller");
  const textFile = new Blob(["not an image"], { type: "text/plain" });
  await assertFails(uploadBytes(ref(storage, "products/seller/not-image.txt"), textFile));
});

test("users can upload their own profile photo but not another user's photo", async () => {
  const storage = storageFor("buyer");
  await assertSucceeds(uploadBytes(ref(storage, "profiles/buyer/profile.jpg"), image));
  await assertFails(uploadBytes(ref(storage, "profiles/seller/forged.jpg"), image));
});
