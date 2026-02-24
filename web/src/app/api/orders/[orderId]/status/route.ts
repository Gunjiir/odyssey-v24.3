import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";

export const GET = async (
  _req: Request,
  { params }: { params: { orderId: string } }
) => {
  if (!backendUrl) {
    return NextResponse.json(
      { error: "BACKEND_API_BASE_URL is not configured" },
      { status: 500 }
    );
  }
  const res = await fetch(
    `${backendUrl}/api/orders/${encodeURIComponent(params.orderId)}/status`,
    { method: "GET", cache: "no-store" }
  );
  const data = await res.json().catch(() => ({}));
  return NextResponse.json(data, {
    status: res.status,
    headers: { "Cache-Control": "no-store" }
  });
};
