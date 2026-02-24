"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./pay.module.css";
import PrimaryButton from "../../../components/PrimaryButton";
import { DevBadge } from "../../../components/DevBadge";
import { createCheckout, markPaidDev, type ShippingAddress } from "../../../lib/api";

const parentStoreKey = "odyssey:workbook:parent";

type ParentStore = Record<string, unknown>;

const WorkbookPayClient = () => {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("sid");
  const orderNumber = params.get("oid");
  const [childName, setChildName] = useState<string>("votre enfant");
  const [address, setAddress] = useState<ShippingAddress>({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    address1: "",
    address2: "",
    city: "",
    postalCode: "",
    region: "",
    countryCode: "FR"
  });
  const [error, setError] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const devTools = process.env.NEXT_PUBLIC_DEV_TOOLS === "true";

  useEffect(() => {
    const stored = window.localStorage.getItem(parentStoreKey);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as ParentStore;
      const form = (parsed.form as Record<string, unknown>) ?? parsed;
      const name = typeof form.childName === "string" ? form.childName : "";
      if (name) setChildName(name);
    } catch {
      setChildName("votre enfant");
    }
  }, []);


  const handleCheckout = async () => {
    if (!orderNumber) return;
    setError(null);
    if (!consentAccepted) {
      setConsentError(
        "Veuillez accepter les CGV et la Politique de Confidentialité pour continuer."
      );
      return;
    }
    setConsentError(null);
    if (!address.firstName || !address.lastName || !address.email || !address.address1 || !address.city || !address.postalCode || !address.countryCode) {
      setError("Merci de remplir les champs obligatoires de livraison.");
      return;
    }
    const { checkoutUrl } = await createCheckout(orderNumber, {
      productType: "WORKBOOK",
      print: { enabled: true, included: true },
      shippingAddress: {
        ...address,
        phone: address.phone || undefined,
        address2: address.address2 || undefined,
        region: address.region || undefined
      },
      quantity: 1,
      locale: "fr"
    }, {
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
      `/workbook/generate?oid=${encodeURIComponent(orderNumber)}&sid=${encodeURIComponent(sessionId ?? "")}`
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
        <p className={styles.subtitle}>Cahier personnalise pour {childName}.</p>
        <p className={styles.price}>Impression incluse — 39€</p>
        <div className={styles.form}>
          <div className={styles.row}>
            <input
              className={styles.input}
              placeholder="Prénom *"
              value={address.firstName}
              onChange={(e) => setAddress((prev) => ({ ...prev, firstName: e.target.value }))}
            />
            <input
              className={styles.input}
              placeholder="Nom *"
              value={address.lastName}
              onChange={(e) => setAddress((prev) => ({ ...prev, lastName: e.target.value }))}
            />
          </div>
          <input
            className={styles.input}
            placeholder="Email *"
            value={address.email}
            onChange={(e) => setAddress((prev) => ({ ...prev, email: e.target.value }))}
          />
          <input
            className={styles.input}
            placeholder="Téléphone (optionnel)"
            value={address.phone ?? ""}
            onChange={(e) => setAddress((prev) => ({ ...prev, phone: e.target.value }))}
          />
          <input
            className={styles.input}
            placeholder="Adresse *"
            value={address.address1}
            onChange={(e) => setAddress((prev) => ({ ...prev, address1: e.target.value }))}
          />
          <input
            className={styles.input}
            placeholder="Complément (optionnel)"
            value={address.address2 ?? ""}
            onChange={(e) => setAddress((prev) => ({ ...prev, address2: e.target.value }))}
          />
          <div className={styles.row}>
            <input
              className={styles.input}
              placeholder="Ville *"
              value={address.city}
              onChange={(e) => setAddress((prev) => ({ ...prev, city: e.target.value }))}
            />
            <input
              className={styles.input}
              placeholder="Code postal *"
              value={address.postalCode}
              onChange={(e) => setAddress((prev) => ({ ...prev, postalCode: e.target.value }))}
            />
          </div>
          <div className={styles.row}>
            <input
              className={styles.input}
              placeholder="Région (optionnel)"
              value={address.region ?? ""}
              onChange={(e) => setAddress((prev) => ({ ...prev, region: e.target.value }))}
            />
            <input
              className={styles.input}
              placeholder="Pays (FR) *"
              value={address.countryCode}
              onChange={(e) => setAddress((prev) => ({ ...prev, countryCode: e.target.value.toUpperCase() }))}
            />
          </div>
        </div>
        {error ? <div className={styles.error}>{error}</div> : null}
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
          CREER LE CAHIER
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

export default WorkbookPayClient;
