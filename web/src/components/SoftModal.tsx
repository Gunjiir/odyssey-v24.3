"use client";

import styles from "./SoftModal.module.css";

type SoftModalProps = {
  title: string;
  description: string;
  ctaLabel: string;
  onConfirm: () => void;
};

export const SoftModal = ({ title, description, ctaLabel, onConfirm }: SoftModalProps) => {
  return (
    <div className={styles.backdrop}>
      <div className={styles.card} role="dialog" aria-modal="true" aria-live="polite">
        <h2 className={`${styles.title} h2-standard`}>{title}</h2>
        <p className={`${styles.description} body-text`}>{description}</p>
        <button type="button" className={styles.cta} onClick={onConfirm}>
          {ctaLabel}
        </button>
      </div>
    </div>
  );
};
