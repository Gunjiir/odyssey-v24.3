import { API_BASE_URL } from "../config/env";

export class ApiError extends Error {
  status: number;
  details?: any;
  constructor(message: string, status: number, details?: any) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isBrowser = typeof window !== "undefined";
  const base = !isBrowser && API_BASE_URL ? API_BASE_URL : "";
  const res = await fetch(`${base}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    },
    ...init
  });
  if (!res.ok) {
    const text = await res.text();
    throw new ApiError(text || res.statusText, res.status);
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return res.json() as Promise<T>;
  }
  return (await res.text()) as unknown as T;
}

export function getJson<T>(path: string) {
  return request<T>(path, { method: "GET" });
}

export function postJson<T>(path: string, body?: any) {
  return request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });
}

export function deleteJson<T>(path: string) {
  return request<T>(path, { method: "DELETE" });
}

export async function downloadFile(path: string, init?: RequestInit): Promise<Blob> {
  const isBrowser = typeof window !== "undefined";
  const base = !isBrowser && API_BASE_URL ? API_BASE_URL : "";
  const res = await fetch(`${base}${path}`, { credentials: "include", ...(init ?? {}) });
  if (!res.ok) throw new ApiError(res.statusText, res.status);
  return res.blob();
}
