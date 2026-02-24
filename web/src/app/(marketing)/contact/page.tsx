import { Container } from "../../../components/layout/Container";
import { cookies } from "next/headers";
import { createT, getMessages } from "../../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../../i18n/locale";
import { SupportForm } from "../../../components/support/SupportForm";

type PageProps = {
  searchParams?: Record<string, string | string[] | undefined>;
};

export default async function ContactPage({ searchParams }: PageProps) {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);
  const orderNumberRaw = searchParams?.orderNumber ?? searchParams?.order ?? "";
  const orderNumber =
    typeof orderNumberRaw === "string"
      ? orderNumberRaw
      : Array.isArray(orderNumberRaw)
      ? orderNumberRaw[0]
      : "";

  return (
    <main className="bg-bgWarm">
      <Container>
        <section className="py-12 md:py-16">
          <h1 className="text-4xl font-semibold text-textMain md:text-5xl">{t("contact.title")}</h1>
          <p className="mt-3 text-lg text-textMuted">{t("contact.subtitle")}</p>
          <p className="body-text mt-6 text-textMuted">{t("contact.lead")}</p>
          <SupportForm defaultOrderNumber={orderNumber} />
          <p className="small-text mt-6 text-textMuted">{t("contact.helperEmail")}</p>
          <p className="small-text mt-4 text-textMuted">{t("contact.note")}</p>
        </section>
      </Container>
    </main>
  );
}
