import { postJson } from "./client";

export const claimApi = {
  claim: async (token: string) => {
    try {
      return await postJson<{ orderNumber: string }>("/claim", { token });
    } catch {
      return await postJson<{ orderNumber: string }>(`/claim/${token}`, {});
    }
  }
};
