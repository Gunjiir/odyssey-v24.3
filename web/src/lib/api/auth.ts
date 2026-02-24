import { postJson, getJson } from "./client";
import type { MeResponse } from "../types/api";

export const authApi = {
  register: (email: string, password: string, name?: string) =>
    postJson("/auth/register", { email, password, name }),
  login: (email: string, password: string) => postJson("/auth/login", { email, password }),
  logout: () => postJson("/auth/logout"),
  me: () => getJson<MeResponse>("/me")
};
