import Link from "next/link";
import { Container } from "../../../components/layout/Container";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { cookies } from "next/headers";
import { createT, getMessage, getMessages } from "../../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../../i18n/locale";

type Offer = {
  id: "pdf" | "print" | "pack";
  title: string;
  price: string;
  pdfLine?: string;
  lines: string[];
  cta: string;
  badge?: string;
};

function resolveOfferHref(id: Offer["id"]) {
  if (id === "pack") return "/app?product=pack&print=true&cahier=true";
  if (id === "print") return "/app?product=pdf&print=true&cahier=false";
  return "/app?product=pdf&print=false&cahier=false";
}

export default async function ChoosePackPage() {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);
  const offers = getMessage(messages, fallbackMessages, "offers.options") as Offer[];
  const maxOfferLines = offers.reduce((max, item) => Math.max(max, item.lines.length), 0);

  return (
    <main className="bg-neutral-100">
      <Container>
        <section className="py-16 md:py-24">
          <h1 className="text-3xl font-semibold text-primary-900 md:text-5xl font-heading">
            {t("choosePack.hero.title")}
          </h1>
          <p className="mt-4 text-lg text-neutral-700">{t("choosePack.hero.subtitle")}</p>
          <div className="mt-4 inline-flex flex-wrap gap-2 rounded-full bg-white px-4 py-2 text-xs text-neutral-700 shadow-soft">
            {t("common.trustStrip")}
          </div>
        </section>

        <section className="pb-16 md:pb-24">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-2xl font-semibold text-primary-900">{t("choosePack.sectionTitle")}</h2>
            <div className="inline-flex flex-wrap gap-2 rounded-full bg-white px-4 py-2 text-xs text-neutral-700 shadow-soft">
              {t("common.trustStrip")}
            </div>
          </div>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {offers.map((item) => (
              <Card
                key={item.id}
                className={`flex h-full flex-col justify-between rounded-2xl border shadow-soft ${
                  item.id === "pack"
                    ? "border-primary-600 bg-white p-7 ring-1 ring-primary-500/20 md:p-8"
                    : "border-neutral-200"
                }`}
              >
                <div>
                  {item.badge ? (
                    <span className="inline-flex items-center rounded-full bg-accent-500/30 px-3 py-1 text-xs font-semibold text-primary-900">
                      {item.badge}
                    </span>
                  ) : null}
                  <h3 className="mt-3 text-xl font-semibold text-primary-900">{item.title}</h3>
                  {item.pdfLine ? (
                    <p className="mt-1 text-sm text-neutral-700">{item.pdfLine}</p>
                  ) : null}
                  <p className="mt-3 text-3xl font-semibold text-primary-900">{item.price}</p>
                  <ul className="mt-4 space-y-2 text-sm text-neutral-700">
                    {Array.from({ length: maxOfferLines }).map((_, idx) => {
                      const line = item.lines[idx];
                      return (
                        <li key={`${item.id}-${idx}`} className={line ? "" : "opacity-0"}>
                          • {line ?? "—"}
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="mt-6">
                  <Link href={resolveOfferHref(item.id)} className="block">
                    <Button
                      className={`w-full ${
                        item.id === "pack"
                          ? "bg-accent-500 text-primary-900 hover:bg-accent-400"
                          : "border-primary-600 text-primary-700"
                      }`}
                    >
                      {item.cta}
                    </Button>
                  </Link>
                  {item.id === "pack" ? (
                    <Link href="/pack" className="mt-3 inline-block text-sm text-neutral-700 underline">
                      {t("offers.packLinkLabel")}
                    </Link>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
          <p className="small-text mt-6 text-neutral-700">{t("choosePack.note")}</p>
        </section>
      </Container>
    </main>
  );
}

