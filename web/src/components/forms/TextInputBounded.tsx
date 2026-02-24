"use client";

import styles from "./FormControls.module.css";

type TextInputBoundedProps = {
  label: string;
  value: string;
  maxLength: number;
  onChange: (value: string) => void;
  placeholder?: string;
  helper?: string;
  required?: boolean;
};

export const TextInputBounded = ({
  label,
  value,
  maxLength,
  onChange,
  placeholder,
  helper,
  required
}: TextInputBoundedProps) => {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input
        className={styles.input}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        required={required}
      />
      <span className={styles.counter}>
        {value.length}/{maxLength}
      </span>
      {helper ? <span className={styles.helper}>{helper}</span> : null}
    </label>
  );
};
