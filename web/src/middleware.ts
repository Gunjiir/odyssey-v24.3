import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { parseLangParam } from "./i18n/langParam";

export function middleware(request: NextRequest) {
  const { locale, cleanedUrl } = parseLangParam(request.nextUrl.toString());
  if (locale) {
    const response = NextResponse.redirect(cleanedUrl);
    response.cookies.set("odyssey_locale", locale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365
    });
    return response;
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sitemap.xml).*)"]
};
