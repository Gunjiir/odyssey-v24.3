"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./parent.module.css";
import { ParentFormSection } from "../../components/ParentFormSection";
import PrimaryButton from "../../components/PrimaryButton";
import { DevBadge } from "../../components/DevBadge";
import { createOrder, getSessionSummary, sendOnboardingEvent } from "../../lib/api";
import { parentOptionsSchema } from "../../lib/validation";

type Recap = Record<string, string>;

const defaultByAge = (age: number) => {
  if (age <= 5) return { TOTAL_PAGES: 10, CLIMAX_PAGES_COUNT: 1, PEGI_LEVEL: 3 as const };
  if (age <= 9) return { TOTAL_PAGES: 15, CLIMAX_PAGES_COUNT: 2, PEGI_LEVEL: 7 as const };
  return { TOTAL_PAGES: 20, CLIMAX_PAGES_COUNT: 3, PEGI_LEVEL: 7 as const };
};

const ParentClient = () => {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("sid");
  const mode = (params.get("mode") ?? "express").toLowerCase();
  const isAdventure = mode === "adventure";
  const [recap, setRecap] = useState<Recap>({});
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(() => {
    const ageDefaults = defaultByAge(7);
    return {
      CHILD_NAME: "",
      CHILD_AGE: 7,
      CHILD_GENDER: "",
      AVATAR_DESCRIPTION: "",
      COMFORT_OBJECT_NAME: "",
      COMFORT_OBJECT_TYPE: "",
      PET_NAME: "",
      PET_TYPE: "",
      PARENT_NAME: "",
      PARENT_PHRASE_REFUGE: "",
      INCLUSIVE_COMPANION_NAME: "",
      INCLUSION_THEME: "",
      MAGICAL_TOOL: "",
      INCLUSION_POWER: "",
      PASSION_1: "",
      PASSION_2: "",
      FEAR_TO_SOLVE: "",
      VISUAL_STYLE: "watercolor",
      COLOR_PALETTE: "soft",
      LANGUAGE_PRIMARY: "fr",
      LANGUAGE_SECONDARY: "",
      VOLUME_NUMBER: 1,
      TOTAL_PAGES: ageDefaults.TOTAL_PAGES,
      CLIMAX_PAGES_COUNT: ageDefaults.CLIMAX_PAGES_COUNT,
      PEGI_LEVEL: 3,
      CONTENT_FILTER_STRICT: true,
      HALLUCINATION_GUARD: true
    };
  });

  const devTools = process.env.NEXT_PUBLIC_DEV_TOOLS === "true";

  useEffect(() => {
    if (!sessionId) return;
    const stored = window.localStorage.getItem("odyssey:kid");
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as Record<string, string>;
        setRecap(parsed);
        setForm((prev) => ({
          ...prev,
          COMFORT_OBJECT_TYPE: parsed.comfortObjectType ?? prev.COMFORT_OBJECT_TYPE,
          PET_TYPE: parsed.petType ?? prev.PET_TYPE
        }));
      } catch {
        setRecap({});
      }
    }
    getSessionSummary(sessionId).catch(() => null);
  }, [sessionId]);

  const recapEntries = useMemo(() => {
    if (!isAdventure) return [];
    return [
      { key: "avatar", value: recap.avatarId ?? "-" },
      { key: "aura", value: recap.auraColor ?? "-" },
      { key: "univers", value: recap.universeCategory ?? "-" }
    ];
  }, [isAdventure, recap]);

  const updateField = (key: string, value: string | number | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const applyAgeDefaults = (ageValue: number) => {
    const defaults = defaultByAge(ageValue);
    setForm((prev) => ({
      ...prev,
      TOTAL_PAGES: defaults.TOTAL_PAGES,
      CLIMAX_PAGES_COUNT: defaults.CLIMAX_PAGES_COUNT,
      PEGI_LEVEL: 3
    }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!sessionId) return;
    const parsed = parentOptionsSchema.parse(form);
    setLoading(true);
    try {
      await sendOnboardingEvent(sessionId, "parent_form", "parent_form_submitted", parsed);
      const { orderNumber } = await createOrder(sessionId, parsed);
      window.localStorage.setItem("odyssey:parent", JSON.stringify(parsed));
      router.push(
        `/pay?sid=${encodeURIComponent(sessionId)}&oid=${encodeURIComponent(orderNumber)}`
      );
    } catch {
      setLoading(false);
    }
  };

  if (!sessionId) {
    return (
      <main className={styles.page}>
        <div className={styles.centerCard}>
          <h2 className="h2-standard">Session manquante</h2>
          <p>Revenez a la page d accueil pour demarrer une aventure.</p>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className="h1-editorial">Espace parent</h1>
          <p>Quelques details pour personnaliser l histoire.</p>
        </div>
        {devTools ? <DevBadge /> : null}
      </header>

      {!isAdventure ? (
        <div className={styles.notice}>
          Mode Express : vous pouvez ajouter quelques details,
          <br />
          ou laisser l histoire se completer toute seule, en douceur.
        </div>
      ) : null}

      {recapEntries.length ? (
        <div className={styles.recap}>
          {recapEntries.map((item) => (
            <span key={item.key}>
              {item.key}: {item.value}
            </span>
          ))}
        </div>
      ) : null}

      <form className={styles.form} onSubmit={handleSubmit}>
        <ParentFormSection title="Identite enfant" description="Obligatoire pour personnaliser.">
          <label>
            Prenom
            <input
              value={form.CHILD_NAME}
              onChange={(e) => updateField("CHILD_NAME", e.target.value)}
              required
            />
          </label>
          <label>
            Age
            <input
              type="number"
              value={form.CHILD_AGE}
              min={3}
              max={12}
              onChange={(e) => updateField("CHILD_AGE", Number(e.target.value))}
              onBlur={(e) => applyAgeDefaults(Number(e.target.value))}
              required
            />
          </label>
          <label>
            Genre (optionnel)
            <input value={form.CHILD_GENDER} onChange={(e) => updateField("CHILD_GENDER", e.target.value)} />
          </label>
          {!isAdventure ? (
            <label>
              Description avatar (optionnel)
              <input
                value={form.AVATAR_DESCRIPTION}
                onChange={(e) => updateField("AVATAR_DESCRIPTION", e.target.value)}
              />
            </label>
          ) : null}
        </ParentFormSection>

        <ParentFormSection title="Ancrages" description="Doudou, animal, phrase refuge.">
          <label>
            Nom du doudou
            <input
              value={form.COMFORT_OBJECT_NAME}
              onChange={(e) => updateField("COMFORT_OBJECT_NAME", e.target.value)}
            />
          </label>
          {!isAdventure ? (
            <label>
              Type du doudou
              <input
                value={form.COMFORT_OBJECT_TYPE}
                onChange={(e) => updateField("COMFORT_OBJECT_TYPE", e.target.value)}
              />
            </label>
          ) : null}
          <label>
            Nom de l animal
            <input value={form.PET_NAME} onChange={(e) => updateField("PET_NAME", e.target.value)} />
          </label>
          {!isAdventure ? (
            <label>
              Type de l animal
              <input value={form.PET_TYPE} onChange={(e) => updateField("PET_TYPE", e.target.value)} />
            </label>
          ) : null}
          <label>
            Nom du parent
            <input value={form.PARENT_NAME} onChange={(e) => updateField("PARENT_NAME", e.target.value)} />
          </label>
          <label>
            Phrase refuge
            <input
              value={form.PARENT_PHRASE_REFUGE}
              onChange={(e) => updateField("PARENT_PHRASE_REFUGE", e.target.value)}
            />
          </label>
        </ParentFormSection>

        <ParentFormSection title="Inclusion" description="Compagnon et pouvoir.">
          <label>
            Nom du compagnon
            <input
              value={form.INCLUSIVE_COMPANION_NAME}
              onChange={(e) => updateField("INCLUSIVE_COMPANION_NAME", e.target.value)}
            />
          </label>
          <label>
            Theme inclusion
            <input value={form.INCLUSION_THEME} onChange={(e) => updateField("INCLUSION_THEME", e.target.value)} />
          </label>
          <label>
            Pouvoir inclusif
            <input value={form.INCLUSION_POWER} onChange={(e) => updateField("INCLUSION_POWER", e.target.value)} />
          </label>
          {!isAdventure ? (
            <label>
              Outil magique
              <input value={form.MAGICAL_TOOL} onChange={(e) => updateField("MAGICAL_TOOL", e.target.value)} />
            </label>
          ) : null}
        </ParentFormSection>

        <ParentFormSection title="Passions et peur">
          <label>
            Passion 1
            <input value={form.PASSION_1} onChange={(e) => updateField("PASSION_1", e.target.value)} />
          </label>
          <label>
            Passion 2
            <input value={form.PASSION_2} onChange={(e) => updateField("PASSION_2", e.target.value)} />
          </label>
          <label>
            Peur a apaiser
            <input value={form.FEAR_TO_SOLVE} onChange={(e) => updateField("FEAR_TO_SOLVE", e.target.value)} />
          </label>
        </ParentFormSection>

        <ParentFormSection title="Style et langue">
          <label>
            Style visuel
            <select value={form.VISUAL_STYLE} onChange={(e) => updateField("VISUAL_STYLE", e.target.value)}>
              <option value="watercolor">Aquarelle douce</option>
              <option value="toon">Cartoon tendre</option>
              <option value="storybook">Conte classique</option>
            </select>
          </label>
          {!isAdventure ? (
            <label>
              Palette
              <input value={form.COLOR_PALETTE} onChange={(e) => updateField("COLOR_PALETTE", e.target.value)} />
            </label>
          ) : null}
          <label>
            Langue principale
            <select value={form.LANGUAGE_PRIMARY} onChange={(e) => updateField("LANGUAGE_PRIMARY", e.target.value)}>
              <option value="fr">Francais</option>
              <option value="en">Anglais</option>
            </select>
          </label>
          <label>
            Langue secondaire
            <input
              value={form.LANGUAGE_SECONDARY}
              onChange={(e) => updateField("LANGUAGE_SECONDARY", e.target.value)}
            />
          </label>
        </ParentFormSection>

        {!isAdventure ? (
          <ParentFormSection title="Structure livre">
            <label>
              Volume de l aventure
              <select
                value={form.VOLUME_NUMBER}
                onChange={(e) => updateField("VOLUME_NUMBER", Number(e.target.value))}
              >
                <option value={1}>Tome 1</option>
                <option value={2}>Tome 2</option>
                <option value={3}>Tome 3</option>
                <option value={4}>Tome 4</option>
                <option value={5}>Tome 5</option>
                <option value={6}>Tome 6</option>
              </select>
            </label>
            <label>
              Pages totales
              <input
                type="number"
                value={form.TOTAL_PAGES}
                onChange={(e) => updateField("TOTAL_PAGES", Number(e.target.value))}
              />
            </label>
            <label>
              Pages climax
              <input type="number" value={form.CLIMAX_PAGES_COUNT} readOnly />
            </label>
          </ParentFormSection>
        ) : null}

        <ParentFormSection title="Securite">
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={form.CONTENT_FILTER_STRICT}
              onChange={(e) => updateField("CONTENT_FILTER_STRICT", e.target.checked)}
              disabled
            />
            Filtre strict
          </label>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={form.HALLUCINATION_GUARD}
              onChange={(e) => updateField("HALLUCINATION_GUARD", e.target.checked)}
              disabled
            />
            Garde hallucination
          </label>
        </ParentFormSection>

        <PrimaryButton type="submit" disabled={loading}>
          {loading ? "Preparation..." : "Continuer"}
        </PrimaryButton>
      </form>
    </main>
  );
};

export default ParentClient;
