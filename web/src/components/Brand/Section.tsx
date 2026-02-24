import type { ElementType, ReactNode } from "react";

type SectionTone = "default" | "muted" | "dark";

type SectionProps = {
  as?: ElementType;
  tone?: SectionTone;
  id?: string;
  className?: string;
  containerClassName?: string;
  children: ReactNode;
};

const toneClasses: Record<SectionTone, string> = {
  default: "bg-neutral-100 text-primary-900",
  muted: "bg-neutral-200 text-primary-900",
  dark: "bg-primary-900 text-white"
};

export function Section({
  as,
  tone = "default",
  id,
  className,
  containerClassName,
  children
}: SectionProps) {
  const Component = as ?? "section";
  return (
    <Component
      id={id}
      className={`${toneClasses[tone]} py-16 md:py-24 ${className ?? ""}`}
    >
      <div className={`mx-auto w-full max-w-[1200px] px-6 ${containerClassName ?? ""}`}>
        {children}
      </div>
    </Component>
  );
}
