import { useQuery } from "@tanstack/react-query";
import { ordersApi } from "../api/orders";

export function useOrderStatus(id: string) {
  return useQuery({
    queryKey: ["order-status", id],
    queryFn: () => ordersApi.status(id),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      return state === "ready" || state === "issue" ? false : 4000;
    }
  });
}
