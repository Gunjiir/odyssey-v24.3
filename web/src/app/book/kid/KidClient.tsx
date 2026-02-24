"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./kid.module.css";
import { LargeChoiceCard } from "../../../components/LargeChoiceCard";
import PrimaryButton from "../../../components/PrimaryButton";
import { sendOnboardingEvent } from "../../../lib/api";
import {
  AURA_COLORS,
  COMFORT_OBJECT_TYPES,
  MAGICAL_TOOLS,
  PET_TYPES,
  UNIVERSE_CATEGORIES
} from "../../../lib/closedFormV1";

const storeKey = "odyssey:book:kid";

type KidChoices = {
  avatarId?: string;
  comfortObjectType?: string;
  petType?: string;
  auraColor?: string;
  magicalTool?: string;
  universeCategory?: string;
};

const avatarChoices = [
  { id: "small", label: "Petite silhouette" },
  { id: "tall", label: "Grande silhouette" },
  { id: "robust", label: "Silhouette robuste" }
];

const comfortChoices = COMFORT_OBJECT_TYPES.filter((item) => ["teddy", "blanket", "plush_cat"].includes(item.id));
const petChoices = PET_TYPES.filter((item) => ["dog", "cat", "rabbit"].includes(item.id));
const auraChoices = AURA_COLORS.filter((item) => ["blue", "gold", "violet"].includes(item.id));
const toolChoices = MAGICAL_TOOLS.filter((item) => ["calm_compass", "light_lantern", "shield_cape"].includes(item.id));
const universeChoices = UNIVERSE_CATEGORIES.filter((item) =>
  ["forest_magic", "space_odyssey", "deep_ocean"].includes(item.id)
);

const KidClient = () => {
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
      router.replace(`/book/parent?sid=${encodeURIComponent(sessionId ?? "")}&mode=express${tokenParam}`);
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
    if (step === 0) return "Un gardien se reveille...";
    if (step === 1) return "Quelle est ta forme ?";
    if (step === 2) return "Qui te rassure quand tu en as besoin ?";
    if (step === 3) return "Quelle est ta lumiere ?";
    if (step === 4) return "Ou commence ton aventure ?";
    return "";
  }, [step]);

  const handleAvatar = async (avatarId: string) => {
    const next = { ...choices, avatarId };
    persist(next);
    if (sessionId) {
      await sendOnboardingEvent(sessionId, "avatar", "avatar_selected", { avatarId });
    }
    setTimeout(() => setStep(2), 400);
  };

  const handleAnchors = async (comfortObjectType: string, petType: string) => {
    const next = { ...choices, comfortObjectType, petType };
    persist(next);
    if (sessionId) {
      await sendOnboardingEvent(sessionId, "anchors", "anchors_selected", {
        comfortObjectType,
        petType
      });
    }
    setTimeout(() => setStep(3), 400);
  };

  const handlePower = async (auraColor: string, magicalTool: string) => {
    const next = { ...choices, auraColor, magicalTool };
    persist(next);
    if (sessionId) {
      await sendOnboardingEvent(sessionId, "power", "power_selected", {
        auraColor,
        magicalTool
      });
    }
    setTimeout(() => setStep(4), 400);
  };

  const handleUniverse = async (universeCategory: string) => {
    const next = { ...choices, universeCategory };
    persist(next);
    if (sessionId) {
      await sendOnboardingEvent(sessionId, "universe", "universe_selected", {
        universeCategory
      });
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
            {avatarChoices.map((choice) => (
              <LargeChoiceCard
                key={choice.id}
                title={choice.label}
                selected={choices.avatarId === choice.id}
                onClick={() => handleAvatar(choice.id)}
              />
            ))}
          </div>
        ) : null}

        {step === 2 ? (
          <div className={styles.grid}>
            <div>
              <div className={styles.subtitle}>Ton doudou</div>
              <div className={styles.grid}>
                {comfortChoices.map((choice) => (
                  <LargeChoiceCard
                    key={choice.id}
                    title={choice.labelFr}
                    selected={choices.comfortObjectType === choice.id}
                    onClick={() => {
                      const comfort = choice.id;
                      const pet = choices.petType;
                      const next = { ...choices, comfortObjectType: comfort };
                      persist(next);
                      if (pet) {
                        handleAnchors(comfort, pet);
                      }
                    }}
                  />
                ))}
              </div>
            </div>
            <div>
              <div className={styles.subtitle}>Ton animal</div>
              <div className={styles.grid}>
                {petChoices.map((choice) => (
                  <LargeChoiceCard
                    key={choice.id}
                    title={choice.labelFr}
                    selected={choices.petType === choice.id}
                    onClick={() => {
                      const pet = choice.id;
                      const comfort = choices.comfortObjectType;
                      const next = { ...choices, petType: pet };
                      persist(next);
                      if (comfort) {
                        handleAnchors(comfort, pet);
                      }
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <>
            <div className={styles.subtitle}>Choisis ta couleur</div>
            <div className={styles.colors}>
              {auraChoices.map((color) => (
                <button
                  key={color.id}
                  type="button"
                  className={styles.colorButton}
                  style={{ background: color.labelFr === "Or" ? "#f2b24c" : color.labelFr === "Violet" ? "#8c6ad9" : "#4a90e2" }}
                  onClick={() => {
                    const next = { ...choices, auraColor: color.id };
                    persist(next);
                  }}
                />
              ))}
            </div>
            <div className={styles.subtitle}>Quel objet t aide ?</div>
            <div className={styles.grid}>
              {toolChoices.map((choice) => (
                <LargeChoiceCard
                  key={choice.id}
                  title={choice.labelFr}
                  selected={choices.magicalTool === choice.id}
                  onClick={() => {
                    const aura = choices.auraColor ?? auraChoices[0].id;
                    handlePower(aura, choice.id);
                  }}
                />
              ))}
            </div>
          </>
        ) : null}

        {step === 4 ? (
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
                router.push(`/book/parent?sid=${encodeURIComponent(sessionId)}&mode=adventure${tokenParam}`);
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

export default KidClient;
