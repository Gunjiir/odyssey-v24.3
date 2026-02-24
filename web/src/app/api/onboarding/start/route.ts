import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";

async function proxy(req: Request, path: string, method: string) {
  if (!backendUrl) {
    return NextResponse.json(
      { error: "BACKEND_API_BASE_URL is not configured" },
      { status: 500 }
    );
  }
  const rawBody = method === "GET" ? undefined : await req.text();
  const body =
    method === "GET" ? undefined : rawBody && rawBody.trim().length > 0 ? rawBody : "{}";
  const res = await fetch(`${backendUrl}${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body
  });
  const text = await res.text();
  return new NextResponse(text, {
    status: res.status,
    headers: { "Content-Type": res.headers.get("content-type") ?? "application/json" }
  });
}export const POST = async (req: Request) => proxy(req, "/api/onboarding/start", "POST");
