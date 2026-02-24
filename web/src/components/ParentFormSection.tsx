import styles from "./ParentFormSection.module.css";

type ParentFormSectionProps = {
  title: string;
  description?: string;
  children: React.ReactNode;
};

export const ParentFormSection = ({ title, description, children }: ParentFormSectionProps) => {
  return (
    <section className={styles.section}>
      <div className={styles.head}>
        <h3 className="h3-standard">{title}</h3>
        {description ? <p className="body-text">{description}</p> : null}
      </div>
      <div className={styles.body}>{children}</div>
    </section>
  );
};
