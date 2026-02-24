"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./parent.module.css";
import { ParentFormSection } from "../../../components/ParentFormSection";
import PrimaryButton from "../../../components/PrimaryButton";
import { DevBadge } from "../../../components/DevBadge";
import { createWorkbookOrder, sendOnboardingEvent } from "../../../lib/api";
import {
  AURA_COLORS,
  CHILD_AGES,
  CHILD_GENDERS,
  COLOR_PALETTES,
  COMFORT_OBJECT_TYPES,
  FEAR_TO_SOLVE,
  FINAL_BADGES,
  GLASSES,
  HAIR_COLORS,
  HAIR_STYLES,
  HEARING_AIDS,
  EMOTIONAL_PROFILES,
  INCLUSION_POWERS,
  INCLUSIVE_COMPANION_PRESETS,
  LANGUAGES,
  MAGIC_SYMBOLS,
  MAGICAL_TOOLS,
  MOBILITY,
  NARRATIVE_ARCHETYPES,
  PASSIONS,
  PET_TYPES,
  REFUGE_PHRASE_PRESETS,
  SIGNATURE_MARKS,
  SKIN_TONES,
  TOTAL_PAGES,
  UNIVERSE_CATEGORIES,
  VISUAL_STYLES,
  WORKBOOK_LINE_ART_STYLES,
  closedWorkbookFormSchemaV1,
  createDefaultWorkbookForm,
  deriveClimaxPagesCount,
  deriveAgingModeFromAge,
  deriveZoneEcritureLangue,
  type ClosedWorkbookFormV1,
  EYE_COLORS,
  DEFAULT_AVATAR
} from "../../../lib/closedFormV1";
import { LanguagePicker } from "../../../components/forms/LanguagePicker";
import { MultiChips } from "../../../components/forms/MultiChips";
import { SelectChips } from "../../../components/forms/SelectChips";
import { SelectSingle } from "../../../components/forms/SelectSingle";
import { TextInputBounded } from "../../../components/forms/TextInputBounded";
import { Toggle } from "../../../components/forms/Toggle";
import { PhotoUpload, type UploadValue } from "../../../components/forms/PhotoUpload";
import { ConsentCheckbox } from "../../../components/forms/ConsentCheckbox";

const kidStoreKey = "odyssey:workbook:kid";
const parentStoreKey = "odyssey:workbook:parent";

const companionOptions = INCLUSIVE_COMPANION_PRESETS.filter((item) => item.id !== "custom");
const VOLUME_OPTIONS = Array.from({ length: 6 }, (_, idx) => ({
  id: idx + 1,
  label: `Tome ${idx + 1}`
}));

type KidChoices = {
  universeCategory?: string;
  auraColor?: string;
  passion?: string;
  visualStyleId?: string;
};
type AvatarShape = NonNullable<ClosedWorkbookFormV1["avatar"]>;

const WorkbookParentClient = () => {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("sid");
  const uploadToken = params.get("ut");
  const volumeParam = params.get("volume");
  const mode = (params.get("mode") ?? "express").toLowerCase();
  const isAdventure = mode === "adventure";
  const [form, setForm] = useState<ClosedWorkbookFormV1>(() => {
    const base = createDefaultWorkbookForm();
    return {
      ...base,
      workbook: {
        ...base.workbook,
        pointAndClickEnabled: mode === "adventure"
      }
    };
  });
  const [recap, setRecap] = useState<KidChoices>({});
  const [error, setError] = useState<string | null>(null);
  const [seriesHint, setSeriesHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const devTools = process.env.NEXT_PUBLIC_DEV_TOOLS === "true";

  useEffect(() => {
    if (!sessionId) return;
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(kidStoreKey);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as KidChoices;
      setRecap(parsed);
      setForm((prev: ClosedWorkbookFormV1) => {
        const next = { ...prev };
        if (parsed.universeCategory) {
          next.universeCategory = parsed.universeCategory as ClosedWorkbookFormV1["universeCategory"];
        }
        if (parsed.auraColor) {
          next.auraColor = parsed.auraColor as ClosedWorkbookFormV1["auraColor"];
        }
        if (parsed.visualStyleId) {
          next.visualStyleId = parsed.visualStyleId as ClosedWorkbookFormV1["visualStyleId"];
        }
        if (parsed.passion) {
          const passions = Array.from(new Set([parsed.passion, ...next.passions]));
          next.passions = passions.slice(0, 3) as ClosedWorkbookFormV1["passions"];
        }
        return next;
      });
    } catch {
      setRecap({});
    }
  }, [sessionId]);

  useEffect(() => {
    const raw =
      volumeParam ?? (typeof window !== "undefined" ? window.localStorage.getItem("odyssey:v1:volumeNumber") : null);
    const value = raw ? Number(raw) : NaN;
    if (!Number.isFinite(value)) return;
    const clamped = Math.min(6, Math.max(1, Math.trunc(value)));
    updateForm({ volumeNumber: clamped });
  }, [volumeParam]);

  useEffect(() => {
    const name = form.childName.trim();
    const age = Number(form.childAge);
    if (!name || !Number.isFinite(age)) {
      setSeriesHint(null);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/series/hint?childName=${encodeURIComponent(name)}&childAge=${age}`, {
      credentials: "include",
      signal: controller.signal
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.hasSeries) {
          setSeriesHint("Vous avez déjà créé le Tome 1. Souhaitez-vous continuer la série ?");
        } else {
          setSeriesHint(null);
        }
      })
      .catch(() => null);
    return () => controller.abort();
  }, [form.childName, form.childAge]);

  const isRtl = form.languages.primary === "ar";

  const recapEntries = useMemo(() => {
    if (!isAdventure) return [];
    const entries: Array<{ label: string; value: string }> = [];
    if (recap.universeCategory) entries.push({ label: "Univers", value: recap.universeCategory });
    if (recap.auraColor) entries.push({ label: "Aura", value: recap.auraColor });
    if (recap.passion) entries.push({ label: "Passion", value: recap.passion });
    return entries;
  }, [isAdventure, recap]);

  const updateForm = (patch: Partial<ClosedWorkbookFormV1>) => {
    setForm((prev: ClosedWorkbookFormV1) => ({ ...prev, ...patch }));
  };

  const identity = form.identity ?? { likenessTarget: "standard", consentConfirmed: false };
  const avatar = form.avatar ?? DEFAULT_AVATAR;
  const anyUpload = Boolean(
    form.uploads?.childPhoto?.mode === "upload" ||
      form.uploads?.parentPhoto?.mode === "upload" ||
      form.uploads?.comfortObjectPhoto?.mode === "upload" ||
      form.uploads?.petPhoto?.mode === "upload"
  );

  const normalizeOptionalText = (value: string | null | undefined) => {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return trimmed.length ? trimmed : undefined;
  };

  const sanitizeForm = (input: ClosedWorkbookFormV1): ClosedWorkbookFormV1 => {
    return {
      ...input,
      comfortObject: {
        ...input.comfortObject,
        name: normalizeOptionalText(input.comfortObject.name)
      },
      pet: {
        ...input.pet,
        name: normalizeOptionalText(input.pet.name)
      },
      parentName: normalizeOptionalText(input.parentName),
      refugePhrase: {
        presetId: input.refugePhrase.presetId,
        customText:
          input.refugePhrase.presetId === "custom"
            ? normalizeOptionalText(input.refugePhrase.customText)
            : undefined
      },
      inclusion: {
        ...input.inclusion,
        companionCustomName:
          input.inclusion.companionNamePreset === "custom"
            ? normalizeOptionalText(input.inclusion.companionCustomName)
            : undefined
      },
      identity: {
        likenessTarget: input.identity?.likenessTarget ?? "standard",
        consentConfirmed: Boolean(input.identity?.consentConfirmed)
      },
      languages: {
        primary: input.languages.primary,
        secondary: normalizeOptionalText(input.languages.secondary ?? undefined)
      }
    };
  };

  const updateUpload = (field: keyof ClosedWorkbookFormV1["uploads"], value: UploadValue) => {
    const nextIdentity = {
      likenessTarget:
        field === "childPhoto" && value.mode === "upload" ? "high" : identity.likenessTarget,
      consentConfirmed: identity.consentConfirmed
    };
    updateForm({
      uploads: { ...form.uploads, [field]: value },
      identity: nextIdentity
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!sessionId) return;
    setError(null);
    const sanitized = sanitizeForm(form);
    const parsed = closedWorkbookFormSchemaV1.safeParse(sanitized);
    if (!parsed.success) {
      setError("Certains champs sont incomplets ou invalides.");
      return;
    }
    setLoading(true);
    try {
      const payload = {
        schemaVersion: 1,
        productType: "WORKBOOK" as const,
        form: parsed.data
      };
      await sendOnboardingEvent(sessionId, "parent_form", "parent_form_submitted", payload);
      const { orderNumber } = await createWorkbookOrder(sessionId, payload);
      window.localStorage.setItem(parentStoreKey, JSON.stringify(payload));
      router.push(
        `/workbook/pay?sid=${encodeURIComponent(sessionId)}&oid=${encodeURIComponent(orderNumber)}`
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
          <p>Revenez a la page d accueil pour demarrer.</p>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page} dir={isRtl ? "rtl" : "ltr"}>
      <header className={styles.header}>
        <div>
          <h1 className="h1-editorial">Espace parent</h1>
          <p>Choisissez les details pour personnaliser le cahier.</p>
        </div>
        {devTools ? <DevBadge /> : null}
      </header>

      {!isAdventure ? (
        <div className={styles.notice}>
          Mode Express : vous pouvez ajouter quelques details,
          <br />
          ou laisser les activites se completer toutes seules, en douceur.
        </div>
      ) : null}

      {recapEntries.length ? (
        <div className={styles.recap}>
          {recapEntries.map((item) => (
            <span key={item.label}>
              {item.label}: {item.value}
            </span>
          ))}
        </div>
      ) : null}

      <form className={styles.form} onSubmit={handleSubmit}>
        {error ? <div className={styles.notice}>{error}</div> : null}

        <ParentFormSection title="Identite enfant" description="Champs obligatoires.">
          <TextInputBounded
            label="Prenom"
            value={form.childName}
            maxLength={20}
            onChange={(value) => updateForm({ childName: value })}
            required
          />
          <SelectSingle
            label="Age"
            value={form.childAge}
            options={CHILD_AGES.map((age) => ({ id: age.id, label: age.labelFr }))}
            onChange={(value) => {
              const modeValue = deriveAgingModeFromAge(value);
              updateForm({
                childAge: value,
                climaxPagesCount: deriveClimaxPagesCount(modeValue),
                agingMode: null
              });
            }}
          />
          <SelectSingle
            label="Genre"
            value={form.childGender}
            options={CHILD_GENDERS.map((g) => ({ id: g.id, label: g.labelFr }))}
            onChange={(value) => updateForm({ childGender: value })}
          />
          {!isAdventure ? (
            <div className={styles.form}>
              <div className={styles.notice}>
                Avatar {form.uploads.childPhoto.mode === "upload" ? "(optionnel si photo)" : "(requis)"}
              </div>
              <SelectSingle
                label="Cheveux"
                value={avatar.hairStyle}
                options={HAIR_STYLES.map((item) => ({ id: item.id, label: item.labelFr }))}
                onChange={(value) =>
                  updateForm({
                    avatar: {
                      ...avatar,
                      hairStyle: value as AvatarShape["hairStyle"]
                    }
                  })
                }
              />
              <SelectSingle
                label="Couleur des cheveux"
                value={avatar.hairColor}
                options={HAIR_COLORS.map((item) => ({ id: item.id, label: item.labelFr }))}
                onChange={(value) =>
                  updateForm({
                    avatar: {
                      ...avatar,
                      hairColor: value as AvatarShape["hairColor"]
                    }
                  })
                }
              />
              <SelectSingle
                label="Couleur des yeux"
                value={avatar.eyeColor}
                options={EYE_COLORS.map((item) => ({ id: item.id, label: item.labelFr }))}
                onChange={(value) =>
                  updateForm({
                    avatar: {
                      ...avatar,
                      eyeColor: value as AvatarShape["eyeColor"]
                    }
                  })
                }
              />
              <SelectSingle
                label="Teint de peau"
                value={avatar.skinTone}
                options={SKIN_TONES.map((item) => ({ id: item.id, label: item.labelFr }))}
                onChange={(value) =>
                  updateForm({
                    avatar: {
                      ...avatar,
                      skinTone: value as AvatarShape["skinTone"]
                    }
                  })
                }
              />
              <SelectSingle
                label="Lunettes"
                value={avatar.glasses}
                options={GLASSES.map((item) => ({ id: item.id, label: item.labelFr }))}
                onChange={(value) =>
                  updateForm({
                    avatar: {
                      ...avatar,
                      glasses: value as AvatarShape["glasses"]
                    }
                  })
                }
              />
              <SelectSingle
                label="Aide auditive"
                value={avatar.hearingAid}
                options={HEARING_AIDS.map((item) => ({ id: item.id, label: item.labelFr }))}
                onChange={(value) =>
                  updateForm({
                    avatar: {
                      ...avatar,
                      hearingAid: value as AvatarShape["hearingAid"]
                    }
                  })
                }
              />
              <SelectSingle
                label="Mobilite"
                value={avatar.mobility}
                options={MOBILITY.map((item) => ({ id: item.id, label: item.labelFr }))}
                onChange={(value) =>
                  updateForm({
                    avatar: {
                      ...avatar,
                      mobility: value as AvatarShape["mobility"]
                    }
                  })
                }
              />
              <SelectSingle
                label="Marque distinctive"
                value={avatar.signatureMark}
                options={SIGNATURE_MARKS.map((item) => ({ id: item.id, label: item.labelFr }))}
                onChange={(value) =>
                  updateForm({
                    avatar: {
                      ...avatar,
                      signatureMark: value as AvatarShape["signatureMark"]
                    }
                  })
                }
              />
            </div>
          ) : null}
        </ParentFormSection>

        {!isAdventure ? (
          <ParentFormSection title="Univers et archetype">
            <SelectSingle
              label="Univers"
              value={form.universeCategory}
              options={UNIVERSE_CATEGORIES.map((item) => ({ id: item.id, label: item.labelFr }))}
              onChange={(value) => updateForm({ universeCategory: value })}
            />
            <SelectSingle
              label="Archetype"
              value={form.narrativeArchetype}
              options={NARRATIVE_ARCHETYPES.map((item) => ({ id: item.id, label: item.labelFr }))}
              onChange={(value) => updateForm({ narrativeArchetype: value })}
            />
          </ParentFormSection>
        ) : null}

        <ParentFormSection title="Passions et peur">
          <MultiChips
            label="Passions"
            value={form.passions}
            options={PASSIONS.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) => updateForm({ passions: value })}
            min={1}
            max={3}
          />
          <SelectSingle
            label="Peur a apaiser"
            value={form.fearToSolve}
            options={FEAR_TO_SOLVE.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) => updateForm({ fearToSolve: value })}
          />
        </ParentFormSection>

        {!isAdventure ? (
          <ParentFormSection title="Symboles">
            <SelectSingle
              label="Aura"
              value={form.auraColor}
              options={AURA_COLORS.map((item) => ({ id: item.id, label: item.labelFr }))}
              onChange={(value) => updateForm({ auraColor: value })}
            />
            <SelectSingle
              label="Symbole"
              value={form.magicSymbol}
              options={MAGIC_SYMBOLS.map((item) => ({ id: item.id, label: item.labelFr }))}
              onChange={(value) => updateForm({ magicSymbol: value })}
            />
            <SelectSingle
              label="Badge final"
              value={form.finalBadge}
              options={FINAL_BADGES.map((item) => ({ id: item.id, label: item.labelFr }))}
              onChange={(value) => updateForm({ finalBadge: value })}
            />
          </ParentFormSection>
        ) : null}

        <ParentFormSection title="Ancrages">
          <TextInputBounded
            label="Nom du doudou"
            value={form.comfortObject.name ?? ""}
            maxLength={20}
            onChange={(value) =>
              updateForm({ comfortObject: { ...form.comfortObject, name: value } })
            }
          />
          {!isAdventure ? (
            <SelectSingle
              label="Type de doudou"
              value={form.comfortObject.type}
              options={COMFORT_OBJECT_TYPES.map((item) => ({ id: item.id, label: item.labelFr }))}
              onChange={(value) =>
                updateForm({ comfortObject: { ...form.comfortObject, type: value } })
              }
            />
          ) : null}
          <TextInputBounded
            label="Nom de l animal"
            value={form.pet.name ?? ""}
            maxLength={20}
            onChange={(value) => updateForm({ pet: { ...form.pet, name: value } })}
          />
          {!isAdventure ? (
            <SelectSingle
              label="Type d animal"
              value={form.pet.type}
              options={PET_TYPES.map((item) => ({ id: item.id, label: item.labelFr }))}
              onChange={(value) => updateForm({ pet: { ...form.pet, type: value } })}
            />
          ) : null}
        </ParentFormSection>

        <ParentFormSection title="Photo (optionnel, recommande pour ressemblance)">
          <PhotoUpload
            label="Photo enfant"
            kind="child_photo"
            sessionId={sessionId}
            uploadToken={uploadToken ?? undefined}
            value={form.uploads.childPhoto}
            onChange={(value) => updateUpload("childPhoto", value)}
            helper="Photo principale pour la ressemblance."
          />
          <PhotoUpload
            label="Photo parent"
            kind="parent_photo"
            sessionId={sessionId}
            uploadToken={uploadToken ?? undefined}
            value={form.uploads.parentPhoto ?? { mode: "none" }}
            onChange={(value) => updateUpload("parentPhoto", value)}
          />
          <PhotoUpload
            label="Photo doudou"
            kind="comfort_object_photo"
            sessionId={sessionId}
            uploadToken={uploadToken ?? undefined}
            value={form.uploads.comfortObjectPhoto ?? { mode: "none" }}
            onChange={(value) => updateUpload("comfortObjectPhoto", value)}
          />
          <PhotoUpload
            label="Photo animal"
            kind="pet_photo"
            sessionId={sessionId}
            uploadToken={uploadToken ?? undefined}
            value={form.uploads.petPhoto ?? { mode: "none" }}
            onChange={(value) => updateUpload("petPhoto", value)}
          />
          <Toggle
            label="Mode ressemblance"
            checked={identity.likenessTarget === "high"}
            onChange={(checked) =>
              updateForm({ identity: { ...identity, likenessTarget: checked ? "high" : "standard" } })
            }
            helper="Augmente la coherence du visage sur toutes les images."
          />
          {anyUpload ? (
            <ConsentCheckbox
              checked={identity.consentConfirmed}
              onChange={(value) => updateForm({ identity: { ...identity, consentConfirmed: value } })}
              required
            />
          ) : null}
        </ParentFormSection>

        <ParentFormSection title="Phrase refuge">
          <TextInputBounded
            label="Votre prenom"
            value={form.parentName ?? ""}
            maxLength={20}
            onChange={(value) => updateForm({ parentName: value })}
          />
          <SelectSingle
            label="Phrase refuge"
            value={form.refugePhrase.presetId}
            options={REFUGE_PHRASE_PRESETS.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) =>
              updateForm({
                refugePhrase: {
                  presetId: value,
                  customText: value === "custom" ? form.refugePhrase.customText : undefined
                }
              })
            }
          />
          {form.refugePhrase.presetId === "custom" ? (
            <TextInputBounded
              label="Phrase personnelle"
              value={form.refugePhrase.customText ?? ""}
              maxLength={60}
              onChange={(value) =>
                updateForm({
                  refugePhrase: {
                    presetId: "custom",
                    customText: value
                  }
                })
              }
            />
          ) : null}
        </ParentFormSection>

        <ParentFormSection title="Inclusion">
          <SelectSingle
            label="Theme"
            value={form.inclusion.emotionalProfileId ?? EMOTIONAL_PROFILES[0]?.id ?? "explorer_energetic"}
            options={EMOTIONAL_PROFILES.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) =>
              updateForm({ inclusion: { ...form.inclusion, emotionalProfileId: value } })
            }
          />
          <SelectSingle
            label="Compagnon"
            value={form.inclusion.companionNamePreset}
            options={companionOptions.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) =>
              updateForm({
                inclusion: {
                  ...form.inclusion,
                  companionNamePreset: value,
                  companionCustomName: ""
                }
              })
            }
          />
          <SelectSingle
            label="Outil magique"
            value={form.inclusion.magicalTool}
            options={MAGICAL_TOOLS.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) => updateForm({ inclusion: { ...form.inclusion, magicalTool: value } })}
          />
          <SelectSingle
            label="Pouvoir"
            value={form.inclusion.inclusionPower}
            options={INCLUSION_POWERS.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) => updateForm({ inclusion: { ...form.inclusion, inclusionPower: value } })}
          />
        </ParentFormSection>

        <ParentFormSection title="Style et langue">
          <SelectSingle
            label="Style visuel"
            value={form.visualStyleId}
            options={VISUAL_STYLES.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) => updateForm({ visualStyleId: value })}
          />
          {!isAdventure ? (
            <SelectSingle
              label="Palette"
              value={form.colorPalette}
              options={COLOR_PALETTES.map((item) => ({ id: item.id, label: item.labelFr }))}
              onChange={(value) => updateForm({ colorPalette: value })}
            />
          ) : null}
          <LanguagePicker
            primary={form.languages.primary}
            secondary={form.languages.secondary ?? ""}
            options={LANGUAGES.map((lang) => ({ id: lang.id, label: lang.labelFr }))}
            onChange={(value) => {
              const zone = deriveZoneEcritureLangue(value.primary);
              updateForm({
                languages: value,
                workbook: { ...form.workbook, zoneEcritureLangue: zone }
              });
            }}
          />
        </ParentFormSection>

        <ParentFormSection title="Workbook">
          <SelectSingle
            label="Style line art"
            value={form.workbook.lineArtStyle}
            options={WORKBOOK_LINE_ART_STYLES.map((item) => ({ id: item.id, label: item.labelFr }))}
            onChange={(value) =>
              updateForm({ workbook: { ...form.workbook, lineArtStyle: value } })
            }
          />
          <Toggle
            label="Zone d ecriture"
            checked={form.workbook.zoneEcritureLangue}
            onChange={(value) =>
              updateForm({ workbook: { ...form.workbook, zoneEcritureLangue: value } })
            }
          />
          <Toggle
            label="Point and click"
            checked={form.workbook.pointAndClickEnabled}
            onChange={(value) =>
              updateForm({ workbook: { ...form.workbook, pointAndClickEnabled: value } })
            }
          />
        </ParentFormSection>

        <ParentFormSection title="Structure">
          <SelectSingle
            label="Volume de l’aventure"
            value={form.volumeNumber}
            options={VOLUME_OPTIONS}
            onChange={(value) => updateForm({ volumeNumber: value })}
            helper="Chaque tome est une histoire complète. Vous pouvez les lire dans l’ordre ou séparément."
          />
          {seriesHint ? <div className={styles.notice}>{seriesHint}</div> : null}
          <SelectChips
            label="Total pages"
            value={TOTAL_PAGES}
            options={[{ id: TOTAL_PAGES, label: `${TOTAL_PAGES} pages` }]}
            onChange={(value) => value}
            disabled
          />
        </ParentFormSection>

        <ParentFormSection title="Securite">
          <Toggle label="PEGI 3" checked={form.safety.pegiLevel === 3} onChange={() => null} disabled />
          <Toggle label="Filtre strict" checked={form.safety.contentFilterStrict} onChange={() => null} disabled />
          <Toggle label="Garde hallucination" checked={form.safety.hallucinationGuard} onChange={() => null} disabled />
        </ParentFormSection>

        <PrimaryButton type="submit" disabled={loading}>
          {loading ? "Preparation..." : "Creer le cahier"}
        </PrimaryButton>
      </form>
    </main>
  );
};

export default WorkbookParentClient;
