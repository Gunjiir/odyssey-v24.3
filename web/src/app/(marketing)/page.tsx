import Link from "next/link";
import { cookies } from "next/headers";
import { createT, getMessage, getMessages } from "../../i18n";
import { DEFAULT_LOCALE, isLocale } from "../../i18n/locale";
import { Section } from "../../components/Brand/Section";
import { Divider } from "../../components/Brand/Divider";
import { Card as BrandCard } from "../../components/Brand/Card";
import { Badge } from "../../components/Brand/Badge";
import { Button as BrandButton } from "../../components/Brand/Button";
import { ConstellationMark } from "../../components/Brand/ConstellationMark";

const STYLE_SHOWCASE_IDS = [
  "watercolor_soft",
  "oil_painting",
  "charcoal_pastel",
  "magical_stained_glass",
  "ligne_claire",
  "papercut"
] as const;

type FaqItem = { q: string; a: string };

type TrustCard = { title: string; body: string };

type HowStep = { title: string; body: string };

export default async function MarketingPage() {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const messages = await getMessages(locale);
  const fallbackMessages = locale === DEFAULT_LOCALE ? messages : await getMessages(DEFAULT_LOCALE);
  const t = createT(messages, fallbackMessages);

  const personalizedItems = getMessage(
    messages,
    fallbackMessages,
    "landing.split.personalized.items"
  ) as string[];
  const noPromiseItems = getMessage(
    messages,
    fallbackMessages,
    "landing.split.noPromise.items"
  ) as string[];
  const faqItems = getMessage(messages, fallbackMessages, "landing.faq.items") as FaqItem[];

  const heroChips = [
    t("landing.hero.chip1"),
    t("landing.hero.chip2"),
    t("landing.hero.chip3")
  ];

  const trustCards: TrustCard[] = [
    {
      title: t("landing.trust.cards.noFees.title"),
      body: t("landing.trust.cards.noFees.body")
    },
    {
      title: t("landing.trust.cards.pdf.title"),
      body: t("landing.trust.cards.pdf.body")
    },
    {
      title: t("landing.trust.cards.honest.title"),
      body: t("landing.trust.cards.honest.body")
    }
  ];

  const styleTiles = STYLE_SHOWCASE_IDS.map((id) => ({
    id,
    label: t(`landing.styles.labels.${id}`),
    description: t(`landing.styles.desc.${id}`)
  }));

  const howSteps: HowStep[] = [
    { title: t("landing.how.s1.title"), body: t("landing.how.s1.body") },
    { title: t("landing.how.s2.title"), body: t("landing.how.s2.body") },
    { title: t("landing.how.s3.title"), body: t("landing.how.s3.body") },
    { title: t("landing.how.s4.title"), body: t("landing.how.s4.body") }
  ];

  return (
    <main className="bg-neutral-100">
      <Section>
        <div className="relative">
          <ConstellationMark
            size={160}
            opacity={0.18}
            className="pointer-events-none absolute -top-10 right-0 text-primary-600"
          />
          <div className="grid items-center gap-12 md:grid-cols-[1.1fr_0.9fr]">
            <div>
              <h1 className="h1-editorial text-primary-900">{t("landing.hero.h1")}</h1>
              <p className="h2-standard mt-4 text-neutral-700">{t("landing.hero.sub")}</p>
              <div className="mt-8 flex flex-col items-start gap-3">
                <Link href="/choose-pack">
                  <BrandButton
                    className="w-full md:w-auto"
                    aria-label={t("landing.hero.ctaAria")}
                  >
                    {t("landing.hero.cta")}
                  </BrandButton>
                </Link>
                <p className="small-text text-neutral-700">{t("landing.hero.helper")}</p>
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                {heroChips.map((chip) => (
                  <Badge key={chip}>{chip}</Badge>
                ))}
              </div>
            </div>
            <div className="relative">
              <div
                className="absolute -bottom-4 -right-4 h-full w-full rounded-[28px] bg-neutral-200/70"
                aria-hidden="true"
              />
              <BrandCard className="relative">
                <div className="h-56 rounded-2xl bg-gradient-to-br from-neutral-200 via-neutral-100 to-white" />
                <p className="small-text mt-4 text-neutral-700">{t("landing.hero.mock.title")}</p>
                <ul className="mt-3 space-y-2 text-sm text-neutral-700">
                  <li>• {t("landing.hero.mock.b1")}</li>
                  <li>• {t("landing.hero.mock.b2")}</li>
                  <li>• {t("landing.hero.mock.b3")}</li>
                </ul>
              </BrandCard>
            </div>
          </div>
        </div>
      </Section>

      <Section tone="muted">
        <h2 className="h2-standard text-primary-900">{t("landing.trust.title")}</h2>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {trustCards.map((card) => (
            <BrandCard key={card.title} interactive className="h-full">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-500/30 text-primary-900">
                  <span className="h-2 w-2 rounded-full bg-accent-500" />
                </span>
                <h3 className="text-lg font-semibold text-primary-900">{card.title}</h3>
              </div>
              <p className="body-text mt-3 text-neutral-700">{card.body}</p>
            </BrandCard>
          ))}
        </div>
      </Section>

      <Section>
        <Divider />
        <div className="grid gap-6 md:grid-cols-2">
          <BrandCard className="bg-neutral-100">
            <h3 className="text-xl font-semibold text-primary-900">
              {t("landing.split.personalized.title")}
            </h3>
            <ul className="mt-4 space-y-2 text-sm text-neutral-700">
              {personalizedItems.map((line) => (
                <li key={line}>• {line}</li>
              ))}
            </ul>
          </BrandCard>
          <BrandCard className="bg-neutral-100">
            <h3 className="text-xl font-semibold text-primary-900">
              {t("landing.split.noPromise.title")}
            </h3>
            <ul className="mt-4 space-y-2 text-sm text-neutral-700">
              {noPromiseItems.map((line) => (
                <li key={line}>• {line}</li>
              ))}
            </ul>
          </BrandCard>
        </div>
      </Section>

      <Section tone="muted">
        <Divider tone="muted" />
        <div className="max-w-3xl">
          <h2 className="h2-standard text-primary-900">{t("landing.styles.title")}</h2>
          <p className="body-text mt-3 text-neutral-700">{t("landing.styles.sub")}</p>
        </div>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {styleTiles.map((style) => (
            <BrandCard key={style.id} interactive>
              <div className="h-28 rounded-xl bg-gradient-to-br from-neutral-200 via-neutral-100 to-white" />
              <p className="mt-4 text-base font-semibold text-primary-900">{style.label}</p>
              <p className="small-text mt-2 text-neutral-700">{style.description}</p>
            </BrandCard>
          ))}
        </div>
      </Section>

      <Section>
        <Divider />
        <h2 className="h2-standard text-primary-900">{t("landing.how.title")}</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {howSteps.map((step, index) => (
            <BrandCard key={step.title} interactive className="h-full">
              <p className="small-text text-neutral-700">{index + 1}</p>
              <h3 className="mt-3 text-lg font-semibold text-primary-900">{step.title}</h3>
              <p className="small-text mt-2 text-neutral-700">{step.body}</p>
            </BrandCard>
          ))}
        </div>
      </Section>

      <Section tone="muted">
        <Divider tone="muted" />
        <h2 className="h2-standard text-primary-900">{t("landing.faq.title")}</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {faqItems.map((item) => (
            <details
              key={item.q}
              className="group rounded-xl border border-neutral-200 bg-white p-5 shadow-soft transition-all duration-150 ease-out hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:transform-none"
            >
              <summary className="flex cursor-pointer items-center justify-between text-base font-semibold text-primary-900">
                <span>{item.q}</span>
                <span className="ml-4 text-neutral-500 transition-transform duration-150 group-open:rotate-45 motion-reduce:transition-none">
                  +
                </span>
              </summary>
              <p className="body-text mt-3 text-neutral-700">{item.a}</p>
            </details>
          ))}
        </div>
      </Section>
    </main>
  );
}
