import Link from "next/link";
import { Container } from "../../../components/layout/Container";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { cookies } from "next/headers";
import { createT, getMessage, getMessages } from "../../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../../i18n/locale";

export default async function PackPage() {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);
  const valueLines = getMessage(messages, fallbackMessages, "pack.valueLines") as string[];

  return (
    <main className="bg-neutral-100">
      <Container>
        <section className="py-16 md:py-24">
          <div className="rounded-2xl bg-white p-8 shadow-soft md:p-12">
            <h1 className="text-4xl font-semibold text-primary-900 md:text-5xl font-heading">
              {t("pack.title")}
            </h1>
            <p className="mt-3 text-lg text-neutral-700">{t("pack.subtitle")}</p>
            <p className="mt-6 text-3xl font-semibold text-primary-900">{t("pack.priceLine")}</p>
            <div className="mt-4 inline-flex flex-wrap gap-2 rounded-full bg-neutral-100 px-4 py-2 text-xs text-neutral-700 shadow-soft">
              {t("pack.trust")}
            </div>
          </div>
        </section>

        <section className="pb-16 md:pb-24">
          <Card className="rounded-2xl border border-primary-600/40 p-8 shadow-soft">
            <ul className="space-y-2 text-sm text-neutral-700">
              {valueLines.map((line) => (
                <li key={line}>• {line}</li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-neutral-700">{t("pack.closing")}</p>
            <div className="mt-6">
              <Link href="/app?product=pack&print=true&cahier=true">
                <Button className="w-full rounded-xl bg-accent-500 text-primary-900 hover:bg-accent-400 md:w-auto">
                  {t("pack.cta")}
                </Button>
              </Link>
            </div>
          </Card>
        </section>
      </Container>
    </main>
  );
}

