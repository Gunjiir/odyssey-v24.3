"use client";

import { useI18n } from "../../i18n/useI18n";
import styles from "./FormControls.module.css";

type ConsentCheckboxProps = {
  checked: boolean;
  onChange: (value: boolean) => void;
  required?: boolean;
};

export const ConsentCheckbox = ({ checked, onChange, required }: ConsentCheckboxProps) => {
  const { t } = useI18n();

  return (
    <label className={styles.checkboxRow}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        required={required}
      />
      <span>{t("forms.consent.photo")}</span>
    </label>
  );
};
