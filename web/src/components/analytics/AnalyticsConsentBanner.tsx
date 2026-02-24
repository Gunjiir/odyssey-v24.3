"use client";

import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { getAnalyticsConsent, setAnalyticsConsent } from "../../lib/track";
import { Button } from "../ui/Button";

export function AnalyticsConsentBanner() {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ANALYTICS_ENABLED !== "true") {
      setVisible(false);
      return;
    }
    setVisible(getAnalyticsConsent() === "unset");
  }, []);

  if (!visible) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 rounded-xl border border-neutral-200 bg-white p-4 shadow-soft md:left-auto md:right-6 md:w-[360px]">
      <p className="small-text text-textMuted">{t("analytics.banner.title")}</p>
      <p className="body-text mt-2 text-primary-900">{t("analytics.banner.body")}</p>
      <div className="mt-4 flex flex-col gap-2 md:flex-row">
        <Button
          className="w-full md:w-auto"
          onClick={() => {
            setAnalyticsConsent("granted");
            setVisible(false);
          }}
        >
          {t("analytics.banner.accept")}
        </Button>
        <button
          type="button"
          className="w-full rounded-xl border border-neutral-200 px-4 py-2 text-sm text-primary-900 md:w-auto"
          onClick={() => {
            setAnalyticsConsent("denied");
            setVisible(false);
          }}
        >
          {t("analytics.banner.decline")}
        </button>
      </div>
    </div>
  );
}
