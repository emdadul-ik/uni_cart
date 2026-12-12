import assert from "node:assert/strict";
import test from "node:test";
import { reserveStock } from "../lib/inventory.js";

test("reserves stock and keeps the product available when stock remains", () => {
  assert.deepEqual(reserveStock(12, 5), {
    remainingStock: 7,
    available: true
  });
});

test("marks the product unavailable when the last unit is reserved", () => {
  assert.deepEqual(reserveStock(1, 1), {
    remainingStock: 0,
    available: false
  });
});

test("rejects checkout when available stock is insufficient", () => {
  assert.throws(() => reserveStock(2, 3), /insufficient_stock/);
});

test("rejects invalid or uninitialised inventory values", () => {
  for (const stock of [undefined, null, -1, 1.5, "10", 100001]) {
    assert.throws(() => reserveStock(stock, 1), /invalid_stock_quantity/);
  }
});

test("rejects invalid requested quantities", () => {
  for (const qty of [0, -1, 1.5, 21, Number.NaN]) {
    assert.throws(() => reserveStock(10, qty), /invalid_requested_quantity/);
  }
});
