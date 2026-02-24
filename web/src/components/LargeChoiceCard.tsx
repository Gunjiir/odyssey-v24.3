"use client";

import styles from "./LargeChoiceCard.module.css";

type LargeChoiceCardProps = {
  title: string;
  subtitle?: string;
  selected?: boolean;
  onClick: () => void;
};

export const LargeChoiceCard = ({ title, subtitle, selected, onClick }: LargeChoiceCardProps) => {
  return (
    <button
      type="button"
      className={`${styles.card} ${selected ? styles.selected : ""}`}
      onClick={onClick}
    >
      <div className={styles.title}>{title}</div>
      {subtitle ? <div className={styles.subtitle}>{subtitle}</div> : null}
    </button>
  );
};
