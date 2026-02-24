"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import styles from "./result.module.css";
import { getOrder } from "../../../lib/api";

const parentStoreKey = "odyssey:book:parent";

type LinkMap = Record<string, string>;

type ParentStore = Record<string, unknown>;

const BookResultClient = () => {
  const params = useSearchParams();
  const orderNumber = params.get("oid");
  const [links, setLinks] = useState<LinkMap>({});
  const [printStatus, setPrintStatus] = useState<string | null>(null);
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null);
  const [childName, setChildName] = useState<string>("votre enfant");

  useEffect(() => {
    if (!orderNumber) return;
    getOrder(orderNumber).then((data) => {
      setLinks((data.links as LinkMap) ?? {});
      setPrintStatus(data.printStatus ?? null);
      setTrackingUrl(data.printTrackingUrl ?? null);
    });
  }, [orderNumber]);

  useEffect(() => {
    const stored = window.localStorage.getItem(parentStoreKey);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as ParentStore;
      const form = (parsed.form as Record<string, unknown>) ?? parsed;
      const name = typeof form.childName === "string" ? form.childName : "";
      if (name) setChildName(name);
    } catch {
      setChildName("votre enfant");
    }
  }, []);

  const pdfUrl = links.pdf ?? "";

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className="h1-editorial">Votre histoire est prete</h1>
        <p>Merci. Vous pouvez la lire ou la telecharger.</p>
        <p className={styles.owner}>Cette histoire appartient a {childName}.</p>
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
            <span>Aucun lien disponible pour le moment.</span>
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

export default BookResultClient;
