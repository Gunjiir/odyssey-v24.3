"use client";

import { useEffect } from "react";
import { useI18n } from "../../../i18n/useI18n";

export default function CheckoutPage() {
  const { t } = useI18n();

  useEffect(() => {
    // Redirect handled in personalize form
  }, []);
  return <div className="mx-auto max-w-3xl px-6 py-16">{t("checkout.redirecting")}</div>;
}
