import { postJson } from "./client";

export const checkoutApi = {
  createSession: (
    orderNumber: string,
    checkout: Record<string, any>,
    consent?: { termsAccepted: boolean; privacyAccepted: boolean; marketingOptIn: boolean; version?: string }
  ) =>
    postJson<{ checkoutUrl: string }>("/api/checkout", { orderNumber, checkout, consent })
};
