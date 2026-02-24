export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

if (process.env.NODE_ENV !== "production" && !API_BASE_URL) {
  // Allow relative API calls via Next.js proxy in dev.
  console.warn("[odyssey-web] NEXT_PUBLIC_API_BASE_URL not set; using relative /api calls.");
}
