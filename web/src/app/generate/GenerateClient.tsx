"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./generate.module.css";
import { Loader } from "../../components/Loader";
import { getOrder } from "../../lib/api";

const statusMessages = ["Creation du monde...", "Illustration du heros...", "Assemblage du livre..."];

const GenerateClient = () => {
  const router = useRouter();
  const params = useSearchParams();
  const orderNumber = params.get("oid");
  const sessionId = params.get("sid");
  const [status, setStatus] = useState<string>("PENDING");
  const [messageIndex, setMessageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderNumber) return;
    const interval = setInterval(async () => {
      try {
        const data = await getOrder(orderNumber);
        setStatus(data.status);
        if (data.status === "DONE") {
          clearInterval(interval);
          router.push(`/result?oid=${encodeURIComponent(orderNumber)}`);
        }
        if (data.status === "ERROR") {
          clearInterval(interval);
          setError(data.errorCode ?? "ERROR");
        }
      } catch {
        setError("ERROR");
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [orderNumber, router]);

  useEffect(() => {
    const msgInterval = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % statusMessages.length);
    }, 2800);
    return () => clearInterval(msgInterval);
  }, []);

  if (!orderNumber) {
    return (
      <main className={styles.page}>
        <div className={styles.card}>Order manquant.</div>
      </main>
    );
  }

  if (error) {
    return (
      <main className={styles.page}>
        <div className={styles.card}>
          <h2 className="h2-standard">Oups, un souci est survenu.</h2>
          <p>Code: {error}</p>
          <button
            type="button"
            className={styles.retry}
            onClick={() => router.push(`/parent?sid=${encodeURIComponent(sessionId ?? "")}`)}
          >
            Recommencer
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className="h1-editorial">Generation en cours</h1>
        <p>{statusMessages[messageIndex]}</p>
        <Loader />
        <div className={styles.status}>Statut: {status}</div>
      </div>
    </main>
  );
};

export default GenerateClient;
