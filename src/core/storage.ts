import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "./firebase";

export async function uploadPublicImage(
  folder: "products" | "profiles",
  uid: string,
  blob: Blob,
  objectName?: string
): Promise<string> {
  if (!storage) throw new Error("storage_not_configured");
  if (!/^image\/(jpeg|png|webp)$/.test(blob.type) || blob.size > 3 * 1024 * 1024) {
    throw new Error("invalid_image");
  }
  const fileName = objectName || `${crypto.randomUUID()}.jpg`;
  if (!/^[a-zA-Z0-9_-]+\.jpg$/.test(fileName)) throw new Error("invalid_image_name");
  const imageRef = ref(storage, `${folder}/${uid}/${fileName}`);
  await uploadBytes(imageRef, blob, {
    contentType: blob.type,
    cacheControl: folder === "profiles" ? "private,no-cache,max-age=0" : "public,max-age=31536000"
  });
  return getDownloadURL(imageRef);
}

export async function removePublicImage(url?: string): Promise<void> {
  if (!storage || !url || !url.startsWith("https://firebasestorage.googleapis.com/")) return;
  try {
    await deleteObject(ref(storage, url));
  } catch {
    // A stale or already-removed image must not block the database operation.
  }
}
