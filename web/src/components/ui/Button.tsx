import { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost";
};

export function Button(props: ButtonProps) {
  const { variant = "primary", className, ...rest } = props;
  const base =
    "w-full px-5 py-3 text-sm font-medium sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white";
  const styles =
    variant === "ghost"
      ? "border border-transparent text-neutral-700 underline underline-offset-4"
      : "rounded-xl border border-primary-600";
  return <button {...rest} className={`${base} ${styles} ${className ?? ""}`} />;
}
