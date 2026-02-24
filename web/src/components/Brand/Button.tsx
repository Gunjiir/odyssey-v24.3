import type { ButtonHTMLAttributes } from "react";

type BrandButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
};

export function Button({ variant = "primary", className, ...rest }: BrandButtonProps) {
  const base =
    "inline-flex items-center justify-center rounded-xl px-6 py-3 text-sm font-medium transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white active:scale-[0.99] motion-reduce:transition-none motion-reduce:transform-none";
  const variantClass =
    variant === "primary"
      ? "bg-accent-500 text-primary-900 shadow-soft hover:bg-accent-400"
      : variant === "secondary"
      ? "border border-primary-600 text-primary-700 hover:bg-neutral-100"
      : "text-neutral-700 underline underline-offset-4";
  return <button {...rest} className={`${base} ${variantClass} ${className ?? ""}`} />;
}
