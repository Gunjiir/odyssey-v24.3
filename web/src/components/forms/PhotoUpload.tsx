"use client";

import { useId, useMemo, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import styles from "./FormControls.module.css";
import { uploadAsset } from "../../lib/api";

export type UploadValue = {
  mode: "none" | "upload";
  assetId?: string;
};

type PhotoUploadProps = {
  label: string;
  kind: "child_photo" | "parent_photo" | "comfort_object_photo" | "pet_photo";
  sessionId: string;
  uploadToken?: string;
  value: UploadValue;
  onChange: (value: UploadValue) => void;
  helper?: string;
};

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

export const PhotoUpload = ({
  label,
  kind,
  sessionId,
  uploadToken,
  value,
  onChange,
  helper
}: PhotoUploadProps) => {
  const { t } = useI18n();
  const inputId = useId();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const hasUpload = value.mode === "upload" && Boolean(value.assetId);

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setError(null);
    if (!ACCEPTED.includes(file.type)) {
      setError(t("forms.photoUpload.errorFormat"));
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(t("forms.photoUpload.errorSize"));
      return;
    }
    try {
      setLoading(true);
      const localPreview = URL.createObjectURL(file);
      setPreviewUrl(localPreview);
      const result = await uploadAsset(sessionId, kind, file, uploadToken);
      onChange({ mode: "upload", assetId: result.assetId });
    } catch {
      setError(t("forms.photoUpload.errorUpload"));
      setPreviewUrl(null);
      onChange({ mode: "none" });
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = () => {
    setPreviewUrl(null);
    onChange({ mode: "none" });
  };

  const statusLabel = useMemo(() => {
    if (loading) return t("forms.photoUpload.statusLoading");
    if (hasUpload) return t("forms.photoUpload.statusReady");
    return t("forms.photoUpload.statusEmpty");
  }, [loading, hasUpload, t]);

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={inputId}>
        {label}
      </label>
      <div className={styles.uploadCard}>
        {previewUrl ? (
          <img src={previewUrl} alt={t("forms.photoUpload.altPreview")} className={styles.uploadPreview} />
        ) : (
          <div className={styles.helper}>{statusLabel}</div>
        )}
        <div className={styles.uploadActions}>
          <label className={styles.uploadButton} htmlFor={inputId}>
            {hasUpload ? t("forms.photoUpload.replace") : t("forms.photoUpload.add")}
          </label>
          {hasUpload || previewUrl ? (
            <button type="button" className={styles.uploadDanger} onClick={handleRemove}>
              {t("forms.photoUpload.remove")}
            </button>
          ) : null}
        </div>
        <input
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
          style={{ display: "none" }}
        />
      </div>
      {helper ? <span className={styles.helper}>{helper}</span> : null}
      {error ? <span className={styles.error}>{error}</span> : null}
    </div>
  );
};

