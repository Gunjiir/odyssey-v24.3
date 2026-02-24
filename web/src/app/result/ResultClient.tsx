"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import styles from "./result.module.css";
import { getOrder } from "../../lib/api";

const ResultClient = () => {
  const params = useSearchParams();
  const orderNumber = params.get("oid");
  const [links, setLinks] = useState<Record<string, string>>({});
  const [childName, setChildName] = useState<string>("votre enfant");

  useEffect(() => {
    if (!orderNumber) return;
    getOrder(orderNumber).then((data) => {
      setLinks((data.links as Record<string, string>) ?? {});
    });
  }, [orderNumber]);

  useEffect(() => {
    const stored = window.localStorage.getItem("odyssey:parent");
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as Record<string, unknown>;
      const name = typeof parsed.CHILD_NAME === "string" ? parsed.CHILD_NAME : "";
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
      </div>
    </main>
  );
};

export default ResultClient;
