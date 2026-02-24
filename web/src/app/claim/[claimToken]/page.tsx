"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import styles from "./claim.module.css";

export default function ClaimPage() {
  const params = useParams();
  const router = useRouter();
  const claimToken = params.claimToken as string;
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!claimToken) return;
    const run = async () => {
      try {
        const res = await fetch("/api/claim/session", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: claimToken }),
          credentials: "include"
        });
        if (res.ok) {
          setStatus("ok");
          setMessage("Création disponible dans votre bibliothèque.");
          setTimeout(() => router.replace("/dashboard"), 400);
          return;
        }
        setStatus("error");
        setMessage("Ce lien n’est plus valide, ou a expiré.");
      } catch {
        setStatus("error");
        setMessage("Ce lien n’est plus valide, ou a expiré.");
      }
    };
    run();
  }, [claimToken, router]);

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className="h1-editorial">Ouverture de votre bibliothèque</h1>
        {status === "loading" ? <p>Ouverture de votre bibliothèque…</p> : null}
        {status === "ok" ? (
          <>
            <p>{message}</p>
            <button className={styles.button} onClick={() => router.push("/dashboard")}>
              Accéder à ma bibliothèque
            </button>
          </>
        ) : null}
        {status === "error" ? (
          <>
            <p className={styles.error}>{message}</p>
            <p className={styles.helper}>
              Demandez un nouveau lien depuis votre email de confirmation, ou contactez-nous.
            </p>
            <button className={styles.button} onClick={() => router.push("/")}>
              Retour à l’accueil
            </button>
          </>
        ) : null}
      </div>
    </main>
  );
}
