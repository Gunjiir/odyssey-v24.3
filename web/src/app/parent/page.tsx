import { Suspense } from "react";
import ParentClient from "./ParentClient";

export const dynamic = "force-dynamic";

export default function ParentPage() {
  return (
    <Suspense fallback={null}>
      <ParentClient />
    </Suspense>
  );
}
