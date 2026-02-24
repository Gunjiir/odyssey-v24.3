import { ConstellationMark } from "./ConstellationMark";

type DividerProps = {
  className?: string;
  tone?: "default" | "muted" | "dark";
  withMark?: boolean;
};

const toneBg: Record<NonNullable<DividerProps["tone"]>, string> = {
  default: "bg-neutral-100",
  muted: "bg-neutral-200",
  dark: "bg-primary-900"
};

export function Divider({ className, tone = "default", withMark = true }: DividerProps) {
  return (
    <div className={`relative my-10 flex items-center justify-center ${className ?? ""}`}>
      <div className="h-px w-full bg-neutral-300" />
      {withMark ? (
        <span className={`absolute ${toneBg[tone]} px-4`}>
          <ConstellationMark size={28} opacity={0.35} className="text-primary-500" />
        </span>
      ) : null}
    </div>
  );
}
