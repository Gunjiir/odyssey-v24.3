import type { GelatoOrderPayload, GelatoOrderResponse } from "./client.js";

export async function quoteOrder(payload: GelatoOrderPayload) {
  return {
    id: `quote_${payload.orderReferenceId}`,
    currency: payload.currency ?? "EUR",
    total: 0
  };
}

export async function createOrder(
  payload: GelatoOrderPayload,
  _options?: { idempotencyKey?: string }
): Promise<GelatoOrderResponse> {
  return {
    id: `gelato_${payload.orderReferenceId}`,
    status: "created"
  };
}
