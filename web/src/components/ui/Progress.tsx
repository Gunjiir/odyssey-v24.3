export function Progress({ value }: { value: number }) {
  return (
    <div className="h-2 w-full rounded-full bg-sand">
      <div className="h-2 rounded-full bg-ink" style={{ width: `${value}%` }} />
    </div>
  );
}
