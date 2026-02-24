"use client";

import styles from "./FormControls.module.css";

export type SelectOption<T extends string | number | boolean> = {
  id: T;
  label: string;
};

type SelectSingleProps<T extends string | number | boolean> = {
  label: string;
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  name?: string;
  helper?: string;
  disabled?: boolean;
};

export const SelectSingle = <T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
  name,
  helper,
  disabled
}: SelectSingleProps<T>) => {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <select
        className={styles.select}
        name={name}
        value={String(value)}
        onChange={(event) => {
          const raw = event.target.value;
          const match = options.find((option) => String(option.id) === raw);
          if (match) onChange(match.id);
        }}
        disabled={disabled}
      >
        {options.map((option) => (
          <option key={String(option.id)} value={String(option.id)}>
            {option.label}
          </option>
        ))}
      </select>
      {helper ? <span className={styles.helper}>{helper}</span> : null}
    </label>
  );
};
