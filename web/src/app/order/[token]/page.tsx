"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import styles from "./order.module.css";
import { fetchJson } from "../../../lib/api";

type OrderTokenResponse = {
  orderNumber?: string | null;
  claimToken?: string | null;
  qrUrl?: string | null;
  status?: string;
};

export default function OrderTokenPage() {
  const params = useParams();
  const token = params.token as string;
  const [data, setData] = useState<OrderTokenResponse | null>(null);

  useEffect(() => {
    fetchJson<OrderTokenResponse>(`/api/orders/by-token/${encodeURIComponent(token)}`)
      .then((res) => setData(res))
      .catch(() => setData(null));
  }, [token]);

  if (!data) {
    return (
      <main className={styles.page}>
        <p>Commande introuvable.</p>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className="h1-editorial">Votre commande</h1>
        <p>Status: {data.status}</p>
        <div className={styles.accountCard}>
          <p>Retrouvez cette création dans votre compte</p>
          <a className={styles.button} href="/auth?returnTo=/dashboard">
            Créer mon compte
          </a>
          <a className={styles.link} href="/auth?returnTo=/dashboard">Déjà un compte ? Se connecter</a>
        </div>
        {data.claimToken ? (
          <div className={styles.qrBlock}>
            <p>Scanner pour rattacher :</p>
            <a className={styles.link} href={`/claim/${data.claimToken}`}>Ouvrir la page de claim</a>
            {data.qrUrl ? <img className={styles.qr} src={data.qrUrl} alt="QR" /> : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
