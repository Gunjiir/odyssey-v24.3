import { Suspense } from "react";
import PayClient from "./PayClient";

export const dynamic = "force-dynamic";

export default function PayPage() {
  return (
    <Suspense fallback={null}>
      <PayClient />
    </Suspense>
  );
}
