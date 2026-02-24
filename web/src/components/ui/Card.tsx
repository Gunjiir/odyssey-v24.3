type CardProps = {
  children: React.ReactNode;
  className?: string;
};

export function Card({ children, className }: CardProps) {
  return (
    <div
      className={`rounded-xl border border-neutral-200 bg-white p-6 shadow-soft ${className ?? ""}`}
    >
      {children}
    </div>
  );
}
