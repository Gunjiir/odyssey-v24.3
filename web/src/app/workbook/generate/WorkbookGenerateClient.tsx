"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./generate.module.css";
import { Loader } from "../../../components/Loader";
import { getOrder } from "../../../lib/api";

const statusMessages = ["Preparation des activites...", "Assemblage du cahier...", "Finitions..."];

const WorkbookGenerateClient = () => {
  const router = useRouter();
  const params = useSearchParams();
  const orderNumber = params.get("oid");
  const sessionId = params.get("sid");
  const [status, setStatus] = useState<string>("PENDING");
  const [messageIndex, setMessageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [printSteps, setPrintSteps] = useState<Array<{ key: string; label: string; status: string }>>([]);
  const [printStatus, setPrintStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!orderNumber) return;
    const interval = setInterval(async () => {
      try {
        const data = await getOrder(orderNumber);
        setStatus(data.status);
        setPrintSteps(data.printSteps ?? []);
        setPrintStatus(data.printStatus ?? null);
        if (data.status === "DONE") {
          clearInterval(interval);
          router.push(`/workbook/result?oid=${encodeURIComponent(orderNumber)}`);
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
            onClick={() => router.push(`/workbook/parent?sid=${encodeURIComponent(sessionId ?? "")}`)}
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
        {printSteps.length ? (
          <div className={styles.printBlock}>
            <div className={styles.printTitle}>Impression</div>
            <div className={styles.printStatus}>Statut: {printStatus ?? "EN COURS"}</div>
            <ul className={styles.printSteps}>
              {printSteps.map((step) => (
                <li key={step.key} data-status={step.status}>
                  {step.label} — {step.status}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </main>
  );
};

export default WorkbookGenerateClient;
