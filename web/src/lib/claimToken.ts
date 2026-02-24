const STORAGE_KEY = "odyssey_claim_token";
const canStore = process.env.NODE_ENV !== "production";

export function getClaimToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setClaimToken(token: string) {
  if (typeof window === "undefined") return;
  if (!canStore) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, token);
  } catch {
    // ignore storage failures
  }
}

export function clearClaimToken() {
  if (typeof window === "undefined") return;
  if (!canStore) return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}
