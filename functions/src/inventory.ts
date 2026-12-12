export type StockReservation = {
  remainingStock: number;
  available: boolean;
};

export function reserveStock(currentStock: unknown, requestedQty: number): StockReservation {
  if (typeof currentStock !== "number" ||
      !Number.isInteger(currentStock) ||
      currentStock < 0 ||
      currentStock > 100000) {
    throw new Error("invalid_stock_quantity");
  }

  if (!Number.isInteger(requestedQty) || requestedQty < 1 || requestedQty > 20) {
    throw new Error("invalid_requested_quantity");
  }

  if (currentStock < requestedQty) {
    throw new Error("insufficient_stock");
  }

  const remainingStock = currentStock - requestedQty;
  return {
    remainingStock,
    available: remainingStock > 0
  };
}

export type StockRestore = {
  stockQty: number;
  available: true;
};

export function restoreStock(currentStock: unknown, returnedQty: number): StockRestore {
  if (typeof currentStock !== "number" ||
      !Number.isInteger(currentStock) ||
      currentStock < 0 ||
      currentStock > 100000) {
    throw new Error("invalid_stock_quantity");
  }

  if (!Number.isInteger(returnedQty) || returnedQty < 1 || returnedQty > 20) {
    throw new Error("invalid_return_quantity");
  }

  const stockQty = currentStock + returnedQty;
  if (stockQty > 100000) {
    throw new Error("stock_limit_exceeded");
  }

  return { stockQty, available: true };
}
