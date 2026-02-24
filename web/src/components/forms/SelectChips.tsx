"use client";

import styles from "./FormControls.module.css";

export type ChipOption<T extends string | number | boolean> = {
  id: T;
  label: string;
};

type SelectChipsProps<T extends string | number | boolean> = {
  label: string;
  value: T;
  options: Array<ChipOption<T>>;
  onChange: (value: T) => void;
  helper?: string;
  disabled?: boolean;
};

export const SelectChips = <T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
  helper,
  disabled
}: SelectChipsProps<T>) => {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div className={styles.chipGroup}>
        {options.map((option) => {
          const active = option.id === value;
          return (
            <button
              key={String(option.id)}
              type="button"
              className={`${styles.chip} ${active ? styles.chipActive : ""}`}
              onClick={() => onChange(option.id)}
              disabled={disabled}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {helper ? <span className={styles.helper}>{helper}</span> : null}
    </div>
  );
};
