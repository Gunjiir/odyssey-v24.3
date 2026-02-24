"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "../../i18n/useI18n";
import styles from "./review.module.css";
import { fetchJson } from "../../lib/api";

type CheckoutResponse = { checkoutUrl?: string };

export default function ReviewPage() {
  const { t, rich, get } = useI18n();
  const tr = (key: string) => t(`review.${key}`);
  const router = useRouter();
  const params = useSearchParams();
  const orderNumber = params.get("orderNumber");
  const sessionId = params.get("sessionId");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);

  const recap = useMemo(() => {
    if (typeof window === "undefined") return null;
    const stored = window.localStorage.getItem("odyssey:v1:parentForm");
    return stored ? JSON.parse(stored) : null;
  }, []);

  const handlePay = async () => {
    if (!orderNumber) return;
    setLoading(true);
    setError(null);
    if (!consentAccepted) {
      setConsentError(tr("consentError"));
      setLoading(false);
      return;
    }
    setConsentError(null);
    try {
      const response = await fetchJson<CheckoutResponse>("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          orderNumber,
          consent: {
            termsAccepted: true,
            privacyAccepted: true,
            marketingOptIn,
            version: "v1"
          }
        })
      });
      if (response.checkoutUrl) {
        window.location.href = response.checkoutUrl;
        return;
      }
      throw new Error("No checkoutUrl");
    } catch {
      setError(tr("errorNotConfigured"));
      router.push(
        `/status?orderNumber=${encodeURIComponent(orderNumber)}&sessionId=${encodeURIComponent(
          sessionId ?? ""
        )}`
      );
    } finally {
      setLoading(false);
    }
  };

  const guarantees = get("review.guarantees") as string[];

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <h1 className="h1-editorial">{tr("title")}</h1>
        <p>{tr("subtitle")}</p>
      </div>
      <section className={styles.card}>
        <h2 className="h2-standard">{tr("recapTitle")}</h2>
        {recap ? (
          <ul>
            <li>{tr("recapLabels.child")}: {recap.CHILD_NAME}</li>
            <li>{tr("recapLabels.age")}: {recap.CHILD_AGE}</li>
            <li>{tr("recapLabels.universe")}: {recap.UNIVERSE_CATEGORY}</li>
            <li>{tr("recapLabels.passions")}: {[recap.PASSION_1, recap.PASSION_2].filter(Boolean).join(", ")}</li>
            <li>{tr("recapLabels.fear")}: {recap.FEAR_TO_SOLVE}</li>
          </ul>
        ) : (
          <p>{tr("recapEmpty")}</p>
        )}
      </section>
      <section className={styles.card}>
        <h2 className="h2-standard">{tr("guaranteesTitle")}</h2>
        <ul>
          {guarantees.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      {error ? <div className={styles.error}>{error}</div> : null}
      <section className={styles.card}>
        <h2 className="h2-standard">{tr("consentTitle")}</h2>
        <div className={styles.consentBlock}>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => {
                setConsentAccepted(e.target.checked);
                if (e.target.checked) setConsentError(null);
              }}
            />
            <span>
              {rich("review.consent.accept", {
                cgv: (chunks) => (
                  <a href="/cgv" className={styles.consentLink}>
                    {chunks}
                  </a>
                ),
                privacy: (chunks) => (
                  <a href="/privacy" className={styles.consentLink}>
                    {chunks}
                  </a>
                )
              })}
            </span>
          </label>
          {consentError ? <div className={styles.error}>{consentError}</div> : null}
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={marketingOptIn}
              onChange={(e) => setMarketingOptIn(e.target.checked)}
            />
            <span>{tr("consent.marketing")}</span>
          </label>
          <p className={styles.helper}>{tr("consent.helper")}</p>
          <p className={styles.trust}>{tr("consent.trust")}</p>
        </div>
      </section>
      <button
        className={styles.primaryCta}
        onClick={handlePay}
        disabled={loading || !consentAccepted}
      >
        {loading ? tr("cta.redirecting") : tr("cta.pay")}
      </button>
    </main>
  );
}
