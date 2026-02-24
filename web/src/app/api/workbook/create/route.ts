import { NextResponse } from "next/server";

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";

export const POST = async (request: Request) => {
  if (!backendUrl) {
    return NextResponse.json(
      { error: "BACKEND_API_BASE_URL is not configured" },
      { status: 500 }
    );
  }
  const body = await request.json();
  const res = await fetch(`${backendUrl}/api/workbook/create`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  return NextResponse.json(data, { status: res.status });
};
