"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./child.module.css";
import { fetchJson } from "../../lib/api";

type ChildPayload = {
  universeChoice: string;
  companionChoice: string;
  auraColor: string;
  magicSymbol: string;
};

const universes = [
  { id: "forest", label: "Forêt" },
  { id: "ocean", label: "Océan" },
  { id: "space", label: "Espace" }
];

const companions = [
  { id: "doudou", label: "Doudou" },
  { id: "animal", label: "Animal" },
  { id: "imaginaire", label: "Imaginaire" }
];

const auras = [
  { id: "gold", label: "Or" },
  { id: "blue", label: "Bleu" },
  { id: "green", label: "Vert" }
];

export default function ChildFlowPage() {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("sessionId");
  const orderNumber = params.get("orderNumber");
  const next = params.get("next") ?? "review";
  const [step, setStep] = useState(0);
  const [payload, setPayload] = useState<ChildPayload>({
    universeChoice: "forest",
    companionChoice: "doudou",
    auraColor: "gold",
    magicSymbol: "star"
  });
  const [error, setError] = useState<string | null>(null);

  const doneUrl = useMemo(() => {
    const base = next === "status" ? "/status" : "/review";
    const qs = new URLSearchParams();
    if (orderNumber) qs.set("orderNumber", orderNumber);
    if (sessionId) qs.set("sessionId", sessionId);
    return `${base}?${qs.toString()}`;
  }, [next, orderNumber, sessionId]);

  const persistAndExit = async () => {
    if (!sessionId) {
      router.push(doneUrl);
      return;
    }
    try {
      await fetchJson(`/api/onboarding/${encodeURIComponent(sessionId)}/event`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event_type: "CHILD_FLOW_COMPLETED",
          scene_id: "child_flow",
          payload,
          schema_version: 1
        })
      });
    } catch {
      window.localStorage.setItem("odyssey:v1:childFlow", JSON.stringify(payload));
      setError("Not configured yet");
    } finally {
      router.push(doneUrl);
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        {step === 0 ? (
          <>
            <h1 className="h1-editorial">Bienvenue, une aventure t’attend.</h1>
            <button className={styles.primaryCta} onClick={() => setStep(1)}>
              Commencer
            </button>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <h2 className="h2-standard">Choisis ton univers</h2>
            <div className={styles.choices}>
              {universes.map((choice) => (
                <button
                  key={choice.id}
                  className={`${styles.choice} ${payload.universeChoice === choice.id ? styles.selected : ""}`}
                  onClick={() => setPayload((prev) => ({ ...prev, universeChoice: choice.id }))}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <div className={styles.actions}>
              <button className={styles.secondary} onClick={() => setStep(2)}>
                Continuer
              </button>
              <button className={styles.link} onClick={persistAndExit}>
                Passer
              </button>
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <h2 className="h2-standard">Il sera avec toi pendant l’aventure.</h2>
            <div className={styles.choices}>
              {companions.map((choice) => (
                <button
                  key={choice.id}
                  className={`${styles.choice} ${payload.companionChoice === choice.id ? styles.selected : ""}`}
                  onClick={() => setPayload((prev) => ({ ...prev, companionChoice: choice.id }))}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <div className={styles.actions}>
              <button className={styles.secondary} onClick={() => setStep(3)}>
                Continuer
              </button>
              <button className={styles.link} onClick={persistAndExit}>
                Passer
              </button>
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <h2 className="h2-standard">C’est ta force.</h2>
            <div className={styles.choices}>
              {auras.map((choice) => (
                <button
                  key={choice.id}
                  className={`${styles.choice} ${payload.auraColor === choice.id ? styles.selected : ""}`}
                  onClick={() => setPayload((prev) => ({ ...prev, auraColor: choice.id }))}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <div className={styles.actions}>
              <button className={styles.secondary} onClick={persistAndExit}>
                Merci. L’histoire va commencer.
              </button>
              <button className={styles.link} onClick={persistAndExit}>
                Passer
              </button>
            </div>
          </>
        ) : null}

        {error ? <div className={styles.error}>{error}</div> : null}
      </div>
    </main>
  );
}
