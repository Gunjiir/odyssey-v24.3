import { useQuery } from "@tanstack/react-query";
import { ordersApi } from "../api/orders";

export function useOrders(enabled = true) {
  return useQuery({ queryKey: ["orders"], queryFn: ordersApi.list, enabled });
}
