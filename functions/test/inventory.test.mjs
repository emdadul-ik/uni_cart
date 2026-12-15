import assert from "node:assert/strict";
import test from "node:test";
import { reserveStock, restoreStock } from "../lib/inventory.js";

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

test("restores cancelled order stock and marks the product available", () => {
  assert.deepEqual(restoreStock(4, 2), {
    stockQty: 6,
    available: true
  });
});

test("rejects stock restoration beyond the configured inventory limit", () => {
  assert.throws(() => restoreStock(100000, 1), /stock_limit_exceeded/);
});

test("rejects invalid stock restoration data", () => {
  assert.throws(() => restoreStock(undefined, 1), /invalid_stock_quantity/);
  assert.throws(() => restoreStock(5, 0), /invalid_return_quantity/);
});
