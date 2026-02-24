import { NextResponse } from "next/server";
import { DEFAULT_LOCALE, isLocale } from "../../../i18n/locale";

export async function POST(request: Request) {
  let body: any = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const raw = typeof body?.locale === "string" ? body.locale : "";
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set("odyssey_locale", locale, {
    path: "/",
    sameSite: "lax"
  });
  return response;
}
