type ConstellationMarkProps = {
  size?: number;
  opacity?: number;
  className?: string;
};

export function ConstellationMark({ size = 96, opacity = 0.25, className }: ConstellationMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      className={className}
      style={{ opacity }}
      aria-hidden="true"
    >
      <circle cx="18" cy="22" r="3" fill="currentColor" />
      <circle cx="46" cy="14" r="2.5" fill="currentColor" />
      <circle cx="70" cy="26" r="3" fill="currentColor" />
      <circle cx="32" cy="52" r="2.5" fill="currentColor" />
      <circle cx="62" cy="62" r="2.5" fill="currentColor" />
      <circle cx="78" cy="78" r="3" fill="currentColor" />
      <path
        d="M18 22L46 14L70 26L32 52L62 62L78 78"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
