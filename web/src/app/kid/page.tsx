import { Suspense } from "react";
import KidClient from "./KidClient";

export const dynamic = "force-dynamic";

export default function KidPage() {
  return (
    <Suspense fallback={null}>
      <KidClient />
    </Suspense>
  );
}
