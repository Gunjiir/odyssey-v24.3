import styles from "./PrimaryButton.module.css";

type Props = {
  children: string;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
};

export default function PrimaryButton({ children, onClick, type = "button", disabled }: Props) {
  return (
    <button className={styles.button} type={type} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
