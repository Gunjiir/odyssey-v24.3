import { useQuery } from "@tanstack/react-query";
import { ordersApi } from "../api/orders";

export function useOrder(id: string) {
  return useQuery({ queryKey: ["order", id], queryFn: () => ordersApi.get(id), enabled: Boolean(id) });
}
