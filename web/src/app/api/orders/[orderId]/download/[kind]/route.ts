import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";

export const GET = async (
  req: Request,
  { params }: { params: { orderId: string; kind: string } }
) => {
  if (!backendUrl) {
    return NextResponse.json(
      { error: "BACKEND_API_BASE_URL is not configured" },
      { status: 500 }
    );
  }
  const url = new URL(req.url);
  const query = url.search ?? "";
  const target = `${backendUrl}/api/orders/${encodeURIComponent(
    params.orderId
  )}/download/${encodeURIComponent(params.kind)}${query}`;
  const res = await fetch(target, { method: "GET" });
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "no-store");
  return new NextResponse(res.body, { status: res.status, headers });
};
