import type { ReactNode } from "react";

type BadgeProps = {
  children: ReactNode;
  className?: string;
};

export function Badge({ children, className }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full bg-accent-500/30 px-3 py-1 text-xs font-semibold text-primary-900 ${className ?? ""}`}
    >
      {children}
    </span>
  );
}
