import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";

export const POST = async (request: Request) => {
  if (!backendUrl) {
    return NextResponse.json(
      { error: "BACKEND_API_BASE_URL is not configured" },
      { status: 500 }
    );
  }
  const body = await request.text();
  const headers: Record<string, string> = { "content-type": "application/json" };
  const cookie = request.headers.get("cookie");
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${backendUrl}/api/claim/session`, {
    method: "POST",
    headers,
    body
  });
  const text = await res.text();
  const nextRes = new NextResponse(text, { status: res.status });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) nextRes.headers.set("set-cookie", setCookie);
  return nextRes;
};
