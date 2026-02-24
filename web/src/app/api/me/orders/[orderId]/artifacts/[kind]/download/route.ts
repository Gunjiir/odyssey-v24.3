import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";

export const GET = async (
  request: Request,
  { params }: { params: { orderNumber: string; kind: string } }
) => {
  if (!backendUrl) {
    return NextResponse.json(
      { error: "BACKEND_API_BASE_URL is not configured" },
      { status: 500 }
    );
  }
  const headers: Record<string, string> = {};
  const cookie = request.headers.get("cookie");
  const authorization = request.headers.get("authorization");
  if (cookie) headers.cookie = cookie;
  if (authorization) headers.authorization = authorization;
  const target = `${backendUrl}/api/me/orders/${encodeURIComponent(
    params.orderNumber
  )}/artifacts/${encodeURIComponent(params.kind)}/download`;
  const res = await fetch(target, { method: "GET", headers });
  const nextHeaders = new Headers(res.headers);
  nextHeaders.set("Cache-Control", "no-store");
  return new NextResponse(res.body, { status: res.status, headers: nextHeaders });
};
