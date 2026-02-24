"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "./page.module.css";
import PrimaryButton from "../../components/PrimaryButton";
import { sendOnboardingEvent, startSession } from "../../lib/api";
import { experienceModePayloadSchema } from "../../lib/validation";

const BookLandingPage = () => {
  const router = useRouter();
  const [loading, setLoading] = useState<null | "express" | "adventure">(null);

  const handleStart = async (mode: "EXPRESS" | "ADVENTURE") => {
    try {
      setLoading(mode === "EXPRESS" ? "express" : "adventure");
      const { sessionId, uploadToken } = await startSession();
      const payload = experienceModePayloadSchema.parse({ experience_mode: mode });
      await sendOnboardingEvent(sessionId, "experience_mode", "experience_mode_selected", payload);
      if (mode === "EXPRESS") {
        const tokenParam = uploadToken ? `&ut=${encodeURIComponent(uploadToken)}` : "";
        router.push(`/book/parent?sid=${encodeURIComponent(sessionId)}&mode=express${tokenParam}`);
      } else {
        const tokenParam = uploadToken ? `&ut=${encodeURIComponent(uploadToken)}` : "";
        router.push(`/book/kid?sid=${encodeURIComponent(sessionId)}&mode=adventure${tokenParam}`);
      }
    } catch {
      setLoading(null);
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.hero}>
        <h1 className="h1-editorial">Une histoire ou votre enfant devient le heros.</h1>
        <p>Une aventure personnalisee, adaptee a son age, creee en quelques minutes.</p>
        <div className={styles.actions}>
          <PrimaryButton onClick={() => handleStart("EXPRESS")} disabled={loading !== null}>
            {loading === "express" ? "Preparation..." : "MODE EXPRESS - 2 minutes"}
          </PrimaryButton>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => handleStart("ADVENTURE")}
            disabled={loading !== null}
          >
            {loading === "adventure" ? "Preparation..." : "MODE AVENTURE - 5 minutes"}
          </button>
        </div>
        <div className={styles.mentions}>
          <span>OK Adapte a l age</span>
          <span>OK Securise (PEGI 3)</span>
          <span>OK Sans contenu choquant</span>
        </div>
      </div>
      <div className={styles.scene} aria-hidden="true">
        <div className={styles.orb} />
        <div className={styles.trail} />
      </div>
    </main>
  );
};

export default BookLandingPage;
