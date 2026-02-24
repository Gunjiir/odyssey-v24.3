"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function ClaimPage() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const run = async () => {
      if (!token) {
        setError("Ce lien n’est plus valide, ou a expiré.");
        return;
      }
      setLoading(true);
      try {
        const res = await fetch("/api/claim/session", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
          credentials: "include"
        });
        if (res.ok) {
          router.replace("/dashboard");
          return;
        }
        setError("Ce lien n’est plus valide, ou a expiré.");
      } catch {
        setError("Ce lien n’est plus valide, ou a expiré.");
      } finally {
        setLoading(false);
      }
    };
    run();
  }, [token, router]);

  return (
    <div className="mx-auto max-w-md px-6 py-16">
      <p>{loading ? "Ouverture de votre bibliothèque…" : "Ouverture de votre bibliothèque…"}</p>
      {error ? (
        <>
          <p className="mt-4 text-red-600">Ce lien n’est plus valide, ou a expiré.</p>
          <p className="mt-2 text-textMuted">
            Demandez un nouveau lien depuis votre email de confirmation, ou contactez-nous.
          </p>
          <a className="link mt-4 inline-block" href="/">
            Retour à l’accueil
          </a>
        </>
      ) : null}
    </div>
  );
}
