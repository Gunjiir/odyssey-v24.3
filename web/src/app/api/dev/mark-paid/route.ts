import { NextResponse } from "next/server";

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";
const devSecret = process.env.ODYSSEY_DEV_SECRET ?? "";

export const POST = async (request: Request) => {
  if (!backendUrl) {
    return NextResponse.json(
      { error: "BACKEND_API_BASE_URL is not configured" },
      { status: 500 }
    );
  }
  const body = await request.json();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (devSecret) {
    headers["x-odyssey-dev-secret"] = devSecret;
  }
  const res = await fetch(`${backendUrl}/api/dev/mark-paid`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  return NextResponse.json(data, { status: res.status });
};
