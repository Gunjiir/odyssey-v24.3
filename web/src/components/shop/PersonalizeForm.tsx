"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { checkoutApi } from "../../lib/api/checkout";
import { createOrder, markPaidDev, sendConsent, startSession } from "../../lib/api";
import {
  CHILD_AGES,
  CHILD_GENDERS,
  HAIR_STYLES,
  HAIR_COLORS,
  EYE_COLORS,
  SKIN_TONES,
  GLASSES,
  HEARING_AIDS,
  MOBILITY,
  SIGNATURE_MARKS,
  UNIVERSE_CATEGORIES,
  NARRATIVE_ARCHETYPES,
  PASSIONS,
  FEAR_TO_SOLVE,
  EMOTIONAL_PROFILES,
  INCLUSION_POWERS,
  INCLUSIVE_COMPANION_PRESETS,
  MAGICAL_TOOLS,
  COMFORT_OBJECT_TYPES,
  PET_TYPES,
  VISUAL_STYLES,
  COLOR_PALETTES,
  AURA_COLORS,
  MAGIC_SYMBOLS,
  FINAL_BADGES,
  REFUGE_PHRASE_PRESETS,
  LANGUAGES
} from "../../lib/closedFormV1";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { PhotoUpload, type UploadValue } from "../forms/PhotoUpload";
import { ConsentCheckbox } from "../forms/ConsentCheckbox";

type Step = "main" | "inclusion";

export function PersonalizeForm() {
  const { t, rich } = useI18n();
  const tp = (key: string, vars?: Record<string, string | number>) =>
    t(`personalizeForm.${key}`, vars);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [uploadToken, setUploadToken] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("main");
  const [touched, setTouched] = useState<{ childName: boolean }>({ childName: false });
  const [photoConsent, setPhotoConsent] = useState(false);
  const [checkoutConsent, setCheckoutConsent] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [uploads, setUploads] = useState({
    childPhoto: { mode: "none" } as UploadValue,
    parentPhoto: { mode: "none" } as UploadValue,
    comfortObjectPhoto: { mode: "none" } as UploadValue,
    petPhoto: { mode: "none" } as UploadValue
  });
  const sessionInitAttemptedRef = useRef(false);

  const [form, setForm] = useState({
    childName: "",
    childAge: 7,
    childGender: "neutral",
    universe: UNIVERSE_CATEGORIES[0]?.id ?? "forest_magic",
    narrativeArchetype: NARRATIVE_ARCHETYPES[0]?.id ?? "tiny_explorer",
    passion1: "",
    passion2: "",
    fear: FEAR_TO_SOLVE[0]?.id ?? "new_places",
    emotionalProfileId: EMOTIONAL_PROFILES[0]?.id ?? "explorer_energetic",
    inclusionPower: INCLUSION_POWERS[0]?.id ?? "calming_light",
    magicalTool: MAGICAL_TOOLS[0]?.id ?? "calm_compass",
    companionName: "",
    comfortObjectType: COMFORT_OBJECT_TYPES[0]?.id ?? "teddy",
    comfortObjectName: "",
    petType: PET_TYPES[0]?.id ?? "none",
    petName: "",
    parentName: "",
    parentPhraseRefuge: "",
    visualStyleId: VISUAL_STYLES[0]?.id ?? "watercolor_soft",
    languagePrimary: LANGUAGES[0]?.id ?? "fr",
    productType: "PDF_BOOK"
  });

  const universeLabel =
    UNIVERSE_CATEGORIES.find((u) => u.id === form.universe)?.labelFr ??
    tp("preview.universeFallback");
  const toolLabel =
    MAGICAL_TOOLS.find((tool) => tool.id === form.magicalTool)?.labelFr ??
    tp("preview.toolFallback");
  const universeIconMap: Record<string, string> = {
    forest_magic: "??",
    enchanted_garden: "??",
    deep_ocean: "??",
    coral_kingdom: "??",
    space_odyssey: "?",
    mystical_galaxy: "??",
    floating_islands: "???",
    cloud_cities: "??",
    dragon_kingdom: "??",
    ancient_myth_world: "??",
    cozy_family_world: "??",
    dream_realm: "??"
  };
  const previewIcon = universeIconMap[form.universe] ?? "?";
  const previewLine = tp("preview.line", { universe: universeLabel, tool: toolLabel });
  const sections = [
    { key: "child", complete: Boolean(form.childName.trim()) },
    { key: "world", complete: Boolean(form.universe) },
    {
      key: "message",
      complete: Boolean(form.parentName.trim() || form.parentPhraseRefuge.trim())
    }
  ];
  const completedCount = sections.filter((section) => section.complete).length;
  const currentStep = Math.min(3, Math.max(1, completedCount + 1));
  const nextKey = sections.find((section) => !section.complete)?.key ?? "review";
  const nextLabel = tp(`progress.next.${nextKey}`);
  const progressLine = tp("progress.line", { current: currentStep, total: 3, next: nextLabel });
  const productLabelMap: Record<string, string> = {
    PDF_BOOK: tp("labels.productOptions.pdfBook"),
    PRINT_BOOK: tp("labels.productOptions.printBook"),
    PDF_WORKBOOK: tp("labels.productOptions.pdfWorkbook"),
    PRINT_WORKBOOK: tp("labels.productOptions.printWorkbook"),
    PACK_PDF: tp("labels.productOptions.packPdf"),
    PACK_PRINT: tp("labels.productOptions.packPrint")
  };
  const selectedProductLabel = productLabelMap[form.productType] ?? tp("summary.productFallback");
  const themeLabel =
    EMOTIONAL_PROFILES.find((profile) => profile.id === form.emotionalProfileId)?.labelFr ??
    tp("summary.themeFallback");
  const summaryItems = [
    { label: tp("summary.product"), value: selectedProductLabel },
    { label: tp("summary.name"), value: form.childName || tp("summary.empty") },
    { label: tp("summary.age"), value: String(form.childAge ?? "") },
    { label: tp("summary.universe"), value: universeLabel },
    { label: tp("summary.theme"), value: themeLabel }
  ];
  const selectClass =
    "w-full rounded-xl border border-neutral-200 px-3 py-2 small-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white";
  const progressValue = Math.round((currentStep / 3) * 100);

  const initializeSession = useCallback(async () => {
    setSessionError(null);
    try {
      const res = await startSession();
      setSessionId(res.sessionId);
      setUploadToken(res.uploadToken ?? null);
      await sendConsent(res.sessionId);
      return { sessionId: res.sessionId, uploadToken: res.uploadToken ?? null };
    } catch {
      setSessionId(null);
      setUploadToken(null);
      setSessionError(tp("sessionError"));
      return null;
    }
  }, [tp]);

  useEffect(() => {
    if (sessionInitAttemptedRef.current || sessionId) return;
    sessionInitAttemptedRef.current = true;
    let active = true;
    (async () => {
      if (!active) return;
      await initializeSession();
    })();
    return () => {
      active = false;
    };
  }, [initializeSession]);

  const update = (key: string, value: any) => setForm((f) => ({ ...f, [key]: value }));

  const updateUpload = (key: keyof typeof uploads, value: UploadValue) =>
    setUploads((prev) => ({ ...prev, [key]: value }));

  const deriveAgingMode = (age: number) => {
    if (age <= 5) return "COCON";
    if (age <= 9) return "ACTION";
    return "HEROIQUE";
  };

  const buildClosedForm = () => {
    const passions = [form.passion1, form.passion2].filter(Boolean);
    const anyUpload = Object.values(uploads).some((u) => u.mode === "upload");
    const companionPreset = form.companionName
      ? "custom"
      : (INCLUSIVE_COMPANION_PRESETS[0]?.id ?? "Lumi");
    const refugePreset = form.parentPhraseRefuge
      ? "custom"
      : (REFUGE_PHRASE_PRESETS[0]?.id ?? "preset_1");
    return {
      childName: form.childName,
      childAge: Number(form.childAge),
      childGender: form.childGender,
      avatar: {
        hairStyle: HAIR_STYLES[0]?.id ?? "short",
        hairColor: HAIR_COLORS[0]?.id ?? "brown",
        eyeColor: EYE_COLORS[0]?.id ?? "brown",
        skinTone: SKIN_TONES[0]?.id ?? "medium",
        glasses: GLASSES[0]?.id ?? "none",
        hearingAid: HEARING_AIDS[0]?.id ?? "none",
        mobility: MOBILITY[0]?.id ?? "none",
        signatureMark: SIGNATURE_MARKS[0]?.id ?? "none"
      },
      agingMode: deriveAgingMode(Number(form.childAge)),
      uploads: {
        childPhoto: uploads.childPhoto,
        parentPhoto: uploads.parentPhoto,
        comfortObjectPhoto: uploads.comfortObjectPhoto,
        petPhoto: uploads.petPhoto
      },
      identity: anyUpload
        ? { likenessTarget: uploads.childPhoto.mode === "upload" ? "high" : "standard", consentConfirmed: photoConsent }
        : undefined,
      comfortObject: { type: form.comfortObjectType, name: form.comfortObjectName || undefined },
      pet: { type: form.petType, name: form.petName || undefined },
      parentName: form.parentName || "Parent",
      refugePhrase: {
        presetId: refugePreset,
        customText: form.parentPhraseRefuge || undefined
      },
      inclusion: {
        theme: "none",
        emotionalProfileId: form.emotionalProfileId,
        companionNamePreset: companionPreset,
        companionCustomName: form.companionName || undefined,
        magicalTool: form.magicalTool,
        inclusionPower: form.inclusionPower
      },
      universe: form.universe,
      narrativeArchetype: form.narrativeArchetype,
      passions: passions.length ? passions : [PASSIONS[0]?.id ?? "music"],
      fearToSolve: form.fear,
      auraColor: AURA_COLORS[0]?.id ?? "blue",
      magicSymbol: MAGIC_SYMBOLS[0]?.id ?? "spiral_star",
      finalBadge: FINAL_BADGES[0]?.id ?? "star_friend",
      visualStyleId: form.visualStyleId ?? (VISUAL_STYLES[0]?.id ?? "watercolor_soft"),
      colorPalette: COLOR_PALETTES[0]?.id ?? "soft_pastel",
      languages: { primary: form.languagePrimary },
      season: { seasonId: "NONE" },
      dashboard: { enabled: true, qrPlacement: "end" },
      totalPages: 20,
      climaxPagesCount: 2,
      safety: { pegiLevel: 3, contentFilterStrict: true, hallucinationGuard: true }
    };
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === "main") {
      setStep("inclusion");
      return;
    }
    if (!checkoutConsent) {
      setConsentError(tp("errors.consentRequired"));
      return;
    }
    setConsentError(null);
    setLoading(true);
    setError(null);
    try {
      let activeSessionId = sessionId;
      if (!activeSessionId) {
        const recovered = await initializeSession();
        activeSessionId = recovered?.sessionId ?? null;
      }
      if (!activeSessionId) {
        throw new Error(tp("errors.sessionMissing"));
      }
      const anyUpload = Object.values(uploads).some((u) => u.mode === "upload");
      if (anyUpload && !photoConsent) {
        throw new Error(tp("errors.photoConsentRequired"));
      }
      const closedForm = buildClosedForm();
      const normalizedProduct =
        form.productType.includes("WORKBOOK")
          ? "WORKBOOK"
          : form.productType.includes("PACK")
          ? "PACK"
          : "BOOK";
      const parentOptions = { schemaVersion: 1, productType: normalizedProduct, form: closedForm };
      const orderRes = await createOrder(activeSessionId, parentOptions);
      const orderNumber = orderRes.orderNumber;
      const checkoutProduct = normalizedProduct === "BOOK" ? "EBOOK" : normalizedProduct;
      if (!orderNumber) {
        throw new Error(tp("errors.orderCreationFailed"));
      }
      try {
        const res = await checkoutApi.createSession(
          orderNumber,
          {
            productType: checkoutProduct,
            print: { enabled: false, included: false }
          },
          {
            termsAccepted: true,
            privacyAccepted: true,
            marketingOptIn,
            version: "v1"
          }
        );
        window.location.href = res.checkoutUrl;
      } catch (err: any) {
        const message = String(err?.message ?? "");
        if (/stripe|not configured|orderid required/i.test(message)) {
          await markPaidDev(orderNumber);
          window.location.href = `/status?orderNumber=${orderNumber}`;
          return;
        }
        throw err;
      }
    } catch (err: any) {
      setError(err?.message ?? tp("errors.default"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="grid gap-4 pb-28" onSubmit={onSubmit}>
      {sessionError ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="small-text text-red-600">{sessionError}</p>
          <Button type="button" variant="ghost" onClick={() => void initializeSession()}>
            {t("status.retry")}
          </Button>
        </div>
      ) : null}
      <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-soft">
        <p className="small-text text-neutral-700">{progressLine}</p>
        <div className="mt-3 h-2 w-full rounded-full bg-neutral-200">
          <div className="h-2 rounded-full bg-accent-500" style={{ width: `${progressValue}%` }} />
        </div>
        <div className="mt-3 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-200 text-lg">
            {previewIcon}
          </div>
          <div>
            <p className="small-text text-neutral-700">{tp("preview.title")}</p>
            <p className="body-text text-primary-900">{previewLine}</p>
          </div>
        </div>
      </div>

      {step === "main" ? (
        <>
          <div className="mt-2">
            <h2 className="h2-standard">{tp("sections.child.title")}</h2>
            <p className="body-text text-neutral-700">{tp("sections.child.subtitle")}</p>
          </div>
          <div>
            <label className="small-text">{tp("labels.childName")}</label>
            <Input
              value={form.childName}
              onChange={(e) => update("childName", e.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, childName: true }))}
              required
            />
            {touched.childName && !form.childName.trim() ? (
              <p className="small-text mt-1 text-amber-600">{tp("validation.required")}</p>
            ) : null}
          </div>
          <div>
            <label className="small-text">{tp("labels.age")}</label>
            <p className="small-text text-neutral-700">{tp("labels.ageHelper")}</p>
            <select
              className={selectClass}
              value={form.childAge}
              onChange={(e) => update("childAge", Number(e.target.value))}
            >
              {CHILD_AGES.map((age) => (
                <option key={age.id} value={age.id}>
                  {age.labelFr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="small-text">{tp("labels.gender")}</label>
            <select
              className={selectClass}
              value={form.childGender}
              onChange={(e) => update("childGender", e.target.value)}
            >
              {CHILD_GENDERS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.labelFr}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4">
            <h2 className="h2-standard">{tp("sections.world.title")}</h2>
            <p className="body-text text-neutral-700">{tp("sections.world.subtitle")}</p>
          </div>
          <div>
            <label className="small-text">{tp("labels.universe")}</label>
            <select
              className={selectClass}
              value={form.universe}
              onChange={(e) => update("universe", e.target.value)}
            >
              {UNIVERSE_CATEGORIES.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.labelFr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="small-text">{tp("labels.narrativeArchetype")}</label>
            <select
              className={selectClass}
              value={form.narrativeArchetype}
              onChange={(e) => update("narrativeArchetype", e.target.value)}
            >
              {NARRATIVE_ARCHETYPES.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.labelFr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="small-text">{tp("labels.passion1")}</label>
            <select
              className={selectClass}
              value={form.passion1}
              onChange={(e) => update("passion1", e.target.value)}
            >
              <option value="">{tp("labels.none")}</option>
              {PASSIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.labelFr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="small-text">{tp("labels.passion2")}</label>
            <select
              className={selectClass}
              value={form.passion2}
              onChange={(e) => update("passion2", e.target.value)}
            >
              <option value="">{tp("labels.none")}</option>
              {PASSIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.labelFr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="small-text">{tp("labels.fear")}</label>
            <p className="small-text text-neutral-700">{tp("labels.fearHelper")}</p>
            <select
              className={selectClass}
              value={form.fear}
              onChange={(e) => update("fear", e.target.value)}
            >
              {FEAR_TO_SOLVE.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.labelFr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="small-text">{tp("labels.comfortType")}</label>
            <select
              className={selectClass}
              value={form.comfortObjectType}
              onChange={(e) => update("comfortObjectType", e.target.value)}
            >
              {COMFORT_OBJECT_TYPES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.labelFr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="small-text">{tp("labels.comfortName")}</label>
            <Input value={form.comfortObjectName} onChange={(e) => update("comfortObjectName", e.target.value)} />
          </div>
          <div>
            <label className="small-text">{tp("labels.petType")}</label>
            <select
              className={selectClass}
              value={form.petType}
              onChange={(e) => update("petType", e.target.value)}
            >
              {PET_TYPES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.labelFr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="small-text">{tp("labels.petName")}</label>
            <Input value={form.petName} onChange={(e) => update("petName", e.target.value)} />
          </div>

          <div className="mt-4">
            <h2 className="h2-standard">{tp("sections.message.title")}</h2>
            <p className="body-text text-neutral-700">{tp("sections.message.subtitle")}</p>
          </div>
          <div>
            <label className="small-text">{tp("labels.parentName")}</label>
            <Input value={form.parentName} onChange={(e) => update("parentName", e.target.value)} />
          </div>
          <div>
            <label className="small-text">{tp("labels.parentPhrase")}</label>
            <Input value={form.parentPhraseRefuge} onChange={(e) => update("parentPhraseRefuge", e.target.value)} />
          </div>

          <div>
            <label className="small-text">{tp("labels.visualStyle")}</label>
            <select
              className={selectClass}
              value={form.visualStyleId}
              onChange={(e) => update("visualStyleId", e.target.value)}
            >
              {VISUAL_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.labelFr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="small-text">{tp("labels.language")}</label>
            <select
              className={selectClass}
              value={form.languagePrimary}
              onChange={(e) => update("languagePrimary", e.target.value)}
            >
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.labelFr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="small-text">{tp("labels.photos")}</label>
            <p className="small-text text-neutral-700">{tp("labels.photosHelper")}</p>
            {sessionId ? (
              <div className="grid gap-3">
                <PhotoUpload
                  label={tp("labels.photoChild")}
                  kind="child_photo"
                  sessionId={sessionId}
                  uploadToken={uploadToken ?? undefined}
                  value={uploads.childPhoto}
                  onChange={(value) => updateUpload("childPhoto", value)}
                  helper={tp("labels.photoChildHelper")}
                />
                <PhotoUpload
                  label={tp("labels.photoParent")}
                  kind="parent_photo"
                  sessionId={sessionId}
                  uploadToken={uploadToken ?? undefined}
                  value={uploads.parentPhoto}
                  onChange={(value) => updateUpload("parentPhoto", value)}
                />
                {Object.values(uploads).some((u) => u.mode === "upload") ? (
                  <ConsentCheckbox checked={photoConsent} onChange={setPhotoConsent} required />
                ) : null}
              </div>
            ) : (
              <p className="small-text text-neutral-700">{tp("labels.sessionInit")}</p>
            )}
          </div>

          <div>
            <label className="small-text">{tp("labels.anchors")}</label>
            {sessionId ? (
              <div className="grid gap-3">
                <PhotoUpload
                  label={tp("labels.photoComfort")}
                  kind="comfort_object_photo"
                  sessionId={sessionId}
                  uploadToken={uploadToken ?? undefined}
                  value={uploads.comfortObjectPhoto}
                  onChange={(value) => updateUpload("comfortObjectPhoto", value)}
                />
                <PhotoUpload
                  label={tp("labels.photoPet")}
                  kind="pet_photo"
                  sessionId={sessionId}
                  uploadToken={uploadToken ?? undefined}
                  value={uploads.petPhoto}
                  onChange={(value) => updateUpload("petPhoto", value)}
                />
              </div>
            ) : null}
          </div>

          <div>
            <label className="small-text">{tp("labels.product")}</label>
            <select
              className={selectClass}
              value={form.productType}
              onChange={(e) => update("productType", e.target.value)}
            >
              <option value="PDF_BOOK">{tp("labels.productOptions.pdfBook")}</option>
              <option value="PRINT_BOOK">{tp("labels.productOptions.printBook")}</option>
              <option value="PDF_WORKBOOK">{tp("labels.productOptions.pdfWorkbook")}</option>
              <option value="PRINT_WORKBOOK">{tp("labels.productOptions.printWorkbook")}</option>
              <option value="PACK_PDF">{tp("labels.productOptions.packPdf")}</option>
              <option value="PACK_PRINT">{tp("labels.productOptions.packPrint")}</option>
            </select>
          </div>

        </>
      ) : (
        <>
          <div>
            <label className="small-text">{tp("inclusion.theme")}</label>
              <select
                className={selectClass}
                value={form.emotionalProfileId}
                onChange={(e) => update("emotionalProfileId", e.target.value)}
              >
                {EMOTIONAL_PROFILES.map((tOption) => (
                  <option key={tOption.id} value={tOption.id}>
                    {tOption.labelFr}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="small-text">{tp("inclusion.power")}</label>
            <select
              className={selectClass}
              value={form.inclusionPower}
              onChange={(e) => update("inclusionPower", e.target.value)}
            >
              {INCLUSION_POWERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.labelFr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="small-text">{tp("inclusion.tool")}</label>
            <select
              className={selectClass}
              value={form.magicalTool}
              onChange={(e) => update("magicalTool", e.target.value)}
            >
              {MAGICAL_TOOLS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.labelFr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="small-text">{tp("inclusion.companion")}</label>
            <Input value={form.companionName} onChange={(e) => update("companionName", e.target.value)} />
          </div>

          {error ? <p className="small-text text-red-600">{error}</p> : null}
          <div className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-soft">
            <label className="flex gap-3 text-sm text-neutral-700">
              <input
                type="checkbox"
                checked={checkoutConsent}
                onChange={(e) => {
                  setCheckoutConsent(e.target.checked);
                  if (e.target.checked) setConsentError(null);
                }}
              />
              <span>
                {rich("personalizeForm.consent.accept", {
                  cgv: (chunks) => (
                    <a href="/cgv" className="underline underline-offset-4">
                      {chunks}
                    </a>
                  ),
                  privacy: (chunks) => (
                    <a href="/privacy" className="underline underline-offset-4">
                      {chunks}
                    </a>
                  )
                })}
              </span>
            </label>
            {consentError ? <p className="small-text text-red-600">{consentError}</p> : null}
            <label className="flex gap-3 text-sm text-neutral-700">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
              />
              <span>{tp("consent.marketing")}</span>
            </label>
            <p className="small-text text-neutral-700">{tp("consent.helper")}</p>
            <p className="small-text text-neutral-700">{tp("consent.trust")}</p>
          </div>

        </>
      )}
      <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-neutral-200 bg-white/95 px-4 py-4 backdrop-blur">
        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p className="small-text text-neutral-700">{tp("summary.title")}</p>
            <div className="mt-2 grid gap-1 text-sm text-primary-900">
              {summaryItems.map((item) => (
                <p key={item.label}>
                  <span className="text-neutral-700">{item.label}:</span> {item.value}
                </p>
              ))}
            </div>
            <p className="small-text mt-2 text-neutral-700">{tp("summary.estimate")}</p>
          </div>
          <div className="flex flex-col gap-2 md:flex-row md:justify-end">
            {step === "main" ? (
              <Button type="submit" className="w-full md:w-auto">
                {tp("buttons.continue")}
              </Button>
            ) : (
              <>
                <Button type="button" variant="ghost" onClick={() => setStep("main")} className="w-full md:w-auto">
                  {tp("buttons.back")}
                </Button>
                <Button type="submit" disabled={loading || !checkoutConsent} className="w-full md:w-auto">
                  {loading ? tp("buttons.payLoading") : tp("buttons.pay")}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}





