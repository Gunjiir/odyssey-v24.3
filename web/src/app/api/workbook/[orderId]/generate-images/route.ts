import { NextResponse } from "next/server";

const backendUrl = process.env.BACKEND_API_BASE_URL ?? "";

export const POST = async (
  _request: Request,
  context: { params: { orderNumber: string } }
) => {
  if (!backendUrl) {
    return NextResponse.json(
      { error: "BACKEND_API_BASE_URL is not configured" },
      { status: 500 }
    );
  }
  const { orderNumber } = context.params;
  const res = await fetch(
    `${backendUrl}/api/workbook/${encodeURIComponent(orderNumber)}/generate-images`,
    {
    method: "POST"
  }
  );
  const data = await res.json().catch(() => ({}));
  return NextResponse.json(data, { status: res.status });
};
