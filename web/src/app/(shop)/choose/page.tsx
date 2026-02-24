import { Container } from "../../../components/layout/Container";
import { Card } from "../../../components/ui/Card";
import Link from "next/link";
import { cookies } from "next/headers";
import { createT, getMessage, getMessages } from "../../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../../i18n/locale";

type ProductOption = { label: string; hint: string; value: string };

export default async function ChoosePage() {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);
  const products = getMessage(messages, fallbackMessages, "choose.products") as ProductOption[];

  return (
    <div className="bg-bgWarm">
      <Container>
        <div className="py-6 md:py-12">
          <h1 className="h2-standard text-textMain">{t("choose.title")}</h1>
          <p className="body-text mt-2 text-textMuted">{t("choose.subtitle")}</p>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {products.map((item) => (
              <Card
                key={item.value}
                className={item.value === "PACK_PDF" ? "border-accentHoney/40" : ""}
              >
                <h3 className="h3-standard text-textMain">{item.label}</h3>
                <p className="body-text mt-2 text-textMuted">{item.hint}</p>
                <Link
                  href={`/personalize?product=${item.value}`}
                  className="mt-6 inline-block rounded-xl bg-primaryBlue px-4 py-2 small-text text-white transition hover:bg-accentHoney"
                >
                  {t("choose.cta")}
                </Link>
              </Card>
            ))}
          </div>
        </div>
      </Container>
    </div>
  );
}
