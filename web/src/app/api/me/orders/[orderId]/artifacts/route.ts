import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";

export const GET = async (
  request: Request,
  { params }: { params: { orderNumber: string } }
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
  const res = await fetch(
    `${backendUrl}/api/me/orders/${encodeURIComponent(params.orderNumber)}/artifacts`,
    {
      method: "GET",
      headers
    }
  );
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return NextResponse.json(data, { status: res.status });
};
