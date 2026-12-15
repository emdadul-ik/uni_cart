export type CheckoutItemInput = {
  productId: string;
  qty: number;
  expectedPrice: number;
};

export type CheckoutPayload = {
  checkoutId: string;
  items: CheckoutItemInput[];
  deliveryAddress: string;
  phone: string;
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseCheckoutPayload(value: unknown): CheckoutPayload {
  if (!isRecord(value)) {
    throw new Error("invalid_checkout_payload");
  }

  const checkoutId = value.checkoutId;
  const deliveryAddress = typeof value.deliveryAddress === "string"
    ? value.deliveryAddress.trim()
    : "";
  const phone = typeof value.phone === "string" ? value.phone.trim() : "";

  if (typeof checkoutId !== "string" || !/^[A-Za-z0-9_-]{20,64}$/.test(checkoutId)) {
    throw new Error("invalid_checkout_id");
  }

  if (!deliveryAddress || deliveryAddress.length > 120) {
    throw new Error("invalid_delivery_address");
  }

  const phoneDigits = phone.replace(/\D/g, "");
  if (!/^[0-9+() -]{6,30}$/.test(phone) ||
      phoneDigits.length < 6 || phoneDigits.length > 15) {
    throw new Error("invalid_phone");
  }

  if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 15) {
    throw new Error("invalid_cart_size");
  }

  const seen = new Set<string>();
  const items: CheckoutItemInput[] = value.items.map((raw): CheckoutItemInput => {
    if (!isRecord(raw)) {
      throw new Error("invalid_cart_item");
    }

    const productId = raw.productId;
    const qty = raw.qty;
    const expectedPrice = raw.expectedPrice;

    if (typeof productId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(productId)) {
      throw new Error("invalid_product_id");
    }

    if (seen.has(productId)) {
      throw new Error("duplicate_product");
    }
    seen.add(productId);

    if (!Number.isInteger(qty) || typeof qty !== "number" || qty < 1 || qty > 20) {
      throw new Error("invalid_quantity");
    }

    if (typeof expectedPrice !== "number" || !Number.isFinite(expectedPrice) ||
        expectedPrice <= 0 || expectedPrice > 1_000_000_000) {
      throw new Error("invalid_expected_price");
    }

    return { productId, qty, expectedPrice };
  });

  return { checkoutId, items, deliveryAddress, phone };
}
