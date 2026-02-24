import { findOrderByNumber } from "./orderLookup.js";

export async function assertUserOwnsOrder(userId: string, orderNumber: string) {
  const order = await findOrderByNumber(orderNumber);
  if (!order || order.userId !== userId) {
    const err = new Error("Order not found");
    (err as any).statusCode = 404;
    throw err;
  }
  return order;
}
