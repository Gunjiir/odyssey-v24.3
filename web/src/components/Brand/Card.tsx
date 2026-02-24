import type { ReactNode } from "react";

type BrandCardProps = {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
};

export function Card({ children, className, interactive = false }: BrandCardProps) {
  const interactiveClasses = interactive
    ? "transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-soft motion-reduce:transition-none motion-reduce:transform-none"
    : "";
  return (
    <div
      className={`rounded-xl border border-neutral-200 bg-white p-6 shadow-soft ${interactiveClasses} ${className ?? ""}`}
    >
      {children}
    </div>
  );
}
