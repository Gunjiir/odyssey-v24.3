"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "../../../i18n/useI18n";
import { Container } from "../../../components/layout/Container";
import { OrderStatus } from "../../../components/dashboard/OrderStatus";
import { Button } from "../../../components/ui/Button";
import { useMe } from "../../../lib/hooks/useMe";
import { useOrders } from "../../../lib/hooks/useOrders";

export default function DashboardPage() {
  const { t, rich, locale } = useI18n();
  const td = (key: string, vars?: Record<string, string | number>) => t(`dashboard.${key}`, vars);
  const tc = (key: string) => t(`common.${key}`);
  const { data: me, isLoading: meLoading } = useMe();
  const { data, isLoading: ordersLoading, error } = useOrders(!meLoading);
  const [manualToken, setManualToken] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [showTokenInput, setShowTokenInput] = useState(false);

  const formatLabel = (value: string) => {
    if (value === "BOOK") return td("productLabel.book");
    if (value === "WORKBOOK") return td("productLabel.workbook");
    if (value === "PACK") return td("productLabel.pack");
    return td("productLabel.default");
  };

  const orders = data?.orders ?? [];
  const isLoading = meLoading || ordersLoading;
  const hasAccess = Boolean(me?.user) || orders.length > 0;

  const resolveDownload = (value?: string | { href?: string; url?: string } | null) => {
    if (!value) return null;
    const href = typeof value === "string" ? value : value.href ?? value.url ?? null;
    if (!href) return null;
    return href.startsWith("/api/download/") ? href : null;
  };

  const resolveArtifacts = (order: any) => {
    const artifacts = order.artifacts ?? {};
    return {
      bookPdf: Boolean(artifacts.bookPdf ?? order.bookPdfAvailable),
      workbookPdf: Boolean(artifacts.workbookPdf ?? order.workbookPdfAvailable),
      correctionsPdf: Boolean(artifacts.correctionsPdf ?? order.correctionsPdfAvailable),
      bookPrint: artifacts.bookPrint === undefined ? undefined : Boolean(artifacts.bookPrint),
      workbookPrint:
        artifacts.workbookPrint === undefined ? undefined : Boolean(artifacts.workbookPrint)
    };
  };

  const resolveStatus = (status?: string, stage?: string) => {
    if (status === "DONE" || stage === "done") return "ready";
    if (status === "ERROR" || stage === "error") return "issue";
    return "processing";
  };


  const formatDate = (value: string) => {
    try {
      return new Date(value).toLocaleDateString(locale, {
        day: "2-digit",
        month: "long",
        year: "numeric"
      });
    } catch {
      return value;
    }
  };

  const normalizeToken = (input: string) => {
    const trimmed = input.trim();
    const match = trimmed.match(/token=([^&]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]);
    return trimmed;
  };

  const primaryLink =
    "w-full rounded-xl bg-accent-500 px-5 py-2 text-center text-sm font-medium text-primary-900 shadow-soft hover:bg-accent-400";
  const disabledLink =
    "w-full rounded-xl border border-neutral-200 px-5 py-2 text-center text-sm text-neutral-700";

  if (!hasAccess && !isLoading) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16">
        <h1 className="h2-standard text-primary-900">{td("noAccess.title")}</h1>
        <p className="body-text mt-3 text-neutral-700">{td("noAccess.body")}</p>
        <div className="mt-6 flex flex-col gap-3">
          <Button className="w-full" onClick={() => setShowTokenInput((prev) => !prev)}>
            {td("noAccess.ctaToken")}
          </Button>
          <Link href="/" className="link text-center">
            {td("noAccess.ctaHome")}
          </Link>
        </div>
        <p className="mt-6 small-text text-neutral-700">
          {rich("dashboard.noAccess.helperEmail", {
            contact: (chunks) => (
              <Link href="/contact" className="link">
                {chunks}
              </Link>
            )
          })}
        </p>
        <p className="mt-2 small-text text-neutral-700">
          {rich("dashboard.noAccess.helperNeed", {
            contact: (chunks) => (
              <Link href="/contact" className="link">
                {chunks}
              </Link>
            )
          })}
        </p>
        {showTokenInput ? (
          <div className="mt-6">
            <label className="small-text text-neutral-700">{td("noAccess.labelAccess")}</label>
            <input
              className="mt-2 w-full rounded-xl border border-neutral-200 px-4 py-2"
              placeholder={td("noAccess.placeholderAccess")}
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
            />
            {manualError ? <p className="mt-2 text-sm text-red-600">{manualError}</p> : null}
            <Button
              className="mt-3 w-full"
              onClick={async () => {
                setManualError(null);
                const token = normalizeToken(manualToken);
                if (!token) return;
                const res = await fetch("/api/claim/session", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ token }),
                  credentials: "include"
                });
                if (res.ok) {
                  window.location.reload();
                  return;
                }
                setManualError(td("noAccess.errorInvalid"));
              }}
            >
              {td("noAccess.openLibrary")}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-100">
      <div className="bg-primary-900">
        <Container>
          <div className="py-10">
            <h1 className="h2-standard text-white">{td("header.title")}</h1>
            <p className="body-text mt-2 text-white/80">{td("header.subtitle")}</p>
            <p className="small-text mt-2 text-white/70">{td("header.trust")}</p>
          </div>
        </Container>
      </div>
      <Container>
        <div className="py-16 md:py-24">
          {isLoading ? <p className="body-text text-neutral-700">{tc("loading")}</p> : null}
          {error ? (
            <p className="body-text text-red-600">{td("errorAccess")}</p>
          ) : null}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-soft">
            <p className="small-text text-neutral-700">{td("banner.title")}</p>
            <p className="body-text mt-1 text-primary-900">{td("banner.subtitle")}</p>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-soft">
              <p className="small-text text-neutral-700">{td("trustBox.title")}</p>
              <p className="body-text mt-2 text-primary-900">{td("trustBox.line1")}</p>
              <p className="body-text mt-1 text-primary-900">{td("trustBox.line2")}</p>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-soft">
              <p className="small-text text-neutral-700">{td("actions.title")}</p>
              <div className="mt-3 flex flex-col gap-2">
                <Link href="/login" className="link">
                  {td("actions.resetPassword")}
                </Link>
                <Link href="/dashboard/settings" className="link">
                  {td("actions.deleteAccount")}
                </Link>
                <Link href="/contact" className="link">
                  {td("actions.support")}
                </Link>
              </div>
            </div>
          </div>
          <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {orders.map((order, index) => (
              <div
                key={order.orderNumber ?? index}
                className="rounded-xl border border-neutral-200 bg-white p-6 shadow-soft"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="small-text text-neutral-700">
                      {order.orderNumber
                        ? td("orderLabelNumber", { orderNumber: order.orderNumber })
                        : td("orderLabel")}
                    </p>
                    <p className="body-text mt-2 text-neutral-700">
                      {td("createdAt", { date: formatDate(order.createdAt) })}
                    </p>
                    <p className="small-text mt-3 text-neutral-700">{formatLabel(order.productType)}</p>
                    {order.series?.volumeNumber ? (
                      <p className="small-text mt-1 text-neutral-700">
                        {td("seriesLabel", { current: order.series.volumeNumber })}
                      </p>
                    ) : null}
                    {order.payerEmail ? (
                      <p className="small-text mt-1 text-neutral-700">{order.payerEmail}</p>
                    ) : null}
                  </div>
                  <OrderStatus state={resolveStatus(order.status, order.stage)} />
                </div>
                <div className="mt-6 grid gap-3">
                  <p className="small-text text-neutral-700">{td("downloads.title")}</p>
                  <p className="small-text text-neutral-700">{td("downloads.unlimited")}</p>
                  {(() => {
                    const artifacts = resolveArtifacts(order);
                    const downloads = order.download ?? (order as any).pdfLinks ?? {};
                    const bookHref = resolveDownload(downloads.book);
                    const workbookHref = resolveDownload(downloads.workbook);
                    const correctionsHref = resolveDownload(downloads.corrections);
                    const hasBook = Boolean(artifacts.bookPdf && bookHref);
                    const hasWorkbook = Boolean(artifacts.workbookPdf && workbookHref);
                    const hasCorrections = Boolean(artifacts.correctionsPdf && correctionsHref);
                    const hasMissing = !hasBook || !hasWorkbook || !hasCorrections;
                    const orderNumber =
                      typeof order.orderNumber === "string" ? order.orderNumber : null;
                    const showPrintCta =
                      Boolean(orderNumber) &&
                      (artifacts.bookPrint === false || artifacts.workbookPrint === false);

                    return (
                      <>
                        <div className="grid gap-3 rounded-xl border border-neutral-200 bg-neutral-100 p-4">
                          <p className="small-text text-neutral-700">{td("downloads.group.book")}</p>
                          {hasBook ? (
                            <a
                              href={bookHref ?? "#"}
                              className={primaryLink}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {td("downloads.book")}
                            </a>
                          ) : (
                            <span className={disabledLink}>{td("downloads.preparing")}</span>
                          )}
                        </div>
                        <div className="grid gap-3 rounded-xl border border-neutral-200 bg-neutral-100 p-4">
                          <p className="small-text text-neutral-700">{td("downloads.group.workbook")}</p>
                          {hasWorkbook ? (
                            <a
                              href={workbookHref ?? "#"}
                              className={primaryLink}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {td("downloads.workbook")}
                            </a>
                          ) : (
                            <span className={disabledLink}>{td("downloads.preparing")}</span>
                          )}
                        </div>
                        <div className="grid gap-3 rounded-xl border border-neutral-200 bg-neutral-100 p-4">
                          <p className="small-text text-neutral-700">{td("downloads.group.corrections")}</p>
                          {hasCorrections ? (
                            <a
                              href={correctionsHref ?? "#"}
                              className={primaryLink}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {td("downloads.corrections")}
                            </a>
                          ) : (
                            <span className={disabledLink}>{td("downloads.preparing")}</span>
                          )}
                        </div>
                        <p className="small-text text-neutral-700">{td("downloads.helper")}</p>
                        {hasMissing ? (
                          <p className="small-text text-neutral-700">{td("downloads.missingHelper")}</p>
                        ) : null}
                        {showPrintCta ? (
                          <div className="rounded-xl border border-neutral-200 bg-neutral-100 p-4">
                            <p className="small-text text-neutral-700">{td("downloads.printHint")}</p>
                            <Link
                              href={`/orders/${encodeURIComponent(orderNumber ?? "")}/upgrade`}
                              className="mt-3 inline-block"
                            >
                              <Button className="w-full">{td("downloads.printCta")}</Button>
                            </Link>
                          </div>
                        ) : null}
                      </>
                    );
                  })()}
                  {order.series?.volumeNumber && order.series.volumeNumber < 6 ? (
                    <div className="mt-3 rounded-xl border border-neutral-200 bg-neutral-100 p-4">
                      <p className="small-text text-neutral-700">{td("seriesNext.title")}</p>
                      <p className="small-text text-neutral-700 mt-1">{td("seriesNext.helper")}</p>
                      <Link
                        href={`/start?volume=${order.series.volumeNumber + 1}`}
                        className="mt-3 inline-block"
                      >
                        <Button className="w-full">{td("seriesNext.cta")}</Button>
                      </Link>
                    </div>
                  ) : null}
                  {(() => {
                    const artifacts = resolveArtifacts(order);
                    const upgradeFlag =
                      typeof order.upgrades?.hasUpgrades === "boolean"
                        ? order.upgrades.hasUpgrades
                        : typeof order.upgradesAvailable === "boolean"
                        ? order.upgradesAvailable
                        : null;
                    const hasPremiumPrint =
                      artifacts.bookPrint === true && artifacts.workbookPrint === true;
                    const missingPdf = !artifacts.bookPdf || !artifacts.workbookPdf;
                    const missingPrint =
                      artifacts.bookPrint === false ||
                      artifacts.workbookPrint === false;
                    const shouldShowUpgrade =
                      upgradeFlag ?? (!hasPremiumPrint && (missingPdf || missingPrint));
                    if (!order.orderNumber) return null;
                    if (!shouldShowUpgrade) return null;
                    return (
                      <div className="mt-2 rounded-xl border border-neutral-200 bg-neutral-100 p-4">
                        <p className="small-text text-neutral-700">{td("upgrade.title")}</p>
                        <p className="small-text text-neutral-700 mt-1">{td("upgrade.helper")}</p>
                        <Link
                          href={`/orders/${encodeURIComponent(order.orderNumber)}/upgrade`}
                          className="mt-3 inline-block"
                        >
                          <Button className="w-full">{td("upgrade.cta")}</Button>
                        </Link>
                      </div>
                    );
                  })()}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Container>
    </div>
  );
}

