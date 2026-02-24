"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useI18n } from "../../i18n/useI18n";
import styles from "./status.module.css";
import { fetchJson } from "../../lib/api";

type StatusResponse = {
  state?: "processing" | "ready" | "issue";
  message?: string;
  stage?: "TEXT" | "IMAGES" | "PDF" | "PRINT";
  progress?: {
    percent?: number;
    steps?: {
      text?: "pending" | "running" | "done" | "skipped";
      images?: "pending" | "running" | "done" | "skipped";
      layout?: "pending" | "running" | "done" | "skipped";
      print?: "pending" | "running" | "done" | "skipped";
    };
  };
};

type OrderLinks = {
  dashboardUrl?: string | null;
  pdfAvailable?: boolean;
  workbookPdfAvailable?: boolean;
};

type OrderResponse = {
  links?: OrderLinks;
};

export default function StatusPage() {
  const { t, get } = useI18n();
  const params = useSearchParams();
  const orderNumber = params.get("orderNumber");
  const [state, setState] = useState<"processing" | "ready" | "issue">("processing");
  const [message, setMessage] = useState<string | null>(null);
  const [stage, setStage] = useState<StatusResponse["stage"] | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [steps, setSteps] = useState<StatusResponse["progress"] | null>(null);
  const [dashboardUrl, setDashboardUrl] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const stepLabels = get("status.steps") as string[];
  const stageMessages = get("status.stageMessages") as Record<string, string>;

  useEffect(() => {
    if (!orderNumber) return;
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    const poll = async () => {
      try {
        const res = await fetchJson<StatusResponse>(
          `/api/orders/${encodeURIComponent(orderNumber)}/status?ts=${Date.now()}`,
          { cache: "no-store" }
        );
        if (!active) return;
        if (res.state) setState(res.state);
        if (res.stage) setStage(res.stage);
        if (typeof res.progress?.percent === "number") setPercent(res.progress.percent);
        if (res.progress?.steps) setSteps(res.progress);
        if (res.state === "processing") {
          if (res.stage && stageMessages[res.stage]) {
            setMessage(stageMessages[res.stage]);
          } else {
            setMessage(t("status.fallbackProcessing"));
          }
        }
        if (res.state === "ready") {
          setMessage(t("status.readyMessage"));
        }
        if (res.state === "issue") {
          setMessage(t("status.issueMessage"));
        }
        if (res.state === "ready" || res.state === "issue") {
          if (timer) clearInterval(timer);
        }
      } catch {
        if (!active) return;
        setMessage(t("status.pollError"));
      }
    };

    poll();
    timer = setInterval(poll, 2000);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [orderNumber, stageMessages, t]);

  useEffect(() => {
    if (!orderNumber || state !== "ready") return;
    let active = true;
    const fetchLinks = async () => {
      try {
        const res = await fetchJson<OrderResponse>(
          `/api/orders/${encodeURIComponent(orderNumber)}?ts=${Date.now()}`,
          { cache: "no-store" }
        );
        if (!active) return;
        const url = res.links?.dashboardUrl ?? null;
        if (url) {
          setDashboardUrl(url);
          const tokenMatch = url.match(/\/d\/([^/?#]+)/);
          const token = tokenMatch?.[1];
          if (token) {
            setDownloadUrl(
              `/api/orders/${encodeURIComponent(orderNumber)}/download/book?token=${encodeURIComponent(
                token
              )}`
            );
          }
        }
      } catch {
        if (!active) return;
      }
    };
    fetchLinks();
    return () => {
      active = false;
    };
  }, [orderNumber, state]);

  const activeIndex = useMemo(() => {
    if (state === "ready") return stepLabels.length - 1;
    if (state === "issue") return 0;
    const stepFlags = steps?.steps;
    if (stepFlags) {
      if (stepFlags.text !== "done" && stepFlags.text !== "skipped") return 0;
      if (stepFlags.images !== "done" && stepFlags.images !== "skipped") return 1;
      if (stepFlags.layout !== "done" && stepFlags.layout !== "skipped") return 2;
      if (stepFlags.print !== "done" && stepFlags.print !== "skipped") return 3;
      return stepLabels.length - 1;
    }
    if (stage === "TEXT") return 0;
    if (stage === "IMAGES") return 1;
    if (stage === "PDF") return 2;
    if (stage === "PRINT") return 3;
    return 1;
  }, [state, stage, steps, stepLabels.length]);

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <h1 className="h1-editorial">{t("status.headerTitle")}</h1>
        <p>{t("status.headerSubtitle")}</p>
      </div>
      <div className={styles.steps}>
        {stepLabels.map((step, index) => (
          <div
            key={step}
            className={`${styles.step} ${index <= activeIndex ? styles.active : ""}`}
          >
            {step}
          </div>
        ))}
      </div>
      {typeof percent === "number" ? (
        <div className={styles.percent}>{t("status.percentLabel", { percent })}</div>
      ) : null}
      {message ? <div className={styles.error}>{message}</div> : null}
      {state === "issue" ? (
        <div className={styles.cta}>
          <button
            className={styles.download}
            onClick={() => window.location.reload()}
          >
            {t("status.retry")}
          </button>
        </div>
      ) : null}
      {state === "ready" ? (
        <div className={styles.cta}>
          {downloadUrl ? (
            <a
              className={styles.download}
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                if (dashboardUrl) {
                  setTimeout(() => {
                    if (window.location.href !== dashboardUrl) {
                      window.location.href = dashboardUrl;
                    }
                  }, 800);
                }
              }}
            >
              {t("status.download")}
            </a>
          ) : (
            <span>{t("status.downloadPreparing")}</span>
          )}
          {dashboardUrl ? (
            <a className={styles.dashboard} href={dashboardUrl}>
              {t("status.openDashboard")}
            </a>
          ) : (
            <span>{t("status.redirectingDashboard")}</span>
          )}
        </div>
      ) : null}
    </main>
  );
}
