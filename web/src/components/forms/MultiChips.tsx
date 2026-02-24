"use client";

import styles from "./FormControls.module.css";

export type ChipOption<T extends string | number | boolean> = {
  id: T;
  label: string;
};

type MultiChipsProps<T extends string | number | boolean> = {
  label: string;
  value: T[];
  options: Array<ChipOption<T>>;
  onChange: (value: T[]) => void;
  min?: number;
  max?: number;
  helper?: string;
  disabled?: boolean;
};

export const MultiChips = <T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
  min,
  max,
  helper,
  disabled
}: MultiChipsProps<T>) => {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div className={styles.chipGroup}>
        {options.map((option) => {
          const active = value.includes(option.id);
          return (
            <button
              key={String(option.id)}
              type="button"
              className={`${styles.chip} ${active ? styles.chipActive : ""}`}
              onClick={() => {
                if (active) {
                  onChange(value.filter((item) => item !== option.id));
                } else if (!max || value.length < max) {
                  onChange([...value, option.id]);
                }
              }}
              disabled={disabled}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {helper ? <span className={styles.helper}>{helper}</span> : null}
      {min || max ? (
        <span className={styles.helper}>
          {min ? `Minimum ${min}` : ""}{min && max ? " · " : ""}{max ? `Maximum ${max}` : ""}
        </span>
      ) : null}
    </div>
  );
};
