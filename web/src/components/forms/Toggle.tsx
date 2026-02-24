"use client";

import styles from "./FormControls.module.css";

type ToggleProps = {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  helper?: string;
};

export const Toggle = ({ label, checked, onChange, disabled, helper }: ToggleProps) => {
  return (
    <div className={styles.field}>
      <label className={styles.toggle}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          disabled={disabled}
        />
        <span className={styles.label}>{label}</span>
      </label>
      {helper ? <span className={styles.helper}>{helper}</span> : null}
    </div>
  );
};
