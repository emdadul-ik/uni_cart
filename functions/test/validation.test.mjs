import assert from "node:assert/strict";
import test from "node:test";
import { parseCheckoutPayload } from "../lib/validation.js";

const validPayload = () => ({
  checkoutId: "1f2e3d4c5b6a79880123456789abcdef",
  items: [
    { productId: "rice_01", qty: 2, expectedPrice: 75 }
  ],
  deliveryAddress: "Fazlur Rahman Hall, Room 410",
  phone: "01700000000"
});

test("accepts a valid checkout payload", () => {
  const parsed = parseCheckoutPayload(validPayload());
  assert.equal(parsed.items[0].qty, 2);
  assert.equal(parsed.deliveryAddress, "Fazlur Rahman Hall, Room 410");
});

test("rejects duplicate product IDs", () => {
  const payload = validPayload();
  payload.items.push({ ...payload.items[0] });
  assert.throws(() => parseCheckoutPayload(payload), /duplicate_product/);
});

test("rejects excessive cart size", () => {
  const payload = validPayload();
  payload.items = Array.from({ length: 16 }, (_, index) => ({
    productId: `product_${index}`,
    qty: 1,
    expectedPrice: 10
  }));
  assert.throws(() => parseCheckoutPayload(payload), /invalid_cart_size/);
});

test("rejects invalid quantities and expected prices", () => {
  const invalidQuantity = validPayload();
  invalidQuantity.items[0].qty = 21;
  assert.throws(() => parseCheckoutPayload(invalidQuantity), /invalid_quantity/);

  const invalidPrice = validPayload();
  invalidPrice.items[0].expectedPrice = Number.NaN;
  assert.throws(() => parseCheckoutPayload(invalidPrice), /invalid_expected_price/);
});

test("rejects invalid checkout identifiers and delivery information", () => {
  const invalidId = validPayload();
  invalidId.checkoutId = "bad";
  assert.throws(() => parseCheckoutPayload(invalidId), /invalid_checkout_id/);

  const invalidPhone = validPayload();
  invalidPhone.phone = "phone-number";
  assert.throws(() => parseCheckoutPayload(invalidPhone), /invalid_phone/);

  const punctuationOnlyPhone = validPayload();
  punctuationOnlyPhone.phone = "------";
  assert.throws(() => parseCheckoutPayload(punctuationOnlyPhone), /invalid_phone/);

  const tooShortPhone = validPayload();
  tooShortPhone.phone = "+1 (23)";
  assert.throws(() => parseCheckoutPayload(tooShortPhone), /invalid_phone/);

  const tooLongPhone = validPayload();
  tooLongPhone.phone = "1234567890123456";
  assert.throws(() => parseCheckoutPayload(tooLongPhone), /invalid_phone/);

  const internationalPhone = validPayload();
  internationalPhone.phone = "+880 1700-000000";
  assert.equal(parseCheckoutPayload(internationalPhone).phone, "+880 1700-000000");
});
