import styles from "./Loader.module.css";

export const Loader = () => {
  return (
    <div className={styles.wrap} aria-live="polite">
      <span className={styles.dot} />
      <span className={styles.dot} />
      <span className={styles.dot} />
    </div>
  );
};
