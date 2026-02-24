import { Container } from "../../../components/layout/Container";
import { PersonalizeForm } from "../../../components/shop/PersonalizeForm";
import { cookies } from "next/headers";
import { createT, getMessages } from "../../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../../i18n/locale";

export default async function PersonalizePage() {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);

  return (
    <Container>
      <div className="py-16 md:py-24">
        <h1 className="h2-standard text-primary-900">{t("personalize.title")}</h1>
        <p className="mt-2 body-text text-neutral-700">{t("personalize.subtitle")}</p>
        <div className="mt-8">
          <PersonalizeForm />
        </div>
      </div>
    </Container>
  );
}
