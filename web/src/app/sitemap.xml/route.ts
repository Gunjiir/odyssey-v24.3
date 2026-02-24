import { NextResponse } from "next/server";
import { LOCALES } from "../../i18n/locale";

const PATHS = ["/", "/pricing", "/faq", "/contact", "/cgv", "/privacy"];

function buildXml(urls: string[]) {
  const body = urls
    .map((url) => `<url><loc>${url}</loc></url>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`;
}

export async function GET() {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const urls = LOCALES.flatMap((locale) =>
    PATHS.map((path) => `${baseUrl}${path}?lang=${locale}`)
  );
  return new NextResponse(buildXml(urls), {
    headers: {
      "Content-Type": "application/xml"
    }
  });
}
