"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import styles from "./order.module.css";
import { ordersApi } from "../../../../lib/api/orders";
import { ArtifactsDownload } from "../../../../components/dashboard/ArtifactsDownload";

type Detail = {
  orderNumber?: string | null;
  productType: string;
  status: string;
  bookPdfAvailable?: boolean;
  activityPdfAvailable?: boolean;
  correctionsPdfAvailable?: boolean;
  printStatus?: string | null;
  corrections?: Array<{ page: number; correction: string }>;
};

export default function DashboardOrderPage() {
  const params = useParams();
  const orderNumber = params.orderNumber as string;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ordersApi
      .get(orderNumber)
      .then((res) => setDetail(res as Detail))
      .catch(() => setError("Connexion requise ou lien invalide."));
  }, [orderNumber]);

  if (!detail) {
    return (
      <main className={styles.page}>
        <p>{error ?? "Chargement..."}</p>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <h1 className="h1-editorial">
        {detail.orderNumber ? `Commande ${detail.orderNumber}` : "Commande"}
      </h1>
      <p>Status: {detail.status}</p>
      <section className={styles.card}>
        <h2 className="h2-standard">Telechargements</h2>
        {detail.bookPdfAvailable ? (
          <ArtifactsDownload orderNumber={orderNumber} kind="book" label="Livre PDF" />
        ) : null}
        {detail.activityPdfAvailable ? (
          <ArtifactsDownload orderNumber={orderNumber} kind="workbook" label="Cahier PDF" />
        ) : null}
        {detail.correctionsPdfAvailable ? (
          <ArtifactsDownload orderNumber={orderNumber} kind="corrections" label="Corriges PDF" />
        ) : null}
      </section>
      <section className={styles.card}>
        <h2 className="h2-standard">Cahier de vacances</h2>
        {detail.activityPdfAvailable ? (
          <ArtifactsDownload orderNumber={orderNumber} kind="workbook" label="Voir le cahier" />
        ) : (
          <p>Non disponible.</p>
        )}
        <div className={styles.corrections}>
          <h3 className="h3-standard">Corriges</h3>
          {detail.corrections?.length ? (
            detail.corrections.map((c) => (
              <div key={c.page} className={styles.correctionItem}>
                <strong>Page {c.page}</strong>
                <p>{c.correction}</p>
              </div>
            ))
          ) : (
            <p>Aucun corrige disponible.</p>
          )}
        </div>
      </section>
    </main>
  );
}
