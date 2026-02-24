"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./kid.module.css";
import { LargeChoiceCard } from "../../../components/LargeChoiceCard";
import PrimaryButton from "../../../components/PrimaryButton";
import { sendOnboardingEvent } from "../../../lib/api";
import {
  AURA_COLORS,
  PASSIONS,
  UNIVERSE_CATEGORIES,
  VISUAL_STYLES
} from "../../../lib/closedFormV1";

const storeKey = "odyssey:workbook:kid";

type KidChoices = {
  universeCategory?: string;
  auraColor?: string;
  passion?: string;
  visualStyleId?: string;
  magicalTool?: string;
  comfortObjectType?: string;
};

const universeChoices = UNIVERSE_CATEGORIES.filter((item) =>
  ["forest_magic", "space_odyssey", "deep_ocean"].includes(item.id)
);
const auraChoices = AURA_COLORS.filter((item) => ["blue", "gold", "violet"].includes(item.id));
const passionChoices = PASSIONS.filter((item) =>
  ["drawing", "music", "animals", "space", "puzzles", "sports"].includes(item.id)
);
const visualChoices = VISUAL_STYLES.filter((item) =>
  ["watercolor_soft", "ligne_claire", "doodle_art"].includes(item.id)
);
const WorkbookKidClient = () => {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("sid");
  const uploadToken = params.get("ut");
  const mode = (params.get("mode") ?? "express").toLowerCase();
  const [step, setStep] = useState(0);
  const [choices, setChoices] = useState<KidChoices>({});
  const [transitionOpen, setTransitionOpen] = useState(false);

  useEffect(() => {
    if (mode !== "adventure") {
      const tokenParam = uploadToken ? `&ut=${encodeURIComponent(uploadToken)}` : "";
      router.replace(
        `/workbook/parent?sid=${encodeURIComponent(sessionId ?? "")}&mode=express${tokenParam}`
      );
    }
  }, [mode, router, sessionId, uploadToken]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(storeKey);
    if (saved) {
      try {
        setChoices(JSON.parse(saved));
      } catch {
        setChoices({});
      }
    }
  }, []);

  const persist = (next: KidChoices) => {
    setChoices(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(storeKey, JSON.stringify(next));
    }
  };

  const sceneTitle = useMemo(() => {
    if (step === 0) return "Ton cahier s ouvre...";
    if (step === 1) return "Ou commence ton aventure ?";
    if (step === 2) return "Quelle est ta lumiere ?";
    if (step === 3) return "Quelle passion veux-tu mettre ?";
    if (step === 4) return "Quel style te ressemble ?";
    return "";
  }, [step]);

  const handleUniverse = async (universeCategory: string) => {
    const next = { ...choices, universeCategory };
    persist(next);
    if (sessionId) {
      await sendOnboardingEvent(sessionId, "universe", "universe_selected", { universeCategory });
    }
    setTimeout(() => setStep(2), 400);
  };

  const handleAura = async (auraColor: string) => {
    const next = { ...choices, auraColor };
    persist(next);
    if (sessionId) {
      const magicalTool = "calm_compass";
      await sendOnboardingEvent(sessionId, "power", "power_selected", { auraColor, magicalTool });
    }
    setTimeout(() => setStep(3), 400);
  };

  const handlePassion = async (passion: string) => {
    const next = { ...choices, passion };
    persist(next);
    if (sessionId) {
      await sendOnboardingEvent(sessionId, "passions", "passions_selected", { passions: [passion] });
    }
    setTimeout(() => setStep(4), 400);
  };

  const handleStyle = async (visualStyleId: string) => {
    const next = { ...choices, visualStyleId };
    persist(next);
    if (sessionId) {
      await sendOnboardingEvent(sessionId, "style", "choose_style", { style_graphique_id: visualStyleId });
    }
    setTransitionOpen(true);
  };

  if (!sessionId) {
    return (
      <main className={`${styles.page} kid-world`}>
        <div className={styles.centerCard}>
          <h2 className="h2-standard">Session manquante</h2>
          <p>Revenez a la page d accueil pour demarrer.</p>
        </div>
      </main>
    );
  }

  return (
    <main className={`${styles.page} kid-world`}>
      <div className={styles.panel}>
        <div className={styles.title}>{sceneTitle}</div>
        {step === 0 ? (
          <div className={styles.entry}>
            <div className={styles.entryGlow} aria-hidden="true" />
            <p className={styles.subtitle}>Touchez pour continuer</p>
            <button type="button" className={styles.entryButton} onClick={() => setStep(1)}>
              Continuer
            </button>
          </div>
        ) : null}

        {step === 1 ? (
          <div className={styles.grid}>
            {universeChoices.map((choice) => (
              <LargeChoiceCard
                key={choice.id}
                title={choice.labelFr}
                selected={choices.universeCategory === choice.id}
                onClick={() => handleUniverse(choice.id)}
              />
            ))}
          </div>
        ) : null}

        {step === 2 ? (
          <>
            <div className={styles.subtitle}>Choisis ta couleur</div>
            <div className={styles.colors}>
              {auraChoices.map((color) => (
                <button
                  key={color.id}
                  type="button"
                  className={styles.colorButton}
                  style={{ background: color.labelFr === "Or" ? "#f2b24c" : color.labelFr === "Violet" ? "#8c6ad9" : "#4a90e2" }}
                  onClick={() => handleAura(color.id)}
                />
              ))}
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <div className={styles.grid}>
            {passionChoices.map((choice) => (
              <LargeChoiceCard
                key={choice.id}
                title={choice.labelFr}
                selected={choices.passion === choice.id}
                onClick={() => handlePassion(choice.id)}
              />
            ))}
          </div>
        ) : null}

        {step === 4 ? (
          <div className={styles.grid}>
            {visualChoices.map((choice) => (
              <LargeChoiceCard
                key={choice.id}
                title={choice.labelFr}
                selected={choices.visualStyleId === choice.id}
                onClick={() => handleStyle(choice.id)}
              />
            ))}
          </div>
        ) : null}
      </div>

      {transitionOpen ? (
        <div className={styles.transition}>
          <div className={styles.avatarBadge}>?</div>
          <div className={styles.transitionText}>
            <h2 className="h2-standard">L aventure est prete.</h2>
            <p>Un adulte doit continuer.</p>
          </div>
          <PrimaryButton
            onClick={() =>
              {
                const tokenParam = uploadToken ? `&ut=${encodeURIComponent(uploadToken)}` : "";
                router.push(
                  `/workbook/parent?sid=${encodeURIComponent(sessionId)}&mode=adventure${tokenParam}`
                );
              }
            }
          >
            ESPACE PARENT
          </PrimaryButton>
        </div>
      ) : null}
    </main>
  );
};

export default WorkbookKidClient;
