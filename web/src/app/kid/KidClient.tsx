"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./kid.module.css";
import { LargeChoiceCard } from "../../components/LargeChoiceCard";
import { ProgressStepper } from "../../components/ProgressStepper";
import { startSession, sendOnboardingEvent } from "../../lib/api";
import {
  anchorsSelectedPayloadSchema,
  avatarSelectedPayloadSchema,
  powerSelectedPayloadSchema,
  universeSelectedPayloadSchema
} from "../../lib/validation";

type SceneOption = {
  id: string;
  title: string;
  subtitle?: string;
  events: Array<{ eventType: string; payload: Record<string, unknown> }>;
  recap: Record<string, unknown>;
};

const scenes: Array<{ id: string; title: string; options: SceneOption[] }> = [
  {
    id: "scene_1_posture",
    title: "Quelle est ta forme ?",
    options: [
      {
        id: "posture_small",
        title: "Petite silhouette",
        events: [
          {
            eventType: "avatar_selected",
            payload: avatarSelectedPayloadSchema.parse({ avatarId: "small" })
          }
        ],
        recap: { avatarId: "small" }
      },
      {
        id: "posture_tall",
        title: "Grande silhouette",
        events: [
          {
            eventType: "avatar_selected",
            payload: avatarSelectedPayloadSchema.parse({ avatarId: "tall" })
          }
        ],
        recap: { avatarId: "tall" }
      },
      {
        id: "posture_robust",
        title: "Silhouette robuste",
        events: [
          {
            eventType: "avatar_selected",
            payload: avatarSelectedPayloadSchema.parse({ avatarId: "robust" })
          }
        ],
        recap: { avatarId: "robust" }
      }
    ]
  },
  {
    id: "scene_2_anchors",
    title: "Qui te rassure quand tu en as besoin ?",
    options: [
      {
        id: "anchor_teddy",
        title: "Doudou",
        subtitle: "Douceur tout pres.",
        events: [
          {
            eventType: "anchors_selected",
            payload: anchorsSelectedPayloadSchema.parse({
              comfortObjectType: "teddy",
              petType: "owl"
            })
          }
        ],
        recap: { comfortObjectType: "teddy", petType: "owl" }
      },
      {
        id: "anchor_animal",
        title: "Animal",
        subtitle: "Toujours a cote.",
        events: [
          {
            eventType: "anchors_selected",
            payload: anchorsSelectedPayloadSchema.parse({
              comfortObjectType: "teddy",
              petType: "fox"
            })
          }
        ],
        recap: { comfortObjectType: "teddy", petType: "fox" }
      }
    ]
  },
  {
    id: "scene_4_world",
    title: "Ou commence ton aventure ?",
    options: [
      {
        id: "world_forest",
        title: "Portail Foret",
        subtitle: "Feuilles et ruisseaux.",
        events: [
          {
            eventType: "universe_selected",
            payload: universeSelectedPayloadSchema.parse({ universeCategory: "forest" })
          }
        ],
        recap: { universeCategory: "forest" }
      },
      {
        id: "world_space",
        title: "Portail Espace",
        subtitle: "Poussieres d etoiles.",
        events: [
          {
            eventType: "universe_selected",
            payload: universeSelectedPayloadSchema.parse({ universeCategory: "space" })
          }
        ],
        recap: { universeCategory: "space" }
      },
      {
        id: "world_ocean",
        title: "Portail Ocean",
        subtitle: "Vagues douces.",
        events: [
          {
            eventType: "universe_selected",
            payload: universeSelectedPayloadSchema.parse({ universeCategory: "ocean" })
          }
        ],
        recap: { universeCategory: "ocean" }
      }
    ]
  }
];

const KidClient = () => {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("sid");
  const uploadTokenFromUrl = params.get("ut");
  const [sceneIndex, setSceneIndex] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [showGate, setShowGate] = useState(false);
  const [auraChoice, setAuraChoice] = useState<string | null>(null);

  const totalScenes = 4;
  const currentScene =
    sceneIndex !== null && sceneIndex !== 2 ? scenes[sceneIndex >= 2 ? sceneIndex - 1 : sceneIndex] : null;

  useEffect(() => {
    const mode = params.get("mode");
    if (mode && mode.toLowerCase() !== "adventure" && sessionId) {
      const tokenParam = uploadTokenFromUrl ? `&ut=${encodeURIComponent(uploadTokenFromUrl)}` : "";
      router.replace(`/parent?sid=${encodeURIComponent(sessionId)}&mode=express${tokenParam}`);
    }
  }, [params, router, sessionId, uploadTokenFromUrl]);

  const saveRecap = (partial: Record<string, unknown>) => {
    if (typeof window === "undefined") return;
    const existing = JSON.parse(window.localStorage.getItem("odyssey:kid") ?? "{}");
    window.localStorage.setItem("odyssey:kid", JSON.stringify({ ...existing, ...partial }));
  };

  const handleChoice = async (option: SceneOption, sceneId: string) => {
    if (!sessionId || sending) return;
    setSelected(option.id);
    setSending(true);
    try {
      for (const event of option.events) {
        await sendOnboardingEvent(sessionId, sceneId, event.eventType, event.payload);
      }
      saveRecap(option.recap);
      setTimeout(() => {
        setSelected(null);
        setSending(false);
        if (sceneIndex === totalScenes - 1) {
          setShowGate(true);
        } else {
          setSceneIndex((prev) => (prev === null ? 0 : prev + 1));
        }
      }, 650);
    } catch {
      setSending(false);
    }
  };

  const handlePowerAura = (color: string) => {
    setAuraChoice(color);
  };

  const handlePowerTool = async (tool: string) => {
    if (!sessionId || sending) return;
    setSelected(tool);
    setSending(true);
    const payload = powerSelectedPayloadSchema.parse({
      auraColor: auraChoice ?? "blue",
      magicalTool: tool
    });
    await sendOnboardingEvent(sessionId, "scene_3_power", "power_selected", payload);
    saveRecap({ auraColor: payload.auraColor, magicalTool: payload.magicalTool });
    setTimeout(() => {
      setSelected(null);
      setSending(false);
      setAuraChoice(null);
      setSceneIndex(3);
    }, 650);
  };

  const startFresh = async () => {
    const { sessionId: newId, uploadToken } = await startSession();
    const tokenParam = uploadToken ? `&ut=${encodeURIComponent(uploadToken)}` : "";
    router.push(`/kid?sid=${encodeURIComponent(newId)}&mode=adventure${tokenParam}`);
  };

  const gateToParent = () => {
    if (!sessionId) return;
    const tokenParam = uploadTokenFromUrl ? `&ut=${encodeURIComponent(uploadTokenFromUrl)}` : "";
    router.push(`/parent?sid=${encodeURIComponent(sessionId)}&mode=adventure${tokenParam}`);
  };

  const content = (() => {
    if (!sessionId) {
      return (
        <div className={styles.centerCard}>
          <h2 className="h2-standard">Pret pour l aventure ?</h2>
          <p>Nous allons creer une nouvelle session magique.</p>
          <button type="button" className={styles.simpleButton} onClick={startFresh}>
            Demarrer
          </button>
        </div>
      );
    }

    if (sceneIndex === null) {
      return (
        <div className={styles.entry}>
          <div className={styles.entryGlow} />
          <h1 className="h1-editorial">Un gardien se reveille...</h1>
          <button type="button" className={styles.entryButton} onClick={() => setSceneIndex(0)}>
            Toucher pour continuer
          </button>
        </div>
      );
    }

    if (sceneIndex === 2) {
      return (
        <>
          <ProgressStepper total={totalScenes} current={sceneIndex} />
          <h1 className={styles.title}>Quelle est ta lumiere ?</h1>
          {!auraChoice ? (
            <div className={styles.colors}>
              {[
                { id: "blue", color: "#6ec5ff" },
                { id: "yellow", color: "#f7d36b" },
                { id: "violet", color: "#b48cff" }
              ].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={styles.colorButton}
                  style={{ background: c.color }}
                  onClick={() => handlePowerAura(c.id)}
                />
              ))}
            </div>
          ) : (
            <>
              <h2 className={styles.subtitle}>Quel objet t aide ?</h2>
              <div className={styles.grid}>
                {[
                  { id: "wand", title: "Baguette" },
                  { id: "compass", title: "Boussole" },
                  { id: "lantern", title: "Lanterne" }
                ].map((tool) => (
                  <LargeChoiceCard
                    key={tool.id}
                    title={tool.title}
                    selected={selected === tool.id}
                    onClick={() => handlePowerTool(tool.id)}
                  />
                ))}
              </div>
            </>
          )}
        </>
      );
    }

    if (!currentScene) return null;

    return (
      <>
        <ProgressStepper total={totalScenes} current={sceneIndex} />
        <h1 className={styles.title}>{currentScene.title}</h1>
        <div className={styles.grid}>
          {currentScene.options.map((option) => (
            <LargeChoiceCard
              key={option.id}
              title={option.title}
              subtitle={option.subtitle}
              selected={selected === option.id}
              onClick={() => handleChoice(option, currentScene.id)}
            />
          ))}
        </div>
      </>
    );
  })();

  return (
    <main className={styles.page}>
      <section className={styles.panel}>{content}</section>
      {showGate ? (
        <div className={styles.transition}>
          <div className={styles.avatarBadge}>*</div>
          <div className={styles.transitionText}>
            <h2 className="h2-standard">L aventure est prete.</h2>
            <p>Un adulte doit continuer.</p>
          </div>
          <button type="button" className={styles.entryButton} onClick={gateToParent}>
            ESPACE PARENT
          </button>
        </div>
      ) : null}
    </main>
  );
};

export default KidClient;
