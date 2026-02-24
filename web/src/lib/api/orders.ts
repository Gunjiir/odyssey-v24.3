import { getJson } from "./client";
import type { OrderSummary, OrderDetail, OrderStatus, ArtifactsAvailability } from "../types/api";

export const ordersApi = {
  list: () => getJson<{ orders: OrderSummary[] }>("/api/dashboard"),
  get: (orderNumber: string) => getJson<OrderDetail>(`/api/dashboard/orders/${orderNumber}`),
  status: (orderNumber: string) =>
    getJson<OrderStatus>(`/api/orders/${orderNumber}/status`),
  artifacts: (orderNumber: string) =>
    getJson<ArtifactsAvailability>(`/api/me/orders/${orderNumber}/artifacts`)
};
