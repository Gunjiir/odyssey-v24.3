import Link from "next/link";
import { Container } from "../../../components/layout/Container";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { cookies } from "next/headers";
import { createT, getMessage, getMessages } from "../../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../../i18n/locale";

type FaqItem = { q: string; a: string };

export default async function FaqPage() {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);
  const faqs = getMessage(messages, fallbackMessages, "faq.items") as FaqItem[];

  return (
    <main className="bg-bgWarm">
      <Container>
        <section className="py-12 md:py-16">
          <h1 className="text-4xl font-semibold text-textMain md:text-5xl">{t("faq.title")}</h1>
          <p className="mt-3 text-lg text-textMuted">{t("faq.subtitle")}</p>
        </section>

        <section className="pb-12">
          <div className="grid gap-6 md:grid-cols-2">
            {faqs.map((item) => (
              <Card key={item.q} className="rounded-2xl border border-black/5 shadow-softShadow">
                <h2 className="text-xl font-semibold text-textMain">{item.q}</h2>
                <p className="body-text mt-3 text-textMuted">{item.a}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="pb-16">
          <div className="rounded-2xl bg-white p-6 shadow-softShadow md:p-8">
            <p className="small-text text-textMuted">{t("common.trustStripShort")}</p>
            <div className="mt-4">
              <Link href="/contact">
                <Button className="w-full bg-primaryBlue text-white hover:bg-primaryBlue/90 md:w-auto">
                  {t("faq.cta")}
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </Container>
    </main>
  );
}
