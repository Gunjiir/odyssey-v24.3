import { Container } from "./Container";
import Link from "next/link";
import { cookies } from "next/headers";
import { createT, getMessages } from "../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../i18n/locale";

export async function Footer() {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);
  return (
    <footer className="border-t border-neutral-200 py-10">
      <Container>
        <div className="flex flex-col gap-3 small-text text-neutral-700 md:flex-row md:items-center md:justify-between">
          <p>{t("common.footer.rights")}</p>
          <div className="flex flex-wrap gap-4">
            <Link href="/faq" className="hover:text-primary-900">
              {t("common.footer.links.faq")}
            </Link>
            <Link href="/contact" className="hover:text-primary-900">
              {t("common.footer.links.contact")}
            </Link>
            <Link href="/privacy" className="hover:text-primary-900">
              {t("common.footer.links.privacy")}
            </Link>
            <Link href="/cgv" className="hover:text-primary-900">
              {t("common.footer.links.cgv")}
            </Link>
            <Link href="/legal/refunds" className="hover:text-primary-900">
              {t("common.footer.links.refunds")}
            </Link>
          </div>
        </div>
      </Container>
    </footer>
  );
}
