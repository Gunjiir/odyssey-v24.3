import Link from "next/link";
import { cookies } from "next/headers";
import { createT, getMessages } from "../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../i18n/locale";
import { Container } from "./Container";

export async function Header() {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);
  return (
    <header className="border-b border-neutral-200 bg-white/80">
      <Container>
        <div className="flex items-center justify-between py-4">
          <Link href="/" className="h3-standard text-primary-900">
            {t("common.brand")}
          </Link>
          <nav className="flex gap-4 small-text">
            <Link href="/choose" className="link">
              {t("common.nav.choose")}
            </Link>
            <Link href="/pricing" className="link">
              {t("common.nav.pricing")}
            </Link>
            <Link href="/faq" className="link">
              {t("common.nav.faq")}
            </Link>
            <Link href="/contact" className="link">
              {t("common.nav.contact")}
            </Link>
            <Link href="/login" className="link">
              {t("common.nav.login")}
            </Link>
          </nav>
        </div>
      </Container>
    </header>
  );
}
