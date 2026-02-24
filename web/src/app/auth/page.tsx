"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./auth.module.css";
import { fetchJson } from "../../lib/api";

export default function AuthPage() {
  const router = useRouter();
  const params = useSearchParams();
  const returnTo = params.get("returnTo") || "/dashboard";
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [step, setStep] = useState<"email" | "token">("email");
  const [error, setError] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    try {
      const res = await fetchJson<{ ok: boolean; devToken?: string | null }>("/api/auth/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email })
      });
      const tokenValue = res.devToken ?? "";
      setDevToken(res.devToken ?? null);
      setToken(tokenValue);
      setStep("token");
    } catch {
      setError("Impossible de démarrer la connexion");
    }
  };

  const verify = async () => {
    setError(null);
    try {
      await fetchJson<{ ok: true }>("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token })
      });
      router.push(returnTo);
    } catch {
      setError("Code invalide ou expiré");
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className="h1-editorial">Se connecter</h1>
        {step === "email" ? (
          <>
            <label>Email</label>
            <input
              className={styles.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="vous@email.com"
            />
            <button className={styles.button} onClick={start}>
              Continuer
            </button>
          </>
        ) : (
          <>
            <label>Code de connexion</label>
            <input
              className={styles.input}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Code"
            />
            {devToken ? (
              <p className={styles.hint}>Code dev: {devToken}</p>
            ) : null}
            <button className={styles.button} onClick={verify}>
              Valider
            </button>
          </>
        )}
        {error ? <p className={styles.error}>{error}</p> : null}
      </div>
    </main>
  );
}

