"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "../../i18n/useI18n";
import styles from "./form.module.css";
import { fetchJson } from "../../lib/api";

const DEFAULT_FORM = {
  childName: "",
  childAge: "",
  childGender: "",
  avatarDescription: "",
  universeCategory: "",
  passions: "",
  fearToSolve: "",
  comfortObjectName: "",
  comfortObjectType: "",
  petName: "",
  petType: "",
  parentName: "",
  parentPhraseRefuge: "",
  languagePrimary: "fr",
  productChoice: "PACK_PDF",
  childFlowEnabled: false,
  volumeNumber: "1"
};

type OrderResponse = { orderNumber: string };

function splitPassions(input: string): string[] {
  return input
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 2);
}

export default function FormPage() {
  const { t, get } = useI18n();
  const tf = (key: string) => t(`form.${key}`);
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("sessionId");
  const volumeParam = params.get("volume");
  const storedVolume =
    typeof window !== "undefined" ? window.localStorage.getItem("odyssey:v1:volumeNumber") : null;
  const resolvedVolume = volumeParam ?? storedVolume ?? DEFAULT_FORM.volumeNumber;
  const [form, setForm] = useState({ ...DEFAULT_FORM, volumeNumber: resolvedVolume });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seriesHint, setSeriesHint] = useState<string | null>(null);

  const storedProduct = typeof window !== "undefined"
    ? window.localStorage.getItem("odyssey:v1:productChoice")
    : null;

  const productChoice = storedProduct ?? form.productChoice;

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
          setSeriesHint(tf("seriesHint"));
        } else {
          setSeriesHint(null);
        }
      })
      .catch(() => null);
    return () => controller.abort();
  }, [form.childName, form.childAge, tf]);

  const validationError = useMemo(() => {
    if (!form.childName.trim()) return tf("validation.nameRequired");
    const age = Number(form.childAge);
    if (!age || age < 3 || age > 12) return tf("validation.ageRange");
    if (!form.universeCategory.trim()) return tf("validation.universeRequired");
    if (!form.fearToSolve.trim()) return tf("validation.fearRequired");
    const passions = splitPassions(form.passions);
    if (!passions.length) return tf("validation.passionRequired");
    return null;
  }, [form, tf]);

  const update = (key: keyof typeof DEFAULT_FORM, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!sessionId) return;
    if (validationError) {
      setError(validationError);
      return;
    }
    setLoading(true);
    setError(null);

    const passions = splitPassions(form.passions);
    const payload = {
      CHILD_NAME: form.childName.trim(),
      CHILD_AGE: Number(form.childAge),
      CHILD_GENDER: form.childGender.trim() || undefined,
      AVATAR_DESCRIPTION: form.avatarDescription.trim() || undefined,
      UNIVERSE_CATEGORY: form.universeCategory.trim(),
      PASSION_1: passions[0],
      PASSION_2: passions[1] ?? "",
      FEAR_TO_SOLVE: form.fearToSolve.trim(),
      COMFORT_OBJECT_NAME: form.comfortObjectName.trim() || undefined,
      COMFORT_OBJECT_TYPE: form.comfortObjectType.trim() || undefined,
      PET_NAME: form.petName.trim() || undefined,
      PET_TYPE: form.petType.trim() || undefined,
      PARENT_NAME: form.parentName.trim() || undefined,
      PARENT_PHRASE_REFUGE: form.parentPhraseRefuge.trim() || undefined,
      LANGUAGE_PRIMARY: form.languagePrimary,
      VOLUME_NUMBER: Number(form.volumeNumber),
      PRODUCT_CHOICE: productChoice
    };

    try {
      await fetchJson(`/api/onboarding/${encodeURIComponent(sessionId)}/event`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event_type: "parent_form_submitted",
          scene_id: "parent_form",
          payload,
          schema_version: 1
        })
      });
    } catch {
      window.localStorage.setItem("odyssey:v1:parentFormFallback", JSON.stringify(payload));
    }

    let orderNumber = "local-order";
    try {
      const order = await fetchJson<OrderResponse>("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          onboarding_session_id: sessionId,
          parent_options: payload
        })
      });
      orderNumber = order.orderNumber;
    } catch {
      setError(tf("errors.notConfigured"));
    }

    window.localStorage.setItem("odyssey:v1:parentForm", JSON.stringify(payload));
    window.localStorage.setItem("odyssey:v1:childFlowEnabled", String(form.childFlowEnabled));
    if (form.childFlowEnabled) {
      router.push(
        `/child?orderNumber=${encodeURIComponent(orderNumber)}&sessionId=${encodeURIComponent(
          sessionId
        )}&next=review`
      );
    } else {
      router.push(
        `/review?orderNumber=${encodeURIComponent(orderNumber)}&sessionId=${encodeURIComponent(sessionId)}`
      );
    }
    setLoading(false);
  };

  if (!sessionId) {
    return (
      <main className={styles.page}>
        <div className={styles.card}>
          <h1 className="h1-editorial">{tf("missingSession.title")}</h1>
          <p>{tf("missingSession.body")}</p>
        </div>
      </main>
    );
  }

  const volumeOptions = get("form.labels.volumeOptions") as Record<string, string>;

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <h1 className="h1-editorial">{tf("header.title")}</h1>
        <p>{tf("header.subtitle")}</p>
      </div>

      <form className={styles.form} onSubmit={handleSubmit}>
        <section className={styles.section}>
          <h2 className="h2-standard">{tf("sections.child.title")}</h2>
          <p>{tf("sections.child.subtitle")}</p>
          <div className={styles.grid}>
            <label>
              {tf("labels.childName")}
              <input value={form.childName} onChange={(e) => update("childName", e.target.value)} required />
            </label>
            <label>
              {tf("labels.age")}
              <input
                type="number"
                min={3}
                max={12}
                value={form.childAge}
                onChange={(e) => update("childAge", e.target.value)}
                required
              />
            </label>
            <label>
              {tf("labels.gender")}
              <input value={form.childGender} onChange={(e) => update("childGender", e.target.value)} />
            </label>
            <label>
              {tf("labels.volume")}
              <select value={form.volumeNumber} onChange={(e) => update("volumeNumber", e.target.value)}>
                {Object.entries(volumeOptions).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <span className={styles.helper}>{tf("labels.volumeHelper")}</span>
              {seriesHint ? <span className={styles.hint}>{seriesHint}</span> : null}
            </label>
            <label>
              {tf("labels.description")}
              <input value={form.avatarDescription} onChange={(e) => update("avatarDescription", e.target.value)} />
            </label>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className="h2-standard">{tf("sections.photos.title")}</h2>
          <p>{tf("sections.photos.subtitle")}</p>
          <div className={styles.grid}>
            <label>
              {tf("sections.photos.child")}
              <input type="file" disabled />
            </label>
            <label>
              {tf("sections.photos.parent")}
              <input type="file" disabled />
            </label>
            <label>
              {tf("sections.photos.anchors")}
              <input type="file" disabled />
            </label>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className="h2-standard">{tf("sections.universe.title")}</h2>
          <p>{tf("sections.universe.subtitle")}</p>
          <input
            className={styles.full}
            value={form.universeCategory}
            onChange={(e) => update("universeCategory", e.target.value)}
            required
          />
        </section>

        <section className={styles.section}>
          <h2 className="h2-standard">{tf("sections.passions.title")}</h2>
          <p>{tf("sections.passions.subtitle")}</p>
          <input
            className={styles.full}
            value={form.passions}
            onChange={(e) => update("passions", e.target.value)}
            placeholder={tf("sections.passions.placeholder")}
            required
          />
        </section>

        <section className={styles.section}>
          <h2 className="h2-standard">{tf("sections.fear.title")}</h2>
          <p>{tf("sections.fear.subtitle")}</p>
          <input
            className={styles.full}
            value={form.fearToSolve}
            onChange={(e) => update("fearToSolve", e.target.value)}
            required
          />
        </section>

        <section className={styles.section}>
          <h2 className="h2-standard">{tf("sections.rituals.title")}</h2>
          <p>{tf("sections.rituals.subtitle")}</p>
          <div className={styles.grid}>
            <label>
              {tf("sections.rituals.comfortName")}
              <input value={form.comfortObjectName} onChange={(e) => update("comfortObjectName", e.target.value)} />
            </label>
            <label>
              {tf("sections.rituals.comfortType")}
              <input value={form.comfortObjectType} onChange={(e) => update("comfortObjectType", e.target.value)} />
            </label>
            <label>
              {tf("sections.rituals.petName")}
              <input value={form.petName} onChange={(e) => update("petName", e.target.value)} />
            </label>
            <label>
              {tf("sections.rituals.petType")}
              <input value={form.petType} onChange={(e) => update("petType", e.target.value)} />
            </label>
            <label>
              {tf("sections.rituals.parentName")}
              <input value={form.parentName} onChange={(e) => update("parentName", e.target.value)} />
            </label>
            <label>
              {tf("sections.rituals.parentPhrase")}
              <input value={form.parentPhraseRefuge} onChange={(e) => update("parentPhraseRefuge", e.target.value)} />
            </label>
          </div>
        </section>

        <section className={styles.section}>
          <h2 className="h2-standard">{tf("sections.language.title")}</h2>
          <select value={form.languagePrimary} onChange={(e) => update("languagePrimary", e.target.value)}>
            <option value="fr">{tf("sections.language.options.fr")}</option>
            <option value="en">{tf("sections.language.options.en")}</option>
          </select>
        </section>

        <section className={styles.section}>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={form.childFlowEnabled}
              onChange={(e) => update("childFlowEnabled", e.target.checked)}
            />
            {tf("labels.childFlow")}
          </label>
        </section>

        {error ? <div className={styles.error}>{error}</div> : null}

        <button className={styles.primaryCta} type="submit" disabled={loading}>
          {loading ? tf("actions.submitting") : tf("actions.submit")}
        </button>
      </form>
    </main>
  );
}
