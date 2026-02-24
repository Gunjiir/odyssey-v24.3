import { deleteJson } from "./client";

export const accountApi = {
  deleteAccount: () => deleteJson<{ ok: boolean }>("/me/account")
};
