"use client";

import { useI18n } from "../../i18n/useI18n";

export function OrderStatus({ state }: { state: string }) {
  const { t } = useI18n();
  const ready = t("dashboard.status.ready");
  const issue = t("dashboard.status.issue");
  const processing = t("dashboard.status.processing");
  const label = state === "ready" ? ready : state === "issue" ? issue : processing;
  const tone =
    label === ready
      ? "border-blue-200 bg-blue-50 text-blue-700"
      : label === issue
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-emerald-200 bg-emerald-50 text-emerald-700";
  return <span className={`rounded-full border px-3 py-1 small-text ${tone}`}>{label}</span>;
}
