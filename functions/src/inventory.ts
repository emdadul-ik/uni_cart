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
