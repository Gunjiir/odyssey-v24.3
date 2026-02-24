import "./globals.css";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Playfair_Display, Inter } from "next/font/google";
import { Header } from "../components/layout/Header";
import { Footer } from "../components/layout/Footer";
import { Providers } from "../components/Providers";
import { I18nProvider } from "../i18n/I18nProvider";
import { DEFAULT_LOCALE, isLocale, LOCALES } from "../i18n/locale";
import { getSeo } from "../i18n/seo";

const headingFont = Playfair_Display({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-heading",
  display: "swap"
});

const bodyFont = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
  display: "swap"
});

export async function generateMetadata(): Promise<Metadata> {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const seo = await getSeo(locale);
  return {
    title: seo.title,
    description: seo.description,
    openGraph: {
      title: seo.ogTitle,
      description: seo.ogDescription
    },
    twitter: {
      title: seo.ogTitle,
      description: seo.ogDescription
    }
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return (
    <html lang={locale}>
      <head>
        {LOCALES.map((lang) => (
          <link key={lang} rel="alternate" hrefLang={lang} href={`${baseUrl}/?lang=${lang}`} />
        ))}
        <link rel="alternate" hrefLang="x-default" href={`${baseUrl}/?lang=${DEFAULT_LOCALE}`} />
      </head>
      <body className={`${headingFont.variable} ${bodyFont.variable} font-sans`}>
        <I18nProvider locale={locale}>
          <Providers>
            <Header />
            <div className="content">{children}</div>
            <Footer />
          </Providers>
        </I18nProvider>
      </body>
    </html>
  );
}
