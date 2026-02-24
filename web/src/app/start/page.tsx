"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSearchParams } from "next/navigation";
import styles from "./start.module.css";
import { fetchJson } from "../../lib/api";

const PRODUCTS = [
  {
    id: "PDF_BOOK",
    title: "Livre personnalise",
    description: "Une histoire illustree en PDF.",
    highlight: false
  },
  {
    id: "PDF_WORKBOOK",
    title: "Cahier de vacances",
    description: "50 pages d'activites educatives.",
    highlight: false
  },
  { id: "PACK_PDF", title: "Pack complet", description: "Livre + cahier", highlight: true }
] as const;

type ProductChoice = (typeof PRODUCTS)[number]["id"];

type StartSessionResponse = { sessionId: string };

export default function StartPage() {
  const router = useRouter();
  const params = useSearchParams();
  const volumeParam = params.get("volume");
  const [choice, setChoice] = useState<ProductChoice>("PACK_PDF");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleContinue = async () => {
    setLoading(true);
    setError(null);
    try {
      const { sessionId } = await fetchJson<StartSessionResponse>("/api/onboarding/start", {
        method: "POST"
      });
      window.localStorage.setItem("odyssey:v1:sessionId", sessionId);
      window.localStorage.setItem("odyssey:v1:productChoice", choice);
      if (volumeParam) {
        window.localStorage.setItem("odyssey:v1:volumeNumber", volumeParam);
      }
      router.push(
        `/form?sessionId=${encodeURIComponent(sessionId)}${volumeParam ? `&volume=${encodeURIComponent(volumeParam)}` : ""}`
      );
    } catch {
      setError("Not configured yet");
      const fallbackSession = "local-session";
      window.localStorage.setItem("odyssey:v1:sessionId", fallbackSession);
      window.localStorage.setItem("odyssey:v1:productChoice", choice);
      if (volumeParam) {
        window.localStorage.setItem("odyssey:v1:volumeNumber", volumeParam);
      }
      router.push(
        `/form?sessionId=${encodeURIComponent(fallbackSession)}&fallback=1${volumeParam ? `&volume=${encodeURIComponent(volumeParam)}` : ""}`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <h1 className="h1-editorial">Choisissez votre produit</h1>
        <p>Vous pourrez ajuster les details avant le paiement.</p>
      </div>
      <div className={styles.cards}>
        {PRODUCTS.map((product) => (
          <button
            type="button"
            key={product.id}
            className={`${styles.card} ${choice === product.id ? styles.selected : ""} ${
              product.highlight ? styles.highlight : ""
            }`}
            onClick={() => setChoice(product.id)}
          >
            {product.highlight ? <span className={styles.badge}>Le plus choisi</span> : null}
            <h2 className="h2-standard">{product.title}</h2>
            <p>{product.description}</p>
          </button>
        ))}
      </div>
      {error ? <div className={styles.error}>{error}</div> : null}
      <button className={styles.primaryCta} onClick={handleContinue} disabled={loading}>
        {loading ? "Preparation..." : "Continuer"}
      </button>
    </main>
  );
}
