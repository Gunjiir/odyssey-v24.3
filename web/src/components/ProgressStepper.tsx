"use client";

import styles from "./ProgressStepper.module.css";

type ProgressStepperProps = {
  total: number;
  current: number;
};

export const ProgressStepper = ({ total, current }: ProgressStepperProps) => {
  const steps = Array.from({ length: total }, (_, i) => i);
  return (
    <div className={styles.wrap} aria-hidden="true">
      {steps.map((step) => (
        <span
          key={step}
          className={`${styles.dot} ${step === current ? styles.active : ""}`}
        />
      ))}
    </div>
  );
};
