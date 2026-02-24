// Pseudo-code for Next.js DEV tools UI (no business logic)

export function DevBadge({ sessionId }: { sessionId?: string }) {
  if (!process.env.NEXT_PUBLIC_DEV_TOOLS || !sessionId) return null;
  return <div className="dev-badge">Session: {sessionId}</div>;
}

export function DevSimulatePaymentButton({ orderId }: { orderId?: string }) {
  if (!process.env.NEXT_PUBLIC_DEV_TOOLS || !orderId) return null;
  return (
    <button
      onClick={() =>
        fetch("/api/dev/mark-paid", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId })
        })
      }
    >
      Simuler paiement
    </button>
  );
}

export function DevDebugPanel({ orderStatus }: { orderStatus?: any }) {
  if (!process.env.NEXT_PUBLIC_DEV_TOOLS) return null;
  return <pre className="dev-debug">{JSON.stringify(orderStatus, null, 2)}</pre>;
}
