"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import styles from "./result.module.css";
import { getOrder } from "../../../lib/api";

const parentStoreKey = "odyssey:workbook:parent";

type LinkMap = Record<string, string>;

const WorkbookResultClient = () => {
  const params = useSearchParams();
  const orderNumber = params.get("oid");
  const [links, setLinks] = useState<LinkMap>({});
  const [printStatus, setPrintStatus] = useState<string | null>(null);
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null);
  const [childName, setChildName] = useState<string>("votre enfant");
  const [planCount, setPlanCount] = useState<number | null>(null);

  useEffect(() => {
    if (!orderNumber) return;
    getOrder(orderNumber).then((data) => {
      setLinks((data.links as LinkMap) ?? {});
      setPrintStatus(data.printStatus ?? null);
      setTrackingUrl(data.printTrackingUrl ?? null);
      const workbook = (data as any).workbook;
      if (workbook?.plan?.pages?.length) {
        setPlanCount(workbook.plan.pages.length as number);
      }
    });
  }, [orderNumber]);

  useEffect(() => {
    const stored = window.localStorage.getItem(parentStoreKey);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      const form = (parsed.form as Record<string, unknown>) ?? parsed;
      const name = typeof form.childName === "string" ? form.childName : "";
      if (name) setChildName(name);
    } catch {
      setChildName("votre enfant");
    }
  }, []);

  const pdfUrl = links.workbookPdf ?? links.pdf ?? "";

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className="h1-editorial">Votre cahier est pret</h1>
        <p>Cette creation appartient a {childName}.</p>
        {planCount ? <p>{planCount} pages d activites sont pretes.</p> : null}
        <div className={styles.actions}>
          {pdfUrl ? (
            <>
              <a className={styles.primary} href={pdfUrl} target="_blank" rel="noreferrer">
                Lire
              </a>
              <a className={styles.secondary} href={pdfUrl} download>
                Telecharger
              </a>
            </>
          ) : (
            <span>Prompts prets. PDF bientot disponible.</span>
          )}
        </div>
        {printStatus ? (
          <div className={styles.printBlock}>
            <p>Impression: {printStatus}</p>
            {trackingUrl ? (
              <a className={styles.secondary} href={trackingUrl} target="_blank" rel="noreferrer">
                Suivi impression
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
};

export default WorkbookResultClient;
