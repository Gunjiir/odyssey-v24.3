"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./pay.module.css";
import PrimaryButton from "../../components/PrimaryButton";
import { DevBadge } from "../../components/DevBadge";
import { createCheckout, markPaidDev } from "../../lib/api";

type ParentStore = Record<string, unknown>;

const PayClient = () => {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("sid");
  const orderNumber = params.get("oid");
  const [childName, setChildName] = useState<string>("votre enfant");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const devTools = process.env.NEXT_PUBLIC_DEV_TOOLS === "true";

  useEffect(() => {
    const stored = window.localStorage.getItem("odyssey:parent");
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as ParentStore;
      const name = typeof parsed.CHILD_NAME === "string" ? parsed.CHILD_NAME : "";
      if (name) setChildName(name);
    } catch {
      setChildName("votre enfant");
    }
  }, []);


  const handleCheckout = async () => {
    if (!orderNumber) return;
    if (!consentAccepted) {
      setConsentError(
        "Veuillez accepter les CGV et la Politique de Confidentialité pour continuer."
      );
      return;
    }
    setConsentError(null);
    const { checkoutUrl } = await createCheckout(orderNumber, undefined, {
      termsAccepted: true,
      privacyAccepted: true,
      marketingOptIn,
      version: "v1"
    });
    window.location.href = checkoutUrl;
  };

  const handleSimulate = async () => {
    if (!orderNumber) return;
    await markPaidDev(orderNumber);
    router.push(
      `/generate?oid=${encodeURIComponent(orderNumber)}&sid=${encodeURIComponent(sessionId ?? "")}`
    );
  };

  if (!orderNumber) {
    return (
      <main className={styles.page}>
        <div className={styles.card}>Order manquant. Retournez a l espace parent.</div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <header className={styles.header}>
          <h1 className="h1-editorial">Paiement</h1>
          {devTools ? <DevBadge /> : null}
        </header>
        <p className={styles.subtitle}>Histoire personnalisee pour {childName}.</p>
        <div className={styles.consentBlock}>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => {
                setConsentAccepted(e.target.checked);
                if (e.target.checked) setConsentError(null);
              }}
            />
            <span>
              J’accepte les{" "}
              <a href="/cgv" className={styles.consentLink}>
                Conditions Générales de Vente
              </a>{" "}
              et la{" "}
              <a href="/privacy" className={styles.consentLink}>
                Politique de Confidentialité
              </a>
              .
            </span>
          </label>
          {consentError ? <div className={styles.error}>{consentError}</div> : null}
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={marketingOptIn}
              onChange={(e) => setMarketingOptIn(e.target.checked)}
            />
            <span>Je souhaite recevoir des nouvelles et offres ODYSSEY (facultatif).</span>
          </label>
          <p className={styles.helper}>Vous pouvez vous désinscrire à tout moment.</p>
          <p className={styles.trust}>Prix affiché = prix final. Aucun frais à payer à la livraison.</p>
        </div>
        <PrimaryButton onClick={handleCheckout} disabled={!consentAccepted}>
          CREER L HISTOIRE
        </PrimaryButton>
        {devTools ? (
          <button type="button" className={styles.devButton} onClick={handleSimulate}>
            Simuler paiement (dev)
          </button>
        ) : null}
      </div>
    </main>
  );
};

export default PayClient;
